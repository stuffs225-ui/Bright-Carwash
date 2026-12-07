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
 old_snapshot jsonb; old_crew numeric; rejected boolean; d_late date:=date '2026-12-05';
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
 if not exists(select 1 from public.carwash_day_settlements where business_date=d and cars=2 and recorded_card=25 and terminal_card=0 and card_difference=-25 and actual_cash=25) then raise exception 'Actual counts were altered or recorded figures stale';end if;
 if not exists(select 1 from public.entries where id=req and occurred_at=(d::timestamp+interval '23 hours 59 minutes') at time zone 'Asia/Riyadh') then raise exception 'Wrong Riyadh timestamp';end if;
 result:=public.carwash_add_archived_vehicle(req,d,preset,0,25,'Forgot archived test vehicle',p);
 if not (result->>'replayed')::boolean or (select version from public.accounting_months where id=v_month.id)<>2 then raise exception 'Replay changed approval version';end if;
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
 -- Neither non-member nor direct old-day insert can bypass guarded RPC.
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
select 'ARCHIVED CAR: APPROVAL VERSION, CONSENT, RIYADH, IDEMPOTENCY, WAGES PASSED' as result;
