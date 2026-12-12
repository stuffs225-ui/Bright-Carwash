-- DISPOSABLE CI ONLY. No production rows. Overlay inspected production function
-- definitions onto the older Git migration schema for targeted regression tests.
-- These two payroll tables are minimal synthetic stand-ins, not a schema restore.
create table if not exists public.carwash_crew_payroll(id boolean primary key default true, starts_on date not null, opening_balance numeric not null default 0);
create table if not exists public.carwash_crew_payroll_payments(id uuid primary key default gen_random_uuid(), business_date date not null, cash_paid numeric not null, bank_paid numeric not null, recorded_at timestamptz not null default now());
insert into public.carwash_crew_payroll(id,starts_on,opening_balance) values(true,date '2026-12-03',0);
CREATE OR REPLACE FUNCTION public.approve_carwash_month(p_period text)
 RETURNS accounting_months
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v public.accounting_months%rowtype;
 v_start timestamptz;
 v_end timestamptz;
 v_snapshot jsonb;
begin
 if private.current_app_role() <> 'owner' or (select auth.uid()) is null
 then raise exception 'Owner required'; end if;
 if p_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'
 then raise exception 'Invalid accounting month'; end if;
 v_start := ((p_period || '-01')::date::timestamp at time zone 'Asia/Riyadh');
 v_end := (((p_period || '-01')::date + interval '1 month')::timestamp at time zone 'Asia/Riyadh');
 -- Never approve an incomplete month.
 if v_end > now() then raise exception 'Month not yet complete'; end if;
 if exists(
  select 1 from public.carwash_days d
  where d.business_date >= (p_period || '-01')::date
    and d.business_date < ((p_period || '-01')::date + interval '1 month')::date
    and d.status <> 'approved'
 ) then
  raise exception 'Cannot approve accounting month while unapproved business days exist';
 end if;

 insert into public.accounting_months(period)
 values(p_period) on conflict(period) do nothing;
 select * into v from public.accounting_months where period=p_period for update;
 if v.status='approved' then raise exception 'Month already approved; owner must reopen first'; end if;

 select jsonb_build_object(
  'period',p_period,
  'cash',coalesce((select sum(cash_paid) from public.entries
    where occurred_at >=v_start and occurred_at <v_end and deleted_at is null),0),
  'card',coalesce((select sum(card_paid) from public.entries
    where occurred_at >=v_start and occurred_at <v_end and deleted_at is null),0),
  'discount',coalesce((select sum(discount_amount) from public.entries
    where occurred_at >=v_start and occurred_at <v_end and deleted_at is null),0),
  'cars', (select count(*) from public.entries
    where occurred_at >=v_start and occurred_at <v_end and deleted_at is null),
  'crew_provision',coalesce((select sum(amount) from public.expenses where crew_business_date >= (p_period || '-01')::date and crew_business_date < ((p_period || '-01')::date + interval '1 month')::date and deleted_at is null),0),
  'crew_extra_bonuses',coalesce((select sum(amount) from public.crew_shift_bonuses
    where shift_date >= (p_period || '-01')::date
      and shift_date < ((p_period || '-01')::date + interval '1 month')::date
      and deleted_at is null),0),
  'expenses',coalesce((select sum(amount) from public.expenses
    where occurred_at >=v_start and occurred_at <v_end and deleted_at is null),0),
  'captured_at',now()
 ) into v_snapshot;
 v_snapshot:=v_snapshot||jsonb_build_object(
  'recognized_operating_result',
  coalesce((select sum(cash_paid+card_paid) from public.entries
    where occurred_at>=v_start and occurred_at<v_end and deleted_at is null),0)
   -coalesce((select sum(amount) from public.expenses
    where occurred_at>=v_start and occurred_at<v_end and deleted_at is null),0),
  'salary_expenses',
   coalesce((select sum(amount) from public.expenses where expense_type='راتب'
    and occurred_at>=v_start and occurred_at<v_end and deleted_at is null),0),
  'cash_operating_expenses',
   coalesce((select sum(amount) from public.expenses where payment_source='cash'
    and coalesce(recognition_kind,'operating')<>'salary_accrual'
    and occurred_at>=v_start and occurred_at<v_end and deleted_at is null),0),
  'cash_worker_payouts',
   coalesce((select sum(amount) from public.worker_ledger where kind='payment'
    and payment_source='cash' and occurred_at>=v_start and occurred_at<v_end
    and deleted_at is null and expense_id is null),0),
  'cash_difference',
   coalesce((select sum(cash_difference) from public.carwash_day_settlements
    where business_date >=(p_period||'-01')::date and
      business_date<((p_period||'-01')::date+interval '1 month')::date),0),
  'card_difference',
   coalesce((select sum(card_difference) from public.carwash_day_settlements
    where business_date >=(p_period||'-01')::date and
      business_date<((p_period||'-01')::date+interval '1 month')::date),0),
  'imported_undated_cars',
   (select count(*) from public.entries where occurred_at>=v_start
    and occurred_at<v_end and deleted_at is null and business_date is null),
  'snapshot_policy','recorded_revenue_less_recorded_expenses'
 );

 update public.accounting_months
 set status='approved',version=v.version+1,
     approved_at=now(),approved_by=(select auth.uid()),updated_at=now()
 where id=v.id returning * into v;

 insert into public.accounting_month_report_versions(month_id,version,snapshot,approved_by)
 values(v.id,v.version,v_snapshot,(select auth.uid()));
 return v;
