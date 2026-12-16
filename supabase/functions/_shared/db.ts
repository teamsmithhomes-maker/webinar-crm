import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.49.1';
import * as E from './engine.js';

export type Contact = Record<string, any> & { id: string };
export type Ctx = { webinars: Record<string, any>; settings: Record<string, any> };

/** Server-side client: bypasses row-level security. Never send this key to a browser. */
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
}

export async function loadCtx(db: SupabaseClient): Promise<Ctx> {
  const [{ data: ws, error: we }, { data: st, error: se }] = await Promise.all([
    db.from('crm_webinars').select('id,data'),
    db.from('crm_settings').select('data').eq('id', 1).maybeSingle(),
  ]);
  if (we) throw we;
  if (se) throw se;
  const webinars: Record<string, any> = {};
  for (const w of ws ?? []) webinars[w.id] = { ...w.data, id: w.id };
  return { webinars, settings: E.withDefaults(st?.data) };
}

export async function loadContacts(db: SupabaseClient): Promise<Contact[]> {
  const out: Contact[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('crm_contacts').select('id,data').range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? []) out.push({ ...r.data, id: r.id });
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function findContactByPhone(db: SupabaseClient, phone: string): Promise<Contact | null> {
  const p = E.normalizePhone(phone);
  if (!p) return null;
  const { data, error } = await db.from('crm_contacts').select('id,data').eq('phone', p).order('updated_at', { ascending: false }).limit(1);
  if (error) throw error;
  return data && data[0] ? { ...data[0].data, id: data[0].id } : null;
}

/** Saves a contact, keeping the searchable columns in step with its data. */
export async function saveContact(db: SupabaseClient, c: Contact) {
  const { error } = await db.from('crm_contacts').update({
    phone: E.normalizePhone(c.phone) || null,
    email: c.email || null,
    stage: c.stage,
    dnd: !!c.dnd,
    data: c,
  }).eq('id', c.id);
  if (error) throw error;
}
