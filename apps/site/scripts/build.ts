// Builds the static site into apps/site/dist/:
//   1. Vite bundles the client (docs.ts, playground.ts, the engine workers and the WASM).
//   2. Every Markdown source is rendered with Selfscribe itself (selfscribe/node, built-in
//      markdown rules) into pages; the templates page and the playground are generated.
// Usage: node scripts/build.ts [--quiet]

import { appendFile, copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { HIGHLIGHT_CSS } from 'selfscribe-plugins';
import { transformWithEsbuild, build as viteBuild } from 'vite';
import { playgroundBody, playgroundTemplates, templatesPage, type TemplateSource } from '../src/build/bodies.ts';
import { APP_URL, appPage, type Assets, docPage, homePage, readerPage, RELEASES_REPO, SOURCE_URL, widePage } from '../src/build/layout.ts';
import { readerBody } from '../src/build/reader.ts';
import { redirects } from '../src/build/release.ts';
import { downloadsBox, homeBody } from '../src/build/front.ts';
import { zipSync } from 'fflate';
import { fontBoxFont } from '../src/build/wonder.ts';
import { fontsBody } from '../src/build/fonts-page.ts';
import { DONATE_URL, donateBox, donateRedirects } from '../src/build/donate.ts';
import { slugify } from '../src/build/html.ts';
import { guideRedirects, PAGE_OF_SOURCE, PAGES } from '../src/build/pages.ts';
import { dictionaryPage } from '../src/build/dictionary.ts';
import { examplesPage } from '../src/build/examples-page.ts';
import { readExamples, readRulebooks } from '../src/build/examples.ts';
import { init, linkPages, type LiveExample, renderExample, renderMarkdownPage, type TocEntry } from '../src/build/render.ts';

const quiet = process.argv.includes('--quiet');
const log = (...a: unknown[]) => {
  if (!quiet) console.log(...a);
};

const site = new URL('../', import.meta.url);
const repo = new URL('../../', site);
const dist = new URL('dist/', site);

interface ManifestEntry {
  file: string;
  css?: string[];
  isEntry?: boolean;
}

async function bundleClient(): Promise<Assets> {
  await viteBuild({ configFile: fileURLToPath(new URL('vite.config.ts', site)), logLevel: quiet ? 'warn' : 'info' });
  const manifestUrl = new URL('.vite/manifest.json', dist);
  const manifest = JSON.parse(await readFile(manifestUrl, 'utf8')) as Record<string, ManifestEntry>;
  await rm(new URL('.vite/', dist), { recursive: true, force: true });
  const scripts: Record<string, string> = {};
  const css = new Set<string>();
  for (const [key, entry] of Object.entries(manifest)) {
    if (!entry.isEntry) continue;
    const name = /src\/client\/([a-z-]+)\.ts$/.exec(key)?.[1];
    if (name) scripts[name] = entry.file;
    for (const c of entry.css ?? []) css.add(c);
  }
  if (!scripts['docs'] || !scripts['playground']) throw new Error('vite manifest: missing docs or playground entry');
  // The loader of the AMD chunks (src/client/load.ts), inlined into every page's head.
  const load = await transformWithEsbuild(await readFile(new URL('src/client/load.ts', site), 'utf8'), 'load.ts', { minify: true, target: 'es2020' });
  return { scripts, css: [...css], loader: load.code.trim() };
}

async function copyStyles(): Promise<void> {
  await mkdir(new URL('assets/', dist), { recursive: true });
  for (const f of ['site.css', 'doc.css', 'reader.css', 'showcase.css']) await copyFile(new URL(`src/styles/${f}`, site), new URL(`assets/${f}`, dist));
  // Code highlighting (D84): the token colours, for the pages coloured at build time and the
  // examples the client plugin colours in their shadow roots.
  await appendFile(new URL('assets/doc.css', dist), `
/* Code highlighting (D84), from selfscribe-plugins. */
${HIGHLIGHT_CSS}`);
  // The site's faces (Proof Sheet and Quiet Studio), served from here: no font host.
  await mkdir(new URL('assets/fonts/', dist), { recursive: true });
  const faces: [string, string][] = [
    ['@fontsource-variable/newsreader/files/newsreader-latin-standard-normal.woff2', 'newsreader-normal.woff2'],
    ['@fontsource-variable/newsreader/files/newsreader-latin-standard-italic.woff2', 'newsreader-italic.woff2'],
    ['@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2', 'plex-mono-400.woff2'],
    ['@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2', 'plex-mono-600.woff2'],
    ['@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2', 'instrument-sans.woff2'],
  ];
  for (const [from, to] of faces) await copyFile(new URL(`node_modules/${from}`, site), new URL(`assets/fonts/${to}`, dist));
  // The font of the front page's text box, made from its rules (src/build/wonder.ts).
  await writeFile(new URL('assets/fonts/rules-font.woff2', dist), await fontBoxFont());
  // The same faces as data: URLs, for a page opened from disk, where a browser fetches no font
  // file (layout.ts links this stylesheet only there): site.css's @font-face rules, inlined.
  const siteCss = await readFile(new URL('src/styles/site.css', site), 'utf8');
  let inline = '/* The site\'s faces inlined, for pages opened from disk (layout.ts). Generated from site.css. */\n';
  for (const rule of siteCss.match(/@font-face\s*\{[^}]*\}/g) ?? []) {
    const file = /url\('fonts\/([\w.-]+)'\)/.exec(rule)?.[1];
    if (!file) continue;
    // readFile gives a Buffer (typed as its Uint8Array in src/node-shim.d.ts).
    const data = ((await readFile(new URL(`assets/fonts/${file}`, dist))) as unknown as { toString(encoding: 'base64'): string }).toString('base64');
    inline += `${rule.replace(/url\('fonts\/[\w.-]+'\)/, `url(data:font/woff2;base64,${data})`)}\n`;
  }
  await writeFile(new URL('assets/fonts-file.css', dist), inline);
  // The guide's pictures (docs/images/), which its pages show from assets/images/.
  await mkdir(new URL('assets/images/', dist), { recursive: true });
  for (const n of await readdir(new URL('docs/images/', repo))) await copyFile(new URL(`docs/images/${n}`, repo), new URL(`assets/images/${n}`, dist));
  // The drawing fonts (D287) for this site's documents, and all of them in one file to take away.
  const drawings = new URL('packages/selfscribe-font/assets/', repo);
  await mkdir(new URL('assets/draw/', dist), { recursive: true });
  const pack: Record<string, Uint8Array> = {};
  for (const n of ['draw.css', 'OFL.txt', ...(await readdir(new URL('draw/', drawings))).map((f) => `draw/${f}`)]) {
    pack[n] = await readFile(new URL(n, drawings));
    if (n !== 'OFL.txt') await copyFile(new URL(n, drawings), new URL(`assets/${n}`, dist));
  }
  await writeFile(new URL('assets/selfscribe-drawings.zip', dist), zipSync(pack, { level: 6, mtime: new Date('2026-01-01T00:00:00Z') }));
  // Document styles (D79): the stylesheet every host shares.
  await copyFile(new URL('templates/styles.css', repo), new URL('assets/styles.css', dist));
}

