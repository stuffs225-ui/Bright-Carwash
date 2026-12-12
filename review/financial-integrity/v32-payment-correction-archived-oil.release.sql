-- Additive release: no row mutation on installation and no replacement of existing archive routines.
begin;
create or replace function private.add_carwash_archived_oil(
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
 if p_cash<>20 or p_card<>0 then raise exception 'Oil invoice requires exactly 20 cash';end if;
 v_notes:='إضافة متأخرة — '||trim(p_reason);
 v_key:='late-oil:'||p_id::text||':'||p_preset::text||':'||md5(p_confirmed_impact::text);
 perform pg_advisory_xact_lock(41920261204);
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into v_old from public.entries where id=p_id;
 if found then
  if v_old.client_mutation_id is distinct from v_key or v_old.created_by is distinct from v_actor
   or v_old.business_date is distinct from p_day or v_old.cash_paid is distinct from p_cash
   or v_old.card_paid is distinct from p_card or v_old.collection_source is distinct from 'oil_invoice' or v_old.notes is distinct from v_notes or v_old.deleted_at is not null then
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
 insert into public.entries(id,car_type,service_type,cash_paid,card_paid,notes,occurred_at,business_date,created_by,client_mutation_id,collection_source)
 values(p_id,v_preset.car_type,v_preset.service_type,p_cash,p_card,v_notes,
  (p_day::timestamp+interval '23 hours 59 minutes') at time zone 'Asia/Riyadh',p_day,v_actor,v_key,'oil_invoice');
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
revoke all on function private.add_carwash_archived_oil(uuid,date,uuid,numeric,numeric,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.add_carwash_archived_oil(uuid,date,uuid,numeric,numeric,text,jsonb) to authenticated;
create function public.carwash_add_archived_oil(p_id uuid,p_day date,p_preset uuid,p_cash numeric,p_card numeric,p_reason text,p_confirmed_impact jsonb)
returns jsonb language sql security invoker set search_path='' as $wrap$
 select private.add_carwash_archived_oil(p_id,p_day,p_preset,p_cash,p_card,p_reason,p_confirmed_impact);
$wrap$;
revoke all on function public.carwash_add_archived_oil(uuid,date,uuid,numeric,numeric,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.carwash_add_archived_oil(uuid,date,uuid,numeric,numeric,text,jsonb) to authenticated;

-- Ordinary open-day payment reclassification only; use existing RLS and audit triggers.
create function public.carwash_correct_payment(p_entry uuid,p_expected_updated_at timestamptz,p_method text,p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare v public.entries%rowtype; n public.entries%rowtype; v_total numeric; v_cash numeric;v_card numeric;v_source text;
begin
 if auth.uid() is null or coalesce(private.current_app_role(),'') not in ('owner','manager') then raise exception 'Manager required';end if;
 if p_entry is null or p_expected_updated_at is null or p_method is null or p_method not in ('cash','card','oil') or length(trim(coalesce(p_reason,''))) not between 5 and 250 then raise exception 'Invalid correction';end if;
 select * into v from public.entries where id=p_entry and deleted_at is null for update;
 if not found or v.updated_at is distinct from p_expected_updated_at then raise exception 'Operation changed; reload before confirming';end if;
 if v.business_date is null or not exists(select 1 from public.carwash_days d where d.business_date=v.business_date and d.status='open') then raise exception 'Reviewed or archived day is frozen';end if;
 v_total:=v.cash_paid+v.card_paid;
 if v_total<=0 or round(v_total,2)<>v_total then raise exception 'Invalid original collection';end if;
 if p_method='oil' and (v_total<>20 or v.discount_amount<>0 or v.addon_ids is distinct from '[]'::jsonb or v.one_time_base_price is not null or v.one_time_service_name is not null) then raise exception 'Oil invoice requires ordinary 20 SAR service without extras';end if;
 v_cash:=case when p_method='card' then 0 else v_total end;
 v_card:=case when p_method='card' then v_total else 0 end;
 v_source:=case when p_method='oil' then 'oil_invoice' else 'direct' end;
 if (v.cash_paid,v.card_paid,v.collection_source) is not distinct from (v_cash,v_card,v_source) then raise exception 'Payment method unchanged';end if;
 update public.entries set cash_paid=v_cash,card_paid=v_card,collection_source=v_source,
 notes=concat_ws(E'\n',nullif(v.notes,''),'تصحيح طريقة الدفع: '||trim(p_reason))
 where id=v.id and updated_at=p_expected_updated_at and deleted_at is null returning * into n;
 if not found or n.gross<>v.gross then raise exception 'Correction did not preserve total';end if;
 return jsonb_build_object('ok',true,'id',n.id,'cash',n.cash_paid,'card',n.card_paid,'source',n.collection_source,'day',n.business_date);
end $fn$;
revoke all on function public.carwash_correct_payment(uuid,timestamptz,text,text) from public,anon,authenticated,service_role;
grant execute on function public.carwash_correct_payment(uuid,timestamptz,text,text) to authenticated;
commit;
