// The Examples page and one page per example. The gallery shows every showcase document from
// `examples/*.self` and every rulebook from `examples/rulebooks/*.self` as a card: the top of its
// page drawn small, its name (the link to its page), the line that says why you would want it, and
// one quiet line of what it is and uses. The featured ones come first and larger, then a part per
// category. One row narrows the gallery (src/client/examples.ts): a category, and one menu for a
// kind, a level, a thing it uses or who it is for.
// Each example's page shows what the example teaches (the `# Lesson:`, `# You learn:` and
// `# Try this:` lines at the top of its rules), then the document drawn full size beside its file.
// Documents are rendered at build time by the engine with the catalog plugin names (so their
// markers are in the page), then hydrated in the browser by the same client plugins the editor
// uses (src/client/examples.ts). Each preview sits in a declarative shadow root, so a document's
// rule CSS styles only itself.

import type { Diagnostic } from 'selfscribe/node';
import { isolatedPreview } from './bodies.ts';
import { CATEGORIES, cardLine, type ExampleSource, FEATURED, FOR, KINDS, LEVELS, PLUGIN_NAMES, tagLabel, USES } from './examples.ts';
import { escapeAttr, escapeText } from './html.ts';
import { codeBlock, highlightPre, renderSource, type TocEntry } from './render.ts';
import { encodeShare } from '../shared/share.ts';

export interface ExamplePageOut {
  /** Output file name (`example-recipe.html`). */
  file: string;
  title: string;
  body: string;
}

export interface ExamplesPage {
  body: string;
  toc: TocEntry[];
  diagnostics: { id: string; diagnostics: Diagnostic[] }[];
  /** A page per document and rulebook. */
  pages: ExamplePageOut[];
}

type Kind = 'example' | 'rulebook';

const fileOf = (e: ExampleSource, kind: Kind): string => `${kind === 'rulebook' ? 'rulebook' : 'example'}-${e.id}.html`;

/** The words the menu matches an example by: what it uses, then who it is for. */
const menuWords = (e: ExampleSource): string[] => [...e.uses, ...e.for];

