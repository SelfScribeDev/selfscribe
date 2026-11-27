// Preview HTML with block spans, a virtualised preview for large documents, and scroll sync
// between the editor and a preview by those spans (06 §1 split mode, 06 §7).

import { EditorView } from '@codemirror/view';
import { releaseBlock, wasEdited } from './release.js';

/** A top-level block as the engine gives it (D65): its UTF-16 span and its HTML. */
export interface PreviewBlock {
  from: number;
  to: number;
  html: string;
}

/** What a preview shows: the document's CSS and its blocks (a `WorkerResult` is one). */
export interface PreviewContent {
  css: string;
  blocks: readonly PreviewBlock[];
}

function escapeCss(css: string): string {
  // The engine never emits `<` in CSS (D41); guard the closing tag anyway.
  return css.replace(/<\/(style)/gi, '<\\/$1');
}

function wrapBlock(b: PreviewBlock): string {
  return `<div class="self-block" data-from="${b.from}" data-to="${b.to}">${b.html}</div>`;
}

/**
 * Preview HTML: the CSS in a `<style>` and each top-level block wrapped in
 * `<div class="self-block" data-from="N" data-to="M">` (UTF-16) for scroll sync and clicks.
 */
export function previewHtml(result: PreviewContent): string {
  let out = `<style>${escapeCss(result.css)}</style>\n`;
  for (const b of result.blocks) out += `${wrapBlock(b)}\n`;
  return out;
}

/** A vertical segment: a block's top and bottom in some scroll coordinate. */
export interface Segment {
  top: number;
  bottom: number;
}

/**
 * Maps offset `y` in the source coordinate to the destination, given `n` blocks whose
 * segments are `src(i)` and `dst(i)` (both in document order). Inside a block the relative
 * position is kept; in the gap between blocks it is interpolated; before the first block
 * it scales from 0; after the last it moves one to one. Only O(log n) segments are read.
 */
export function mapOffset(y: number, n: number, src: (i: number) => Segment, dst: (i: number) => Segment): number {
  if (n === 0) return y;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (src(mid).top <= y) lo = mid + 1;
    else hi = mid;
  }
  const i = lo - 1;
  if (i < 0) {
    const s0 = src(0);
    const d0 = dst(0);
    return s0.top > 0 ? (Math.max(0, y) / s0.top) * d0.top : d0.top;
  }
  const s = src(i);
  const d = dst(i);
  if (y <= s.bottom) {
    const span = s.bottom - s.top;
    const f = span > 0 ? (y - s.top) / span : 0;
    return d.top + f * (d.bottom - d.top);
  }
  if (i + 1 >= n) return d.bottom + (y - s.bottom);
  const sn = src(i + 1);
  const dn = dst(i + 1);
  const gap = sn.top - s.bottom;
  const f = gap > 0 ? (y - s.bottom) / gap : 0;
  return d.bottom + f * (dn.top - d.bottom);
}

// ---------------------------------------------------------------- virtualised preview

/**
 * Block positions for scroll sync, in the scroller's content coordinates (the coordinates of
 * its `scrollTop`). `VirtualPreview` implements it; `syncScroll` reads it.
 */
export interface PreviewGeometry {
  /** Number of blocks. */
  count(): number;
  /** Source span of block `i` (UTF-16). */
  span(i: number): { from: number; to: number };
  /** Vertical extent of block `i`: measured when it has been mounted, estimated otherwise. */
  segment(i: number): Segment;
  /** Called when the blocks change (a new result). Returns an unsubscribe function. */
  onChange(listener: () => void): () => void;
  /** True while the scroller's current scroll event was caused by the geometry itself. */
  ownScroll(): boolean;
}

/** How `VirtualPreview` reads layout. The default uses `getBoundingClientRect`. */
export interface PreviewLayout {
  /** Top of `el`'s border box in the scroller's content coordinates. */
  top(el: Element): number;
  /** Height of `el`'s border box. */
  height(el: Element): number;
  /** Height of the scroller's viewport. */
  viewport(): number;
  /** The scroller's scroll height (to keep a view scrolled to the end there). */
  scrollHeight?(): number;
  /**
   * Runs `read`, which only reads tops and heights and changes nothing: the layout may read
   * what all of them share (where the scroller is) once for the whole run.
   */
  batch?(read: () => void): void;
}

export interface VirtualPreviewOptions {
  /** Pixels kept mounted above and below the viewport. Default: the viewport height, at least 600. */
  overscan?: number;
  /** Called with each newly created block element that holds plugin output (`data-self-plugin`). */
  hydrate?: (el: HTMLElement) => void;
  /**
   * Which blocks `hydrate` runs on, by their HTML. Default: blocks with a `data-self-plugin`
   * marker. Hosts widen it for plugins that claim ordinary output (code blocks, D84) and for
   * local images (D85).
   */
  needsHydrate?: (html: string) => boolean;
  /**
   * Called with each newly created block element before it enters the DOM (then `hydrate`
   * runs on it). A host can drop static output that hydration replaces anyway, so the browser
   * never lays it out: a data view's first 1000 rows (v1.5 X3).
   */
  prepare?: (el: HTMLElement) => void;
  /**
   * Called with every block element placed in the DOM and its index, reused or new, so a host
   * can mark blocks by position (heading numbers and the drop cap of document styles, D79).
   * Must be cheap and idempotent; `redecorate` runs it again on the mounted blocks.
   */
  decorate?: (el: HTMLElement, index: number) => void;
  /** Layout reads (tests). */
  layout?: PreviewLayout;
}

/** Hydrated block elements kept after they scroll away, so coming back does not re-run plugins. */
const SPARE_MAX = 64;
/** A new result's blocks are searched for the old anchor within this many indices. */
const ANCHOR_WINDOW = 4000;
const PLUGIN_MARK = 'data-self-plugin';

function kindOf(html: string): string {
  const m = /^<([a-zA-Z][a-zA-Z0-9-]*)/.exec(html);
  return m ? (m[1] as string).toLowerCase() : '';
}

interface Anchor {
  index: number;
  /** The block's top relative to the viewport top. */
  offset: number;
}

/**
 * A preview that keeps only the blocks in and near the viewport in the DOM (track L). The
 * others are two spacers whose heights come from a height per block: measured once a block
 * has been mounted (cached by its HTML string, so an unchanged block keeps its height across
 * results), estimated from its element kind and HTML length until then. Positions are
 * anchored to the block at the top of the viewport, so nothing on screen moves while
 * estimates become measurements: the top spacer absorbs the difference, and `scrollTop`
 * changes only when it cannot (at the very top). Block elements are reused by HTML across
 * results, so hydrated plugin output (Mermaid SVG, math) survives edits elsewhere, and
 * `hydrate` runs only on mounted blocks; hydrated blocks that scroll away are kept aside
 * for a cheap remount.
 *
 * The preview owns `content`'s children: a `<style>` with the document CSS, the top spacer
 * (only while blocks above are unmounted, so `:first-of-type` rules still see the first
 * block), the mounted `.self-block` wrappers (`data-from` / `data-to`, as `previewHtml` writes
 * them) and the bottom spacer.
 */
