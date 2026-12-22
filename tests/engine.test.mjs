// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../supabase/functions/_shared/engine.js';

const tz = 'America/Chicago';
const settings = E.withDefaults({ booking: 'https://example.com/book', city: 'Dallas' });
const web = { id: 'w1', title: 'Home Buyer Webinar', start: E.zoned(2026, 12, 19, 18, 30, tz).toISOString(), link: 'https://zoom.us/j/1', replay: 'https://example.com/replay' };
const ctx = { webinars: { w1: web }, settings };
const base = { id: 'c1', first: 'Maria', last: 'Lopez', phone: '+12145550123', email: 'm@example.com', webinarId: 'w1' };

test('registration countdown: reminders before start, past ones skipped', () => {
  const signup = E.zoned(2026, 12, 15, 10, 0, tz).getTime(); // 4 days before
  const p = E.plan({ ...base, stage: 'reg', stageAt: signup, createdAt: signup }, ctx);
  const byId = Object.fromEntries(p.map(x => [x.s.id, x]));
  assert.equal(byId['reg-01'], undefined, 'invite-yes text only when invitedYes');
  assert.ok(byId['reg-03'].at.getTime() === signup, 'confirmation email right away');
  assert.equal(byId['reg-07'].skipped, true, '6-days-before email skipped');
  const start = new Date(web.start).getTime();
  const tenBefore = p.find(x => x.s.anchor === 'webinar' && x.s.off === -10 && x.s.ch === 'sms');
  assert.equal(tenBefore.at.getTime(), start - 10 * 60000);
  assert.match(tenBefore.text, /join\.html\?c=c1/); // personal tracking link, which forwards to the Zoom link
});

test('fill uses the account time zone', () => {
  const t = E.fill('{date} at {time} in {city}', { ...base }, ctx);
  assert.equal(t, 'Saturday, December 19 at 6:30 PM in Dallas');
});

test('did not attend: first text waits for a weekday 9-5, rest chain off it', () => {
  const entry = E.zoned(2026, 12, 19, 19, 30, tz).getTime(); // Saturday evening
  const p = E.plan({ ...base, stage: 'noshow', stageAt: entry }, ctx);
  assert.equal(p[0].at.toISOString(), E.zoned(2026, 12, 21, 9, 0, tz).toISOString(), 'Monday 9 AM');
  assert.equal(p[1].at.getTime() - p[0].at.getTime(), 5 * 60000, 'email 5 minutes later');
  assert.equal(p[2].at.getTime() - p[1].at.getTime(), 2 * 864e5, 'text 2 days later');
});

test('booked while registered keeps the webinar reminders', () => {
  const booked = E.zoned(2026, 12, 16, 10, 0, tz).getTime();
  const appt = E.zoned(2026, 12, 22, 14, 0, tz).toISOString();
  const p = E.plan({ ...base, stage: 'booked', stageAt: booked, keepReg: true, appt }, ctx);
  assert.ok(p.some(x => x.s.stage === 'reg' && x.s.off === -10), 'still gets live-in-10 text');
  assert.ok(p.every(x => x.s.stage === 'booked' || x.at >= new Date(booked)), 'no reminders from before booking');
  const team = p.find(x => x.s.ch === 'team');
  assert.equal(team.at.getTime(), new Date(appt).getTime() - 10 * 60000);
});

test('stop words unsubscribe and block auto-replies', () => {
  const { c, res } = E.applyReply({ ...base, stage: 'reg', stageAt: 1 }, 'STOP thank you', ctx);
  assert.equal(res.dnd, 'stop');
  assert.equal(res.auto, undefined);
  assert.equal(c.dnd, true);
  assert.equal(c.stage, 'dnd');
  assert.deepEqual(E.plan(c, ctx), []);
});

test('invite replies: yes registers, anything else declines', () => {
  const inv = { ...base, stage: 'invited', stageAt: 1 };
  const yes = E.applyReply(inv, 'Yup!', ctx, 5);
  assert.equal(yes.res.invite, 'yes');
  assert.equal(yes.c.stage, 'reg');
  assert.ok(E.plan(yes.c, ctx).some(x => x.s.id === 'reg-01'), 'gets the "Awesome!" confirmation');
  const no = E.applyReply(inv, 'not right now', ctx);
  assert.equal(no.res.invite, 'no');
  assert.equal(no.c.declined, true);
});

