// Sending through Twilio (texts, WhatsApp) and Resend (email).
// Keys live in Supabase function secrets, never in this code:
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN,
//   TWILIO_MESSAGING_SERVICE_SID (preferred, needed for A2P 10DLC) or TWILIO_FROM,
//   TWILIO_WHATSAPP_FROM (optional, e.g. +14155238886),
//   RESEND_API_KEY, RESEND_FROM (e.g. "Justin <justin@yourdomain.com>"), RESEND_REPLY_TO (optional)
import * as E from './engine.js';
import type { Contact, Ctx } from './db.ts';

export type SendResult = { status: 'sent' | 'failed' | 'test'; provider_id?: string | null; error?: string | null };

const env = (k: string) => Deno.env.get(k) || '';

export async function sendSms(to: string, body: string, whatsapp = false): Promise<SendResult> {
  const sid = env('TWILIO_ACCOUNT_SID'), token = env('TWILIO_AUTH_TOKEN');
  if (!sid || !token) return { status: 'failed', error: 'Twilio is not set up yet' };
  const num = E.normalizePhone(to);
  if (!num) return { status: 'failed', error: 'No phone number' };
  const form = new URLSearchParams({ Body: body });
  if (whatsapp) {
    const from = env('TWILIO_WHATSAPP_FROM');
    if (!from) return { status: 'failed', error: 'WhatsApp is not set up yet' };
    form.set('To', 'whatsapp:' + num);
    form.set('From', 'whatsapp:' + E.normalizePhone(from));
  } else {
    form.set('To', num);
    const svc = env('TWILIO_MESSAGING_SERVICE_SID');
    if (svc) form.set('MessagingServiceSid', svc);
    else if (env('TWILIO_FROM')) form.set('From', E.normalizePhone(env('TWILIO_FROM')));
    else return { status: 'failed', error: 'No Twilio sending number set' };
  }
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(`${sid}:${token}`), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { status: 'sent', provider_id: j.sid ?? null } : { status: 'failed', error: `Twilio ${r.status}: ${j.message ?? 'error'}` };
}

export async function sendEmail(to: string, text: string, unsub = ''): Promise<SendResult> {
  const key = env('RESEND_API_KEY'), from = env('RESEND_FROM');
  if (!key || !from) return { status: 'failed', error: 'Resend is not set up yet' };
  if (!to) return { status: 'failed', error: 'No email address' };
  const { subject, body } = E.splitEmail(text);
  const payload: Record<string, unknown> = { from, to: [to], subject, text: unsub ? body + '\n\n--\nUnsubscribe from these emails: ' + unsub : body };
  if (unsub) payload.headers = { 'List-Unsubscribe': '<' + unsub + '>' };
  if (env('RESEND_REPLY_TO')) payload.reply_to = env('RESEND_REPLY_TO');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { status: 'sent', provider_id: j.id ?? null } : { status: 'failed', error: `Resend ${r.status}: ${j.message ?? 'error'}` };
}

/** Sends one automation message. In test mode nothing leaves the server. */
export async function sendFor(ch: string, c: Contact, text: string, ctx: Ctx): Promise<SendResult> {
  if (ctx.settings.testMode !== false) return { status: 'test' };
  switch (ch) {
    case 'sms': return sendSms(c.phone, text);
    case 'whatsapp': return sendSms(c.phone, text, true);
    case 'email': return sendEmail(c.email, text, E.link(ctx.settings, 'unsubscribe', c));
    case 'team': return ctx.settings.teamPhone ? sendSms(ctx.settings.teamPhone, text) : { status: 'failed', error: 'No team alert phone set' };
    default: return { status: 'failed', error: 'Unknown channel ' + ch };
  }
}
