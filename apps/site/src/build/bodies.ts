// Bodies of the two generated pages: templates and playground.

import { TEMPLATE_INFO, templateDocument } from '../shared/examples.ts';
import { encodeShare } from '../shared/share.ts';
import { pageVarsStyle } from '../shared/page-vars.ts';
import { escapeAttr, escapeText, jsonScript } from './html.ts';
import { codeBlock, type LiveExample, renderExample, renderSource, type TocEntry } from './render.ts';
import type { Diagnostic } from 'selfscribe/node';
import { styleClasses } from 'selfscribe/styles';

export interface TemplateSource {
  name: string;
  source: string;
}

/** A template as the playground offers it: its source plus the sample body. */
export interface PlaygroundTemplate {
  name: string;
  label: string;
  doc: string;
}

/** The playground's first document: short, and every line of it does something you can see. */
const START = `~~~ selfscribe
use markdown
palette  accent  #c2410c  dark #ff8a4c
line  Tip: _   -> aside.tip  { line left 3px accent  pad left 0.8em }
word  NOTE:    -> strong     { accent }
~~~
# Try it here

Change anything on the left and the page follows. The three lines under \`use markdown\`
are the rules this page adds to Markdown.

NOTE: every rule is one line: a pattern, an arrow, and what it becomes.

Tip: add your own. \`word  TODO  -> mark\` highlights every TODO.

TODO: try the other documents in the list above.
`;

export function playgroundTemplates(sources: TemplateSource[]): PlaygroundTemplate[] {
  return [
    { name: 'start', label: 'Start here', doc: START },
    ...TEMPLATE_INFO.map((t) => ({
      name: t.name,
      label: t.label,
      doc: templateDocument(sources.find((s) => s.name === t.name)?.source ?? '', t.sample),
    })),
  ];
}

function pre(text: string): string {
  return `<pre><code>${escapeText(text)}</code></pre>`;
}

function markdown(text: string): string {
  return renderSource(text, { path: 'site/templates.md' }).html;
}

function diagnosticsList(diags: Diagnostic[]): string {
  if (diags.length === 0) return '';
  const items = diags
    .map(
      (d) =>
        `<li class="diag diag-${d.severity}"><span class="diag-sev">${d.severity}</span> <span class="diag-pos">${
          d.file ? `${escapeText(d.file)}:` : ''
        }${d.line}:${d.col}</span> ${escapeText(d.message)}</li>`,
    )
    .join('');
  return `<ul class="diag-list">${items}</ul>`;
}

/**
 * A rendered document in a declarative shadow root, so its CSS and the site's stay apart. A
 * document style (`set style`, D79) wraps it in its page, drawn by the shared styles.css.
 */
export function isolatedPreview(html: string, css: string, style: readonly string[] = [], vars: Record<string, string> = {}): string {
  const rules = css === '' ? '' : `<style>${css.replace(/<\//g, '<\\/')}</style>`;
  const doc = `<div class="self-doc self-preview">${html}</div>`;
  // Every preview is a page of the shared stylesheet: it holds the looks (D79), the data views'
  // base (D82) and the faces rules may use (D131). Its `set currency` and `set dates` ride on
  // the page, for the views the browser draws.
  const varsAttr = Object.keys(vars).length > 0 ? ` style="${escapeAttr(pageVarsStyle(vars))}"` : '';
  const body = `<link rel="stylesheet" href="assets/doc.css"><link rel="stylesheet" href="assets/styles.css">${rules}<div class="${escapeAttr(`self-page ${styleClasses(style)}`.trim())}"${varsAttr}>${doc}</div>`;
  return `<div class="preview-host"><template shadowrootmode="open">${body}</template></div>`;
}

export interface TemplatesPage {
  body: string;
  toc: TocEntry[];
  examples: LiveExample[];
  diagnostics: { name: string; diagnostics: Diagnostic[] }[];
}

