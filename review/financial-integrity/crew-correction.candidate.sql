-- Manager-authorized correction only; never erase original audit, or infer a refund.
alter table public.carwash_crew_payroll_payments add column deleted_at timestamptz;
create table private.crew_correction_permits(id uuid primary key, actor uuid not null, tx bigint not null);
revoke all on private.crew_correction_permits from public,anon,authenticated,service_role;
create or replace function private.crew_correction_allowed(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $fn$
 select exists(select 1 from private.crew_correction_permits where id=p_id and actor=auth.uid() and tx=txid_current());
$fn$;
revoke all on function private.crew_correction_allowed(uuid) from public,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.guard_cash_movement_period()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_status text;v_month text;
begin
 if private.crew_correction_allowed(new.id) then return new;end if;
 if TG_OP='UPDATE' then
  select status into v_status from public.carwash_days
   where business_date=OLD.business_date;
  if v_status='approved' then raise exception 'Cash movement day already approved';end if;
  select status into v_status from public.accounting_months
   where period=to_char(OLD.business_date,'YYYY-MM');
  if v_status='approved' then raise exception 'Cash movement month already approved';end if;
 end if;
 select status into v_status from public.carwash_days
 where business_date=NEW.business_date for share;
 if v_status='approved' or v_status='awaiting_owner' then
  raise exception 'Cash movement day not open';end if;
 select status into v_status from public.accounting_months
  where period=to_char(NEW.business_date,'YYYY-MM');
 if v_status='approved' then raise exception 'Cash movement month already approved';end if;
 if NEW.business_date>(now() at time zone 'Asia/Riyadh')::date then
  raise exception 'Cash movement cannot be future dated';end if;
 return NEW;
end $function$;
CREATE OR REPLACE FUNCTION private.guard_crew_payroll_cash()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if TG_OP='UPDATE' and private.crew_correction_allowed(old.id) then return new;end if;
 if exists(select 1 from public.carwash_crew_payroll_payments where cash_movement_id=old.id)
 then raise exception 'Crew payroll movements are immutable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $function$;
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
  from public.carwash_crew_payroll_payments p,cfg where p.business_date>=cfg.starts_on and p.deleted_at is null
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
  'crew_payroll_paid',coalesce((select sum(cash_paid+bank_paid) from public.carwash_crew_payroll_payments where deleted_at is null and business_date >= (p_period||'-01')::date and business_date < ((p_period||'-01')::date+interval '1 month')::date),0),
  'crew_payroll_cash',coalesce((select sum(cash_paid) from public.carwash_crew_payroll_payments where deleted_at is null and business_date >= (p_period||'-01')::date and business_date < ((p_period||'-01')::date+interval '1 month')::date),0),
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
create or replace function private.guard_paid_crew_bonus() returns trigger language plpgsql security definer set search_path='' as $fn$
begin
 perform pg_advisory_xact_lock(41920261204);
 if TG_OP='DELETE' then raise exception 'استخدم التصحيح الموثق';end if;
 if private.crew_correction_allowed(old.id) then return new;end if;
 if exists(select 1 from public.carwash_crew_bonus_allocations where bonus_id=old.id) and new is distinct from old then raise exception 'لا يمكن تعديل المكافأة مباشرة؛ استخدم التصحيح الموثق';end if;
 return new;
end $fn$;
create trigger crew_payroll_payment_audit after insert or update or delete on public.carwash_crew_payroll_payments for each row execute function private.audit_row();
create or replace function private.crew_correction_preview(p_kind text,p_id uuid,p_void boolean,p_cash numeric,p_bank numeric,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_day date; v_before jsonb; v_delta numeric; v_balance numeric; v_status text; v_version integer; v_period text; v_old numeric; v_paid numeric; v_cash_id uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.app_members where user_id=auth.uid() and active and role in ('manager','owner')) then raise exception 'صلاحية المدير مطلوبة';end if;
 if p_id is null or p_void is null or p_kind is null or p_kind not in ('payment','bonus') or p_cash is null or p_bank is null or p_note is null or p_cash<0 or p_bank<0 or p_cash+p_bank>100000 or round(p_cash,2)<>p_cash or round(p_bank,2)<>p_bank or length(p_note)>500 or (not p_void and p_cash+p_bank<=0) or (p_kind='bonus' and (p_bank<>0 or (not p_void and length(trim(p_note))<5))) then raise exception 'راجع المبلغ والبيانات';end if;
 if p_kind='payment' then
  select to_jsonb(p),p.business_date,p.cash_paid+p.bank_paid,p.cash_movement_id into v_before,v_day,v_old,v_cash_id from public.carwash_crew_payroll_payments p where p.id=p_id and p.deleted_at is null;
  v_delta:=v_old-case when p_void then 0 else p_cash+p_bank end;
  if v_cash_id is not null and not exists(select 1 from public.carwash_cash_movements m where m.id=v_cash_id and m.deleted_at is null and m.business_date=v_day and m.direction='out' and m.amount=(v_before->>'cash_paid')::numeric) then raise exception 'حركة الصرف المرتبطة غير مطابقة';end if;
 else
  select to_jsonb(b),b.shift_date,b.amount into v_before,v_day,v_old from public.crew_shift_bonuses b where b.id=p_id and b.deleted_at is null;
  v_delta:=case when p_void then 0 else p_cash end-v_old;
  if v_day>(now() at time zone 'Asia/Riyadh')::date then v_delta:=0;end if;
 end if;
 if v_before is null then raise exception 'العملية غير موجودة أو ملغاة';end if;
 if not exists(select 1 from public.carwash_crew_payroll c where v_day>=c.starts_on) then v_delta:=0;end if;
 v_period:=to_char(v_day,'YYYY-MM');
 select status,version into v_status,v_version from public.accounting_months where period=v_period;
 select (public.carwash_crew_statement()->>'balance')::numeric into v_balance;
 if v_balance is null then raise exception 'كشف الفريق غير مهيأ';end if;
 select coalesce(sum(amount),0) into v_paid from public.carwash_crew_bonus_allocations where (p_kind='bonus' and bonus_id=p_id) or (p_kind='payment' and payout_id=p_id);
 return jsonb_build_object('kind',p_kind,'id',p_id,'day',v_day,'period',v_period,'month_status',coalesce(v_status,'open'),'month_version',coalesce(v_version,0),'before',v_before,'void',p_void,'cash',p_cash,'bank',p_bank,'note',p_note,'allocated',v_paid,'balance_before',v_balance,'balance_after',v_balance+v_delta);
end $fn$;
create or replace function private.rebuild_crew_bonus_allocations() returns void language plpgsql security definer set search_path='' as $fn$
declare p record; b record; remaining numeric; allocation numeric;
begin
 perform pg_advisory_xact_lock(41920261204);
 delete from public.carwash_crew_bonus_allocations a where a.bonus_id is not null and a.payout_id is not null;
 for p in select x.* from public.carwash_crew_payroll_payments x cross join public.carwash_crew_payroll c where x.deleted_at is null and x.business_date>=c.starts_on order by x.recorded_at,x.id loop
  remaining:=p.cash_paid+p.bank_paid;
  for b in select x.id,x.amount-coalesce((select sum(a.amount) from public.carwash_crew_bonus_allocations a where a.bonus_id=x.id),0) due from public.crew_shift_bonuses x cross join public.carwash_crew_payroll c where x.deleted_at is null and x.shift_date>=c.starts_on and x.shift_date<=p.business_date and x.created_at<=p.recorded_at order by x.shift_date,x.created_at,x.id loop
   exit when remaining<=0; allocation:=least(remaining,b.due);
   if allocation>0 then insert into public.carwash_crew_bonus_allocations values(b.id,p.id,allocation);remaining:=remaining-allocation;end if;
  end loop;
 end loop;
end $fn$;
revoke all on function private.rebuild_crew_bonus_allocations() from public,anon,authenticated,service_role;
create or replace function private.crew_apply_correction(p_request uuid,p_kind text,p_id uuid,p_void boolean,p_cash numeric,p_bank numeric,p_note text,p_reason text,p_confirmed jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare v_actor uuid:=auth.uid(); v_impact jsonb; v_previous jsonb; v_receipt jsonb; v_day date; v_period text; v_month public.accounting_months%rowtype; v_move uuid; v_old_move uuid; v_old_alloc jsonb; v_new_alloc jsonb; v_new_row jsonb; v_revision boolean:=false; v_balance numeric; v_params jsonb;
begin
 if v_actor is null or not exists(select 1 from public.app_members where user_id=v_actor and active and role in ('manager','owner')) then raise exception 'صلاحية المدير مطلوبة';end if;
 if p_request is null or p_confirmed is null or length(trim(coalesce(p_reason,'')))<5 or length(trim(p_reason))>500 then raise exception 'اكتب سبب التصحيح ووافق على أثره';end if;
 perform pg_advisory_xact_lock(41920261204);
 v_params:=jsonb_build_object('kind',p_kind,'id',p_id,'void',p_void,'cash',p_cash,'bank',p_bank,'note',p_note,'reason',trim(p_reason),'confirmed',p_confirmed);
 select after_row into v_previous from public.audit_events where table_name='crew_financial_correction' and row_id=p_request::text and actor_id=v_actor order by id desc limit 1;
 if found then
  if v_previous->'params' is distinct from v_params then raise exception 'معرف الطلب مستخدم ببيانات مختلفة';end if;
  return v_previous->'receipt';
 end if;
 v_day:=(p_confirmed->>'day')::date;v_period:=to_char(v_day,'YYYY-MM');
 perform 1 from public.carwash_days where business_date=v_day for update;
 insert into public.accounting_months(period) values(v_period) on conflict(period) do nothing;
 select * into v_month from public.accounting_months where period=v_period for update;
 v_impact:=private.crew_correction_preview(p_kind,p_id,p_void,p_cash,p_bank,p_note);
 if v_impact is distinct from p_confirmed then raise exception 'تغيرت البيانات؛ راجع الأثر ووافق من جديد';end if;
 if v_month.status='approved' then perform public.reopen_carwash_month(v_period,trim(p_reason));v_revision:=true;end if;
 select coalesce(jsonb_agg(to_jsonb(a) order by bonus_id,payout_id),'[]'::jsonb) into v_old_alloc from public.carwash_crew_bonus_allocations a;
 insert into private.crew_correction_permits values(p_id,v_actor,txid_current());
 if p_kind='bonus' then
  if p_void then update public.crew_shift_bonuses set deleted_at=now() where id=p_id and deleted_at is null returning to_jsonb(crew_shift_bonuses) into v_new_row;
  else update public.crew_shift_bonuses set amount=p_cash,reason=trim(p_note) where id=p_id and deleted_at is null returning to_jsonb(crew_shift_bonuses) into v_new_row;end if;
 else
  v_old_move:=(v_impact->'before'->>'cash_movement_id')::uuid;
  if v_old_move is not null then
   insert into private.crew_correction_permits values(v_old_move,v_actor,txid_current());
   if p_void or p_cash=0 then update public.carwash_cash_movements set deleted_at=now() where id=v_old_move;
   else update public.carwash_cash_movements set amount=p_cash where id=v_old_move;v_move:=v_old_move;end if;
  elsif not p_void and p_cash>0 then
   v_move:=gen_random_uuid();
   insert into private.crew_correction_permits values(v_move,v_actor,txid_current());
   insert into public.carwash_cash_movements(id,business_date,direction,amount,reason,created_by,occurred_at) values(v_move,v_day,'out',p_cash,'تصحيح صرف رصيد أجور الفريق',v_actor,(v_day::timestamp+interval '12 hours') at time zone 'Asia/Riyadh');
  end if;
  if p_void then update public.carwash_crew_payroll_payments set deleted_at=now() where id=p_id and deleted_at is null returning to_jsonb(carwash_crew_payroll_payments) into v_new_row;
  else update public.carwash_crew_payroll_payments set cash_paid=p_cash,bank_paid=p_bank,note=trim(p_note),cash_movement_id=v_move where id=p_id and deleted_at is null returning to_jsonb(carwash_crew_payroll_payments) into v_new_row;end if;
 end if;
 if v_new_row is null then raise exception 'لم يتم التصحيح';end if;
 perform private.rebuild_crew_bonus_allocations();
 select coalesce(jsonb_agg(to_jsonb(a) order by bonus_id,payout_id),'[]'::jsonb) into v_new_alloc from public.carwash_crew_bonus_allocations a;
 select (public.carwash_crew_statement()->>'balance')::numeric into v_balance;
 if v_balance is distinct from (v_impact->>'balance_after')::numeric then raise exception 'لم تتطابق تسوية الرصيد';end if;
 -- Treasury net is informational only. Sales and physically counted money are untouched.
 if p_kind='payment' then update public.carwash_day_settlements set cash_movements_net=(select coalesce(sum(case when direction='in' then amount else -amount end),0) from public.carwash_cash_movements where business_date=v_day and deleted_at is null) where business_date=v_day;end if;
 if v_revision then select * into v_month from public.approve_carwash_month(v_period);if v_month.status<>'approved' or v_month.version<>(v_impact->>'month_version')::integer+1 then raise exception 'لم يتأكد تحديث الشهر';end if;end if;
 delete from private.crew_correction_permits where actor=v_actor and tx=txid_current();
 v_receipt:=jsonb_build_object('ok',true,'balance',v_balance,'period',v_period,'month_reapproved',v_revision);
 insert into public.audit_events(table_name,row_id,action,actor_id,before_row,after_row) values('crew_financial_correction',p_request::text,'UPDATE',v_actor,jsonb_build_object('row',v_impact->'before','allocations',v_old_alloc),jsonb_build_object('params',v_params,'row',v_new_row,'allocations',v_new_alloc,'receipt',v_receipt));
 return v_receipt;
end $fn$;
revoke all on function private.crew_correction_preview(text,uuid,boolean,numeric,numeric,text) from public,anon,authenticated,service_role;
grant execute on function private.crew_correction_preview(text,uuid,boolean,numeric,numeric,text) to authenticated;
create or replace function public.crew_correction_preview(p_kind text,p_id uuid,p_void boolean,p_cash numeric,p_bank numeric,p_note text) returns jsonb language sql security invoker set search_path='' as $fn$ select private.crew_correction_preview(p_kind,p_id,p_void,p_cash,p_bank,p_note); $fn$;
revoke all on function public.crew_correction_preview(text,uuid,boolean,numeric,numeric,text) from public,anon,authenticated,service_role;
grant execute on function public.crew_correction_preview(text,uuid,boolean,numeric,numeric,text) to authenticated;
revoke all on function private.crew_apply_correction(uuid,text,uuid,boolean,numeric,numeric,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.crew_apply_correction(uuid,text,uuid,boolean,numeric,numeric,text,text,jsonb) to authenticated;
create or replace function public.crew_apply_correction(p_request uuid,p_kind text,p_id uuid,p_void boolean,p_cash numeric,p_bank numeric,p_note text,p_reason text,p_confirmed jsonb) returns jsonb language sql security invoker set search_path='' as $fn$ select private.crew_apply_correction(p_request,p_kind,p_id,p_void,p_cash,p_bank,p_note,p_reason,p_confirmed); $fn$;
revoke all on function public.crew_apply_correction(uuid,text,uuid,boolean,numeric,numeric,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.crew_apply_correction(uuid,text,uuid,boolean,numeric,numeric,text,text,jsonb) to authenticated;
