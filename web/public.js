// The lead-facing funnel pages: landing page (A/B), compliance registration page, registered page,
// pre-class assessment, countdown and join, replay, private session booking, unsubscribe, privacy, terms.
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
const footer = i => `<footer class="fn-foot"><div>${i && i.contactEmail ? `<a href="mailto:${esc(i.contactEmail)}">${esc(i.contactEmail)}</a><br>` : ''}${esc((i && i.address) || '')}</div><div>${esc((i && i.business) || '')}<br><a href="privacy.html">Privacy Policy</a> · <a href="terms.html">Terms &amp; Conditions</a></div></footer>`;
const withC = (page, extra = '') => page + '.html?c=' + encodeURIComponent(c) + extra;
const dateLine = w => w ? `${w.day.replace(/(\d+)$/, (m, d) => ord(+d))} @ ${w.time}` : '';

/** Turns a YouTube, Vimeo or video-file link into a player. */
function player(url, title = 'Video') {
  if (!url) return '';
  let m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  if (m) return `<div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/${m[1]}?rel=0" title="${esc(title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></div>`;
  m = url.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/);
  if (m) return `<div class="vid"><iframe src="https://player.vimeo.com/video/${m[1]}${m[2] ? '?h=' + m[2] : ''}" title="${esc(title)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe></div>`;
  if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(url)) return `<div class="vid"><video src="${esc(url)}" controls playsinline preload="metadata"></video></div>`;
  return /^https:\/\//.test(url) ? `<p style="text-align:center"><a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Watch the video</a></p>` : '';
}

/** Days / hours / minutes / seconds until a time; calls done() once it reaches zero. */
function countdown(root, start, done) {
  const end = Date.parse(start), u = [...root.querySelectorAll('[data-u]')]; let fired = false;
  const tick = () => {
    const s = Math.max(0, Math.floor((end - Date.now()) / 1000)), v = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
    u.forEach((el, k) => (el.textContent = root.dataset.pad ? pad2(v[k]) : v[k]));
    if (done) done(end - Date.now());
  };
  tick(); return setInterval(tick, 1000);
}
const countBoxes = (cls, pad) => `<div class="${cls}" ${pad ? 'data-pad="1"' : ''} aria-label="Time until the class starts">${['Days', 'Hours', 'Minutes', 'Seconds'].map((l, k) => `${k && cls === 'count' ? '<b class="sep">:</b>' : ''}<div><span data-u="${k}">${pad ? '00' : '0'}</span><small>${l}</small></div>`).join('')}</div>`;

/** Google, Outlook and Apple/ICS calendar links for the class. */
function calLinks(w, i, joinUrl) {
  const st = new Date(w.start), en = new Date(st.getTime() + 60 * 60000);
  const z = d => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const title = w.title || 'Home Buyer LIVE Class', det = 'Your personal join link: ' + joinUrl;
  const g = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({ action: 'TEMPLATE', text: title, dates: z(st) + '/' + z(en), details: det, location: joinUrl });
  const o = 'https://outlook.live.com/calendar/0/deeplink/compose?' + new URLSearchParams({ path: '/calendar/action/compose', rru: 'addevent', subject: title, startdt: st.toISOString(), enddt: en.toISOString(), body: det, location: joinUrl });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Webinar CRM//EN', 'BEGIN:VEVENT', 'UID:' + c + '@webinar-crm', 'DTSTAMP:' + z(new Date()), 'DTSTART:' + z(st), 'DTEND:' + z(en),
    'SUMMARY:' + title.replace(/[,;]/g, '\\$&'), 'DESCRIPTION:' + det.replace(/[,;]/g, '\\$&'), 'URL:' + joinUrl, 'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', 'DESCRIPTION:Class starts in 30 minutes', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return { g, o, ics: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })) };
}

