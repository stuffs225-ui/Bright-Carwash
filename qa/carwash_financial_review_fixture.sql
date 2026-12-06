-- Only for disposable CI databases, not a migration. All IDs are fabricated.
insert into auth.users(id,phone) values
 ('22222222-2222-4222-8222-222222222222','+966500000002');
insert into public.app_members(user_id,role,active)
values('22222222-2222-4222-8222-222222222222','manager',true);
