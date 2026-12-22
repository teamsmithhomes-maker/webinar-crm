// The lead-facing pages: sign-up form, pre-class assessment, join link, booking calendar.
// They talk only to the "public" server function, which hands back nothing private.
import { AQ } from '../supabase/functions/_shared/engine.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const qs = new URLSearchParams(location.search);
const c = qs.get('c') || '';
if (qs.get('embed')) document.body.classList.add('embed');
const app = $('#app');

async function call(action, body = {}) {
  const r = await fetch(SUPABASE_URL + '/functions/v1/public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + SUPABASE_ANON_KEY },
    body: JSON.stringify({ action, ...body }),
  });
  const j = await r.json().catch(() => ({ error: 'Something went wrong. Please try again.' }));
  if (!r.ok && !j.link) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { data: j });
  return j;
}
const fail = e => { app.innerHTML = `<h1>Sorry</h1><p class="err">${esc(e.message)}</p>`; };
const brand = i => { if (i && i.sender) $('#brand').textContent = i.sender + (i.city ? ' · ' + i.city : ''); };
const busy = (f, on) => { const b = f.querySelector('button[type=submit],button:not([type])'); if (b) { b.disabled = on; b.dataset.l ??= b.textContent; b.textContent = on ? 'One moment…' : b.dataset.l; } };
const contactFields = (consent) => `<div class="two"><label>First name<input name="first" required autocomplete="given-name"></label><label>Last name<input name="last" autocomplete="family-name"></label></div>
  <label>Mobile phone<input name="phone" type="tel" required autocomplete="tel" inputmode="tel"></label>
  <label>Email<input name="email" type="email" autocomplete="email"></label>
  <label class="check"><input type="checkbox" name="consent" required><span>${esc(consent)}</span></label>
  <div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>`;
const formData = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, k === 'consent' ? true : String(v)]));

/* ---------- sign-up form ---------- */
async function register() {
  const i = await call('info');
  brand(i);
  document.title = (i.city ? i.city + ' ' : '') + 'Home Buyers Webinar';
  if (!i.webinars.length) { app.innerHTML = `<h1>Free Home Buyers Webinar</h1><p>There's no class on the calendar right now. Please check back soon!</p>`; return; }
  const pick = i.webinars.find(w => w.id === qs.get('w')) || i.webinars[0];
  app.innerHTML = `<h1>Free ${esc(i.city ? i.city + ' ' : '')}Home Buyers Webinar</h1>
  <p>Learn how much home you can afford, the programs that help with your down payment, and how to save thousands on your first or next home.</p>
  <form id="f">${i.webinars.length > 1 ? `<label>Choose a class<select name="webinarId">${i.webinars.map(w => `<option value="${esc(w.id)}" ${w.id === pick.id ? 'selected' : ''}>${esc(w.when)}</option>`).join('')}</select></label>` : `<div class="event"><b>${esc(pick.title)}</b>${esc(pick.when)}</div><input type="hidden" name="webinarId" value="${esc(pick.id)}">`}
  ${contactFields(i.consent)}<p class="err" id="e" role="alert"></p><button>Save my seat</button></form>`;
  $('#f').onsubmit = async e => {
    e.preventDefault(); const f = e.target; busy(f, true); $('#e').textContent = '';
    try {
      const r = await call('register', formData(f));
      if (!r.c) { app.innerHTML = '<h1>You\'re registered!</h1>'; return; }
      location.href = 'assessment.html?c=' + encodeURIComponent(r.c) + '&new=1' + (qs.get('embed') ? '&embed=1' : '');
    } catch (err) { $('#e').textContent = err.message; busy(f, false); }
  };
}

/* ---------- pre-class assessment ---------- */
async function assessment() {
  const i = await call('contact', { c });
  brand(i);
  const head = qs.get('new') ? `<div class="event ok"><b>You're registered, ${esc(i.first)}!</b>${i.webinar ? esc(i.webinar.title + ' · ' + i.webinar.when) : ''}<br><span class="mute">Watch your texts and email for your personal join link.</span></div>` : '';
  if (i.assessed && !qs.get('new')) { app.innerHTML = `<h1>Thanks, ${esc(i.first)}!</h1><p>We already have your answers. See you in class!</p>`; return; }
  app.innerHTML = `${head}<h1>Pre-class assessment</h1><p>Seven quick questions so the class covers what matters to you. It takes about 2 minutes.</p>
  <form id="f">${AQ.map(([k, q, opts]) => opts
    ? `<fieldset><legend>${esc(q)}</legend><div class="opts">${opts.map(o => `<label><input type="radio" name="${k}" value="${esc(o)}">${esc(o)}</label>`).join('')}</div></fieldset>`
    : `<label>${esc(q)}<textarea name="${k}"></textarea></label>`).join('')}
  <p class="err" id="e" role="alert"></p><button>Send my answers</button></form>`;
  $('#f').onsubmit = async e => {
    e.preventDefault(); const f = e.target; busy(f, true);
    try { await call('assess', { c, answers: Object.fromEntries(new FormData(f)) }); app.innerHTML = `<h1>Thank you, ${esc(i.first)}!</h1><p>Your answers are in. ${i.webinar ? 'See you on ' + esc(i.webinar.when) + '.' : ''}</p>`; }
    catch (err) { $('#e').textContent = err.message; busy(f, false); }
  };
}

