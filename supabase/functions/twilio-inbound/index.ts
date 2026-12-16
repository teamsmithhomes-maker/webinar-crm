// Twilio calls this when someone texts (or WhatsApps) your number.
// Set it as the "A message comes in" webhook on your Twilio number or
// Messaging Service. TWILIO_INBOUND_URL must be this function's public URL,
// exactly as entered in Twilio, so the request signature can be checked.
import { adminClient, findContactByPhone, loadCtx } from '../_shared/db.ts';
import { handleReply } from '../_shared/inbound.ts';

const twiml = () => new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { headers: { 'Content-Type': 'text/xml' } });

async function validSignature(req: Request, params: URLSearchParams): Promise<boolean> {
  const token = Deno.env.get('TWILIO_AUTH_TOKEN'), url = Deno.env.get('TWILIO_INBOUND_URL');
  const given = req.headers.get('X-Twilio-Signature');
  if (!token || !url || !given) return false;
  const keys = [...new Set(params.keys())].sort();
  let data = url;
  for (const k of keys) for (const v of params.getAll(k)) data += k + v;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(token), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
  const expected = btoa(String.fromCharCode(...sig));
  if (expected.length !== given.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const params = new URLSearchParams(await req.text());
  if (!(await validSignature(req, params))) return new Response('Forbidden', { status: 403 });

  const fromRaw = params.get('From') || '';
  const body = (params.get('Body') || '').trim();
  const channel = fromRaw.startsWith('whatsapp:') ? 'whatsapp' : 'sms';
  if (!body) return twiml();

  const db = adminClient();
  const ctx = await loadCtx(db);
  const contact = await findContactByPhone(db, fromRaw);
  await handleReply(db, ctx, contact, body, { channel, from: fromRaw });
  return twiml(); // any auto-reply is sent through the API, not as TwiML
});