export class VirtualPreview implements PreviewGeometry {
  private blocks: readonly PreviewBlock[] = [];
  private css: string | null = null;
  /** Slot height of each block (its top to the next block's top), measured or estimated. */
  private h = new Float64Array(0);
  private known = new Uint8Array(0);
  /** Prefix sums of `h`: `tops[i]` is block i's top relative to block 0 (estimated layout). */
  private tops = new Float64Array(1);
  private topsDirty = false;
  private readonly heights = new Map<string, number>();
  private readonly kinds = new Map<string, { h: number; len: number }>();
  private start = 0;
  private end = 0;
  private els: HTMLElement[] = [];
  /** Tops of the mounted blocks (content coordinates), from the last measure. */
  private pos: number[] = [];
  /** Top of block 0, or of the top spacer. */
  private origin = 0;
  /** The top spacer's height and the collapsed margin between it and the first mounted block. */
  private spacerH = 0;
  private gap = 0;
  private pool = new Map<string, HTMLElement[]>();
  private readonly spare = new Map<string, HTMLElement>();
  private readonly keys = new WeakMap<Element, string>();
  /** Long list blocks, whose items are windowed too (see `ListWindow`). */
  private readonly lists = new WeakMap<Element, ListWindow>();
  private readonly style: HTMLStyleElement;
  private readonly topSpacer: HTMLElement;
  private readonly bottomSpacer: HTMLElement;
  private zoom = 1;
  private lastSet: number | null = null;
  private eventOwn = false;
  private rendering = false;
  private expanded = false;
  /** Every block mounted, not only those near the viewport (see `setMountAll`). */
  private all = false;
  /** In `all` mode, heights must be measured again at the next render. */
  private allDirty = true;
  private destroyed = false;
  private width = -1;
  private readonly listeners = new Set<() => void>();
  private readonly ro: ResizeObserver | null;
  private readonly roSizes = new WeakMap<Element, number>();
  private readonly layout: PreviewLayout;
  private readonly onScroll: () => void;

  constructor(
    readonly scroller: HTMLElement,
    readonly content: HTMLElement,
    private readonly options: VirtualPreviewOptions = {},
  ) {
    const doc = content.ownerDocument;
    this.style = doc.createElement('style');
    this.topSpacer = doc.createElement('div');
    this.bottomSpacer = doc.createElement('div');
    for (const sp of [this.topSpacer, this.bottomSpacer]) {
      sp.className = 'self-vp-spacer';
      sp.setAttribute('aria-hidden', 'true');
      sp.style.height = '1px';
    }
    content.replaceChildren(this.style, this.bottomSpacer);
    // The scroller's own place, read once while a batch of blocks is measured (it was read
    // twice per block: a hundred extra reads for every change of the text).
    let base: number | null = null;
    const baseNow = (): number => scroller.scrollTop - scroller.getBoundingClientRect().top;
    this.layout = options.layout ?? {
      top: (el) => el.getBoundingClientRect().top + (base ?? baseNow()),
      height: (el) => el.getBoundingClientRect().height,
      viewport: () => scroller.clientHeight,
      scrollHeight: () => scroller.scrollHeight,
      batch: (read) => {
        base = baseNow();
        try {
          read();
        } finally {
          base = null;
        }
      },
    };
    this.onScroll = () => {
      const own = this.lastSet !== null && Math.abs(this.scroller.scrollTop - this.lastSet) < 1;
      this.eventOwn = own;
      if (own || this.rendering) return;
      this.lastSet = null;
      this.render();
    };
    // Capture: at the target this runs before ordinary listeners, so scroll sync can ask
    // `ownScroll()` about the event it is handling.
    scroller.addEventListener('scroll', this.onScroll, { passive: true, capture: true });
    const RO = doc.defaultView?.ResizeObserver;
    this.ro = RO ? new RO((entries) => this.resized(entries)) : null;
    this.ro?.observe(content);
  }

  // ------------------------------------------------------------ public

