/**
 * Runs the daily job once against the local API (or API_BASE): renewal/expiry notices and stats retention.
 * In production a GitHub Actions schedule calls it (.github/workflows/daily-jobs.yml).
 *
 *   npm run cron:daily
 */
import { loadDotEnv } from './dotenv';

const env = { ...loadDotEnv(), ...process.env };
const base = env.API_BASE ?? 'http://localhost:8788';
if (!env.CRON_SECRET) throw new Error('CRON_SECRET is not set in .env');
const r = await fetch(`${base}/api/cron/daily`, { method: 'POST', headers: { authorization: `Bearer ${env.CRON_SECRET}` } });
console.log(r.status, await r.text());
if (!r.ok) process.exit(1);
