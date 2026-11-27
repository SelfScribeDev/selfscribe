// The Examples page and one page per example. The gallery shows every showcase document from
// `examples/*.self` and every rulebook from `examples/rulebooks/*.self` as a card with the top of
// its page drawn small; each card opens a page of its own with the document drawn full size beside
// its whole file. The cards are the editor's (apps/editor/src/features/examples/Card.tsx): the
// picture, the plain name, the line that says why you would want it, a line of what it is (its
// kind with an icon, its level) and up to three things it uses, and one quiet second link over
// the picture; the featured ones come first and larger, then a part per category. Two rows of
// filters narrow the gallery (src/client/examples.ts): the categories, then a kind, a level
// and the Uses menu, together.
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

const fileOf = (e: ExampleSource, kind: 'example' | 'rulebook'): string => `${kind === 'rulebook' ? 'rulebook' : 'example'}-${e.id}.html`;

/** Each kind's icon (lucide's file-text, mouse-pointer-click, app-window and presentation, as the app's cards have them). */
const KIND_SVG: Readonly<Record<string, string>> = {
  document: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  interactive: '<path d="M14 4.1 12 6"/><path d="m5.1 8-2.9-.8"/><path d="m6 12-1.9 2"/><path d="M7.2 2.2 8 5.1"/><path d="M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z"/>',
  'mini app': '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M10 4v4"/><path d="M2 8h20"/><path d="M6 4v4"/>',
  slides: '<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/>',
};

/** A kind's icon, drawn like the app's. */
export function kindIcon(kind: string, size = 12): string {
  return `<svg class="ex-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${KIND_SVG[kind] ?? ''}</svg>`;
}

/** What each kind and level means, for the filters' tooltips (as the app's). */
const HINT: Readonly<Record<string, string>> = {
  document: 'Show the ones you read, print or send',
  interactive: 'Show the ones you click, fill in, tick or drag',
  'mini app': 'Show folders that open as an app',
  slides: 'Show the slide decks',
  simple: 'Show the ones with one idea and a few rules',
  advanced: 'Show the ones with several parts that work together',
};

/** The words the Uses menu matches an example by: what it uses, then who it is for. */
const menuWords = (e: ExampleSource): string[] => [...e.uses, ...e.for];

/** The top of an example's page: its category, then what it is and what it uses. */
function chips(e: ExampleSource, kind: 'example' | 'rulebook'): string {
  const cat = kind === 'rulebook' ? 'Rulebook' : (CATEGORIES.find((c) => c.id === e.category)?.label ?? e.category);
  if (kind === 'rulebook') return `<p class="ex-chips"><span class="ex-chip ex-chip-cat">${escapeText(cat)}</span></p>`;
  const uses = e.uses.map((u) => `<span class="ex-chip ex-chip-use" data-use="${escapeAttr(u)}">${escapeText(tagLabel(u))}</span>`).join('');
  return `<p class="ex-chips"><span class="ex-chip ex-chip-cat">${escapeText(cat)}</span><span class="ex-chip ex-chip-kind" data-kind="${escapeAttr(e.kind)}">${kindIcon(e.kind)}${escapeText(tagLabel(e.kind))}</span><span class="ex-chip ex-chip-level">${escapeText(tagLabel(e.level))}</span>${uses}</p>`;
}

function lines(text: string): number {
  return text.split('\n').filter((l, i, a) => i < a.length - 1 || l !== '').length;
}

interface Drawn {
  e: ExampleSource;
  kind: 'example' | 'rulebook';
  preview: string;
}

function draw(e: ExampleSource, kind: 'example' | 'rulebook', out: ExamplesPage): Drawn {
  const r = renderSource(e.text, { path: kind === 'rulebook' ? `lib:${e.id}` : `${e.id}.self`, plugins: PLUGIN_NAMES });
  out.diagnostics.push({ id: e.id, diagnostics: r.diagnostics });
  return { e, kind, preview: isolatedPreview(r.html, r.css, r.style) };
}

/**
 * One example's card: the top of its page, its name (the link to its page, covering the card),
 * its line, its kind and level and up to three uses (a rulebook: the line that uses it), and a
 * quiet link to its file over the picture. `level` is the name's heading level. The article
 * carries the tags for the filters: `data-kind`, `data-level`, and `data-words` (uses and who
 * it is for, split by `|`, since a word may hold a space).
 */
