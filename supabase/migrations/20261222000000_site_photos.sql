-- Public storage for the sign-up page's photos (host photo). Anyone can view;
-- only team members can upload or replace.
insert into storage.buckets (id, name, public) values ('site', 'site', true) on conflict (id) do nothing;
drop policy if exists "crm team uploads site photos" on storage.objects;
create policy "crm team uploads site photos" on storage.objects for insert to authenticated with check (bucket_id = 'site' and public.crm_is_team());
drop policy if exists "crm team updates site photos" on storage.objects;
create policy "crm team updates site photos" on storage.objects for update to authenticated using (bucket_id = 'site' and public.crm_is_team());
drop policy if exists "crm team deletes site photos" on storage.objects;
create policy "crm team deletes site photos" on storage.objects for delete to authenticated using (bucket_id = 'site' and public.crm_is_team());
