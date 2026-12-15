import { readFileSync, statSync, existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * A static server for site/dist that applies site/public/_headers the way Cloudflare Pages does, so tests
 * see the real Content-Security-Policy. Optional `api` handles /api/* (and anything else the test mounts).
 */
const DIST = join(__dirname, '../../site/dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.pdf': 'application/pdf',
};

/** Parses `_headers`: blocks of a path pattern followed by indented "Name: value" lines. */
export function parseHeaders(text: string): Array<{ pattern: RegExp; headers: Array<[string, string]> }> {
  const blocks: Array<{ pattern: RegExp; headers: Array<[string, string]> }> = [];
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const re = line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      blocks.push({ pattern: new RegExp(`^${re}$`), headers: [] });
    } else {
      const i = line.indexOf(':');
      blocks.at(-1)?.headers.push([line.slice(0, i).trim(), line.slice(i + 1).trim()]);
    }
  }
  return blocks;
}

export type ApiHandler = (req: IncomingMessage, res: ServerResponse, body: Buffer) => Promise<boolean> | boolean;

export async function startSite(port: number, extra?: ApiHandler): Promise<Server> {
  const rules = parseHeaders(readFileSync(join(__dirname, '../../site/public/_headers'), 'utf8'));
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url ?? '/', 'http://x');
    if (extra && (await extra(req, res, body))) return;
    let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
    if (!file.startsWith(DIST)) return void res.writeHead(403).end();
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    let status = 200;
    if (!existsSync(file)) {
      file = join(DIST, '404.html');
      status = 404;
    }
    const headers: Record<string, string> = { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' };
    for (const r of rules) if (r.pattern.test(url.pathname)) for (const [k, v] of r.headers) headers[k.toLowerCase()] = v;
    res.writeHead(status, headers).end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(port, '127.0.0.1', ok));
  return server;
}