/** The pre-class assessment, one question at a time like the original funnel. */
function assessForm(el, i, onDone) {
  let k = 0; const ans = {};
  const draw = () => {
    const [key, q, opts] = AQ[k];
    el.innerHTML = `<div class="qbox"><h3>Pre-Class Assessment</h3><div class="prog" aria-hidden="true"><i style="width:${Math.round(k / AQ.length * 100)}%"></i></div>
    <form id="qf"><fieldset><legend>${esc(q)}${key === 'areas' ? '' : ' <span aria-hidden="true">*</span>'}</legend>
    ${opts ? `<div class="qopts">${opts.map(o => `<label><input type="radio" name="v" value="${esc(o)}" ${ans[key] === o ? 'checked' : ''} required>${esc(o)}</label>`).join('')}</div>${key === 'motive' ? `<input name="other" placeholder="Please type another option here" aria-label="Other reason" value="${esc(ans.motive_other || '')}" ${ans[key] === 'Other' ? '' : 'hidden'}>` : ''}`
      : `<textarea name="v" ${key === 'areas' ? '' : 'required'} aria-label="${esc(q)}">${esc(ans[key] || '')}</textarea>`}</fieldset>
    <p class="err" id="qe" role="alert"></p><div class="qnav">${k ? '<button type="button" class="ghost" id="qb">Back</button>' : '<span></span>'}<button>${k === AQ.length - 1 ? 'Submit' : 'NEXT →'}</button></div></form>
    <p class="mute" style="text-align:center;font-size:14px;margin:10px 0 0">Question ${k + 1} of ${AQ.length}</p></div>`;
    const f = el.querySelector('#qf'), other = f.querySelector('[name=other]');
    if (other) for (const r of f.querySelectorAll('[name=v]')) r.onchange = () => { other.hidden = r.value !== 'Other' || !r.checked; };
    if (el.querySelector('#qb')) el.querySelector('#qb').onclick = () => { k--; draw(); };
    f.onsubmit = async e => {
      e.preventDefault(); const d = new FormData(f); ans[key] = String(d.get('v') || '').trim();
      if (other) ans.motive_other = String(d.get('other') || '').trim();
      if (k < AQ.length - 1) { k++; draw(); el.scrollIntoView({ block: 'nearest' }); return; }
      busy(f, true);
      try { await call('assess', { c, answers: ans }); onDone(); } catch (err) { f.querySelector('#qe').textContent = err.message; busy(f, false); }
    };
  };
  draw();
}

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
function pickVariant(i) {
  const ab = i.abTest || {}, forced = qs.get('v');
  if (['control', 'variation'].includes(forced)) return forced;
  if (qs.get('embed')) return 'variation'; // the embeddable form is the short page
  if (!ab.on) return 'control';
  let v = ''; try { v = localStorage.getItem('lp-variant') || ''; } catch { /* private mode */ }
  if (!['control', 'variation'].includes(v)) { v = Math.random() * 100 < (+ab.control || 0) ? 'control' : 'variation'; try { localStorage.setItem('lp-variant', v); } catch { /* ignore */ } }
  return v;
}
async function register() {
  const i = await call('info');
  const area = i.city || '', L = i.landing || {}, variant = pickVariant(i), long = variant === 'control';
  document.title = (area ? area + ' ' : '') + 'Home Buyer LIVE Class';
  document.body.dataset.variant = variant;
  try { if (!qs.get('embed') && !qs.get('v') && !sessionStorage.getItem('viewed-register')) { sessionStorage.setItem('viewed-register', '1'); call('view', { page: 'register', variant }).catch(() => {}); } } catch { /* ignore */ }
  const pick = i.webinars.find(w => w.id === qs.get('w')) || i.webinars[0];
  const date = pick ? `${pick.day.replace(/(\d+)$/, (m, d) => ord(+d))} @ ${pick.time}` : 'Next class date coming soon';
  const count = pick && pick.registered >= 10 ? `Join ${pick.registered} future homeowners who've already registered` : 'Join future homeowners getting ready to buy';
  const tests = (L.testimonials || []).filter(t => t.quote && t.name);
  const reserve = `<a class="btn pillbtn" href="#reserve" data-go>Reserve My FREE Seat <span aria-hidden="true">↓</span></a>`;
  const formCard = `<div class="card${long ? '' : ' solo'}" id="reserve"><h2>Reserve Your <span class="gold">FREE</span> Seat</h2><p class="sub">${esc(pick ? count : "Sign up and we'll let you know when the next class is scheduled")}</p>
  <form id="f">${pick && i.webinars.length > 1 ? `<select name="webinarId" aria-label="Choose a class">${i.webinars.map(w => `<option value="${esc(w.id)}" ${w.id === pick.id ? 'selected' : ''}>${esc(w.when)}</option>`).join('')}</select>` : pick ? `<input type="hidden" name="webinarId" value="${esc(pick.id)}">` : ''}
  <input name="name" required autocomplete="name" placeholder="Full Name" aria-label="Full name">
  <input name="phone" type="tel" required autocomplete="tel" inputmode="tel" placeholder="Phone" aria-label="Mobile phone">
  <input name="email" type="email" autocomplete="email" placeholder="Email" aria-label="Email">
  <label class="check"><input type="checkbox" name="consent"><span>${esc(i.consent)}</span></label>
  <div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
  <p class="err" id="e" role="alert"></p><button>${pick ? 'Save My Spot' : 'Join the Waitlist'}</button>
  <p class="fine">By submitting this form, you agree to the <a href="privacy.html" target="_blank">Privacy Policy</a> and <a href="terms.html" target="_blank">Terms of Service</a>.</p></form></div>`;
  app.innerHTML = `<section class="hero"><div class="pill"><i></i>LIVE VIRTUAL EVENT</div>
  <h1 class="xl">${area ? esc(area) + '<br>' : ''}Home Buyer<br><span class="gold">LIVE Class</span></h1>
  <p class="lead">The step-by-step blueprint to buying a home in ${esc(area ? area + "'s" : "today's")} competitive market - without overpaying or making costly mistakes.</p>
  <div class="meta"><span>${CAL}${esc(date)}</span><span>${PIN}Online</span></div>
  ${long && pick ? countBoxes('count', true) : ''}
  ${long ? reserve : ''}${long ? '' : formCard}</section>
  ${long ? `<section class="sec"><div class="tagp">What You'll Learn</div><h2 class="big">Everything You Need to <span class="gold">Become a Homeowner</span></h2><p class="lead">In just 60 minutes, you'll have a complete roadmap to buying your first home with confidence.</p>
  <div class="learn">${LEARN(area).map(([k, t, d]) => `<div class="lc"><div class="ic">${ico(k)}</div><h3>${esc(t)}</h3><p>${esc(d)}</p></div>`).join('')}</div></section>
  ${L.hostName ? `<section class="sec alt"><div class="tagp">Meet Your Host</div><h2 class="big">Learn From a <span class="gold">Trusted Expert</span></h2>
  <div class="host">${L.hostPhoto ? `<img src="${esc(L.hostPhoto)}" alt="${esc(L.hostName)}">` : `<div class="ph" aria-hidden="true">${esc(L.hostName.split(/\s+/).map(x => x[0]).join('').slice(0, 2))}</div>`}
  <div><h3 class="hn">${esc(L.hostName)}</h3><p class="ht">${esc(L.hostTitle || '')}</p>${String(L.hostBio || '').split(/\n\s*\n/).map(p => `<p class="hb">${esc(p)}</p>`).join('')}</div></div></section>` : ''}
  ${tests.length ? `<section class="sec alt"><div class="tagp">Success Stories</div><h2 class="big">Join Hundreds of <span class="gold">Happy Homeowners</span></h2>
  <div class="tests">${tests.map(t => `<figure class="tc"><div class="stars" aria-label="5 stars">★★★★★</div><blockquote>"${esc(t.quote)}"</blockquote><figcaption>${esc(t.name)}</figcaption></figure>`).join('')}</div></section>` : ''}
  <section class="sec join"><div class="jl"><div class="tagp">Register Now</div><h2 class="big left">Your Journey to <span class="gold">Homeownership</span> Starts Here</h2>
  <p class="jt">This isn't just another class. It's a comprehensive masterclass designed specifically for ${esc(area || 'local')} home buyers who are serious about making their dream of homeownership a reality.</p>
  <ul class="perks">${PERKS.map(p => `<li>${TICK}${esc(p)}</li>`).join('')}</ul></div>
  ${formCard}</section>` : ''}
  <section class="cta"><h2>Don't Miss This <span class="gold">FREE</span> Virtual Event</h2><p>Spots are filling up fast. Secure your seat now and take the first step toward owning your ${esc(area ? area + ' ' : '')}home.</p><a class="btn" href="#reserve" data-go>Reserve My FREE Seat Now</a></section>
  <footer class="lp-foot">${esc(i.business || '')}${i.business ? ' · ' : ''}<a href="privacy.html">Privacy Policy</a> · <a href="terms.html">Terms of Service</a></footer>
  ${long ? `<div class="bar" id="bar"><span class="live"><i></i>LIVE VIRTUAL EVENT</span><span class="bd">${CAL}${esc(date)}</span><a class="btn" href="#reserve" data-go>Reserve My FREE Seat <span aria-hidden="true">→</span></a></div>` : ''}`;
  for (const a of app.querySelectorAll('[data-go]')) a.onclick = e => { e.preventDefault(); $('#reserve').scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => $('#f [name=name]').focus({ preventScroll: true }), 500); };
  if (pick && long) countdown(app.querySelector('.count'), pick.start);
  const bar = $('#bar'), card = $('#reserve');
  if (bar) new IntersectionObserver(([en]) => bar.classList.toggle('off', en.isIntersecting), { threshold: 0.2 }).observe(card);
  $('#f').onsubmit = async e => {
    e.preventDefault(); const f = e.target; busy(f, true); $('#e').textContent = '';
    const d = formData(f), parts = String(d.name || '').trim().split(/\s+/);
    d.first = parts.shift() || ''; d.last = parts.join(' '); delete d.name; d.variant = variant;
    try { afterRegister(await call('register', d)); } catch (err) { $('#e').textContent = err.message; busy(f, false); }
  };
}
function afterRegister(r) {
  if (!r.c || r.waitlist) { app.innerHTML = `<div class="done"><h1>You're on the list!</h1><p>We'll let you know as soon as the next class is scheduled.</p></div>`; return; }
  const to = 'registered.html?c=' + encodeURIComponent(r.c) + (qs.get('embed') ? '&embed=1' : '');
  if (qs.get('embed') && window.top !== window.self) { try { window.top.location.href = new URL(to, location.href).href; return; } catch { /* cross-site frame */ } }
  location.href = to;
}

