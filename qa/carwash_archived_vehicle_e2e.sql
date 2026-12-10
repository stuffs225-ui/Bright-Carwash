-- Disposable database only, all identifiers and amounts are synthetic.
begin;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
insert into public.entry_presets(id,car_type,service_type,amount,sort_order,active)
 values('a1000000-0000-4000-8000-000000000001','سيارة صغيرة','اختبار الإضافة المتأخرة',25,999,true);
do $test$
declare
 m uuid:='22222222-2222-4222-8222-222222222222';
 preset uuid:='a1000000-0000-4000-8000-000000000001';
 d date; c uuid; req uuid; p jsonb; result jsonb; v_month public.accounting_months%rowtype;
 old_snapshot jsonb; old_crew numeric; rejected boolean; deletion uuid; d_late date:=date '2026-12-05';
begin
 -- Historical approved month, including an actual counted cash record.
 d:=date '2026-11-26';
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','اختبار الإضافة المتأخرة',25,0,(d::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',m) returning id into c;
 perform public.carwash_readiness_action(c,'delivered','manager',m,null,null);
 update public.carwash_days set status='approved',approved_at=now(),approved_by=m where business_date=d;
 insert into public.carwash_day_settlements(business_date,recorded_cash,recorded_card,actual_cash,terminal_card,cash_difference,card_difference,cars,collective_tens,manager_id,expected_cash,approval_mode)
 values(d,25,0,25,0,0,0,1,10,m,25,'manager_direct');
 select * into v_month from public.approve_carwash_month('2026-11');
 select snapshot into old_snapshot from public.accounting_month_report_versions where month_id=v_month.id and version=1;
 p:=public.carwash_archived_vehicle_impact(d,0,25);
 if p->>'month_status'<>'approved' or (p->>'crew_delta')::numeric<>0 then raise exception 'Wrong historical month impact';end if;
 req:=gen_random_uuid();
 rejected:=false;
 begin
  perform public.carwash_add_archived_vehicle(req,d,preset,0,25,'Forgot archived test vehicle',p||jsonb_build_object('cars',999));
 exception when others then
  if position('تغيرت الأرقام' in sqlerrm)=0 then raise;end if;
  rejected:=true;
 end;
 if not rejected or exists(select 1 from public.entries where id=req) then raise exception 'Stale consent accepted';end if;
 result:=public.carwash_add_archived_vehicle(req,d,preset,0,25,'Forgot archived test vehicle',p);
 if not (result->>'month_reapproved')::boolean or (result->>'month_version')::int<>2 then raise exception 'Approved month was not versioned';end if;
 if not exists(select 1 from public.accounting_months where id=v_month.id and status='approved' and version=2) then raise exception 'Month left reopened';end if;
 if (select snapshot from public.accounting_month_report_versions where month_id=v_month.id and version=1) is distinct from old_snapshot then raise exception 'Old snapshot changed';end if;
 if not exists(select 1 from public.accounting_month_report_versions where month_id=v_month.id and version=2 and (snapshot->>'card')::numeric=25 and (snapshot->>'cars')::int=2) then raise exception 'Wrong new monthly snapshot';end if;
 if not exists(select 1 from public.carwash_day_settlements where business_date=d and cars=2 and recorded_card=25 and terminal_card=0 and card_difference=-25 and actual_cash=25 and variance_approved_by=m and variance_approved_at is not null) then raise exception 'Actual counts altered, stale sales, or missing explicit variance acknowledgement';end if;
 if not exists(select 1 from public.entries where id=req and occurred_at=(d::timestamp+interval '23 hours 59 minutes') at time zone 'Asia/Riyadh') then raise exception 'Wrong Riyadh timestamp';end if;
 result:=public.carwash_add_archived_vehicle(req,d,preset,0,25,'Forgot archived test vehicle',p);
 if not (result->>'replayed')::boolean or (select version from public.accounting_months where id=v_month.id)<>2 then raise exception 'Replay changed approval version';end if;
 -- Cancel the added archived car, version the month again, and preserve its historical count.
 p:=public.carwash_vehicle_delete_impact(req);
 deletion:=gen_random_uuid();
 rejected:=false;
 begin perform public.carwash_delete_vehicle(req,deletion,'Duplicate archived vehicle test',p||jsonb_build_object('cars',999)); exception when others then if position('تغيرت الأرقام' in sqlerrm)=0 then raise;end if;rejected:=true;end;
 if not rejected or not exists(select 1 from public.entries where id=req and deleted_at is null) then raise exception 'Stale cancellation confirmation accepted';end if;
 result:=public.carwash_delete_vehicle(req,deletion,'Duplicate archived vehicle test',p);
 if not (result->>'month_reapproved')::boolean or (select version from public.accounting_months where id=v_month.id)<>3 then raise exception 'Deletion did not revise approved month';end if;
 if not exists(select 1 from public.entries where id=req and deleted_at is not null) then raise exception 'Not logically deleted';end if;
 if not exists(select 1 from public.carwash_day_settlements where business_date=d and cars=1 and recorded_card=0 and actual_cash=25) then raise exception 'Deletion did not reconcile daily count';end if;
 result:=public.carwash_delete_vehicle(req,deletion,'Duplicate archived vehicle test',p);
 if not (result->>'replayed')::boolean or (select version from public.accounting_months where id=v_month.id)<>3 then raise exception 'Deletion replay changed month';end if;
 -- Wage-enabled day, month still open (or no monthly approval).
 d:=d_late;
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','اختبار الإضافة المتأخرة',25,0,(d::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',m) returning id into c;
 perform public.carwash_readiness_action(c,'delivered','manager',m,null,null);
 update public.carwash_days set status='approved',approved_at=now(),approved_by=m where business_date=d;
 select (public.carwash_crew_statement()->>'balance')::numeric into old_crew;
 p:=public.carwash_archived_vehicle_impact(d,15,0);
 if (p->>'crew_delta')::numeric<>5 then raise exception 'Wrong 15 SAR wage preview';end if;
 req:=gen_random_uuid();
 result:=public.carwash_add_archived_vehicle(req,d,preset,15,0,'Forgot wage eligible car',p);
 if (result->>'crew_delta')::numeric<>5 or (public.carwash_crew_statement()->>'balance')::numeric<>old_crew+5 then raise exception 'Crew balance delta wrong';end if;
 if (select amount from public.expenses where crew_business_date=d and deleted_at is null)<>15 then raise exception 'Crew accrued expense wrong';end if;
 if exists(select 1 from public.carwash_day_settlements where business_date=d) then raise exception 'Invented missing historic count';end if;
 if exists(select 1 from public.carwash_crew_payroll_payments) then raise exception 'Invented payout';end if;
 p:=public.carwash_vehicle_delete_impact(req);
 result:=public.carwash_delete_vehicle(req,gen_random_uuid(),'Duplicate wage vehicle test',p);
 if (result->>'crew_delta')::numeric<>-5 or (public.carwash_crew_statement()->>'balance')::numeric<>old_crew then raise exception 'Deletion wage delta wrong';end if;
 if (select amount from public.expenses where crew_business_date=d and deleted_at is null)<>10 then raise exception 'Deletion did not correct accrued expense';end if;
 -- An unapproved day uses the same guarded cancellation and remains open.
 d:=date '2026-12-06';
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','اختبار الإضافة المتأخرة',25,0,(d::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',m) returning id into c;
 p:=public.carwash_vehicle_delete_impact(c);
 result:=public.carwash_delete_vehicle(c,gen_random_uuid(),'Open day duplicate test',p);
 if not exists(select 1 from public.carwash_days where business_date=d and status='open') or not exists(select 1 from public.entries where id=c and deleted_at is not null) then raise exception 'Open day delete failed';end if;
 -- Pending approval: preserve status.
 d:=date '2026-12-07';
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','اختبار الإضافة المتأخرة',25,0,(d::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',m) returning id into c;
 perform public.carwash_readiness_action(c,'delivered','manager',m,null,null);
 update public.carwash_days set status='awaiting_owner' where business_date=d;
 p:=public.carwash_archived_vehicle_impact(d,0,25);
 req:=gen_random_uuid();
 result:=public.carwash_add_archived_vehicle(req,d,preset,0,25,'Pending day late vehicle',p);
 p:=public.carwash_vehicle_delete_impact(req);
 result:=public.carwash_delete_vehicle(req,gen_random_uuid(),'Pending day duplicate vehicle',p);
 if not exists(select 1 from public.carwash_days where business_date=d and status='awaiting_owner') then raise exception 'Pending approval changed';end if;
 d:=(now() at time zone 'Asia/Riyadh')::date;
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','اختبار الإضافة المتأخرة',25,0,now(),m) returning id into c;
 p:=public.carwash_vehicle_delete_impact(c);
 result:=public.carwash_delete_vehicle(c,gen_random_uuid(),'Current day duplicate vehicle',p);
 if not exists(select 1 from public.entries where id=c and deleted_at is not null) or not exists(select 1 from public.carwash_days where business_date=d and status='open') then raise exception 'Current day cancellation failed';end if;
 -- Neither non-member nor direct old-day insert can bypass guarded RPC.
 d:=d_late;
 rejected:=false;
 begin
  insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
  values('سيارة صغيرة','اختبار الإضافة المتأخرة',25,0,(d::timestamp+interval '23 hours 59 minutes') at time zone 'Asia/Riyadh',m);
 exception when others then rejected:=true;end;
 if not rejected then raise exception 'Direct approved-day insert bypass';end if;
 perform set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
 rejected:=false;
 begin perform public.carwash_archived_vehicle_impact(d,25,0);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Non-member read accepted';end if;
end $test$;
rollback;
select 'ARCHIVED CAR: APPROVAL VERSION, CONSENT, RIYADH, IDEMPOTENCY, WAGES, LOGICAL DELETE PASSED' as result;