async function templateSources(): Promise<TemplateSource[]> {
  const dir = new URL('templates/', repo);
  const names = (await readdir(dir)).filter((n) => n.endsWith('.self')).sort();
  return Promise.all(names.map(async (n) => ({ name: n.slice(0, -5), source: await readFile(new URL(n, dir), 'utf8') })));
}

/** Largest decision number, for cross-links (D1..Dn). */
function maxDecision(text: string): number {
  let max = 0;
  for (const m of text.matchAll(/^### D(\d+)\./gm)) max = Math.max(max, Number(m[1]));
  return max;
}

async function sizeOf(dir: URL): Promise<{ files: number; bytes: number; gzip: number }> {
  let files = 0;
  let bytes = 0;
  let gzip = 0;
  for (const name of await readdir(dir)) {
    const u = new URL(name, dir);
    const s = await stat(u);
    if (s.isDirectory()) {
      const sub = await sizeOf(new URL(`${name}/`, dir));
      files += sub.files;
      bytes += sub.bytes;
      gzip += sub.gzip;
    } else {
      files++;
      bytes += s.size;
      gzip += gzipSync(await readFile(u), { level: 9 }).length;
    }
  }
  return { files, bytes, gzip };
}

async function main(): Promise<void> {
  await rm(dist, { recursive: true, force: true });
  const assets = await bundleClient();
  await init();
  await copyStyles();

  const decisions = await readFile(new URL('docs/01-DECISIONS.md', repo), 'utf8');
  const maxD = maxDecision(decisions);
  const templates = await templateSources();
  const examples: LiveExample[] = [];
  let warnings = 0;
  let errors = 0;

  for (const page of PAGES) {
    let html: string;
    if (page.kind === 'home') {
      // The front page is built from its own sections, every document on it rendered here.
      html = homePage(page, homeBody(APP_URL, await readExamples(repo)), assets);
      log(`${page.file.padEnd(26)} front page`);
    } else if (page.kind === 'markdown' || page.kind === 'download' || page.kind === 'donate') {
      const texts = await Promise.all(page.sources.map(async (s) => linkPages(await readFile(new URL(s, repo), 'utf8'), s, PAGE_OF_SOURCE, SOURCE_URL)));
      // Several sources (conformance README + INDEX) make one page; the first h1 is the title.
      const bodies = texts.map((t, i) => renderMarkdownPage(t, page.sources[i] ?? page.id, `${page.id}${i === 0 ? '' : `-${i + 1}`}`));
      const first = bodies[0];
      if (!first) continue;
      let body = '';
      const toc: TocEntry[] = [];
      bodies.forEach((b, i) => {
        if (i === 0) {
          body += b.body;
        } else {
          // A later source is a part of the page: its own h1, styled as a part heading.
          const id = slugify(b.title);
          body += `\n<section class="part" id="${id}">\n${b.body}\n</section>`;
          toc.push({ level: 2, id, text: b.title });
        }
        toc.push(...b.toc);
        examples.push(...b.examples);
        for (const d of b.diagnostics) {
          if (d.severity === 'error') errors++;
          if (d.severity === 'warning') warnings++;
          log(`  ${d.severity} ${page.sources[i]}:${d.line}:${d.col} ${d.message}`);
        }
      });
      if (page.kind === 'download') {
        html = docPage(page, first.title, body.replace(/(<h1>[\s\S]*?<\/h1>)/, `$1\n${downloadsBox(RELEASES_REPO, APP_URL)}`), toc, assets, maxD);
      } else if (page.kind === 'donate') {
        // The button goes after the first paragraph, which says the app is free.
        if (!DONATE_URL) log('  note DONATE_URL is not set (src/build/donate.ts): the page says donations open soon');
        html = docPage(page, first.title, body.replace(/(<h1>[\s\S]*?<\/h1>\s*<p>[\s\S]*?<\/p>)/, `$1\n${donateBox(DONATE_URL)}`), toc, assets, maxD);
      } else {
        html = docPage(page, first.title, body, toc, assets, maxD);
      }
      log(`${page.file.padEnd(26)} ${String(bodies.reduce((n, b) => n + b.codeBlocks, 0)).padStart(3)} code blocks, ${bodies.reduce((n, b) => n + b.examples.length, 0)} live`);
    } else if (page.kind === 'templates') {
      const t = templatesPage(templates);
      examples.push(...t.examples);
      html = docPage(page, 'Templates', t.body, t.toc, assets, maxD);
      log(`${page.file.padEnd(26)} ${t.examples.length} templates, all live`);
    } else if (page.kind === 'dictionary') {
      const d = dictionaryPage();
      examples.push(...d.examples);
      html = docPage(page, 'Dictionary', d.body, d.toc, assets, maxD);
      log(`${page.file.padEnd(26)} ${d.count.entries} entries, ${d.count.examples} live examples`);
    } else if (page.kind === 'examples') {
      const ex = examplesPage(await readExamples(repo), await readRulebooks(repo));
      for (const { id, diagnostics } of ex.diagnostics) {
        for (const d of diagnostics) {
          if (d.severity === 'error') errors++;
          if (d.severity === 'warning') warnings++;
          log(`  ${d.severity} examples/${id}:${d.line}:${d.col} ${d.message}`);
        }
      }
      html = widePage(page, 'Examples', ex.body, assets, 'gallery');
      // A page per example: the document drawn full size beside its file.
      for (const p of ex.pages) {
        const def = { ...page, file: p.file, sources: [], description: `${p.title}: a Selfscribe document beside its source.` };
        await writeFile(new URL(p.file, dist), widePage(def, p.title, p.body, assets, 'example'));
      }
      log(`${page.file.padEnd(26)} ${ex.diagnostics.length} documents and rulebooks, rendered with plugins`);
    } else if (page.kind === 'fonts') {
      html = widePage(page, 'Fonts that draw', fontsBody(APP_URL), assets, 'fonts', 'fonts');
      log(`${page.file.padEnd(26)} drawings, and a font made from rules`);
    } else if (page.kind === 'reader') {
      html = readerPage(page, 'Read a document', readerBody(APP_URL, await readExamples(repo)), assets);
      log(`${page.file.padEnd(26)} reader`);
    } else {
      html = appPage(page, 'Playground', playgroundBody(playgroundTemplates(templates)), assets);
      log(`${page.file.padEnd(26)} playground`);
    }
    await writeFile(new URL(page.file, dist), html);
  }

  // The desktop apps' update address on this site leads to the latest release (release.ts), and
  // the pages the donate page took the place of lead to it (donate.ts).
  await writeFile(new URL('_redirects', dist), redirects() + donateRedirects() + guideRedirects());

  // Live examples must parse cleanly unless they illustrate an error (the smoke test checks
  // the built pages the same way; this is the early warning).
  for (const ex of examples) {
    const errs = renderExample(ex.source).diagnostics.filter((d) => d.severity === 'error');
    if (errs.length > 0 && !ex.expectErrors) {
      console.error(`live example ${ex.id} has errors: ${errs.map((d) => `${d.line}:${d.col} ${d.message}`).join('; ')}`);
      process.exitCode = 1;
    }
  }

  const size = await sizeOf(dist);
  log(
    `\n${PAGES.length} pages, ${examples.length} live examples, markdown diagnostics: ${errors} errors, ${warnings} warnings`,
  );
  log(`dist: ${size.files} files, ${(size.bytes / 1024).toFixed(1)} KB raw, ${(size.gzip / 1024).toFixed(1)} KB gzipped`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
