// Public endpoint for the lead-facing pages (no sign-in): the webinar sign-up
// form, the pre-class assessment, personal join links and the booking calendar.
// It only ever returns what those pages need, never other contacts' details.
//   { action: 'info' }                                   -> upcoming webinars + page settings
//   { action: 'register', webinarId, first, last, phone, email, consent, website }
//   { action: 'contact', c }                             -> first name + webinar, for a personal page
//   { action: 'assess', c, answers }
//   { action: 'join', c }                                -> marks attended, returns the meeting link
//   { action: 'slots', c? }                              -> open booking times
//   { action: 'book', c?, slot, first, last, phone, email }
import * as E from '../_shared/engine.js';
import { adminClient, findContactByPhone, loadCtx, saveContact, type Contact } from '../_shared/db.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const body = await req.json().catch(() => ({}));
  const db = adminClient();
  const ctx = await loadCtx(db);
  const S = ctx.settings, tz = S.timezone || 'America/Chicago', now = Date.now();
  const upcoming = Object.values(ctx.webinars)
    .filter((w: any) => w.start && new Date(w.start).getTime() + E.H * 60000 > now)
    .sort((a: any, b: any) => +new Date(a.start) - +new Date(b.start));

  async function getContact(): Promise<Contact | null> {
    const id = str(body.c, 40);
    if (!UUID.test(id)) return null;
    const { data } = await db.from('crm_contacts').select('id,data').eq('id', id).maybeSingle();
    return data ? { ...data.data, id: data.id } : null;
  }
  async function findOrNew(phone: string, email: string): Promise<Contact | null> {
    const byPhone = phone ? await findContactByPhone(db, phone) : null;
    if (byPhone) return byPhone;
    if (!email) return null;
    const { data } = await db.from('crm_contacts').select('id,data').ilike('email', email).order('updated_at', { ascending: false }).limit(1);
    return data && data[0] ? { ...data[0].data, id: data[0].id } : null;
  }
  async function insertContact(c: Contact) {
    const { error } = await db.from('crm_contacts').insert({ id: c.id, phone: E.normalizePhone(c.phone) || null, email: c.email || null, stage: c.stage, dnd: !!c.dnd, data: c });
    if (error) throw error;
  }
  const lead = (c: Contact) => {
    const w = ctx.webinars[c.webinarId];
    return { first: c.first || '', webinar: w ? { title: w.title, when: E.when(w.start, tz) } : null, appt: c.appt ? E.when(c.appt, tz) : '', assessed: !!c.assess };
  };
  const pageInfo = { sender: S.sender, city: S.city, timezone: tz, consent: E.consentText(S), length: S.calendar.length, business: S.business || S.sender, contactEmail: S.contactEmail, contactPhone: S.contactPhone, landing: S.landing };

  switch (body.action) {
    case 'info': {
      const counts: Record<string, number> = {};
      if (upcoming.length) {
        const { data } = await db.from('crm_contacts').select('data->>webinarId').in('data->>webinarId', upcoming.map((w: any) => w.id));
        for (const r of (data ?? []) as any[]) counts[r.webinarId] = (counts[r.webinarId] || 0) + 1;
      }
      return json({ ...pageInfo, webinars: upcoming.map((w: any) => ({ id: w.id, title: w.title, when: E.when(w.start, tz), start: w.start, day: E.dOnly(w.start, tz), time: E.tOnly(w.start, tz), registered: counts[w.id] || 0 })) });
    }

    case 'register': {
      if (str(body.website)) return json({ ok: true }); // honeypot: bots fill hidden fields
      let w: any = ctx.webinars[str(body.webinarId, 40)] || upcoming[0] || null;
      if (w && new Date(w.start).getTime() + E.H * 60000 < now) w = upcoming[0] || null;
      const f = { first: str(body.first, 60), last: str(body.last, 60), phone: str(body.phone, 30), email: str(body.email, 120).toLowerCase(), consent: !!body.consent, consentText: E.consentText(S) };
      if (!f.first) return json({ error: 'Please enter your first name.' }, 400);
      if (E.normalizePhone(f.phone).length < 11) return json({ error: 'Please enter a valid mobile number.' }, 400);
      if (f.email && !EMAIL.test(f.email)) return json({ error: 'Please check your email address.' }, 400);
      const old = await findOrNew(f.phone, f.email);
      const c = E.registerForm(old, f, w, ctx, now, crypto.randomUUID());
      if (old) await saveContact(db, c); else await insertContact(c);
      return json({ ok: true, c: c.id, waitlist: !w, webinar: w ? { title: w.title, when: E.when(w.start, tz) } : null });
    }

    case 'contact': {
      const c = await getContact();
      return c ? json({ ...pageInfo, ...lead(c) }) : json({ error: 'This link is not valid.' }, 404);
    }

    case 'assess': {
      const c = await getContact();
      if (!c) return json({ error: 'This link is not valid.' }, 404);
      const a: Record<string, unknown> = { at: now };
      for (const [k, , opts] of E.AQ as [string, string, string[]?][]) {
        const v = str((body.answers || {})[k], 1000);
        a[k] = opts && v && !opts.includes(v) ? '' : v;
      }
      const tags = [...new Set([...(c.tags || []), 'assessment submitted'])];
      await saveContact(db, { ...c, assess: a, tags });
      return json({ ok: true });
    }

    case 'join': {
      const c = await getContact();
      if (!c) return json({ error: 'This link is not valid.' }, 404);
      const w: any = ctx.webinars[c.webinarId];
      const moved = E.joinLink(c, ctx, now);
      if (moved) await saveContact(db, { ...moved, tags: [...new Set([...(c.tags || []), 'attended webinar'])] });
      if (!w || !w.link) return json({ error: 'The meeting link is not ready yet. Please try again closer to the start time.', ...lead(c) }, 409);
      const early = new Date(w.start).getTime() - 30 * 60000 > now;
      return json({ link: w.link, early, ...lead(c) });
    }

    case 'slots': {
      const { data } = await db.from('crm_contacts').select('data').not('data->>appt', 'is', null);
      const taken = (data ?? []).map((r: any) => Date.parse(r.data.appt)).filter((t: number) => t > now - 864e5);
      const c = await getContact();
      return json({ ...pageInfo, ...(c ? lead(c) : {}), slots: E.openSlots(S, taken, now).map((t: number) => ({ t, label: E.when(t, tz), day: E.dOnly(t, tz), time: E.tOnly(t, tz) })) });
    }

    case 'book': {
      if (str(body.website)) return json({ ok: true });
      const slot = Number(body.slot);
      const { data } = await db.from('crm_contacts').select('data').not('data->>appt', 'is', null);
      const taken = (data ?? []).map((r: any) => Date.parse(r.data.appt));
      if (!E.openSlots(S, taken, now).includes(slot)) return json({ error: 'Sorry, that time was just taken. Please pick another.' }, 409);
      let c = await getContact();
      const appt = new Date(slot).toISOString();
      if (c) {
        await saveContact(db, E.bookCall(c, appt, ctx, now));
      } else {
        const f = { first: str(body.first, 60), last: str(body.last, 60), phone: str(body.phone, 30), email: str(body.email, 120).toLowerCase() };
        if (!f.first) return json({ error: 'Please enter your first name.' }, 400);
        if (E.normalizePhone(f.phone).length < 11) return json({ error: 'Please enter a valid mobile number.' }, 400);
        const old = await findOrNew(f.phone, f.email);
        if (old) {
          await saveContact(db, E.bookCall({ ...old, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) }, appt, ctx, now));
        } else {
          c = { id: crypto.randomUUID(), ...f, stage: 'nobook', stageAt: now, createdAt: now, attended: false, notes: '', source: 'Booking page', tags: ['booked from calendar'], consent: body.consent ? { at: now, text: E.consentText(S) } : undefined, noSms: !body.consent };
          await insertContact(E.bookCall(c, appt, ctx, now));
        }
      }
      return json({ ok: true, when: E.when(slot, tz) });
    }
  }
  return json({ error: 'Unknown action' }, 400);
});
