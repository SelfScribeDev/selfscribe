// A whole Selfscribe document in any page: its own rules, styles and blocks, read by the same
// engine as the app (WebAssembly, fetched from beside this file) and drawn in the tag.
//
//   <script type="module" src="…/doc.js"></script>
//   <self-doc>
//     <script type="text/plain">
//     # Tides
//     High water at **08:10**.
//     </script>
//   </self-doc>
//
// Or `<self-doc src="notes/tides.self"></self-doc>`. The document is drawn in a shadow root, so
// the page's styles do not reach into it and its own do not leak out; it takes the page's font
// and text colour unless it sets its own.

import { init, parseAsync, render_html, type Diagnostic } from 'selfscribe';
import { dispose, hydrate } from 'selfscribe/client';
import { STYLES_CSS, styleClasses, styleValue, styleWords } from 'selfscribe/styles';
import { registerPlugins, setFields } from 'selfscribe-plugins/core';
import { drawingsIn, loadDrawings, onDark } from './drawings.js';
import { readSource } from './source.js';

export interface DocOptions {
  /** A name for the document, used in messages and for files it names. */
  path?: string;
  /** Draws form controls (`use form`) that can be filled in. Default: on. */
  forms?: boolean;
  /**
   * Where the files the document names are (`use ./house.self`, an include): the address of
   * the document itself, or of its folder. Default: the page's own address.
   */
  base?: string;
  /**
   * A site's own rule file, applied to the document before its own rules, as a folder's
   * default rules are in the app: every post of a blog gets the blog's notations and styles
   * without saying `use`. An address, relative to the page. The tag reads it from its `rules`
   * attribute, else from `<meta name="selfscribe-rules" content="…">` in the page's head.
   */
  rules?: string;
}

/** Texts already fetched for this page, by address: a blog's rule file is read once for all its posts. */
const fetched = new Map<string, Promise<string | null>>();

function fetchText(url: string): Promise<string | null> {
  let got = fetched.get(url);
  if (!got) {
    got = fetch(url).then(
      (res) => (res.ok ? res.text() : null),
      () => null,
    );
    fetched.set(url, got);
  }
  return got;
}

/** The site's rule file named in the page's head, if any. */
function siteRules(doc: Document): string | null {
  return doc.querySelector('meta[name="selfscribe-rules"]')?.getAttribute('content')?.trim() || null;
}

/** A document drawn in a page. */
export interface MountedDoc {
  /** What the engine said about the text: errors and warnings with their lines. */
  readonly diagnostics: readonly Diagnostic[];
  /** Draws another text in its place. */
  update(text: string): Promise<void>;
  destroy(): void;
}

let names: string[] | null = null;

/** Loads the engine and registers the catalog's blocks, once for the page. */
async function ready(): Promise<string[]> {
  await init();
  names ??= registerPlugins().names;
  return names;
}

const BASE_CSS = `
:host{display:block}
.self-doc{overflow-wrap:break-word}
.self-doc img,.self-doc svg{max-width:100%;height:auto}
.self-doc pre{overflow-x:auto}
`;

// After the shared styles. A page in the app fills its window on its own paper; in someone
// else's page it is as tall as its text and, unless the document chose its own page (dark,
// light, paper), it sits on the host's background in the host's font and text colour, with
// greys, borders and wells worked out from that colour so they suit a light page or a dark one.
const HOSTED_CSS = `
.self-page{min-height:0}
.self-page:not(.self-s-dark,.self-s-light,.self-s-paper){
  background-color:transparent;color:inherit;
  --doc-heading:inherit;
  --doc-muted:color-mix(in srgb,currentColor 66%,transparent);
  --doc-border:color-mix(in srgb,currentColor 20%,transparent);
  --doc-quote-bar:color-mix(in srgb,currentColor 30%,transparent);
  --doc-code-bg:color-mix(in srgb,currentColor 9%,transparent);
  --doc-code-fg:inherit;
  --doc-table-head:color-mix(in srgb,currentColor 6%,transparent);
  --doc-mark-bg:color-mix(in srgb,#f2c200 38%,transparent);
  --doc-link:LinkText;
}
.self-page:not(.self-s-dark,.self-s-light,.self-s-paper) .self-doc{
  max-width:none;padding:0;font-family:var(--doc-font,inherit);font-size:inherit;
}
`;

/**
 * Draws the document `source` inside `target` (in a shadow root when the browser has them).
 * Resolves once the page is drawn and its blocks have been started.
 */
