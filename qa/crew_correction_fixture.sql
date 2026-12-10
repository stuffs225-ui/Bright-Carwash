-- Disposable test fixture, adds the fields present in production payroll schema.
alter table public.carwash_crew_payroll_payments add column note text not null default '', add column recorded_by uuid, add column cash_movement_id uuid references public.carwash_cash_movements(id);
CREATE OR REPLACE FUNCTION private.guard_cash_movement_period()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_status text;v_month text;
begin
 if TG_OP='UPDATE' then
  select status into v_status from public.carwash_days
   where business_date=OLD.business_date;
  if v_status='approved' then raise exception 'Cash movement day already approved';end if;
  select status into v_status from public.accounting_months
   where period=to_char(OLD.business_date,'YYYY-MM');
  if v_status='approved' then raise exception 'Cash movement month already approved';end if;
 end if;
 select status into v_status from public.carwash_days
 where business_date=NEW.business_date for share;
 if v_status='approved' or v_status='awaiting_owner' then
  raise exception 'Cash movement day not open';end if;
 select status into v_status from public.accounting_months
  where period=to_char(NEW.business_date,'YYYY-MM');
 if v_status='approved' then raise exception 'Cash movement month already approved';end if;
 if NEW.business_date>(now() at time zone 'Asia/Riyadh')::date then
  raise exception 'Cash movement cannot be future dated';end if;
 return NEW;
end $function$;
CREATE OR REPLACE FUNCTION private.guard_crew_payroll_cash()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if exists(select 1 from public.carwash_crew_payroll_payments where cash_movement_id=old.id)
 then raise exception 'Crew payroll movements are immutable'; end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $function$;
drop trigger if exists guard_crew_payroll_cash on public.carwash_cash_movements;
create trigger guard_crew_payroll_cash before delete or update on public.carwash_cash_movements for each row execute function private.guard_crew_payroll_cash();
