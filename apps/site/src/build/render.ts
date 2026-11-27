// Renders Markdown sources with Selfscribe itself (`selfscribe/node`, the built-in `markdown`
// rules, no rules block in the file) and composes the site's page body from the engine's
// top-level blocks. The engine's HTML is used as is; the site only wraps whole blocks
// (heading anchors, code block toolbars), using the AST to know what each block is.

import { init, parse, render_ast, render_html, Utf16Map, type Diagnostic } from 'selfscribe/node';
import { styleValue, styleWords } from 'selfscribe/styles';
import { EXAMPLE_PATH, EXAMPLE_VARS, resolveVirtual, sampleFor } from '../shared/examples.ts';
import { type LiveKind, liveKind, liveSource } from '../shared/live.ts';
import { escapeAttr, escapeText, slugify } from './html.ts';
import { highlightHtml, parseCodeInfo } from 'selfscribe-plugins';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export { init };

/** D52 AST JSON. */
export interface AstElement {
  kind: 'element';
  target: string;
  classes: string[];
  attrs: [string, string][];
  children: AstNode[];
  span: [number, number];
  rule: number | null;
  scope: string | null;
}
export interface AstText {
  kind: 'text';
  text: string;
  span: [number, number];
}
export interface AstRaw {
  kind: 'raw';
  html: string;
  span: [number, number];
  rule: number | null;
}
export type AstNode = AstElement | AstText | AstRaw;

export interface RenderedBlock {
  html: string;
  /** The top-level AST node the block renders, when it could be paired. */
  node: AstNode | null;
}

export interface Rendered {
  blocks: RenderedBlock[];
  html: string;
  css: string;
  diagnostics: Diagnostic[];
  /** The document style words in effect (`set style`, D79). */
  style: string[];
}

export interface RenderOptions {
  path: string;
  resolver?: (key: string) => string | null;
  vars?: Record<string, string>;
  /** Client plugin names to emit markers for (D48); the examples page passes the catalog. */
  plugins?: readonly string[];
}

/** Parses and renders one source; pairs each top-level HTML block with its AST node by span. */
export function renderSource(source: string, options: RenderOptions): Rendered {
  const doc = parse(source, { path: options.path, resolver: options.resolver, vars: options.vars, plugins: options.plugins ? [...options.plugins] : undefined });
  try {
    const out = render_html(doc);
    const ast = JSON.parse(render_ast(doc)) as { nodes: AstNode[] };
    const map = new Utf16Map(source);
    const bySpan = new Map<string, AstNode>();
    for (const n of ast.nodes) bySpan.set(`${map.toUtf16(n.span[0])}:${map.toUtf16(n.span[1])}`, n);
    const blocks = out.blocks.map((b) => ({ html: b.html, node: bySpan.get(`${b.from}:${b.to}`) ?? null }));
    return { blocks, html: out.html, css: out.css, diagnostics: doc.diagnostics, style: styleWords(styleValue(doc.settings)) };
  } finally {
    doc.free();
  }
}

/** Renders a live example the way the browser does (same path, resolver and vars). */
export function renderExample(source: string): Rendered {
  return renderSource(source, { path: EXAMPLE_PATH, resolver: resolveVirtual, vars: { ...EXAMPLE_VARS } });
}

/** All text under a node, in order. */
export function nodeText(node: AstNode): string {
  if (node.kind === 'text') return node.text;
  if (node.kind === 'raw') return '';
  return node.children.map(nodeText).join('');
}

export interface TocEntry {
  level: 2 | 3;
  id: string;
  text: string;
}

/** A code block that became a live example. */
export interface LiveExample {
  /** `PAGE-N`, also the block's `data-example`. */
  id: string;
  kind: LiveKind;
  /** The code block's text. */
  code: string;
  /** What the editor starts with (code plus a sample body, if any). */
  source: string;
  /** Why errors are expected, for examples that illustrate one. */
  expectErrors: string | null;
}

export interface DocPage {
  title: string;
  body: string;
  toc: TocEntry[];
  examples: LiveExample[];
  diagnostics: Diagnostic[];
  /** Code blocks on the page, live or static. */
  codeBlocks: number;
}

/**
 * The engine's `<pre><code>` with the code coloured at build time (D84): the same token spans
 * the client plugin draws, so the page needs no script for them. Unknown languages stay as
 * they are.
 */
export function highlightPre(pre: string, code: string, lang: string): string {
  const info = parseCodeInfo(lang);
  const html = highlightHtml(code, info.lang || lang, { marked: info.marked, lines: info.lines === true });
  const m = /^<pre><code([^>]*)>[\s\S]*<\/code><\/pre>$/.exec(pre);
  if (html === null || !m) return pre;
  return `<pre class="selfhl-pre${info.lines ? ' selfhl-numbered' : ''}"><code${m[1] ?? ''} class="selfhl">${html}</code></pre>`;
}

