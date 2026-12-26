// The reader page (read.html): a place to paste or drop a document, which then becomes the page.
// Everything here is the empty page and the frame around a document; src/client/reader.ts opens
// the document, draws it with the engine and the catalog plugins, and switches between the two.

import { type ExampleSource, PLUGIN_NAMES } from './examples.ts';
import { escapeAttr, escapeText, jsonScript } from './html.ts';
import { EMBED_PACKAGE, SOURCE_URL } from './release.ts';
import { codeBlock, highlightPre } from './render.ts';
import { encodeShare } from '../shared/share.ts';

/** Documents to try it with, one for each kind of drawing: a chart, a score, diagrams. */
const SAMPLES = ['sales-dashboard', 'folk-tune', 'design-doc'];

/** File types the file picker offers: documents, and the pictures and data beside them. */
export const READER_ACCEPT = '.self,.md,.markdown,.txt,.csv,.tsv,.json,.jsonl,.flow,image/*';

const LOCK = '<svg class="rd-lock" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

/** How to put a document on your own page, once the embed is published (tools/release.json `embed`). */
const EMBED = (spec: string): string => `<script type="module" src="https://cdn.jsdelivr.net/gh/${spec}/dist/doc.js"></script>

<self-doc src="notes.self"></self-doc>`;

/** The embed's documentation: its README, in the source while that is public, else in the embed's own repository. */
const EMBED_DOCS = (spec: string): string => (SOURCE_URL ? `${SOURCE_URL}/tree/main/packages/selfscribe-embed#readme` : `https://github.com/${spec.replace(/@[^@/]*$/, '')}#readme`);

/** The "Put it on your own site" part: only once there is a published package to point at. */
function embedSection(): string {
  if (!EMBED_PACKAGE) return '';
  const code = EMBED(EMBED_PACKAGE);
  return [
    '<section class="rd-embed" aria-labelledby="rd-embed-title">',
    '<h2 id="rd-embed-title">Put it on your own site</h2>',
    '<p>Add one script tag, then name the document’s file in a <code>&lt;self-doc&gt;</code> tag. Your visitors’ browsers draw it the way this page does.</p>',
    codeBlock(highlightPre(`<pre><code>${escapeText(code)}</code></pre>`, code, 'html'), 'html', null),
    `<p><a href="${escapeAttr(EMBED_DOCS(EMBED_PACKAGE))}">How to embed documents, charts and diagrams</a></p>`,
    '</section>',
  ].join('');
}

function samples(examples: readonly ExampleSource[]): string {
  const items = SAMPLES.map((id) => examples.find((e) => e.id === id))
    .filter((e): e is ExampleSource => e !== undefined)
    .map((e) => `<li><a href="read.html#${encodeShare(e.text)}" data-sample="${escapeAttr(e.id)}">${escapeText(e.title)}</a></li>`)
    .join('');
  return items === '' ? '' : `<div class="rd-tile"><h2>Try one</h2><ul class="rd-samples">${items}</ul></div>`;
}

