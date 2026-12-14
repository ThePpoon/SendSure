/**
 * Creates (or updates) the "SendSure Team" product and its two per-seat prices in Stripe, from the prices in
 * site/config.ts, and writes STRIPE_PRICE_TEAM_MONTHLY / STRIPE_PRICE_TEAM_YEARLY into .env.
 *
 *   npm run stripe:setup
 *
 * Safe to run again: the product is found by its metadata, prices by lookup key. Stripe prices can't be
 * edited, so a changed amount creates a new price, moves the lookup key to it and archives the old one
 * (existing subscriptions keep their old price until changed). Test mode only unless ALLOW_LIVE_PAYMENTS=true.
 * Prints IDs only, never keys.
 */
import { SITE } from '../site/config';
import { assertStripeTestMode } from '../server/env';
import { Stripe } from '../server/stripe';
import { loadDotEnv, setDotEnv } from './dotenv';

const env = { ...loadDotEnv(), ...process.env } as Record<string, string | undefined>;
if (!env.STRIPE_SECRET_KEY?.startsWith('sk_')) throw new Error('STRIPE_SECRET_KEY is not set in .env');
assertStripeTestMode(env as never);
const mode = env.STRIPE_SECRET_KEY.startsWith('sk_test_') ? 'test' : 'LIVE';

const monthly = Number(SITE.pricing.teamMonthly);
const yearlyPerMonth = Number(SITE.pricing.teamYearly);
if (!(monthly > 0) || !(yearlyPerMonth > 0)) throw new Error('Set SITE.pricing.teamMonthly and teamYearly in site/config.ts to numbers first');

const stripe = new Stripe(env.STRIPE_SECRET_KEY);
type Product = { id: string; name: string };
type Price = { id: string; unit_amount: number; currency: string; product: string; recurring: { interval: string } | null; lookup_key: string | null };

// A plain list, not /products/search: search lags behind newly created products, so a quick re-run would duplicate.
const listed = await stripe.request<{ data: Array<Product & { metadata: Record<string, string> }> }>('GET', '/products', { active: true, limit: 100 });
let product: Product | undefined = listed.data.find((p) => p.metadata.sendsure === 'team');
if (!product) {
  product = await stripe.request<Product>('POST', '/products', {
    name: 'SendSure Team',
    description: 'SendSure Team plan, per user',
    metadata: { sendsure: 'team' },
    tax_code: 'txcd_10103001', // SaaS, business use
  });
  console.log(`created product ${product.id}`);
} else console.log(`product ${product.id} exists`);

async function ensurePrice(lookup: string, interval: 'month' | 'year', amountSatang: number, nickname: string) {
  const { data } = await stripe.request<{ data: Price[] }>('GET', '/prices', { lookup_keys: [lookup], active: true });
  const cur = data[0];
  if (cur && cur.unit_amount === amountSatang && cur.currency === 'thb' && cur.recurring?.interval === interval && cur.product === product.id) {
    console.log(`${lookup}: ${cur.id} up to date (฿${amountSatang / 100}/${interval})`);
    return cur.id;
  }
  const p = await stripe.request<Price>('POST', '/prices', {
    product: product.id,
    currency: 'thb',
    unit_amount: amountSatang,
    recurring: { interval },
    nickname,
    lookup_key: lookup,
    transfer_lookup_key: true,
    tax_behavior: SITE.seller.vatRegistered ? 'inclusive' : 'unspecified',
  });
  if (cur) await stripe.request('POST', `/prices/${cur.id}`, { active: false });
  console.log(`${lookup}: created ${p.id} (฿${amountSatang / 100}/${interval})${cur ? `, archived ${cur.id}` : ''}`);
  return p.id;
}

const m = await ensurePrice('sendsure_team_monthly', 'month', Math.round(monthly * 100), 'Team, monthly');
const y = await ensurePrice('sendsure_team_yearly', 'year', Math.round(yearlyPerMonth * 12 * 100), 'Team, yearly');
setDotEnv({ STRIPE_PRICE_TEAM_MONTHLY: m, STRIPE_PRICE_TEAM_YEARLY: y });
console.log(`.env updated (${mode} mode). Restart npm run api:dev to use them.`);
