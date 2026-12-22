-- Page views for the landing page split test (control vs variation).
create table if not exists public.crm_events (
  id bigint generated always as identity primary key,
  page text not null,
  variant text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists crm_events_page_idx on public.crm_events (page, variant, created_at);
alter table public.crm_events enable row level security;
drop policy if exists "crm team reads events" on public.crm_events;
create policy "crm team reads events" on public.crm_events for select to authenticated using (public.crm_is_team());
-- Counts per page and variant, for the Forms & pages tab.
create or replace function public.crm_view_counts()
returns table (page text, variant text, views bigint)
language sql stable security invoker as $$
  select page, variant, count(*) from public.crm_events group by page, variant
$$;
