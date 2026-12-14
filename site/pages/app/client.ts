import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser side of the console: the Supabase client (public URL and anon key only; row-level security
 * decides what each user may read) and a helper for our own API. Loaded only on /app/.
 *
 * The sign-in session is kept in localStorage by Supabase: no cookies.
 */
const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
export const SUPABASE_URL = env.VITE_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY ?? '';
export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;
export function sb(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}

export class ApiError extends Error {
  constructor(
    code: string,
    public detail?: unknown,
  ) {
    super(code);
  }
}

/** Calls our API as the signed-in user (POST by default). Throws ApiError(code) on failure; `detail` keeps the body. */
export async function api<T = Record<string, unknown>>(session: Session, path: string, body: unknown = {}, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'POST'): Promise<T> {
  let r: Response;
  try {
    // The newest token: after a second-factor check the session carries a fresh one.
    const token = (await sb().auth.getSession()).data.session?.access_token ?? session.access_token;
    r = await fetch(`/api${path}`, {
      method,
      headers: { ...(method === 'GET' ? {} : { 'content-type': 'application/json' }), authorization: `Bearer ${token}` },
      body: method === 'GET' ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('network');
  }
  const data = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new ApiError(data.error ?? `http_${r.status}`, data);
  return data;
}

/** The data model as the console reads it (see supabase/migrations). */
export type Role = 'owner' | 'admin' | 'member';
export interface Org {
  id: string;
  name: string;
  locale: 'th' | 'en';
  billing_name: string | null;
  billing_address: string | null;
  tax_id: string | null;
  branch: string | null;
  billing_email: string | null;
  stripe_customer_id: string | null;
}
export interface Member {
  user_id: string;
  email: string;
  role: Role;
  created_at: string;
}
export interface Invite {
  id: string;
  email: string;
  role: Role;
  expires_at: string;
}
export interface Subscription {
  /** null for the card-less trial. */
  stripe_subscription_id: string | null;
  status: string;
  billing_interval: 'month' | 'year' | null;
  seats: number;
  collection_method: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  past_due_since: string | null;
}
export interface Invoice {
  number: string;
  kind: 'tax_invoice' | 'receipt';
  currency: string;
  subtotal: number;
  tax: number;
  total: number;
  period_start: string | null;
  period_end: string | null;
  paid_at: string;
  seller: { legalNameTh?: string; legalNameEn?: string; addressTh?: string; addressEn?: string; taxId?: string; branch?: string };
  buyer: { name?: string; address?: string | null; tax_id?: string | null; branch?: string | null; email?: string | null };
  lines: Array<{ description: string; quantity: number; amount: number }>;
  hosted_invoice_url: string | null;
}
