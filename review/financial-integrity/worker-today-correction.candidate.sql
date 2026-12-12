-- Candidate only: validate on synthetic PostgreSQL before any live release.
begin;
alter table public.audit_events add column if not exists correction_worker_link_id uuid;
alter table public.audit_events add column if not exists correction_request_id uuid;
create unique index if not exists audit_worker_correction_request on public.audit_events(correction_request_id) where correction_request_id is not null;
create index if not exists audit_entry_updates_lookup on public.audit_events(row_id,id) where table_name='entries' and action='UPDATE';
create function public.carwash_worker_correct_today(p_link uuid,p_entry uuid,p_expected_updated_at timestamptz,p_method text,p_amount numeric,p_request uuid)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare v public.entries%rowtype;n public.entries%rowtype; a public.audit_events%rowtype;
 d date:=(now() at time zone 'Asia/Riyadh')::date; v_cash numeric;v_card numeric;v_source text;v_delta numeric;v_base numeric;v_sum numeric;v_base_count integer;v_count integer;
begin
 if current_user<>'service_role' then raise exception 'Service role required';end if;
 if p_link is null or p_entry is null or p_request is null or p_expected_updated_at is null or p_method is null or p_method not in ('cash','card','oil')
  or p_amount is null or p_amount<=0 or p_amount>5000 or round(p_amount,2)<>p_amount then raise exception 'Invalid correction';end if;
 if not exists(select 1 from public.carwash_worker_links l join public.app_members m on m.user_id=l.created_by
   where l.id=p_link and l.revoked_at is null and l.expires_at>now() and m.active and m.role='manager') then raise exception 'Inactive worker link';end if;
 v_cash:=case when p_method='card' then 0 else p_amount end;
 v_card:=case when p_method='card' then p_amount else 0 end;
 v_source:=case when p_method='oil' then 'oil_invoice' else 'direct' end;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 select * into a from public.audit_events where correction_request_id=p_request;
 if found then
  if a.correction_worker_link_id is distinct from p_link or a.row_id<>p_entry::text
   or (a.before_row->>'updated_at')::timestamptz is distinct from p_expected_updated_at
   or (a.after_row->>'cash_paid')::numeric is distinct from v_cash or (a.after_row->>'card_paid')::numeric is distinct from v_card
   or a.after_row->>'collection_source' is distinct from v_source then raise exception 'Request reused with other values';end if;
  return jsonb_build_object('ok',true,'id',p_entry,'replayed',true);
 end if;
 -- Same day lock used by the settlement and wage routines, then lock the car.
 perform 1 from public.carwash_days where business_date=d and status='open' for update;
 if not found then raise exception 'Today is not open';end if;
 select * into v from public.entries where id=p_entry and business_date=d and deleted_at is null and legacy_ref is null for update;
 if not found or v.updated_at is distinct from p_expected_updated_at then raise exception 'Operation changed or is not from today';end if;
 if p_method='oil' and (p_amount<>20 or v.discount_amount<>0 or v.addon_ids is distinct from '[]'::jsonb or v.one_time_base_price is not null or v.one_time_service_name is not null or coalesce(v.one_time_addons,'[]'::jsonb)<>'[]'::jsonb) then raise exception 'Oil invoice requires ordinary 20 SAR service';end if;
 if (v.cash_paid,v.card_paid,v.collection_source) is not distinct from (v_cash,v_card,v_source) then raise exception 'Correction unchanged';end if;
 v_delta:=p_amount-v.gross;
 if v_delta<>0 then
  select count(*) filter(where category='base'),max(amount) filter(where category='base'),sum(amount) into v_base_count,v_base,v_sum from public.carwash_entry_line_items where entry_id=v.id;
  if v_base_count<>1 or v_sum is distinct from v.gross or v_base+v_delta<=0 or v_base+v_delta>5000 then raise exception 'Original price lines require manager review';end if;
 end if;
 update public.entries set cash_paid=v_cash,card_paid=v_card,collection_source=v_source,
  one_time_base_price=case when v.one_time_base_price is null then null else v.one_time_base_price+v_delta end
 where id=v.id and updated_at=p_expected_updated_at returning * into n;
 if not found or n.gross<>p_amount or n.addon_total is distinct from v.addon_total then raise exception 'Correction did not preserve add-on snapshot';end if;
 if v_delta<>0 then
  update public.carwash_entry_line_items set amount=v_base+v_delta where entry_id=v.id and category='base';
  select sum(amount) into v_sum from public.carwash_entry_line_items where entry_id=v.id;
  if v_sum is distinct from n.gross then raise exception 'Corrected line totals mismatch';end if;
 end if;
 -- The existing entry audit trigger wrote one before/after event. Attach attribution
 -- and an idempotency key to that event only, without copying financial history.
 update public.audit_events set correction_worker_link_id=p_link,correction_request_id=p_request
 where id=(select max(id) from public.audit_events where table_name='entries' and row_id=v.id::text and action='UPDATE'
  and before_row=to_jsonb(v) and after_row=to_jsonb(n) and correction_request_id is null);
 get diagnostics v_count=row_count;
 if v_count<>1 then raise exception 'Correction audit event missing';end if;
 return jsonb_build_object('ok',true,'id',n.id,'replayed',false,'cash',n.cash_paid,'card',n.card_paid,'source',n.collection_source);
end $fn$;
revoke all on function public.carwash_worker_correct_today(uuid,uuid,timestamptz,text,numeric,uuid) from public,anon,authenticated,service_role;
grant execute on function public.carwash_worker_correct_today(uuid,uuid,timestamptz,text,numeric,uuid) to service_role;
commit;
