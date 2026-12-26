// Hybrid mode (06 §1-2): every top-level block not under the selection is replaced by a
// widget showing its HTML. Block replacements change vertical layout, so they come from a
// StateField, and only for blocks inside a window around the viewport (06 §7): a ViewPlugin
// moves the window when the viewport leaves it. Per keystroke the work is proportional to
// the blocks in the window, never to the document.

import { Compartment, type EditorState, type Extension, Facet, RangeSetBuilder, StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, GutterMarker, ViewPlugin, type ViewUpdate, WidgetType, lineNumberWidgetMarker } from '@codemirror/view';
import { foldEffect, foldedRanges, unfoldEffect } from '@codemirror/language';
import { getCore, isDirty } from './state.js';
import { releaseBlock, wasEdited } from './release.js';

/** `source` shows plain highlighted text; `hybrid` renders every block not under the caret. */
export type Mode = 'source' | 'hybrid';

/** The active mode (set through `modeCompartment`). */
export const modeFacet = Facet.define<Mode, Mode>({ combine: (v) => v[0] ?? 'source' });

/** Holds the mode-dependent extensions; `setMode` reconfigures it. */
export const modeCompartment = new Compartment();

/** Lines above and below the viewport that still get widgets. */
export const WINDOW_MARGIN = 150;

/** The document range hybrid widgets are built for. */
export interface HybridWindow {
  from: number;
  to: number;
}

export const setWindowEffect = StateEffect.define<HybridWindow>();

/** The window around [from, to] with `margin` lines on each side. */
export function windowAround(doc: Text, from: number, to: number, margin = WINDOW_MARGIN): HybridWindow {
  const a = doc.lineAt(Math.max(0, Math.min(from, doc.length))).number;
  const b = doc.lineAt(Math.max(0, Math.min(to, doc.length))).number;
  return { from: doc.line(Math.max(1, a - margin)).from, to: doc.line(Math.min(doc.lines, b + margin)).to };
}

export const windowField = StateField.define<HybridWindow>({
  create(state) {
    const head = state.selection.main.head;
    // Before the view has measured anything: the start of the document and the caret.
    const top = windowAround(state.doc, 0, 0, WINDOW_MARGIN * 2);
    const caret = windowAround(state.doc, head, head);
    return caret.from <= top.to ? { from: 0, to: Math.max(top.to, caret.to) } : caret;
  },
  update(w, tr) {
    for (const e of tr.effects) if (e.is(setWindowEffect)) return e.value;
    if (!tr.docChanged) return w;
    return { from: tr.changes.mapPos(w.from, -1), to: tr.changes.mapPos(w.to, 1) };
  },
});

/**
 * Runs the host's client plugins (Mermaid, math, ...) inside a widget, like the preview does
 * (D75). May return a promise; it is never awaited on the keystroke path.
 */
export type Hydrate = (el: HTMLElement) => void | Promise<unknown>;

/** The host's hydrate function (`selfscribe({ hydrate })`). */
export const hydrateFacet = Facet.define<Hydrate, Hydrate | null>({ combine: (v) => v[v.length - 1] ?? null });

/**
 * Whether heading widgets show their numbers (the `numbered` document style, D79); set
 * through `headingNumbersCompartment` (`setHeadingNumbers`).
 */
export const headingNumbersFacet = Facet.define<boolean, boolean>({ combine: (v) => v.some(Boolean) });
export const headingNumbersCompartment = new Compartment();

/** Shows or hides the numbers of heading widgets (D79). */
export function setHeadingNumbers(view: EditorView, on: boolean): void {
  if (headingNumbersCompartment.get(view.state) === undefined) {
    view.dispatch({ effects: StateEffect.appendConfig.of(headingNumbersCompartment.of(headingNumbersFacet.of(on))) });
    return;
  }
  if (view.state.facet(headingNumbersFacet) === on) return;
  view.dispatch({ effects: headingNumbersCompartment.reconfigure(headingNumbersFacet.of(on)) });
}

/** Whether hybrid mode shows syntax (D75); set through the syntax compartment. */
export const showSyntaxFacet = Facet.define<boolean, boolean>({ combine: (v) => v.some(Boolean) });

/** True when `state` is in hybrid mode with syntax shown. */
export function syntaxShown(state: EditorState): boolean {
  return state.facet(showSyntaxFacet) && state.facet(modeFacet) === 'hybrid';
}

