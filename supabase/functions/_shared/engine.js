// Shared automation engine for the webinar CRM.
// Used by both the web app (browser) and the Supabase Edge Functions (Deno),
// so the schedule you see in the app is exactly what the server sends.
// Plain JavaScript with no imports, so it runs anywhere.

export const H = 60, D = 1440; // minutes in an hour / a day

export const STAGES = [
  { id: 'invited', name: 'Invited (reactivation)', c: '#ff6a3d', side: 1 },
  { id: 'lead', name: 'Lead (no webinar yet)', c: '#5b6270', side: 1 }, // imported or added by hand; no automations
  { id: 'reg', name: 'Registered For Upcoming Webinar', c: 'var(--blue)' },
  { id: 'noshow', name: 'Did Not Attend Webinar', c: 'var(--red)' },
  { id: 'nobook', name: 'Attended Webinar & Did Not Book', c: 'var(--amber)' },
  { id: 'booked', name: 'Attended & Booked', c: 'var(--green)' },
  { id: 'done', name: 'Appointment Conducted', c: '#7b61ff', stop: 1 },
  { id: 'progress', name: 'Deal In Progress', c: '#00a3b4', stop: 1 },
  { id: 'closed', name: 'Deal Closed', c: 'var(--black)', stop: 1 },
  { id: 'dnd', name: 'DND / unsubscribed', c: '#8a8f98', stop: 1, side: 1 },
];
export const SG = Object.fromEntries(STAGES.map(s => [s.id, s]));
export const LATE = ['done', 'progress', 'closed'];
export const CH = { sms: 'Text', email: 'Email', whatsapp: 'WhatsApp', team: 'Team alert' };

// Pre-class assessment questions: [key, question, options?]
export const AQ = [
  ['timeline', 'When are you hoping to buy your next home?', ['As soon as possible', 'Within 3 - 6 months', 'Within the next year', "I'm exploring my options"]],
  ['looking', 'Have you started looking at homes yet?', ['Yes', 'A little', 'Not yet']],
  ['lender', 'Have you spoken with a lender yet?', ['Yes', 'Not yet', 'Planning to']],
  ['areas', 'Which areas or neighborhoods are you most interested in?'],
  ['motive', "What's motivating you to buy a home?", ['I want more space', "I'm tired of renting", 'My family needs a change', 'I want stability', 'Other']],
  ['question', "What's your biggest question about buying a home right now?"],
  ['live', 'Do you plan on attending the class live?', ['Yes, I plan to attend live', "I'll try my best", 'I might need a reminder']],
]

