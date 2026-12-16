-- Run once in the Supabase SQL editor, AFTER deploying the functions.
-- It makes the database call the "tick" function every minute, which sends
-- whatever messages are due.
--
-- Replace the two placeholders first:
--   YOUR-PROJECT-REF  -> from your Supabase project URL (https://YOUR-PROJECT-REF.supabase.co)
--   YOUR-TICK-SECRET  -> the same random value you set as the TICK_SECRET function secret

create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co/functions/v1/tick', 'webinar_crm_tick_url');
select vault.create_secret('YOUR-TICK-SECRET', 'webinar_crm_tick_secret');

select cron.schedule(
  'webinar-crm-tick',
  '* * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'webinar_crm_tick_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-tick-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'webinar_crm_tick_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);

-- To pause all sending:   select cron.unschedule('webinar-crm-tick');
-- To check recent runs:   select * from cron.job_run_details order by start_time desc limit 20;
