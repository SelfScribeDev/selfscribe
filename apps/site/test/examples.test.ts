// The Examples gallery and the page of each example (v1.7), checked over apps/site/dist
// (`pnpm test` builds first): a card per showcase document and gallery rulebook, a page for
// each with its document rendered beside its file, the plugin markers each example needs,
// clean diagnostics, and the examples client entry that hydrates them.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { before, describe, test } from 'node:test';
import { init } from 'selfscribe/node';
import { CATEGORIES, FEATURED, FOR, KINDS, LEVELS, PLUGIN_NAMES, readExamples, readRulebooks, USES, type ExampleSource } from '../src/build/examples.ts';
import { renderSource } from '../src/build/render.ts';

const site = new URL('../', import.meta.url);
const repo = new URL('../../', site);
let html = '';
let examples: ExampleSource[] = [];
let rulebooks: ExampleSource[] = [];

/** The page of one example (`example-ID.html`, `rulebook-ID.html`), or `''`. */
function section(id: string, kind: 'example' | 'rulebook' = 'example'): string {
  const u = new URL(`dist/${kind}-${id}.html`, site);
  return existsSync(u) ? readFileSync(u, 'utf8') : '';
}

describe('examples page', () => {
  before(async () => {
    await init();
    html = await readFile(new URL('dist/examples.html', site), 'utf8');
    examples = await readExamples(repo);
    rulebooks = await readRulebooks(repo);
  });

  test('lists every example and rulebook from examples/, each rendered in its own shadow root', () => {
    assert.ok(examples.length >= 16, `${examples.length} examples`);
    assert.ok(rulebooks.length >= 12, `${rulebooks.length} rulebooks`);
    assert.equal(examples[0]?.id, 'tour');
    // A card per document, under its category, and per rulebook; the featured documents again,
    // first and larger. The name of each is the link to its page.
    const featured = FEATURED.filter((id) => examples.some((e) => e.id === id));
    assert.equal([...html.matchAll(/<article class="ex-card" data-category="[a-z]+"[^>]*>/g)].length, examples.length + rulebooks.length);
    assert.equal([...html.matchAll(/<article class="ex-card ex-card-big" data-category="[a-z]+"[^>]*>/g)].length, featured.length);
    assert.equal([...html.matchAll(/<a class="ex-card-open" href="(example|rulebook)-[a-z0-9-]+\.html">/g)].length, examples.length + rulebooks.length + featured.length);
    const from = html.indexOf('<section class="ex-group" data-group="featured"');
    const big = html.slice(from, html.indexOf('<section class="ex-group" data-group="', from + 1));
    assert.deepEqual([...big.matchAll(/class="ex-card-open" href="example-([a-z0-9-]+)\.html">/g)].map((m) => m[1]), featured);
    // The parts follow the categories' order, then the rulebooks.
    const parts = [...html.matchAll(/<section class="ex-group" data-group="([a-z]+)"/g)].map((m) => m[1]);
    const used = CATEGORIES.map((c) => c.id).filter((id) => examples.some((e) => e.category === id));
    assert.deepEqual(parts, ['featured', ...used, 'rulebook']);
    for (const [e, kind] of [...examples.map((x) => [x, 'example'] as const), ...rulebooks.map((x) => [x, 'rulebook'] as const)]) {
      const s = section(e.id, kind);
      assert.ok(s !== '', `a page for ${e.id}`);
      assert.match(s, /<div class="ex-rendered ex-page"><div class="preview-host"><template shadowrootmode="open">/, `${e.id} is drawn`);
      assert.match(s, /href="playground\.html#s=/, `${e.id} opens in the playground`);
      assert.match(s, /<div class="ex-source" id="source">/, `${e.id} shows its file`);
    }
    // A classic script that loads the AMD chunks (src/client/load.ts), so it also runs from disk.
    assert.match(html, /__ssMain\("assets\/examples-[^"]+\.js"\)<\/script>/, 'the examples entry hydrates the page');
    assert.ok(!html.includes('type="module"'), 'no module scripts');
  });

  test('a document style (set style, D79) wraps its preview in the styled page, with the shared stylesheet', async () => {
    const gazette = section('harbour-gazette');
    assert.match(gazette, /<link rel="stylesheet" href="assets\/styles\.css"><style>[\s\S]*?<\/style><div class="self-page self-s-newspaper"><div class="self-doc self-preview"><h1>The Ashcombe Herald<\/h1>/);
    assert.match(section('lab-report'), /<div class="self-page self-s-academic">/);
    // Documents without a style are a plain page of the shared stylesheet.
    assert.match(section('recipe'), /<div class="self-page"><div class="self-doc self-preview">/);
    const css = await readFile(new URL('dist/assets/styles.css', site), 'utf8');
    const want = await readFile(new URL('templates/styles.css', repo), 'utf8');
    assert.equal(css, want);
  });

  test('each example carries the markers of the plugins it uses', () => {
    const used = new Set<string>();
    for (const e of examples) {
      const s = section(e.id);
      for (const p of e.plugins) {
        used.add(p);
        // Engine targets and selector plugins show their own output instead of a marker (D84, D90-D92).
        const sign: Record<string, RegExp> = { highlight: /<pre><code lang="/, progress: /class="self-progress"/, glossary: /class="self-term/, emoji: /./, spoiler: /<details>|data-self-plugin="spoiler"/, numbered: /class="self-numbered / };
        const want = sign[p];
        if (want) assert.match(s, want, `${e.id}: ${p} output`);
        else assert.ok(s.includes(`data-self-plugin="${p}"`), `${e.id}: ${p} marker`);
      }
      assert.ok(!s.includes('self-unknown'), `${e.id}: no unknown targets`);
    }
    // A layout lays out several documents (D106); every example is one document.
    for (const p of PLUGIN_NAMES.filter((n) => n !== "layout" && n !== "grid")) assert.ok(used.has(p), `some example uses ${p}`);
  });

  test('every example and rulebook renders with no diagnostics', () => {
    for (const e of examples) {
      const r = renderSource(e.text, { path: `${e.id}.self`, plugins: PLUGIN_NAMES });
      assert.deepEqual(r.diagnostics.map((d) => `${d.severity} ${d.line}:${d.col} ${d.message}`), [], e.id);
    }
    for (const r of rulebooks) {
      const out = renderSource(r.text, { path: `lib:${r.id}`, plugins: PLUGIN_NAMES });
      assert.deepEqual(out.diagnostics.map((d) => `${d.severity} ${d.line}:${d.col} ${d.message}`), [], r.id);
    }
  });

  test('metadata comes from the files', () => {
    const tour = examples.find((e) => e.id === 'tour');
    assert.equal(tour?.title, 'How Selfscribe works');
    assert.equal(tour?.category, 'syntax');
    const dashboard = examples.find((e) => e.id === 'sales-dashboard');
    assert.deepEqual(dashboard?.plugins, ['view', 'chart', 'qr']);
    assert.deepEqual([dashboard?.kind, dashboard?.level, dashboard?.for, dashboard?.uses], ['document', 'advanced', ['work'], ['chart', 'totals', 'table']]);
    assert.equal(rulebooks.find((r) => r.id === 'screenplay')?.title, 'Screenplay');
  });

  test('every document has one kind and one level from the vocabulary, and at least one use', () => {
    for (const e of examples) {
      assert.ok(KINDS.includes(e.kind), `${e.id}: kind ${e.kind}`);
      assert.ok(LEVELS.includes(e.level), `${e.id}: level ${e.level}`);
      assert.ok(e.uses.length >= 1 && e.uses.length <= 4, `${e.id}: ${e.uses.length} uses`);
      for (const w of e.uses) assert.ok(USES.includes(w), `${e.id}: use ${w}`);
      for (const w of e.for) assert.ok(FOR.includes(w), `${e.id}: for ${w}`);
    }
    // The site reads the same words as the app.
    assert.deepEqual(examples.find((e) => e.id === 'ferry-talk')?.kind, 'slides');
  });

  test('a card says what the example is and uses, and carries its tags for the filters', () => {
    const card = (id: string): string => {
      const at = html.indexOf(`href="example-${id}.html"`, html.indexOf('data-group="money"'));
      return html.slice(html.lastIndexOf('<article', at), html.indexOf('</article>', at));
    };
    const budget = card('budget');
    assert.match(budget, /^<article class="ex-card" data-category="money" data-kind="interactive" data-level="simple" data-words="totals\|chart\|table\|home">/);
    // One quiet line of what it is and uses: no pills, no icons.
    assert.match(budget, /<p class="ex-card-about">Interactive · Totals, chart, table<\/p>/);
    const words = budget.slice(budget.indexOf('class="ex-card-title"'));
    assert.ok(!/ex-chip|<svg/.test(words), 'no chips or icons');
    // A rulebook card shows the line that uses it, and no tags.
    assert.match(html, /<article class="ex-card" data-category="rulebook">/);
    assert.match(html, /<p class="ex-card-about"><code>use screenplay<\/code><\/p>/);
  });

  test('one row of filters: the categories, and one menu of kinds, levels, uses and who it is for', () => {
    const row = html.slice(html.indexOf('<div class="ex-bar">'), html.indexOf('<div class="ex-shelf">'));
    const tabs = [...row.matchAll(/class="ex-filter" data-filter="([a-z]+)" aria-pressed="(true|false)">([^<]+)<\/button>/g)].map((m) => m[1]);
    assert.deepEqual(tabs, ['all', ...CATEGORIES.map((c) => c.id).filter((id) => examples.some((e) => e.category === id)), 'rulebook']);
    assert.ok(!row.includes('ex-count'), 'no counts on the tabs');
    const groups = [...row.matchAll(/<optgroup label="([A-Za-z]+)">/g)].map((m) => m[1]);
    assert.deepEqual(groups, ['Kind', 'Level', 'Uses', 'For']);
    for (const k of KINDS.filter((x) => examples.some((e) => e.kind === x))) {
      assert.ok(row.includes(`<option value="kind:${k}" data-label="${k.charAt(0).toUpperCase()}${k.slice(1)}">`), `kind ${k}`);
    }
    for (const l of LEVELS) assert.ok(row.includes(`value="level:${l}"`), `level ${l}`);
    const chart = examples.filter((e) => e.uses.includes('chart')).length;
    assert.ok(row.includes(`<option value="word:chart" data-label="Chart">Chart (${chart})</option>`), 'Chart with its count');
    assert.match(html, /<p class="ex-none" data-none hidden>/);
  });

  test('an example\'s page says what it teaches, from the lesson lines at the top of its rules', () => {
    const budget = examples.find((e) => e.id === 'budget');
    assert.ok(budget?.lesson.startsWith('Total a household budget'), 'the lesson line');
    assert.ok((budget?.tryThis.length ?? 0) >= 2, 'its Try this lines');
    const s = section('budget');
    const lesson = s.slice(s.indexOf('<section class="ex-lesson"'), s.indexOf('</section>', s.indexOf('<section class="ex-lesson"')));
    assert.match(lesson, /<h2>What it shows<\/h2><p>Total a household budget with a data block\.<\/p>/);
    assert.match(lesson, /<h2>What you learn<\/h2><p>Typed columns, /);
    assert.equal([...lesson.matchAll(/<li>/g)].length, budget?.tryThis.length);
    // Backticks in a lesson line are code.
    assert.match(lesson, /<code>Window cleaner, Home, 18\.00, 2026-09-20, no<\/code>/);
    // The file beside the page is in its two parts, the rules and the text, with its lines
    // numbered on from one part into the next.
    assert.match(s, /<div class="ex-source" id="source"><figure class="codeblock ex-file">/);
    assert.match(s, /<section class="ex-part ex-part-rules" id="ex-rules"[^>]*><h2 class="ex-part-head"><span class="ex-part-name" id="ex-rules-name">The rules<\/span><span class="ex-part-what">how every mark looks&nbsp; · &nbsp;lines 1–\d+<\/span><\/h2><pre style="--from: 0" class="selfhl-pre selfhl-numbered">/);
    const rulesEnd = Number(/how every mark looks&nbsp; · &nbsp;lines 1–(\d+)/.exec(s)?.[1]);
    assert.match(s, new RegExp(`what you write&nbsp; · &nbsp;lines ${rulesEnd + 1}–\\d+</span></h2><pre style="--from: ${rulesEnd}" class="selfhl-pre selfhl-numbered">`));
  });
});