/** Block HTML whose output is not only text: it gets a rendered widget under its source (D75). */
export const NON_TEXT = /data-self-plugin|<(?:img|table|hr|svg|iframe|video|audio|canvas|picture|object)\b/i;
const NON_TEXT_SELECTOR = '[data-self-plugin], img, table, hr, svg, iframe, video, audio, canvas, picture, object';

/** `replace`: the widget stands in for the block's lines. `below`: it follows the block's source. */
export type WidgetKind = 'replace' | 'below';

/** The HTML each widget content host was filled from. */
const filledWith = new WeakMap<HTMLElement, string>();
/** Pending deferred swaps (the new content hydrates before it replaces the old). */
const pendingSwap = new WeakMap<HTMLElement, object>();
/** The content being hydrated for a pending swap, released if the swap never happens. */
const stagingOf = new WeakMap<HTMLElement, HTMLElement>();

/** Releases a pending swap's staged content (a newer fill or the widget's end replaced it). */
function dropStaging(host: HTMLElement): void {
  const staging = stagingOf.get(host);
  if (!staging) return;
  stagingOf.delete(host);
  releaseBlock(staging);
}

/**
 * Hydrated content of widgets that left the view, by HTML: a widget built again for the same
 * HTML (the caret passed through its block, or it scrolled back into the window) takes it back
 * instead of running the plugins again, so a diagram does not flash or change height.
 */
const hydratedCache = new Map<string, Node[]>();
const CACHE_SIZE = 48;

/** Releases the children of `host` that are not among `keep` (they are thrown away). */
function releaseReplaced(host: Element, keep: readonly Node[]): void {
  const kept = new Set(keep);
  for (const child of Array.from(host.childNodes)) if (!kept.has(child)) releaseBlock(child);
}

function stash(html: string, host: HTMLElement): void {
  if (!host.querySelector('[data-self-hydrated="done"]')) return;
  // An older copy of the same HTML is replaced: it goes for good.
  const before = hydratedCache.get(html);
  if (before) for (const n of before) if (n.parentNode !== host) releaseBlock(n);
  hydratedCache.delete(html);
  hydratedCache.set(html, Array.from(host.childNodes));
  while (hydratedCache.size > CACHE_SIZE) {
    const oldest = hydratedCache.keys().next().value;
    if (oldest === undefined) break;
    for (const n of hydratedCache.get(oldest) ?? []) releaseBlock(n);
    hydratedCache.delete(oldest);
  }
}

function unstash(html: string, doc: Document): Node[] | null {
  const nodes = hydratedCache.get(html);
  if (!nodes) return null;
  hydratedCache.delete(html);
  return nodes.every((n) => n.ownerDocument === doc) ? nodes : null;
}

/** Drops cached hydrated widget content (for example after plugin settings changed). */
export function clearHydratedCache(): void {
  for (const nodes of hydratedCache.values()) for (const n of nodes) releaseBlock(n);
  hydratedCache.clear();
}

/** A paragraph (or figure) holding nothing but non-text output, like `<p><img></p>`. */
function onlyNonText(el: Element): boolean {
  if (el.matches(NON_TEXT_SELECTOR)) return true;
  if (!/^(P|FIGURE|DIV|CENTER|SPAN|A)$/.test(el.tagName)) return false;
  let found = false;
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === 3) {
      if ((child.textContent ?? '').trim() !== '') return false;
    } else if (child.nodeType === 1) {
      if (!onlyNonText(child as Element)) return false;
      found = true;
    }
  }
  return found;
}

/**
 * The nodes a widget shows for `html`. A `below` widget of a block that also has text (a
 * paragraph with an image or inline math) shows only its non-text parts, in a row.
 */
function contentFor(html: string, kind: WidgetKind, doc: Document): { nodes: Node[]; bare: boolean } {
  const tpl = doc.createElement('template');
  tpl.innerHTML = html;
  const root = tpl.content;
  if (kind === 'replace') return { nodes: Array.from(root.childNodes), bare: false };
  const elements = Array.from(root.children);
  const bare = elements.length > 0 && elements.every((e) => e.tagName === 'HR');
  if (elements.length > 0 && elements.every(onlyNonText)) return { nodes: Array.from(root.childNodes), bare };
  const strip = doc.createElement('div');
  strip.className = 'self-hybrid-strip';
  for (const el of Array.from(root.querySelectorAll(NON_TEXT_SELECTOR))) {
    if (el.parentElement?.closest(NON_TEXT_SELECTOR)) continue;
    strip.appendChild(el);
  }
  return { nodes: [strip], bare: false };
}

