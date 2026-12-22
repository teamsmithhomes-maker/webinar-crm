// Called by the web app (signed-in team members only).
//   { action: 'log-reply', contactId, text }  -> same handling as a real incoming text
//   { action: 'send-test', channel: 'sms'|'email', to } -> sends one test message now
//   { action: 'send', contactId, channel, text }        -> a message typed in Conversations
//   { action: 'broadcast', contactIds, channel, text }  -> the same message to many contacts
// 'send' and 'broadcast' follow test mode and skip anyone on Do not disturb.
import { createClient } from 'npm:@supabase/supabase-js@2.49.1';
import * as E from '../_shared/engine.js';
import { adminClient, loadCtx, type Contact } from '../_shared/db.ts';
import { handleReply } from '../_shared/inbound.ts';
import { sendEmail, sendFor, sendSms } from '../_shared/send.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const auth = req.headers.get('Authorization') || '';
  const userDb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await userDb.auth.getUser();
  if (!user?.email) return json({ error: 'Please sign in' }, 401);

  const db = adminClient();
  const { data: member } = await db.from('crm_team').select('email').ilike('email', user.email).maybeSingle();
  if (!member) return json({ error: 'Your email is not on the team list' }, 403);

  const body = await req.json().catch(() => ({}));

  if (body.action === 'log-reply') {
    const text = String(body.text || '').trim();
    if (!text) return json({ error: 'Empty reply' }, 400);
    const { data: row } = await db.from('crm_contacts').select('id,data').eq('id', body.contactId).maybeSingle();
    if (!row) return json({ error: 'Contact not found' }, 404);
    const ctx = await loadCtx(db);
    const { res } = await handleReply(db, ctx, { ...row.data, id: row.id }, text, { kind: 'reply' });
    return json({ ok: true, ...res });
  }

  if (body.action === 'send-test') {
    const to = String(body.to || '').trim();
    const r = body.channel === 'email'
      ? await sendEmail(to, 'Subject: Webinar CRM test email\n\nThis is a test from your webinar CRM. Email sending works.')
      : await sendSms(to, 'Test from your webinar CRM. Texting works!');
    await db.from('crm_messages').insert({ dir: 'out', channel: body.channel === 'email' ? 'email' : 'sms', kind: 'test', body: 'Test to ' + to, status: r.status, provider_id: r.provider_id ?? null, error: r.error ?? null });
    return json(r, r.status === 'sent' ? 200 : 502);
  }

  if (body.action === 'send' || body.action === 'broadcast') {
    const ch = ['sms', 'email', 'whatsapp'].includes(body.channel) ? body.channel : 'sms';
    const text = String(body.text || '').trim();
    if (!text) return json({ error: 'Type a message first' }, 400);
    const ids: string[] = (body.action === 'send' ? [body.contactId] : body.contactIds || []).filter(Boolean).slice(0, 2000);
    if (!ids.length) return json({ error: 'No contacts chosen' }, 400);
    const ctx = await loadCtx(db);
    const out = { sent: 0, test: 0, failed: 0, skipped: 0, error: '' as string };
    for (let i = 0; i < ids.length; i += 200) {
      const { data: rows, error } = await db.from('crm_contacts').select('id,data').in('id', ids.slice(i, i + 200));
      if (error) return json({ error: error.message }, 500);
      for (const row of rows ?? []) {
        const c: Contact = { ...row.data, id: row.id };
        if (c.dnd || (ch === 'email' ? !c.email : !c.phone || c.noSms)) { out.skipped++; continue; }
        const msg = E.fill(text, c, ctx);
        const r = await sendFor(ch, c, msg, ctx);
        out[r.status]++;
        if (r.error) out.error = r.error;
        await db.from('crm_messages').insert({ contact_id: c.id, dir: 'out', channel: ch, kind: body.action === 'send' ? 'manual' : 'broadcast', body: msg, status: r.status, provider_id: r.provider_id ?? null, error: r.error ?? null });
      }
    }
    return json({ ok: true, ...out, testMode: ctx.settings.testMode !== false });
  }

  return json({ error: 'Unknown action' }, 400);
});
