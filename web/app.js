// Webinar CRM web app. Data lives in Supabase; the automation rules come from
// the same engine the server uses to send, so what you see is what goes out.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/+esm';
import * as E from '../supabase/functions/_shared/engine.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const { STAGES, SG, LATE, AQ, CH, H, D } = E;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const localISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toInput = iso => (iso ? localISO(new Date(iso)) : '');
const fromInput = v => (v ? new Date(v).toISOString() : '');
const money = v => (+v || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD' });

const S = { contacts: {}, webinars: {}, seq: E.withDefaults({}), msgs: [] };
let mode = 'loading', sb = null, me = '';
const ctx = () => ({ webinars: S.webinars, settings: S.seq });
const tz = () => S.seq.timezone || 'America/Chicago';
const when = d => E.when(d, tz());
const W = c => S.webinars[c.webinarId];
const wStart = E.wStart;
const plan = c => E.plan(c, ctx());

/* ---------- storage ---------- */
async function put(col, obj) {
  if (col === 'seq') S.seq = obj; else S[col][obj.id] = obj;
  render();
  const q = col === 'contacts'
    ? sb.from('crm_contacts').upsert({ id: obj.id, phone: E.normalizePhone(obj.phone) || null, email: obj.email || null, stage: obj.stage, dnd: !!obj.dnd, data: obj })
    : col === 'webinars'
      ? sb.from('crm_webinars').upsert({ id: obj.id, start_at: obj.start || null, data: obj })
      : sb.from('crm_settings').upsert({ id: 1, data: obj });
  const { error } = await q;
  if (error) toast('Could not save: ' + error.message);
}
async function del(col, id) {
  delete S[col][id];
  render();
  const { error } = await sb.from(col === 'contacts' ? 'crm_contacts' : 'crm_webinars').delete().eq('id', id);
  if (error) toast('Could not delete: ' + error.message);
}

/* ---------- messages ---------- */
function upcoming(days) {
  const now = Date.now(), end = now + days * D * 60000, out = [];
  for (const c of Object.values(S.contacts)) for (const p of plan(c)) if (p.at && !p.skipped && p.at >= now && p.at <= end) out.push({ ...p, c });
  return out.sort((a, b) => a.at - b.at);
}
const sentRecord = (c, p) => S.msgs.find(m => m.dir === 'out' && m.contact_id === c.id && m.step_id === p.s.id && +m.cycle === +(c.stageAt || c.createdAt || 0));
function statusText(p) {
  const r = p.c && sentRecord(p.c, p);
  if (r) return r.status === 'sent' ? ' · sent' : r.status === 'test' ? ' · test mode, not sent' : r.status === 'failed' ? ' · failed: ' + (r.error || 'error') : ' · sending';
  if (p.skipped) return ' · skipped (signed up later)';
  if (p.at && p.at < new Date()) return ' · time passed';
  return '';
}

/* ---------- views ---------- */
const views = { dashboard, conversations, calendar, pipeline, webinars, contacts, forms, automations: followups, followups };
function view() { const v = (location.hash || '#dashboard').slice(1); return views[v] ? v : 'dashboard'; }
let rq = 0;
function render() {
  if (rq) return;
  rq = requestAnimationFrame(() => { rq = 0; draw(); });
}
function draw() {
  if (mode === 'login') return;
  const ae0 = document.activeElement;
  if (mode === 'ready' && ae0 && main.contains(ae0) && !['q', 'cq'].includes(ae0.id) && (ae0.tagName === 'TEXTAREA' || (ae0.tagName === 'INPUT' && /^(text|search|tel|email|url|number|time|datetime-local)$/.test(ae0.type)))) { pendingDraw = true; return; }
  const v = view();
  for (const a of document.querySelectorAll('nav a')) a.classList.toggle('on', a.getAttribute('href') === '#' + (v === 'followups' ? 'automations' : v));
  if (mode === 'loading') { $('#main').innerHTML = '<p class="note">Loading your pipeline…</p>'; return; }
  if (mode === 'notteam') { $('#main').innerHTML = `<h2>You're signed in, but not on the team list</h2><p>Ask the account owner to add <b>${esc(me)}</b> to the <code>crm_team</code> table in Supabase, then reload this page.</p>`; return; }
  if (mode === 'failed') { $('#main').innerHTML = '<p class="warn">Could not load your data. Check your connection and reload the page.</p>'; return; }
  const banner = S.seq.testMode !== false ? '<p class="warn"><b>Test mode is on.</b> Messages are scheduled and logged, but nothing is actually sent. Turn it off on the <a href="#automations">Automations</a> tab once Twilio and Resend are connected.</p>' : '';
  const keepId = ae0 && ae0.id && main.contains(ae0) && /INPUT|TEXTAREA/.test(ae0.tagName) ? ae0.id : '', pos = keepId ? ae0.selectionStart : null;
  $('#main').innerHTML = banner + views[v]();
  if (keepId && $('#' + keepId)) { const el = $('#' + keepId); el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* not a text field */ } }
  const bb = $('#bubbles'); if (bb) bb.scrollTop = bb.scrollHeight;
  const n = Object.values(S.contacts).reduce((t, c) => t + unread(c), 0);
  $('#unread').hidden = !n; $('#unread').textContent = n;
}
let pendingDraw = false;
function msgRow(p, showName) {
  return `<div class="msg"><span class="chip ${p.s.ch === 'email' ? 'em' : p.s.ch === 'team' ? 'tm' : ''}" style="--c:${SG[p.s.stage].c}${p.s.stage === 'nobook' ? ';color:#000' : ''}">${CH[p.s.ch] || 'Text'}</span><div><small>${esc(p.at ? when(p.at) : 'Waiting on ' + (p.s.anchor === 'appt' ? 'appointment time' : 'webinar date'))}${showName ? ' · <b>' + esc(p.c.first + ' ' + p.c.last) + '</b>' : ''}${esc(statusText(p))}</small></div><p>${esc(p.text.split('\n')[0])}</p></div>`;
}

function dashboard() {
  const cs = Object.values(S.contacts), n = id => cs.filter(c => c.stage === id).length;
  const late = n('done') + n('progress') + n('closed'), att = n('nobook') + n('booked') + late, ended = att + n('noshow');
  const next = Object.values(S.webinars).filter(w => wStart(w) > new Date()).sort((a, b) => wStart(a) - wStart(b))[0];
  const up = upcoming(7);
  const fails = S.msgs.filter(m => m.status === 'failed' && Date.now() - new Date(m.created_at) < 7 * 864e5);
  if (!cs.length && !Object.keys(S.webinars).length) return `<h2>Let's set up your first webinar</h2><p>Add a webinar date, then add the people who register. Every registrant gets the follow-up texts and emails from the <a href="#automations">Automations</a> tab, based on where they are in the pipeline.</p><div class="row"><a href="#webinars"><button class="pri" tabindex="-1">Add a webinar</button></a></div>`;
  return `<div class="metro">${STAGES.filter(s => !s.side).map(s => `<div class="stn" style="--c:${s.c}"><b>${n(s.id)}</b><span>${esc(s.name)}</span></div>`).join('')}</div>
  <div class="kpis"><div><b>${cs.length}</b><span>Total registrants</span></div><div><b>${ended ? Math.round(att / ended * 100) + '%' : '–'}</b><span>Show-up rate</span></div><div><b>${att ? Math.round((n('booked') + late) / att * 100) + '%' : '–'}</b><span>Attendees who booked</span></div><div><b>${late}</b><span>Appointments held</span></div><div><b>${n('closed')}</b><span>Deals closed</span></div><div><b>${cs.filter(c => c.dnd).length}</b><span>Unsubscribed (DND)</span></div><div><a href="#conversations" style="color:inherit;text-decoration:none"><b>${cs.reduce((t, c) => t + unread(c), 0)}</b><span>Unread replies</span></a></div></div>
  ${fails.length ? `<p class="warn"><b>${fails.length} message${fails.length > 1 ? 's' : ''} failed to send this week.</b> Latest: ${esc(fails[0].error || 'error')}</p>` : ''}
  <div class="grid2"><div>${(() => { const calls = cs.filter(c => c.stage === 'booked' && c.appt && new Date(c.appt) > new Date(Date.now() - H * 60000)).sort((a, b) => new Date(a.appt) - new Date(b.appt)).slice(0, 6); return calls.length ? `<h2>Upcoming calls</h2>${calls.map(c => `<button class="pc" data-id="${esc(c.id)}" style="margin-bottom:8px;border-left:6px solid var(--green)"><b>${esc(when(new Date(c.appt)))}</b><span>${esc(c.first + ' ' + c.last)} · ${esc(c.phone)}</span></button>`).join('')}<div style="height:20px"></div>` : ''; })()}<h2>Next webinar</h2>${next ? `<div class="card"><b style="font-size:20px">${esc(next.title)}</b><p style="margin:4px 0">${esc(when(wStart(next)))}</p><p class="note">${cs.filter(c => c.webinarId === next.id).length} registered</p></div>` : '<p class="note">No upcoming webinar. <a href="#webinars">Add one</a>.</p>'}
  <h2 style="margin-top:28px">New pre-class assessments</h2>${(() => { const as = cs.filter(c => c.assess).sort((a, b) => b.assess.at - a.assess.at).slice(0, 6); return as.length ? as.map(c => `<button class="pc" data-id="${esc(c.id)}" style="margin-bottom:8px"><b>${esc(c.first + ' ' + c.last)}</b><span>${esc([c.assess.timeline && 'Buying in ' + c.assess.timeline, c.assess.lender && 'Lender: ' + c.assess.lender, c.assess.live && 'Attending live: ' + c.assess.live].filter(Boolean).join(' · '))}</span>${c.assess.question ? `<span>Asks: ${esc(c.assess.question)}</span>` : ''}</button>`).join('') : '<p class="note">None yet. Open a contact to enter their answers.</p>'; })()}</div>
  <div><h2>Automated messages going out this week</h2>${up.length ? up.slice(0, 12).map(p => msgRow(p, 1)).join('') + (up.length > 12 ? `<p class="note">and ${up.length - 12} more</p>` : '') : '<p class="note">Nothing scheduled in the next 7 days.</p>'}</div></div>`;
}