function runHydrate(hydrate: Hydrate | null, el: HTMLElement): Promise<unknown> {
  if (!hydrate) return Promise.resolve();
  try {
    return Promise.resolve(hydrate(el)).catch(() => undefined);
  } catch {
    // A failing host must not break the editor.
    return Promise.resolve();
  }
}

/** How long a changed widget keeps its old hydrated content while the new one hydrates. */
const SWAP_TIMEOUT = 1500;

function hostOf(dom: HTMLElement): HTMLElement | null {
  return dom.dataset.kind === 'below' ? (dom.firstElementChild as HTMLElement | null) : dom;
}

/** A rendered top-level block. Equal HTML means the DOM is reused. */
export class BlockWidget extends WidgetType {
  constructor(
    readonly html: string,
    readonly folded: boolean,
    /** Source lines the block spans (before folding): the widget is at least this tall. */
    readonly lines = 1,
    readonly kind: WidgetKind = 'replace',
    /** A heading's number under the `numbered` document style (D79). */
    readonly num: string | null = null,
  ) {
    super();
  }

  override eq(other: BlockWidget): boolean {
    return other.html === this.html && other.folded === this.folded && other.lines === this.lines && other.kind === this.kind && other.num === this.num;
  }

  toDOM(view: EditorView): HTMLElement {
    const doc = view.dom.ownerDocument;
    const dom = doc.createElement('div');
    dom.dataset.kind = this.kind;
    const host = this.kind === 'below' ? dom.appendChild(doc.createElement('div')) : dom;
    if (this.kind === 'below') host.className = 'self-hybrid-card';
    const kept = unstash(this.html, doc);
    if (kept) {
      host.replaceChildren(...kept);
      filledWith.set(host, this.html);
      const els = kept.filter((n): n is Element => n.nodeType === 1);
      dom.classList.toggle('self-hybrid-bare', this.kind === 'below' && els.length > 0 && els.every((e) => e.tagName === 'HR'));
    } else this.fill(dom, host, view);
    this.frame(dom, host);
    // Clicking a widget puts the caret at the block start, which reveals its source (a widget
    // below the source: at the block end). Buttons in plugin output keep working.
    dom.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (interactive(e.target)) return;
      e.preventDefault();
      // Ctrl/Cmd on a link follows it: showing the source here would take the link away first.
      if ((e.ctrlKey || e.metaKey) && (e.target as Element | null)?.closest?.('a[href]')) return;
      const pos = view.posAtDOM(dom);
      view.dispatch({ selection: { anchor: pos } });
      view.focus();
    });
    // Links and form controls in the rendered HTML do not act while editing (Ctrl/Cmd-click does).
    dom.addEventListener('click', (e) => {
      if (interactive(e.target)) return;
      if (!(e.ctrlKey || e.metaKey)) e.preventDefault();
    });
    return dom;
  }

  override updateDOM(dom: HTMLElement, view: EditorView): boolean {
    if (dom.dataset.kind !== this.kind) return false;
    const host = hostOf(dom);
    if (!host) return false;
    host.querySelector('.self-hybrid-fold')?.remove();
    if (filledWith.get(host) !== this.html) this.fill(dom, host, view);
    this.frame(dom, host);
    return true;
  }

  override destroy(dom: HTMLElement): void {
    const host = hostOf(dom);
    if (!host) return;
    if (pendingSwap.has(host)) {
      // Gone while its new content was still being drawn: neither is kept.
      pendingSwap.delete(host);
      dropStaging(host);
      releaseBlock(host);
      return;
    }
    host.querySelector('.self-hybrid-fold')?.remove();
    const html = filledWith.get(host);
    // Kept for a cheap remount when hydrated; otherwise gone for good.
    if (html !== undefined && host.querySelector('[data-self-hydrated="done"]') && !wasEdited(host)) stash(html, host);
    else releaseBlock(host);
  }

  /** Fills `host` with this widget's HTML and hydrates it. */
  private fill(dom: HTMLElement, host: HTMLElement, view: EditorView): void {
    const doc = dom.ownerDocument;
    const hydrate = view.state.facet(hydrateFacet);
    const { nodes, bare } = contentFor(this.html, this.kind, doc);
    dom.classList.toggle('self-hybrid-bare', bare);
    const old = filledWith.get(host);
    filledWith.set(host, this.html);
    // The old content was hydrated and the new one will be: keep the old until the new is
    // ready, so an edited diagram does not collapse to its source text and grow back.
    if (hydrate && old !== undefined && this.html.includes('data-self-plugin') && host.querySelector('[data-self-hydrated="done"]')) {
      const staging = doc.createElement('div');
      staging.append(...nodes);
      dropStaging(host);
      stagingOf.set(host, staging);
      const token = {};
      pendingSwap.set(host, token);
      dom.classList.add('self-hybrid-updating');
      const swap = (): void => {
        if (pendingSwap.get(host) !== token) return;
        pendingSwap.delete(host);
        stagingOf.delete(host);
        dom.classList.remove('self-hybrid-updating');
        const fold = host.querySelector('.self-hybrid-fold');
        const next = Array.from(staging.childNodes);
        releaseReplaced(host, fold ? [...next, fold] : next);
        host.replaceChildren(...next);
        if (fold) appendFold(host, fold);
      };
      void runHydrate(hydrate, staging).then(swap);
      setTimeout(swap, SWAP_TIMEOUT);
      return;
    }
    pendingSwap.delete(host);
    dropStaging(host);
    dom.classList.remove('self-hybrid-updating');
    releaseReplaced(host, nodes);
    host.replaceChildren(...nodes);
    void runHydrate(hydrate, host);
  }

  /** Classes, the minimum height and the fold marker. */
  private frame(dom: HTMLElement, host: HTMLElement): void {
    const keep = ['self-hybrid-bare', 'self-hybrid-updating'].filter((c) => dom.classList.contains(c));
    const base = this.kind === 'below' ? ['self-hybrid-block', 'self-hybrid-below'] : ['self-hybrid-block'];
    dom.className = [...base, ...(this.folded ? ['self-hybrid-folded'] : []), ...keep].join(' ');
    // No layout jump on reveal: the widget keeps the height of the lines it replaces.
    if (this.kind === 'replace') dom.style.setProperty('--self-lines', String(this.lines));
    // A heading's number (D79), drawn by the document styles' `[data-self-num]::before`.
    const head = host.firstElementChild;
    if (head && /^H[2-4]$/.test(head.tagName)) {
      if (this.num === null) head.removeAttribute('data-self-num');
      else if (head.getAttribute('data-self-num') !== this.num) head.setAttribute('data-self-num', this.num);
    }
    if (this.folded) {
      const more = dom.ownerDocument.createElement('span');
      more.className = 'self-hybrid-fold';
      more.textContent = '…';
      more.title = 'folded';
      appendFold(host, more);
    }
  }

  override ignoreEvent(): boolean {
    return true;
  }
}