/** Text with `code` spans, as the lesson lines write them. */
function inline(text: string): string {
  return text
    .split(/(`[^`]+`)/)
    .map((part) => (part.length > 2 && part.startsWith('`') && part.endsWith('`') ? `<code>${escapeText(part.slice(1, -1))}</code>` : escapeText(part)))
    .join('');
}

/** What a document is and uses, in words: "Interactive · Totals, chart, table". */
function aboutLine(e: ExampleSource, uses = 3): string {
  const used = e.uses.slice(0, uses).map((u, i) => (i === 0 ? tagLabel(u) : u));
  return [tagLabel(e.kind), used.join(', ')].filter(Boolean).join(' · ');
}

function lines(text: string): number {
  return text.split('\n').filter((l, i, a) => i < a.length - 1 || l !== '').length;
}

/** The file's rules block (through its closing `~~~`) and its text, or null without a block. */
export function splitFile(text: string): { rules: string; body: string } | null {
  const all = text.split('\n');
  if (!/^(﻿)?~~~ +selfscribe\s*$/i.test(all[0] ?? '')) return null;
  const close = all.findIndex((l, i) => i > 0 && /^~~~\s*$/.test(l));
  if (close < 0) return null;
  return { rules: `${all.slice(0, close + 1).join('\n')}\n`, body: all.slice(close + 1).join('\n') };
}

/** One part of the file: a heading saying what it is, then its lines, numbered from `first`. */
function filePart(id: string, name: string, what: string, text: string, first: number): string {
  const last = first + lines(text) - 1;
  const pre = highlightPre(`<pre><code>${escapeText(text)}</code></pre>`, text, 'selfscribe lines').replace('<pre class="selfhl-pre', `<pre style="--from: ${first - 1}" class="selfhl-pre`);
  return `<section class="ex-part ex-part-${id}" id="ex-${id}" aria-labelledby="ex-${id}-name"><h2 class="ex-part-head"><span class="ex-part-name" id="ex-${id}-name">${name}</span><span class="ex-part-what">${what}&nbsp; · &nbsp;lines ${first}–${last}</span></h2>${pre}</section>`;
}

/**
 * The file beside an example, split where it splits itself: the rules block (how every mark
 * looks) and the text (what was written), each under its own heading, with buttons in the bar
 * that go to either. Line numbers are the whole file's.
 */
function fileParts(text: string, label: string): string {
  const parts = splitFile(text);
  if (!parts) return codeBlock(highlightPre(`<pre><code>${escapeText(text)}</code></pre>`, text, 'selfscribe lines'), label, null);
  const ruleLines = lines(parts.rules);
  const jump = (id: string, name: string) => `<button type="button" class="cb-btn ex-jump" data-jump="ex-${id}">${name}</button>`;
  return (
    '<figure class="codeblock ex-file">' +
    `<div class="cb-bar"><span class="cb-label">${escapeText(label)}</span>` +
    `<span class="cb-actions"><span class="ex-jumps" role="group" aria-label="Go to">${jump('rules', 'Rules')}${jump('text', 'Text')}</span>` +
    '<button type="button" class="cb-btn cb-copy" title="Copy the whole file">Copy</button></span></div>' +
    '<div class="ex-file-scroll" tabindex="0">' +
    filePart('rules', 'The rules', 'how every mark looks', parts.rules, 1) +
    filePart('text', 'The text', 'what you write', parts.body, ruleLines + 1) +
    '</div></figure>'
  );
}

interface Drawn {
  e: ExampleSource;
  kind: Kind;
  preview: string;
}

function draw(e: ExampleSource, kind: Kind, out: ExamplesPage): Drawn {
  const r = renderSource(e.text, { path: kind === 'rulebook' ? `lib:${e.id}` : `${e.id}.self`, plugins: PLUGIN_NAMES });
  out.diagnostics.push({ id: e.id, diagnostics: r.diagnostics });
  return { e, kind, preview: isolatedPreview(r.html, r.css, r.style, r.vars) };
}

/**
 * One example's card: the top of its page, its name (the link to its page, covering the card), its
 * line and one line of what it is and uses (a rulebook: the line that uses it). `level` is the
 * name's heading level. The article carries the tags for the filters: `data-kind`, `data-level`,
 * and `data-words` (uses and who it is for, split by `|`, since a word may hold a space).
 */
export function exampleCard(e: ExampleSource, kind: Kind, preview: string, options: { big?: boolean; level?: number } = {}): string {
  const href = fileOf(e, kind);
  const h = `h${options.level ?? 3}`;
  const about = kind === 'rulebook' ? `<code>use ${escapeText(e.id)}</code>` : escapeText(aboutLine(e));
  const tags = kind === 'rulebook' ? '' : ` data-kind="${escapeAttr(e.kind)}" data-level="${escapeAttr(e.level)}" data-words="${escapeAttr(menuWords(e).join('|'))}"`;
  const line = cardLine(e.summary);
  return `<article class="ex-card${options.big ? ' ex-card-big' : ''}" data-category="${escapeAttr(kind === 'rulebook' ? 'rulebook' : e.category)}"${tags}>
  <div class="ex-card-pic" aria-hidden="true"><div class="ex-card-page ex-rendered">${preview}</div></div>
  <${h} class="ex-card-title"><a class="ex-card-open" href="${href}">${escapeText(e.title)}</a></${h}>
  ${line ? `<p class="ex-card-why">${escapeText(line)}</p>` : ''}
  <p class="ex-card-about">${about}</p>
</article>`;
}

/**
 * The one menu that narrows the gallery further: a kind, a level, a thing it uses or who it is
 * for. A value is `kind:interactive`, `level:simple` or `word:chart`. The page's script keeps a
 * count beside each choice.
 */
function narrowMenu(docs: readonly ExampleSource[]): string {
  const option = (tag: string, value: string, n: number): string =>
    `<option value="${escapeAttr(`${tag}:${value}`)}" data-label="${escapeAttr(tagLabel(value))}">${escapeText(tagLabel(value))} (${n})</option>`;
  const group = (label: string, items: string): string => (items ? `<optgroup label="${escapeAttr(label)}">${items}</optgroup>` : '');
  const kinds = KINDS.filter((k) => docs.some((d) => d.kind === k))
    .map((k) => option('kind', k, docs.filter((d) => d.kind === k).length))
    .join('');
  const levels = LEVELS.filter((l) => docs.some((d) => d.level === l))
    .map((l) => option('level', l, docs.filter((d) => d.level === l).length))
    .join('');
  const word = (w: string): string => option('word', w, docs.filter((d) => menuWords(d).includes(w)).length);
  const uses = [...USES].filter((u) => docs.some((d) => d.uses.includes(u))).sort((a, b) => a.localeCompare(b));
  const fors = FOR.filter((w) => docs.some((d) => d.for.includes(w)));
  // A span, not a label: a label would take the form styles of the documents.
  return `<span class="ex-narrow"><select data-narrow aria-label="Show only one kind, level or use"><option value="">Any kind</option>${group('Kind', kinds)}${group('Level', levels)}${group('Uses', uses.map(word).join(''))}${group('For', fors.map(word).join(''))}</select><svg class="ex-narrow-caret" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>`;
}

function card(d: Drawn, big = false): string {
  return exampleCard(d.e, d.kind, d.preview, { big });
}

/** What the example teaches, from the lesson lines at the top of its rules. */
function lesson(e: ExampleSource): string {
  if (!e.lesson && !e.learn && e.tryThis.length === 0) return '';
  const learn = e.learn ? tagLabel(e.learn.replace(/\.?$/, '.')) : '';
  const parts = [
    e.lesson ? `<div class="ex-lesson-part"><h2>What it shows</h2><p>${inline(e.lesson)}</p></div>` : '',
    learn ? `<div class="ex-lesson-part"><h2>What you learn</h2><p>${inline(learn)}</p></div>` : '',
    e.tryThis.length > 0 ? `<div class="ex-lesson-part"><h2>Try this</h2><ul>${e.tryThis.map((t) => `<li>${inline(tagLabel(t))}</li>`).join('')}</ul></div>` : '',
  ];
  return `<section class="ex-lesson" aria-label="What this example teaches">${parts.join('')}</section>`;
}

function page(d: Drawn, prev: Drawn | undefined, next: Drawn | undefined): ExamplePageOut {
  const { e, kind } = d;
  const file = kind === 'rulebook' ? `examples/rulebooks/${e.id}.self` : `examples/${e.id}.self`;
  const cat = CATEGORIES.find((c) => c.id === e.category);
  const crumb = kind === 'rulebook' ? ['Rulebooks', 'rulebooks'] : [cat?.label ?? tagLabel(e.category), `cat-${e.category}`];
  const meta =
    kind === 'rulebook'
      ? `<p class="ex-meta">A rulebook. Save it in the app's library, then start any document with <code>use ${escapeText(e.id)}</code>.</p>`
      : `<p class="ex-meta">${escapeText([tagLabel(e.kind), tagLabel(e.level), e.uses.length > 0 ? `uses ${e.uses.join(', ')}` : ''].filter(Boolean).join(' · '))}</p>`;
  const step = (x: Drawn | undefined, rel: 'prev' | 'next'): string =>
    x ? `<a class="ex-${rel}" rel="${rel}" href="${fileOf(x.e, x.kind)}"><span class="ex-pager-label">${rel === 'prev' ? 'Previous' : 'Next'}</span>${escapeText(x.e.title)}</a>` : '<span></span>';
  const body = [
    '<div class="ex-wrap">',
    `<nav class="ex-crumbs" aria-label="Breadcrumb"><a href="examples.html">Examples</a><span aria-hidden="true">/</span><a href="examples.html#${crumb[1]}">${escapeText(crumb[0] ?? '')}</a></nav>`,
    '<header class="ex-head">',
    `<h1>${escapeText(e.title)}</h1>`,
    `<p class="ex-summary">${escapeText(e.summary)}</p>`,
    meta,
    `<p class="ex-actions"><a class="cta cta-primary" href="playground.html#${encodeShare(e.text)}">Edit it in the playground</a><a class="cta cta-ghost" href="#source">Read the file</a></p>`,
    '</header>',
    lesson(e),
    '<div class="ex-split">',
    `<div class="ex-rendered ex-page">${d.preview}</div>`,
    `<div class="ex-source" id="source">${fileParts(e.text, `${file} · ${lines(e.text)} lines`)}</div>`,
    '</div>',
    // The file itself, for the page to change when a plugin writes to it (live-example.ts).
    `<script type="application/json" class="ex-text">${JSON.stringify(e.text).replace(/</g, '\\u003c')}</script>`,
    `<nav class="ex-pager" aria-label="More examples">${step(prev, 'prev')}${step(next, 'next')}</nav>`,
    '</div>',
  ].join('\n');
  return { file: fileOf(e, kind), title: e.title, body };
}

export function examplesPage(examples: ExampleSource[], rulebooks: ExampleSource[]): ExamplesPage {
  const out: ExamplesPage = { body: '', toc: [], diagnostics: [], pages: [] };
  const docs = examples.map((e) => draw(e, 'example', out));
  const books = rulebooks.map((r) => draw(r, 'rulebook', out));
  const all = [...docs, ...books];
  all.forEach((d, i) => out.pages.push(page(d, all[i - 1], all[i + 1])));
  const used = CATEGORIES.map((c) => ({ ...c, docs: docs.filter((d) => d.e.category === c.id) })).filter((c) => c.docs.length > 0);
  const featured = FEATURED.map((id) => docs.find((d) => d.e.id === id)).filter((d): d is Drawn => d !== undefined);
  const filters = [
    '<button type="button" class="ex-filter" data-filter="all" aria-pressed="true">All</button>',
    ...used.map((c) => `<button type="button" class="ex-filter" data-filter="${escapeAttr(c.id)}" aria-pressed="false">${escapeText(c.short)}</button>`),
    '<button type="button" class="ex-filter" data-filter="rulebook" aria-pressed="false">Rulebooks</button>',
  ].join('');
  const section = (id: string, group: string, title: string, cards: string, lead = ''): string =>
    `<section class="ex-group" data-group="${escapeAttr(group)}" aria-labelledby="${escapeAttr(id)}">
<div class="ex-group-head"><h2 id="${escapeAttr(id)}" class="ex-group-title">${escapeText(title)}</h2>${lead}</div>
<div class="ex-grid${group === 'featured' ? ' ex-grid-big' : ''}">${cards}</div>
</section>`;
  if (featured.length > 0) out.toc.push({ level: 2, id: 'start-here', text: 'Start with one of these' });
  for (const c of used) out.toc.push({ level: 2, id: `cat-${c.id}`, text: c.label });
  out.toc.push({ level: 2, id: 'rulebooks', text: 'Rulebooks' });
  out.body = [
    '<div class="ex-wrap">',
    '<header class="ex-head ex-head-gallery">',
    '<h1>Examples</h1>',
    '<p class="ex-summary">Each one is a plain text file that starts with its own rules. Open one to read its file beside the page it makes, then change it in the playground.</p>',
    '<p class="ex-meta">In the app, choose <strong>File › New…</strong>, then <strong>Examples</strong>.</p>',
    '</header>',
    `<div class="ex-bar"><div class="ex-filters" role="group" aria-label="Show a category">${filters}</div>${narrowMenu(docs.map((d) => d.e))}</div>`,
    '<p class="ex-none" data-none hidden>Nothing here matches. <button type="button" class="ex-link" data-reset>Show every example</button></p>',
    '<div class="ex-shelf">',
    featured.length > 0 ? section('start-here', 'featured', 'Start with one of these', featured.map((d) => card(d, true)).join('\n')) : '',
    ...used.map((c) => section(`cat-${c.id}`, c.id, c.label, c.docs.map((d) => card(d)).join('\n'))),
    section('rulebooks', 'rulebook', 'Rulebooks', books.map((d) => card(d)).join('\n'), '\n<p class="ex-group-lead">A rulebook is a rules block you reuse by name. Save one in the app\'s library, and any document can start with <code>use NAME</code>.</p>'),
    '</div>',
    '</div>',
  ].join('\n');
  return out;
}
