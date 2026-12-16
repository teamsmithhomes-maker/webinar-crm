import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.1';
import * as E from './engine.js';
import { type Contact, type Ctx, saveContact } from './db.ts';
import { sendSms } from './send.ts';

/**
 * A reply arrived (from Twilio, or logged by hand in the app). Logs it, applies
 * the stop-word / invite / auto-reply automations, and sends any auto-reply.
 */
export async function handleReply(
  db: SupabaseClient, ctx: Ctx, contact: Contact | null, text: string,
  opts: { channel?: string; from?: string; kind?: string } = {},
) {
  const channel = opts.channel || 'sms';
  await db.from('crm_messages').insert({
    contact_id: contact?.id ?? null, dir: 'in', channel, kind: opts.kind || 'reply', body: text,
    status: 'received', from_number: opts.from ?? null,
  });
  if (!contact) return { res: {} as Record<string, unknown>, contact: null };

  const { c, res } = E.applyReply(contact, text, ctx, Date.now());
  await saveContact(db, c);

  if (res.auto && !c.dnd) {
    const r = ctx.settings.testMode !== false ? { status: 'test' as const } : await sendSms(c.phone, res.auto, channel === 'whatsapp');
    await db.from('crm_messages').insert({
      contact_id: c.id, dir: 'out', channel: channel === 'whatsapp' ? 'whatsapp' : 'sms', kind: 'auto',
      body: res.auto, status: r.status, provider_id: r.provider_id ?? null, error: r.error ?? null,
    });
  }
  return { res, contact: c };
}