/* ---------- compliance registration page (separate marketing / non-marketing consent) ---------- */
async function signup() {
  const i = await call('info');
  const area = i.city || '', pick = i.webinars.find(w => w.id === qs.get('w')) || i.webinars[0], L = i.landing || {};
  document.title = 'Webinar Registration' + (area ? ' · ' + area : '');
  try { if (!sessionStorage.getItem('viewed-signup')) { sessionStorage.setItem('viewed-signup', '1'); call('view', { page: 'signup', variant: 'compliance' }).catch(() => {}); } } catch { /* ignore */ }
  app.innerHTML = `<nav class="topnav"><b>${esc(i.business || '')}</b><span><a href="signup.html">Home</a><a href="privacy.html">Privacy Policy</a><a href="terms.html">Terms &amp; Conditions</a></span></nav>
  <section class="cmp-hero"><h1>[Online] <span class="gold">${esc(area ? area + ' ' : '')}Home Buyers</span> Masterclass:<br>Don't Make These Costly Mistakes${pick ? `<br><span class="gold">${esc(dateLine(pick))}</span>` : ''}</h1>
  <div class="cmp-grid"><div class="cmp-side">${L.heroPhoto ? `<img src="${esc(L.heroPhoto)}" alt="">` : L.hostPhoto ? `<img src="${esc(L.hostPhoto)}" alt="${esc(L.hostName || '')}">` : `<div class="cmp-ph" aria-hidden="true">${ico('home').replace(/width="24" height="24"/, 'width="96" height="96"')}</div>`}
  <p>It takes the right <span class="gold">information</span> and the right mortgage &amp; real estate <span class="gold">team</span> to purchase in <span class="gold">today's</span> market.</p></div>
  <div class="cmp-card" id="reserve"><form id="f">${pick && i.webinars.length > 1 ? `<label>Class<select name="webinarId">${i.webinars.map(w => `<option value="${esc(w.id)}" ${w.id === pick.id ? 'selected' : ''}>${esc(w.when)}</option>`).join('')}</select></label>` : pick ? `<input type="hidden" name="webinarId" value="${esc(pick.id)}">` : ''}
  <div class="two"><label>First Name *<input name="first" required autocomplete="given-name" placeholder="First Name"></label><label>Last Name<input name="last" autocomplete="family-name" placeholder="Last Name"></label></div>
  <div class="two"><label>Phone *<input name="phone" type="tel" required autocomplete="tel" inputmode="tel" placeholder="Phone"></label><label>Email<input name="email" type="email" autocomplete="email" placeholder="Email"></label></div>
  <label class="check"><input type="checkbox" name="consentMkt"><span>${esc(i.consentMkt)}</span></label>
  <label class="check"><input type="checkbox" name="consentTxn"><span>${esc(i.consentTxn)}</span></label>
  <p class="small">Please confirm the below</p>
  <label class="check"><input type="checkbox" name="agreePrivacy" required><span>I have read the <a href="privacy.html" target="_blank">Privacy Policy</a> and agree.</span></label>
  <label class="check"><input type="checkbox" name="agreeTerms" required><span>I have read the <a href="terms.html" target="_blank">Terms of Service</a> and agree.</span></label>
  <div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div>
  <p class="err" id="e" role="alert"></p><button>${pick ? 'Register' : 'Join the Waitlist'}</button>
  <p class="fine">Please read the <a href="terms.html" target="_blank">Terms of Service</a> and the <a href="privacy.html" target="_blank">Privacy Policy</a> before registration.</p></form></div></div></section>
  <section class="cmp-exp"><h2>What to <span class="gold">expect</span> from this webinar</h2>
  <p>Buying a home will most likely be the biggest financial investment you'll make in your entire life.</p>
  <p>Most people make at least one of 5 big mistakes when buying their first home, and those mistakes can cost a new home buyer thousands.</p>
  <p>It's a lot of money, and there's no "undo" button after making the mistakes. The good news is you can prevent them right from the start.</p>
  <p>During this online webinar, we'll go over exactly what the 5 big mistakes are, so first-time home buyers like you can save thousands of dollars.</p>
  <p>I bet you'd rather put it towards something else, like a new car, a vacation, renovations, or whatever you like!</p>
  <p>Don't make the mistakes. Attend the FREE online webinar!</p><a class="btn" href="#reserve" data-go>Register Now</a></section>
  <section class="cta"><h2>Start Your <span class="gold">Home Buying</span> Journey Today.</h2><a class="btn" href="#reserve" data-go>Register Now</a></section>${footer(i)}`;
  for (const a of app.querySelectorAll('[data-go]')) a.onclick = e => { e.preventDefault(); $('#reserve').scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => $('#f [name=first]').focus({ preventScroll: true }), 500); };
  $('#f').onsubmit = async e => {
    e.preventDefault(); const f = e.target; busy(f, true); $('#e').textContent = '';
    const d = Object.fromEntries(new FormData(f)), on = k => f.querySelector(`[name=${k}]`).checked;
    try {
      afterRegister(await call('register', { webinarId: d.webinarId, first: d.first, last: d.last, phone: d.phone, email: d.email, website: d.website,
        split: true, consentMkt: on('consentMkt'), consentTxn: on('consentTxn'), variant: 'compliance' }));
    } catch (err) { $('#e').textContent = err.message; busy(f, false); }
  };
}

