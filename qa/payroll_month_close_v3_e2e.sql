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
 if y->>'version'<>'2' or (select count(*) from public.settings where key like 'payroll_close_v3:'||p||':%')<>2 then raise exception 'Version history lost';end if;
end $$;
rollback;