end $function$;
CREATE OR REPLACE FUNCTION private.attach_carwash_business_date()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_date date;v_status text;v_now_date date;v_role text;
begin
 if new.legacy_ref is not null then return new;end if;
 v_role:=private.current_app_role();
 if v_role not in('owner','manager','worker') then
  raise exception 'Carwash membership required';end if;
 v_date:=(new.occurred_at at time zone 'Asia/Riyadh')::date;
 v_now_date:=(now() at time zone 'Asia/Riyadh')::date;
 if v_role='worker' and (v_date>v_now_date or v_date<v_now_date-14) then
  raise exception 'Worker cannot register car with impossible date';end if;
 if new.business_date is not null and new.business_date<>v_date
 then raise exception 'Business date does not match occurred_at in Riyadh';end if;
 new.business_date:=v_date;
 insert into public.carwash_days(business_date)
 values(v_date) on conflict(business_date) do nothing;
 select status into v_status from public.carwash_days
 where business_date=v_date for share;
 if v_status<>'open' then
  raise exception 'Carwash day % is already under review or approved',v_date;end if;
 if v_role='worker' then
  if new.device_id is null then
   raise exception 'Register staff device online before recording a vehicle';end if;
  if not exists(
   select 1 from public.carwash_registered_devices d
   where d.device_id=new.device_id and d.account_id=(select auth.uid())
     and d.active=true
  ) then raise exception 'Unrecognized staff device';end if;
  -- In case the day was created when the device was previously offline.
  insert into public.carwash_day_devices(business_date,device_id,account_id)
  values(v_date,new.device_id,(select auth.uid()))
  on conflict do nothing;
  if not exists(
   select 1 from public.carwash_day_devices d
    where d.business_date=v_date and d.device_id=new.device_id
    and d.account_id=(select auth.uid()) and d.sealed_at is null
  ) then raise exception 'Staff device sealed for this business day';end if;
  update public.carwash_day_devices set last_seen_at=now()
   where business_date=v_date and device_id=new.device_id;
 end if;
 return new;