  /** Shows `content` (a new result), reusing the elements of unchanged blocks. */
  set(content: PreviewContent | null): void {
    if (this.destroyed) return;
    const css = content?.css ?? '';
    const blocks = content?.blocks ?? [];
    if (blocks === this.blocks && css === this.css) return;
    // Parked blocks the new content does not have (another document, or none) are let go now,
    // not when the cap pushes them out: a closed document's blocks are not kept.
    if (this.spare.size > 0) {
      const live = new Set(blocks.map((b) => b.html));
      for (const [key, el] of this.spare) {
        if (live.has(key)) continue;
        this.spare.delete(key);
        releaseBlock(el);
      }
    }
    if (css !== this.css) {
      this.css = css;
      this.style.textContent = escapeCss(css);
    }
    const anchor = this.mountedAnchor(this.scroller.scrollTop);
    const anchorEl = anchor ? this.els[anchor.index - this.start] : undefined;
    const anchorKey = anchorEl ? this.keys.get(anchorEl) : undefined;
    // The mounted elements become a pool the new blocks draw from by HTML.
    this.pool = new Map();
    for (const el of this.els) {
      const key = this.keys.get(el) ?? '';
      const list = this.pool.get(key);
      if (list) list.push(el);
      else this.pool.set(key, [el]);
    }
    this.els = [];
    this.pos = [];
    this.start = this.end = 0;
    this.blocks = blocks;
    const n = blocks.length;
    this.h = new Float64Array(n);
    this.known = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const html = (blocks[i] as PreviewBlock).html;
      const cached = this.heights.get(html);
      if (cached !== undefined) {
        this.h[i] = cached;
        this.known[i] = 1;
      } else {
        this.h[i] = this.estimate(html);
      }
    }
    // Heights are keyed by a block's HTML, so every edit adds a key. Keep the map near the
    // document's size: forget the blocks no longer on the page once it has grown well past it.
    if (this.heights.size > 2 * n + 256) {
      const live = new Set(blocks.map((b) => b.html));
      for (const key of this.heights.keys()) if (!live.has(key)) this.heights.delete(key);
    }
    this.topsDirty = true;
    let next: Anchor | undefined;
    // At the very top, a new result stays at the top (see `render`).
    if (anchor && anchorKey !== undefined && this.scroller.scrollTop > 0) {
      const index = this.findNear(anchorKey, anchor.index);
      if (index >= 0) next = { index, offset: anchor.offset };
    }
    if (this.expanded) this.expandAll();
    else if (n === 0) this.clearDom();
    else this.render(next);
    for (const l of this.listeners) l();
  }

  /** The preview's CSS `zoom` (the preview scale). Heights are measured again. */
  setZoom(zoom: number): void {
    if (!(zoom > 0) || zoom === this.zoom) return;
    // Every height scales with the zoom: keep the estimates in proportion until measured.
    const f = zoom / this.zoom;
    for (let i = 0; i < this.h.length; i++) this.h[i] = (this.h[i] as number) * f;
    this.spacerH *= f;
    this.topsDirty = true;
    this.zoom = zoom;
    for (const el of [...this.els, ...this.spare.values()]) this.lists.get(el)?.setZoom(zoom);
    this.invalidate();
  }

  /** Lays out again, keeping the block at the top of the viewport (after becoming visible). */
  refresh(): void {
    this.render();
  }

  /**
   * Keeps every block mounted (on) or only those near the viewport (off, the default). For
   * layouts that need the whole document in the DOM, such as CSS columns (D79): only for
   * documents small enough to mount at once.
   */
  setMountAll(on: boolean): void {
    if (this.all === on) return;
    this.all = on;
    if (!on && this.els.length > 0) {
      // Back to a window: keep the block at the top of the viewport.
      this.render(this.mountedAnchor(this.scroller.scrollTop) ?? undefined);
      return;
    }
    this.render();
  }

  /** True while every block is kept mounted. */
  mountsAll(): boolean {
    return this.all;
  }

  /** Runs the `decorate` option again on every mounted block (its input changed). */
  redecorate(): void {
    const decorate = this.options.decorate;
    if (!decorate) return;
    if (this.expanded) {
      const kids = Array.from(this.content.children).filter((el) => el.classList.contains('self-block')) as HTMLElement[];
      kids.forEach((el, i) => decorate(el, i));
      return;
    }
    this.els.forEach((el, k) => decorate(el, this.start + k));
  }

  /** Forgets measured heights (width, zoom or theme changed) and lays out again. */
  invalidate(): void {
    this.allDirty = true;
    this.heights.clear();
    this.kinds.clear();
    this.known.fill(0);
    for (const el of [...this.els, ...this.spare.values()]) this.lists.get(el)?.forget();
    this.render();
  }

  /** Index of the block containing source offset `pos` (or the last one starting before it). */
  indexAtPos(pos: number): number {
    const bs = this.blocks;
    let lo = 0;
    let hi = bs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((bs[mid] as PreviewBlock).from <= pos) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }

  /** Scrolls so block `i`'s top is `offset` pixels below the viewport top. */
  scrollToIndex(i: number, offset = 0): void {
    if (this.blocks.length === 0) return;
    this.render({ index: Math.max(0, Math.min(this.blocks.length - 1, i)), offset });
  }

  /** The mounted element of block `i`, if it is in the DOM. */
  elementAt(i: number): HTMLElement | undefined {
    return i >= this.start && i < this.end ? this.els[i - this.start] : undefined;
  }

  /** Index range of the mounted blocks, `[start, end)`. */
  mounted(): { start: number; end: number } {
    return { start: this.start, end: this.end };
  }

  /**
   * Every item of block `i`'s long list, mounted or not, when block `i` is mounted and its
   * items are windowed (see `ListWindow`); `null` otherwise. Items that are not mounted are
   * detached elements: search reads their text, `scrollToListItem` brings one into view.
   */
  listItems(i: number): readonly Element[] | null {
    const el = this.elementAt(i);
    return el ? (this.lists.get(el)?.allItems ?? null) : null;
  }

  /**
   * Scrolls so item `k` of block `i`'s windowed long list is `offset` pixels below the
   * viewport top (it is mounted on the way). Other blocks: like `scrollToIndex(i, offset)`.
   */
  scrollToListItem(i: number, k: number, offset = 0): void {
    this.scrollToIndex(i, offset);
    const L = this.layout;
    for (let tries = 0; tries < 4; tries++) {
      const el = this.elementAt(i);
      const list = el ? this.lists.get(el) : undefined;
      const item = list?.allItems[k];
      if (!el || !list || !item) return;
      if (item.isConnected) {
        const delta = L.top(item) - (this.scroller.scrollTop + offset);
        if (Math.abs(delta) < 1) return;
        this.scroller.scrollTop = Math.max(0, this.scroller.scrollTop + delta);
        this.lastSet = null;
        this.render();
        continue;
      }
      // The item's top estimated from a mounted item, as the list window itself walks.
      const m = list.firstMounted();
      const ref = m >= 0 ? L.top(list.allItems[m] as Element) - L.top(el) - list.offsetOf(m) : 0;
      this.render({ index: i, offset: offset - ref - list.offsetOf(k) });
    }
  }

  /** The whole preview markup, as `previewHtml` builds it (printing, copying everything). */
  fullHtml(): string {
    return previewHtml({ css: this.css ?? '', blocks: this.blocks });
  }

  /** True while `expandAll` is in effect. */
  isExpanded(): boolean {
    return this.expanded;
  }

  /**
   * Mounts every block, for printing. Slow on a big document, so only on demand; `collapse`
   * virtualises again.
   */
  expandAll(): void {
    this.expanded = true;
    for (const el of this.els) this.ro?.unobserve(el);
    const tpl = this.content.ownerDocument.createElement('template');
    let html = '';
    for (const b of this.blocks) html += wrapBlock(b);
    tpl.innerHTML = html;
    const made = Array.from(tpl.content.children) as HTMLElement[];
    made.forEach((el, i) => this.keys.set(el, (this.blocks[i] as PreviewBlock).html));
    this.els = [];
    this.pos = [];
    this.pool = new Map();
    this.start = this.end = 0;
    this.releaseShown();
    this.content.replaceChildren(this.style, tpl.content);
    for (const el of made) this.hydrateIfNeeded(el);
    const decorate = this.options.decorate;
    if (decorate) made.forEach((el, i) => decorate(el, i));
  }

  /** Virtualises again after `expandAll`, keeping the block at the top of the viewport. */
  collapse(): void {
    if (!this.expanded) return;
    const top = this.scroller.scrollTop;
    let anchor: Anchor = { index: 0, offset: 0 };
    const kids = Array.from(this.content.children).filter((el) => el.classList.contains('self-block'));
    for (let i = 0; i < kids.length; i++) {
      const y = this.layout.top(kids[i] as Element);
      const bottom = y + this.layout.height(kids[i] as Element);
      if (bottom > top) {
        anchor = { index: i, offset: y - top };
        break;
      }
    }
    this.expanded = false;
    this.releaseShown();
    this.content.replaceChildren(this.style, this.bottomSpacer);
    this.render(anchor);
  }

  /** Releases the blocks on the page before they are thrown away together (not the spares). */
  private releaseShown(): void {
    const spare = new Set(this.spare.values());
    for (const el of Array.from(this.content.children)) {
      if (el !== this.style && el !== this.topSpacer && el !== this.bottomSpacer && !spare.has(el as HTMLElement)) releaseBlock(el);
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.releaseShown();
    for (const el of this.spare.values()) releaseBlock(el);
    this.scroller.removeEventListener('scroll', this.onScroll, { capture: true });
    this.ro?.disconnect();
    this.listeners.clear();
  }

  // ------------------------------------------------------------ geometry (PreviewGeometry)

  count(): number {
    return this.blocks.length;
  }

  span(i: number): { from: number; to: number } {
    const b = this.blocks[i];
    return b ? { from: b.from, to: b.to } : { from: 0, to: 0 };
  }

  segment(i: number): Segment {
    const top = this.blockY(i);
    const bottom = i + 1 < this.blocks.length ? this.blockY(i + 1) : top + (this.h[i] ?? 0);
    return { top, bottom };
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  ownScroll(): boolean {
    return this.eventOwn;
  }

  // ------------------------------------------------------------ layout

  private ensureTops(): void {
    const n = this.h.length;
    if (!this.topsDirty && this.tops.length === n + 1) return;
    if (this.tops.length !== n + 1) this.tops = new Float64Array(n + 1);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      this.tops[i] = acc;
      acc += this.h[i] as number;
    }
    this.tops[n] = acc;
    this.topsDirty = false;
  }

  /** Top of block `i` in content coordinates: measured when mounted, from estimates otherwise. */
  private blockY(i: number): number {
    this.ensureTops();
    const tops = this.tops;
    if (this.els.length === 0) return this.origin + (tops[i] ?? 0);
    if (i < this.start) {
      // The unmounted blocks above share the top spacer in proportion to their estimates.
      const est = tops[this.start] as number;
      const k = est > 0 ? (this.spacerH + this.gap) / est : 1;
      return this.origin + (tops[i] as number) * k;
    }
    if (i < this.end) return this.pos[i - this.start] as number;
    const last = this.end - 1;
    return (this.pos[last - this.start] as number) + (this.h[last] as number) + ((tops[i] ?? 0) - (tops[this.end] as number));
  }

  /** The last block whose top is at or above `y`. */
  private indexAtY(y: number): number {
    let lo = 0;
    let hi = this.blocks.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.blockY(mid) <= y) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }

  /** The mounted block at the top of the viewport and its offset, if one is there. */
  private mountedAnchor(top: number): Anchor | null {
    const n = this.els.length;
    if (n === 0) return null;
    const vh = this.layout.viewport();
    // Binary search: the first mounted block whose bottom is below `top`.
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const bottom = mid + 1 < n ? (this.pos[mid + 1] as number) : (this.pos[mid] as number) + (this.h[this.start + mid] as number);
      if (bottom <= top) lo = mid + 1;
      else hi = mid;
    }
    if (lo >= n) return null;
    const y = this.pos[lo] as number;
    if (y >= top + Math.max(vh, 1)) return null;
    return { index: this.start + lo, offset: y - top };
  }

  private anchorAt(top: number): Anchor {
    const mounted = this.mountedAnchor(top);
    if (mounted) return mounted;
    // Nothing mounted yet: block 0 will start where the bottom spacer, alone, starts now.
    if (this.els.length === 0 && this.content.firstElementChild === this.style && this.style.nextElementSibling === this.bottomSpacer) {
      this.origin = this.layout.top(this.bottomSpacer);
    }
    const index = this.indexAtY(top);
    return { index, offset: this.blockY(index) - top };
  }

  /** Blocks to mount so the viewport plus overscan is covered, given the anchor's place. */
  private range(anchor: Anchor, vh: number): [number, number] {
    const over = this.options.overscan ?? Math.max(600, vh);
    const n = this.blocks.length;
    let s = anchor.index;
    let above = anchor.offset + over;
    while (s > 0 && above > 0) {
      s--;
      above -= this.h[s] as number;
    }
    let e = anchor.index;
    let below = vh - anchor.offset + over;
    while (e < n && (below > 0 || e === anchor.index)) {
      below -= this.h[e] as number;
      e++;
    }
    return [s, e];
  }

  /**
   * Mounts the blocks around `anchor` (by default the block at the top of the viewport),
   * measures them, and keeps the anchor where it is on screen.
   */
  private render(anchor?: Anchor): void {
    if (this.destroyed || this.expanded || this.rendering) return;
    const n = this.blocks.length;
    if (n === 0) return;
    const vh = this.layout.viewport();
    if (!(vh > 0)) return; // hidden: laid out once visible
    if (this.all) {
      this.renderAll(anchor);
      return;
    }
    this.rendering = true;
    try {
      const top = this.scroller.scrollTop;
      // Scrolled to the very end: stay there while the last blocks settle.
      const full = this.layout.scrollHeight?.();
      const atEnd = anchor === undefined && full !== undefined && top > 0 && top + vh >= full - 2;
      // At the very top, stay there: what changed above the first block (a document style's
      // page margin) shows instead of being scrolled away.
      const atTop = anchor === undefined && top <= 0;
      const a = anchor ?? this.anchorAt(top);
      a.index = Math.max(0, Math.min(n - 1, a.index));
      let [s, e] = this.range(a, vh);
      for (let iter = 0; iter < 4; iter++) {
        this.mount(s, e);
        this.measure();
        const [s2, e2] = this.range(a, vh);
        if (s2 >= s && e2 <= e) break;
        s = s2;
        e = e2;
      }
      this.place(a, top);
      // Long lists window their items to where the viewport now is; their blocks' heights
      // may change, so measure and place again.
      for (let iter = 0; iter < 3 && this.updateLists(vh); iter++) {
        this.measure();
        this.place(a, top);
      }
      const end = atEnd ? this.layout.scrollHeight?.() : undefined;
      if (end !== undefined && this.scroller.scrollTop + vh < end - 1) {
        this.scroller.scrollTop = end - vh;
        this.lastSet = this.scroller.scrollTop;
      } else if (atTop && this.start === 0 && this.scroller.scrollTop !== 0) {
        this.scroller.scrollTop = 0;
        this.lastSet = 0;
        this.measure();
      }
    } finally {
      this.rendering = false;
    }
  }

  /**
   * `setMountAll(true)`: every block in the DOM, in order; the scroll position is the
   * browser's. Mounted once per result; measured when mounted (and on resizes).
   */
  private renderAll(anchor?: Anchor): void {
    const n = this.blocks.length;
    this.rendering = true;
    try {
      const remount = this.start !== 0 || this.end !== n || this.els.length !== n;
      if (remount) this.mount(0, n);
      // Scrolling moves nothing here: measure only when blocks or sizes changed.
      if (remount || this.allDirty) {
        this.measure();
        this.setHeight(this.bottomSpacer, 1);
        this.allDirty = false;
      }
      // `scrollToIndex`: bring that block to the asked offset (find, links).
      const el = anchor ? this.els[anchor.index] : undefined;
      if (anchor && el) {
        const target = Math.max(0, this.layout.top(el) - anchor.offset);
        if (Math.abs(this.scroller.scrollTop - target) >= 1) {
          this.scroller.scrollTop = target;
          this.lastSet = this.scroller.scrollTop;
        }
      }
    } finally {
      this.rendering = false;
    }
  }

  /** Makes the content hold exactly blocks `[s, e)` between the spacers. */
  private mount(s: number, e: number): void {
    const want: (HTMLElement | null)[] = [];
    const fresh: number[] = [];
    for (let i = s; i < e; i++) {
      const b = this.blocks[i] as PreviewBlock;
      let el: HTMLElement | undefined = i >= this.start && i < this.end ? this.els[i - this.start] : undefined;
      if (!el) el = this.pool.get(b.html)?.shift();
      if (!el) {
        el = this.spare.get(b.html);
        if (el) this.spare.delete(b.html);
      }
      if (!el) el = this.listBlock(b);
      if (el) {
        const from = String(b.from);
        const to = String(b.to);
        if (el.getAttribute('data-from') !== from) el.setAttribute('data-from', from);
        if (el.getAttribute('data-to') !== to) el.setAttribute('data-to', to);
        want.push(el);
      } else {
        want.push(null);
        fresh.push(i);
      }
    }
    if (fresh.length > 0) {
      // One template parse for all new blocks.
      const tpl = this.content.ownerDocument.createElement('template');
      let html = '';
      for (const i of fresh) html += wrapBlock(this.blocks[i] as PreviewBlock);
      tpl.innerHTML = html;
      const made = Array.from(tpl.content.children) as HTMLElement[];
      const prepare = this.options.prepare;
      if (prepare) {
        for (const el of made) {
          try {
            prepare(el);
          } catch {
            // The static output stays.
          }
        }
      }
      let m = 0;
      for (let k = 0; k < want.length; k++) {
        if (want[k] !== null) continue;
        const el = made[m++] as HTMLElement;
        this.keys.set(el, (this.blocks[s + k] as PreviewBlock).html);
        want[k] = el;
      }
    }
    const els = want as HTMLElement[];
    const keep = new Set(els);
    const before = new Set(this.els);
    // Blocks leaving the DOM; hydrated ones are kept aside for a cheap remount.
    const leaving: HTMLElement[] = [...this.els];
    for (const list of this.pool.values()) leaving.push(...list);
    this.pool = new Map();
    for (const el of leaving) {
      if (keep.has(el)) continue;
      el.remove();
      this.ro?.unobserve(el);
      const key = this.keys.get(el);
      if (key !== undefined && (this.wants(key) || this.lists.has(el)) && !wasEdited(el)) {
        const earlier = this.spare.get(key);
        if (earlier && earlier !== el && !keep.has(earlier)) releaseBlock(earlier);
        this.spare.delete(key);
        this.spare.set(key, el);
        if (this.spare.size > SPARE_MAX) {
          const oldest = this.spare.keys().next().value as string;
          const gone = this.spare.get(oldest);
          this.spare.delete(oldest);
          if (gone && !keep.has(gone)) releaseBlock(gone);
        }
      } else {
        releaseBlock(el);
      }
    }
    const order: Node[] = [this.style];
    if (s > 0) order.push(this.topSpacer);
    for (const el of els) order.push(el);
    order.push(this.bottomSpacer);
    let ref: ChildNode | null = this.content.firstChild;
    for (const node of order) {
      if (node === ref) {
        ref = ref.nextSibling;
        continue;
      }
      this.content.insertBefore(node, ref);
    }
    while (ref) {
      const next: ChildNode | null = ref.nextSibling;
      ref.remove();
      ref = next;
    }
    this.els = els;
    this.start = s;
    this.end = e;
    for (const el of els) if (!before.has(el)) this.ro?.observe(el);
    for (const i of fresh) this.hydrateIfNeeded(els[i - s] as HTMLElement);
    const decorate = this.options.decorate;
    if (decorate) for (let k = 0; k < els.length; k++) decorate(els[k] as HTMLElement, s + k);
  }

  /** A new element for a long list block (its items windowed), or undefined for other blocks. */
  private listBlock(b: PreviewBlock): HTMLElement | undefined {
    if (b.html.length < LIST_MIN_HTML) return undefined;
    const doc = this.content.ownerDocument;
    const parsed = parseList(doc, b.html);
    if (!parsed) return undefined;
    const el = doc.createElement('div');
    el.className = 'self-block';
    const plugins = this.wants(b.html);
    const hydrate = this.options.hydrate;
    const list = new ListWindow(doc, el, parsed, this.zoom, (item) => {
      if (plugins && hydrate) {
        try {
          hydrate(item as HTMLElement);
        } catch {
          // A failing plugin leaves the static output.
        }
      }
    });
    this.lists.set(el, list);
    this.keys.set(el, b.html);
    return el;
  }

  /** Windows the items of the mounted long lists to the viewport; true if any changed. */
  private updateLists(vh: number): boolean {
    let changed = false;
    const top = this.scroller.scrollTop;
    const over = this.options.overscan ?? Math.max(600, vh);
    for (const el of this.els) {
      const list = this.lists.get(el);
      if (list && list.update(this.layout, top, top + vh, over)) changed = true;
    }
    return changed;
  }

  /** Whether a block with this HTML is hydrated. */
  private wants(html: string): boolean {
    return this.options.needsHydrate ? this.options.needsHydrate(html) : html.includes(PLUGIN_MARK);
  }

  private hydrateIfNeeded(el: HTMLElement): void {
    const hydrate = this.options.hydrate;
    if (!hydrate || !this.wants(this.keys.get(el) ?? el.innerHTML)) return;
    try {
      hydrate(el);
    } catch {
      // A failing plugin leaves the static output.
    }
  }

  /** Reads the mounted blocks' positions and updates their heights. */
  private measure(): void {
    if (this.els.length === 0) return;
    if (this.layout.batch) this.layout.batch(() => this.readHeights());
    else this.readHeights();
  }

  private readHeights(): void {
    const L = this.layout;
    const els = this.els;
    const first = els[0] as HTMLElement;
    if (this.start > 0) {
      this.origin = L.top(this.topSpacer);
      this.spacerH = L.height(this.topSpacer);
      this.gap = L.top(first) - (this.origin + this.spacerH);
    } else {
      this.origin = L.top(first);
      this.spacerH = 0;
      this.gap = 0;
    }
    const pos = new Array<number>(els.length);
    for (let k = 0; k < els.length; k++) pos[k] = L.top(els[k] as HTMLElement);
    const bottom = L.top(this.bottomSpacer);
    this.pos = pos;
    for (let k = 0; k < els.length; k++) {
      const i = this.start + k;
      const slot = Math.max(0, (k + 1 < els.length ? (pos[k + 1] as number) : bottom) - (pos[k] as number));
      const html = (this.blocks[i] as PreviewBlock).html;
      if (!this.known[i]) {
        this.known[i] = 1;
        const kind = kindOf(html);
        const stat = this.kinds.get(kind);
        if (stat) {
          stat.h += slot;
          stat.len += html.length;
        } else {
          this.kinds.set(kind, { h: slot, len: html.length });
        }
      }
      if (Math.abs(slot - (this.h[i] as number)) > 0.25) {
        this.h[i] = slot;
        this.topsDirty = true;
      }
      // The last mounted block's slot lacks the margin it shares with the next block: it
      // must not overwrite a height measured next to that neighbour.
      if (k + 1 < els.length || !this.heights.has(html)) this.heights.set(html, slot);
    }
  }

  /**
   * Sizes the spacers so the anchor block sits `anchor.offset` below the viewport top that was
   * `top`. The top spacer absorbs estimate errors; `scrollTop` moves only when it cannot.
   */
  private place(anchor: Anchor, top: number): void {
    this.ensureTops();
    const k = anchor.index - this.start;
    const want = top + anchor.offset;
    const current = this.pos[k] ?? want;
    let delta = 0;
    if (this.start > 0) {
      let next = this.spacerH + (want - current);
      if (next < 1) next = Math.max(1, (this.tops[this.start] as number) - this.gap);
      delta = next - this.spacerH;
      this.setHeight(this.topSpacer, next);
      this.spacerH = next;
    }
    if (delta !== 0) for (let j = 0; j < this.pos.length; j++) this.pos[j] = (this.pos[j] as number) + delta;
    const rest = (this.tops[this.blocks.length] as number) - (this.tops[this.end] as number);
    this.setHeight(this.bottomSpacer, Math.max(1, rest));
    const landed = this.pos[k] ?? want;
    // Also restores a `scrollTop` the browser clamped while blocks were swapped near the end.
    const target = Math.max(0, top + (landed - want));
    if (Math.abs(this.scroller.scrollTop - target) >= 1) {
      this.scroller.scrollTop = target;
      this.lastSet = this.scroller.scrollTop;
    }
  }

  private setHeight(el: HTMLElement, px: number): void {
    const css = `${Math.round((px / this.zoom) * 100) / 100}px`;
    if (el.style.height !== css) el.style.height = css;
  }

  private estimate(html: string): number {
    const stat = this.kinds.get(kindOf(html));
    const ratio = stat && stat.len > 0 ? stat.h / stat.len : 0.3 * this.zoom;
    return Math.max(8 * this.zoom, ratio * html.length);
  }

  /** The index of a block with HTML `key` nearest to `near` (to anchor a new result). */
  private findNear(key: string, near: number): number {
    const bs = this.blocks;
    const n = bs.length;
    if (n === 0) return -1;
    const c = Math.max(0, Math.min(n - 1, near));
    for (let d = 0; d <= ANCHOR_WINDOW; d++) {
      const lo = c - d;
      const hi = c + d;
      if (lo < 0 && hi >= n) break;
      if (lo >= 0 && (bs[lo] as PreviewBlock).html === key) return lo;
      if (d > 0 && hi < n && (bs[hi] as PreviewBlock).html === key) return hi;
    }
    return -1;
  }

  private clearDom(): void {
    for (const el of this.els) this.ro?.unobserve(el);
    this.els = [];
    this.pos = [];
    this.pool = new Map();
    this.start = this.end = 0;
    this.releaseShown();
    this.content.replaceChildren(this.style, this.bottomSpacer);
    this.setHeight(this.bottomSpacer, 1);
  }

  private resized(entries: ResizeObserverEntry[]): void {
    if (this.destroyed || this.expanded) return;
    let relayout = false;
    for (const entry of entries) {
      const el = entry.target;
      const box = entry.borderBoxSize?.[0];
      if (el === this.content) {
        const w = box ? box.inlineSize : entry.contentRect.width;
        if (Math.abs(w - this.width) > 0.5) {
          const had = this.width > 0;
          this.width = w;
          if (had && w > 0) {
            this.invalidate();
            return;
          }
          relayout = true;
        }
        continue;
      }
      const height = box ? box.blockSize : entry.contentRect.height;
      const before = this.roSizes.get(el);
      this.roSizes.set(el, height);
      if (before !== undefined && Math.abs(before - height) > 0.5) relayout = true;
    }
    if (relayout) {
      this.allDirty = true;
      this.render();
    }
  }
}

