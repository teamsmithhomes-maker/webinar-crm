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
const views = { dashboard, pipeline, webinars, contacts, automations: followups, followups };
function view() { const v = (location.hash || '#dashboard').slice(1); return views[v] ? v : 'dashboard'; }
let rq = 0;
function render() {
  if (rq) return;
  rq = requestAnimationFrame(() => { rq = 0; draw(); });
}
function draw() {
  if (mode === 'login') return;
  const v = view();
  for (const a of document.querySelectorAll('nav a')) a.classList.toggle('on', a.getAttribute('href') === '#' + (v === 'followups' ? 'automations' : v));
  if (mode === 'loading') { $('#main').innerHTML = '<p class="note">Loading your pipeline…</p>'; return; }
  if (mode === 'notteam') { $('#main').innerHTML = `<h2>You're signed in, but not on the team list</h2><p>Ask the account owner to add <b>${esc(me)}</b> to the <code>crm_team</code> table in Supabase, then reload this page.</p>`; return; }
  if (mode === 'failed') { $('#main').innerHTML = '<p class="warn">Could not load your data. Check your connection and reload the page.</p>'; return; }
  const banner = S.seq.testMode !== false ? '<p class="warn"><b>Test mode is on.</b> Messages are scheduled and logged, but nothing is actually sent. Turn it off on the <a href="#automations">Automations</a> tab once Twilio and Resend are connected.</p>' : '';
  const keep = document.activeElement && document.activeElement.id === 'q' ? document.activeElement.selectionStart : null;
  $('#main').innerHTML = banner + views[v]();
  if (keep !== null && $('#q')) { $('#q').focus(); $('#q').setSelectionRange(keep, keep); }
}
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
  <div class="kpis"><div><b>${cs.length}</b><span>Total registrants</span></div><div><b>${ended ? Math.round(att / ended * 100) + '%' : '–'}</b><span>Show-up rate</span></div><div><b>${att ? Math.round((n('booked') + late) / att * 100) + '%' : '–'}</b><span>Attendees who booked</span></div><div><b>${late}</b><span>Appointments held</span></div><div><b>${n('closed')}</b><span>Deals closed</span></div><div><b>${cs.filter(c => c.dnd).length}</b><span>Unsubscribed (DND)</span></div></div>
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
const pastLeads = w => Object.values(S.contacts).filter(c => !c.dnd && (c.stage === 'nobook' || (c.stage === 'invited' && c.webinarId !== w.id)));

