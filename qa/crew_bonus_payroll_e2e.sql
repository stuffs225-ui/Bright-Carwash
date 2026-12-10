-- Synthetic data only. Exercise bonus-only days, mixed wage+bonus balance,
-- voiding, pre-opening/future exclusions, and existing payments counted once.
begin;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $test$
declare m uuid:='22222222-2222-4222-8222-222222222222'; d date:=date '2026-12-08'; b uuid; s jsonb; old numeric; car uuid; rejected boolean; unpaid uuid;
begin
 select (public.carwash_crew_statement()->>'balance')::numeric into old;
 insert into public.crew_shift_bonuses(shift_date,amount,reason,created_by) values(d,40,'Synthetic team bonus',m) returning id into b;
 insert into public.crew_shift_bonuses(shift_date,amount,reason,created_by) values(date '2026-12-02',70,'Synthetic pre-opening bonus',m);
 select public.carwash_crew_statement() into s;
 if (s->>'bonusTotal')::numeric<>40 or (s->>'balance')::numeric<>old+40
  or not exists(select 1 from jsonb_array_elements(s->'bonuses') x where x->>'id'=b::text and (x->>'amount')::numeric=40) then raise exception 'Incorrect bonus balance/history';end if;
 insert into public.entries(car_type,service_type,cash_paid,card_paid,occurred_at,created_by)
 values('سيارة صغيرة','Synthetic wage',15,0,(d::timestamp+interval '12 hours') at time zone 'Asia/Riyadh',m) returning id into car;
 select public.carwash_crew_statement() into s;
 if (s->>'balance')::numeric<>old+45 or (s->>'earned')::numeric<>(s->>'wages')::numeric+40 then raise exception 'Wage plus bonus wrong';end if;
 insert into public.carwash_crew_payroll_payments(business_date,cash_paid,bank_paid) values(d,0,45);
 if (public.carwash_crew_statement()->>'balance')::numeric<>old then raise exception 'Combined payout wrong';end if;
 rejected:=false;
 begin update public.crew_shift_bonuses set deleted_at=now() where id=b;
 exception when others then rejected:=true;end;
 if not rejected or (public.carwash_crew_statement()->>'balance')::numeric<>old then raise exception 'Paid bonus was cancellable';end if;
 if (select sum(amount) from public.carwash_crew_bonus_allocations where bonus_id=b)<>40 then raise exception 'Bonus payout allocation missing';end if;
 insert into public.crew_shift_bonuses(shift_date,amount,reason,created_by) values(d,10,'Unpaid bonus test',m) returning id into unpaid;
 update public.crew_shift_bonuses set deleted_at=now() where id=unpaid;
 if (public.carwash_crew_statement()->>'balance')::numeric<>old then raise exception 'Unpaid bonus cancellation failed';end if;
 insert into public.crew_shift_bonuses(shift_date,amount,reason,created_by) values(d,20,'Partial bonus test',m) returning id into unpaid;
 insert into public.carwash_crew_payroll_payments(business_date,cash_paid,bank_paid) values(d,5,0);
 rejected:=false;begin update public.crew_shift_bonuses set deleted_at=now() where id=unpaid;exception when others then rejected:=true;end;
 if not rejected or (select sum(amount) from public.carwash_crew_bonus_allocations where bonus_id=unpaid)<>5 then raise exception 'Partial bonus lock failed';end if;
end $test$;
rollback;
select 'CREW BONUS: SINGLE ACCRUAL, COMBINED PAYOUT, HISTORY, VOID PASSED' as result;
