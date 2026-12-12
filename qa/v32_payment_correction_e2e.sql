-- Synthetic data only. Preserve original pricing and audit history.
begin;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $qa$
declare m uuid:='22222222-2222-4222-8222-222222222222'; d date:=(now() at time zone 'Asia/Riyadh')::date-1; v_entry uuid; preset uuid; updated timestamptz; result jsonb; impact jsonb; req uuid; rejected boolean; before_crew numeric;
begin
 select ep.id into preset from public.entry_presets ep where ep.active and ep.amount>0 order by ep.id limit 1;
 if preset is null then raise exception 'Missing synthetic preset';end if;
 insert into public.carwash_days(business_date,status) values(d,'open') on conflict(business_date) do update set status='open';
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by,notes)
 values('سيارة صغيرة','Synthetic correction',20,0,(d::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',m,'original') returning entries.id,updated_at into v_entry,updated;
 select coalesce(sum(amount),0) into before_crew from public.expenses where crew_business_date=d and deleted_at is null;
 rejected:=false;begin perform public.carwash_correct_payment(v_entry,updated-interval '1 second','card','Stale correction');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Stale correction accepted';end if;
 perform set_config('role','authenticated',true);
 result:=public.carwash_correct_payment(v_entry,updated,'card','Synthetic card correction');
 perform set_config('role','none',true);
 if not exists(select 1 from public.entries e where e.id=v_entry and e.cash_paid=0 and e.card_paid=20 and e.gross=20 and e.collection_source='direct' and e.notes like '%original%Synthetic card correction%') then raise exception 'Correction amount or notes wrong';end if;
 select e.updated_at into updated from public.entries e where e.id=v_entry;
 perform set_config('role','authenticated',true);
 result:=public.carwash_correct_payment(v_entry,updated,'oil','Synthetic oil correction');
 perform set_config('role','none',true);
 if not exists(select 1 from public.entries e where e.id=v_entry and e.cash_paid=20 and e.card_paid=0 and e.gross=20 and e.collection_source='oil_invoice') then raise exception 'Oil correction wrong';end if;
 if (select coalesce(sum(amount),0) from public.expenses where crew_business_date=d and deleted_at is null)<>before_crew then raise exception 'Payment correction changed crew accrual';end if;
 if not exists(select 1 from public.audit_events a where a.row_id=v_entry::text and a.table_name='entries' and a.action='UPDATE' and a.actor_id=m and a.after_row->>'collection_source'='oil_invoice') then raise exception 'Correction audit missing';end if;
 perform public.carwash_readiness_action(v_entry,'delivered','manager',m,null,null);
 update public.carwash_days set status='approved' where business_date=d;
 rejected:=false;begin perform public.carwash_correct_payment(v_entry,updated,'cash','Frozen test');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Approved payment correction accepted';end if;
 -- Archive oil uses the existing impact preview and does not invent counted cash.
 impact:=public.carwash_archived_vehicle_impact(d,20,0);req:=gen_random_uuid();
 perform set_config('role','authenticated',true);
 result:=public.carwash_add_archived_oil(req,d,preset,20,0,'Synthetic archived oil',impact);
 perform set_config('role','none',true);
 if not exists(select 1 from public.entries e where e.id=req and e.collection_source='oil_invoice' and e.gross=20 and e.cash_paid=20 and e.card_paid=0 and e.business_date=d and e.occurred_at=(d::timestamp+interval '23 hours 59 minutes') at time zone 'Asia/Riyadh') then raise exception 'Archived oil not classified';end if;
 result:=public.carwash_add_archived_oil(req,d,preset,20,0,'Synthetic archived oil',impact);
 if result->>'replayed'<>'true' then raise exception 'Archived oil replay failed';end if;
 rejected:=false;begin perform public.carwash_add_archived_oil(gen_random_uuid(),d,preset,19,1,'Invalid archived oil',public.carwash_archived_vehicle_impact(d,19,1));exception when others then rejected:=true;end;
 if not rejected then raise exception 'Invalid oil amount accepted';end if;
 if has_function_privilege('anon','public.carwash_correct_payment(uuid,timestamptz,text,text)','execute') or has_function_privilege('anon','public.carwash_add_archived_oil(uuid,date,uuid,numeric,numeric,text,jsonb)','execute') then raise exception 'Anonymous financial function';end if;
end $qa$;
rollback;
select 'Payment correction, preserved total/wage, audit and archived oil replay passed' as result;