export function templatesPage(sources: TemplateSource[]): TemplatesPage {
  const toc: TocEntry[] = [];
  const examples: LiveExample[] = [];
  const diagnostics: TemplatesPage['diagnostics'] = [];
  const parts: string[] = [
    '<h1>Templates</h1>',
    markdown(
      [
        'Eight rule sets ship inside the engine and are imported by bare name, as in `use markdown` (05 §1).',
        'Each is an ordinary `.self` file in `templates/`: below is its source, a sample body, and that sample rendered by the engine at build time.',
        'Press **Try it** on a source to edit the rules and the sample together, or open it in the playground.',
        '',
      ].join('\n'),
    ),
  ];
  for (const t of TEMPLATE_INFO) {
    const source = sources.find((s) => s.name === t.name)?.source ?? '';
    const doc = templateDocument(source, t.sample);
    const r = renderExample(doc);
    diagnostics.push({ name: t.name, diagnostics: r.diagnostics });
    const live: LiveExample = { id: `templates-${examples.length + 1}`, kind: 'document', code: source, source: doc, expectErrors: null };
    examples.push(live);
    toc.push({ level: 2, id: t.name, text: t.label });
    parts.push(
      `<section class="tpl" data-template="${t.name}" aria-labelledby="h-${t.name}">`,
      `<div class="h-wrap" id="${t.name}"><h2 id="h-${t.name}">${escapeText(t.label)} <code class="tpl-use">use ${escapeText(t.name)}</code></h2><a class="h-link" href="#${t.name}" aria-label="Link to ${escapeAttr(t.label)}">#</a></div>`,
      markdown(t.blurb),
      `<p class="tpl-links"><a class="btn-link" href="playground.html#${encodeShare(doc)}">Open in the playground</a></p>`,
      codeBlock(pre(source), `templates/${t.name}.self`, live),
      '<div class="tpl-sample">',
      t.sample === ''
        ? '<div class="tpl-sample-src"><div class="tpl-caption">Sample</div><p class="muted">The template file has its own body.</p></div>'
        : `<div class="tpl-sample-src"><div class="tpl-caption">Sample body</div>${codeBlock(pre(t.sample), 'text', null)}</div>`,
      `<div class="tpl-sample-out"><div class="tpl-caption">Rendered</div>${isolatedPreview(r.html, r.css, [], r.vars)}${diagnosticsList(r.diagnostics)}</div>`,
      '</div>',
      '</section>',
    );
  }
  return { body: parts.join('\n'), toc, examples, diagnostics };
}

export function playgroundBody(templates: PlaygroundTemplate[]): string {
  const options = templates
    .map((t) => `<option value="${escapeAttr(t.name)}">${escapeText(t.label)}</option>`)
    .join('');
  const mode = (m: string, label: string, title: string) =>
    `<button type="button" data-mode="${m}" aria-pressed="${m === 'split'}" title="${escapeAttr(title)}">${label}</button>`;
  return [
    '<main id="main" class="pg" data-mode="split" data-tab="preview">',
    '<h1 class="visually-hidden">Playground</h1>',
    '<div class="pg-toolbar">',
    `<label class="pg-field">Template <select id="pg-template"><option value="">(custom)</option>${options}</select></label>`,
    '<div class="seg" role="group" aria-label="Mode">',
    mode('source', 'Source', 'Source text with rule-driven highlighting'),
    mode('split', 'Split', 'Source and preview side by side, scroll-synced'),
    mode('preview', 'Preview', 'Rendered output only'),
    '</div>',
    '<span class="spacer"></span>',
    '<span id="pg-status" class="pg-status" role="status" aria-live="polite"></span>',
    '<button type="button" id="pg-share" class="btn">Copy share link</button>',
    '<button type="button" id="pg-read-copy" class="btn" title="Copy a link that opens it as a page to read">Copy reader link</button>',
    '<a id="pg-read" class="btn pg-read" href="read.html" title="Open it as a page to read">Read it as a page</a>',
    '</div>',
    '<div class="pg-main">',
    '<section class="pg-editor" aria-label="Editor"><div id="pg-editor" class="pg-editor-host"></div></section>',
    '<section class="pg-right" aria-label="Output">',
    '<div class="tabs" role="tablist">',
    '<button type="button" role="tab" data-tab="preview" aria-selected="true" aria-controls="pg-preview">Preview</button>',
    '<button type="button" role="tab" data-tab="ast" aria-selected="false" aria-controls="pg-ast">AST JSON</button>',
    '</div>',
    '<p class="pg-file-note">The playground draws your text with the engine, which your browser runs only for a page from a web server, not one opened from disk. The examples and the guide read fine from disk.</p>',
    '<div id="pg-preview" class="pg-pane pg-preview" role="tabpanel"></div>',
    '<div id="pg-ast" class="pg-pane pg-ast" role="tabpanel" hidden><p class="pg-ast-note">The document as <code>render_ast</code> returns it (D52). Spans are UTF-8 byte offsets into the source (D53).</p><pre><code></code></pre></div>',
    '</section>',
    '</div>',
    '<section class="pg-diags" aria-label="Diagnostics">',
    '<div class="pg-diags-head"><span class="pg-diags-title">Diagnostics</span> <span id="pg-diag-summary" class="muted">(parsing)</span></div>',
    '<ul id="pg-diag-list" class="diag-list"></ul>',
    '</section>',
    '</main>',
    '<noscript><p class="noscript">The playground needs JavaScript and WebAssembly.</p></noscript>',
    jsonScript('pg-templates', templates),
  ].join('\n');
}