export async function renderDocument(target: Element, source: string, options: DocOptions = {}): Promise<MountedDoc> {
  const plugins = await ready();
  const doc = target.ownerDocument;
  const root: ShadowRoot | Element = target.shadowRoot ?? (typeof target.attachShadow === 'function' ? target.attachShadow({ mode: 'open' }) : target);
  let diagnostics: Diagnostic[] = [];
  let live = true;

  // Files the document names are fetched from beside it; the site's rule file from where the
  // page says. Only addresses under those: the engine hands over paths, never `scheme://`.
  const pageUrl = doc.baseURI;
  const docUrl = new URL(options.base ?? pageUrl, pageUrl).href;
  const rules = options.rules ?? siteRules(doc);
  const RULES_KEY = 'site-rules.self';
  const load = (key: string): Promise<string | null> => {
    try {
      if (rules && key === RULES_KEY) return fetchText(new URL(rules, pageUrl).href);
      return fetchText(new URL(key, docUrl).href);
    } catch {
      return Promise.resolve(null);
    }
  };

  async function draw(text: string): Promise<void> {
    if (!live) return;
    const parsed = await parseAsync(text, {
      path: options.path ?? 'page.self',
      plugins,
      forms: options.forms !== false,
      resolver: load,
      ...(rules ? { defaults: [{ key: RULES_KEY, level: 'project' as const }] } : {}),
    });
    if (!live) {
      parsed.free();
      return;
    }
    let html: string;
    let css: string;
    let words: string[];
    let fields: (readonly [string, string])[] = [];
    try {
      ({ html, css } = render_html(parsed));
      fields = (parsed.settings?.values ?? []).map(([k, v]) => [k, v] as const);
      diagnostics = parsed.diagnostics;
      words = styleWords(styleValue(parsed.settings));
    } finally {
      parsed.free();
    }
    dispose(root);
    const style = doc.createElement('style');
    style.textContent = `${BASE_CSS}\n${STYLES_CSS}\n${HOSTED_CSS}\n${css}`;
    const page = doc.createElement('div');
    page.className = `self-page self-base ${styleClasses(words)}`.trim();
    const body = doc.createElement('div');
    body.className = 'self-doc';
    // The engine's HTML: it escapes the text it was given and never emits script.
    body.innerHTML = html;
    // A block's `{{name}}` shows what the document sets, as its text does.
    setFields(body, fields);
    page.append(body);
    root.replaceChildren(style, page);
    const drawings = css.includes('--draw:') ? drawingsIn(css, root) : [];
    if (drawings.length > 0) loadDrawings(drawings, doc);
    // On a dark page the document's palette and drawings take their dark colours.
    if (onDark(body)) {
      body.style.setProperty('color-scheme', 'dark');
      body.style.setProperty('font-palette', 'dark');
    }
    await hydrate(page);
  }

  await draw(source);
  return {
    get diagnostics() {
      return diagnostics;
    },
    update: draw,
    destroy() {
      live = false;
      dispose(root);
      root.replaceChildren();
    },
  };
}

if (typeof customElements !== 'undefined' && !customElements.get('self-doc')) {
  class SelfDoc extends HTMLElement {
    static observedAttributes = ['src'];
    #text: string | null = null;
    #mounted: MountedDoc | null = null;
    #started = false;
    #done!: () => void;
    readonly ready = new Promise<void>((resolve) => (this.#done = resolve));

    connectedCallback(): void {
      if (this.#started) return;
      this.#started = true;
      if (!this.style.display) this.style.display = 'block';
      const go = (): void => void this.#start();
      if (this.ownerDocument.readyState === 'loading') this.ownerDocument.addEventListener('DOMContentLoaded', go, { once: true });
      else go();
    }

    attributeChangedCallback(): void {
      if (this.#mounted) void this.#start();
    }

    get diagnostics(): readonly Diagnostic[] {
      return this.#mounted?.diagnostics ?? [];
    }

    get value(): string {
      return this.#text ?? readSource(this);
    }

    set value(text: string) {
      this.#text = text;
      if (this.#mounted) void this.#mounted.update(text);
      else if (this.#started) void this.#start();
    }

    async #start(): Promise<void> {
      try {
        const src = this.getAttribute('src');
        if (src) {
          const res = await fetch(src);
          if (!res.ok) throw new Error(`${src}: ${res.status}`);
          this.#text = await res.text();
        } else {
          this.#text ??= readSource(this);
        }
        if (this.#mounted) await this.#mounted.update(this.#text);
        else {
          // A document from a file is named after it, and the files it names are beside it.
          const at = src ? new URL(src, this.ownerDocument.baseURI) : null;
          this.#mounted = await renderDocument(this, this.#text, {
            path: at ? decodeURIComponent(at.pathname.replace(/^.*\//, '')) || 'page.self' : 'page.self',
            forms: this.getAttribute('forms') !== 'off',
            ...(at ? { base: at.href } : {}),
            ...(this.getAttribute('rules') ? { rules: this.getAttribute('rules') as string } : {}),
          });
        }
      } catch (e) {
        console.warn('selfscribe: <self-doc> could not be drawn', e);
      } finally {
        this.#done();
      }
    }
  }
  customElements.define('self-doc', SelfDoc);
}
