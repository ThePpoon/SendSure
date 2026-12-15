/**
 * One-origin production server for public test runs (scripts/public-test.sh). Listens on 127.0.0.1 only; a
 * Cloudflare quick tunnel is the only thing that reaches it from outside.
 *
 *   /api/*                 the SendSure API (server/api.ts), exactly as the Cloudflare Pages Function serves it
 *   /auth/v1/*, /rest/v1/* a narrow same-origin proxy to local Supabase, because the console's browser code
 *                          (supabase-js) talks to Supabase directly. Nothing else of Supabase is reachable:
 *                          no Studio, Postgres, storage, realtime, functions or /auth/v1/admin.
 *   everything else        the pre-rendered site (site/dist), with the headers from its _headers file
 *
 * Env: PUBLIC_URL (https://….trycloudflare.com, required), PORT (default 8790), SITE_DIR, plus .env.
 * Stripe stays in test mode: assertStripeTestMode() runs when the API's dependencies are built.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { handle } from '../server/api';
import { makeDeps } from '../server/deps';
import type { Env } from '../server/env';
import { loadDotEnv } from './dotenv';

const PUBLIC_URL = (process.env.PUBLIC_URL ?? '').replace(/\/+$/, '');
if (!/^https:\/\/[a-z0-9.-]+$/.test(PUBLIC_URL)) throw new Error('PUBLIC_URL must be the https origin of the tunnel, no path');
const PORT = Number(process.env.PORT ?? 8790);
const SITE_DIR = resolve(process.env.SITE_DIR ?? 'site/dist');
const MAX_BODY = 2_000_000;

const env = { ...loadDotEnv(), ...process.env, SITE_URL: PUBLIC_URL } as unknown as Env;
const deps = makeDeps(env); // throws on a live Stripe key
const SUPABASE = env.SUPABASE_URL.replace(/\/+$/, '');

// ------------------------------------------------------------------ headers from site/dist/_headers
type Rule = { re: RegExp; headers: Array<[string, string]> };
function parseHeaders(file: string): Rule[] {
  if (!existsSync(file)) return [];
  const rules: Rule[] = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const re = new RegExp('^' + line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      rules.push({ re, headers: [] });
    } else {
      const i = line.indexOf(':');
      if (i > 0 && rules.length) rules[rules.length - 1]!.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  return rules;
}
const RULES = parseHeaders(join(SITE_DIR, '_headers'));
const headersFor = (path: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const r of RULES) if (r.re.test(path)) for (const [k, v] of r.headers) out[k] = v;
  out['X-Robots-Tag'] = 'noindex'; // a test server: never to be indexed
  return out;
};

// ------------------------------------------------------------------ helpers
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json',
};

async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > MAX_BODY) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks);
}

function send(res: ServerResponse, status: number, headers: Record<string, string>, body?: Buffer | string) {
  res.writeHead(status, headers);
  res.end(body);
}

/** Only these Supabase paths are reachable from outside; the admin API is never one of them. */
const proxyAllowed = (p: string) => (p.startsWith('/auth/v1/') || p.startsWith('/rest/v1/')) && !p.startsWith('/auth/v1/admin');

async function proxy(req: IncomingMessage, res: ServerResponse, body: Buffer | undefined) {
  const h = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string' && !['host', 'connection', 'content-length', 'cookie', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'cf-connecting-ip'].includes(k)) h.set(k, v);
  }
  const r = await fetch(`${SUPABASE}${req.url}`, { method: req.method, headers: h, body, redirect: 'manual' });
  const out: Record<string, string> = {};
  r.headers.forEach((v, k) => {
    if (!['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'set-cookie'].includes(k)) out[k] = v;
  });
  out['cache-control'] = 'no-store';
  send(res, r.status, out, Buffer.from(await r.arrayBuffer()));
}

async function api(req: IncomingMessage, res: ServerResponse, body: Buffer | undefined) {
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  // The request URL carries the public origin, so the API's same-origin check sees what the browser sees.
  const r = await handle(new Request(`${PUBLIC_URL}${req.url}`, { method: req.method, headers, body }), deps);
  const out = Object.fromEntries(r.headers);
  Object.assign(out, headersFor(new URL(req.url ?? '/', 'http://x').pathname));
  send(res, r.status, out, Buffer.from(await r.arrayBuffer()));
}

function staticFile(path: string): { file: string; status: number } | { redirect: string } {
  let p: string;
  try {
    p = decodeURIComponent(path);
  } catch {
    return { file: join(SITE_DIR, '404.html'), status: 404 };
  }
  const file = normalize(join(SITE_DIR, p));
  if (file !== SITE_DIR && !file.startsWith(SITE_DIR + '/')) return { file: join(SITE_DIR, '404.html'), status: 404 };
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!p.endsWith('/')) return { redirect: p + '/' };
    const index = join(file, 'index.html');
    if (existsSync(index)) return { file: index, status: 200 };
  } else if (existsSync(file)) {
    return { file, status: 200 };
  }
  return { file: join(SITE_DIR, '404.html'), status: 404 };
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://x');
    const path = url.pathname;
    const body = await readBody(req);
    if (path.startsWith('/api/')) return await api(req, res, body);
    if (path.startsWith('/auth/') || path.startsWith('/rest/')) {
      if (!proxyAllowed(path)) return send(res, 404, { 'content-type': 'text/plain' }, 'not found');
      return await proxy(req, res, body);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { allow: 'GET, HEAD' }, 'method not allowed');
    const hit = staticFile(path);
    if ('redirect' in hit) return send(res, 301, { location: hit.redirect + url.search }, '');
    const h: Record<string, string> = { 'content-type': TYPES[extname(hit.file)] ?? 'application/octet-stream', ...headersFor(path) };
    send(res, hit.status, h, req.method === 'HEAD' ? undefined : readFileSync(hit.file));
  } catch (e) {
    const status = (e as { status?: number }).status ?? 500;
    console.error(`[public] ${req.method} ${(req.url ?? '').split('?')[0]}: ${(e as Error).message}`); // never the body or query
    if (!res.headersSent) send(res, status, { 'content-type': 'text/plain' }, status === 413 ? 'too large' : 'server error');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`SendSure public-test server on http://127.0.0.1:${PORT} → ${PUBLIC_URL} (Stripe test mode only)`));
