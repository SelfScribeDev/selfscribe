#!/usr/bin/env node
// Zero-dependency static server for the demo. Serves packages/selfscribe (so the page can
// reach ../dist, ../wasm and node_modules/{mermaid,katex}) with correct MIME types,
// including application/wasm for WebAssembly.instantiateStreaming.
//
//   node demo/serve.mjs [--port 5178] [--host 127.0.0.1]
//   then open http://127.0.0.1:5178/  (redirects to /demo/mermaid.html)

import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const PORT = Number(option("port", process.env.PORT ?? "5178"));
const HOST = option("host", "127.0.0.1");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".self": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".ts": "text/plain; charset=utf-8",
};

const server = createServer(async (req, res) => {
  res.on("finish", () => {
    if (res.statusCode >= 400) console.log(`${res.statusCode} ${req.method} ${req.url}`);
  });
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "method not allowed");
  if (url.pathname === "/" || url.pathname === "/demo" || url.pathname === "/demo/") {
    res.writeHead(302, { location: "/demo/mermaid.html" });
    return res.end();
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, "bad path");
  }
  const file = resolve(join(ROOT, pathname));
  const rel = relative(ROOT, file);
  if (rel.startsWith("..") || rel.includes(`..${sep}`) || resolve(ROOT, rel) !== file) return send(res, 403, "forbidden");
  try {
    const info = await stat(file); // follows pnpm's node_modules symlinks
    if (!info.isFile()) return send(res, 404, "not found");
    res.writeHead(200, {
      "content-type": MIME[extname(file).toLowerCase()] ?? "application/octet-stream",
      "content-length": info.size,
      "cache-control": "no-store",
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(file).on("error", () => res.destroy()).pipe(res);
  } catch {
    send(res, 404, `not found: ${pathname}`);
  }
});

function send(res, code, text) {
  res.writeHead(code, { "content-type": "text/plain; charset=utf-8" });
  res.end(text);
}

server.on("error", (err) => {
  console.error(err.code === "EADDRINUSE" ? `port ${PORT} is in use; try --port <n>` : err.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`selfscribe demo: http://${HOST}:${PORT}/demo/mermaid.html  (serving ${ROOT})`);
});