end
$function$;
CREATE OR REPLACE FUNCTION private.carwash_vehicle_crew_wage(p_gross numeric)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select case when p_gross=15 then 5 else 10 end
$function$;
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
 ), payments as (
  select p.id::text,p.business_date as date,p.cash_paid as cash,p.bank_paid as bank,p.recorded_at as at
  from public.carwash_crew_payroll_payments p,cfg where p.business_date>=cfg.starts_on
  union all
  select 'legacy:'||p.business_date,p.business_date,p.cash_paid,p.bank_paid,p.recorded_at
  from public.carwash_crew_payouts p,cfg
  where p.business_date>=cfg.starts_on and p.cash_paid+p.bank_paid>0
 ), totals as (
  select coalesce((select sum(earned) from days),0) as earned,
   coalesce((select sum(cash+bank) from payments),0) as paid
 )
 select coalesce((select jsonb_build_object(
  'startsOn',cfg.starts_on,'opening',cfg.opening_balance,'earned',t.earned,'paid',t.paid,
  'balance',cfg.opening_balance+t.earned-t.paid,
  'days',coalesce((select jsonb_agg(to_jsonb(days) order by date desc) from days),'[]'::jsonb),
  'payments',coalesce((select jsonb_agg(to_jsonb(payments) order by at desc,id) from payments),'[]'::jsonb)
 ) from cfg cross join totals t),'null'::jsonb)
$function$;
CREATE OR REPLACE FUNCTION public.reopen_carwash_month(p_period text, p_reason text)
 RETURNS accounting_months
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.accounting_months%rowtype;
begin
 if private.current_app_role() <> 'owner' or (select auth.uid()) is null
 then raise exception 'Owner required'; end if;
 if p_reason is null or length(trim(p_reason)) < 10
 then raise exception 'Reopen reason must be at least 10 characters'; end if;
 select * into v from public.accounting_months
 where period=p_period for update;
 if not found or v.status <> 'approved'
 then raise exception 'Only an approved accounting month may be reopened'; end if;
 update public.accounting_months
 set status='reopened',reopen_reason=trim(p_reason),
     reopened_at=now(),reopened_by=(select auth.uid()),updated_at=now()
 where id=v.id returning * into v;
 return v;
end $function$;
CREATE OR REPLACE FUNCTION private.sync_daily_crew_expense(p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_total numeric; v_manager uuid; v_existing uuid;
begin
 if p_day is null or p_day < date '2026-12-03' then return; end if;
 -- The day row serializes concurrent registrations and final approval.
 perform 1 from public.carwash_days where business_date=p_day for update;
 if not found then return; end if;
 if exists(select 1 from public.carwash_days where business_date=p_day and status<>'open') then return;end if;
 select coalesce(sum(private.carwash_vehicle_crew_wage(gross)),0) into v_total from public.entries
  where business_date=p_day and deleted_at is null
    ;
 select id into v_existing from public.expenses where crew_business_date=p_day;
 if v_total=0 then
  if v_existing is not null then update public.expenses set deleted_at=now() where id=v_existing;end if;
  return;
 end if;
 select user_id into v_manager from public.app_members where active and role='manager' limit 1;
 if v_manager is null then raise exception 'Manager required for collective accrual';end if;
 insert into public.expenses(expense_type,amount,notes,occurred_at,created_by,
  recognition_kind,payment_source,crew_business_date,client_mutation_id)
 values('أجور العمال',v_total,'أجور فريق الغسيل ليوم '||p_day::text||' (5 ريالات للسيارة بقيمة 15، و10 ريالات للبقية)',
  (p_day::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',v_manager,
  'salary_accrual',null,p_day,'crew-day:'||p_day::text)
 on conflict (crew_business_date) where crew_business_date is not null
 do update set amount=excluded.amount,notes=excluded.notes,deleted_at=null;
end $function$;

-- Production trigger definition verified against pg_get_triggerdef on 2026-12-12.
-- Amount edits must invoke the same accrual routine as live entries; this fixture is CI-only.
drop trigger if exists carwash_crew_expense_sync on public.entries;
create trigger carwash_crew_expense_sync after insert or delete or update of car_type, business_date, deleted_at, cash_paid, card_paid on public.entries for each row execute function private.sync_daily_crew_entry_trigger();
