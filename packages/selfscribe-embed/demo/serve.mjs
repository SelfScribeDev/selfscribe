#!/usr/bin/env node
// A static server for the demo page, with no dependencies: serves packages/selfscribe-embed, so
// the page reaches ../dist as a web host or a CDN would serve it (.wasm as application/wasm).
//
//   node demo/serve.mjs [--port 5179] [--host 127.0.0.1]

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const PORT = Number(option('port', process.env.PORT ?? '5179'));
const HOST = option('host', '127.0.0.1');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.self': 'text/plain; charset=utf-8',
  '.flow': 'text/plain; charset=utf-8',
  '.tex': 'text/plain; charset=utf-8',
};

function send(res, code, text) {
  res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
  if (url.pathname === '/' || url.pathname === '/demo' || url.pathname === '/demo/') {
    res.writeHead(302, { location: '/demo/index.html' });
    return res.end();
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, 'bad path');
  }
  const file = resolve(join(ROOT, pathname));
  const rel = relative(ROOT, file);
  if (rel.startsWith('..') || rel.includes(`..${sep}`)) return send(res, 403, 'forbidden');
  try {
    const info = await stat(file);
    if (!info.isFile()) return send(res, 404, 'not found');
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': info.size, 'cache-control': 'no-store' });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch {
    send(res, 404, `not found: ${pathname}`);
  }
});

server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `port ${PORT} is in use; try --port <n>` : err.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`selfscribe-embed demo: http://${HOST}:${PORT}/demo/index.html`);
});
