// Build smoke test over apps/site/dist (run `node scripts/build.ts` first; `pnpm test` does):
// every expected page exists, every internal link and asset resolves (relative URLs only),
// and every live example parses without error diagnostics unless it illustrates an error.

import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { before, describe, test } from 'node:test';
import { init, parse, type Diagnostic } from 'selfscribe/node';
import { PAGES } from '../src/build/pages.ts';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual, TEMPLATE_INFO, templateDocument } from '../src/shared/examples.ts';
import { type LiveKind, liveKind, liveSource } from '../src/shared/live.ts';
import { TUTORIALS, textAt } from 'selfscribe/tutorials';

const site = new URL('../', import.meta.url);
const dist = new URL('dist/', site);
const repo = new URL('../../', site);

function unescapeHtml(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

async function exists(u: URL): Promise<boolean> {
  try {
    return (await stat(u)).isFile();
  } catch {
    return false;
  }
}

async function listFiles(dir: URL, prefix = ''): Promise<string[]> {
  const out: string[] = [];
  for (const name of await readdir(dir)) {
    const u = new URL(name, dir);
    if ((await stat(u)).isDirectory()) out.push(...(await listFiles(new URL(`${name}/`, dir), `${prefix}${name}/`)));
    else out.push(prefix + name);
  }
  return out;
}

interface Example {
  page: string;
  id: string;
  kind: LiveKind;
  code: string;
  expectErrors: string | null;
}

/** Live code blocks in a built page: `<figure class="codeblock" data-live=..>...<pre><code>..</code></pre>`. */
function examplesIn(page: string, html: string): Example[] {
  const out: Example[] = [];
  const re = /<figure class="codeblock"([^>]*)>([\s\S]*?)<\/figure>/g;
  for (const m of html.matchAll(re)) {
    const attrs = m[1] ?? '';
    const kind = /data-live="(document|rules)"/.exec(attrs)?.[1] as LiveKind | undefined;
    if (!kind) continue;
    const id = /data-example="([^"]+)"/.exec(attrs)?.[1] ?? '';
    const expect = /data-expect-errors="([^"]*)"/.exec(attrs)?.[1];
    // Code blocks are coloured at build time (D84): the text is the code without the token spans.
    const coloured = /<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/.exec(m[2] ?? '')?.[1];
    assert.ok(coloured !== undefined, `${page} ${id}: no code`);
    const code = coloured.replace(/<\/?span[^>]*>/g, '');
    out.push({ page, id, kind, code: unescapeHtml(code), expectErrors: expect === undefined ? null : unescapeHtml(expect) });
  }
  return out;
}

/** What the browser's editor starts with for an example (see live-block.ts). */
function editorText(ex: Example): string {
  if (ex.id.startsWith('templates-')) {
    const t = TEMPLATE_INFO[Number(ex.id.slice('templates-'.length)) - 1];
    assert.ok(t, `no template for ${ex.id}`);
    return templateDocument(ex.code, t.sample);
  }
  return liveSource(ex.code, ex.kind);
}

const pages = new Map<string, string>();

