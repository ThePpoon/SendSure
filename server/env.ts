/**
 * Server configuration. On Cloudflare Pages these are project environment variables / secrets; locally
 * they come from .dev.vars (wrangler) or .env. Never sent to the browser.
 */
export interface Env {
  /** Public origin of the site, no trailing slash: links in emails, Stripe return URLs. */
  SITE_URL: string;

  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** HMAC key for contact-form tokens. Its own random value, not shared with any other secret. */
  CONTACT_FORM_SECRET: string;

  /** Must be a test key (sk_test_…) unless ALLOW_LIVE_PAYMENTS is "true". */
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  STRIPE_PRICE_TEAM_MONTHLY: string;
  STRIPE_PRICE_TEAM_YEARLY: string;
  /** Exclusive 7% VAT tax rate (txr_…); set only once the seller is VAT-registered. */
  STRIPE_TAX_RATE_ID?: string;
  ALLOW_LIVE_PAYMENTS?: string;

  /** Transactional email. Without a key, emails are logged (subject and recipient only) instead of sent. */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  /** Where demo requests are announced. */
  SALES_INBOX?: string;

  /** Shared secret for the scheduled "expiring soon" job. */
  CRON_SECRET?: string;

  /** Origins allowed to call /api/ext/*: the extension's chrome-extension://<id>, comma-separated. Empty: none. */
  EXTENSION_ORIGINS?: string;

  /** Ed25519 private key (PKCS#8, base64) that signs licences, and its key id. */
  LICENSE_SIGNING_KEY?: string;
  LICENSE_KEY_ID?: string;
}

export function requireEnv(env: Partial<Env>, keys: Array<keyof Env>): void {
  const missing = keys.filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing server configuration: ${missing.join(', ')}`);
}

/** Refuse live Stripe keys unless explicitly allowed: development and review use test mode only. */
export function assertStripeTestMode(env: Pick<Env, 'STRIPE_SECRET_KEY' | 'ALLOW_LIVE_PAYMENTS'>): void {
  const key = env.STRIPE_SECRET_KEY ?? '';
  if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_') && env.ALLOW_LIVE_PAYMENTS !== 'true') {
    throw new Error('Refusing to use a live Stripe key. Use a test key (sk_test_…), or set ALLOW_LIVE_PAYMENTS=true when going live.');
  }
}