// ---------------------------------------------------------------- long lists inside a block

/** A top-level list at least this long (HTML characters and items) is windowed too. */
const LIST_MIN_HTML = 40_000;
const LIST_MIN_ITEMS = 200;

interface ParsedList {
  /** The list element without its items. */
  root: Element;
  items: Element[];
  /** 1 + the number of nested items: an item's height grows with its sub-list. */
  weight: number[];
  /** First number of an ordered list, or 0 for `ul`. */
  first: number;
}

const isElement = (node: Node | undefined): node is Element => node !== undefined && node.nodeType === 1;
const isBlank = (node: Node): boolean => node.nodeType === 3 && (node.textContent ?? '').trim() === '';

/**
 * The items of a long `ul` / `ol` block, parsed once (inert). `null` for anything else, or a
 * list whose items set their own numbers (`value`) or that counts down (`reversed`).
 */
function parseList(doc: Document, html: string): ParsedList | null {
  if (html.length < LIST_MIN_HTML || !/^<(ul|ol)\b/i.test(html)) return null;
  const tpl = doc.createElement('template');
  tpl.innerHTML = html;
  const roots = Array.from(tpl.content.childNodes).filter((n) => !isBlank(n));
  const root = roots[0];
  if (roots.length !== 1 || !isElement(root) || !/^(UL|OL)$/.test(root.tagName) || root.hasAttribute('reversed')) return null;
  const items: Element[] = [];
  for (const node of Array.from(root.childNodes)) {
    if (isBlank(node)) continue;
    if (!isElement(node) || node.tagName !== 'LI' || node.hasAttribute('value')) return null;
    items.push(node);
  }
  if (items.length < LIST_MIN_ITEMS) return null;
  root.replaceChildren();
  const weight = items.map((li) => 1 + li.getElementsByTagName('li').length);
  const first = root.tagName === 'OL' ? Number.parseInt(root.getAttribute('start') ?? '1', 10) || 1 : 0;
  return { root, items, weight, first };
}