// Each step: id (permanent; used so a message is never sent twice), stage,
// anchor ('stage' = after entering the stage, 'prev' = after the previous
// message, 'webinar' = relative to webinar start, 'appt' = relative to the
// call), off (minutes, negative = before), ch (sms/email/whatsapp/team),
// bh (only Mon-Fri 9-5), cond (only if contact[cond] is true), text.
export const DEFAULT_STEPS = [
 {id:'invited-01',stage:'invited',anchor:'stage',off:0,ch:'sms',text:"🏡 Hey {first}, it's {sender}\n\nI've got 10 spots left for our FREE {city} Home Buyers Webinar—where you'll learn how to save thousands on your first or next home purchase.\n\n📅 When: {date} at {time}\n\n👉Please reply 'YES' to grab your seat before they're gone!"},
 {id:'invited-02',stage:'invited',anchor:'prev',off:D,ch:'sms',text:"🚀 Hey {first}, I reached out earlier but didn't hear back—only a few spots left for the FREE {city} Home Buyers Webinar on {date}! 🏡 Unlock tips to save thousands on your next home purchase.\n👉 Reply YES now to lock in your seat!"},
 {id:'invited-03',stage:'invited',anchor:'prev',off:D,ch:'sms',text:"Hey {first}, did you get my two last messages?\n\nThis is the last chance to grab a spot for the Free {city} Home Buyers Webinar starting {date}!\n\n🎉🏡 Don't miss out on saving thousands on your next home.\n\n👉Reply YES now to secure your seat!"},
 {id:'reg-01',stage:'reg',anchor:'stage',off:0,cond:'invitedYes',ch:'sms',text:"Awesome! I'll be sending you reminders about the event. Can't wait to see you there!"},
 {id:'reg-02',stage:'reg',anchor:'stage',off:0,cond:'reReg',ch:'sms',text:"Hi {first}, I just wanted you to know that you've automatically been re-enrolled for my next Home Buyers Class! I'll be sending you reminders of the event!"},
 {id:'reg-03',stage:'reg',anchor:'stage',off:0,ch:'email',text:"Subject: Your seat is saved! {webinar}\n\nHi {first},\n\nYour seat is saved for {webinar} on {date} at {time}.\n\nIn this free class you'll learn how much home you can afford, programs that help with your down payment, and how to negotiate the best deal in today's market.\n\nYour personal join link: {join_link}\n\nBefore class, take the 2-minute pre-class assessment so I can answer your questions: {assessment_link}\n\nSee you there,\n{sender}"},
 {id:'reg-04',stage:'reg',anchor:'stage',off:0,ch:'sms',text:"Hi {first}, your seat is saved for {webinar} on {date} at {time}! Come with your questions - this class will save you time and money on your home purchase. - {sender}"},
 {id:'reg-05',stage:'reg',anchor:'stage',off:0,ch:'sms',text:"Here's your personal link to join the class: {join_link} Save this text so it's easy to find!"},
 {id:'reg-06',stage:'reg',anchor:'stage',off:0,ch:'whatsapp',text:"Hi {first}! You're confirmed for {webinar} on {date} at {time}. Join here: {join_link}"},
 {id:'reg-07',stage:'reg',anchor:'webinar',off:-6*D,ch:'email',text:"Subject: How buyers negotiate a better price\n\nHi {first},\n\nIn {webinar} we'll walk through the negotiation strategies our buyers use to save thousands, even in a competitive market.\n\nSave your link: {join_link}\n\n{sender}"},
 {id:'reg-08',stage:'reg',anchor:'webinar',off:-5*D,ch:'email',text:"Subject: Financing your first home\n\nHi {first},\n\nNot sure what loan is right for you? At the class we'll compare financing options, down payment help and what lenders look for.\n\nYour link: {join_link}\n\n{sender}"},
 {id:'reg-09',stage:'reg',anchor:'webinar',off:-4*D,ch:'email',text:"Subject: Is now a good time to buy?\n\nHi {first},\n\nWe'll cover current market trends, rates and timing so you can decide when to make your move.\n\nSee you {date} at {time}: {join_link}\n\n{sender}"},
 {id:'reg-10',stage:'reg',anchor:'webinar',off:-3*D,ch:'sms',text:"{first}, the home buyers class is in 3 days - {date} at {time}. Your link: {join_link}"},
 {id:'reg-11',stage:'reg',anchor:'webinar',off:-3*D,ch:'email',text:"Subject: 3 days to go: buyer programs + inspection checklist\n\nHi {first},\n\nIn 3 days we'll share the buyer assistance programs you may qualify for and our home inspection checklist.\n\nYour link: {join_link}\n\n{sender}"},
 {id:'reg-12',stage:'reg',anchor:'webinar',off:-2*D,ch:'email',text:"Subject: 2 days away: how to save at the closing table\n\nHi {first},\n\nThe class is in 2 days. We'll show you where buyers can save money from offer to closing.\n\nYour link: {join_link}\n\n{sender}"},
 {id:'reg-13',stage:'reg',anchor:'webinar',off:-D,ch:'sms',text:"Hi {first}, the home buyers class is tomorrow at {time}! Reply YES to confirm you'll be there."},
 {id:'reg-14',stage:'reg',anchor:'webinar',off:-D,ch:'email',text:"Subject: The webinar is tomorrow!\n\nHi {first},\n\n{webinar} is tomorrow at {time}. Grab a notebook and your questions.\n\nJoin here: {join_link}\n\n{sender}"},
 {id:'reg-15',stage:'reg',anchor:'webinar',off:-D,ch:'whatsapp',text:"Reminder: {webinar} is tomorrow at {time}. Join: {join_link}"},
 {id:'reg-16',stage:'reg',anchor:'webinar',off:-9*H,ch:'sms',text:"The home buyers class is tonight at {time}, {first}! Here's your link: {join_link}"},
 {id:'reg-17',stage:'reg',anchor:'webinar',off:-9*H,ch:'email',text:"Subject: The class is tonight\n\nHi {first},\n\nWe go live tonight at {time}. See you there!\n\n{join_link}\n\n{sender}"},
 {id:'reg-18',stage:'reg',anchor:'webinar',off:-H,ch:'sms',text:"We start in 1 hour, {first}! Find a quiet spot and have your questions ready."},
 {id:'reg-19',stage:'reg',anchor:'webinar',off:-H,ch:'sms',text:"Your join link for tonight: {join_link}"},
 {id:'reg-20',stage:'reg',anchor:'webinar',off:-H,ch:'email',text:"Subject: 1 hour until we go live\n\nHi {first},\n\nWe start in 1 hour. Join here: {join_link}\n\n{sender}"},
 {id:'reg-21',stage:'reg',anchor:'webinar',off:-H,ch:'whatsapp',text:"1 hour to go! Join here: {join_link}"},
 {id:'reg-22',stage:'reg',anchor:'webinar',off:-15,ch:'whatsapp',text:"We start in 15 minutes, {first}! {join_link}"},
 {id:'reg-23',stage:'reg',anchor:'webinar',off:-10,ch:'sms',text:"We're live in 10 minutes! Tap to join: {join_link}"},
 {id:'reg-24',stage:'reg',anchor:'webinar',off:-10,ch:'email',text:"Subject: We're live in 10 minutes\n\nJoin now: {join_link}"},
 {id:'reg-25',stage:'reg',anchor:'webinar',off:0,ch:'sms',text:"The webinar is starting NOW! Join here: {join_link}"},
 {id:'reg-26',stage:'reg',anchor:'webinar',off:0,ch:'email',text:"Subject: We're starting now!\n\nHi {first}, we're live. Join here: {join_link}"},
 {id:'reg-27',stage:'reg',anchor:'webinar',off:5,ch:'sms',text:"Hi {first}, will you be joining us? We just started - it's not too late: {join_link}"},
 {id:'reg-28',stage:'reg',anchor:'webinar',off:5,ch:'email',text:"Subject: We're 5 minutes in\n\nHi {first}, we just got started and the best part is coming up. Join now: {join_link}"},
 {id:'reg-29',stage:'reg',anchor:'webinar',off:9,ch:'sms',text:"It's not too late, {first}! Jump in now: {join_link}"},
 {id:'noshow-01',stage:'noshow',anchor:'stage',off:12*H,bh:1,ch:'sms',text:"Hi {first}, I understand that you couldn't attend the class. We got so many requests - I wanted to let you know that you can watch the recording here: {replay_link}"},
 {id:'noshow-02',stage:'noshow',anchor:'prev',off:5,ch:'email',text:"Subject: Hey, {first} here is the class replay!\n\nHi {first},\n\nSo many people asked for the recording, so here it is. Watch the full class replay here: {replay_link}\n\nIf anything comes up while you watch, just reply to this email - I'm happy to help.\n\n{sender}"},
 {id:'noshow-03',stage:'noshow',anchor:'prev',off:2*D,ch:'sms',text:"Did you get a chance to check out the replay yet? {replay_link}"},
 {id:'noshow-04',stage:'noshow',anchor:'prev',off:D,ch:'email',text:"Subject: Hey, {first} Here is the class replay!\n\nHi {first},\n\nSo many people asked for the recording, so here it is. Watch the full class replay here: {replay_link}\n\nIf anything comes up while you watch, just reply to this email - I'm happy to help.\n\n{sender}"},
 {id:'noshow-05',stage:'noshow',anchor:'prev',off:3*D,ch:'sms',text:"Hey, {first}. If you have a second, I would love for you to watch the replay of my webinar, and let me know if you have any questions about it! {replay_link}"},
 {id:'noshow-06',stage:'noshow',anchor:'prev',off:5,ch:'email',text:"Subject: Hey, {first} Here is the class replay!\n\nHi {first},\n\nSo many people asked for the recording, so here it is. Watch the full class replay here: {replay_link}\n\nIf anything comes up while you watch, just reply to this email - I'm happy to help.\n\n{sender}"},
 {id:'noshow-07',stage:'noshow',anchor:'prev',off:7*D,ch:'sms',text:"Here is my webinar replay link! {replay_link}"},
 {id:'noshow-08',stage:'noshow',anchor:'prev',off:5,ch:'email',text:"Subject: Hey, {first} Here is my webinar replay!\n\nHi {first},\n\nSo many people asked for the recording, so here it is. Watch the full class replay here: {replay_link}\n\nIf anything comes up while you watch, just reply to this email - I'm happy to help.\n\n{sender}"},
 {id:'nobook-01',stage:'nobook',anchor:'webinar',off:90,ch:'sms',text:"Wow what an amazing webinar {first}. I'm glad you came and hope you learned a lot. I'm looking forward to helping you achieve your housing goals."},
 {id:'nobook-02',stage:'nobook',anchor:'prev',off:0.5,ch:'sms',text:"Book a call with me for free to review your personal situation and see how much you can get approved for. Whether you're buying now, 6 months or a year from now.\n\n{booking_link}"},
 {id:'nobook-03',stage:'nobook',anchor:'prev',off:4,ch:'email',text:"Subject: {first}, Thank you for Joining!\n\nHi {first},\n\nThank you for joining {webinar}! I hope you walked away with a clearer picture of your path to owning a home.\n\nThe next step is a free 1-on-1 call where we review your personal situation and see how much you can get approved for: {booking_link}\n\n{sender}"},
 {id:'nobook-04',stage:'nobook',anchor:'prev',off:2*D,ch:'sms',text:"I thought about you today - and wanted to say thanks again for coming."},
 {id:'nobook-05',stage:'nobook',anchor:'prev',off:0,ch:'sms',text:"Don't forget - if you ever have any questions about real estate or homebuying, I'm always here to help. Feel free to book your 1-on-1 consultation with me at anytime: {booking_link}"},
 {id:'nobook-06',stage:'nobook',anchor:'prev',off:4*D,ch:'sms',text:"Hi {first}, just wanted to circle back with you as we noticed you didn't book a call yet. Could you schedule a time to speak with us? {booking_link}"},
 {id:'nobook-07',stage:'nobook',anchor:'prev',off:7*D,ch:'sms',text:"Hey {first}, just wanted to circle back to see if you had any questions about real estate or home buying. If you do, we'd be more than happy to help out! Don't hesitate to reach out to us. Looking forward to speaking with you! Book a call here {booking_link}"},
 {id:'nobook-08',stage:'nobook',anchor:'prev',off:2,ch:'email',text:"Subject: Do you have any questions, {first}?\n\nHi {first},\n\nI wanted to check in and see if any questions have come up since the class. Whether it's budget, timing or a specific neighborhood, I'm happy to help.\n\nBook a time that works for you: {booking_link}\n\n{sender}"},
 {id:'nobook-09',stage:'nobook',anchor:'prev',off:10*D,bh:1,ch:'sms',text:"Hi {first}, I hope you're doing well! I just wanted to reach out and follow up since we haven't heard from you regarding booking a call. We'd really love to speak with you, so if you have a moment, you can schedule a time that works best for you on {booking_link}\n\nThank you so much!\n{sender}"},
 {id:'booked-01',stage:'booked',anchor:'webinar',off:90,cond:'preBooked',ch:'sms',text:"Wow what an amazing class {first}. I'm glad you came and hope you learned a lot. I'm looking forward to our scheduled consultation!"},
 {id:'booked-02',stage:'booked',anchor:'stage',off:0.5,ch:'sms',text:"Hey {first}! Congratulations on taking the next step to homeownership! Your appointment has been confirmed for {appt_time}. I will be giving you a call, talk to you then!"},
 {id:'booked-03',stage:'booked',anchor:'appt',off:-D,ch:'sms',text:"Hi {first}, just a quick reminder that I'll be calling you at this time tomorrow. I'm looking forward to it!"},
 {id:'booked-04',stage:'booked',anchor:'appt',off:-H,ch:'sms',text:"I will be calling you for your scheduled consultation in an hour."},
 {id:'booked-05',stage:'booked',anchor:'appt',off:-10,ch:'team',text:"Reminder:\nBuyer Consultation in 10 minutes with {first} {last}\n\nPhone Number: {phone}"},
 {id:'booked-06',stage:'booked',anchor:'appt',off:-10,ch:'sms',text:"I will be giving you a call in about 10-15 minutes."}
];

