-- Candidate only. Apply on isolated restored production schema before any deployment.
-- The two trigger functions below are derived from the inspected production definitions.
-- Do not apply to the older November migration baseline.
begin;
do $check$
begin
 if position('Carwash day % is already under review or approved' in pg_get_functiondef('private.attach_carwash_business_date()'::regprocedure))=0
 or position('status<>''open''' in pg_get_functiondef('private.sync_daily_crew_expense(date)'::regprocedure))=0
 or to_regprocedure('private.carwash_vehicle_crew_wage(numeric)') is null then
  raise exception 'Unexpected production schema: review source before applying';
 end if;
end $check$;
create table private.carwash_late_entry_permit(
 entry_id uuid primary key, business_date date not null, actor uuid not null, tx bigint not null
);
revoke all on private.carwash_late_entry_permit from public, anon, authenticated, service_role;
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
  if not (v_status in ('approved','awaiting_owner') and v_role in ('owner','manager') and exists(
   select 1 from private.carwash_late_entry_permit a
   where a.entry_id=new.id and a.business_date=v_date and a.actor=auth.uid()
    and a.tx=txid_current() and new.created_by=a.actor
  )) then
   raise exception 'Carwash day % is already under review or approved',v_date;
  end if;
 end if;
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
 if exists(select 1 from public.carwash_days where business_date=p_day and status<>'open')
 and not exists(select 1 from private.carwash_late_entry_permit a
  where a.business_date=p_day and a.actor=auth.uid() and a.tx=txid_current()) then return;end if;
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
-- Read-only impact; the exact reviewed values must still match under transaction locks.
create or replace function private.carwash_archived_vehicle_impact(p_day date,p_cash numeric,p_card numeric)
returns jsonb language plpgsql security definer set search_path='' as $impact$
declare
 v_period text:=to_char(p_day,'YYYY-MM'); v_month public.accounting_months%rowtype;
 v_settlement public.carwash_day_settlements%rowtype; v_day public.carwash_days%rowtype;
 v_count integer; v_cash numeric; v_card numeric; v_crew numeric;
begin
 if auth.uid() is null or not exists(select 1 from public.app_members
 where user_id=auth.uid() and active and role in ('owner','manager')) then raise exception 'صلاحية المدير مطلوبة';end if;
 if p_day is null or p_day >= (now() at time zone 'Asia/Riyadh')::date
 or p_cash is null or p_card is null or p_cash<0 or p_card<0
 or round(p_cash,2)<>p_cash or round(p_card,2)<>p_card
 or p_cash+p_card<=0 or p_cash+p_card>5000 then raise exception 'راجع التاريخ والمبالغ';end if;
 select * into v_day from public.carwash_days where business_date=p_day;
 if not found or v_day.status not in ('approved','awaiting_owner') then raise exception 'اليوم ليس في الأرشيف أو بانتظار الاعتماد';end if;
 select * into v_month from public.accounting_months where period=v_period;
 select * into v_settlement from public.carwash_day_settlements where business_date=p_day;
 select count(*),coalesce(sum(cash_paid),0),coalesce(sum(card_paid),0)
 into v_count,v_cash,v_card from public.entries where business_date=p_day and deleted_at is null;
 v_crew:=case when exists(select 1 from public.carwash_crew_payroll where p_day>=starts_on)
 then private.carwash_vehicle_crew_wage(p_cash+p_card) else 0 end;
 return jsonb_build_object('day',p_day,'day_status',v_day.status,'period',v_period,'month_status',coalesce(v_month.status,'open'),
 'month_version',coalesce(v_month.version,0),'cars',v_count,'cash',v_cash,'card',v_card,
 'add_cash',p_cash,'add_card',p_card,'crew_delta',v_crew,'settlement_exists',v_settlement.id is not null,
 'actual_cash',v_settlement.actual_cash,'terminal_card',v_settlement.terminal_card,
 'cash_difference_after',case when v_settlement.id is not null then v_settlement.actual_cash-v_cash-p_cash end,
 'card_difference_after',case when v_settlement.id is not null then v_settlement.terminal_card-v_card-p_card end);
end $impact$;
revoke all on function private.carwash_archived_vehicle_impact(date,numeric,numeric) from public,anon,authenticated,service_role;
grant execute on function private.carwash_archived_vehicle_impact(date,numeric,numeric) to authenticated;
create or replace function public.carwash_archived_vehicle_impact(p_day date,p_cash numeric,p_card numeric)
returns jsonb language sql security invoker set search_path='' as $wrap$
 select private.carwash_archived_vehicle_impact(p_day,p_cash,p_card);