/**
 * Plugin output the user can operate (a "Load" button, a form control, or an element marked
 * `data-self-interactive`, like a data view or a code block's Copy bar, D84), a details summary
 * and media players keep their events.
 */
function interactive(target: EventTarget | null): boolean {
  const el = target as Element | null;
  return !!el?.closest?.(
    '[data-self-interactive], [data-self-plugin] button, [data-self-plugin] input, [data-self-plugin] select, [data-self-plugin] textarea, [data-self-plugin] summary, details > summary, video, audio',
  );
}

function appendFold(host: HTMLElement, more: Element): void {
  // Inline after the header text when the block is a heading or paragraph.
  const last = host.lastElementChild;
  (last && /^(H[1-6]|P|DT|SUMMARY)$/.test(last.tagName) ? last : host).appendChild(more);
}

/** One block replacement, for tests and tools. */
export interface HybridRange {
  from: number;
  to: number;
  html: string;
  folded: boolean;
  /** Source lines of the block itself (a folded block's header block). */
  lines: number;
  /** `below` with syntax shown: a widget after the block's source, not over it (D75). */
  kind?: WidgetKind;
  /** A heading's number when heading numbers are on (D79). */
  num?: string | null;
}

/**
 * The blocks hybrid mode replaces in `state`: blocks in the window, extended to whole lines,
 * minus those intersecting the selection or edited since the last result. A block whose
 * last line starts a folded range absorbs it; blocks inside a folded range are skipped.
 *
 * With syntax shown nothing is replaced: blocks whose output is not text get a `below`
 * widget after their last line, even under the caret or while edited (it keeps the last
 * rendered HTML until the next result), so typing never moves the lines around.
 */
