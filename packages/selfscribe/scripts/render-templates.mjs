// Phase 2 gate: renders every templates/*.self through the built npm package (dist/ + wasm/)
// in Node and prints one line per template. Compiles dist/ first (tsc); needs wasm/ from
// `pnpm --filter selfscribe build:wasm`. Exit code 1 if any template has an error diagnostic.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

const pkg = new URL('../', import.meta.url);
const templates = new URL('../../templates/', pkg);

if (!existsSync(new URL('wasm/selfscribe_wasm_bg.wasm', pkg))) {
  console.error('wasm/ is missing: run `pnpm --filter selfscribe build:wasm` first');
  process.exit(1);
}
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', 'tsconfig.build.json'], { cwd: pkg, stdio: 'inherit' });

const { init, parse, render_html, decorations } = await import(new URL('dist/node.js', pkg).href);
await init();

const utf8 = new TextDecoder('utf-8', { fatal: true });
const resolver = (key) => {
  if (key.includes('://') || key.split('/').includes('..')) return null; // D67
  try {
    return utf8.decode(readFileSync(new URL(key.split('/').map(encodeURIComponent).join('/'), templates)));
  } catch {
    return null;
  }
};

let failed = 0;
const names = readdirSync(templates)
  .filter((n) => n.endsWith('.self'))
  .sort();
for (const name of names) {
  const bytes = readFileSync(new URL(name, templates));
  const t0 = performance.now();
  const doc = parse(bytes, { path: name, resolver });
  const out = render_html(doc);
  const decos = decorations(doc);
  const ms = performance.now() - t0;
  const count = (sev) => doc.diagnostics.filter((d) => d.severity === sev).length;
  const errors = count('error');
  if (errors > 0) failed++;
  const title = doc.settings.title === null ? '-' : JSON.stringify(doc.settings.title);
  console.log(
    [
      name.padEnd(14),
      `${bytes.length} B`.padStart(8),
      `rules ${doc.rules.length}`.padEnd(9),
      `blocks ${out.blocks.length}`.padEnd(10),
      `html ${out.html.length} B`.padEnd(12),
      `css ${out.css.length} B`.padEnd(11),
      `decos ${decos.length}`.padEnd(10),
      `folds ${doc.folds.length}`.padEnd(8),
      `diag ${errors}e/${count('warning')}w/${count('info')}i`.padEnd(14),
      `${ms.toFixed(2)} ms`.padStart(9),
      `title ${title}`,
    ].join('  '),
  );
  for (const d of doc.diagnostics) {
    console.log(`    ${d.severity} ${d.file ? `${d.file}:` : ''}${d.line}:${d.col} ${d.message}`);
  }
  doc.free();
}
console.log(`${names.length} templates rendered through WASM, ${failed} with errors`);
process.exit(failed > 0 ? 1 : 0);