/**
 * The items of one long list block, windowed like the blocks themselves: only the items near
 * the viewport are in the list, between two spacer items (`aria-hidden`, no marker), so a
 * table of contents of thousands of links costs what its visible part costs. The item at the
 * top of the viewport keeps its place while estimates become measurements; an ordered list
 * keeps its numbering (`value` on the first mounted item).
 */
class ListWindow {
  readonly list: Element;
  private readonly items: Element[];
  private readonly weight: number[];
  private readonly first: number;
  private readonly h: Float64Array;
  private readonly known: Uint8Array;
  private sumH = 0;
  private sumW = 0;
  private start = 0;
  private end = 0;
  private readonly topSpacer: HTMLElement;
  private readonly bottomSpacer: HTMLElement;
  private numbered: Element | null = null;

  constructor(
    doc: Document,
    wrapper: HTMLElement,
    parsed: ParsedList,
    private zoom: number,
    private readonly onMount: (item: Element) => void,
  ) {
    this.list = parsed.root;
    this.items = parsed.items;
    this.weight = parsed.weight;
    this.first = parsed.first;
    this.h = new Float64Array(this.items.length);
    this.known = new Uint8Array(this.items.length);
    for (let i = 0; i < this.h.length; i++) this.h[i] = this.estimate(i);
    const spacer = () => {
      const li = doc.createElement('li');
      li.className = 'self-vp-spacer';
      li.setAttribute('aria-hidden', 'true');
      li.style.cssText = 'list-style: none; margin: 0; padding: 0; height: 0px; visibility: hidden';
      return li;
    };
    this.topSpacer = spacer();
    this.bottomSpacer = spacer();
    this.list.replaceChildren(this.bottomSpacer);
    wrapper.replaceChildren(this.list);
    // Until items are mounted, the list is as tall as their estimates.
    let all = 0;
    for (let i = 0; i < this.h.length; i++) all += this.h[i] as number;
    this.setHeight(this.bottomSpacer, all);
  }

