// Runs every minute (see supabase/setup/schedule.sql).
// 1. Makes the time-based moves (no-shows, unanswered invites).
// 2. Sends every automation message that is due and not yet sent.
import * as E from '../_shared/engine.js';
import { adminClient, loadContacts, loadCtx, saveContact } from '../_shared/db.ts';
import { sendFor } from '../_shared/send.ts';

// Messages more than this late are not sent (e.g. after downtime), so people
// never get a burst of stale reminders.
const GRACE_MS = 2 * 60 * 60 * 1000;
const MAX_PER_RUN = 150;

Deno.serve(async (req) => {
  const secret = Deno.env.get('TICK_SECRET');
  if (!secret || req.headers.get('x-tick-secret') !== secret) return new Response('Forbidden', { status: 403 });

  const db = adminClient();
  const ctx = await loadCtx(db);
  const contacts = await loadContacts(db);
  const now = Date.now();
  let moved = 0, sent = 0, failed = 0, test = 0;

  for (let c of contacts) {
    const next = E.autoTransition(c, ctx, now);
    if (next) {
      try { await saveContact(db, next); c = next; moved++; } catch (e) { console.error('move failed', c.id, e); }
    }
    for (const p of E.plan(c, ctx)) {
      if (sent + failed + test >= MAX_PER_RUN) break;
      if (!p.at || p.skipped) continue;
      const t = p.at.getTime();
      if (t > now || t < now - GRACE_MS) continue;

      // Claim the message first; the unique index makes a second claim fail,
      // so overlapping runs can never send it twice.
      const { data: row, error } = await db.from('crm_messages').insert({
        contact_id: c.id, dir: 'out', channel: p.s.ch, kind: 'step', body: p.text,
        step_id: p.s.id, cycle: c.stageAt ?? c.createdAt ?? 0, due_at: p.at.toISOString(), status: 'pending',
      }).select('id').single();
      if (error) {
        if (error.code !== '23505') console.error('claim failed', c.id, p.s.id, error);
        continue;
      }
      let r;
      try { r = await sendFor(p.s.ch, c, p.text, ctx); }
      catch (e) { r = { status: 'failed' as const, error: String(e) }; }
      await db.from('crm_messages').update({ status: r.status, provider_id: r.provider_id ?? null, error: r.error ?? null }).eq('id', row.id);
      if (r.status === 'sent') sent++; else if (r.status === 'test') test++; else failed++;
    }
  }
  return Response.json({ moved, sent, failed, test, testMode: ctx.settings.testMode !== false });
});