export const DEFAULT_SETTINGS = {
  sender: 'Justin',
  booking: '',
  city: '',
  timezone: 'America/Chicago',
  teamPhone: '',
  testMode: true,
  // Where the public pages (sign-up form, join link, booking calendar) live.
  siteUrl: 'https://teamsmithhomes-maker.github.io/webinar-crm/web/',
  // Booking calendar: weekdays (0 = Sunday), hours, call length (minutes),
  // minimum notice (hours) and how many days ahead people can book.
  calendar: { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00', length: 30, notice: 4, range: 14 },
  // Business details shown on the forms and the Privacy Policy / Terms pages.
  business: '', contactEmail: '', contactPhone: '', address: '',
  // Short welcome video on the registered page (YouTube, Vimeo or .mp4 link). Empty hides it.
  welcomeVideo: '',
  // Landing page split test: share of visitors who see the long page (control); the rest see the short form page.
  abTest: { on: true, control: 50 },
  // Separate texting consent wording for the compliance registration page.
  consentMkt: 'I consent to receive marketing and promotional SMS messages from {business} at the phone number provided, including information about future webinars, events, and services. Message frequency varies. Message & data rates may apply. Text HELP for assistance. Reply STOP to unsubscribe at any time. This consent is not required to register for or attend the webinar.',
  consentTxn: 'I consent to receive non-marketing SMS messages from {business} about my webinar registration, including confirmations, reminders, and follow-up. Message frequency varies. You may receive up to 1 message per day prior to the webinar and up to 3 messages on the day of the event. Message & data rates may apply. Text HELP for assistance. Reply STOP to unsubscribe at any time. This consent is not required to register for or attend the webinar.',
  // Sign-up page content (host, success stories). Only use testimonials from real students.
  landing: {
    hostName: 'Justin Smith', hostTitle: 'Real Estate Expert & Educator', hostPhoto: '',
    hostBio: 'With over 15 years of experience in the real estate market, Justin Smith has helped hundreds of home buyers navigate the complex journey to homeownership.\n\nAs a licensed real estate broker and certified financial educator, Justin brings a unique combination of market expertise and financial literacy that has helped hundreds of students make informed buying decisions.',
    testimonials: [
      { quote: 'This class gave me the confidence to finally make an offer. I closed on my first house 3 months later!', name: 'Sarah M.' },
      { quote: 'I had no idea about the first-time buyer incentives. This information alone saved me over $8,000!', name: 'Michael T.' },
      { quote: "Incredible class. Practical, actionable advice and real strategies that work in today's market.", name: 'Jessica L.' },
    ],
  },
  // Texting consent wording on the forms. {business} is filled in.
  consent: 'By checking this box, I agree to receive text messages from {business} about my webinar registration, class reminders, appointment reminders and home-buying follow-ups at the number provided. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a condition of registering.',
  stop: ['stop', 'unsubscribe', 'wrong number', 'remove me', 'remove my number'],
  replies: [{ phrase: 'thank you', text: 'No problem, see you there!' }],
  steps: DEFAULT_STEPS,
};

/** Settings with defaults filled in for anything not saved yet. */
export function withDefaults(saved) {
  const s = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  if (!Array.isArray(s.steps)) s.steps = DEFAULT_STEPS;
  s.calendar = { ...DEFAULT_SETTINGS.calendar, ...(s.calendar || {}) };
  s.landing = { ...DEFAULT_SETTINGS.landing, ...(s.landing || {}) };
  s.abTest = { ...DEFAULT_SETTINGS.abTest, ...(s.abTest || {}) };
  return s;
}

/* ---------- time zone helpers ---------- */
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function parts(d, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' });
  const o = {};
  for (const p of f.formatToParts(d)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, wd: WD.indexOf(o.weekday) };
}
/** The instant that is y-m-d h:mi on the wall clock in time zone tz. */
export function zoned(y, m, d, h, mi, tz) {
  const want = Date.UTC(y, m - 1, d, h, mi);
  let t = want;
  for (let i = 0; i < 3; i++) {
    const p = parts(new Date(t), tz);
    t += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi);
  }
  return new Date(t);
}
/** Move a time forward into Mon-Fri 9:00-17:00 in time zone tz. */
export function bhSnap(date, tz) {
  let d = new Date(date);
  for (let i = 0; i < 10; i++) {
    const p = parts(d, tz);
    if (p.wd === 0 || p.wd === 6 || p.h >= 17) {
      const next = parts(new Date(zoned(p.y, p.m, p.d, 12, 0, tz).getTime() + 864e5), tz);
      d = zoned(next.y, next.m, next.d, 9, 0, tz);
      continue;
    }
    if (p.h < 9) { d = zoned(p.y, p.m, p.d, 9, 0, tz); continue; }
    break;
  }
  return d;
}
const tzOf = ctx => (ctx.settings && ctx.settings.timezone) || 'America/Chicago';
export const when = (d, tz) => d ? new Date(d).toLocaleString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
export const dOnly = (d, tz) => new Date(d).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' });
export const tOnly = (d, tz) => new Date(d).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
export const dShort = (d, tz) => new Date(d).toLocaleDateString('en-US', { timeZone: tz });