export function exampleCard(e: ExampleSource, kind: 'example' | 'rulebook', preview: string, options: { big?: boolean; level?: number } = {}): string {
  const href = kind === 'rulebook' ? `rulebook-${e.id}.html` : `example-${e.id}.html`;
  const h = `h${options.level ?? 3}`;
  const foot =
    kind === 'rulebook'
      ? `<ul class="ex-card-chips"><li class="ex-chip ex-chip-use"><code>use ${escapeText(e.id)}</code></li></ul>`
      : `<div class="ex-card-about"><span class="ex-kind" data-kind="${escapeAttr(e.kind)}">${kindIcon(e.kind)}${escapeText(tagLabel(e.kind))}</span><span class="ex-level">${escapeText(tagLabel(e.level))}</span>${
          e.uses.length > 0 ? `<ul class="ex-card-chips ex-card-uses" aria-label="Uses">${e.uses
            .slice(0, 3)
            .map((u) => `<li class="ex-chip" data-use="${escapeAttr(u)}">${escapeText(tagLabel(u))}</li>`)
            .join('')}</ul>` : ''
        }</div>`;
  const tags = kind === 'rulebook' ? '' : ` data-kind="${escapeAttr(e.kind)}" data-level="${escapeAttr(e.level)}" data-words="${escapeAttr(menuWords(e).join('|'))}"`;
  const line = cardLine(e.summary);
  return `<article class="ex-card${options.big ? ' ex-card-big' : ''}" data-category="${escapeAttr(kind === 'rulebook' ? 'rulebook' : e.category)}"${tags}>
  <div class="ex-card-pic" aria-hidden="true"><div class="ex-card-page ex-rendered">${preview}</div></div>
  <div class="ex-card-body">
    <${h} class="ex-card-title"><a class="ex-card-open" href="${href}">${escapeText(e.title)}</a></${h}>
    ${line ? `<p class="ex-card-why">${escapeText(line)}</p>` : ''}
    <div class="ex-card-foot">${foot}</div>
  </div>
  <a class="ex-card-side" href="${href}#source" aria-label="See the file of ${escapeAttr(e.title)}">See the file</a>
</article>`;
}

/**
 * The second row of filters: each kind and level the examples have (pressed to narrow to it),
 * the Uses menu (what they use, then who they are for), and Clear. The counts are filled in and
 * kept right by the page's script; without it they count every example.
 */
function tagFilters(docs: readonly ExampleSource[]): string {
  const count = (n: number): string => `<span class="ex-count">${n}</span>`;
  const toggle = (tag: 'kind' | 'level', value: string, icon: string): string =>
    `<button type="button" class="ex-filter ex-tag" data-tag="${tag}" data-value="${escapeAttr(value)}" aria-pressed="false" title="${escapeAttr(HINT[value] ?? '')}">${icon}${escapeText(tagLabel(value))} ${count(docs.filter((d) => d[tag] === value).length)}</button>`;
  const kinds = KINDS.filter((k) => docs.some((d) => d.kind === k)).map((k) => toggle('kind', k, kindIcon(k, 13)));
  const levels = LEVELS.filter((l) => docs.some((d) => d.level === l)).map((l) => toggle('level', l, ''));
  const option = (w: string): string => {
    const n = docs.filter((d) => menuWords(d).includes(w)).length;
    return `<option value="${escapeAttr(w)}" data-label="${escapeAttr(tagLabel(w))}">${escapeText(tagLabel(w))} (${n})</option>`;
  };
  const uses = [...USES].filter((u) => docs.some((d) => d.uses.includes(u))).sort((a, b) => a.localeCompare(b));
  const fors = FOR.filter((w) => docs.some((d) => d.for.includes(w)));
  // A span, not a label: the page's document styles lay labels out as a form's.
  const menu = `<span class="ex-uses"><select data-uses aria-label="What it uses, or who it is for"><option value="">Uses: any</option><optgroup label="Uses">${uses.map(option).join('')}</optgroup><optgroup label="For">${fors.map(option).join('')}</optgroup></select><svg class="ex-uses-caret" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>`;
  const clear = `<button type="button" class="ex-clear" data-clear aria-label="Clear the kind, level and use" hidden><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>Clear</button>`;
  return `<div class="ex-tags" role="group" aria-label="Kind, level and use"><span class="ex-toggles">${kinds.join('')}<span class="ex-tagsep" aria-hidden="true"></span>${levels.join('')}</span>${menu}${clear}</div>`;
}

function card(d: Drawn, big = false): string {
  return exampleCard(d.e, d.kind, d.preview, { big });
}