/* ---------- registered page: calendar, assessment, private session ---------- */
const COVER = ['How to avoid the most common buyer mistakes', 'How to prepare before you start house-hunting', 'How to compare homes the right way', 'How the process works from start to finish', 'How to make a confident buying decision'];
const SESSION = ['Get clear on your buying timeline', 'Show you what you can realistically afford', 'Map out the steps from where you are now to closing', 'Help you avoid the most common (and costly) buyer mistakes', 'Answer your specific questions about homes, loans, and next steps'];
async function registered() {
  const i = await call('contact', { c }); const w = i.webinar, area = i.city || '';
  document.title = 'Registration Confirmed | Next Steps Inside';
  const joinUrl = new URL(withC('join'), location.href).href;
  const cal = w ? calLinks(w, i, joinUrl) : null;
  app.innerHTML = `${w ? `<div class="topbar"><b>📅 Save The Date: ${esc(dateLine(w))}</b><em>We'll send reminder emails and texts so you don't miss it.</em></div>` : ''}
  <section class="rg-hero"><h1>${esc(i.first)}, You're Registered - Follow These Steps Before The Class Starts</h1>
  <p>Your name is on the list for the <b>${esc(w ? w.title : (area ? area + ' ' : '') + "Homebuyer's Class")}</b>. These steps take under 2 minutes and make sure you're fully prepared for the class.</p>
  ${i.welcomeVideo ? `<div class="vidbox"><div class="vidhd">Watch this first (it takes 30 seconds) ↓</div>${player(i.welcomeVideo, 'Welcome video')}</div>` : ''}
  <h2>Important: Complete These Steps Now So You Don't Miss The Class ↓</h2></section>
  <section class="steps">
  ${cal ? `<div class="step"><span class="stepb">Step 1</span><div class="stepi" aria-hidden="true">${CAL.replace(/width="22" height="22"/, 'width="56" height="56"').replace('#f8b916', '#1f8ef1')}</div><h2>Add the Class to Your Calendar</h2>
  <p>Tap a button below to add the live class to your calendar. This makes sure you're reminded at the right time.</p>
  <div class="calbtns"><a class="btn" href="${esc(cal.g)}" target="_blank" rel="noopener">Add to Google Calendar</a><a class="btn" href="${esc(cal.o)}" target="_blank" rel="noopener">Add to Outlook.com / Office 365</a><a class="btn" href="${cal.ics}" download="home-buyer-class.ics">Add to Apple / Other (ICS)</a></div>
  <div class="calq" id="calq"><p>Did you get it added to your calendar?</p><button type="button" class="ghost" data-calq="yes">✅ Yes, it's on my calendar</button> <button type="button" class="ghost" data-calq="no">🔁 Not yet – show options again</button></div></div>` : ''}
  <div class="step"><span class="stepb">Step ${cal ? 2 : 1}</span><h2>Complete This 60-Second Pre-Class Assessment</h2>
  <p>Answer these quick questions so we can tailor the class to your situation and help you walk in feeling fully prepared.</p>
  <div id="assess">${i.assessed ? `<div class="event ok"><b>Done. Thanks, ${esc(i.first)}!</b>We have your answers.</div>` : ''}</div></div>
  <div class="step"><span class="stepb">Step ${cal ? 3 : 2}</span><h2>Book Your Free Private Homebuyer Planning Session</h2>
  <p>On this one-on-one call, we'll:</p><ul class="ticks">${SESSION.map(x => `<li>${TICK}${esc(x)}</li>`).join('')}</ul>
  <p class="mute">We reserve these sessions for people who are registered and planning to attend the class live, and spots are limited each week.</p>
  ${i.appt ? `<div class="event ok"><b>You're booked</b>${esc(i.appt)}</div>` : `<a class="btn" href="${esc(withC('book'))}">Book Your Private Session</a>`}</div>
  <div class="step"><h2>Here's What We'll Cover in the Class</h2><p>This live class will walk you through the key parts of the home buying process so you can move forward with confidence.</p>
  <ul class="ticks">${COVER.map(x => `<li>${TICK}${esc(x)}</li>`).join('')}</ul><p>This class is short, simple, and designed to give you clarity.</p><p><b>See you there!</b></p></div></section>${footer(i)}`;
  if (!i.assessed) assessForm($('#assess'), i, () => { $('#assess').innerHTML = `<div class="event ok"><b>Thank you, ${esc(i.first)}!</b>Your answers are in.</div>`; });
  for (const b of app.querySelectorAll('[data-calq]')) b.onclick = () => {
    if (b.dataset.calq === 'yes') $('#calq').innerHTML = '<p><b>Perfect, see you in class!</b></p>';
    else document.querySelector('.calbtns').scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
}

/* ---------- pre-class assessment ---------- */
async function assessment() {
  const i = await call('contact', { c });
  brand(i);
  const head = qs.get('new') ? `<div class="event ok"><b>You're registered, ${esc(i.first)}!</b>${i.webinar ? esc(i.webinar.title + ' · ' + i.webinar.when) : ''}<br><span class="mute">Watch your texts and email for your personal join link.</span></div>` : '';
  if (i.assessed && !qs.get('new')) { app.innerHTML = `<h1>Thanks, ${esc(i.first)}!</h1><p>We already have your answers. See you in class!</p>`; return; }
  app.innerHTML = `${head}<h1>Pre-class assessment</h1><p>A few quick questions so the class covers what matters to you. It takes about a minute.</p><div id="assess"></div>`;
  assessForm($('#assess'), i, () => { app.innerHTML = `<h1>Thank you, ${esc(i.first)}!</h1><p>Your answers are in. ${i.webinar ? 'See you on ' + esc(i.webinar.when) + '.' : ''}</p>`; });
}