test('thank you gets the auto-reply', () => {
  const { res } = E.applyReply({ ...base, stage: 'reg', stageAt: 1 }, 'Thank you so much!', ctx);
  assert.equal(res.auto, 'No problem, see you there!');
});

test('auto moves: no-show 1 hour after start, invite declined after 3 days', () => {
  const start = new Date(web.start).getTime();
  assert.equal(E.autoTransition({ ...base, stage: 'reg', stageAt: 1 }, ctx, start + 59 * 60000), null);
  const ns = E.autoTransition({ ...base, stage: 'reg', stageAt: 1 }, ctx, start + 61 * 60000);
  assert.equal(ns.stage, 'noshow');
  assert.match(ns.notes, /Did Not Attend Webinar/);
  const inv = E.autoTransition({ ...base, stage: 'invited', stageAt: 0 }, ctx, 3 * 864e5 + 1);
  assert.equal(inv.declined, true);
});

test('late stages and DND send nothing', () => {
  for (const st of ['done', 'progress', 'closed', 'dnd']) assert.deepEqual(E.plan({ ...base, stage: st, stageAt: 1 }, ctx), []);
});

test('step ids are unique and permanent', () => {
  const ids = E.DEFAULT_STEPS.map(s => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], 'invited-01');
});

test('phone numbers normalize to E.164', () => {
  assert.equal(E.normalizePhone('(214) 555-0123'), '+12145550123');
  assert.equal(E.normalizePhone('whatsapp:+12145550123'), '+12145550123');
  assert.equal(E.normalizePhone('1-214-555-0123'), '+12145550123');
});

test('sign-up form: new, existing, booked and DND contacts', () => {
  const S = E.withDefaults({}), w = { id: 'w', title: 'Class', start: new Date(Date.now() + 3 * 864e5).toISOString() }, ctx = { webinars: { w }, settings: S };
  const n = E.registerForm(null, { first: 'Ann', phone: '2145550100', consent: true, consentText: 'ok' }, w, ctx, 1000, 'id1');
  assert.equal(n.stage, 'reg'); assert.equal(n.id, 'id1'); assert.ok(n.tags.includes('webinar registered')); assert.equal(n.consent.at, 1000);
  const back = E.registerForm({ ...n, stage: 'noshow', reReg: true }, { first: 'Ann' }, w, ctx, 2000);
  assert.equal(back.stage, 'reg'); assert.equal(back.stageAt, 2000); assert.equal(back.reReg, false);
  const bk = E.registerForm({ ...n, stage: 'booked' }, {}, w, ctx, 2000);
  assert.equal(bk.stage, 'booked'); assert.equal(bk.keepReg, true);
  const dn = E.registerForm({ ...n, stage: 'dnd', dnd: true }, {}, w, ctx, 2000);
  assert.equal(dn.stage, 'dnd');
});

test('join link marks attendance only around class time', () => {
  const start = Date.parse('2026-12-20T00:30:00Z'), w = { id: 'w', start: new Date(start).toISOString(), link: 'https://zoom' }, ctx = { webinars: { w }, settings: E.withDefaults({}) };
  const c = { id: 'c', first: 'A', webinarId: 'w', stage: 'reg', stageAt: 0 };
  assert.equal(E.joinLink(c, ctx, start - 2 * 3600e3), null);
  const j = E.joinLink(c, ctx, start + 60e3);
  assert.equal(j.stage, 'nobook'); assert.equal(j.attended, true);
  const b = E.joinLink({ ...c, stage: 'booked' }, ctx, start);
  assert.equal(b.stage, 'booked'); assert.equal(b.preBooked, true);
  assert.equal(E.joinLink({ ...c, stage: 'done' }, ctx, start), null);
  assert.ok(E.fill('{join_link}', c, ctx).endsWith('join.html?c=c'));
});