/* ---------- phone numbers ---------- */
/** US-style numbers to E.164 (+15551234567). Leaves other + numbers alone. */
export function normalizePhone(p) {
  if (!p) return '';
  const raw = String(p).replace(/^whatsapp:/, '').trim();
  const digits = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return '+' + digits;
  if (digits.length === 10) return '+1' + digits;
  if (digits.length === 11 && digits[0] === '1') return '+' + digits;
  return digits ? '+' + digits : '';
}

/* ---------- messages ---------- */
// ctx = { webinars: {id: webinar}, settings }
export const webinarOf = (c, ctx) => (ctx.webinars || {})[c.webinarId];
export const wStart = w => (w && w.start ? new Date(w.start) : null);

/** A contact's personal link to one of the public pages, e.g. join.html?c=<id>. */
export const link = (S, page, c) => (S && S.siteUrl && c && c.id ? S.siteUrl + page + '.html?c=' + c.id : '');

/** The consent wording with the business name filled in. */
export const consentText = (S, key = 'consent') => String((S && S[key]) || DEFAULT_SETTINGS[key]).replace(/\{business\}/g, (S && (S.business || S.sender)) || 'us');

export function fill(t, c, ctx) {
  const tz = tzOf(ctx), S = ctx.settings || {}, w = webinarOf(c, ctx), st = wStart(w), ap = c.appt ? new Date(c.appt) : null;
  const m = {
    first: c.first || '', last: c.last || '', phone: c.phone || '',
    webinar: w ? w.title : 'the webinar', date: st ? dOnly(st, tz) : '', time: st ? tOnly(st, tz) : '',
    join_link: link(S, 'join', c) || (w && w.link) || '(join link)', zoom_link: (w && w.link) || '(join link)',
    replay_link: (w && w.replay && link(S, 'replay', c)) || (w && w.replay) || '(replay link)',
    unsubscribe_link: link(S, 'unsubscribe', c) || '(unsubscribe link)',
    booking_link: S.booking || link(S, 'book', c) || '(booking link)', assessment_link: link(S, 'assessment', c) || '(assessment link)',
    register_link: S.siteUrl ? S.siteUrl + 'register.html' : '(registration link)',
    city: S.city || '', sender: S.sender || 'our team',
    appt_time: ap ? when(ap, tz) : '(appointment time)',
  };
  return String(t).replace(/\{(\w+)\}/g, (x, k) => (k in m ? m[k] : x));
}