/** The toolbar-wrapped code block used on every page. `pre` is the engine's `<pre><code>` HTML. */
export function codeBlock(pre: string, label: string, live: LiveExample | null): string {
  const attrs = live
    ? ` data-live="${live.kind}" data-example="${escapeAttr(live.id)}"${
        live.expectErrors ? ` data-expect-errors="${escapeAttr(live.expectErrors)}"` : ''
      }`
    : '';
  const tryButton = live
    ? '<button type="button" class="cb-btn cb-try" aria-pressed="false" title="Edit this example with a live preview">Try it</button>'
    : '';
  return (
    `<figure class="codeblock"${attrs}>` +
    `<div class="cb-bar"><span class="cb-label">${escapeText(label)}</span>` +
    `<span class="cb-actions">${tryButton}<button type="button" class="cb-btn cb-copy" title="Copy to clipboard">Copy</button></span></div>` +
    `${pre}</figure>`
  );
}

/** Heading ids the cross-links rely on: `sN` for "N. ..." sections, `dN` for decisions. */
function headingId(text: string): string {
  const decision = /^D(\d+)\./.exec(text);
  if (decision) return `d${decision[1]}`;
  const section = /^(\d+)\.\s/.exec(text);
  if (section) return `s${section[1]}`;
  return slugify(text);
}

/** A live example for a code block, or null if the block is not Selfscribe. */
export function liveExample(code: string, id: string): LiveExample | null {
  const kind = liveKind(code);
  if (!kind) return null;
  return { id, kind, code, source: liveSource(code, kind), expectErrors: sampleFor(code)?.expectErrors ?? null };
}

/**
 * A Markdown file as a page body: the first `h1` is the title, `h2`/`h3` get anchors and
 * TOC entries, fenced code gets a toolbar and, if it is a Selfscribe example, "Try it".
 */
/**
 * Links between repository Markdown files (`rules.md`, `../PLUGINS.md`) become links to their
 * pages, or to the file on GitHub when it has none. Done on the source, before the engine: its
 * URL check drops a relative link longer than 16 bytes with no `/` (`getting-started.md`).
 * With no public source (`repoUrl` null), a link to a file outside the docs is its text alone.
 * Code (fenced blocks and inline spans) is left exactly as written: a link shown as an example
 * is not a link. A bare name (`LICENSE`, not `../x`) is a file only when the repository has it.
 */
export function linkPages(source: string, path: string, pageOf: ReadonlyMap<string, string>, repoUrl: string | null, inRepo: (key: string) => boolean = repoHas): string {
  return outsideCode(source, (text) => linkText(text, path, pageOf, repoUrl, inRepo));
}

const REPO_ROOT = new URL('../../../../', import.meta.url);

/** Whether the repository holds this path (relative to its root). */
function repoHas(key: string): boolean {
  return existsSync(fileURLToPath(new URL(key, REPO_ROOT)));
}

/**
 * Inline code: a run of backticks, then anything but a blank line, then a run of the same length
 * (CommonMark).
 */
const CODE_SPAN = /(`+)(?:[^\n]|\n(?![ \t]*\n))*?(?<!`)\1(?!`)/g;

/**
 * Applies `fn` to the Markdown outside code; fenced blocks and inline code stay as written. Inline
 * code is held aside while `fn` runs (a link's label may be code: [`demo`](../demo)).
 */
export function outsideCode(source: string, fn: (text: string) => string): string {
  const out: string[] = [];
  let prose: string[] = [];
  let fence: string | null = null;
  const flush = (): void => {
    if (prose.length === 0) return;
    const held: string[] = [];
    const text = prose.join('').replace(CODE_SPAN, (span) => `${held.push(span) - 1}`);
    prose = [];
    out.push(fn(text).replace(/(\d+)/g, (_all, i: string) => held[Number(i)] ?? ''));
  };
  for (const line of source.split(/(?<=\n)/)) {
    const open = /^[ \t]{0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      out.push(line);
      if (open && open[0] === fence[0] && open.length >= fence.length && /^[ \t]{0,3}[`~]+[ \t]*\r?\n?$/.test(line)) fence = null;
    } else if (open) {
      flush();
      fence = open;
      out.push(line);
    } else {
      prose.push(line);
    }
  }
  flush();
  return out.join('');
}