function page(d: Drawn, prev: Drawn | undefined, next: Drawn | undefined): ExamplePageOut {
  const { e, kind } = d;
  const file = kind === 'rulebook' ? `examples/rulebooks/${e.id}.self` : `examples/${e.id}.self`;
  const use = kind === 'rulebook' ? `<p class="ex-use">Use it in any document with <code>use ${escapeText(e.id)}</code>, once it is in your library.</p>` : '';
  const nav = [prev ? `<a class="ex-prev" href="${fileOf(prev.e, prev.kind)}">← ${escapeText(prev.e.title)}</a>` : '<span></span>', next ? `<a class="ex-next" href="${fileOf(next.e, next.kind)}">${escapeText(next.e.title)} →</a>` : '<span></span>'].join('');
  const body = [
    `<p class="ex-back"><a href="examples.html">← All the examples</a></p>`,
    `<h1>${escapeText(e.title)}</h1>`,
    chips(e, kind),
    `<p class="ex-summary">${escapeText(e.summary)}</p>`,
    use,
    `<p class="ex-actions"><a class="cta cta-primary" href="playground.html#${encodeShare(e.text)}">Edit it in the playground</a> <a class="cta cta-ghost" href="#source">See the file</a></p>`,
    '<div class="ex-split">',
    `<div class="ex-rendered ex-page">${d.preview}</div>`,
    `<div class="ex-source" id="source">${codeBlock(highlightPre(`<pre><code>${escapeText(e.text)}</code></pre>`, e.text, 'selfscribe'), `${file}, ${lines(e.text)} lines`, null)}</div>`,
    '</div>',
    `<nav class="ex-pager" aria-label="More examples">${nav}</nav>`,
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
  const count = (n: number): string => `<span class="ex-count">${n}</span>`;
  const filters = [
    `<button type="button" class="ex-filter" data-filter="all" aria-pressed="true">All ${count(docs.length)}</button>`,
    ...used.map((c) => `<button type="button" class="ex-filter" data-filter="${escapeAttr(c.id)}" aria-pressed="false">${escapeText(c.short)} ${count(c.docs.length)}</button>`),
    `<button type="button" class="ex-filter" data-filter="rulebook" aria-pressed="false">Rulebooks ${count(books.length)}</button>`,
  ].join('');
  const section = (id: string, group: string, title: string, n: number | null, cards: string, lead = ''): string =>
    `<section class="ex-group" data-group="${escapeAttr(group)}" aria-labelledby="${escapeAttr(id)}">
<h2 id="${escapeAttr(id)}" class="ex-group-title">${escapeText(title)}${n === null ? '' : ` ${count(n)}`}</h2>${lead}
<div class="ex-grid${group === 'featured' ? ' ex-grid-big' : ''}">${cards}</div>
</section>`;
  if (featured.length > 0) out.toc.push({ level: 2, id: 'start-here', text: 'Start with one of these' });
  for (const c of used) out.toc.push({ level: 2, id: `cat-${c.id}`, text: c.label });
  out.toc.push({ level: 2, id: 'rulebooks', text: 'Rulebooks' });
  out.body = [
    '<h1>Examples</h1>',
    `<p class="ex-lead">${docs.length} documents and ${books.length} rulebooks, each one a plain text file that starts with its own rules. Every page here is drawn by the engine. Open one to see its whole file beside it, or edit it in the playground. To open one in the app, choose <strong>File › New…</strong>, then <strong>Examples</strong>.</p>`,
    `<div class="ex-filters" role="group" aria-label="Show">${filters}</div>`,
    tagFilters(docs.map((d) => d.e)),
    '<p class="ex-none" data-none hidden>No example matches all of these filters. <button type="button" class="ex-link" data-reset>Show every example</button></p>',
    '<div class="ex-shelf">',
    featured.length > 0 ? section('start-here', 'featured', 'Start with one of these', null, featured.map((d) => card(d, true)).join('\n')) : '',
    ...used.map((c) => section(`cat-${c.id}`, c.id, c.label, c.docs.length, c.docs.map((d) => card(d)).join('\n'))),
    section('rulebooks', 'rulebook', 'Rulebooks', books.length, books.map((d) => card(d)).join('\n'), '\n<p class="ex-lead">A rulebook is a rules block you reuse by name: save one in the app\'s library, and any document can start with <code>use NAME</code>.</p>'),
    '</div>',
  ].join('\n');
  return out;
}
