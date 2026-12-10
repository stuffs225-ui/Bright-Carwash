begin;
select set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
do $test$
declare a uuid; b uuid; c uuid; rejected boolean; receipt jsonb;
begin
 insert into public.workers(name,active) values('Synthetic archived worker',false) returning id into a;
 insert into public.workers(name,active) values('Synthetic active worker',true) returning id into b;
 insert into public.workers(name,active) values('Synthetic linked worker',false) returning id into c;
 insert into public.worker_ledger(worker_id,kind,amount,occurred_at) values(c,'earning',10,now());
 receipt:=public.carwash_remove_archived_worker(a);
 if not (receipt->>'ok')::boolean or exists(select 1 from public.workers where id=a) then raise exception 'Archived deletion failed';end if;
 if not exists(select 1 from public.audit_events where table_name='workers' and row_id=a::text and action='DELETE' and before_row is not null) then raise exception 'Delete audit missing';end if;
 if not (public.carwash_remove_archived_worker(a)->>'already_removed')::boolean then raise exception 'Replay failed';end if;
 rejected:=false;begin perform public.carwash_remove_archived_worker(b);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Active worker deleted';end if;
 rejected:=false;begin perform public.carwash_remove_archived_worker(c);exception when others then rejected:=true;end;
 if not rejected or not exists(select 1 from public.worker_ledger where worker_id=c) then raise exception 'Worker ledger endangered';end if;
 perform set_config('request.jwt.claim.sub','77777777-7777-4777-8777-777777777777',true);
 rejected:=false;begin perform public.carwash_remove_archived_worker(c);exception when others then rejected:=true;end;
 if not rejected then raise exception 'Unauthorized deletion allowed';end if;
end $test$;
rollback;
select 'ARCHIVED WORKER SAFE RPC PASSED' as result;
