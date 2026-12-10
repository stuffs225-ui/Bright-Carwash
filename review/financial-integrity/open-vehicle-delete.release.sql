-- Live-safe subset: manager logical deletion in OPEN days only. Keep approved/reviewed-period triggers unchanged.
create or replace function private.carwash_vehicle_delete_impact(p_entry uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare e public.entries%rowtype; d public.carwash_days%rowtype; m public.accounting_months%rowtype; s public.carwash_day_settlements%rowtype; n integer; c numeric; k numeric; w numeric; v_period text;
begin
 if auth.uid() is null or not exists(select 1 from public.app_members where user_id=auth.uid() and active and role in ('manager','owner')) then raise exception 'صلاحية المدير مطلوبة';end if;
 select * into e from public.entries where id=p_entry and deleted_at is null;
 if not found or e.business_date is null then raise exception 'السيارة غير موجودة أو محذوفة';end if;
 if e.shift_id is not null or exists(select 1 from public.carwash_inventory_movements where entry_id=e.id) then raise exception 'هذه السيارة مرتبطة بحركة مخزون أو وردية قديمة وتحتاج تسوية مستقلة';end if;
 select * into d from public.carwash_days where business_date=e.business_date;
 if not found or d.status<>'open' then raise exception 'الحذف متاح حاليًا للأيام المفتوحة فقط';end if;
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
 if not found or d.status<>'open' then raise exception 'الحذف متاح حاليًا للأيام المفتوحة فقط';end if;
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
 if m.status='approved' then raise exception 'الشهر معتمد؛ الحذف غير متاح';end if;
 update public.entries set deleted_at=now(),notes=concat_ws(E'\n',nullif(notes,''),tag) where id=e.id and deleted_at is null;
 if not found then raise exception 'لم يتأكد حذف السيارة';end if;
 select count(*),coalesce(sum(cash_paid),0),coalesce(sum(card_paid),0),
 coalesce(sum(case when e.business_date>=date '2026-12-03' then private.carwash_vehicle_crew_wage(gross) when car_type in ('سيارة صغيرة','سيارة كبيرة','شاحنة') then 10 else 0 end),0)
 into n,c,k,w from public.entries where business_date=e.business_date and deleted_at is null;
 update public.carwash_day_settlements set cars=n,recorded_cash=c,recorded_card=k,expected_cash=c,collective_tens=w,
 cash_difference=actual_cash-c,card_difference=terminal_card-k,
 difference_reason=concat_ws(E'\n',nullif(difference_reason,''),tag),variance_approved_by=null,variance_approved_at=null
 where business_date=e.business_date;
 select coalesce(sum(amount),0) into after_w from public.expenses where crew_business_date=e.business_date and deleted_at is null;
 if after_w-before_w<>delta then raise exception 'لم تتطابق تسوية استحقاق الفريق؛ لم يحفظ الحذف';end if;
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