/**
 * The messages this contact gets in their current stage, in time order.
 * Each item: { s: step, at: Date|null, text, skipped } where skipped means the
 * time had already passed when they entered the stage (e.g. a 6-days-before
 * email for someone who signed up 2 days before). Skipped items are never sent.
 */
export function plan(c, ctx) {
  const SG2 = SG[c.stage];
  if (c.dnd || (SG2 && SG2.stop) || (c.stage === 'invited' && c.declined)) return [];
  const tz = tzOf(ctx), steps = (ctx.settings && ctx.settings.steps) || DEFAULT_STEPS;
  const st = wStart(webinarOf(c, ctx)), ap = c.appt ? new Date(c.appt) : null, entry = new Date(c.stageAt || c.createdAt || 0);
  let prev = null;
  return steps
    .filter(s => (s.stage === c.stage || (c.keepReg && c.stage === 'booked' && s.stage === 'reg' && s.anchor === 'webinar')) && (!s.cond || c[s.cond]) && textAllowed(c, s))
    .map(s => {
      const base = s.anchor === 'stage' ? entry : s.anchor === 'prev' ? (prev || entry) : s.anchor === 'webinar' ? st : ap;
      let at = base ? new Date(base.getTime() + s.off * 60000) : null;
      if (at && s.anchor === 'webinar' && s.stage !== 'reg' && at < entry) at = new Date(entry);
      if (at && s.bh) at = bhSnap(at, tz);
      if (at) prev = at;
      return { s, at, text: fill(s.text, c, ctx), skipped: !!(at && at < entry) };
    })
    .filter(p => p.s.stage === c.stage || (p.at && p.at >= entry))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}