describe('site build', () => {
  before(async () => {
    await init();
    for (const f of await readdir(dist)) if (f.endsWith('.html')) pages.set(f, await readFile(new URL(f, dist), 'utf8'));
  });

  test('every expected page exists', async () => {
    for (const p of PAGES) {
      assert.ok(await exists(new URL(p.file, dist)), `missing ${p.file}`);
      const html = pages.get(p.file) ?? '';
      assert.match(html, /<title>[^<]+<\/title>/, `${p.file} has a title`);
    }
    // The site's pages, plus one page per example and rulebook.
    assert.equal([...pages.keys()].filter((f) => !/^(example|rulebook)-/.test(f)).length, PAGES.length, 'no unexpected pages');
    const assets = await listFiles(new URL('assets/', dist));
    assert.ok(assets.some((a) => a.endsWith('.wasm')), 'the engine is bundled');
    assert.ok(assets.some((a) => /^worker-script-.*\.js$/.test(a)), 'the engine worker is bundled');
  });

  test('no broken internal links, relative URLs only', async () => {
    let checked = 0;
    for (const [file, html] of pages) {
      // Links inside declarative shadow roots count too; they are plain markup. The rendered
      // documents (the examples page, the dictionary's samples) are the exception: their links
      // belong to the documents (a wiki page links to other wiki pages), so they are not site links.
      const own = html.replace(/<div class="preview-host"><template shadowrootmode="open">[\s\S]*?<\/template><\/div>/g, '');
      // Markup quoted in code (`<a href="#fn-KEY">` in a decision) is text, not a link.
      const links = own.replace(/<code[^>]*>[\s\S]*?<\/code>/g, '');
      for (const m of links.matchAll(/\s(href|src)="([^"]*)"/g)) {
        const url = unescapeHtml(m[2] ?? '');
        if (/^(https?:|mailto:|tel:|data:)/i.test(url)) continue;
        assert.ok(!url.startsWith('/'), `${file}: absolute path ${url}`);
        const [path = '', frag] = url.split('#', 2);
        // Guide pages link to each other as `./page.html#anchor`; pages are keyed by bare name.
        const target = path === '' ? file : path.replace(/^\.\//, '');
        const targetUrl = new URL(target, dist);
        assert.ok(targetUrl.href.startsWith(dist.href), `${file}: ${url} leaves the site`);
        assert.ok(await exists(targetUrl), `${file}: broken link ${url}`);
        if (frag && !frag.startsWith('s=') && target.endsWith('.html')) {
          const other = pages.get(target) ?? '';
          assert.ok(other.includes(`id="${frag}"`), `${file}: ${url} points to a missing anchor`);
        }
        checked++;
      }
    }
    assert.ok(checked > 100, `checked ${checked} links`);
    // Bundled code finds its worker and WASM relative to itself (import.meta.url).
    for (const a of await listFiles(new URL('assets/', dist))) {
      if (!a.endsWith('.js')) continue;
      const js = await readFile(new URL(`assets/${a}`, dist), 'utf8');
      assert.ok(!/["'`]\/assets\//.test(js), `${a} uses an absolute asset path`);
    }
  });

  test('every spec code block that is a Selfscribe document is live, the rest static', async () => {
    for (const p of PAGES.filter((x) => x.kind === 'markdown')) {
      let expected = 0;
      for (const s of p.sources) {
        const md = await readFile(new URL(s, repo), 'utf8');
        // A fence of three or more backticks, closed by one as long (D127: four hold examples with fences).
        for (const m of md.matchAll(/^(`{3,})[^\n]*\n([\s\S]*?)^\1\s*$/gm)) if (liveKind(m[2] ?? '')) expected++;
      }
      const html = pages.get(p.file) ?? '';
      assert.equal(examplesIn(p.file, html).length, expected, `${p.file}: live examples`);
      const blocks = [...html.matchAll(/<figure class="codeblock"/g)].length;
      const tryButtons = [...html.matchAll(/class="cb-btn cb-try"/g)].length;
      assert.equal(tryButtons, expected, `${p.file}: one Try it per live example`);
      assert.ok(blocks >= expected);
    }
    // The spec's Selfscribe examples: 01 §1, 02 §1, §4, §5 and §8, 04 §5, §6 and §7, 05 §1, §3
    // and §5.
    const spec = PAGES.filter((p) => p.sources.some((s) => s.startsWith('spec/0')));
    const total = spec.reduce((n, p) => n + examplesIn(p.file, pages.get(p.file) ?? '').length, 0);
    assert.equal(total, 11);
  });

  test('every live example parses without errors unless it illustrates one', () => {
    const all: Example[] = [];
    for (const [file, html] of pages) all.push(...examplesIn(file, html));
    assert.ok(all.length >= 14, `${all.length} live examples`);
    for (const ex of all) {
      const doc = parse(editorText(ex), { path: EXAMPLE_PATH, resolver: resolveVirtual, vars: { ...EXAMPLE_VARS } });
      const errors = doc.diagnostics.filter((d: Diagnostic) => d.severity === 'error');
      doc.free();
      const where = `${ex.page} ${ex.id}`;
      if (ex.expectErrors) assert.ok(errors.length > 0, `${where} is marked as showing an error but has none`);
      else assert.deepEqual(errors.map((d) => `${d.line}:${d.col} ${d.message}`), [], `${where} has errors`);
    }
  });

  test('the front page has a card and a panel per tour, each drawn as the document it ends with', () => {
    const front = pages.get('index.html') ?? '';
    const cards = [...front.matchAll(/<button type="button" role="tab" class="tour-card[^"]*"[^>]*data-demo="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(cards, TUTORIALS.map((t) => t.id));
    for (const t of TUTORIALS) {
      const at = front.indexOf(`id="demo-${t.id}"`);
      const panel = /<div class="demo-src" data-source="([^"]*)"/.exec(front.slice(Math.max(0, at)));
      assert.ok(at >= 0, `${t.id}: a panel`);
      assert.ok(panel, `${t.id}: a panel`);
      assert.equal(unescapeHtml(panel[1] ?? ''), textAt(t, t.steps.length), `${t.id}: its finished text`);
    }
    // Drawn at build time: the first tour's list, with its progress, before any script runs.
    assert.match(front, /<span class="self-progress-count">3 of 5<\/span>/);
    // The data views, the chart, the diagram and the poll leave markers for the browser to draw.
    for (const name of ['view', 'chart', 'flow', 'poll', 'until']) assert.match(front, new RegExp(`data-self-plugin="${name}"`), name);
    assert.match(front, /class="tour-card tour-card-boss"/);
  });

  test('pages are rendered by the engine, with spec content intact', () => {
    const rules = pages.get('02-rules.html') ?? '';
    assert.match(rules, /<h1>02 The rule language<\/h1>/);
    assert.match(rules, /<table>/);
    assert.match(rules, /id="s5"/, 'numbered sections get sN anchors');
    const decisions = pages.get('decisions.html') ?? '';
    assert.match(decisions, /id="d69"/, 'decisions get dN anchors');
    const templates = pages.get('templates.html') ?? '';
    assert.equal([...templates.matchAll(/shadowrootmode="open"/g)].length, TEMPLATE_INFO.length, 'one rendered sample per template');
    assert.match(templates, /class="critical/, 'comments sample rendered with its rules');
    const playground = pages.get('playground.html') ?? '';
    const data = /<script type="application\/json" id="pg-templates">([\s\S]*?)<\/script>/.exec(playground)?.[1] ?? '[]';
    const list = JSON.parse(data) as { name: string }[];
    assert.deepEqual(list.map((t) => t.name), ['start', 'markdown', 'bbcode', 'comments', 'form', 'plain', 'workbook']);
  });

  test('the top bar folds its least-used links before it runs out of room, and they stay in the page list', async () => {
    const guide = pages.get('guide-getting-started.html') ?? '';
    const bar = /<header class="topbar">([\s\S]*?)<\/header>/.exec(guide)?.[1] ?? '';
    const sidebar = /<nav class="sidebar"[\s\S]*?<\/nav>/.exec(guide)?.[0] ?? '';
    assert.match(bar, /<a href="read\.html">Read<\/a>/, 'Read is in the bar');
    const folded = [...bar.matchAll(/<a [^>]*href="([^"]+)"[^>]*data-fold="(\d)"/g)].map((m) => ({ href: m[1] ?? '', level: m[2] ?? '' }));
    assert.deepEqual(folded.map((f) => f.href).sort(), ['01-kernel.html', 'dictionary.html', 'pricing.html']);
    for (const f of folded) assert.match(sidebar, new RegExp(`href="${f.href.replace('.', '\\.')}"`), `${f.href} stays in the page list`);
    // Each level is hidden by a media query wider than the menu's (860px), the first fold widest.
    const css = await readFile(new URL('src/styles/site.css', site), 'utf8');
    const widthOf = (level: string): number => {
      const m = new RegExp(`@media \\(max-width: (\\d+)px\\) \\{[^@]*?\\.topbar \\[data-fold="${level}"\\] \\{ display: none; \\}`).exec(css);
      assert.ok(m, `site.css hides data-fold="${level}"`);
      return Number(m[1]);
    };
    const [one, two] = [widthOf('1'), widthOf('2')];
    assert.ok(one > two && two > 860, `folds at ${one}px and ${two}px, before the menu at 860px`);
  });
});
