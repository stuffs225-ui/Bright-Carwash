-- Check the actual live-safe subset after the full archived-correction candidate has been tested.
begin;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $test$
declare m uuid:='22222222-2222-4222-8222-222222222222'; d date:=(now() at time zone 'Asia/Riyadh')::date; c uuid; p jsonb; r jsonb; request uuid:=gen_random_uuid(); rejected boolean:=false; w numeric;
begin
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','Synthetic open deletion',15,0,now(),m) returning id into c;
 select (public.carwash_crew_statement()->>'balance')::numeric into w;
 p:=public.carwash_vehicle_delete_impact(c);
 r:=public.carwash_delete_vehicle(c,request,'Open day duplicate test',p);
 if (r->>'crew_delta')::numeric<>-5 or (public.carwash_crew_statement()->>'balance')::numeric<>w-5 then raise exception 'Open cancellation wages wrong';end if;
 if not exists(select 1 from public.entries where id=c and deleted_at is not null) then raise exception 'Missing logical deletion';end if;
 r:=public.carwash_delete_vehicle(c,request,'Open day duplicate test',p);
 if not (r->>'replayed')::boolean then raise exception 'Duplicate cancellation not idempotent';end if;
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','Synthetic approved deletion',25,0,(date '2026-12-09'::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',m) returning id into c;
 perform public.carwash_readiness_action(c,'delivered','manager',m,null,null);
 update public.carwash_days set status='approved',approved_at=now(),approved_by=m where business_date=date '2026-12-09';
 begin perform public.carwash_vehicle_delete_impact(c);exception when others then rejected:=true;end;
 if not rejected or not exists(select 1 from public.entries where id=c and deleted_at is null) then raise exception 'Approved period exposed by live-safe subset';end if;
end $test$;
rollback;
select 'LIVE SAFE OPEN DAY CANCELLATION PASSED' as result;