/**
 * Texts and WhatsApp need consent. Invites to future webinars and re-enrolment
 * notices are marketing; confirmations, reminders and class follow-up are not.
 * Email and team alerts are not affected.
 */
export const isMarketing = s => s.stage === 'invited' || s.cond === 'reReg';
export function textAllowed(c, s) {
  if (s.ch !== 'sms' && s.ch !== 'whatsapp') return true;
  if (c.noSms) return false;
  return isMarketing(s) ? c.smsMkt !== false : c.smsTxn !== false;
}

/** Splits an email step's text into subject and body. */
export function splitEmail(text) {
  const m = /^Subject:\s*(.*)\n?\n?/i.exec(text);
  return m ? { subject: m[1].trim(), body: text.slice(m[0].length) } : { subject: text.split('\n')[0].slice(0, 80), body: text };
}

/* ---------- contact changes (all return a new contact) ---------- */
const addNote = (c, t) => (c.notes ? c.notes + '\n' : '') + t;

export function dndOn(c, why, now = Date.now()) {
  return { ...c, dnd: true, stage: 'dnd', prevStage: c.stage === 'dnd' ? c.prevStage : c.stage, stageAt: now, keepReg: false, notes: addNote(c, 'Unsubscribed / DND on' + (why ? ' (' + why + ')' : '') + '.') };
}
export function invite(c, w, ctx, now = Date.now()) {
  return { ...c, webinarId: w.id, stage: 'invited', stageAt: now, declined: false, invitedYes: false, reReg: false, attended: false, preBooked: false, keepReg: false, notes: addNote(c, 'Invited to webinar: ' + when(wStart(w), tzOf(ctx)) + '.') };
}
export function reRegister(c, w, ctx, now = Date.now()) {
  return { ...c, webinarId: w.id, stage: 'reg', stageAt: now, reReg: true, invitedYes: false, attended: false, preBooked: false, keepReg: false, notes: addNote(c, 'Lead has automatically been re-enrolled for next webinar (' + dShort(wStart(w), tzOf(ctx)) + ').') };
}
const dnaNote = (c, ctx) => { const s = wStart(webinarOf(c, ctx)); return addNote(c, 'Did Not Attend Webinar' + (s ? ' (' + dShort(s, tzOf(ctx)) + ')' : '') + '.'); };