function pipeline() {
  const cs = Object.values(S.contacts);
  return `<p class="note" style="margin:0 0 12px">Drag a card to another column, or tap it to change its stage. Moving a card starts that stage's follow-ups. Anyone still in Registered 1 hour after their webinar starts moves to Did Not Attend on their own.</p><div class="scroll"><div class="board">${STAGES.filter(s => !s.side).map(s => col(s, cs)).join('')}</div></div>${(() => { const sd = STAGES.filter(s => s.side && cs.some(c => c.stage === s.id)); return sd.length ? `<h2 style="margin-top:28px">Outside the pipeline</h2><div class="side">${sd.map(s => col(s, cs)).join('')}</div>` : ''; })()}`;
}
function col(s, cs) {
  const list = cs.filter(c => c.stage === s.id).sort((a, b) => (b.stageAt || 0) - (a.stageAt || 0));
  return `<section class="col" data-stage="${s.id}" style="--c:${s.c}"><h3>${esc(s.name)}</h3><small>${list.length} ${list.length === 1 ? 'opportunity' : 'opportunities'}<b>${money(list.reduce((t, c) => t + (+c.value || 0), 0))}</b></small>${list.map(c => { const nx = plan(c).find(p => p.at && !p.skipped && p.at >= new Date()); return `<button class="pc" draggable="true" data-id="${esc(c.id)}"><b>${esc(c.first + ' ' + c.last)}</b><span>${esc(c.phone)}${+c.value ? ' · ' + esc(money(c.value)) : ''}</span>${c.dnd ? '<span><b style="display:inline;color:var(--red)">Do not disturb</b></span>' : ''}${c.stage === 'invited' ? `<span><b style="display:inline;color:#ff6a3d">${c.declined ? 'Not interested' : 'Waiting for reply'}</b></span>` : ''}${c.reReg && c.stage === 'reg' ? '<span><b style="display:inline;color:var(--blue)">Re-registered lead</b></span>' : ''}${c.assess ? `<span><b style="display:inline;color:var(--green)">Assessment in</b> · ${esc(c.assess.timeline || '')}</span>` : ''}${nx ? `<span>Next: ${(CH[nx.s.ch] || 'Text').toLowerCase()} ${esc(when(nx.at))}</span>` : ''}</button>`; }).join('') || '<div class="empty">No one here yet</div>'}</section>`;
}

function webinars() {
  const ws = Object.values(S.webinars).sort((a, b) => wStart(b) - wStart(a)), now = new Date();
  const def = new Date(); def.setDate(def.getDate() + 7); def.setHours(18, 30, 0, 0);
  return `<h2>Add a webinar</h2><form id="wf" class="form"><label>Title<input id="wt" required value="First-Time Home Buyer Webinar"></label><label>Date and time<input id="wd" type="datetime-local" required value="${localISO(def)}"></label><label>Join link (Zoom, etc.)<input id="wl" type="url" placeholder="https://"></label><label>Replay link<input id="wr" type="url" placeholder="https://"></label><button class="pri">Add webinar</button></form>
  <h2 style="margin-top:32px">Your webinars</h2>${ws.length ? ws.map(w => {
    const rs = Object.values(S.contacts).filter(c => c.webinarId === w.id), past = wStart(w) < now;
    return `<div class="wb"><header><div><b style="font-size:19px">${esc(w.title)}</b><div class="note" style="margin:0">${esc(when(wStart(w)))} · ${rs.length} registered${past ? ' · ended' : ''}</div></div><div class="row" style="margin:0">${(() => { if (past) return ''; const ns = noShows(), pl = pastLeads(w); return (ns.length ? `<button class="sm" data-reenroll="${esc(w.id)}">Re-enroll ${ns.length} no-show${ns.length > 1 ? 's' : ''}</button>` : '') + (pl.length ? `<button class="sm" data-invite="${esc(w.id)}">Invite ${pl.length} past lead${pl.length > 1 ? 's' : ''}</button>` : ''); })()}<button class="sm" data-addto="${esc(w.id)}">Add registrant</button><button class="sm" data-delw="${esc(w.id)}">Delete</button></div></header>
    ${rs.length ? `<div class="roster">${past ? '<p class="note">After the webinar, mark who showed up. Each tap moves them in the pipeline and starts the right follow-ups.</p>' : ''}${rs.map(c => `<div class="rr"><div><span class="dot" style="--c:${SG[c.stage].c}"></span>${esc(c.first + ' ' + c.last)} <span class="note">${esc(SG[c.stage].name)}</span></div><div>${[['noshow', 'No-show'], ['nobook', 'Attended'], ['booked', 'Booked a call']].map(([id, l]) => `<button class="sm" data-mark="${esc(c.id)}" data-to="${id}" ${c.stage === id || (id === 'nobook' && c.attended) ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>`).join('')}</div>` : ''}</div>`;
  }).join('') : '<p class="note">No webinars yet.</p>'}`;
}
const noShows = () => Object.values(S.contacts).filter(c => c.stage === 'noshow' && !c.dnd);
const pastLeads = w => Object.values(S.contacts).filter(c => !c.dnd && (c.stage === 'nobook' || c.stage === 'lead' || (c.stage === 'invited' && c.webinarId !== w.id)));

/* ---------- conversations ---------- */
let convo = '', cq = '', cfilter = '';
const drafts = {}, lastCh = {};
const unread = c => { const r = c.readAt || 0; let n = 0; for (const m of S.msgs) if (m.contact_id === c.id && m.dir === 'in' && +new Date(m.created_at) > r) n++; return n; };
function markRead(id) { const c = S.contacts[id]; if (c && unread(c)) put('contacts', { ...c, readAt: Date.now() }); }
function conversations() {
  const latest = new Map();
  for (const m of S.msgs) if (m.contact_id && S.contacts[m.contact_id] && !latest.has(m.contact_id)) latest.set(m.contact_id, m);
  if (convo && S.contacts[convo] && !latest.has(convo)) latest.set(convo, null);
  const ql = cq.toLowerCase();
  const list = [...latest.entries()].map(([id, m]) => ({ c: S.contacts[id], m, u: unread(S.contacts[id]) }))
    .filter(x => (cfilter !== 'unread' || x.u) && (!ql || (x.c.first + ' ' + x.c.last + ' ' + x.c.phone + ' ' + x.c.email).toLowerCase().includes(ql)))
    .sort((a, b) => (b.m ? +new Date(b.m.created_at) : Date.now()) - (a.m ? +new Date(a.m.created_at) : Date.now()));
  const sel = S.contacts[convo];
  return `<div class="inbox ${sel ? 'has' : ''}"><aside><div class="tools" style="margin:0 0 8px"><input id="cq" type="search" placeholder="Search conversations" value="${esc(cq)}"><select id="cfilter" aria-label="Show"><option value="">All</option><option value="unread" ${cfilter === 'unread' ? 'selected' : ''}>Unread</option></select></div>
  ${list.map(x => `<button class="th ${x.c.id === convo ? 'on' : ''}" data-convo="${esc(x.c.id)}"><b>${esc(x.c.first + ' ' + x.c.last)}${x.u ? `<i>${x.u}</i>` : ''}</b><span>${esc(x.m ? (x.m.dir === 'in' ? '' : 'You: ') + x.m.body.split('\n')[0] : 'No messages yet')}</span><small>${x.m ? esc(when(new Date(x.m.created_at))) : ''}</small></button>`).join('') || '<p class="note">No conversations yet. Texts people send to your Twilio number show up here, along with every message the CRM sends.</p>'}
  </aside><section class="thread">${sel ? threadView(sel) : '<p class="note">Choose a conversation on the left, or open a contact and tap Message.</p>'}</section></div>`;
}
const stLabel = m => m.dir === 'in' ? '' : ' · ' + ({ sent: 'sent', test: 'test mode, not sent', failed: 'failed' + (m.error ? ': ' + m.error : ''), pending: 'sending' }[m.status] || m.status) + ({ step: ' · automation', auto: ' · auto-reply', broadcast: ' · bulk message' }[m.kind] || '');
function threadView(c) {
  const ms = S.msgs.filter(m => m.contact_id === c.id).slice(0, 300).reverse();
  const lastIn = [...ms].reverse().find(m => m.dir === 'in');
  const ch = lastCh[c.id] || (lastIn && lastIn.channel === 'whatsapp' ? 'whatsapp' : 'sms');
  return `<div class="tdh"><div><button class="sm" data-convo="" style="margin-bottom:6px">All conversations</button><b style="display:block;font-size:19px">${esc(c.first + ' ' + c.last)}</b><div class="note" style="margin:0">${esc(c.phone)}${c.email ? ' · ' + esc(c.email) : ''} · <span class="dot" style="--c:${SG[c.stage].c}"></span>${esc(SG[c.stage].name)}</div></div><button class="sm" data-open="${esc(c.id)}">Contact details</button></div>
  <div class="bubbles" id="bubbles">${ms.map(m => `<div class="bb ${m.dir}"><p>${esc(m.body)}</p><small>${esc((CH[m.channel] || m.channel) + ' · ' + when(new Date(m.created_at)) + stLabel(m))}</small></div>`).join('') || '<p class="note">No messages yet.</p>'}</div>
  ${c.dnd ? '<p class="warn">This contact is on Do not disturb, so you can\'t message them. Untick it on their contact if they ask to hear from you again.</p>'
    : `<form id="compose" class="compose"><select id="cch" aria-label="Channel">${['sms', 'email', 'whatsapp'].map(k => `<option value="${k}" ${k === ch ? 'selected' : ''}>${CH[k]}</option>`).join('')}</select><textarea id="ctext" placeholder="${ch === 'email' ? 'Subject: your subject\n\nYour message' : 'Type a message. You can use {first}, {booking_link} and other fill-ins.'}" aria-label="Message">${esc(drafts[c.id] || '')}</textarea><button class="pri">Send</button></form>`}`;
}
async function sendOne(c) {
  const text = (drafts[c.id] || '').trim(); if (!text) return $('#ctext') && $('#ctext').focus();
  const ch = $('#cch').value; lastCh[c.id] = ch;
  toast('Sending…');
  const { data, error } = await sb.functions.invoke('api', { body: { action: 'send', contactId: c.id, channel: ch, text } });
  if (error || !data) return toast('Could not send: ' + ((data && data.error) || (error && error.message) || 'error'));
  drafts[c.id] = ''; markRead(c.id);
  toast(data.test ? 'Logged. Test mode is on, so it was not actually sent.' : data.sent ? 'Sent' : data.skipped ? 'Not sent: no ' + (ch === 'email' ? 'email address' : 'phone number') + ' or on Do not disturb.' : 'Failed: ' + (data.error || 'error'));
  render();
}

/* ---------- calendar ---------- */
const WDN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const bookUrl = () => S.seq.booking || (S.seq.siteUrl ? S.seq.siteUrl + 'book.html' : '');
function calendar() {
  const now = Date.now(), cal = S.seq.calendar, tzv = tz();
  const items = [
    ...Object.values(S.contacts).filter(c => c.appt && +new Date(c.appt) > now - 2 * 864e5).map(c => ({ t: new Date(c.appt), c })),
    ...Object.values(S.webinars).filter(w => wStart(w) && +wStart(w) > now - 2 * 864e5).map(w => ({ t: wStart(w), w })),
  ].sort((a, b) => a.t - b.t);
  const days = {};
  for (const it of items) (days[E.dOnly(it.t, tzv)] ||= []).push(it);
  return `<div class="grid2"><div><h2>Calls and webinars</h2>${items.length ? `<div class="cal">${Object.entries(days).map(([d, its]) => `<div><h3>${esc(d)}</h3>${its.map(it => it.c
    ? `<button class="ev" data-id="${esc(it.c.id)}" style="--c:var(--green)"><b>${esc(E.tOnly(it.t, tzv))}</b><span>Call with <b style="min-width:0">${esc(it.c.first + ' ' + it.c.last)}</b> · ${esc(it.c.phone)} · ${esc(SG[it.c.stage].name)}</span></button>`
    : `<a class="ev" href="#webinars" style="--c:var(--blue);color:inherit;text-decoration:none"><b>${esc(E.tOnly(it.t, tzv))}</b><span>Webinar: ${esc(it.w.title)} · ${Object.values(S.contacts).filter(c => c.webinarId === it.w.id).length} registered</span></a>`).join('')}</div>`).join('')}</div>` : '<p class="note">Nothing booked yet. When someone books on your booking page, or you enter a call time on a contact, it shows here.</p>'}</div>
  <div><h2>Booking page</h2>${S.seq.booking ? `<p class="note" style="margin-top:0">Your follow-ups use your own booking link (set on the Automations tab). Clear it there to use the built-in booking page below instead.</p>` : ''}
  <div class="lk"><code>${esc(bookUrl())}</code><button class="sm" data-copy="${esc(bookUrl())}">Copy</button><a href="${esc(bookUrl())}" target="_blank" rel="noopener"><button class="sm" tabindex="-1">Open</button></a></div>
  <p class="note">Each lead gets their own copy of this link in texts ({booking_link}), so booking moves the right person to Attended &amp; Booked and starts the call reminders.</p>
  <h2 style="margin-top:24px">Your availability</h2><div class="days">${WDN.map((n, i) => `<label><input type="checkbox" data-calday="${i}" ${cal.days.includes(i) ? 'checked' : ''}>${n}</label>`).join('')}</div>
  <div class="form" style="margin-top:12px"><label>From<input id="calstart" type="time" value="${esc(cal.start)}"></label><label>Until<input id="calend" type="time" value="${esc(cal.end)}"></label>
  <label>Call length<select id="callen">${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${+cal.length === m ? 'selected' : ''}>${m} minutes</option>`).join('')}</select></label>
  <label>Minimum notice<select id="calnotice">${[0, 1, 2, 4, 12, 24, 48].map(h => `<option value="${h}" ${+cal.notice === h ? 'selected' : ''}>${h ? h + ' hours' : 'None'}</option>`).join('')}</select></label>
  <label>Book up to<select id="calrange">${[7, 14, 21, 30, 60].map(d => `<option value="${d}" ${+cal.range === d ? 'selected' : ''}>${d} days ahead</option>`).join('')}</select></label></div>
  <p class="note">Times are in your time zone (${esc(tzv.replace(/_/g, ' '))}). Booked calls block their time so nobody can double-book.</p></div></div>`;
}