$wrap$;
revoke all on function public.carwash_archived_vehicle_impact(date,numeric,numeric) from public,anon,authenticated,service_role;
grant execute on function public.carwash_archived_vehicle_impact(date,numeric,numeric) to authenticated;
create or replace function private.add_carwash_archived_vehicle(
 p_id uuid,p_day date,p_preset uuid,p_cash numeric,p_card numeric,p_reason text,p_confirmed_impact jsonb
) returns jsonb language plpgsql security definer set search_path='' as $fn$
declare
 v_actor uuid:=auth.uid(); v_day public.carwash_days%rowtype; v_preset public.entry_presets%rowtype;
 v_old public.entries%rowtype; v_notes text; v_key text; v_cash numeric;v_card numeric;
 v_count integer; v_crew numeric; v_settlement boolean;
 v_period text:=to_char(p_day,'YYYY-MM'); v_month public.accounting_months%rowtype;
 v_impact jsonb; v_crew_before numeric; v_crew_after numeric; v_delta numeric; v_reapproved boolean:=false;
begin
 if v_actor is null or not exists(select 1 from public.app_members where user_id=v_actor and active and role in ('owner','manager')) then
  raise exception 'صلاحية المدير مطلوبة';
 end if;
 if p_confirmed_impact is null or jsonb_typeof(p_confirmed_impact)<>'object' or p_id is null or p_preset is null or p_day is null or p_day >= (now() at time zone 'Asia/Riyadh')::date
 or p_cash is null or p_card is null or p_cash<0 or p_card<0 or p_cash>5000 or p_card>5000
 or round(p_cash,2)<>p_cash or round(p_card,2)<>p_card or p_cash+p_card<=0 or p_cash+p_card>5000
 or length(trim(coalesce(p_reason,'')))<5 or length(trim(p_reason))>500 then
  raise exception 'راجع التاريخ والمبالغ وسبب الإضافة';
 end if;
 v_notes:='إضافة متأخرة — '||trim(p_reason);
 v_key:='late-car:'||p_id::text||':'||p_preset::text||':'||md5(p_confirmed_impact::text);
 perform pg_advisory_xact_lock(41920261204);
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into v_old from public.entries where id=p_id;
 if found then
  if v_old.client_mutation_id is distinct from v_key or v_old.created_by is distinct from v_actor
   or v_old.business_date is distinct from p_day or v_old.cash_paid is distinct from p_cash
   or v_old.card_paid is distinct from p_card or v_old.notes is distinct from v_notes or v_old.deleted_at is not null then
   raise exception 'معرف الطلب مستخدم ببيانات مختلفة';
  end if;
  select * into v_month from public.accounting_months where period=v_period;
  return jsonb_build_object('ok',true,'id',p_id,'replayed',true,'day',p_day,'period',v_period,
  'month_reapproved',p_confirmed_impact->>'month_status'='approved','month_version',coalesce(v_month.version,0),
  'crew_delta',(p_confirmed_impact->>'crew_delta')::numeric,'settlement_exists',p_confirmed_impact->'settlement_exists');
 end if;
 select * into v_day from public.carwash_days where business_date=p_day for update;
 if not found or v_day.status not in ('approved','awaiting_owner') then raise exception 'اختر يومًا معتمدًا أو بانتظار الاعتماد';end if;
 -- Serialize with monthly close, including months that do not yet have a row.
 insert into public.accounting_months(period) values(v_period) on conflict(period) do nothing;
 select * into v_month from public.accounting_months where period=v_period for update;
 v_impact:=private.carwash_archived_vehicle_impact(p_day,p_cash,p_card);
 if v_impact is distinct from p_confirmed_impact then
  raise exception 'تغيرت الأرقام أو حالة الشهر؛ راجع الأثر ووافق من جديد';
 end if;
 v_delta:=(v_impact->>'crew_delta')::numeric;
 select coalesce(sum(amount),0) into v_crew_before from public.expenses where crew_business_date=p_day and deleted_at is null;
 if v_month.status='approved' then
  perform public.reopen_carwash_month(v_period,'إضافة سيارة بعد الاعتماد: '||trim(p_reason));
  v_reapproved:=true;
 end if;
 select * into v_preset from public.entry_presets where id=p_preset and active for share;
 if not found then raise exception 'الخدمة غير متاحة';end if;
 if exists(select 1 from public.settings where key='inventory_auto_materials_enabled' and value='true'::jsonb)
 and exists(select 1 from public.carwash_inventory_recipes where active and car_type=v_preset.car_type and service_type=v_preset.service_type) then
  raise exception 'تحتاج الإضافة التاريخية مراجعة حركة المواد قبل تسجيلها';
 end if;
 insert into private.carwash_late_entry_permit values(p_id,p_day,v_actor,txid_current());
 insert into public.entries(id,car_type,service_type,cash_paid,card_paid,notes,occurred_at,business_date,created_by,client_mutation_id)
 values(p_id,v_preset.car_type,v_preset.service_type,p_cash,p_card,v_notes,
  (p_day::timestamp+interval '23 hours 59 minutes') at time zone 'Asia/Riyadh',p_day,v_actor,v_key);
 -- Archived work is classified as completed; actual event time is now, not a claimed historic delivery time.
 insert into public.carwash_entry_readiness(entry_id,status,last_actor,changed_by,updated_at)
 values(p_id,'delivered','manager',v_actor,now());
 insert into public.carwash_readiness_events(entry_id,event_type,actor_type,actor_user,meta)
 values(p_id,'delivered','manager',v_actor,jsonb_build_object('source','archived_vehicle_registration','business_date',p_day,'actual_delivery_time_unknown',true));
 select count(*),coalesce(sum(cash_paid),0),coalesce(sum(card_paid),0),
 coalesce(sum(case when p_day>=date '2026-12-03' then private.carwash_vehicle_crew_wage(gross)
  when car_type in ('سيارة صغيرة','سيارة كبيرة','شاحنة') then 10 else 0 end),0)
 into v_count,v_cash,v_card,v_crew from public.entries where business_date=p_day and deleted_at is null;
 -- Reconcile recorded sales, never invent counted cash/card or a historical settlement.
 -- Existing audit trigger retains the original settlement before this authorized amendment.
 update public.carwash_day_settlements set
  cars=v_count,recorded_cash=v_cash,recorded_card=v_card,expected_cash=v_cash,collective_tens=v_crew,
  cash_difference=actual_cash-v_cash,card_difference=terminal_card-v_card,
  difference_reason=concat_ws(E'\n',nullif(difference_reason,''),'إضافة سيارة بعد الاعتماد: '||trim(p_reason)),
  variance_approved_by=case when v_day.status='approved' and (actual_cash<>v_cash or terminal_card<>v_card) then v_actor else null end,
  variance_approved_at=case when v_day.status='approved' and (actual_cash<>v_cash or terminal_card<>v_card) then now() else null end
 where business_date=p_day;
 v_settlement:=found;
 select coalesce(sum(amount),0) into v_crew_after from public.expenses where crew_business_date=p_day and deleted_at is null;
 if v_crew_after-v_crew_before<>v_delta then
  raise exception 'لم تتطابق زيادة استحقاق الفريق؛ لم تحفظ العملية';
 end if;
 if v_reapproved then
  select * into v_month from public.approve_carwash_month(v_period);
  if v_month.status<>'approved' or v_month.version<>(v_impact->>'month_version')::integer+1
  or not exists(select 1 from public.accounting_month_report_versions where month_id=v_month.id and version=v_month.version) then
   raise exception 'لم يتأكد تحديث التقرير الشهري';
  end if;
 end if;
 delete from private.carwash_late_entry_permit where entry_id=p_id and tx=txid_current();
 return jsonb_build_object('ok',true,'id',p_id,'replayed',false,'day',p_day,'period',v_period,'month_reapproved',v_reapproved,'month_version',v_month.version,'crew_delta',v_delta,'settlement_exists',v_settlement,'cars',v_count,'cash',v_cash,'card',v_card);