  private estimate(i: number): number {
    const ratio = this.sumW > 0 ? this.sumH / this.sumW : 29 * this.zoom;
    return ratio * (this.weight[i] as number);
  }

  /** Every item, mounted or not, in order. */
  get allItems(): readonly Element[] {
    return this.items;
  }

  /** The first mounted item, or -1. */
  firstMounted(): number {
    return this.end > this.start ? this.start : -1;
  }

  /** Distance from the first item's top to item `k`'s top (measured or estimated heights). */
  offsetOf(k: number): number {
    let y = 0;
    for (let i = 0; i < k && i < this.h.length; i++) y += this.h[i] as number;
    return y;
  }

  /** Heights scale with the zoom; all are measured again. */
  setZoom(zoom: number): void {
    const f = zoom / this.zoom;
    this.zoom = zoom;
    for (let i = 0; i < this.h.length; i++) this.h[i] = (this.h[i] as number) * f;
    this.forget();
  }

  /** Measured heights become estimates (the width changed). */
  forget(): void {
    this.known.fill(0);
    this.sumH = 0;
    this.sumW = 0;
  }

  private setHeight(el: HTMLElement, px: number): void {
    const css = `${Math.round((Math.max(0, px) / this.zoom) * 100) / 100}px`;
    if (el.style.height !== css) el.style.height = css;
  }

