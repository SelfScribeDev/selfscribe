// TikZ pictures in any page, drawn as SVG in the browser: no TeX, no server.
//
//   <script type="module" src="…/tikz.js"></script>
//   <self-tikz>\draw[->] (0,0) -- (2,1) node[right] {hello};</self-tikz>
//
// This file is the renderer and a frame of its own, and nothing else: the look of the app's
// blocks (one stylesheet for every kind of block) is not loaded for a page that draws TikZ
// only. `<self-block type="tikz">` is the same picture inside the app's own block.

import type { ClientPlugin } from 'selfscribe/client';
import { drawTikz, pageColors, themeColors } from 'selfscribe-plugins/tikz-draw';
import { defineElement } from './element.js';
import { mountBlock, type Mounted } from './mount.js';

export type { Mounted } from './mount.js';
export type { SelfElement } from './element.js';

export interface TikzOptions {
  /** `auto` (the default: black and white follow the page's colours) or a diagram theme's name. */
  theme?: string;
}

/** The picture, or what is wrong with the text and on which line (0 when no line is to blame). */
export type TikzSvg = { ok: true; svg: SVGElement; notDrawn: readonly { what: string; line: number }[] } | { ok: false; message: string; line: number };

/**
 * TikZ text in, an SVG element out, nothing added to the page. `notDrawn` names the commands
 * this renderer leaves out (`\foreach`, `\matrix`…), with their lines.
 */
export function tikzSvg(source: string, options: TikzOptions = {}): TikzSvg {
  const drawn = drawTikz(document, source, options);
  return drawn.ok ? { ok: true, svg: drawn.svg, notDrawn: drawn.skipped } : drawn;
}

const STYLE_ID = 'selfscribe-embed-tikz';
const CSS = `
pre.self-tikz{all:unset;display:block;margin:1.35em 0}
.self-tikz-canvas{display:flex;justify-content:center;overflow-x:auto;padding:22px 20px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);border-radius:12px;background:color-mix(in srgb,currentColor 3.5%,transparent)}
.self-tikz-canvas>svg{display:block;max-width:100%;height:auto;flex:0 1 auto;overflow:visible;color:inherit}
.self-tikz-fig{margin:0}
.self-tikz-note,.self-tikz-error{margin:6px 2px 0;font:12px/1.4 system-ui,sans-serif;opacity:.75}
.self-tikz-error{opacity:1;margin:0;padding:10px 12px;border:1px solid color-mix(in srgb,#c62828 45%,transparent);border-left-width:3px;border-radius:8px;font-size:13px}
.self-tikz-error pre{margin:8px 0 0;font:12px/1.5 ui-monospace,Consolas,monospace;white-space:pre-wrap;opacity:.8}
`;

function ensureCss(doc: Document, el: Element): void {
  const add = (parent: ParentNode & Node): void => {
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    parent.appendChild(style);
  };
  if (!doc.getElementById(STYLE_ID)) add(doc.head ?? doc.documentElement);
  const root = el.getRootNode();
  if (root !== doc && root.nodeType === 11 && !(root as ShadowRoot).querySelector(`#${STYLE_ID}`)) add(root as ShadowRoot);
}

/** Calls `fn` (a moment later, once) when the page's theme may have changed. Returns a remover. */
function onThemeChange(doc: Document, fn: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = (): void => {
    clearTimeout(timer);
    timer = setTimeout(fn, 60);
  };
  const view = doc.defaultView;
  const mo = view && 'MutationObserver' in view ? new MutationObserver(fire) : null;
  const opts = { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] };
  mo?.observe(doc.documentElement, opts);
  if (doc.body) mo?.observe(doc.body, opts);
  const media = view?.matchMedia?.('(prefers-color-scheme: dark)');
  media?.addEventListener?.('change', fire);
  return () => {
    clearTimeout(timer);
    mo?.disconnect();
    media?.removeEventListener?.('change', fire);
  };
}

/** The picture in a frame, a note for what was left out, and the mistake with its line. */
function tikzBlock(options: TikzOptions): ClientPlugin {
  const theme = options.theme ?? 'auto';
  const own = themeColors(theme);
  return {
    name: 'tikz',
    hydrate(element) {
      const doc = element.ownerDocument;
      const source = element.textContent ?? '';
      ensureCss(doc, element);
      element.classList.add('self-tikz');
      const make = (tag: string, cls: string, text?: string): HTMLElement => {
        const el = doc.createElement(tag);
        el.className = cls;
        if (text !== undefined) el.textContent = text;
        return el;
      };
      const canvas = make('div', 'self-tikz-canvas');
      if (own) canvas.setAttribute('style', `background:${own.bg};color:${own.fg}`);
      const figure = make('figure', 'self-tikz-fig');
      figure.append(canvas);
      element.replaceChildren(figure);
      const draw = (): boolean => {
        const drawn = drawTikz(doc, source, { theme, page: own ? null : pageColors(canvas) });
        if (!drawn.ok) {
          const card = make('div', 'self-tikz-error', drawn.line > 0 ? `Line ${drawn.line}: ${drawn.message}` : drawn.message);
          card.setAttribute('role', 'alert');
          card.append(make('pre', '', source));
          element.replaceChildren(card);
          return false;
        }
        canvas.replaceChildren(drawn.svg);
        figure.querySelector('.self-tikz-note')?.remove();
        const seen = new Set<string>();
        const left = drawn.skipped.map((k) => (k.line > 0 ? `${k.what} (line ${k.line})` : k.what)).filter((p) => !seen.has(p) && seen.add(p));
        if (left.length) {
          const note = make('figcaption', 'self-tikz-note', `Not drawn: ${left.join(', ')}.`);
          note.setAttribute('role', 'note');
          figure.append(note);
        }
        return true;
      };
      // Its own theme never changes; with the page's colours it is drawn again when they do.
      if (!draw() || own) return undefined;
      return onThemeChange(doc, () => element.isConnected && draw());
    },
  };
}

/**
 * Draws a TikZ picture inside `target`: in a frame, with a note for what was left out and
 * the line of a mistake; its colours follow the page's theme.
 */
export function renderTikz(target: Element, source: string, options: TikzOptions = {}): Mounted {
  return mountBlock(tikzBlock(options), target, source);
}

defineElement('self-tikz', {
  attributes: ['theme'],
  plugin: (el) => tikzBlock({ theme: el.getAttribute('theme') ?? 'auto' }),
});