/* ---------- forms & pages ---------- */
let funnelStats = null, statsAt = 0;
async function loadFunnelStats() {
  if (Date.now() - statsAt < 30000) return; statsAt = Date.now();
  const { data } = await sb.rpc('crm_view_counts');
  const v = {}; for (const r of data || []) v[r.page + ':' + r.variant] = +r.views;
  funnelStats = v; draw();
}
function linkRow(url) { return `<div class="lk"><code>${esc(url)}</code><button class="sm" data-copy="${esc(url)}">Copy</button><a href="${esc(url)}" target="_blank" rel="noopener"><button class="sm" tabindex="-1">Open</button></a></div>`; }
function forms() {
  const site = S.seq.siteUrl || '', reg = site + 'register.html', L = S.seq.landing || {}, ab = S.seq.abTest || { on: true, control: 50 };
  const embed = `<iframe src="${reg}?embed=1" style="width:100%;min-height:760px;border:0" title="Webinar sign-up"></iframe>`;
  const ws = Object.values(S.webinars).filter(w => wStart(w) > new Date()).sort((a, b) => wStart(a) - wStart(b));
  loadFunnelStats();
  const regs = {}; for (const c of Object.values(S.contacts)) if (c.variant) regs[c.variant] = (regs[c.variant] || 0) + 1;
  const st = (page, v) => { const n = funnelStats ? funnelStats[page + ':' + v] || 0 : null, r = regs[v] || 0; return `<td>${n ?? '…'}</td><td>${r}</td><td>${n ? Math.round(r / n * 1000) / 10 + '%' : '–'}</td>`; };
  const anyC = Object.values(S.contacts)[0], sample = anyC ? '?c=' + anyC.id : '';
  const step = (n, color, title, page, text, extra = '') => `<section class="stage" style="--c:${color}"><h2>${n}. ${title}</h2><p style="margin:0 0 8px">${text}</p>${page ? linkRow(site + page) : ''}${extra}</section>`;
  return `<div class="grid2"><div>
  <h2>Buyers Webinar Funnel</h2><p class="note" style="margin-top:0">Each page leads to the next. Pages with a person's own link (marked 👤) open from that person's texts and emails. The Open buttons use ${anyC ? 'one of your contacts' : 'a sample link'} so you can preview them.</p>
  ${step(1, 'var(--blue)', 'Landing Page (A/B test)', 'register.html', 'Where your ads send people. Half see the long page with the countdown, host and success stories (<b>Control</b>); the other half see the short page with just the form (<b>Variation</b>). Each person keeps seeing the same version.',
  `<div class="row" style="align-items:center;margin-top:8px"><label style="margin:0;display:flex;align-items:center;gap:8px"><input type="checkbox" id="abOn" style="width:20px;height:20px;min-height:0;margin:0" ${ab.on ? 'checked' : ''}> Split test on</label><label style="margin:0;display:flex;align-items:center;gap:6px">Control gets <input id="abPct" type="number" min="0" max="100" value="${esc(ab.control)}" style="width:80px" ${ab.on ? '' : 'disabled'}> %</label></div>
  <table class="tbl" style="margin-top:10px"><thead><tr><th>Version</th><th>Visits</th><th>Sign-ups</th><th>Rate</th></tr></thead><tbody>
  <tr><td>Control (long page) <a href="${esc(reg)}?v=control" target="_blank" rel="noopener">preview</a></td>${st('register', 'control')}</tr>
  <tr><td>Variation (short form) <a href="${esc(reg)}?v=variation" target="_blank" rel="noopener">preview</a></td>${st('register', 'variation')}</tr>
  <tr><td>Registration page (step 7)</td>${st('signup', 'compliance')}</tr></tbody></table>
  ${ws.length > 1 ? `<p class="note">Link for one class only:</p>${ws.map(w => `<div class="lk"><code>${esc(reg + '?w=' + w.id)}</code><button class="sm" data-copy="${esc(reg + '?w=' + w.id)}">Copy</button><span class="note" style="margin:0">${esc(when(wStart(w)))}</span></div>`).join('')}` : ''}
  <label style="margin-top:10px">Put the form on your own website (embed code)<textarea readonly style="min-height:70px;font-family:monospace;font-size:13px">${esc(embed)}</textarea></label><button class="sm" data-copy="${esc(embed)}" style="margin-top:6px">Copy embed code</button>`)}
  ${step(2, 'var(--green)', 'Registered Page 👤', 'registered.html' + sample, "Shown right after signing up: save-the-date bar, your welcome video, add-to-calendar buttons (Google, Outlook, Apple), the pre-class assessment one question at a time, and a button to book a private session. Answers appear on the contact. {assessment_link} still opens the assessment on its own.")}
  ${step(3, 'var(--amber)', 'Countdown and Join 👤', 'join.html' + sample, 'This is {join_link} in your reminders. It counts down to class, and the Join Live Class button turns on 5 minutes before start. Clicking it marks the person as attended, moves them to <b>Attended Webinar &amp; Did Not Book</b> (or keeps them in Attended &amp; Booked), and sends them to your Zoom link. Use {zoom_link} for the plain meeting link.')}
  ${step(4, '#7b61ff', 'Webinar Replay 👤', 'replay.html' + sample, 'This is {replay_link}. It plays the replay video you set on the class (Webinars tab: YouTube, Vimeo or a video file link), tags the person "watched replay", and offers the private session.')}
  ${step(5, '#e5484d', 'Book Private Session', 'book.html', 'Your booking calendar. Set your hours on the <a href="#calendar">Calendar</a> tab. This is {booking_link}.')}
  ${step(6, 'var(--mute)', 'Unsubscribe 👤', 'unsubscribe.html' + sample, 'Added automatically to the bottom of every email. Opening it turns on Do Not Disturb, so that person gets no more emails or texts.')}
  ${step(7, 'var(--blue)', 'Webinar Registration Page', 'signup.html', 'A second sign-up page with separate checkboxes for marketing and non-marketing texts, plus Privacy Policy and Terms agreement. Use it as your Twilio sign-up example. People who tick only the non-marketing box get reminders but not invitations to future classes.')}
  ${step(8, 'var(--mute)', 'Privacy Policy and Terms', 'privacy.html', 'Linked from every page. Twilio asks for both.', linkRow(site + 'terms.html'))}
  </div><div><h2>Your business details</h2>
  <div class="form"><label>Business name (as registered with Twilio)<input id="business" value="${esc(S.seq.business || '')}" placeholder="e.g. Smith Homes Realty LLC"></label><label>Contact email<input id="contactEmail" type="email" value="${esc(S.seq.contactEmail || '')}"></label><label>Contact phone<input id="contactPhone" type="tel" value="${esc(S.seq.contactPhone || '')}"></label><label>Mailing address<input id="address" value="${esc(S.seq.address || '')}" placeholder="Street, City, State ZIP"></label></div>
  <p class="note">Shown in page footers, the texting consent and the Privacy Policy and Terms. Emails need a mailing address by law.</p>
  <h2 style="margin-top:24px">Registered page</h2>
  <label>Welcome video link (YouTube, Vimeo or .mp4)<input id="welcomeVideo" type="url" value="${esc(S.seq.welcomeVideo || '')}" placeholder="https://youtu.be/…"></label><p class="note">The "Watch this first" video. Leave empty to hide it.</p>
  <h2 style="margin-top:24px">Landing page: Meet Your Host</h2>
  <div class="row" style="align-items:center;margin-top:0">${L.hostPhoto ? `<img src="${esc(L.hostPhoto)}" alt="" style="width:72px;height:96px;object-fit:cover;border-radius:10px">` : ''}<button class="sm" data-photo="hostPhoto">${L.hostPhoto ? 'Change photo' : 'Upload your photo'}</button>${L.hostPhoto ? '<button class="sm" data-photorm="hostPhoto">Remove photo</button>' : ''}</div>
  <div class="form" style="margin-top:10px"><label>Host name<input data-land="hostName" value="${esc(L.hostName || '')}"></label><label>Title<input data-land="hostTitle" value="${esc(L.hostTitle || '')}"></label></div>
  <label style="margin-top:10px">Bio (leave a blank line between paragraphs)<textarea data-land="hostBio" style="min-height:150px">${esc(L.hostBio || '')}</textarea></label>
  <h2 style="margin-top:24px">Landing page: Success Stories</h2><p class="note" style="margin-top:0">Use only real reviews from real students, with their permission. Leave a quote empty to hide it.</p>
  ${[0, 1, 2].map(k => { const t = (L.testimonials || [])[k] || {}; return `<div class="form" style="margin-top:10px;grid-template-columns:minmax(0,3fr) minmax(0,1fr)"><label>Quote ${k + 1}<textarea data-tq="${k}" style="min-height:64px">${esc(t.quote || '')}</textarea></label><label>Name<input data-tn="${k}" value="${esc(t.name || '')}"></label></div>`; }).join('')}
  <h2 style="margin-top:24px">Registration page photo</h2>
  <div class="row" style="align-items:center;margin-top:0">${L.heroPhoto ? `<img src="${esc(L.heroPhoto)}" alt="" style="width:128px;height:80px;object-fit:cover;border-radius:6px">` : ''}<button class="sm" data-photo="heroPhoto">${L.heroPhoto ? 'Change photo' : 'Upload a photo'}</button>${L.heroPhoto ? '<button class="sm" data-photorm="heroPhoto">Remove photo</button>' : ''}</div><p class="note">The big picture next to the form on step 7. Without one, it uses your host photo.</p>
  <input type="file" id="photoF" accept="image/*" hidden>
  <h2 style="margin-top:24px">Texting consent wording</h2>
  <label>On the landing page (one checkbox)<textarea id="consent" style="min-height:120px">${esc(S.seq.consent || '')}</textarea></label>
  <label style="margin-top:10px">Registration page: marketing texts<textarea id="consentMkt" style="min-height:120px">${esc(S.seq.consentMkt || '')}</textarea></label>
  <label style="margin-top:10px">Registration page: non-marketing texts<textarea id="consentTxn" style="min-height:120px">${esc(S.seq.consentTxn || '')}</textarea></label>
  <p class="note">{business} is replaced with your business name. Ticking is optional: people who tick nothing get emails only. Invitations to future webinars count as marketing texts; reminders and follow-up count as non-marketing. Keep the frequency, rates, STOP and HELP wording, because Twilio checks for it. Saving a box empty restores the standard wording.</p>
  <h2 style="margin-top:24px">Settings for these pages</h2>
  <label>Web address of these pages<input id="siteUrl" type="url" value="${esc(site)}"></label><p class="note">Leave this as it is unless you move the CRM to your own domain.</p>
  <h2 style="margin-top:24px">Fill-ins for messages</h2><p class="note" style="margin-top:0">{first} {last} {webinar} {date} {time} {join_link} {zoom_link} {replay_link} {booking_link} {assessment_link} {register_link} {unsubscribe_link} {appt_time} {sender} {city}</p></div></div>`;
}