/* ---------- countdown and join ---------- */
async function join() {
  const i = await call('contact', { c }); const w = i.webinar;
  document.title = 'Join the LIVE Class';
  if (!w) { app.innerHTML = `<div class="jn"><h1>Hi ${esc(i.first)}!</h1><p>You're not registered for an upcoming class right now.</p><a class="btn" href="register.html">See the next class</a></div>`; return; }
  const started = () => Date.parse(w.start) <= Date.now();
  app.innerHTML = `<div class="jn"><h1>The LIVE Class is on<br>${esc(dateLine(w))}</h1>${countBoxes('circ', false)}
  <p class="live" id="live" hidden><b>LIVE</b> The room is now open - join below!</p>
  <button id="go" disabled><span>Join Live Class</span><small id="gos">This button will be active 5 minutes before the class starts</small></button>
  <p class="err" id="e" role="alert"></p><p id="redir" hidden>Redirecting you to Zoom. If you don't get redirected in 5 seconds, please use <a id="rl" rel="noopener">this link</a>.</p></div>`;
  const go = $('#go');
  countdown(app.querySelector('.circ'), w.start, left => {
    const open = left <= 5 * 60000;
    if (open && go.disabled && !go.dataset.busy) { go.disabled = false; $('#gos').textContent = 'The room is open'; }
    $('#live').hidden = !started();
  });
  go.onclick = async () => {
    go.dataset.busy = '1'; go.disabled = true; $('#e').textContent = '';
    try {
      const r = await call('join', { c });
      $('#rl').href = r.link; $('#redir').hidden = false; location.href = r.link;
    } catch (err) { $('#e').textContent = err.message; delete go.dataset.busy; go.disabled = false; }
  };
}