export function readerBody(appUrl: string, examples: readonly ExampleSource[]): string {
  const button = (id: string, label: string, title: string, extra = '') =>
    `<button type="button" class="rd-btn" id="${id}" title="${escapeAttr(title)}"${extra}>${label}</button>`;
  return [
    '<main id="main" class="rd" data-state="empty">',
    // ---- empty: paste, drop or choose a file
    '<div class="rd-start" id="rd-start">',
    '<section class="rd-intro" aria-labelledby="rd-title">',
    '<h1 id="rd-title">Read a document</h1>',
    '<p class="rd-lede">Paste a Selfscribe or Markdown document, or drop its file anywhere on this page. It opens as its page, with its own look, charts and diagrams.</p>',
    '<div class="rd-box">',
    '<textarea id="rd-paste" class="rd-paste" spellcheck="false" autocomplete="off" placeholder="Paste a document here" aria-label="The document’s text"></textarea>',
    '<div class="rd-box-row">',
    '<button type="button" class="cta cta-primary" id="rd-go">Read it</button>',
    '<button type="button" class="cta cta-ghost" id="rd-pick">Open a file…</button>',
    `<input type="file" id="rd-file" multiple accept="${escapeAttr(READER_ACCEPT)}" hidden>`,
    '<span class="rd-hint">or drop <code>.self</code>, <code>.md</code> or <code>.txt</code> files here</span>',
    '</div>',
    '</div>',
    `<p class="rd-private">${LOCK}<span>Nothing leaves your browser. The engine runs on this page, and nothing you open is uploaded.</span></p>`,
    '<p class="rd-status" id="rd-status" role="status" aria-live="polite"></p>',
    '</section>',
    '<section class="rd-more" aria-label="More ways to open a document">',
    '<div class="rd-tile"><h2>Open a folder</h2><p>Drop the document together with its pictures and data files, or drop the whole folder. Pictures and <code>.csv</code> tables beside the document show in it.</p></div>',
    '<div class="rd-tile"><h2>Open a link</h2><p>A playground link opens here as a page: put <code>read.html</code> in place of <code>playground.html</code>. In the playground, <strong>Copy reader link</strong> makes one.</p></div>',
    '<div class="rd-tile"><h2>Open a screenshot</h2><p>A screenshot taken in the app with <strong>Screenshots carry this document</strong> on holds its document. Paste or drop the picture here.</p></div>',
    samples(examples),
    '</section>',
    embedSection(),
    '</div>',
    // ---- open: the document, a bar of actions over it, and its text on request
    '<div class="rd-view" id="rd-view" hidden>',
    '<div class="rd-bar">',
    '<div class="rd-bar-in">',
    '<p class="rd-name"><span id="rd-name"></span> <button type="button" class="rd-problems" id="rd-problems" title="See them beside its text" hidden></button></p>',
    '<div class="rd-length" id="rd-length" hidden>',
    '<label><span>Shorter</span><input type="range" min="0" max="100" value="0" aria-label="How short the page is"></label>',
    '<p class="rd-length-says"><strong data-length-name></strong> <span data-length-count></span></p>',
    '</div>',
    '<div class="rd-actions" role="toolbar" aria-label="Document">',
    button('rd-text', 'See its text', 'Show the text the page is drawn from', ' aria-pressed="false"'),
    '<a class="rd-btn" id="rd-edit" href="playground.html" title="Change it in the playground">Edit in the playground</a>',
    `<a class="rd-btn" id="rd-app" href="${escapeAttr(appUrl)}" title="Open this document in the app" target="_blank" rel="noopener">Open in the app</a>`,
    button('rd-save', 'Save the file', 'Save the text as a file'),
    button('rd-print', 'Print', 'Print the document or save it as a PDF'),
    button('rd-reset', 'Start over', 'Close it and open another'),
    '</div>',
    '</div>',
    // Messages while a document is open (the start page's line is hidden then).
    '<p class="rd-status rd-view-status" id="rd-view-status" role="status" aria-live="polite"></p>',
    '</div>',
    // What the page holds back: pictures from the web (until asked), and pictures not dropped.
    '<div class="rd-notes" id="rd-notes" hidden>',
    '<p id="rd-web" hidden><span></span> <button type="button" class="rd-link" id="rd-web-load">Load from the web</button></p>',
    '<p id="rd-missing" hidden></p>',
    '</div>',
    '<article class="rd-page" id="rd-page" aria-label="The document"></article>',
    '<section class="rd-source" id="rd-source" aria-label="The document’s text" hidden>',
    '<ul class="rd-diags" id="rd-diags" hidden></ul>',
    '<pre class="rd-code"><code></code></pre>',
    '</section>',
    '</div>',
    '<div class="rd-drop" id="rd-drop" hidden><p>Drop to read</p></div>',
    '</main>',
    '<noscript><p class="noscript">The reader needs JavaScript and WebAssembly.</p></noscript>',
    // Every catalog plugin, so the engine leaves a marker for each and the page draws them.
    jsonScript('rd-plugins', PLUGIN_NAMES),
  ].join('\n');
}
