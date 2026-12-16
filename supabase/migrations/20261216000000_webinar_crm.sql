-- Webinar CRM tables. Every name starts with crm_ so nothing collides with
-- other tables already in this Supabase project.

-- Who may use the CRM app: add your team's login emails here.
create table if not exists public.crm_team (
  email text primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_webinars (
  id uuid primary key default gen_random_uuid(),
  start_at timestamptz,
  data jsonb not null default '{}'::jsonb,   -- title, start, link, replay
  updated_at timestamptz not null default now()
);

create table if not exists public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  phone text,            -- E.164, e.g. +12145550123 (used to match replies)
  email text,
  stage text not null default 'reg',
  dnd boolean not null default false,
  data jsonb not null default '{}'::jsonb,   -- everything the app shows
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_contacts_phone_idx on public.crm_contacts (phone);

-- One row: automation settings and message wording (defaults come from the app).
create table if not exists public.crm_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.crm_settings (id) values (1) on conflict do nothing;

-- Every message sent or received.
create table if not exists public.crm_messages (
  id bigint generated always as identity primary key,
  contact_id uuid references public.crm_contacts (id) on delete cascade,
  dir text not null check (dir in ('in', 'out')),
  channel text not null,           -- sms, email, whatsapp, team
  kind text not null default 'step', -- step, auto, test, reply
  body text,
  step_id text,                    -- which automation message
  cycle bigint,                    -- when the contact entered the stage (ms)
  due_at timestamptz,
  status text not null default 'pending', -- pending, sent, failed, test, received
  provider_id text,
  error text,
  from_number text,
  created_at timestamptz not null default now()
);
-- The guarantee that an automation message is sent at most once per stage visit.
create unique index if not exists crm_messages_once
  on public.crm_messages (contact_id, step_id, cycle) where step_id is not null;
create index if not exists crm_messages_contact_idx on public.crm_messages (contact_id, created_at desc);

create or replace function public.crm_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists crm_contacts_touch on public.crm_contacts;
create trigger crm_contacts_touch before update on public.crm_contacts for each row execute function public.crm_touch();
drop trigger if exists crm_webinars_touch on public.crm_webinars;
create trigger crm_webinars_touch before update on public.crm_webinars for each row execute function public.crm_touch();
drop trigger if exists crm_settings_touch on public.crm_settings;
create trigger crm_settings_touch before update on public.crm_settings for each row execute function public.crm_touch();

-- Only signed-in people whose email is in crm_team can see or change anything.
create or replace function public.crm_is_team() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.crm_team where lower(email) = lower(auth.jwt() ->> 'email'))
$$;

alter table public.crm_team enable row level security;
alter table public.crm_webinars enable row level security;
alter table public.crm_contacts enable row level security;
alter table public.crm_settings enable row level security;
alter table public.crm_messages enable row level security;

drop policy if exists crm_team_read on public.crm_team;
create policy crm_team_read on public.crm_team for select to authenticated using (public.crm_is_team());
drop policy if exists crm_webinars_all on public.crm_webinars;
create policy crm_webinars_all on public.crm_webinars for all to authenticated using (public.crm_is_team()) with check (public.crm_is_team());
drop policy if exists crm_contacts_all on public.crm_contacts;
create policy crm_contacts_all on public.crm_contacts for all to authenticated using (public.crm_is_team()) with check (public.crm_is_team());
drop policy if exists crm_settings_all on public.crm_settings;
create policy crm_settings_all on public.crm_settings for all to authenticated using (public.crm_is_team()) with check (public.crm_is_team());
-- Messages are written only by the server; the team can read them.
drop policy if exists crm_messages_read on public.crm_messages;
create policy crm_messages_read on public.crm_messages for select to authenticated using (public.crm_is_team());

-- Live updates in the app.
do $$
declare t text;
begin
  foreach t in array array['crm_contacts', 'crm_webinars', 'crm_settings', 'crm_messages'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