export function hybridRanges(state: EditorState): HybridRange[] {
  const core = getCore(state);
  const out: HybridRange[] = [];
  if (!core.result) return out;
  const doc = state.doc;
  const win = state.field(windowField, false) ?? { from: 0, to: doc.length };
  const sel = state.selection.ranges;
  const folded = foldedRanges(state);
  const syntax = syntaxShown(state);
  const numbered = state.facet(headingNumbersFacet);
  let lastTo = -1;
  core.blocks.between(win.from, win.to, (bFrom, bTo, value) => {
    const from = doc.lineAt(bFrom).from;
    let to = doc.lineAt(bTo).to;
    if (from <= lastTo) return;
    let inside = false;
    let foldTo = -1;
    folded.between(from, to, (fFrom, fTo) => {
      if (fFrom < from && fTo >= to) inside = true;
      else if (fFrom >= from && fFrom <= to && fTo > to) foldTo = Math.max(foldTo, fTo);
    });
    if (inside) return;
    const lines = doc.lineAt(to).number - doc.lineAt(from).number + 1;
    if (syntax) {
      if (!NON_TEXT.test(value.html)) return;
      if (foldTo > to) to = doc.lineAt(Math.min(foldTo, doc.length)).to;
      out.push({ from, to, html: value.html, folded: false, lines, kind: 'below' });
      lastTo = to;
      return;
    }
    const isFolded = foldTo > to;
    if (isFolded) to = doc.lineAt(Math.min(foldTo, doc.length)).to;
    for (const r of sel) if (r.from <= to && r.to >= from) return;
    if (isDirty(core.dirty, from, to)) return;
    out.push({ from, to, html: value.html, folded: isFolded, lines, ...(numbered && value.num !== null ? { num: value.num } : {}) });
    lastTo = to;
  });
  return out;
}

function buildHybrid(state: EditorState): DecorationSet {
  const ranges = hybridRanges(state);
  if (ranges.length === 0) return Decoration.none;
  const b = new RangeSetBuilder<Decoration>();
  for (const r of ranges) {
    if (r.kind === 'below') b.add(r.to, r.to, Decoration.widget({ widget: new BlockWidget(r.html, false, r.lines, 'below'), block: true, side: 1 }));
    else b.add(r.from, r.to, Decoration.replace({ widget: new BlockWidget(r.html, r.folded, r.lines, 'replace', r.num ?? null), block: true }));
  }
  return b.finish();
}