function linkText(source: string, path: string, pageOf: ReadonlyMap<string, string>, repoUrl: string | null, inRepo: (key: string) => boolean): string {
  const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
  // Pictures of docs/images/ are copied to assets/images/ (scripts/build.ts).
  source = source.replace(/\]\(((?:\.\.?\/)*images\/[\w.-]+\.(?:png|jpe?g|gif|svg|webp))\)/g, (_all, target: string) => `](./assets/images/${target.slice(target.lastIndexOf('/') + 1)})`);
  const resolve = (target: string): string => {
    const stack: string[] = [];
    for (const part of `${dir}${target}`.split('/')) {
      if (part === '..') stack.pop();
      else if (part !== '.' && part !== '') stack.push(part);
    }
    return stack.join('/');
  };
  // Anything else outside the docs (a package's folder, a source file) is shown on GitHub; while
  // the source is private, such a link is its text alone.
  // (`../packages/x`, or a file beside this one such as `LICENSE`; not a page, a picture or a web address).
  source = source.replace(/(?<!!)\[([^\]\n]*)\]\(((?:\.\.\/)+[^)\s#]+|(?:\.\/)?[A-Za-z][\w.-]*(?:\/[\w.-]+)*)(#[^)\s]*)?\)/g, (all, label: string, target: string, frag: string | undefined) => {
    if (/\.(md|html?)$/i.test(target) || /^(\.\/)?assets\//.test(target)) return all;
    const key = resolve(target);
    if (!key) return all;
    // A bare name is a file of the repository only when there is one (`[market.self](market.self)`
    // in a guide is an example of a link, not a file here).
    if (!target.startsWith('../') && !inRepo(key)) return all;
    if (!repoUrl) return label;
    // A name with an extension, or in capitals (LICENSE, NOTICE), is a file; anything else a folder.
    const file = /\.[a-z0-9]+$/i.test(key) || /(^|\/)[A-Z][A-Z0-9_-]*$/.test(key);
    return `[${label}](${repoUrl}/${file ? 'blob' : 'tree'}/main/${key}${frag ?? ''})`;
  });
  return source.replace(/(?<!!)\[([^\]\n]*)\]\(((?:\.\.?\/)*[\w./-]+\.md)(#[^)\s]*)?\)/g, (all, label: string, target: string, frag: string | undefined) => {
    const stack: string[] = [];
    for (const part of `${dir}${target}`.split('/')) {
      if (part === '..') stack.pop();
      else if (part !== '.' && part !== '') stack.push(part);
    }
    const key = stack.join('/');
    const page = pageOf.get(key);
    if (page) return `[${label}](./${page}${frag ?? ''})`;
    if (!key) return all;
    return repoUrl ? `[${label}](${repoUrl}/blob/main/${key}${frag ?? ''})` : label;
  });
}

export function renderMarkdownPage(source: string, path: string, pageId: string): DocPage {
  const r = renderSource(source, { path });
  let title = '';
  const toc: TocEntry[] = [];
  const examples: LiveExample[] = [];
  const used = new Set<string>();
  let codeBlocks = 0;
  const parts: string[] = [];
  // Margin notes: each footnote is also drawn beside the block that cites it (the list at the
  // end stays, for narrow screens and for print).
  const notes = new Map<string, string>();
  for (const b of r.blocks) {
    const m = /^<div class="self-footnote" id="fn-([^"]+)"><a class="self-fn-num"[^>]*>([^<]*)<\/a><div class="self-fn-body">([\s\S]*)<\/div><\/div>$/.exec(b.html.trim());
    if (m) notes.set(m[1] ?? '', `<aside class="margin-note" role="note" data-for="${escapeAttr(m[1] ?? '')}"><span class="mn-num">${m[2] ?? ''}</span>${m[3] ?? ''}</aside>`);
  }
  const marginNotes = (html: string): string => {
    let out = '';
    for (const m of html.matchAll(/id="fnref-([^"]+)"/g)) out += notes.get(m[1] ?? '') ?? '';
    return out;
  };
  for (const b of r.blocks) {
    const n = b.node;
    if (n && n.kind === 'element' && /^h[1-6]$/.test(n.target)) {
      const text = nodeText(n).trim();
      const level = Number(n.target.slice(1));
      if (level === 1 && title === '') {
        title = text;
        parts.push(b.html);
        continue;
      }
      if (level === 2 || level === 3) {
        let id = headingId(text);
        for (let i = 2; used.has(id); i++) id = `${headingId(text)}-${i}`;
        used.add(id);
        toc.push({ level, id, text });
        parts.push(
          `<div class="h-wrap" id="${escapeAttr(id)}">${b.html}<a class="h-link" href="#${escapeAttr(id)}" aria-label="Link to ${escapeAttr(text)}">#</a></div>`,
        );
        continue;
      }
    }
    if (n && n.kind === 'element' && n.target === 'code' && b.html.startsWith('<pre>')) {
      codeBlocks++;
      const code = nodeText(n);
      const lang = n.attrs.find(([k]) => k === 'lang')?.[1] ?? '';
      const live = liveExample(code, `${pageId}-${examples.length + 1}`);
      if (live) examples.push(live);
      parts.push(codeBlock(highlightPre(b.html, code, live ? 'selfscribe' : lang), live ? 'selfscribe' : lang || 'text', live));
      continue;
    }
    parts.push(b.html.startsWith('<div class="self-footnote"') ? b.html.replace('class="self-footnote"', 'class="self-footnote has-margin-note"') : b.html + marginNotes(b.html));
  }
  return { title: title || pageId, body: parts.join('\n'), toc, examples, diagnostics: r.diagnostics, codeBlocks };
}
