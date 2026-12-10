-- One source per bonus: crew_shift_bonuses. Never create a second bonus, payment or expense.
-- Include only active bonuses on/after payroll start (earlier obligations are in opening balance).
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
  select b.id::text as id,b.shift_date as date,b.amount,b.reason,b.created_at as at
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
-- Preserve existing grants of the statement. Serialize bonus changes with existing payout lock.
create or replace function private.lock_crew_bonus_payroll() returns trigger language plpgsql set search_path='' as $lock$
begin
 perform pg_advisory_xact_lock(41920261204);
 if TG_OP='DELETE' then return OLD;end if;
 return NEW;
end $lock$;
drop trigger if exists crew_bonus_payroll_lock on public.crew_shift_bonuses;
create trigger crew_bonus_payroll_lock before insert or update or delete on public.crew_shift_bonuses for each row execute function private.lock_crew_bonus_payroll();