/* ---------- webinar replay ---------- */
async function replay() {
  let r;
  try { r = await call('replay', { c }); } catch (e) { const d = e.data || {}; app.innerHTML = `<div class="jn"><h1>Replay coming soon${d.first ? ', ' + esc(d.first) : ''}</h1><p>${esc(e.message)}</p></div>${footer(d)}`; return; }
  document.title = 'Webinar Replay';
  app.innerHTML = `<section class="rp"><h1>${esc(r.webinar.title)}: <span class="gold">Class Replay</span></h1><p class="mute">Recorded ${esc(r.webinar.when)}</p>
  ${player(r.replay, 'Class replay')}
  <div class="step" style="margin-top:28px"><h2>Ready for the next step, ${esc(r.first)}?</h2><p>Book a free one-on-one planning session and we'll map out your path from here to closing.</p>
  ${r.appt ? `<div class="event ok"><b>You're booked</b>${esc(r.appt)}</div>` : `<a class="btn" href="${esc(withC('book'))}">Book Your Private Session</a>`}</div></section>${footer(r)}`;
}

/* ---------- unsubscribe ---------- */
async function unsubscribe() {
  document.title = 'Unsubscribed';
  const r = await call('unsubscribe', { c });
  app.innerHTML = `<div class="jn"><h1>You've Successfully Unsubscribed.</h1><p>You won't get any more emails or texts from ${esc(r.business || 'us')}.</p><p class="mute">Changed your mind? Just sign up again for any class.</p></div>${footer(r)}`;
}