let q = '';
function contacts() {
  const ql = q.toLowerCase();
  const cs = Object.values(S.contacts).filter(c => !ql || (c.first + ' ' + c.last + ' ' + c.phone + ' ' + c.email).toLowerCase().includes(ql)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return `<div class="tools"><input id="q" type="search" placeholder="Search name, phone or email" value="${esc(q)}"><span class="note" style="margin:0">${cs.length} contacts</span></div>
  ${cs.length ? `<table class="stack"><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Webinar</th><th>Stage</th><th>Assessment</th></tr></thead><tbody>${cs.map(c => `<tr class="click" data-id="${esc(c.id)}"><td><b>${esc(c.first + ' ' + c.last)}</b></td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td>${esc(W(c) ? when(wStart(W(c))) : '')}</td><td><span class="dot" style="--c:${SG[c.stage].c}"></span>${esc(SG[c.stage].name)}</td><td>${c.assess ? esc(c.assess.timeline || 'Submitted') : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="note">No contacts match.</p>'}`;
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
  const c = id ? { ...S.contacts[id] } : { id: crypto.randomUUID(), first: '', last: '', phone: '', email: '', webinarId: webinarId || (upcomingW && upcomingW.id) || '', stage: 'reg', stageAt: now, createdAt: now, appt: '', notes: '' };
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
  <label style="margin-top:12px">Notes<textarea id="f8">${esc(c.notes)}</textarea></label>
  <details style="margin-top:14px" ${c.assess ? 'open' : ''}><summary style="font-weight:800;cursor:pointer;min-height:32px">Pre-class assessment ${c.assess ? '· submitted ' + esc(when(new Date(c.assess.at))) : '· not submitted'}</summary>
  <div class="form" style="margin-top:8px">${AQ.map(([k, qq, opts]) => { const v = (c.assess && c.assess[k]) || ''; return opts ? `<label>${esc(qq)}<select id="a_${k}"><option value=""></option>${opts.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : `<label>${esc(qq)}<textarea id="a_${k}" style="min-height:60px">${esc(v)}</textarea></label>`; }).join('')}</div></details>
  <div class="row"><button class="pri">${isNew ? 'Add' : 'Save'}</button>${isNew ? '' : '<button type="button" id="dd">Delete</button>'}${!isNew && !c.dnd && upcomingW && !(c.stage === 'reg' && c.webinarId === upcomingW.id) ? '<button type="button" id="rereg">Re-register for next webinar</button>' : ''}${!isNew && !c.dnd && upcomingW && c.stage !== 'invited' && !(c.stage === 'reg' && c.webinarId === upcomingW.id) ? '<button type="button" id="inv">Send webinar invite</button>' : ''}</div>
  ${isNew ? '' : `<div class="card" style="margin-top:14px">${convo.length ? `<h3 style="font-size:17px;margin-bottom:6px">Conversation</h3>${convo.map(m => `<div class="msg"><span class="chip ${m.dir === 'in' ? 'em' : ''}">${m.dir === 'in' ? 'Them' : m.kind === 'auto' ? 'Auto-reply' : CH[m.channel] || 'You'}</span><div><small>${esc(when(new Date(m.created_at)))}${m.status === 'test' ? ' · test mode' : ''}</small></div><p>${esc(m.body)}</p></div>`).join('')}` : ''}
  <label style="margin-top:8px">${c.stage === 'invited' && !c.declined ? 'Did they reply to the invite somewhere else? Paste their text' : 'Log a reply they sent another way (texts to your Twilio number are logged on their own)'}<input id="reply" placeholder="Paste their text"></label><div class="row" style="margin-top:8px"><button type="button" id="logreply" class="pri">Log reply</button>${c.stage === 'invited' && !c.declined ? '<button type="button" id="saidno">Mark not interested</button>' : ''}</div></div>`}${c.stage === 'invited' && c.declined ? '<p class="note">Not interested in webinar. Invite messages stopped.</p>' : ''}
  ${isNew ? '' : `<h3 style="margin:22px 0 4px;font-size:17px">Follow-ups for this stage</h3>${plan(c).map(p => `${msgRow({ ...p, c })}<div style="text-align:right"><button type="button" class="sm" data-copy="${esc(p.text)}">Copy text</button></div>`).join('') || (c.dnd ? '<p class="note">No messages go out: this contact is on Do not disturb.</p>' : '<p class="note">No follow-ups set for this stage.</p>')}`}
  </div></form>`;
  dlg.showModal();
  $('#dx').onclick = () => dlg.close();
  $('#cf').onsubmit = e => {
    e.preventDefault();
    const st = $('#f6').value;
    const o = { ...c, first: $('#f1').value.trim(), last: $('#f2').value.trim(), phone: $('#f3').value.trim(), email: $('#f4').value.trim(), webinarId: $('#f5').value, appt: fromInput($('#f7').value), notes: $('#f8').value, value: +$('#fval').value || 0 };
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
  const t = e.target.closest('button,tr.click'); if (!t) return; const d = t.dataset;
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
  if (e.target.id !== 'wf') return; e.preventDefault();
  put('webinars', { id: crypto.randomUUID(), title: $('#wt').value.trim(), start: fromInput($('#wd').value), link: $('#wl').value.trim(), replay: $('#wr').value.trim() }); toast('Webinar added');
});
main.addEventListener('input', e => { if (e.target.id === 'q') { q = e.target.value; render(); } });
main.addEventListener('change', e => {
  const t = e.target;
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
    .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_messages' }, p => { if (p.eventType === 'DELETE') return; const i = S.msgs.findIndex(m => m.id === p.new.id); if (i >= 0) S.msgs[i] = p.new; else S.msgs.unshift(p.new); render(); })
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
