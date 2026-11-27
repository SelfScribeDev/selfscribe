// A static server for checking dist/ locally. Never publishes anything.
// Usage: node scripts/preview.ts [--port 5191] [--base /some/subpath/]
// With --base the site is served only under that path (the root redirects there), which
// proves every URL in the site is relative.

import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';

const args = process.argv.slice(2);
const arg = (name: string, fallback: string): string => {
  const i = args.indexOf(name);
  return i >= 0 ? (args[i + 1] ?? fallback) : fallback;
};
const port = Number(arg('--port', process.env['PORT'] ?? '5191'));
let base = arg('--base', '/');
if (!base.startsWith('/')) base = `/${base}`;
if (!base.endsWith('/')) base = `${base}/`;

const dist = new URL('../dist/', import.meta.url);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

function typeOf(path: string): string {
  const dot = path.lastIndexOf('.');
  return TYPES[dot >= 0 ? path.slice(dot) : ''] ?? 'application/octet-stream';
}

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let path = decodeURIComponent(url.pathname);
    if (!path.startsWith(base)) {
      res.statusCode = 302;
      res.setHeader('Location', base);
      res.end();
      return;
    }
    path = path.slice(base.length);
    if (path === '' || path.endsWith('/')) path += 'index.html';
    if (path.split('/').some((seg) => seg === '..' || seg.startsWith('.'))) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    try {
      const file = new URL(path, dist);
      if (!(await stat(file)).isFile()) throw new Error('not a file');
      const body = await readFile(file);
      res.statusCode = 200;
      res.setHeader('Content-Type', typeOf(path));
      res.setHeader('Cache-Control', 'no-cache');
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('not found');
    }
  })();
});

server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `port ${port} is in use` : err);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  console.log(`site preview: http://localhost:${port}${base} (serving apps/site/dist)`);
});
