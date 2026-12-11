-- Candidate: immutable payroll close snapshots, only via authenticated manager API.
-- Existing accounting-month approval remains the financial lock. No monetary mutations.
create or replace function public.carwash_close_payroll_month(p_period text,p_actor uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s jsonb; m public.accounting_months%rowtype; k text; old jsonb; result jsonb; opening numeric; wages numeric; bonus numeric; cash numeric; bank numeric; prior_earned numeric; prior_paid numeric;
begin
 if not exists(select 1 from public.app_members where user_id=p_actor and active and role='manager') then raise exception 'Manager required'; end if;
 if p_period !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or p_period>=to_char(now() at time zone 'Asia/Riyadh','YYYY-MM') then raise exception 'Completed month required';end if;
 perform pg_advisory_xact_lock(41920261204);
 select * into m from public.accounting_months where period=p_period for update;
 if not found or m.status<>'approved' then raise exception 'Approve accounting month first';end if;
 s:=public.carwash_crew_statement();
 if s is null or s='null'::jsonb or left(s->>'startsOn',7)>p_period then raise exception 'Payroll not configured for month';end if;
 if exists(select 1 from jsonb_array_elements(s->'days') d where left(d->>'date',7)<=p_period and d->>'status'<>'approved') then raise exception 'Unapproved payroll days';end if;
 select coalesce(sum((d->>'earned')::numeric),0) into wages from jsonb_array_elements(s->'days') d where left(d->>'date',7)=p_period;
 select coalesce(sum((d->>'amount')::numeric),0) into bonus from jsonb_array_elements(s->'bonuses') d where left(d->>'date',7)=p_period;
 select coalesce(sum((d->>'cash')::numeric),0),coalesce(sum((d->>'bank')::numeric),0) into cash,bank from jsonb_array_elements(s->'payments') d where left(d->>'date',7)=p_period;
 select coalesce(sum((d->>'earned')::numeric),0) into prior_earned from jsonb_array_elements(s->'days') d where left(d->>'date',7)<p_period;
 prior_earned:=prior_earned+coalesce((select sum((d->>'amount')::numeric) from jsonb_array_elements(s->'bonuses') d where left(d->>'date',7)<p_period),0);
 select coalesce(sum((d->>'cash')::numeric+(d->>'bank')::numeric),0) into prior_paid from jsonb_array_elements(s->'payments') d where left(d->>'date',7)<p_period;
 opening:=(s->>'opening')::numeric+prior_earned-prior_paid;
 if (s->>'balance')::numeric<>(s->>'opening')::numeric+coalesce((select sum((d->>'earned')::numeric) from jsonb_array_elements(s->'days') d),0)+coalesce((select sum((d->>'amount')::numeric) from jsonb_array_elements(s->'bonuses') d),0)-coalesce((select sum((d->>'cash')::numeric+(d->>'bank')::numeric) from jsonb_array_elements(s->'payments') d),0) then raise exception 'Payroll statement mismatch';end if;
 result:=jsonb_build_object('period',p_period,'version',m.version,'opening',opening,'earned',wages+bonus,'wages',wages,'bonus',bonus,'cash',cash,'bank',bank,'paid',cash+bank,'balance',opening+wages+bonus-cash-bank,
 'days',coalesce((select jsonb_agg(jsonb_build_object('date',d->>'date','cars',(d->>'cars')::integer,'earned',(d->>'earned')::numeric) order by d->>'date') from jsonb_array_elements(s->'days') d where left(d->>'date',7)=p_period),'[]'::jsonb),
 'payments',coalesce((select jsonb_agg(jsonb_build_object('id',d->>'id','date',d->>'date','cash',(d->>'cash')::numeric,'bank',(d->>'bank')::numeric) order by d->>'id') from jsonb_array_elements(s->'payments') d where left(d->>'date',7)=p_period),'[]'::jsonb),
 'bonuses',coalesce((select jsonb_agg(jsonb_build_object('id',d->>'id','date',d->>'date','amount',(d->>'amount')::numeric) order by d->>'id') from jsonb_array_elements(s->'bonuses') d where left(d->>'date',7)=p_period),'[]'::jsonb));
 k:='payroll_close_v3:'||p_period||':'||m.version;
 select value into old from public.settings where key=k;
 if found then
  if old-'closedAt'-'closedBy'<>result then raise exception 'Payroll changed; reopen and reapprove month';end if;
  return old;
 end if;
 result:=result||jsonb_build_object('closedAt',now(),'closedBy',p_actor);
 insert into public.settings(key,value) values(k,result);
 return result;
end $$;
revoke all on function public.carwash_close_payroll_month(text,uuid) from public,anon,authenticated;
grant execute on function public.carwash_close_payroll_month(text,uuid) to service_role;

-- Restrict archival keys without changing ordinary settings policies.
create or replace function private.guard_v3_payroll_close_settings()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then
  if old.key like 'payroll_close_v3:%' then raise exception 'Payroll close history is immutable';end if;
  return old;
 end if;
 if tg_op='UPDATE' and (old.key like 'payroll_close_v3:%' or new.key like 'payroll_close_v3:%') then raise exception 'Payroll close history is immutable';end if;
 if new.key like 'payroll_close_v3:%' and current_user not in ('service_role','postgres','supabase_admin') then raise exception 'Payroll close service required';end if;
 return new;
end $$;
revoke all on function private.guard_v3_payroll_close_settings() from public,anon,authenticated;
drop trigger if exists guard_v3_payroll_close_settings on public.settings;
create trigger guard_v3_payroll_close_settings before insert or update or delete on public.settings for each row execute function private.guard_v3_payroll_close_settings();