/* ---------- personal join link ---------- */
async function join() {
  let r;
  try { r = await call('join', { c }); } catch (e) { brand(e.data); app.innerHTML = `<h1>Almost time${e.data && e.data.first ? ', ' + esc(e.data.first) : ''}!</h1><p>${esc(e.message)}</p>${e.data && e.data.webinar ? `<div class="event"><b>${esc(e.data.webinar.title)}</b>${esc(e.data.webinar.when)}</div>` : ''}`; return; }
  brand(r);
  if (r.early) {
    app.innerHTML = `<h1>You're early, ${esc(r.first)}!</h1><div class="event"><b>${esc(r.webinar.title)}</b>${esc(r.webinar.when)}</div><p>Come back to this same link a few minutes before we start.</p><a class="btn" href="${esc(r.link)}" rel="noopener">Open the class room anyway</a>`;
    return;
  }
  app.innerHTML = `<h1>Taking you to the class…</h1><p>If nothing happens, <a href="${esc(r.link)}" rel="noopener">tap here to join</a>.</p>`;
  location.replace(r.link);
}

/* ---------- booking calendar ---------- */
async function book() {
  const i = await call('slots', { c });
  brand(i);
  const known = !!i.first;
  if (i.appt) { app.innerHTML = `<h1>You're booked, ${esc(i.first)}!</h1><div class="event ok"><b>Your call</b>${esc(i.appt)}</div><p>Need a different time? Just reply to any of our texts.</p>`; return; }
  const days = {};
  for (const s of i.slots) (days[s.day] ||= []).push(s);
  app.innerHTML = `<h1>Book your free call${known ? ', ' + esc(i.first) : ''}</h1>
  <p>A ${esc(i.length)}-minute 1-on-1 call to review your situation and see how much you can get approved for. Times are shown in ${esc(i.timezone.replace(/^.*\//, '').replace(/_/g, ' '))} time.</p>
  ${i.slots.length ? `<div class="days">${Object.entries(days).map(([d, ss]) => `<div class="day"><h2>${esc(d)}</h2><div class="times">${ss.map(s => `<button type="button" data-t="${s.t}" aria-pressed="false">${esc(s.time)}</button>`).join('')}</div></div>`).join('')}</div>
  <form id="f" hidden><div class="event" id="pick"></div>${known ? '' : contactFields(i.consent)}<p class="err" id="e" role="alert"></p><button>Confirm my call</button></form>` : '<p>No open times right now. Please check back soon.</p>'}`;
  let slot = 0;
  for (const b of app.querySelectorAll('[data-t]')) b.onclick = () => {
    for (const x of app.querySelectorAll('[data-t]')) x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
    slot = +b.dataset.t; const s = i.slots.find(s => s.t === slot);
    $('#pick').innerHTML = `<b>${esc(s.time)}</b>${esc(s.day)}`; $('#f').hidden = false; $('#f').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const f = $('#f');
  if (f) f.onsubmit = async e => {
    e.preventDefault(); busy(f, true); $('#e').textContent = '';
    try { const r = await call('book', { c, slot, ...formData(f) }); app.innerHTML = `<h1>You're booked!</h1><div class="event ok"><b>Your call</b>${esc(r.when)}</div><p>You'll get a confirmation text, plus reminders the day before and an hour before. We'll call you at that time.</p>`; }
    catch (err) { $('#e').textContent = err.message; busy(f, false); if (/taken/.test(err.message)) setTimeout(() => book().catch(fail), 1500); }
  };
}

const pages = { register, assessment, join, book };
const run = pages[document.body.dataset.page];
if ((document.body.dataset.page !== 'register') && !c && document.body.dataset.page !== 'book') fail(new Error('This link is missing its code. Please use the link from your text or email.'));
else run().catch(fail);
