/**
 * Local API server for development: serves /api/* from server/api.ts on http://localhost:8788, with
 * configuration from .env. `npm run site` proxies /api to it, so the console works like in production.
 *
 *   npm run api:dev
 *
 * Stripe webhooks locally:  stripe listen --forward-to localhost:8788/api/stripe/webhook
 */
import { createServer } from 'node:http';
import { handle } from '../server/api';
import { makeDeps } from '../server/deps';
import type { Env } from '../server/env';
import { loadDotEnv } from './dotenv';

const env = { SITE_URL: 'http://localhost:5180', ...loadDotEnv(), ...process.env } as unknown as Env;
const deps = makeDeps(env);
const PORT = Number(process.env.API_PORT ?? 8788);

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
  });
  const r = await handle(request, deps);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`SendSure API on http://127.0.0.1:${PORT}/api/health (loopback only, Stripe test mode only)`));
