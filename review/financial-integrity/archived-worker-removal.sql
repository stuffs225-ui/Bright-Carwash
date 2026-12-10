-- Scoped manager-only deletion. Keep direct DELETE revoked and preserve referenced workers.
create or replace function private.carwash_remove_archived_worker(p_worker uuid)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare w public.workers%rowtype;
begin
 if auth.uid() is null or not exists(select 1 from public.app_members where user_id=auth.uid() and active and role in ('owner','manager')) then raise exception 'صلاحية المدير مطلوبة';end if;
 if p_worker is null then raise exception 'اختر العامل المؤرشف';end if;
 select * into w from public.workers where id=p_worker for update;
 if not found then return jsonb_build_object('ok',true,'already_removed',true);end if;
 if w.active then raise exception 'أرشف العامل أولًا';end if;
 if exists(select 1 from public.worker_ledger where worker_id=w.id) or exists(select 1 from public.expenses where salary_worker_id=w.id) then raise exception 'العامل مرتبط بسجل مالي؛ لا يمكن حذفه مع حفظ حساباته';end if;
 delete from public.workers where id=w.id and not active;
 if not found then raise exception 'لم يتأكد حذف العامل';end if;
 insert into public.audit_events(table_name,row_id,action,actor_id,before_row,after_row) values('workers',w.id::text,'DELETE',auth.uid(),to_jsonb(w),null);
 return jsonb_build_object('ok',true);
end $fn$;
revoke all on function private.carwash_remove_archived_worker(uuid) from public,anon,authenticated,service_role;
grant execute on function private.carwash_remove_archived_worker(uuid) to authenticated;
create or replace function public.carwash_remove_archived_worker(p_worker uuid)
returns jsonb language sql security invoker set search_path='' as $fn$ select private.carwash_remove_archived_worker(p_worker); $fn$;
revoke all on function public.carwash_remove_archived_worker(uuid) from public,anon,authenticated,service_role;
grant execute on function public.carwash_remove_archived_worker(uuid) to authenticated;
