-- Disposable database. No production data.
begin;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $test$
declare m uuid:='22222222-2222-4222-8222-222222222222'; d date:=(now() at time zone 'Asia/Riyadh')::date; b uuid; p uuid:=gen_random_uuid(); mv uuid; req uuid; impact jsonb; r jsonb; original numeric; rejected boolean:=false;
begin
 insert into public.carwash_days(business_date) values(d) on conflict do nothing;
 select (public.carwash_crew_statement()->>'balance')::numeric into original;
 insert into public.crew_shift_bonuses(shift_date,amount,reason,created_by) values(d,40,'Synthetic bonus',m) returning id into b;
 insert into public.carwash_cash_movements(business_date,direction,amount,reason,created_by) values(d,'out',30,'Synthetic payment',m) returning id into mv;
 insert into public.carwash_crew_payroll_payments(id,business_date,cash_paid,bank_paid,recorded_by,cash_movement_id) values(p,d,30,0,m,mv);
 if (public.carwash_crew_statement()->>'balance')::numeric<>original+10 then raise exception 'Wrong initial balance';end if;
 impact:=public.crew_correction_preview('payment',p,false,10,5,'Corrected payment');
 req:=gen_random_uuid();
 r:=public.crew_apply_correction(req,'payment',p,false,10,5,'Corrected payment','Correct actual amount',impact);
 if (r->>'balance')::numeric<>original+25 or not exists(select 1 from public.carwash_cash_movements where id=mv and amount=10 and deleted_at is null) then raise exception 'Payment edit failed';end if;
 if (select sum(amount) from public.carwash_crew_bonus_allocations where payout_id=p)<>15 then raise exception 'Allocation edit failed';end if;
 r:=public.crew_apply_correction(req,'payment',p,false,10,5,'Corrected payment','Correct actual amount',impact);
 if (r->>'balance')::numeric<>original+25 then raise exception 'Replay changed balance';end if;
 impact:=public.crew_correction_preview('bonus',b,false,10,0,'Corrected bonus');
 r:=public.crew_apply_correction(gen_random_uuid(),'bonus',b,false,10,0,'Corrected bonus','Correct bonus amount',impact);
 if (r->>'balance')::numeric<>original-5 or (select sum(amount) from public.carwash_crew_bonus_allocations where bonus_id=b)<>10 then raise exception 'Paid bonus edit failed';end if;
 impact:=public.crew_correction_preview('bonus',b,true,0,0,'');
 r:=public.crew_apply_correction(gen_random_uuid(),'bonus',b,true,0,0,'','Cancel erroneous bonus',impact);
 if (r->>'balance')::numeric<>original-15 or exists(select 1 from public.carwash_crew_bonus_allocations where bonus_id=b) then raise exception 'Paid bonus cancellation failed';end if;
 impact:=public.crew_correction_preview('payment',p,true,0,0,'');
 r:=public.crew_apply_correction(gen_random_uuid(),'payment',p,true,0,0,'','Cancel erroneous payment',impact);
 if (r->>'balance')::numeric<>original or not exists(select 1 from public.carwash_crew_payroll_payments where id=p and deleted_at is not null) or not exists(select 1 from public.carwash_cash_movements where id=mv and deleted_at is not null) then raise exception 'Payment cancellation failed';end if;
 if (select count(*) from public.audit_events where table_name='crew_financial_correction')<>4 then raise exception 'Audit or replay failed';end if;
 perform set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
 begin perform public.crew_correction_preview('payment',p,true,0,0,'');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Unauthorized correction allowed';end if;
end $test$;
rollback;
select 'CREW PAYMENT AND PAID BONUS CORRECTION PASSED' as result;