test('booking a call and open slots', () => {
  const S = E.withDefaults({}), ctx = { webinars: {}, settings: S };
  const b = E.bookCall({ id: 'c', first: 'A', stage: 'nobook', notes: '' }, '2026-12-22T16:00:00Z', ctx, 5);
  assert.equal(b.stage, 'booked'); assert.equal(b.stageAt, 5); assert.match(b.notes, /Call scheduled/);
  assert.equal(E.bookCall({ id: 'c', stage: 'closed' }, '2026-12-22T16:00:00Z', ctx).stage, 'closed');
  const mon9 = Date.parse('2026-12-21T15:00:00Z'); // Monday 9:00 Chicago
  const all = E.openSlots({ ...S, calendar: { ...S.calendar, notice: 0, range: 0 } }, [], mon9);
  assert.equal(all.length, 16); assert.equal(all[0], mon9);
  const taken = E.openSlots({ ...S, calendar: { ...S.calendar, notice: 0, range: 0 } }, [mon9 + 30 * 60e3], mon9);
  assert.equal(taken.length, 15);
  assert.equal(E.openSlots(S, [], Date.parse('2026-12-19T15:00:00Z')).filter(t => [0, 6].includes(new Date(t - 6 * 3600e3).getUTCDay())).length, 0);
});

test('lead stage sends nothing', () => {
  assert.deepEqual(E.plan({ id: 'c', stage: 'lead', stageAt: 0 }, { webinars: {}, settings: E.withDefaults({}) }), []);
});

test('no texting consent means emails only; no class means waitlist', () => {
  const S = E.withDefaults({}), w = { id: 'w', title: 'Class', start: new Date(Date.now() + 3 * 864e5).toISOString() }, ctx = { webinars: { w }, settings: S };
  const n = E.registerForm(null, { first: 'Ann', phone: '2145550100', consent: false }, w, ctx, Date.now(), 'id1');
  assert.equal(n.noSms, true);
  const chans = new Set(E.plan(n, ctx).map(p => p.s.ch));
  assert.ok(chans.has('email')); assert.ok(!chans.has('sms')); assert.ok(!chans.has('whatsapp'));
  const wl = E.registerForm(null, { first: 'Bo', phone: '2145550101', consent: true }, null, ctx, Date.now(), 'id2');
  assert.equal(wl.stage, 'lead'); assert.ok(wl.tags.includes('waitlist')); assert.equal(wl.noSms, false);
  assert.match(E.consentText({ ...S, business: 'Acme Realty' }), /from Acme Realty/);
});

test('split consent: reminders-only people get no marketing texts, emails still go', () => {
  const later = { ...web, start: new Date(Date.parse(web.start) + 30 * 864e5).toISOString() };
  const c = E.registerForm(null, { first: 'Ann', phone: '2145550100', split: true, consentMkt: false, consentTxn: true, variant: 'compliance', source: 'Registration page' }, later, { ...ctx, webinars: { w1: later } }, 1000, 'id2');
  assert.equal(c.noSms, false); assert.equal(c.smsTxn, true); assert.equal(c.smsMkt, false); assert.equal(c.variant, 'compliance');
  assert.equal(c.source, 'Registration page'); assert.equal(c.consent.mkt, false);
  const mkt = { ch: 'sms', stage: 'invited' }, rem = { ch: 'sms', stage: 'reg' }, mail = { ch: 'email', stage: 'invited' };
  assert.equal(E.textAllowed(c, mkt), false); assert.equal(E.textAllowed(c, rem), true); assert.equal(E.textAllowed(c, mail), true);
  const none = E.registerForm(null, { first: 'Bo', phone: '2145550101', consentMkt: false, consentTxn: false }, later, ctx, 1000, 'id3');
  assert.equal(none.noSms, true); assert.equal(E.textAllowed(none, rem), false);
  // older contacts with one checkbox keep getting both kinds
  assert.equal(E.textAllowed({ ...base }, mkt), true);
  const one = E.registerForm(null, { first: 'Cy', phone: '2145550102', consent: true }, later, ctx, 1000, 'id4');
  assert.equal(one.smsMkt, true); assert.equal(one.smsTxn, true);
});

test('unsubscribe and replay links are personal', () => {
  const S = E.withDefaults({ siteUrl: 'https://x.test/web/' });
  const t = E.fill('{unsubscribe_link} {replay_link}', { ...base }, { webinars: { w1: web }, settings: S });
  assert.equal(t, 'https://x.test/web/unsubscribe.html?c=c1 https://x.test/web/replay.html?c=c1');
  assert.equal(E.consentText({ business: 'Acme' }, 'consentMkt').includes('from Acme'), true);
});