  /**
   * Mounts the items that cover `[top - over, bottom + over]` (content coordinates). Returns
   * true when the list changed (and with it, maybe, the block's height).
   */
  update(L: PreviewLayout, top: number, bottom: number, over: number): boolean {
    const n = this.items.length;
    const pos: number[] = [];
    if (this.end > this.start) {
      for (let i = this.start; i < this.end; i++) pos.push(L.top(this.items[i] as Element));
      const after = L.top(this.bottomSpacer);
      for (let k = 0; k < pos.length; k++) {
        const i = this.start + k;
        const slot = Math.max(0, (k + 1 < pos.length ? (pos[k + 1] as number) : after) - (pos[k] as number));
        if (!this.known[i]) {
          this.known[i] = 1;
          this.sumH += slot;
          this.sumW += this.weight[i] as number;
        }
        this.h[i] = slot;
      }
    }
    // The anchor: the first mounted item reaching below the viewport top, else an estimate.
    let a = -1;
    let ay = 0;
    for (let k = 0; k < pos.length; k++) {
      const y = pos[k] as number;
      const end = k + 1 < pos.length ? (pos[k + 1] as number) : y + (this.h[this.start + k] as number);
      if (end > top) {
        if (y < bottom) {
          a = this.start + k;
          ay = y;
        }
        break;
      }
    }
    if (a < 0) {
      if (pos.length > 0 && top < (pos[0] as number)) {
        a = this.start;
        ay = pos[0] as number;
        while (a > 0 && ay > top) {
          a--;
          ay -= this.h[a] as number;
        }
      } else {
        a = pos.length > 0 ? this.end - 1 : 0;
        ay = pos.length > 0 ? (pos[pos.length - 1] as number) : L.top(this.bottomSpacer);
        while (a + 1 < n && ay + (this.h[a] as number) <= top) {
          ay += this.h[a] as number;
          a++;
        }
      }
    }
    let s = a;
    let room = ay - (top - over);
    while (s > 0 && room > 0) {
      s--;
      room -= this.h[s] as number;
    }
    let e = a;
    room = bottom + over - ay;
    while (e < n && (room > 0 || e === a)) {
      room -= this.h[e] as number;
      e++;
    }
    if (s === this.start && e === this.end) return false;
    const spacerBefore = s > 0 && this.start > 0 ? L.height(this.topSpacer) : 0;
    const order: Element[] = [];
    if (s > 0) order.push(this.topSpacer);
    for (let i = s; i < e; i++) order.push(this.items[i] as Element);
    order.push(this.bottomSpacer);
    const keep = new Set(order);
    for (let i = this.start; i < this.end; i++) {
      const item = this.items[i] as Element;
      if (!keep.has(item)) item.remove();
    }
    if (s === 0) this.topSpacer.remove();
    let ref: ChildNode | null = this.list.firstChild;
    for (const node of order) {
      if (node === ref) {
        ref = ref.nextSibling;
        continue;
      }
      this.list.insertBefore(node, ref);
    }
    const wasStart = this.start;
    const wasEnd = this.end;
    this.start = s;
    this.end = e;
    for (let i = s; i < e; i++) if (i < wasStart || i >= wasEnd) this.onMount(this.items[i] as Element);
    // An ordered list numbers its first mounted item as the whole list would.
    if (this.first > 0) {
      const head = this.items[s] as Element;
      if (this.numbered && this.numbered !== head) this.numbered.removeAttribute('value');
      this.numbered = null;
      if (s > 0) {
        head.setAttribute('value', String(this.first + s));
        this.numbered = head;
      } else {
        head.removeAttribute('value');
      }
    }
    let below = 0;
    for (let i = e; i < n; i++) below += this.h[i] as number;
    this.setHeight(this.bottomSpacer, below);
    if (s > 0) {
      // Keep the anchor item where it was: the top spacer takes up the difference.
      this.setHeight(this.topSpacer, spacerBefore);
      const landed = L.top(this.items[a] as Element);
      this.setHeight(this.topSpacer, spacerBefore + (ay - landed));
    }
    return true;
  }
}

