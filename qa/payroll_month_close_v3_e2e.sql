-- Disposable synthetic database only. Existing crew correction fixture creates a manager.
begin;
do $$
declare m uuid:='22222222-2222-4222-8222-222222222222'; p text:=to_char((now() at time zone 'Asia/Riyadh')-interval '1 month','YYYY-MM'); x jsonb; y jsonb; rejected boolean:=false;
begin
 update public.carwash_crew_payroll set starts_on=(p||'-01')::date,opening_balance=20;
 insert into public.accounting_months(period,status,version) values(p,'approved',1) on conflict(period) do update set status='approved',version=1;
 update public.carwash_days set status='approved' where business_date < date_trunc('month',now() at time zone 'Asia/Riyadh')::date;
 x:=public.carwash_close_payroll_month(p,m);
 y:=public.carwash_close_payroll_month(p,m);
 if x is distinct from y or x->>'period'<>p or (x->>'balance')::numeric<>(x->>'opening')::numeric+(x->>'earned')::numeric-(x->>'paid')::numeric then raise exception 'Snapshot failed';end if;
 begin perform public.carwash_close_payroll_month(to_char(now() at time zone 'Asia/Riyadh','YYYY-MM'),m); exception when others then rejected:=true;end;
 if not rejected then raise exception 'Current month accepted';end if;
 if has_function_privilege('authenticated','public.carwash_close_payroll_month(text,uuid)','execute') or has_function_privilege('anon','public.carwash_close_payroll_month(text,uuid)','execute') then raise exception 'Unauthorized execute';end if;
 update public.accounting_months set version=2 where period=p;
 y:=public.carwash_close_payroll_month(p,m);
 rejected:=false;
 begin update public.settings set value='{}'::jsonb where key='payroll_close_v3:'||p||':1';exception when others then rejected:=true;end;
 if not rejected then raise exception 'Snapshot was editable';end if;
 if y->>'version'<>'2' or (select count(*) from public.settings where key like 'payroll_close_v3:'||p||':%')<>2 then raise exception 'Version history lost';end if;
end $$;
-- Logical round-trip using actual schema row types, including the new close snapshots.
create temporary table qa_v3_snapshot_archive on commit drop as
select jsonb_build_object('settings',coalesce((select jsonb_agg(to_jsonb(s) order by key) from public.settings s where key like 'payroll_close_v3:%'),'[]'::jsonb),
 'months',coalesce((select jsonb_agg(to_jsonb(m) order by id) from public.accounting_months m),'[]'::jsonb)) payload;
create temporary table qa_v3_restored_settings (like public.settings including defaults including constraints) on commit drop;
create temporary table qa_v3_restored_months (like public.accounting_months including defaults including constraints) on commit drop;
insert into qa_v3_restored_settings select * from jsonb_populate_recordset(null::public.settings,(select payload->'settings' from qa_v3_snapshot_archive));
insert into qa_v3_restored_months select * from jsonb_populate_recordset(null::public.accounting_months,(select payload->'months' from qa_v3_snapshot_archive));
do $$ begin
 if (select jsonb_agg(to_jsonb(s) order by key) from qa_v3_restored_settings s) is distinct from (select payload->'settings' from qa_v3_snapshot_archive) or
    (select jsonb_agg(to_jsonb(m) order by id) from qa_v3_restored_months m) is distinct from (select payload->'months' from qa_v3_snapshot_archive) then raise exception 'V3 synthetic restore mismatch'; end if;
end $$;
rollback;
select 'V3 payroll close snapshots and isolated logical restore passed' as result;
