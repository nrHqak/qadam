-- Apply once in Supabase SQL Editor after creating the private qadam bucket.
-- The client can only manage its own avatar. No project data is exposed.
begin;
create policy qadam_avatar_read on storage.objects for select to authenticated
  using (bucket_id = 'qadam' and name = (select auth.uid())::text || '/avatar');
create policy qadam_avatar_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'qadam' and name = (select auth.uid())::text || '/avatar');
create policy qadam_avatar_update on storage.objects for update to authenticated
  using (bucket_id = 'qadam' and name = (select auth.uid())::text || '/avatar')
  with check (bucket_id = 'qadam' and name = (select auth.uid())::text || '/avatar');
commit;
