-- Allocations record actual payouts. Bonuses are paid first (oldest first); remainder covers wages.
-- No guessed allocation of historical payouts: migration refuses ambiguous pre-existing history.
do $guard$ begin
 if exists(select 1 from public.crew_shift_bonuses b cross join public.carwash_crew_payroll c where b.deleted_at is null and b.shift_date>=c.starts_on and (
  exists(select 1 from public.carwash_crew_payroll_payments p where p.recorded_at>=b.created_at) or
  exists(select 1 from public.carwash_crew_payouts p where p.recorded_at>=b.created_at)
 )) then raise exception 'Review historical bonus payout allocation before enabling';end if;
end $guard$;
create table public.carwash_crew_bonus_allocations(
 bonus_id uuid not null references public.crew_shift_bonuses(id),
 payout_id uuid not null references public.carwash_crew_payroll_payments(id),
 amount numeric(12,2) not null check(amount>0),
 primary key(bonus_id,payout_id)
);
alter table public.carwash_crew_bonus_allocations enable row level security;
revoke all on public.carwash_crew_bonus_allocations from public,anon,authenticated,service_role;
grant select on public.carwash_crew_bonus_allocations to service_role;
create or replace function private.guard_paid_crew_bonus() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 perform pg_advisory_xact_lock(41920261204);
 if TG_OP='DELETE' then raise exception 'استخدم الإلغاء الموثق للمكافأة غير المصروفة';end if;
 if exists(select 1 from public.carwash_crew_bonus_allocations where bonus_id=old.id) and new is distinct from old then raise exception 'لا يمكن إلغاء أو تعديل مكافأة صُرف منها مبلغ';end if;
 return new;
end $fn$;
create trigger crew_bonus_paid_guard before update or delete on public.crew_shift_bonuses for each row execute function private.guard_paid_crew_bonus();
create or replace function private.allocate_crew_bonus_payout() returns trigger language plpgsql security definer set search_path='' as $fn$
declare remaining numeric:=new.cash_paid+new.bank_paid; b record; allocated numeric;
begin
 perform pg_advisory_xact_lock(41920261204);
 for b in select x.id,x.amount-coalesce((select sum(a.amount) from public.carwash_crew_bonus_allocations a where a.bonus_id=x.id),0) as due
 from public.crew_shift_bonuses x cross join public.carwash_crew_payroll c
 where x.deleted_at is null and x.shift_date>=c.starts_on and x.shift_date<=new.business_date and x.created_at<=new.recorded_at
 order by x.shift_date,x.created_at,x.id
 loop
  exit when remaining<=0;
  allocated:=least(remaining,b.due);
  if allocated>0 then
   insert into public.carwash_crew_bonus_allocations(bonus_id,payout_id,amount) values(b.id,new.id,allocated);
   remaining:=remaining-allocated;
  end if;
 end loop;
 return new;
end $fn$;
create trigger crew_bonus_allocate_payout after insert on public.carwash_crew_payroll_payments for each row execute function private.allocate_crew_bonus_payout();
create or replace function private.guard_archived_worker_delete() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 if old.active then raise exception 'أرشف العامل أولًا';end if;
 if exists(select 1 from public.worker_ledger where worker_id=old.id) or exists(select 1 from public.expenses where salary_worker_id=old.id) then raise exception 'العامل مرتبط بسجل مالي؛ يُحفظ في الأرشيف ولا يُحذف';end if;
 return old;
end $fn$;
create trigger worker_safe_delete before delete on public.workers for each row execute function private.guard_archived_worker_delete();
CREATE OR REPLACE FUNCTION public.carwash_crew_statement()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with cfg as (select * from public.carwash_crew_payroll),
 days as (
  select e.business_date as date,count(*) as cars,
   sum(private.carwash_vehicle_crew_wage(e.gross)) as earned,
   d.status
  from public.entries e join public.carwash_days d using (business_date),cfg
  where e.business_date >= cfg.starts_on and e.deleted_at is null
    and e.business_date <= (now() at time zone 'Asia/Riyadh')::date
  group by e.business_date,d.status
 ), bonuses as (
  select b.id::text as id,b.shift_date as date,b.amount,b.reason,b.created_at as at,
   coalesce((select sum(a.amount) from public.carwash_crew_bonus_allocations a where a.bonus_id=b.id),0) as paid
  from public.crew_shift_bonuses b,cfg
  where b.deleted_at is null and b.shift_date>=cfg.starts_on
   and b.shift_date<=(now() at time zone 'Asia/Riyadh')::date
 ), payments as (
  select p.id::text,p.business_date as date,p.cash_paid as cash,p.bank_paid as bank,p.recorded_at as at
  from public.carwash_crew_payroll_payments p,cfg where p.business_date>=cfg.starts_on
  union all
  select 'legacy:'||p.business_date,p.business_date,p.cash_paid,p.bank_paid,p.recorded_at
  from public.carwash_crew_payouts p,cfg
  where p.business_date>=cfg.starts_on and p.cash_paid+p.bank_paid>0
 ), totals as (
  select coalesce((select sum(earned) from days),0) as wages,
   coalesce((select sum(amount) from bonuses),0) as bonus_total,
   coalesce((select sum(cash+bank) from payments),0) as paid
 )
 select coalesce((select jsonb_build_object(
  'startsOn',cfg.starts_on,'opening',cfg.opening_balance,'earned',t.wages+t.bonus_total,'wages',t.wages,'bonusTotal',t.bonus_total,'paid',t.paid,
  'balance',cfg.opening_balance+t.wages+t.bonus_total-t.paid,
  'bonuses',coalesce((select jsonb_agg(to_jsonb(bonuses) order by date desc,at desc,id) from bonuses),'[]'::jsonb),
  'days',coalesce((select jsonb_agg(to_jsonb(days) order by date desc) from days),'[]'::jsonb),
  'payments',coalesce((select jsonb_agg(to_jsonb(payments) order by at desc,id) from payments),'[]'::jsonb)
 ) from cfg cross join totals t),'null'::jsonb)
$function$;
