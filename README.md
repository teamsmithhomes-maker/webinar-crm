# webinar-crm

A CRM for home-buyer webinars. It holds registrations, a 7-stage pipeline, and every automated follow-up by text, email and WhatsApp. It is built on **Supabase** (database and scheduler), **Twilio** (texts and WhatsApp) and **Resend** (email).

| Folder | What it is |
|---|---|
| `web/` | The CRM you use in the browser: Dashboard, Conversations, Calendar, Opportunities, Contacts, Webinars, Forms & pages, Automations |
| `web/register.html`, `signup.html`, `registered.html`, `assessment.html`, `join.html`, `replay.html`, `book.html`, `unsubscribe.html`, `privacy.html`, `terms.html` | The buyer webinar funnel leads see: landing page with an A/B split (long "control" page or short "variation" form), a compliance registration page with separate marketing and non-marketing texting consent, the registered page (save the date, welcome video, add to calendar, step-by-step assessment, private session), countdown and join (button opens 5 minutes before start and marks attendance), replay, booking calendar, unsubscribe (turns on Do Not Disturb), privacy policy and terms |
| `supabase/functions/public` | Serves those lead pages (no sign-in; returns nothing private) |
| `supabase/functions/_shared/engine.js` | The automation rules: what message goes when. The browser and the server use this same file |
| `supabase/functions/tick` | Runs every minute, moves no-shows, and sends whatever is due |
| `supabase/functions/twilio-inbound` | Receives texts people send back: stop words, "yes" to invites, "thank you" auto-reply |
| `supabase/functions/api` | Used by the web app: log a reply, send a test, send a message from Conversations, bulk messages |
| `supabase/migrations` | The database tables (all start with `crm_`, so they don't touch anything else in your project) |
| `prototype/` | The original single-page prototype, kept for reference |

**Safety built in**

- **Test mode is on until you switch it off.** Messages are scheduled and logged, but nothing goes out until you tick *Send messages for real* on the Automations tab.
- **Each message sends at most once** per person per stage. A database rule enforces this.
- **Nothing old goes out in a burst.** Messages that are more than 2 hours late are skipped, not sent.
- **Opt-outs are honored.** Anyone who replies with a stop word gets no more messages.

---

## Setup

You need the [Supabase CLI](https://supabase.com/docs/guides/cli) on your computer. All commands run from this repository's folder.

### 1. Create the database tables

```bash
supabase login
```

```bash
supabase link --project-ref YOUR-PROJECT-REF
```

```bash
supabase db push
```

Your project ref is the `xxxx` part of `https://xxxx.supabase.co`.

### 2. Add your secrets to Supabase

Do this in the Supabase dashboard under **Edge Functions → Secrets**. Never put these values in this repository: it's public.

| Name | Where to find it |
|---|---|
| `TWILIO_ACCOUNT_SID` | Twilio Console home page |
| `TWILIO_AUTH_TOKEN` | Twilio Console home page |
| `TWILIO_MESSAGING_SERVICE_SID` | Messaging → Services (starts with `MG`); or set `TWILIO_FROM` to your number, like `+12145550123` |
| `TWILIO_WHATSAPP_FROM` | Only if you use WhatsApp, like `whatsapp:+12145550123` |
| `TWILIO_INBOUND_URL` | `https://YOUR-PROJECT-REF.supabase.co/functions/v1/twilio-inbound` |
| `RESEND_API_KEY` | Resend → API Keys |
| `RESEND_FROM` | Like `Justin <justin@yourdomain.com>` (the domain must be verified in Resend) |
| `RESEND_REPLY_TO` | Optional: where email replies should go |
| `TICK_SECRET` | Make up a long random password; you'll use it again in step 4 |

### 3. Deploy the functions

```bash
supabase functions deploy public
```

```bash
supabase functions deploy tick
```

```bash
supabase functions deploy twilio-inbound
```

```bash
supabase functions deploy api
```

### 4. Turn on the every-minute schedule

Open `supabase/setup/schedule.sql` and replace `YOUR-PROJECT-REF` and `YOUR-TICK-SECRET`. Paste it into the Supabase **SQL Editor** and run it. Don't commit the filled-in copy.

### 5. Add yourself to the team

In the SQL Editor, run:

```sql
insert into crm_team (email) values ('you@example.com');
```

Only emails in `crm_team` can open the CRM. Add a row for each teammate.

In **Authentication → URL Configuration**, add your site address from step 6 to **Redirect URLs**, so sign-in links come back to it.

### 6. Put the web app online

1. Edit `web/config.js` with your project URL and **anon public** key, found under Settings → API. The anon key is meant to be public; your data is protected by the team list.
2. On GitHub, open **Settings → Pages**. Choose *Deploy from a branch*, then `main` and `/ (root)`.
3. Open `https://teamsmithhomes-maker.github.io/webinar-crm/` and sign in with the email link.

### 7. Point Twilio at the CRM for replies

In Twilio, open your phone number, or your Messaging Service → Integration. Set **A message comes in** to a webhook: `https://YOUR-PROJECT-REF.supabase.co/functions/v1/twilio-inbound` (HTTP POST).

### 8. Test, then go live

1. On the **Automations** tab, fill in your booking link, city, time zone and team alert phone.
2. Use **Send a test** with your own phone, then your own email.
3. Add yourself as a registrant for a test webinar and watch the scheduled messages.
4. When everything looks right, tick **Send messages for real**.

### Before texting leads in the US

Twilio requires **A2P 10DLC registration** for business texting from a regular number. Start it early in Twilio → Messaging → Regulatory Compliance, because approval can take days. Also verify your sending domain in Resend so emails don't land in spam.

---

## Running the tests

```bash
node --test tests/*.test.mjs
```