/**
 * Move a contact to a stage, applying the same side effects as the automations.
 * Returns { c, msg } or null when nothing changes.
 */
export function setStage(c, st, ctx, now = Date.now()) {
  if (st === 'nobook' && c.stage === 'booked') {
    if (c.attended) return null;
    return { c: { ...c, attended: true, preBooked: true, keepReg: false, notes: addNote(c, 'Attended Webinar.') }, msg: `${c.first} attended. Already booked, so they stay in Attended & Booked.` };
  }
  if (c.stage === st) return null;
  if (st === 'dnd') return { c: dndOn(c, 'moved to DND stage', now), msg: `${c.first} unsubscribed. All messages stopped.` };
  let o = { ...c, stage: st, stageAt: now, keepReg: false };
  if ((st === 'nobook' || st === 'booked' || LATE.includes(st)) && !c.attended) o = { ...o, attended: true, notes: addNote(o, 'Attended Webinar.') };
  if (st === 'noshow') o.notes = dnaNote(o, ctx);
  return { c: o, msg: `${c.first} moved to ${SG[st].name}` + (c.dnd ? '. Still on Do not disturb, so no messages go out.' : '') };
}

export const YES = ['yes', 'ya', 'yup', 'yep', 'yeah', 'sure', 'ok', 'okay', "i'm in", 'im in', 'absolutely', 'y', 'count me in', 'definitely', 'of course'];
export const isYes = t => { t = String(t).trim().toLowerCase().replace(/[!.\s]+$/, ''); return YES.includes(t) || /\b(yes|sure)\b/.test(t); };

/**
 * A reply came in. Returns { c, res } where res may have:
 *  dnd: the stop word matched, invite: 'yes'|'no', auto: auto-reply text to send.
 */
export function applyReply(c, text, ctx, now = Date.now()) {
  const S = ctx.settings || DEFAULT_SETTINGS, t = String(text).trim(), low = t.toLowerCase(), res = {};
  const sw = (S.stop || DEFAULT_SETTINGS.stop).find(w => w && low.includes(w.toLowerCase()));
  if (sw) { res.dnd = sw; return { c: dndOn(c, 'replied "' + t + '"', now), res }; }
  let o = { ...c };
  if (c.stage === 'invited' && !c.declined) {
    res.invite = isYes(t) ? 'yes' : 'no';
    o = res.invite === 'yes'
      ? { ...o, stage: 'reg', stageAt: now, invitedYes: true, declined: false, notes: addNote(o, 'Replied "' + t + '" to webinar invite. Registered.') }
      : { ...o, declined: true, notes: addNote(o, 'Replied "' + t + '". Not interested in Webinar.') };
  }
  const r = (S.replies || DEFAULT_SETTINGS.replies).find(r => r.phrase && low.includes(r.phrase.toLowerCase()));
  if (r && !o.dnd) res.auto = fill(r.text, o, ctx);
  return { c: o, res };
}

/**
 * Time-based moves the server makes on its own. Returns the changed contact,
 * or null if nothing is due:
 *  - still Registered 1 hour after their webinar started -> Did Not Attend
 *  - Invited with no reply 1 day after the 3rd invite -> not interested
 */
export function autoTransition(c, ctx, now = Date.now()) {
  if (c.dnd) return null;
  if (c.stage === 'reg') {
    const s = wStart(webinarOf(c, ctx));
    if (s && s.getTime() + H * 60000 <= now) {
      const due = s.getTime() + H * 60000;
      return { ...c, stage: 'noshow', stageAt: Math.max(due, c.stageAt || 0), notes: dnaNote(c, ctx) };
    }
  }
  if (c.stage === 'invited' && !c.declined && (c.stageAt || 0) + 3 * D * 60000 <= now) {
    return { ...c, declined: true, notes: addNote(c, 'No reply. Not interested in Webinar.') };
  }
  return null;
}

/* ---------- public pages: sign-up, join, booking ---------- */
const BLANK = { invitedYes: false, reReg: false, attended: false, preBooked: false, keepReg: false, declined: false };

/**
 * Someone filled in the registration form. `old` is their existing contact
 * (matched by phone or email) or null. Returns the contact to save.
 */
