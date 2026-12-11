create or replace function private.rebuild_crew_bonus_allocations() returns void language plpgsql security definer set search_path='' as $fn$
declare p record; b record; remaining numeric; allocation numeric;
begin
 perform pg_advisory_xact_lock(41920261204);
 delete from public.carwash_crew_bonus_allocations a where a.bonus_id is not null and a.payout_id is not null;
 for p in select x.* from public.carwash_crew_payroll_payments x cross join public.carwash_crew_payroll c where x.deleted_at is null and x.business_date>=c.starts_on order by x.recorded_at,x.id loop
  remaining:=p.cash_paid+p.bank_paid;
  for b in select x.id,x.amount-coalesce((select sum(a.amount) from public.carwash_crew_bonus_allocations a where a.bonus_id=x.id),0) due from public.crew_shift_bonuses x cross join public.carwash_crew_payroll c where x.deleted_at is null and x.shift_date>=c.starts_on and x.shift_date<=p.business_date and x.created_at<=p.recorded_at order by x.shift_date,x.created_at,x.id loop
   exit when remaining<=0; allocation:=least(remaining,b.due);
   if allocation>0 then insert into public.carwash_crew_bonus_allocations values(b.id,p.id,allocation);remaining:=remaining-allocation;end if;
  end loop;
 end loop;
end $fn$;
revoke all on function private.rebuild_crew_bonus_allocations() from public,anon,authenticated,service_role;
