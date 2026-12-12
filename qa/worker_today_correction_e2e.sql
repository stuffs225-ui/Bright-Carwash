-- Synthetic database only; all fixture rows rolled back.
begin;
do $qa$
declare m uuid:='22222222-2222-4222-8222-222222222222'; d date:=(now() at time zone 'Asia/Riyadh')::date; e uuid; l uuid; stamp timestamptz; req uuid:=gen_random_uuid(); r jsonb; blocked boolean:=false; old_crew numeric; new_crew numeric;
begin
 perform set_config('request.jwt.claim.sub',m::text,true);
 insert into public.carwash_worker_links(token_hash,label,created_by,expires_at,daily_limit) values(repeat('e',64),'Synthetic correction',m,now()+interval '1 day',250) returning id into l;
 insert into public.carwash_days(business_date,status) values(d,'open') on conflict(business_date) do update set status='open';
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','Synthetic worker correction',30,0,now(),m) returning id,updated_at into e,stamp;
 select coalesce(sum(amount),0) into old_crew from public.expenses where crew_business_date=d and deleted_at is null;
 if has_function_privilege('anon','public.carwash_worker_correct_today(uuid,uuid,timestamptz,text,numeric,uuid)','execute') or has_function_privilege('authenticated','public.carwash_worker_correct_today(uuid,uuid,timestamptz,text,numeric,uuid)','execute') then raise exception 'Worker correction exposed';end if;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('role','service_role',true);
 r:=public.carwash_worker_correct_today(l,e,stamp,'card',15,req);
 if r->>'ok'<>'true' then raise exception 'Correction failed';end if;
 r:=public.carwash_worker_correct_today(l,e,stamp,'card',15,req);
 if r->>'replayed'<>'true' then raise exception 'Retry did not replay';end if;
 begin perform public.carwash_worker_correct_today(l,e,stamp-interval '1 second','cash',20,gen_random_uuid());exception when others then blocked:=true;end;
 if not blocked then raise exception 'Stale correction accepted';end if;
 perform set_config('role','none',true);
 if not exists(select 1 from public.entries where id=e and cash_paid=0 and card_paid=15 and gross=15 and created_by=m) then raise exception 'Corrected collection or original actor wrong';end if;
 if (select sum(amount) from public.carwash_entry_line_items where entry_id=e)<>15 then raise exception 'Price snapshot mismatch';end if;
 if (select count(*) from public.audit_events where row_id=e::text and correction_request_id=req and correction_worker_link_id=l and (before_row->>'cash_paid')::numeric=30 and (after_row->>'card_paid')::numeric=15)<>1 then raise exception 'Before/after audit missing';end if;
 select coalesce(sum(amount),0) into new_crew from public.expenses where crew_business_date=d and deleted_at is null;
 if d>=date '2026-12-03' and old_crew-new_crew<>5 then raise exception 'Crew accrual not synchronized';end if;
 perform set_config('request.jwt.claim.sub',m::text,true);
 perform public.carwash_readiness_action(e,'delivered','manager',m,null,null);
 update public.carwash_days set status='approved' where business_date=d;
 select updated_at into stamp from public.entries where id=e;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('role','service_role',true);
 blocked:=false;begin perform public.carwash_worker_correct_today(l,e,stamp,'cash',20,gen_random_uuid());exception when others then blocked:=true;end;
 if not blocked then raise exception 'Frozen day accepted';end if;
 perform set_config('role','none',true);
end $qa$;
rollback;
select 'Worker correction amount, method, snapshot, wages, audit, retry and freeze passed' as result;
