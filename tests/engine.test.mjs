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
  assert.match(tenBefore.text, /zoom\.us\/j\/1/);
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