export function registerForm(old, f, w, ctx, now = Date.now(), newId = '') {
  const when2 = w ? when(wStart(w), tzOf(ctx)) : '';
  const base = { first: f.first || (old && old.first) || '', last: f.last || (old && old.last) || '', phone: f.phone || (old && old.phone) || '', email: f.email || (old && old.email) || '' };
  const tags = [...new Set([...((old && old.tags) || []), 'webinar registered'])];
  const split = 'consentMkt' in f || 'consentTxn' in f;
  const ticked = split ? !!(f.consentMkt || f.consentTxn) : !!f.consent;
  const consent = ticked ? { at: now, text: f.consentText || '', mkt: split ? !!f.consentMkt : true, txn: split ? !!f.consentTxn : true } : (old && old.consent);
  const noSms = !consent; // no texts or WhatsApp unless they ticked a texting box
  const smsMkt = consent ? consent.mkt !== false : false, smsTxn = consent ? consent.txn !== false : false;
  const extra = { consent, noSms, smsMkt, smsTxn, ...(f.variant ? { variant: f.variant } : {}) };
  if (!w) { // no class scheduled yet: join the waitlist
    const wl = [...new Set([...tags, 'waitlist'])];
    if (!old) return { id: newId, ...base, ...BLANK, webinarId: '', stage: 'lead', stageAt: now, createdAt: now, notes: 'Joined the waitlist for the next webinar.', source: 'Registration form', tags: wl, ...extra };
    return { ...old, ...base, tags: wl, ...extra, notes: addNote(old, 'Joined the waitlist for the next webinar.') };
  }
  if (!old) return { id: newId, ...base, ...BLANK, webinarId: w.id, stage: 'reg', stageAt: now, createdAt: now, notes: 'Registered on the sign-up form for ' + when2 + '.', source: f.source || 'Registration form', tags, ...extra };
  const o = { ...old, ...base, tags, ...extra, notes: addNote(old, 'Registered on the sign-up form for ' + when2 + '.') };
  if (old.dnd || LATE.includes(old.stage)) return { ...o, webinarId: w.id };
  if (old.stage === 'booked') return { ...o, webinarId: w.id, keepReg: wStart(w) > new Date(now) };
  return { ...o, ...BLANK, webinarId: w.id, stage: 'reg', stageAt: now };
}

/** Someone opened their personal join link. Marks them attended once the class has started (from 30 minutes before). */
export function joinLink(c, ctx, now = Date.now()) {
  const s = wStart(webinarOf(c, ctx));
  if (!s || now < s.getTime() - 30 * 60000 || now > s.getTime() + 6 * H * 60000) return null;
  if (c.stage === 'reg' || c.stage === 'noshow' || c.stage === 'invited' || (c.stage === 'booked' && !c.attended)) {
    const r = setStage(c, 'nobook', ctx, now);
    return r && r.c;
  }
  return null;
}

/** A call was booked for `appt` (ISO). Moves the contact to Attended & Booked unless they're further along. */
export function bookCall(c, appt, ctx, now = Date.now()) {
  const at = new Date(appt), w = webinarOf(c, ctx);
  const o = { ...c, appt: at.toISOString(), notes: addNote(c, 'Call scheduled for ' + when(at, tzOf(ctx)) + '.') };
  if (c.stage === 'booked' || LATE.includes(c.stage) || c.dnd) return o;
  return { ...o, keepReg: c.stage === 'reg' && !!w && wStart(w) > new Date(now), stage: 'booked', stageAt: now };
}

const hm = s => { const [h, m] = String(s).split(':').map(Number); return [h || 0, m || 0]; };
/**
 * Open booking times (ms timestamps) from the calendar settings, skipping
 * times within one call length of a call already booked (`taken`, ms).
 */
export function openSlots(settings, taken, now = Date.now()) {
  const cal = { ...DEFAULT_SETTINGS.calendar, ...((settings && settings.calendar) || {}) }, tz = (settings && settings.timezone) || 'America/Chicago';
  const len = Math.max(5, +cal.length || 30) * 60000, earliest = now + (+cal.notice || 0) * 3600000, out = [];
  const [sh, sm] = hm(cal.start), [eh, em] = hm(cal.end);
  for (let i = 0, n = Number.isFinite(+cal.range) ? +cal.range : 14; i <= n; i++) {
    const p = parts(new Date(now + i * 864e5), tz);
    if (!cal.days.includes(p.wd)) continue;
    const end = zoned(p.y, p.m, p.d, eh, em, tz).getTime();
    for (let t = zoned(p.y, p.m, p.d, sh, sm, tz).getTime(); t + len <= end; t += len) {
      if (t < earliest) continue;
      if (taken.some(x => Math.abs(x - t) < len)) continue;
      out.push(t);
    }
  }
  return out;
}
