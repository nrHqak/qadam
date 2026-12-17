-- psql -v user_id=... -v display_name=... -v college_id=... -f database/student.sql
-- Existing Auth users and colleges only. Keep any existing membership unchanged.
\set ON_ERROR_STOP on
begin;
insert into qadam.profiles (id, name)
select id, :'display_name' from auth.users where id = :'user_id'::uuid
on conflict (id) do nothing;
insert into qadam.college_members (college_id, user_id, role)
values (:'college_id'::uuid,
        (select id from auth.users where id = :'user_id'::uuid),
        'student')
on conflict (college_id, user_id) do nothing;
select user_id, college_id, role from qadam.college_members
where user_id = :'user_id'::uuid and college_id = :'college_id'::uuid;
commit;
