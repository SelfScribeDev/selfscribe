// The Dictionary page (v1.2 track H): every entry of `selfscribe-cm6/dictionary`, the data the
// editor's hover cards and Help window use, rendered at build time. Each example is a live
// code block ("Try it" edits it in place) beside the engine's rendering of it; spec references
// link to the spec pages and decisions.

import { CATEGORIES, DICTIONARY, PLUGIN_TARGETS, inlineTokens, paragraphItems, specParts, type Entry } from 'selfscribe-cm6/dictionary';
import { parse, render_html } from 'selfscribe/node';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual } from '../shared/examples.ts';
import { isolatedPreview } from './bodies.ts';
import { escapeAttr, escapeText } from './html.ts';
import { codeBlock, type LiveExample, type TocEntry } from './render.ts';

export interface DictionaryPage {
  body: string;
  toc: TocEntry[];
  examples: LiveExample[];
  /** Entries and examples, for the build log. */
  count: { entries: number; examples: number };
}

const KIND_LABEL: Record<string, string> = {
  topic: 'guide',
  key: 'full-form key',
  hint: 'editor hint',
  where: 'WHERE',
};

/** Body markup (code, strong, links to other entries) as HTML. */
export function markupHtml(text: string): string {
  return inlineTokens(text)
    .map((t) => {
      if (t.kind === 'code') return `<code>${escapeText(t.text)}</code>`;
      if (t.kind === 'strong') return `<strong>${escapeText(t.text)}</strong>`;
      if (t.kind === 'link') return `<a href="#${escapeAttr(t.id)}">${escapeText(t.text)}</a>`;
      return escapeText(t.text);
    })
    .join('');
}

function bodyHtml(paragraphs: readonly string[]): string {
  return paragraphs
    .map((p) => {
      const items = paragraphItems(p);
      return items ? `<ul>${items.map((i) => `<li>${markupHtml(i)}</li>`).join('')}</ul>` : `<p>${markupHtml(p)}</p>`;
    })
    .join('\n');
}

function specHtml(spec: string): string {
  return specParts(spec)
    .map((p) => (p.page ? `<a href="${p.page}#${p.anchor ?? ''}">${escapeText(p.text)}</a>` : escapeText(p.text)))
    .join(', ');
}

/** Renders an example the way the editor's Help does: with the catalog plugins registered. */
function renderDictExample(text: string, extra: readonly string[] = []): { html: string; css: string } {
  const doc = parse(text, { path: EXAMPLE_PATH, resolver: resolveVirtual, vars: { ...EXAMPLE_VARS }, plugins: [...PLUGIN_TARGETS, ...extra] });
  try {
    const out = render_html(doc);
    return { html: out.html, css: out.css };
  } finally {
    doc.free();
  }
}

function entryHtml(e: Entry, examples: LiveExample[]): string {
  const word = e.id.startsWith('word-') && !e.term.includes(' ');
  const parts: string[] = [
    `<section class="dict-entry" data-kind="${e.kind}" aria-labelledby="h-${escapeAttr(e.id)}">`,
    `<div class="h-wrap" id="${escapeAttr(e.id)}"><h3 id="h-${escapeAttr(e.id)}"><span class="${word ? 'dict-word' : ''}">${escapeText(e.term)}</span> <span class="dict-kind">${escapeText(KIND_LABEL[e.kind] ?? e.kind)}</span></h3><a class="h-link" href="#${escapeAttr(e.id)}" aria-label="Link to ${escapeAttr(e.term)}">#</a></div>`,
    `<p class="dict-summary">${markupHtml(e.summary)}</p>`,
    bodyHtml(e.body),
  ];
  if (e.syntax) parts.push(`<div class="dict-syntax"><div class="tpl-caption">Syntax</div><pre><code>${escapeText(e.syntax)}</code></pre></div>`);
  for (const ex of e.examples) {
    const live: LiveExample = { id: `dictionary-${examples.length + 1}`, kind: 'document', code: ex.text, source: ex.text, expectErrors: null };
    examples.push(live);
    const r = renderDictExample(ex.text, ex.plugins);
    parts.push(
      '<div class="dict-example">',
      `<div class="dict-example-src"><div class="tpl-caption">${escapeText(ex.title)}</div>${codeBlock(`<pre><code>${escapeText(ex.text)}</code></pre>`, 'selfscribe', live)}</div>`,
      `<div class="dict-example-out tpl-sample-out"><div class="tpl-caption">Rendered</div>${r.html.trim() === '' ? '<p class="muted">Only a rules block: nothing to render.</p>' : isolatedPreview(r.html, r.css)}${ex.expect ? `<p class="dict-note">Shows a warning on purpose: “${escapeText(ex.expect)}”.</p>` : ''}</div>`,
      '</div>',
    );
  }
  const see = e.seeAlso
    .map((id) => DICTIONARY.find((x) => x.id === id))
    .filter((x): x is Entry => x !== undefined)
    .map((x) => `<a class="dict-see" href="#${escapeAttr(x.id)}">${escapeText(x.term)}</a>`)
    .join(' ');
  parts.push(`<p class="dict-meta">${see ? `<span>See also ${see}</span>` : ''}<span class="dict-spec">Spec ${specHtml(e.spec)}</span></p>`, '</section>');
  return parts.join('\n');
}

export function dictionaryPage(): DictionaryPage {
  const toc: TocEntry[] = [];
  const examples: LiveExample[] = [];
  const parts: string[] = [
    '<h1>Dictionary</h1>',
    '<p class="dict-lead">Every word you can type in a rules block, every piece of kernel syntax, every target and plugin, and the ideas behind them, each with a live example. ' +
      'The editor\'s hover cards and its Help window (<kbd>F1</kbd>) show exactly these entries.</p>',
    '<nav class="dict-index" aria-label="Dictionary index">',
  ];
  for (const c of CATEGORIES) {
    const list = DICTIONARY.filter((e) => e.category === c.id);
    parts.push(
      `<div class="dict-index-group"><a class="dict-index-title" href="#cat-${c.id}">${escapeText(c.title)}</a> ${list
        .map((e) => `<a href="#${escapeAttr(e.id)}"${e.id.startsWith('word-') && !e.term.includes(' ') ? ' class="dict-word"' : ''}>${escapeText(e.term)}</a>`)
        .join(' · ')}</div>`,
    );
  }
  parts.push('</nav>');
  for (const c of CATEGORIES) {
    const list = DICTIONARY.filter((e) => e.category === c.id);
    toc.push({ level: 2, id: `cat-${c.id}`, text: c.title });
    parts.push(
      `<div class="h-wrap" id="cat-${c.id}"><h2>${escapeText(c.title)}</h2><a class="h-link" href="#cat-${c.id}" aria-label="Link to ${escapeAttr(c.title)}">#</a></div>`,
      `<p class="muted dict-cat-summary">${escapeText(c.summary)}.</p>`,
      ...list.map((e) => entryHtml(e, examples)),
    );
  }
  return { body: parts.join('\n'), toc, examples, count: { entries: DICTIONARY.length, examples: examples.length } };
}
