// Local preview of dist/ (`npm start`). Production is Vercel, configured in vercel.json; this mirrors
// its clean URLs and the /oauth/client.json headers. Resend's CIMD fetch does not follow redirects,
// so /oauth/client.json must answer 200 directly.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('./dist/', import.meta.url));
const port = Number(process.env.PORT) || 3000;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml',
};

async function resolve(pathname) {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const base = join(dist, rel);
  if (!base.startsWith(dist.slice(0, -1))) return null;
  for (const candidate of [base, base + '.html', join(base, 'index.html')]) {
    try { if ((await stat(candidate)).isFile()) return candidate; } catch {}
  }
  return null;
}

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const file = await resolve(pathname);
  if (!file) {
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><title>404 · re:</title><body style="background:#0B0B0C;color:#F2F2F0;font-family:system-ui;padding:48px"><h1>404</h1><a href="/" style="color:#E8FF59">tryre.dev</a>');
  }
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const headers = { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
  if (pathname.startsWith('/oauth/')) headers['cache-control'] = 'public, max-age=300, must-revalidate';
  else if (type.startsWith('text/html')) headers['cache-control'] = 'public, max-age=0, must-revalidate';
  else headers['cache-control'] = 'public, max-age=3600';
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : await readFile(file));
}).listen(port, () => console.log(`re-web on http://localhost:${port}`));