end $fn$;
revoke all on function private.add_carwash_archived_vehicle(uuid,date,uuid,numeric,numeric,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.add_carwash_archived_vehicle(uuid,date,uuid,numeric,numeric,text,jsonb) to authenticated;
-- Public invoker wrapper exposes only the guarded private function.
create or replace function public.carwash_add_archived_vehicle(p_id uuid,p_day date,p_preset uuid,p_cash numeric,p_card numeric,p_reason text,p_confirmed_impact jsonb)
returns jsonb language sql security invoker set search_path='' as $wrap$
 select private.add_carwash_archived_vehicle(p_id,p_day,p_preset,p_cash,p_card,p_reason,p_confirmed_impact);
$wrap$;
revoke all on function public.carwash_add_archived_vehicle(uuid,date,uuid,numeric,numeric,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.carwash_add_archived_vehicle(uuid,date,uuid,numeric,numeric,text,jsonb) to authenticated;

-- All dates: a guarded logical cancellation, never a physical DELETE.
CREATE OR REPLACE FUNCTION private.freeze_carwash_settled_day()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_status text;v_old_day date;v_new_day date;
begin
 v_old_day:=old.business_date;
 if v_old_day is null then return new;end if;
 v_new_day:=(new.occurred_at at time zone 'Asia/Riyadh')::date;
 if new.business_date is distinct from v_old_day or v_new_day<>v_old_day
 then raise exception 'Cannot move a recorded car across business dates';end if;
 select status into v_status from public.carwash_days
 where business_date=v_old_day for share;
 if v_status<>'open' and not (
  old.deleted_at is null and new.deleted_at is not null
  and new.car_type is not distinct from old.car_type
  and new.service_type is not distinct from old.service_type
  and new.cash_paid is not distinct from old.cash_paid
  and new.card_paid is not distinct from old.card_paid
  and new.discount_amount is not distinct from old.discount_amount
  and new.occurred_at is not distinct from old.occurred_at
  and new.addon_ids is not distinct from old.addon_ids
  and exists(select 1 from private.carwash_late_entry_permit p
   where p.entry_id=old.id and p.business_date=v_old_day and p.actor=auth.uid() and p.tx=txid_current())
 ) then raise exception 'Approved/reviewed day is frozen';end if;
 return new;
end
$function$;
create or replace function private.carwash_vehicle_delete_impact(p_entry uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare e public.entries%rowtype; d public.carwash_days%rowtype; m public.accounting_months%rowtype; s public.carwash_day_settlements%rowtype; n integer; c numeric; k numeric; w numeric; v_period text;
begin
 if auth.uid() is null or not exists(select 1 from public.app_members where user_id=auth.uid() and active and role in ('manager','owner')) then raise exception 'صلاحية المدير مطلوبة';end if;
 select * into e from public.entries where id=p_entry and deleted_at is null;
 if not found or e.business_date is null then raise exception 'السيارة غير موجودة أو محذوفة';end if;
 if e.shift_id is not null or exists(select 1 from public.carwash_inventory_movements where entry_id=e.id) then raise exception 'هذه السيارة مرتبطة بحركة مخزون أو وردية قديمة وتحتاج تسوية مستقلة';end if;
 select * into d from public.carwash_days where business_date=e.business_date;
 if not found then raise exception 'اليوم غير موجود';end if;
 v_period:=to_char(e.business_date,'YYYY-MM');
 select * into m from public.accounting_months where accounting_months.period=v_period;
 select * into s from public.carwash_day_settlements where business_date=e.business_date;
 select count(*),coalesce(sum(cash_paid),0),coalesce(sum(card_paid),0) into n,c,k from public.entries where business_date=e.business_date and deleted_at is null;
 w:=case when exists(select 1 from public.carwash_crew_payroll where e.business_date>=starts_on) then private.carwash_vehicle_crew_wage(e.gross) else 0 end;
 return jsonb_build_object('entry_id',e.id,'day',e.business_date,'day_status',d.status,'period',v_period,
 'month_status',coalesce(m.status,'open'),'month_version',coalesce(m.version,0),
 'cars',n,'cash',c,'card',k,'remove_cash',e.cash_paid,'remove_card',e.card_paid,'crew_delta',-w,
 'settlement_exists',s.id is not null,'actual_cash',s.actual_cash,'terminal_card',s.terminal_card,
 'cash_difference_after',case when s.id is not null then s.actual_cash-c+e.cash_paid end,
 'card_difference_after',case when s.id is not null then s.terminal_card-k+e.card_paid end);
end $fn$;
revoke all on function private.carwash_vehicle_delete_impact(uuid) from public,anon,authenticated,service_role;
grant execute on function private.carwash_vehicle_delete_impact(uuid) to authenticated;
create or replace function public.carwash_vehicle_delete_impact(p_entry uuid)
returns jsonb language sql security invoker set search_path='' as $fn$
 select private.carwash_vehicle_delete_impact(p_entry);
$fn$;
revoke all on function public.carwash_vehicle_delete_impact(uuid) from public,anon,authenticated,service_role;
grant execute on function public.carwash_vehicle_delete_impact(uuid) to authenticated;
create or replace function private.carwash_delete_vehicle(p_entry uuid,p_request uuid,p_reason text,p_confirmed_impact jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare actor uuid:=auth.uid(); e public.entries%rowtype; d public.carwash_days%rowtype; m public.accounting_months%rowtype;
 v_period text; impact jsonb; tag text; before_w numeric; after_w numeric; delta numeric; n integer; c numeric; k numeric; w numeric; revised boolean:=false;
begin
 if actor is null or not exists(select 1 from public.app_members where user_id=actor and active and role in ('manager','owner')) then raise exception 'صلاحية المدير مطلوبة';end if;
 if p_entry is null or p_request is null or length(trim(coalesce(p_reason,'')))<5 or length(trim(p_reason))>500 or p_confirmed_impact is null or jsonb_typeof(p_confirmed_impact)<>'object' then raise exception 'راجع سبب الحذف والتأكيد';end if;
 perform pg_advisory_xact_lock(41920261204);
 tag:='حذف موثق ['||p_request::text||'] — '||trim(p_reason);
 select * into e from public.entries where id=p_entry;
 if not found or e.business_date is null then raise exception 'السيارة غير موجودة';end if;
 select * into d from public.carwash_days where business_date=e.business_date for update;
 if not found then raise exception 'اليوم غير موجود';end if;
 v_period:=to_char(e.business_date,'YYYY-MM');
 insert into public.accounting_months(period) values(v_period) on conflict(period) do nothing;
 select * into m from public.accounting_months where period=v_period for update;
 select * into e from public.entries where id=p_entry for update;
 if e.deleted_at is not null then
  if position(tag in coalesce(e.notes,''))=0 then raise exception 'السيارة محذوفة بالفعل؛ حدّث الصفحة';end if;
  return jsonb_build_object('ok',true,'replayed',true,'day',e.business_date,'period',v_period,'month_reapproved',p_confirmed_impact->>'month_status'='approved','crew_delta',(p_confirmed_impact->>'crew_delta')::numeric);
 end if;
 impact:=private.carwash_vehicle_delete_impact(p_entry);
 if impact is distinct from p_confirmed_impact then raise exception 'تغيرت الأرقام أو حالة اليوم؛ راجع الأثر ووافق من جديد';end if;
 delta:=(impact->>'crew_delta')::numeric;
 select coalesce(sum(amount),0) into before_w from public.expenses where crew_business_date=e.business_date and deleted_at is null;
 if m.status='approved' then
  perform public.reopen_carwash_month(v_period,tag); revised:=true;
 end if;
 insert into private.carwash_late_entry_permit values(e.id,e.business_date,actor,txid_current());
 update public.entries set deleted_at=now(),notes=concat_ws(E'\n',nullif(notes,''),tag) where id=e.id and deleted_at is null;
 if not found then raise exception 'لم يتأكد حذف السيارة';end if;
 select count(*),coalesce(sum(cash_paid),0),coalesce(sum(card_paid),0),
 coalesce(sum(case when e.business_date>=date '2026-12-03' then private.carwash_vehicle_crew_wage(gross) when car_type in ('سيارة صغيرة','سيارة كبيرة','شاحنة') then 10 else 0 end),0)
 into n,c,k,w from public.entries where business_date=e.business_date and deleted_at is null;
 update public.carwash_day_settlements set cars=n,recorded_cash=c,recorded_card=k,expected_cash=c,collective_tens=w,
 cash_difference=actual_cash-c,card_difference=terminal_card-k,
 difference_reason=concat_ws(E'\n',nullif(difference_reason,''),tag),
 variance_approved_by=case when d.status='approved' and (actual_cash<>c or terminal_card<>k) then actor else null end,
 variance_approved_at=case when d.status='approved' and (actual_cash<>c or terminal_card<>k) then now() else null end
 where business_date=e.business_date;
 select coalesce(sum(amount),0) into after_w from public.expenses where crew_business_date=e.business_date and deleted_at is null;
 if after_w-before_w<>delta then raise exception 'لم تتطابق تسوية استحقاق الفريق؛ لم يحفظ الحذف';end if;
 if revised then
  select * into m from public.approve_carwash_month(v_period);
  if m.status<>'approved' or m.version<>(impact->>'month_version')::integer+1
   or not exists(select 1 from public.accounting_month_report_versions where month_id=m.id and version=m.version) then raise exception 'لم يتأكد تحديث الشهر';end if;
 end if;
 delete from private.carwash_late_entry_permit where entry_id=e.id and tx=txid_current();
 return jsonb_build_object('ok',true,'replayed',false,'day',e.business_date,'period',v_period,'month_reapproved',revised,'crew_delta',delta,'cars',n,'cash',c,'card',k);
end $fn$;
revoke all on function private.carwash_delete_vehicle(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.carwash_delete_vehicle(uuid,uuid,text,jsonb) to authenticated;
create or replace function public.carwash_delete_vehicle(p_entry uuid,p_request uuid,p_reason text,p_confirmed_impact jsonb)
returns jsonb language sql security invoker set search_path='' as $fn$
 select private.carwash_delete_vehicle(p_entry,p_request,p_reason,p_confirmed_impact);
$fn$;
revoke all on function public.carwash_delete_vehicle(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.carwash_delete_vehicle(uuid,uuid,text,jsonb) to authenticated;

commit;
