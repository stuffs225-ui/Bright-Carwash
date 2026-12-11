-- Synthetic database only; rollback every created row.
begin;
do $qa$
declare m uuid:='22222222-2222-4222-8222-222222222222'; preset uuid; stamp timestamptz:=(date_trunc('day',now() at time zone 'Asia/Riyadh')-interval '1 day'+interval '12 hours') at time zone 'Asia/Riyadh'; day_key date; v_amount numeric; mutation uuid:=gen_random_uuid(); first jsonb; second jsonb; blocked boolean:=false;
begin
 day_key:=(stamp at time zone 'Asia/Riyadh')::date;
 select id,amount into preset,v_amount from public.entry_presets where active and amount>0 order by id limit 1;
 if preset is null then raise exception 'Synthetic preset missing';end if;
 insert into public.carwash_worker_links(token_hash,label,created_by,expires_at,daily_limit) values(repeat('c',64),'Synthetic dated replay',m,now()+interval '1 day',250);
 insert into public.carwash_days(business_date,status) values(day_key,'open') on conflict(business_date) do update set status='open';
 first:=public.carwash_worker_link_record_oil(stamp,repeat('c',64),preset,20,0,0,'synthetic',mutation);
 second:=public.carwash_worker_link_record_oil(stamp,repeat('c',64),preset,20,0,0,'synthetic',mutation);
 if first->>'id'<>second->>'id' or second->>'duplicate'<>'true' then raise exception 'Retry duplicated';end if;
 if not exists(select 1 from public.entries where id=(first->>'id')::uuid and occurred_at=stamp and business_date=day_key and cash_paid=20 and card_paid=0 and collection_source='oil_invoice' and gross=20) then raise exception 'Original date/amount lost';end if;
 begin perform public.carwash_worker_link_record_oil(stamp,repeat('c',64),preset,19,1,0,'invalid',gen_random_uuid());raise exception 'Invalid split accepted';exception when others then if SQLERRM='Invalid split accepted' then raise;end if;end;
 perform public.carwash_readiness_action((first->>'id')::uuid,'delivered','manager',m,null,null);
 update public.carwash_days set status='approved' where business_date=day_key;
 begin perform public.carwash_worker_link_record_oil(stamp,repeat('c',64),preset,20,0,0,'synthetic',gen_random_uuid());exception when others then blocked:=true;end;
 if not blocked then raise exception 'Approved day accepted';end if;
 second:=public.carwash_worker_link_record_oil(stamp,repeat('c',64),preset,20,0,0,'synthetic',mutation);
 if second->>'id'<>first->>'id' or second->>'duplicate'<>'true' then raise exception 'Known receipt lost after approval';end if;
 if has_function_privilege('anon','public.carwash_worker_link_record_oil(timestamptz,text,uuid,numeric,numeric,numeric,text,uuid,jsonb,text,boolean)','execute') or has_function_privilege('authenticated','public.carwash_worker_link_record_oil(timestamptz,text,uuid,numeric,numeric,numeric,text,uuid,jsonb,text,boolean)','execute') then raise exception 'Exposed replay function';end if;
end $qa$;
rollback;
select 'Oil invoice 20 cash, idempotency, approved-day rejection and privileges passed' as result;