let photoKey = 'hostPhoto';
async function uploadPhoto(file) {
  if (file.size > 8e6) return toast('That photo is too big. Please use one under 8 MB.');
  toast('Uploading photo…');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${photoKey === 'heroPhoto' ? 'hero' : 'host'}-${Date.now()}.${ext}`;
  const { error } = await sb.storage.from('site').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: true });
  if (error) return toast('Could not upload: ' + error.message);
  const url = sb.storage.from('site').getPublicUrl(path).data.publicUrl;
  put('seq', { ...S.seq, landing: { ...S.seq.landing, [photoKey]: url } });
  toast('Photo saved. It now shows on your pages.');
}

/* ---------- contacts: filters, tags, bulk actions, import/export ---------- */
let q = '', fStage = '', fTag = '', fW = '';
const sel = new Set();
const tagList = s => [...new Set(String(s || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean))];
const allTags = () => [...new Set(Object.values(S.contacts).flatMap(c => c.tags || []))].sort();
function filtered() {
  const ql = q.toLowerCase();
  return Object.values(S.contacts).filter(c => (!ql || (c.first + ' ' + c.last + ' ' + c.phone + ' ' + c.email + ' ' + (c.tags || []).join(' ')).toLowerCase().includes(ql))
    && (!fStage || c.stage === fStage) && (!fTag || (c.tags || []).includes(fTag)) && (!fW || c.webinarId === fW)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}
function contacts() {
  const cs = filtered(), tags = allTags(), ws = Object.values(S.webinars).sort((a, b) => wStart(b) - wStart(a));
  for (const id of [...sel]) if (!S.contacts[id]) sel.delete(id);
  const allOn = cs.length && cs.every(c => sel.has(c.id));
  return `<div class="tools"><input id="q" type="search" placeholder="Search name, phone, email or tag" value="${esc(q)}">
  <select id="fstage" aria-label="Stage" style="width:auto"><option value="">All stages</option>${STAGES.map(s => `<option value="${s.id}" ${fStage === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
  <select id="ftag" aria-label="Tag" style="width:auto"><option value="">All tags</option>${tags.map(t => `<option ${fTag === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
  <select id="fw" aria-label="Webinar" style="width:auto"><option value="">All webinars</option>${ws.map(w => `<option value="${esc(w.id)}" ${fW === w.id ? 'selected' : ''}>${esc(when(wStart(w)))}</option>`).join('')}</select>
  <span class="note" style="margin:0">${cs.length} contacts</span><span style="flex:1"></span><button class="sm" id="imp">Import CSV</button><button class="sm" id="exp">Export CSV</button><input type="file" id="impf" accept=".csv,text/csv" hidden></div>
  ${sel.size ? `<div class="bulk"><b>${sel.size} selected</b><button id="bmsg">Send message</button><button id="btag">Add tag</button><button id="buntag">Remove tag</button><select id="bstage" aria-label="Move to stage"><option value="">Move to stage…</option>${STAGES.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select><button id="bclr">Clear</button></div>` : ''}
  ${cs.length ? `<table class="stack"><thead><tr><th><input type="checkbox" id="selall" aria-label="Select all" ${allOn ? 'checked' : ''}></th><th>Name</th><th>Phone</th><th>Email</th><th>Stage</th><th>Tags</th><th>Added</th></tr></thead><tbody>${cs.slice(0, 500).map(c => `<tr class="click" data-id="${esc(c.id)}"><td><input type="checkbox" data-sel="${esc(c.id)}" aria-label="Select ${esc(c.first)}" ${sel.has(c.id) ? 'checked' : ''}></td><td><b>${esc(c.first + ' ' + c.last)}</b>${c.dnd ? ' <span class="tag" style="border-color:var(--red)">DND</span>' : ''}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td><span class="dot" style="--c:${SG[c.stage].c}"></span>${esc(SG[c.stage].name)}</td><td>${(c.tags || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</td><td>${esc(c.createdAt ? E.dShort(c.createdAt, tz()) : '')}${c.source ? ' · ' + esc(c.source) : ''}</td></tr>`).join('')}</tbody></table>${cs.length > 500 ? `<p class="note">Showing the newest 500. Search or filter to find others. Select all and Export still use all ${cs.length}.</p>` : ''}` : '<p class="note">No contacts match.</p>'}`;
}
async function putMany(list) {
  for (const o of list) S.contacts[o.id] = o;
  render();
  for (let i = 0; i < list.length; i += 500) {
    const { error } = await sb.from('crm_contacts').upsert(list.slice(i, i + 500).map(o => ({ id: o.id, phone: E.normalizePhone(o.phone) || null, email: o.email || null, stage: o.stage, dnd: !!o.dnd, data: o })));
    if (error) return toast('Could not save: ' + error.message);
  }
}
function ask(title, body, okLabel, onOk) {
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog" id="af"><div class="dh"><h2 style="margin:0">${esc(title)}</h2><button type="button" id="ax">Close</button></div><div class="db">${body}<div class="row"><button class="pri" id="aok">${esc(okLabel)}</button></div></div></form>`;
  dlg.showModal(); $('#ax').onclick = () => dlg.close();
  $('#af').onsubmit = async e => { e.preventDefault(); if ((await onOk()) !== false) dlg.close(); };
}
function bulkTag(remove) {
  const ids = [...sel];
  ask(remove ? 'Remove a tag' : 'Add a tag', `<label>Tag<input id="tg" required list="tgl" autocomplete="off"><datalist id="tgl">${allTags().map(t => `<option value="${esc(t)}">`).join('')}</datalist></label><p class="note">${ids.length} contacts</p>`, remove ? 'Remove tag' : 'Add tag', () => {
    const t = $('#tg').value.trim().toLowerCase(); if (!t) return false;
    const olds = ids.map(id => S.contacts[id]);
    putMany(olds.map(c => ({ ...c, tags: remove ? (c.tags || []).filter(x => x !== t) : [...new Set([...(c.tags || []), t])] })));
    toast(`${remove ? 'Removed' : 'Added'} "${t}" on ${ids.length} contacts`, () => putMany(olds));
  });
}
function bulkMsg() {
  const ids = [...sel], cs = ids.map(id => S.contacts[id]);
  const count = ch => cs.filter(c => !c.dnd && (ch === 'email' ? c.email : c.phone)).length;
  ask('Send a message', `<label>Send as<select id="bch">${['sms', 'email', 'whatsapp'].map(k => `<option value="${k}">${CH[k]}</option>`).join('')}</select></label>
  <label style="margin-top:10px">Message<textarea id="btx" required style="min-height:140px" placeholder="Hi {first}, …"></textarea></label>
  <p class="note">Fill-ins like {first} and {booking_link} are filled in for each person. For email, start with "Subject: …" on the first line. People on Do not disturb, or without a phone number (texts) or email address (emails), are skipped.</p>
  <p class="note" id="bcount"></p>${S.seq.testMode !== false ? '<p class="warn">Test mode is on, so these will be logged but not actually sent.</p>' : ''}`, 'Send', async () => {
    const ch = $('#bch').value, text = $('#btx').value.trim(); if (!text) return false;
    $('#aok').disabled = true; toast('Sending to ' + count(ch) + ' people…');
    const { data, error } = await sb.functions.invoke('api', { body: { action: 'broadcast', contactIds: ids, channel: ch, text } });
    if (error || !data) { toast('Could not send: ' + ((data && data.error) || (error && error.message) || 'error')); return; }
    toast(`${data.sent} sent, ${data.test} logged in test mode, ${data.failed} failed, ${data.skipped} skipped` + (data.error ? '. Last error: ' + data.error : ''));
  });
  const upd = () => { const ch = $('#bch').value; $('#bcount').textContent = `Goes to ${count(ch)} of ${ids.length} selected.`; $('#aok').textContent = `Send to ${count(ch)}`; };
  $('#bch').onchange = upd; upd();
}
function bulkStage(st) {
  const olds = [...sel].map(id => S.contacts[id]), out = [];
  for (const c of olds) { const r = E.setStage(c, st, ctx()); if (r) out.push(r.c); }
  if (!out.length) return;
  putMany(out);
  toast(`${out.length} moved to ${SG[st].name}` + (st !== 'lead' && !SG[st].stop ? '. Their follow-ups for that stage start now.' : ''), () => putMany(olds));
}
const csvCell = v => /[",\n]/.test(String(v ?? '')) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v ?? '');
function exportCsv() {
  const cs = filtered(), rows = [['First name', 'Last name', 'Phone', 'Email', 'Stage', 'Webinar', 'Tags', 'Source', 'Deal value', 'Call time', 'DND', 'Added']];
  for (const c of cs) rows.push([c.first, c.last, c.phone, c.email, SG[c.stage].name, W(c) ? W(c).title + ' ' + when(wStart(W(c))) : '', (c.tags || []).join(', '), c.source || '', c.value || '', c.appt ? when(new Date(c.appt)) : '', c.dnd ? 'yes' : '', c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : '']);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([rows.map(r => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }));
  a.download = 'contacts.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function parseCsv(text) {
  const rows = []; let row = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
function importCsv(text) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) return toast('That file has no rows to import.');
  const head = rows[0].map(h => h.trim().toLowerCase());
  const col = (...names) => head.findIndex(h => names.some(n => h === n || h.replace(/[^a-z]/g, '') === n.replace(/[^a-z]/g, '')));
  const ix = { first: col('first name', 'first', 'firstname', 'given name'), last: col('last name', 'last', 'lastname', 'surname'), name: col('name', 'full name', 'contact name'), phone: col('phone', 'mobile', 'mobile phone', 'phone number', 'cell'), email: col('email', 'email address', 'e-mail'), tags: col('tags', 'tag'), notes: col('notes', 'note') };
  if (ix.phone < 0 && ix.email < 0) return toast('Could not find a Phone or Email column in that file.');
  const byPhone = new Map(Object.values(S.contacts).filter(c => c.phone).map(c => [E.normalizePhone(c.phone), c]));
  const byEmail = new Map(Object.values(S.contacts).filter(c => c.email).map(c => [c.email.toLowerCase(), c]));
  const now = Date.now(), fresh = [], dupes = [];
  for (const r of rows.slice(1)) {
    const g = k => (ix[k] >= 0 ? (r[ix[k]] || '').trim() : '');
    let first = g('first'), last = g('last');
    if (!first && g('name')) { const nm = g('name').split(/\s+/); first = nm.shift(); last = nm.join(' '); }
    const phone = g('phone'), email = g('email').toLowerCase();
    if (!phone && !email) continue;
    const old = (phone && byPhone.get(E.normalizePhone(phone))) || (email && byEmail.get(email));
    const tags = tagList(g('tags'));
    if (old) dupes.push({ old, tags }); else fresh.push({ id: crypto.randomUUID(), first: first || '', last: last || '', phone, email, notes: g('notes'), tags, createdAt: now, source: 'CSV import' });
  }
  const ws = Object.values(S.webinars).filter(w => wStart(w) > new Date()).sort((a, b) => wStart(a) - wStart(b));
  ask('Import contacts', `<p>${fresh.length} new contacts found. ${dupes.length} are already in the CRM: they keep their details and only get the tags added.</p>
  <label>Put the new contacts in<select id="ist"><option value="lead">Lead (no webinar yet): no messages are sent</option>${ws.length ? '<option value="reg">Registered For Upcoming Webinar: starts the reminder countdown</option><option value="invited">Invited (reactivation): sends the 3 invite texts</option>' : ''}</select></label>
  ${ws.length ? `<label style="margin-top:10px">For webinar<select id="iw">${ws.map(w => `<option value="${esc(w.id)}">${esc(w.title + ' – ' + when(wStart(w)))}</option>`).join('')}</select></label>` : ''}
  <label style="margin-top:10px">Tag them all with<input id="itag" value="imported"></label>
  <p class="note">Only import people who agreed to hear from you. Texting people who didn't opt in breaks Twilio's rules.</p>`, `Import ${fresh.length + dupes.length}`, () => {
    const st = $('#ist').value, wid = $('#iw') ? $('#iw').value : '', extra = tagList($('#itag').value);
    const out = fresh.map(c => ({ ...c, tags: [...new Set([...c.tags, ...extra])], stage: st, stageAt: now, webinarId: st === 'lead' ? '' : wid }))
      .concat(dupes.map(({ old, tags }) => ({ ...old, tags: [...new Set([...(old.tags || []), ...tags, ...extra])] })));
    putMany(out); toast(`Imported ${fresh.length} new, updated ${dupes.length}`);
  });
}

const TZS = [['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'], ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii']];
const rules = () => S.seq.replies || E.DEFAULT_SETTINGS.replies;
const stopWords = () => S.seq.stop || E.DEFAULT_SETTINGS.stop;
function followups() {
  const live = S.seq.testMode === false;
  return `<h2>Sending</h2><div class="card" style="margin-bottom:28px"><label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-weight:700;font-size:17px"><input type="checkbox" id="live" ${live ? 'checked' : ''} style="width:24px;min-height:24px;margin:0">Send messages for real</label>
  <p class="note">${live ? 'On: due texts and emails go out through Twilio and Resend every minute.' : 'Off (test mode): messages are scheduled and logged but nothing is sent.'}</p>
  <div class="form" style="margin-top:12px"><label>Send a test to (phone or email)<input id="testto" placeholder="(214) 555-0123 or you@example.com"></label><button id="sendtest" type="button">Send test message</button></div>
  <p class="note">Test messages always send for real, even in test mode, so you can check Twilio and Resend are connected.</p></div>
  <h2>Settings</h2><div class="form" style="margin-bottom:28px"><label>Sign texts as<input id="sender" value="${esc(S.seq.sender)}"></label><label>Your city (for {city})<input id="city" value="${esc(S.seq.city || '')}" placeholder="e.g. Dallas"></label><label>Booking link for calls<input id="booking" type="url" placeholder="https://" value="${esc(S.seq.booking)}"></label>
  <label>Time zone<select id="timezone">${TZS.map(([v, l]) => `<option value="${v}" ${v === tz() ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label>Team alert phone (gets call reminders)<input id="teamPhone" type="tel" value="${esc(S.seq.teamPhone || '')}" placeholder="(214) 555-0123"></label></div>
  <p class="note" style="margin-bottom:20px">Fill-ins you can use: {first} {last} {webinar} {date} {time} {join_link} {replay_link} {booking_link} {appt_time} {sender} {city}</p>
  <section class="stage" style="--c:#8a8f98"><h2>Unsubscribe / DND</h2><p style="margin:0 0 8px">If a reply contains any of these words, the contact is marked <b>Do not disturb</b>, moved to <b>DND / unsubscribed</b>, and every message stops. Moving a card to that column, or ticking Do not disturb on a contact, does the same. To resume messages, untick it on their contact.</p><label>Stop words, separated by commas<input id="stopw" value="${esc(stopWords().join(', '))}"></label></section>
  <section class="stage" style="--c:var(--mute)"><h2>Auto-replies</h2><p style="margin:0 0 8px">When a reply contains a phrase, this text goes back right away.</p>${rules().map((r, i) => `<div class="step" data-r="${i}" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto"><label>If reply contains<input data-rk="phrase" value="${esc(r.phrase)}"></label><label>Send this text<input data-rk="text" value="${esc(r.text)}"></label><button class="sm" data-rmrule="${i}" style="align-self:end">Remove</button></div>`).join('')}<button class="sm" data-addrule="1">Add an auto-reply</button></section>
  <section class="stage" style="--c:var(--mute)"><h2>Reactivation invite</h2><p style="margin:0">Use <b>Send webinar invite</b> on a contact, or <b>Invite past leads</b> on an upcoming webinar (invites everyone in Attended &amp; Did Not Book). They move to <b>Invited</b> and get up to 3 invite texts a day apart. Replies like "yes", "sure" or "I'm in" register them and send the confirmation text; anything else marks them not interested. No reply 1 day after the last text marks them not interested.</p></section>
  <section class="stage" style="--c:var(--mute)"><h2>Call booked</h2><p style="margin:0">Enter a <b>Call / appointment time</b> on a contact and save. They move to <b>Attended &amp; Booked</b>, a note with the call time is added, "please book" messages stop, and the confirmation and reminders under <b>Attended &amp; Booked</b> start, including a 10-minute team alert. If they're registered for an upcoming webinar, they keep getting its reminders too.</p></section>
  <section class="stage" style="--c:var(--mute)"><h2>Re-register for next webinar</h2><p style="margin:0">Use <b>Re-register for next webinar</b> on a contact, or <b>Re-enroll no-shows</b> on an upcoming webinar. Their old messages stop, a note is added, they're marked <b>Re-registered lead</b>, they get the re-enrolled text, and the full Registered countdown starts for the new date.</p></section>
  <section class="stage" style="--c:var(--mute)"><h2>Pre-class assessment submitted</h2><p style="margin:0">When a registrant's assessment answers are saved on their contact, they're marked <b>Assessment in</b> and appear under <b>New pre-class assessments</b> on the dashboard so your team can review them before class.</p></section>
  ${STAGES.map(st => st.stop ? `<section class="stage" style="--c:${st.c}"><h2>${esc(st.name)}</h2><p style="margin:0">All automations stop. Once someone reaches this stage, no more texts, emails or reminders go out from any stage.</p></section>` : `<section class="stage" style="--c:${st.c}"><h2>${esc(st.name)}</h2>${S.seq.steps.map((s, i) => s.stage !== st.id ? '' : `<div class="step" data-i="${i}">
  ${stepCtl(s, i)}<textarea data-k="text" aria-label="Message">${esc(s.text)}</textarea></div>`).join('')}<button class="sm" data-addstep="${st.id}">Add a message</button></section>`).join('')}
  <div class="row"><button id="resetseq">Restore default messages</button></div>`;
}
function stepCtl(s, i) {
  const a = Math.abs(s.off), [num, unit] = a && a % D === 0 ? [a / D, 'd'] : a && a % H === 0 ? [a / H, 'h'] : [a, 'm'];
  const anchors = s.stage === 'reg' ? [['stage+', 'after signing up'], ['webinar-', 'before webinar start'], ['webinar+', 'after webinar start']] : s.stage === 'booked' ? [['stage+', 'after booking'], ['appt-', 'before appointment']] : [['stage+', 'after entering stage']];
  if (s.stage !== 'reg') anchors.push(['webinar+', 'after webinar start']);
  anchors.push(['prev+', 'after previous message']);
  const cur = s.anchor + (s.anchor === 'stage' || s.anchor === 'prev' || (s.off >= 0 && s.anchor !== 'appt') ? '+' : '-');
  return `<input type="number" min="0" step="any" data-k="num" value="${num}" aria-label="Amount"><select data-k="unit" aria-label="Unit">${[['m', 'minutes'], ['h', 'hours'], ['d', 'days']].map(([v, l]) => `<option value="${v}" ${v === unit ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <select data-k="anchor" aria-label="Timing">${anchors.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select>
  <div style="display:flex;gap:8px;justify-content:space-between"><select data-k="ch" aria-label="Channel" style="max-width:120px">${Object.entries(CH).map(([v, l]) => `<option value="${v}" ${s.ch === v ? 'selected' : ''}>${l}</option>`).join('')}</select><button class="sm rm" data-rm="${i}" aria-label="Remove message">Remove</button></div>
  ${s.cond === 'preBooked' ? '<p class="note" style="grid-column:1/-1;margin:0">Only for people who had already booked a call before they attended the webinar.</p>' : s.cond === 'reReg' ? '<p class="note" style="grid-column:1/-1;margin:0">Only for people who were re-registered for a new webinar.</p>' : s.cond === 'invitedYes' ? '<p class="note" style="grid-column:1/-1;margin:0">Only for people who said yes to a reactivation invite.</p>' : ''}<label style="grid-column:1/-1;display:flex;gap:8px;align-items:center;color:var(--ink);font-weight:400"><input type="checkbox" data-k="bh" ${s.bh ? 'checked' : ''} style="width:20px;min-height:20px;margin:0">Only send Monday to Friday, 9 AM to 5 PM</label>`;
}

/* ---------- contact dialog ---------- */
function openContact(id, webinarId) {
  const now = Date.now(), ws = Object.values(S.webinars).sort((a, b) => wStart(a) - wStart(b));
  const upcomingW = ws.find(w => wStart(w) > new Date());
  const c = id ? { ...S.contacts[id] } : { id: crypto.randomUUID(), first: '', last: '', phone: '', email: '', webinarId: webinarId || (upcomingW && upcomingW.id) || '', stage: (webinarId || upcomingW) ? 'reg' : 'lead', stageAt: now, createdAt: now, appt: '', notes: '', tags: [], source: 'Added by hand' };
  if (!c.stage) return;
  const isNew = !id, dlg = $('#dlg');
  const convo = S.msgs.filter(m => m.contact_id === c.id && (m.dir === 'in' || m.kind === 'auto' || m.status === 'sent')).sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).slice(-10);
  dlg.innerHTML = `<form method="dialog" id="cf"><div class="dh" style="--c:${SG[c.stage].c}"><h2 style="margin:0">${isNew ? 'Add registrant' : esc(c.first + ' ' + c.last)}</h2><button type="button" id="dx" aria-label="Close">Close</button></div><div class="db">
  <div class="form"><label>First name<input id="f1" required value="${esc(c.first)}"></label><label>Last name<input id="f2" value="${esc(c.last)}"></label><label>Mobile phone<input id="f3" type="tel" required value="${esc(c.phone)}"></label><label>Email<input id="f4" type="email" value="${esc(c.email)}"></label>
  <label>Webinar<select id="f5"><option value="">None</option>${ws.map(w => `<option value="${esc(w.id)}" ${w.id === c.webinarId ? 'selected' : ''}>${esc(w.title + ' – ' + when(wStart(w)))}</option>`).join('')}</select></label>
  <label>Stage<select id="f6">${STAGES.map(s => `<option value="${s.id}" ${s.id === c.stage ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
  <label>Deal value ($)<input id="fval" type="number" min="0" step="1" inputmode="decimal" value="${esc(c.value || '')}"></label>
  <label>Call / appointment time<input id="f7" type="datetime-local" value="${esc(toInput(c.appt))}"></label>
  ${isNew ? '' : `<label style="display:flex;gap:10px;align-items:center;color:var(--ink);font-weight:600;align-self:center"><input type="checkbox" id="fdnd" ${c.dnd ? 'checked' : ''} style="width:22px;min-height:22px;margin:0">Do not disturb (unsubscribed)</label>`}</div>
  <label style="margin-top:12px">Tags, separated by commas<input id="ftags" value="${esc((c.tags || []).join(', '))}"></label>
  ${c.source || c.consent ? `<p class="note">${esc([c.source && 'Source: ' + c.source + (c.variant ? ' (' + ({ control: 'long landing page', variation: 'short landing page', compliance: 'registration page' }[c.variant] || c.variant) + ')' : ''),
    c.consent && 'Agreed to ' + (c.consent.mkt === false ? 'reminder texts only (no marketing)' : c.consent.txn === false ? 'marketing texts only (no reminders)' : 'texts') + ' on ' + when(new Date(c.consent.at)), c.noSms && 'Did not agree to texts: emails only'].filter(Boolean).join(' · '))}</p>` : ''}
  <label style="margin-top:12px">Notes<textarea id="f8">${esc(c.notes)}</textarea></label>
  <details style="margin-top:14px" ${c.assess ? 'open' : ''}><summary style="font-weight:800;cursor:pointer;min-height:32px">Pre-class assessment ${c.assess ? '· submitted ' + esc(when(new Date(c.assess.at))) : '· not submitted'}</summary>
  <div class="form" style="margin-top:8px">${AQ.map(([k, qq, opts]) => { const v = (c.assess && c.assess[k]) || ''; return opts ? `<label>${esc(qq)}<select id="a_${k}"><option value=""></option>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : `<label>${esc(qq)}<textarea id="a_${k}" style="min-height:60px">${esc(v)}</textarea></label>`; }).join('')}</div></details>
  <div class="row"><button class="pri">${isNew ? 'Add' : 'Save'}</button>${isNew ? '' : '<button type="button" id="msgc">Message</button><button type="button" id="dd">Delete</button>'}${!isNew && !c.dnd && upcomingW && !(c.stage === 'reg' && c.webinarId === upcomingW.id) ? '<button type="button" id="rereg">Re-register for next webinar</button>' : ''}${!isNew && !c.dnd && upcomingW && c.stage !== 'invited' && !(c.stage === 'reg' && c.webinarId === upcomingW.id) ? '<button type="button" id="inv">Send webinar invite</button>' : ''}</div>
  ${isNew ? '' : `<div class="card" style="margin-top:14px">${convo.length ? `<h3 style="font-size:17px;margin-bottom:6px">Conversation</h3>${convo.map(m => `<div class="msg"><span class="chip ${m.dir === 'in' ? 'em' : ''}">${m.dir === 'in' ? 'Them' : m.kind === 'auto' ? 'Auto-reply' : CH[m.channel] || 'You'}</span><div><small>${esc(when(new Date(m.created_at)))}${m.status === 'test' ? ' · test mode' : ''}</small></div><p>${esc(m.body)}</p></div>`).join('')}` : ''}
  <label style="margin-top:8px">${c.stage === 'invited' && !c.declined ? 'Did they reply to the invite somewhere else? Paste their text' : 'Log a reply they sent another way (texts to your Twilio number are logged on their own)'}<input id="reply" placeholder="Paste their text"></label><div class="row" style="margin-top:8px"><button type="button" id="logreply" class="pri">Log reply</button>${c.stage === 'invited' && !c.declined ? '<button type="button" id="saidno">Mark not interested</button>' : ''}</div></div>`}${c.stage === 'invited' && c.declined ? '<p class="note">Not interested in webinar. Invite messages stopped.</p>' : ''}
  ${isNew ? '' : `<h3 style="margin:22px 0 4px;font-size:17px">Follow-ups for this stage</h3>${plan(c).map(p => `${msgRow({ ...p, c })}<div style="text-align:right"><button type="button" class="sm" data-copy="${esc(p.text)}">Copy text</button></div>`).join('') || (c.dnd ? '<p class="note">No messages go out: this contact is on Do not disturb.</p>' : '<p class="note">No follow-ups set for this stage.</p>')}`}
  </div></form>`;
  dlg.showModal();
  $('#dx').onclick = () => dlg.close();
  $('#cf').onsubmit = e => {
    e.preventDefault();
    const st = $('#f6').value;
    const o = { ...c, first: $('#f1').value.trim(), last: $('#f2').value.trim(), phone: $('#f3').value.trim(), email: $('#f4').value.trim(), webinarId: $('#f5').value, appt: fromInput($('#f7').value), notes: $('#f8').value, value: +$('#fval').value || 0, tags: tagList($('#ftags').value) };
    const as = {}; for (const [k] of AQ) as[k] = $('#a_' + k).value.trim();
    if (Object.values(as).some(Boolean)) { o.assess = { ...as, at: (c.assess && c.assess.at) || Date.now() }; if (!c.assess) setTimeout(() => toast('Assessment saved. It now shows on the dashboard.'), 300); }
    if (st !== c.stage) { o.stage = st; o.stageAt = Date.now(); }
    const dn = $('#fdnd');
    if (dn) {
      if (dn.checked && !c.dnd) Object.assign(o, E.dndOn(o, 'turned on by hand'), st !== c.stage && st !== 'dnd' ? { stage: st } : {});
      else if (!dn.checked && c.dnd) { o.dnd = false; o.notes = (o.notes ? o.notes + '\n' : '') + 'DND turned off.'; if (o.stage === 'dnd') { o.stage = o.prevStage && o.prevStage !== 'dnd' ? o.prevStage : 'nobook'; o.stageAt = Date.now(); } }
    }
    if (o.appt && o.appt !== c.appt) {
      const at = new Date(o.appt);
      o.notes = (o.notes ? o.notes + '\n' : '') + 'Call scheduled for ' + when(at) + '.';
      if (st === c.stage && c.stage !== 'booked' && !LATE.includes(c.stage) && !o.dnd) { const w = W(o); o.keepReg = c.stage === 'reg' && !!w && wStart(w) > new Date(); o.stage = 'booked'; o.stageAt = Date.now(); setTimeout(() => toast(o.first + ' booked for ' + when(at) + '. Confirmation and reminders scheduled.'), 300); }
    }
    if (o.stage !== 'booked') o.keepReg = false;
    put('contacts', o); dlg.close(); toast(isNew ? 'Registrant added' : 'Saved');
  };
  if (!isNew) $('#dd').onclick = () => { const old = S.contacts[c.id]; del('contacts', c.id); dlg.close(); toast('Contact deleted', () => put('contacts', old)); };
  const mc = $('#msgc'); if (mc) mc.onclick = () => { dlg.close(); convo = c.id; markRead(c.id); location.hash = 'conversations'; render(); };
  const iv = $('#inv'); if (iv) iv.onclick = () => { const old = { ...S.contacts[c.id] }; put('contacts', E.invite(S.contacts[c.id], upcomingW, ctx())); dlg.close(); setTimeout(() => toast(c.first + ' invited to ' + when(wStart(upcomingW)), () => put('contacts', old)), 50); };
  const lr = $('#logreply'); if (lr) lr.onclick = () => { const v = $('#reply').value; if (!v.trim()) return $('#reply').focus(); dlg.close(); logReply(c, v); };
  const sn = $('#saidno'); if (sn) sn.onclick = () => { dlg.close(); logReply(c, 'no'); };
  const rr = $('#rereg'); if (rr) rr.onclick = () => { const old = { ...S.contacts[c.id] }; put('contacts', E.reRegister(S.contacts[c.id], upcomingW, ctx())); dlg.close(); setTimeout(() => toast(c.first + ' re-enrolled for ' + when(wStart(upcomingW)), () => put('contacts', old)), 50); };
  for (const b of dlg.querySelectorAll('[data-copy]')) b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => toast('Copied'), () => toast('Copy blocked by the browser'));
}
async function logReply(c, text) {
  toast('Logging reply…');
  const { data, error } = await sb.functions.invoke('api', { body: { action: 'log-reply', contactId: c.id, text } });
  if (error) return toast('Could not log reply: ' + (error.message || 'error'));
  const r = data || {};
  toast([r.dnd ? c.first + ' asked to stop ("' + r.dnd + '"). Unsubscribed, all messages stopped' : '', r.invite === 'yes' ? c.first + ' said yes and is registered' : r.invite === 'no' ? 'Logged as not interested' : 'Reply logged', r.auto ? 'Auto-reply: "' + r.auto + '"' : ''].filter(Boolean).join('. '));
}
function setStage(id, st) {
  const c = S.contacts[id]; if (!c) return;
  const old = { ...c }, r = E.setStage(c, st, ctx());
  if (!r) return;
  put('contacts', r.c);
  toast(r.msg, () => put('contacts', old));
  if (st === 'booked' && !c.appt) openContact(id);
}

let tt, undoFn;
function toast(m, undo) { $('#tmsg').textContent = m; undoFn = undo; $('#tundo').style.display = undo ? '' : 'none'; $('#toast').style.display = 'flex'; clearTimeout(tt); tt = setTimeout(() => ($('#toast').style.display = 'none'), 5000); }
$('#tundo').onclick = () => { undoFn && undoFn(); $('#toast').style.display = 'none'; };

/* ---------- events ---------- */
$('#addC').onclick = () => openContact();
const main = $('#main');
main.addEventListener('click', async e => {
  if (e.target.matches('input[type=checkbox]')) return;
  const t = e.target.closest('button,tr.click'); if (!t) return; const d = t.dataset;
  if ('convo' in d) { convo = d.convo; markRead(convo); return render(); }
  if (d.open) return openContact(d.open);
  if (d.copy) return navigator.clipboard.writeText(d.copy).then(() => toast('Copied'), () => toast('Copy blocked by the browser'));
  if (t.id === 'imp') return $('#impf').click();
  if (t.dataset.photo) { photoKey = t.dataset.photo; return $('#photoF').click(); }
  if (t.dataset.photorm) return put('seq', { ...S.seq, landing: { ...S.seq.landing, [t.dataset.photorm]: '' } });
  if (t.id === 'exp') return exportCsv();
  if (t.id === 'bmsg') return bulkMsg();
  if (t.id === 'btag') return bulkTag(false);
  if (t.id === 'buntag') return bulkTag(true);
  if (t.id === 'bclr') { sel.clear(); return render(); }
  if (t.matches('.ev') && d.id) return openContact(d.id);
  if (t.matches('.pc') || t.matches('tr.click')) return openContact(d.id);
  if (d.mark) return setStage(d.mark, d.to);
  if (d.addto) return openContact(null, d.addto);
  if (d.invite) { const w = S.webinars[d.invite], pl = pastLeads(w), olds = pl.map(c => ({ ...c })); pl.forEach(c => put('contacts', E.invite(c, w, ctx()))); return toast(`${pl.length} invited to ${when(wStart(w))}`, () => olds.forEach(o => put('contacts', o))); }
  if (d.reenroll) { const w = S.webinars[d.reenroll], ns = noShows(), olds = ns.map(c => ({ ...c })); ns.forEach(c => put('contacts', E.reRegister(c, w, ctx()))); return toast(`${ns.length} re-enrolled for ${when(wStart(w))}`, () => olds.forEach(o => put('contacts', o))); }
  if (d.delw) { const w = S.webinars[d.delw]; del('webinars', w.id); return toast('Webinar deleted', () => put('webinars', w)); }
  if (d.addrule) return put('seq', { ...S.seq, replies: [...rules(), { phrase: '', text: '' }] });
  if (d.rmrule) { const old = S.seq, rs = [...rules()]; rs.splice(+d.rmrule, 1); put('seq', { ...S.seq, replies: rs }); return toast('Auto-reply removed', () => put('seq', old)); }
  if (d.addstep) { const seq = structuredClone(S.seq); seq.steps.push({ id: 'custom-' + crypto.randomUUID().slice(0, 8), stage: d.addstep, anchor: 'stage', off: D, ch: 'sms', text: 'Hi {first}, ' }); return put('seq', seq); }
  if (d.rm) { const seq = structuredClone(S.seq), old = S.seq; seq.steps.splice(+d.rm, 1); put('seq', seq); return toast('Message removed', () => put('seq', old)); }
  if (t.id === 'resetseq') { const old = S.seq; put('seq', { ...S.seq, steps: E.DEFAULT_STEPS, stop: E.DEFAULT_SETTINGS.stop, replies: E.DEFAULT_SETTINGS.replies }); return toast('Default messages restored', () => put('seq', old)); }
  if (t.id === 'sendtest') {
    const to = $('#testto').value.trim(); if (!to) return $('#testto').focus();
    toast('Sending test…');
    const { data, error } = await sb.functions.invoke('api', { body: { action: 'send-test', channel: to.includes('@') ? 'email' : 'sms', to } });
    let msg = data && data.error;
    if (error && error.context && error.context.json) { try { msg = (await error.context.json()).error; } catch { /* keep */ } }
    return toast(!error && data && data.status === 'sent' ? 'Test sent. Check your phone or inbox.' : 'Test failed: ' + (msg || (error && error.message) || 'error'));
  }
});
main.addEventListener('submit', e => {
  if (e.target.id === 'compose') { e.preventDefault(); return sendOne(S.contacts[convo]); }
  if (e.target.id !== 'wf') return; e.preventDefault();
  put('webinars', { id: crypto.randomUUID(), title: $('#wt').value.trim(), start: fromInput($('#wd').value), link: $('#wl').value.trim(), replay: $('#wr').value.trim() }); toast('Webinar added');
});
main.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'q') { q = t.value; render(); }
  if (t.id === 'cq') { cq = t.value; render(); }
  if (t.id === 'ctext') drafts[convo] = t.value;
});
main.addEventListener('focusout', () => { if (pendingDraw) setTimeout(() => { pendingDraw = false; render(); }, 300); });
main.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.sel) { t.checked ? sel.add(t.dataset.sel) : sel.delete(t.dataset.sel); return render(); }
  if (t.id === 'selall') { for (const c of filtered()) t.checked ? sel.add(c.id) : sel.delete(c.id); return render(); }
  if (t.id === 'fstage') { fStage = t.value; return render(); }
  if (t.id === 'ftag') { fTag = t.value; return render(); }
  if (t.id === 'fw') { fW = t.value; return render(); }
  if (t.id === 'cfilter') { cfilter = t.value; return render(); }
  if (t.id === 'cch') { lastCh[convo] = t.value; return; }
  if (t.id === 'bstage') { if (t.value) bulkStage(t.value); return; }
  if (t.id === 'impf') { const f = t.files[0]; t.value = ''; if (f) f.text().then(importCsv); return; }
  if (t.dataset.calday) { const days = [...main.querySelectorAll('[data-calday]')].filter(x => x.checked).map(x => +x.dataset.calday); return put('seq', { ...S.seq, calendar: { ...S.seq.calendar, days } }); }
  const calk = { calstart: 'start', calend: 'end', callen: 'length', calnotice: 'notice', calrange: 'range' }[t.id];
  if (calk) { put('seq', { ...S.seq, calendar: { ...S.seq.calendar, [calk]: /start|end/.test(calk) ? t.value : +t.value } }); return toast('Availability saved'); }
  if (t.id === 'siteUrl') { let v = t.value.trim(); if (v && !v.endsWith('/')) v += '/'; put('seq', { ...S.seq, siteUrl: v }); return toast('Saved'); }
  if (['consent', 'consentMkt', 'consentTxn'].includes(t.id)) { put('seq', { ...S.seq, [t.id]: t.value.trim() || E.DEFAULT_SETTINGS[t.id] }); return toast('Saved'); }
  if (t.id === 'abOn' || t.id === 'abPct') { const on = $('#abOn').checked, pct = Math.min(100, Math.max(0, Math.round(+$('#abPct').value || 0))); put('seq', { ...S.seq, abTest: { on, control: pct } }); return toast(on ? `Split test on: ${pct}% control, ${100 - pct}% variation` : 'Split test off: everyone sees the long page'); }
  if (t.dataset.land) { put('seq', { ...S.seq, landing: { ...S.seq.landing, [t.dataset.land]: t.value.trim() } }); return toast('Sign-up page updated'); }
  if ('tq' in t.dataset || 'tn' in t.dataset) {
    const k = +(t.dataset.tq ?? t.dataset.tn), ts = structuredClone(S.seq.landing.testimonials || []);
    ts[k] = { ...(ts[k] || {}), ['tq' in t.dataset ? 'quote' : 'name']: t.value.trim() };
    put('seq', { ...S.seq, landing: { ...S.seq.landing, testimonials: ts } }); return toast('Sign-up page updated');
  }
  if (t.id === 'photoF') { const f = t.files[0]; t.value = ''; if (f) uploadPhoto(f); return; }
  if (['business', 'contactEmail', 'contactPhone', 'address', 'welcomeVideo'].includes(t.id)) { put('seq', { ...S.seq, [t.id]: t.value.trim() }); return toast('Saved'); }
  if (t.id === 'live') {
    if (t.checked && !confirmLive()) { t.checked = false; return; }
    put('seq', { ...S.seq, testMode: !t.checked }); return toast(t.checked ? 'Live: messages will now be sent for real.' : 'Test mode on: nothing will be sent.');
  }
  if (t.id === 'stopw') return put('seq', { ...S.seq, stop: t.value.split(',').map(x => x.trim()).filter(Boolean) });
  if (['sender', 'booking', 'city', 'timezone', 'teamPhone'].includes(t.id)) return put('seq', { ...S.seq, [t.id]: t.value.trim() });
  const rr = t.closest('[data-r]'); if (rr) { const rs = structuredClone(rules()); rs[+rr.dataset.r][t.dataset.rk] = t.value.trim(); put('seq', { ...S.seq, replies: rs }); return toast('Auto-reply saved'); }
  const row = t.closest('.step'); if (!row) return;
  const i = +row.dataset.i, seq = structuredClone(S.seq), s = seq.steps[i], g = k => row.querySelector(`[data-k="${k}"]`).value;
  const mult = { m: 1, h: H, d: D }[g('unit')], num = Math.max(0, +g('num') || 0);
  const an = g('anchor'); s.anchor = an.slice(0, -1); s.bh = row.querySelector('[data-k="bh"]').checked ? 1 : 0; s.ch = g('ch'); s.text = g('text'); s.off = (an.endsWith('+') ? 1 : -1) * num * mult;
  put('seq', seq); toast('Follow-up saved');
});
// Turning sending on is the one action that reaches real people, so it gets a check.
function confirmLive() {
  const missing = [];
  if (!S.seq.booking) missing.push('booking link');
  if (!S.seq.city) missing.push('city');
  if (missing.length) { toast('Fill in your ' + missing.join(' and ') + ' first, so no message goes out with a blank.'); return false; }
  return true;
}
main.addEventListener('dragstart', e => { const c = e.target.closest('.pc'); if (c) e.dataTransfer.setData('text/plain', c.dataset.id); });
main.addEventListener('dragover', e => { const cl = e.target.closest('.col'); if (cl) { e.preventDefault(); cl.classList.add('over'); } });
main.addEventListener('dragleave', e => { const cl = e.target.closest('.col'); if (cl && !cl.contains(e.relatedTarget)) cl.classList.remove('over'); });
main.addEventListener('drop', e => { const cl = e.target.closest('.col'); if (!cl) return; e.preventDefault(); cl.classList.remove('over'); setStage(e.dataTransfer.getData('text/plain'), cl.dataset.stage); });
addEventListener('hashchange', render);

/* ---------- sign-in and loading ---------- */
function showLogin(sent) {
  mode = 'login';
  $('#nav').hidden = true; $('#addC').hidden = true; $('#out').hidden = true; $('#who').textContent = '';
  $('#main').innerHTML = sent
    ? `<h2>Check your email</h2><p>We sent a sign-in link to <b>${esc(sent)}</b>. Open it on this device to sign in.</p>`
    : `<h2>Sign in</h2><form id="login" class="form" style="max-width:520px"><label>Your email<input id="em" type="email" required autocomplete="email"></label><button class="pri">Email me a sign-in link</button></form><p class="note">Only emails on your team list can open the CRM.</p>`;
  const f = $('#login');
  if (f) f.onsubmit = async e => {
    e.preventDefault();
    const email = $('#em').value.trim();
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: true } });
    if (error) return toast('Could not send link: ' + error.message);
    showLogin(email);
  };
}
async function loadAll() {
  mode = 'loading'; render();
  const all = async (table, cols) => {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from(table).select(cols).range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  };
  try {
    const [cs, ws, st, ms] = await Promise.all([
      all('crm_contacts', 'id,data'),
      all('crm_webinars', 'id,data'),
      sb.from('crm_settings').select('data').eq('id', 1).maybeSingle(),
      sb.from('crm_messages').select('*').order('created_at', { ascending: false }).limit(3000),
    ]);
    if (st.error) throw st.error;
    if (!st.data) { mode = 'notteam'; return render(); }
    S.contacts = Object.fromEntries(cs.map(r => [r.id, { ...r.data, id: r.id }]));
    S.webinars = Object.fromEntries(ws.map(r => [r.id, { ...r.data, id: r.id }]));
    S.seq = E.withDefaults(st.data.data);
    S.msgs = ms.data || [];
    mode = 'ready';
    render();
    subscribe();
  } catch (e) { console.error(e); mode = 'failed'; render(); }
}
function subscribe() {
  sb.channel('crm')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_contacts' }, p => { if (p.eventType === 'DELETE') delete S.contacts[p.old.id]; else S.contacts[p.new.id] = { ...p.new.data, id: p.new.id }; render(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_webinars' }, p => { if (p.eventType === 'DELETE') delete S.webinars[p.old.id]; else S.webinars[p.new.id] = { ...p.new.data, id: p.new.id }; render(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_settings' }, p => { if (p.new && p.new.data) { S.seq = E.withDefaults(p.new.data); render(); } })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_messages' }, p => { if (p.eventType === 'DELETE') return; const i = S.msgs.findIndex(m => m.id === p.new.id); if (i >= 0) S.msgs[i] = p.new; else S.msgs.unshift(p.new); if (p.new.dir === 'in' && p.new.contact_id === convo && view() === 'conversations' && !document.hidden) markRead(convo); render(); })
    .subscribe();
}
async function boot() {
  if (SUPABASE_URL.includes('YOUR-PROJECT-REF')) {
    $('#main').innerHTML = '<h2>Almost there</h2><p>Fill in your Supabase project URL and anon key in <code>web/config.js</code>, then reload. The setup guide in the README walks through it.</p>';
    return;
  }
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: { session } } = await sb.auth.getSession();
  sb.auth.onAuthStateChange((ev, s) => { if (ev === 'SIGNED_IN' && mode === 'login') start(s); if (ev === 'SIGNED_OUT') showLogin(); });
  if (!session) return showLogin();
  start(session);
}
function start(session) {
  me = session.user.email || '';
  $('#who').textContent = me; $('#out').hidden = false; $('#nav').hidden = false; $('#addC').hidden = false;
  $('#out').onclick = () => sb.auth.signOut();
  loadAll();
}
boot();
