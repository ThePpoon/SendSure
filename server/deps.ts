import type { Deps } from './billing';
import { SupabaseDb } from './db';
import { requireEnv, type Env } from './env';
import { Stripe } from './stripe';

/** Real dependencies from the environment (Cloudflare Pages or the local dev server). */
export function makeDeps(env: Env): Deps {
  requireEnv(env, ['SITE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'CONTACT_FORM_SECRET']);
  const f: typeof fetch = (...a) => fetch(...a);
  return { db: new SupabaseDb(env), stripe: new Stripe(env.STRIPE_SECRET_KEY ?? '', f), env, fetch: f, now: Date.now };
}
