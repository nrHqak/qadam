-- Run from psql with -v user_id=... -v display_name=... -v college=... -v region=...
-- Onboard the first administrator of a new college. Only an existing Auth user qualifies.
\set ON_ERROR_STOP on
begin;
insert into qadam.profiles(id,name)
select id, :'display_name' from auth.users where id = :'user_id'::uuid
on conflict (id) do nothing;
with new_college as (
  insert into qadam.colleges(name,region) values (:'college', :'region') returning id
)
insert into qadam.college_members (college_id,user_id,role)
select id, (select id from auth.users where id = :'user_id'::uuid), 'admin'
from new_college;
commit;