// ---------------------------------------------------------------- scroll sync

interface DomBlock {
  from: number;
  to: number;
  el: HTMLElement;
}

/**
 * Keeps a preview scrolled with the editor, both ways, aligned by block spans. `preview` is
 * the scrolling element. Block positions come from `geometry` (a `VirtualPreview`), or,
 * without one, from the `.self-block[data-from]` elements `previewHtml` writes. `initial`
 * aligns one side to the other once at the start (`editor`: the preview follows the editor).
 * Returns a function that stops syncing.
 */
export function syncScroll(
  view: EditorView,
  preview: HTMLElement,
  geometry?: PreviewGeometry,
  initial?: 'editor' | 'preview',
): () => void {
  const win = preview.ownerDocument.defaultView;
  const raf = (f: () => void): number => (win ? win.requestAnimationFrame(f) : (setTimeout(f, 16) as unknown as number));
  const unraf = (id: number) => (win ? win.cancelAnimationFrame(id) : clearTimeout(id));

  let blocks: DomBlock[] | null = null;
  const list = (): DomBlock[] => {
    if (!blocks) {
      blocks = [];
      for (const el of Array.from(preview.querySelectorAll<HTMLElement>('.self-block[data-from]'))) {
        const from = Number(el.dataset['from']);
        const to = Number(el.dataset['to']);
        if (Number.isFinite(from) && Number.isFinite(to)) blocks.push({ from, to, el });
      }
      blocks.sort((a, b) => a.from - b.from);
    }
    return blocks;
  };
  const count = (): number => (geometry ? geometry.count() : list().length);
  const spanOf = (i: number): { from: number; to: number } => (geometry ? geometry.span(i) : (list()[i] as DomBlock));

  const scroller = view.scrollDOM;
  /** Distance from the top of the scroller's content to the top of the document. */
  const docOffset = () => view.documentTop - scroller.getBoundingClientRect().top + scroller.scrollTop;
  const clampPos = (p: number) => Math.max(0, Math.min(view.state.doc.length, p));
  const editorSeg = (i: number): Segment => {
    const b = spanOf(i);
    return { top: view.lineBlockAt(clampPos(b.from)).top, bottom: view.lineBlockAt(clampPos(b.to)).bottom };
  };
  const previewSeg = (i: number): Segment => {
    if (geometry) return geometry.segment(i);
    const base = preview.getBoundingClientRect().top - preview.scrollTop;
    const r = (list()[i] as DomBlock).el.getBoundingClientRect();
    return { top: r.top - base, bottom: r.bottom - base };
  };

  // A programmatic scroll fires a scroll event; ignore the one we caused.
  let expectEditor: number | null = null;
  let expectPreview: number | null = null;
  let frameE = 0;
  let frameP = 0;

  const editorToPreview = () => {
    frameE = 0;
    const n = count();
    if (n === 0) return;
    const h = scroller.scrollTop - docOffset();
    const y = mapOffset(h, n, editorSeg, previewSeg);
    const top = Math.max(0, Math.round(y));
    if (Math.abs(preview.scrollTop - top) < 1) return;
    preview.scrollTop = top;
    expectPreview = preview.scrollTop;
  };

  const previewToEditor = () => {
    frameP = 0;
    const n = count();
    if (n === 0) return;
    const h = mapOffset(preview.scrollTop, n, previewSeg, editorSeg);
    const top = Math.max(0, Math.round(h + docOffset()));
    if (Math.abs(scroller.scrollTop - top) < 1) return;
    scroller.scrollTop = top;
    expectEditor = scroller.scrollTop;
  };

  const onEditor = () => {
    if (expectEditor !== null && Math.abs(scroller.scrollTop - expectEditor) <= 1) {
      expectEditor = null;
      return;
    }
    expectEditor = null;
    if (frameP) {
      unraf(frameP);
      frameP = 0;
    }
    if (!frameE) frameE = raf(editorToPreview);
  };
  const onPreview = () => {
    if (expectPreview !== null && Math.abs(preview.scrollTop - expectPreview) <= 1) {
      expectPreview = null;
      return;
    }
    expectPreview = null;
    // The virtual preview keeping its anchor in place: the content did not move.
    if (geometry?.ownScroll()) return;
    if (frameE) {
      unraf(frameE);
      frameE = 0;
    }
    if (!frameP) frameP = raf(previewToEditor);
  };

  scroller.addEventListener('scroll', onEditor, { passive: true });
  preview.addEventListener('scroll', onPreview, { passive: true });
  // New preview content: re-read the blocks and realign from the editor.
  const realign = () => {
    blocks = null;
    if (!frameE) frameE = raf(editorToPreview);
  };
  let stopWatching: () => void;
  if (geometry) {
    stopWatching = geometry.onChange(realign);
  } else {
    const Observer = win?.MutationObserver;
    const observer = Observer ? new Observer(realign) : null;
    observer?.observe(preview, { childList: true, subtree: true });
    stopWatching = () => observer?.disconnect();
  }
  // The editor side of a first alignment goes through CodeMirror's own scrolling: an editor
  // that was hidden (preview mode) has not measured the lines far down a long document, so
  // their estimated tops cannot be scrolled to directly.
  const alignEditor = () => {
    frameP = 0;
    const n = count();
    if (n === 0) return;
    const y = preview.scrollTop;
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (previewSeg(mid).top <= y) lo = mid + 1;
      else hi = mid;
    }
    const i = Math.max(0, lo - 1);
    const margin = Math.max(0, Math.round(previewSeg(i).top - y));
    view.dispatch({ effects: EditorView.scrollIntoView(clampPos(spanOf(i).from), { y: 'start', yMargin: margin }) });
  };
  if (initial === 'editor') frameE = raf(editorToPreview);
  else if (initial === 'preview') frameP = raf(alignEditor);

  return () => {
    scroller.removeEventListener('scroll', onEditor);
    preview.removeEventListener('scroll', onPreview);
    stopWatching();
    if (frameE) unraf(frameE);
    if (frameP) unraf(frameP);
    frameE = frameP = 0;
  };
}