/* ---------- booking calendar ---------- */
async function book() {
  const i = await call('slots', { c });
  brand(i);
  const known = !!i.first;
  if (i.appt) { app.innerHTML = `<h1>You're booked, ${esc(i.first)}!</h1><div class="event ok"><b>Your call</b>${esc(i.appt)}</div><p>Need a different time? Just reply to any of our texts.</p>`; return; }
  const days = {};
  for (const s of i.slots) (days[s.day] ||= []).push(s);
  app.innerHTML = `<h1>Schedule Your Private Session${known ? ', ' + esc(i.first) : ''}</h1>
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
  <p>${b} ("we," "us," or "our") is committed to protecting your privacy. This Privacy Policy explains how we collect, use, store and protect your personal information when you register for our webinars, use our website, and choose to receive text message (SMS), WhatsApp or email communications. By giving us your information, you acknowledge that you have read and understood this policy.</p>
  <h2>1. Information we collect</h2><p><b>Contact information:</b> first name, last name, mobile phone number and email address. On our registration forms a first name and phone number are required; the last name and email address are optional.</p>
  <p><b>Communication preferences:</b> whether you agreed to receive text messages, and for which kinds of messages (marketing, or non-marketing messages about your registration), with the date and the exact wording you agreed to.</p>
  <p><b>Your answers and activity:</b> your answers to our pre-class assessment, whether you joined the live class or watched the replay, calls you book with us, and messages you send us.</p>
  <h2>2. How we use your information</h2><p>To register you for webinars and send confirmations, reminders and access links; to share the class replay; to schedule and remind you of calls you book; to follow up about your home-buying goals; and to answer your questions. We do <b>not</b> sell or rent personal information, or use it for lead resale or data brokerage.</p>
  <h2>3. How we share your information</h2><p><b>No mobile information will be shared with third parties or affiliates for marketing or promotional purposes.</b> All the above categories exclude text messaging originator opt-in data and consent; this information will not be shared with any third parties.</p>
  <p>We share limited information only with the service providers that run our service on our behalf (our texting, email, database and website hosting providers), only so they can provide that service, and when the law requires it.</p>
  <h2>4. Text messages and email</h2><p><b>How consent is obtained:</b> on our registration forms, through optional checkboxes that are unchecked by default. Agreeing to texts is never required to register for or attend a webinar.</p>
  <p>You can choose either or both: <b>non-marketing messages</b> about your registration (confirmations, class reminders and follow-up), and <b>marketing messages</b> about future webinars, events and services. If you don't agree to texts, you can still register and we'll contact you by email only.</p>
  <p><b>Message frequency varies. Message and data rates may apply.</b> Reply <b>STOP</b> to any text to opt out, or <b>HELP</b> for help. Every email includes an unsubscribe link.</p>
  <h2>5. Cookies and browser storage</h2><p>We don't use advertising or tracking cookies. Our pages store a small note in your browser to remember which version of our sign-up page you saw, and we count page visits without recording who you are. You can clear this in your browser settings.</p>
  <h2>6. Data retention</h2><p>We keep your information only as long as needed for the purposes above, to meet legal obligations and to resolve disputes. Ask us at any time to delete it.</p>
  <h2>7. Security</h2><p>Your information is kept in access-controlled systems that only our team can sign in to. No system is completely secure, but we take reasonable steps to protect your data.</p>
  <h2>8. Your privacy rights</h2><p>You can ask to see, correct or delete the information we hold about you by contacting us below.</p>
  <h2>9. Where your data is stored</h2><p>Your information is stored and processed in the United States by our service providers.</p>
  <h2>10. Other websites</h2><p>Our messages may link to other websites, such as the video meeting service we use for classes. Their own privacy policies apply there.</p>
  <h2>11. Mobile information sharing</h2><p>Mobile phone numbers, text message opt-in data and consent records are used only for the purposes described here and are never sold, rented or shared with any third party or affiliate for marketing or promotional purposes.</p>
  <h2>12. Policy updates</h2><p>We may update this policy from time to time and will post the new version on this page.</p>
  <h2>13. Terms and Conditions</h2><p>Use of our website, forms and messages is also governed by our <a href="terms.html">Terms and Conditions</a>.</p>
  <h2>14. Contact us</h2><p>To ask about this policy or your information, ${contactLine(i)}.${i.address ? ' Mailing address: ' + esc(i.address) + '.' : ''}</p>${footer(i)}`;
}
async function terms() {
  const i = await call('info'); brand(i); const b = esc(i.business || 'our business');
  app.innerHTML = `<h1>Terms and Conditions</h1><p class="mute">${b} text messaging program</p>
  <h2>Program description</h2><p>When you sign up for a ${b} home buyer webinar or book a call and agree to receive texts, you'll get text messages about your registration, class reminders and links, the class replay, appointment confirmations and reminders, and follow-ups about buying a home (non-marketing messages). If you also agree to marketing messages, you'll get invitations to future webinars, events and services.</p>
  <h2>Message frequency</h2><p>Message frequency varies. You may receive up to 1 message per day before the webinar and up to 3 messages on the day of the event, plus reminders around any call you book.</p>
  <h2>Cost</h2><p>Message and data rates may apply.</p>
  <h2>Opting out</h2><p>You can cancel texts at any time. Reply <b>STOP</b> to any message. We'll send one message to confirm, and then you won't get any more texts from us. To join again, sign up again on our form.</p>
  <h2>Help</h2><p>Reply <b>HELP</b> for help, or ${contactLine(i)}.</p>
  <h2>Carriers</h2><p>Carriers are not liable for delayed or undelivered messages.</p>
  <h2>Privacy</h2><p>See our <a href="privacy.html">Privacy Policy</a>.</p>${footer(i)}`;
}

const pages = { register, signup, registered, assessment, join, replay, book, unsubscribe, privacy, terms };
const run = pages[document.body.dataset.page];
if (!['register', 'signup', 'book', 'privacy', 'terms'].includes(document.body.dataset.page) && !c) fail(new Error('This link is missing its code. Please use the link from your text or email.'));
else run().catch(fail);
