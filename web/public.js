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
  <label class="check"><input type="checkbox" name="consent"><span>${esc(consent)} See our <a href="privacy.html" target="_blank">Privacy Policy</a> and <a href="terms.html" target="_blank">Terms</a>.</span></label>
  <div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>`;
const formData = f => Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, k === 'consent' ? true : String(v)]));
const footer = i => `<p class="mute" style="margin-top:32px;font-size:13px">${esc((i && i.business) || '')} · <a href="privacy.html">Privacy Policy</a> · <a href="terms.html">Terms and Conditions</a></p>`;

/* ---------- sign-up form ---------- */
const CAL = '<svg width="22" height="22" viewBox="0 0 24 24" fill="#f8b916" aria-hidden="true"><path d="M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3zm13 7H4v10h16z"/></svg>';
const PIN = '<svg width="20" height="22" viewBox="0 0 24 24" fill="#f8b916" aria-hidden="true"><path d="M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7zm0 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>';
const ord = d => d + (/1[123]$/.test(d) ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[d % 10] || 'th');
const ICON = {
  dollar: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  check: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M9 15l2 2 4-4"/>',
  trend: '<path d="M22 7l-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  home: '<path d="M3 10l9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  team: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 0 1 12 0v1M16 4a4 4 0 0 1 0 8M22 21v-1a6 6 0 0 0-4-5.6"/>',
};
const ico = k => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#f8b916" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
const LEARN = area => [
  ['dollar', "Navigate Today's Market", `Understand the current ${area || 'local'} real estate landscape and find opportunities others miss, even in a competitive market.`],
  ['check', 'Get Pre-Approved Right', 'Learn exactly what lenders look for and how to position yourself for the best mortgage rates available.'],
  ['trend', 'Specific Programs', 'Discover government incentives, rebates, and programs that could save you thousands on your purchase.'],
  ['shield', 'Avoid Costly Mistakes', 'Discover the top mistakes buyers make and how to protect yourself from expensive pitfalls.'],
  ['home', 'Find The Perfect Home', "Master the search process, understand what to look for, and know when you've found 'the one'."],
  ['team', 'Build Your Dream Team', 'Know exactly who you need on your side – from agents to lawyers to inspectors – and how to choose the best.'],
];
const PERKS = ['Free - no cost to you', '60-minute LIVE interactive session', 'Q&A with real estate experts', "Exclusive buyer's checklist (FREE)"];
const TICK = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#f8b916"/><path d="M7 12.5l3 3 7-7" fill="none" stroke="#0b1220" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const pad2 = n => String(n).padStart(2, '0');
async function register() {
  const i = await call('info');
  const area = i.city || '', L = i.landing || {};
  document.title = (area ? area + ' ' : '') + 'Home Buyer LIVE Class';
  const pick = i.webinars.find(w => w.id === qs.get('w')) || i.webinars[0];
  const date = pick ? `${pick.day.replace(/(\d+)$/, (m, d) => ord(+d))} @ ${pick.time}` : 'Next class date coming soon';
  const count = pick && pick.registered >= 10 ? `Join ${pick.registered} future homeowners who've already registered` : 'Join future homeowners getting ready to buy';
  const tests = (L.testimonials || []).filter(t => t.quote && t.name);
  const reserve = `<a class="btn pillbtn" href="#reserve" data-go>Reserve My FREE Seat <span aria-hidden="true">↓</span></a>`;
  app.innerHTML = `<section class="hero"><div class="pill"><i></i>LIVE VIRTUAL EVENT</div>
  <h1 class="xl">${area ? esc(area) + '<br>' : ''}Home Buyer<br><span class="gold">LIVE Class</span></h1>
  <p class="lead">The step-by-step blueprint to buying a home in ${esc(area ? area + "'s" : "today's")} competitive market - without overpaying or making costly mistakes.</p>
  <div class="meta"><span>${CAL}${esc(date)}</span><span>${PIN}Online</span></div>
  ${pick ? `<div class="count" id="count" aria-label="Time until the class starts">${['Days', 'Hours', 'Minutes', 'Seconds'].map((l, k) => `${k ? '<b class="sep">:</b>' : ''}<div><span data-u="${k}">00</span><small>${l}</small></div>`).join('')}</div>` : ''}
  ${reserve}</section>
  <section class="sec"><div class="tagp">What You'll Learn</div><h2 class="big">Everything You Need to <span class="gold">Become a Homeowner</span></h2><p class="lead">In just 60 minutes, you'll have a complete roadmap to buying your first home with confidence.</p>
  <div class="learn">${LEARN(area).map(([k, t, d]) => `<div class="lc"><div class="ic">${ico(k)}</div><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div></section>
  ${L.hostName ? `<section class="sec alt"><div class="tagp">Meet Your Host</div><h2 class="big">Learn From a <span class="gold">Trusted Expert</span></h2>
  <div class="host">${L.hostPhoto ? `<img src="${esc(L.hostPhoto)}" alt="${esc(L.hostName)}">` : `<div class="ph" aria-hidden="true">${esc(L.hostName.split(/\s+/).map(x => x[0]).join('').slice(0, 2))}</div>`}
  <div><h3 class="hn">${esc(L.hostName)}</h3><p class="ht">${esc(L.hostTitle || '')}</p>${String(L.hostBio || '').split(/\n\s*\n/).map(p => `<p class="hb">${esc(p)}</p>`).join('')}</div></div></section>` : ''}
  ${tests.length ? `<section class="sec alt"><div class="tagp">Success Stories</div><h2 class="big">Join Hundreds of <span class="gold">Happy Homeowners</span></h2>
  <div class="tests">${tests.map(t => `<figure class="tc"><div class="stars" aria-label="5 stars">★★★★★</div><blockquote>"${esc(t.quote)}"</blockquote><figcaption>${esc(t.name)}</figcaption></figure>`).join('')}</div></section>` : ''}
  <section class="sec join"><div class="jl"><div class="tagp">Register Now</div><h2 class="big left">Your Journey to <span class="gold">Homeownership</span> Starts Here</h2>
  <p class="jt">This isn't just another class. It's a comprehensive masterclass designed specifically for ${esc(area || 'local')} home buyers who are serious about making their dream of homeownership a reality.</p>
  <ul class="perks">${PERKS.map(p => `<li>${TICK}${esc(p)}</li>`).join('')}</ul></div>
  <div class="card" id="reserve"><h2>Reserve Your <span class="gold">FREE</span> Seat</h2><p class="sub">${esc(pick ? count : "Sign up and we'll let you know when the next class is scheduled")}</p>
  <form id="f">${pick && i.webinars.length > 1 ? `<select name="webinarId" aria-label="Choose a class">${i.webinars.map(w => `<option value="${esc(w.id)}" ${w.id === pick.id ? 'selected' : ''}>${esc(w.when)}</option>`).join('')}</select>` : pick ? `<input type="hidden" name="webinarId" value="${esc(pick.id)}">` : ''}
  <input name="name" required autocomplete="name" placeholder="Full Name" aria-label="Full name">
  <input name="phone" type="tel" required autocomplete="tel" inputmode="tel" placeholder="Phone" aria-label="Mobile phone">
  <input name="email" type="email" autocomplete="email" placeholder="Email" aria-label="Email">
  <label class="check"><input type="checkbox" name="consent"><span>${esc(i.consent)}</span></label>
  <div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
  <p class="err" id="e" role="alert"></p><button>${pick ? 'Save My Spot' : 'Join the Waitlist'}</button>
  <p class="fine">By submitting this form, you agree to the <a href="privacy.html" target="_blank">Privacy Policy</a> and <a href="terms.html" target="_blank">Terms of Service</a>.</p></form></div></section>
  <section class="cta"><h2>Don't Miss This <span class="gold">FREE</span> Virtual Event</h2><p>Spots are filling up fast. Secure your seat now and take the first step toward owning your ${esc(area ? area + ' ' : '')}home.</p><a class="btn" href="#reserve" data-go>Reserve My FREE Seat Now</a></section>
  <footer class="lp-foot">${esc(i.business || '')}${i.business ? ' · ' : ''}<a href="privacy.html">Privacy Policy</a> · <a href="terms.html">Terms of Service</a></footer>
  <div class="bar" id="bar"><span class="live"><i></i>LIVE VIRTUAL EVENT</span><span class="bd">${CAL}${esc(date)}</span><a class="btn" href="#reserve" data-go>Reserve My FREE Seat <span aria-hidden="true">→</span></a></div>`;
  for (const a of app.querySelectorAll('[data-go]')) a.onclick = e => { e.preventDefault(); $('#reserve').scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => $('#f [name=name]').focus({ preventScroll: true }), 500); };
  if (pick) {
    const end = Date.parse(pick.start), u = [...app.querySelectorAll('[data-u]')];
    const tick = () => { let s = Math.max(0, Math.floor((end - Date.now()) / 1000)); const v = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60]; u.forEach((el, k) => (el.textContent = pad2(v[k]))); };
    tick(); setInterval(tick, 1000);
  }
  const bar = $('#bar'), card = $('#reserve');
  new IntersectionObserver(([en]) => bar.classList.toggle('off', en.isIntersecting), { threshold: 0.2 }).observe(card);
  $('#f').onsubmit = async e => {
    e.preventDefault(); const f = e.target; busy(f, true); $('#e').textContent = '';
    const d = formData(f), parts = String(d.name || '').trim().split(/\s+/);
    d.first = parts.shift() || ''; d.last = parts.join(' '); delete d.name;
    try {
      const r = await call('register', d);
      if (!r.c || r.waitlist) { app.innerHTML = `<div class="done"><h1>You're on the list!</h1><p>We'll let you know as soon as the next class is scheduled.</p></div>`; return; }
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
  <form id="f" hidden><div class="event" id="pick"></div>${known ? '' : contactFields(i.consent)}<p class="err" id="e" role="alert"></p><button>Confirm my call</button></form>` : '<p>No open times right now. Please check back soon.</p>'}${footer(i)}`;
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

/* ---------- Privacy Policy and Terms (required for business texting) ---------- */
function contactLine(i) { return [i.contactEmail && `email <a href="mailto:${esc(i.contactEmail)}">${esc(i.contactEmail)}</a>`, i.contactPhone && `call ${esc(i.contactPhone)}`].filter(Boolean).join(' or ') || 'reply to any of our messages'; }
async function privacy() {
  const i = await call('info'); brand(i); const b = esc(i.business || 'We');
  app.innerHTML = `<h1>Privacy Policy</h1><p class="mute">${b}</p>
  <p>This policy explains how ${b} ("we") collects and uses the information you give us when you sign up for our home buyer webinars, book a call, or otherwise contact us.</p>
  <h2>Information we collect</h2><p>Your name, mobile phone number, email address, the answers you give on our pre-class assessment, whether you attended a class, and any messages you send us.</p>
  <h2>How we use it</h2><p>To register you for webinars, send class and appointment reminders, share the class replay, follow up about your home-buying goals, and answer your questions. We send these by text message, WhatsApp and email.</p>
  <h2>Text messaging</h2><p><b>No mobile information will be shared with third parties or affiliates for marketing or promotional purposes.</b> All the categories above exclude text messaging originator opt-in data and consent; this information will not be shared with any third parties. We share information only with the service providers that deliver our messages and store our records (for example our texting, email and database providers), and only so they can provide that service.</p>
  <h2>Your choices</h2><p>Reply STOP to any text to stop texts. Use the unsubscribe option or reply to any email to stop emails. To see, correct or delete your information, ${contactLine(i)}.</p>
  <h2>Security</h2><p>We keep your information in access-controlled systems and only our team can see it.</p>
  <h2>Changes</h2><p>We may update this policy and will post the new version on this page.</p>${footer(i)}`;
}
async function terms() {
  const i = await call('info'); brand(i); const b = esc(i.business || 'our business');
  app.innerHTML = `<h1>Terms and Conditions</h1><p class="mute">${b} text messaging program</p>
  <h2>Program description</h2><p>When you sign up for a ${b} home buyer webinar or book a call and agree to receive texts, you'll get text messages about your registration, class reminders and links, the class replay, appointment confirmations and reminders, and follow-ups about buying a home.</p>
  <h2>Message frequency</h2><p>Message frequency varies. You may get several messages in the days before a class and around a booked call.</p>
  <h2>Cost</h2><p>Message and data rates may apply.</p>
  <h2>Opting out</h2><p>You can cancel texts at any time. Reply <b>STOP</b> to any message. We'll send one message to confirm, and then you won't get any more texts from us. To join again, sign up again on our form.</p>
  <h2>Help</h2><p>Reply <b>HELP</b> for help, or ${contactLine(i)}.</p>
  <h2>Carriers</h2><p>Carriers are not liable for delayed or undelivered messages.</p>
  <h2>Privacy</h2><p>See our <a href="privacy.html">Privacy Policy</a>.</p>${footer(i)}`;
}

const pages = { register, assessment, join, book, privacy, terms };
const run = pages[document.body.dataset.page];
if (!['register', 'book', 'privacy', 'terms'].includes(document.body.dataset.page) && !c) fail(new Error('This link is missing its code. Please use the link from your text or email.'));
else run().catch(fail);