export const hybridField = StateField.define<DecorationSet>({
  create: buildHybrid,
  update(deco, tr) {
    const relevant =
      tr.docChanged ||
      tr.selection !== undefined ||
      tr.reconfigured ||
      getCore(tr.state) !== getCore(tr.startState) ||
      tr.state.field(windowField, false) !== tr.startState.field(windowField, false) ||
      tr.effects.some((e) => e.is(foldEffect) || e.is(unfoldEffect));
    return relevant ? buildHybrid(tr.state) : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Window moves allowed in a burst before the tracker backs off (see `check`). */
const MAX_MOVES = 12;

/** Next frame, or a macrotask where there are no frames (tests, hidden tabs keep working). */
function nextFrame(fn: () => void): void {
  const raf = (globalThis as { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
  let ran = false;
  const once = () => {
    if (ran) return;
    ran = true;
    fn();
  };
  if (raf) raf(once);
  // A hidden tab gets no frames; the timer runs it anyway.
  setTimeout(once, 50);
}

/**
 * Moves the window when the viewport leaves it. A move changes which blocks are widgets, which
 * changes heights and so the viewport, which can ask for another move. Moves therefore wait for
 * the next frame (never a microtask: a microtask chain would never let the page paint or take
 * input), and a burst of more than MAX_MOVES moves without a pause backs off for a second, so
 * an oscillation on a huge document costs a little flicker instead of a frozen tab.
 */
const windowTracker = ViewPlugin.fromClass(
  class {
    queued = false;
    done = false;
    moves = 0;
    burstStart = 0;
    constructor(readonly view: EditorView) {
      this.check();
    }
    update(u: ViewUpdate): void {
      if (u.viewportChanged || u.docChanged) this.check();
    }
    check(): void {
      if (this.queued || this.contained()) return;
      const now = Date.now();
      if (now - this.burstStart > 1000) {
        this.burstStart = now;
        this.moves = 0;
      }
      this.queued = true;
      const delay = this.moves >= MAX_MOVES ? 1000 : 0;
      const move = () => {
        this.queued = false;
        if (this.done || this.contained()) return;
        this.moves++;
        const { from, to } = this.view.viewport;
        this.view.dispatch({ effects: setWindowEffect.of(windowAround(this.view.state.doc, from, to)) });
      };
      // Dispatching inside an update is not allowed; do it on the next frame.
      if (delay > 0) setTimeout(() => nextFrame(move), delay);
      else nextFrame(move);
    }
    contained(): boolean {
      const w = this.view.state.field(windowField, false);
      const { from, to } = this.view.viewport;
      return !w || (from >= w.from && to <= w.to);
    }
    destroy(): void {
      this.done = true;
    }
  },
);

/** `editor hide` (D20): that rule's delimiters vanish in hybrid mode, except on selected lines and with syntax shown. */
const hidePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildHidden(view);
    }
    update(u: ViewUpdate): void {
      if (
        u.docChanged ||
        u.selectionSet ||
        u.viewportChanged ||
        getCore(u.state) !== getCore(u.startState) ||
        u.state.facet(showSyntaxFacet) !== u.startState.facet(showSyntaxFacet)
      ) {
        this.decorations = buildHidden(u.view);
      }
    }
  },
  { decorations: (v) => v.decorations },
);

function buildHidden(view: EditorView): DecorationSet {
  const { hidden } = getCore(view.state);
  // Show syntax shows every delimiter.
  if (hidden.size === 0 || view.state.facet(showSyntaxFacet)) return Decoration.none;
  const doc = view.state.doc;
  const sel = view.state.selection.ranges;
  const b = new RangeSetBuilder<Decoration>();
  let last = -1;
  for (const vr of view.visibleRanges) {
    hidden.between(vr.from, vr.to, (from, to, deco) => {
      if (from < last) return;
      const line = doc.lineAt(from);
      if (to > line.to) return;
      for (const r of sel) if (r.from <= line.to && r.to >= line.from) return;
      b.add(from, to, deco);
      last = to;
    });
  }
  return b.finish();
}

/** Keeps the result's CSS in one `<style>` owned by the view, rewritten only when it changes. */
const cssPlugin = ViewPlugin.fromClass(
  class {
    style: HTMLStyleElement | null = null;
    css: string | null = null;
    constructor(readonly view: EditorView) {
      this.sync();
    }
    update(u: ViewUpdate): void {
      if (getCore(u.state).generation !== getCore(u.startState).generation) this.sync();
    }
    sync(): void {
      const css = getCore(this.view.state).result?.css ?? '';
      if (css === this.css) return;
      this.css = css;
      if (!this.style) {
        const root = this.view.root as Document | ShadowRoot;
        this.style = this.view.dom.ownerDocument.createElement('style');
        this.style.setAttribute('data-selfscribe', 'hybrid');
        const head = (root as Partial<Document>).head;
        const parent: Node = head ?? root;
        parent.appendChild(this.style);
      }
      this.style.textContent = css;
    }
    destroy(): void {
      this.style?.remove();
      this.style = null;
    }
  },
);

class LineNumber extends GutterMarker {
  constructor(readonly n: number) {
    super();
  }
  override eq(other: GutterMarker): boolean {
    return other instanceof LineNumber && other.n === this.n;
  }
  override toDOM(view: EditorView): Node {
    return view.dom.ownerDocument.createTextNode(String(this.n));
  }
}

/** With `lineNumbers()`, a block widget shows the number of its first line. */
const widgetLineNumbers = lineNumberWidgetMarker.of((view, widget, block) =>
  widget instanceof BlockWidget && widget.kind === 'replace' ? new LineNumber(view.state.doc.lineAt(block.from).number) : null,
);

/** The extensions of `mode`, for `modeCompartment`. */
export function modeExtension(mode: Mode): Extension {
  if (mode === 'source') return modeFacet.of('source');
  return [
    modeFacet.of('hybrid'),
    EditorView.editorAttributes.of({ class: 'self-hybrid' }),
    // The document's `class NAME { css }` and palette reach elements inside `.self-palette`.
    EditorView.contentAttributes.of({ class: 'self-palette' }),
    windowField,
    hybridField,
    windowTracker,
    hidePlugin,
    cssPlugin,
    widgetLineNumbers,
  ];
}

/** The mode of `state` (`source` when the extension is absent). */
export function getMode(state: EditorState): Mode {
  return state.facet(modeFacet);
}
