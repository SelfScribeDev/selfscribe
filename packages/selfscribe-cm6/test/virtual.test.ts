// VirtualPreview in happy-dom. There is no layout, so a fake one stands in: the content's
// children stack from y = PAD, spacers are as tall as their `style.height`, and a block is
// as tall as its test height (from its HTML). The scroller clamps `scrollTop` like a browser.

import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { BlockInfo, EditorView } from '@codemirror/view';
import { selfscribe, getResult, previewHtml, syncScroll, VirtualPreview, type PreviewBlock, type PreviewLayout } from '../src/index.js';
import { engineResult, mount, ready, until } from './helpers.js';

beforeAll(async () => {
  await ready;
});

const PAD = 40;
const VH = 300;

/** Block i: a paragraph whose real height (the fake layout's) varies from 20 to 140 px. */
function blocks(n: number, tag = ''): PreviewBlock[] {
  const out: PreviewBlock[] = [];
  for (let i = 0; i < n; i++) out.push({ from: i * 10, to: i * 10 + 8, html: `<p data-h="${20 + ((i * 37) % 7) * 20}">block ${i}${tag}</p>` });
  return out;
}

/** The fake CSS zoom of the content (visual pixels per CSS pixel). */
let zoom = 1;

const isList = (el: Element | null | undefined): el is Element => !!el && /^(UL|OL)$/.test(el.tagName);

function realHeight(el: Element): number {
  if (el.classList.contains('self-vp-spacer')) return (Number.parseFloat((el as HTMLElement).style.height) || 0) * zoom;
  if (el.tagName === 'STYLE') return 0;
  // A list block: its items stack (a windowed list holds spacer items too).
  const list = el.firstElementChild;
  if (el.classList.contains('self-block') && isList(list)) {
    let sum = 0;
    for (const item of Array.from(list.children)) sum += realHeight(item);
    return sum;
  }
  const own = el.getAttribute('data-h');
  const h = own ?? el.querySelector('[data-h]')?.getAttribute('data-h');
  return (h ? Number(h) : 30) * zoom;
}

interface Harness {
  scroller: HTMLElement;
  content: HTMLElement;
  layout: PreviewLayout;
  total(): number;
}

function harness(): Harness {
  const scroller = document.createElement('div');
  const content = document.createElement('div');
  scroller.appendChild(content);
  document.body.appendChild(scroller);
  const total = () => {
    let y = PAD;
    for (const child of Array.from(content.children)) y += realHeight(child);
    return y + PAD;
  };
  let top = 0;
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => top,
    set: (v: number) => {
      top = Math.max(0, Math.min(Math.max(0, total() - VH), Math.round(v)));
    },
    configurable: true,
  });
  const layout: PreviewLayout = {
    top(el) {
      const parent = el.parentElement;
      if (parent && parent !== content && isList(parent)) {
        // An item of a list block: the block's top plus the items before it.
        let y = layout.top(parent.parentElement as Element);
        for (const item of Array.from(parent.children)) {
          if (item === el) return y;
          y += realHeight(item);
        }
        return y;
      }
      let y = PAD;
      for (const child of Array.from(content.children)) {
        if (child === el) return y;
        y += realHeight(child);
      }
      return y;
    },
    height: (el) => realHeight(el),
    viewport: () => VH,
    scrollHeight: () => total(),
  };
  return { scroller, content, layout, total };
}

function scrollTo(h: Harness, y: number): void {
  h.scroller.scrollTop = y;
  h.scroller.dispatchEvent(new Event('scroll'));
}

/** The mounted blocks as [from, innerHTML]. */
function mountedBlocks(h: Harness): [number, string][] {
  return Array.from(h.content.querySelectorAll<HTMLElement>('.self-block')).map((el) => [Number(el.dataset['from']), el.innerHTML]);
}

/** The block whose box contains the viewport top, and its offset from it. */
function topBlock(h: Harness): { from: number; offset: number } | null {
  const top = h.scroller.scrollTop;
  for (const el of Array.from(h.content.querySelectorAll<HTMLElement>('.self-block'))) {
    const y = h.layout.top(el);
    if (y + realHeight(el) > top) return { from: Number(el.dataset['from']), offset: y - top };
  }
  return null;
}

let open: VirtualPreview[] = [];
afterEach(() => {
  zoom = 1;
  for (const v of open) v.destroy();
  open = [];
  document.body.replaceChildren();
});

function preview(h: Harness, options: ConstructorParameters<typeof VirtualPreview>[2] = {}): VirtualPreview {
  const v = new VirtualPreview(h.scroller, h.content, { layout: h.layout, overscan: 200, ...options });
  open.push(v);
  return v;
}

describe('VirtualPreview', () => {
  it('mounts only the blocks near the viewport, in order, with spacers standing in for the rest', () => {
    const h = harness();
    const v = preview(h);
    const bs = blocks(2000);
    v.set({ css: 'p { color: red }', blocks: bs });
    const mounted = mountedBlocks(h);
    expect(mounted.length).toBeGreaterThan(3);
    expect(mounted.length).toBeLessThan(60);
    expect(mounted).toEqual(bs.slice(0, mounted.length).map((b) => [b.from, b.html]));
    expect(h.content.firstElementChild?.tagName).toBe('STYLE');
    expect(h.content.firstElementChild?.textContent).toBe('p { color: red }');
    // No top spacer at the top (so `:first-of-type` rules see block 0); one at the bottom.
    expect(h.content.children[1]?.classList.contains('self-block')).toBe(true);
    expect(h.content.lastElementChild?.classList.contains('self-vp-spacer')).toBe(true);
    expect(v.mounted()).toEqual({ start: 0, end: mounted.length });
  });

  it('shows exactly the full render when scrolled from top to bottom', () => {
    const h = harness();
    const v = preview(h);
    const bs = blocks(1500);
    v.set({ css: '', blocks: bs });
    const seen = new Map<number, string>();
    let last = -1;
    for (let guard = 0; guard < 5000; guard++) {
      for (const [from, html] of mountedBlocks(h)) seen.set(from, html);
      // Mounted blocks are always a contiguous run of the document, in order.
      const run = mountedBlocks(h).map(([from]) => from / 10);
      expect(run).toEqual(run.map((_, k) => (run[0] as number) + k));
      if (h.scroller.scrollTop === last) break;
      last = h.scroller.scrollTop;
      scrollTo(h, h.scroller.scrollTop + VH - 50);
    }
    expect(h.scroller.scrollTop + VH).toBeGreaterThanOrEqual(h.total() - 2);
    expect([...seen.keys()].sort((a, b) => a - b)).toEqual(bs.map((b) => b.from));
    for (const b of bs) expect(seen.get(b.from)).toBe(b.html);
    // Scrolled to the end, the last block is on screen.
    expect(mountedBlocks(h).at(-1)?.[0]).toBe(bs.at(-1)?.from);
  });

  it('keeps the block at the top of the viewport in place while estimates become measurements', () => {
    const h = harness();
    const v = preview(h);
    v.set({ css: '', blocks: blocks(3000) });
    // Jump into the middle (estimated heights), then scroll up in small steps: every step moves
    // the content by exactly the step, although blocks above are measured for the first time.
    scrollTo(h, Math.round(h.total() / 2));
    for (let i = 0; i < 80; i++) {
      const before = topBlock(h);
      const y = h.scroller.scrollTop;
      if (y < 40) break;
      scrollTo(h, y - 25);
      const moved = h.scroller.scrollTop - y;
      const after = topBlock(h);
      expect(before).not.toBeNull();
      // The same content sits 25 px lower (or the top block changed because we scrolled past it).
      if (after && before && after.from === before.from) expect(after.offset - before.offset).toBeCloseTo(-moved, 5);
    }
  });

  it('windows the items of a long list block, numbering and showing each item as the full list does', () => {
    const h = harness();
    const v = preview(h);
    const texts = Array.from({ length: 1500 }, (_, i) => `Section ${i} with a longer title`);
    const list = `<ol start="3">${texts.map((t, i) => `<li data-h="${i % 3 === 0 ? 60 : 20}"><a href="#s${i}">${t}</a></li>`).join('')}</ol>`;
    expect(list.length).toBeGreaterThan(40_000);
    const bs = [...blocks(5), { from: 50, to: 60, html: list }, ...blocks(200, ' tail').map((b) => ({ ...b, from: b.from + 100, to: b.to + 100 }))];
    v.set({ css: '', blocks: bs });
    const seen = new Map<string, number>();
    let most = 0;
    let last = -1;
    for (let guard = 0; guard < 5000 && h.scroller.scrollTop !== last; guard++) {
      last = h.scroller.scrollTop;
      const block = h.content.querySelector<HTMLElement>('.self-block[data-from="50"]');
      if (block) {
        const items = Array.from(block.querySelectorAll('li')).filter((li) => !li.classList.contains('self-vp-spacer'));
        most = Math.max(most, items.length);
        // Items are a contiguous run of the list; the first is numbered as in the full list.
        const idx = items.map((li) => texts.indexOf(li.textContent ?? ''));
        expect(idx).toEqual(idx.map((_, k) => (idx[0] as number) + k));
        const head = items[0];
        if (head && (idx[0] as number) > 0) expect(head.getAttribute('value')).toBe(String(3 + (idx[0] as number)));
        for (const li of items) seen.set(li.textContent ?? '', (seen.get(li.textContent ?? '') ?? 0) + 1);
        for (const sp of Array.from(block.querySelectorAll('li.self-vp-spacer'))) expect(sp.getAttribute('aria-hidden')).toBe('true');
      }
      scrollTo(h, h.scroller.scrollTop + VH - 50);
    }
    expect([...seen.keys()].sort()).toEqual([...texts].sort());
    expect(most).toBeLessThan(200);
    // Printing gets the whole list.
    v.expandAll();
    expect(h.content.querySelector('.self-block[data-from="50"]')?.innerHTML).toBe(list);
  });

  it('keeps an item of a long list in place while scrolling through it', () => {
    const h = harness();
    const v = preview(h);
    const list = `<ul>${Array.from({ length: 2000 }, (_, i) => `<li data-h="${i % 4 === 0 ? 80 : 25}">item ${i} of the table of contents</li>`).join('')}</ul>`;
    v.set({ css: '', blocks: [{ from: 0, to: 10, html: list }, ...blocks(50).map((b) => ({ ...b, from: b.from + 20, to: b.to + 20 }))] });
    const itemTop = () => {
      const top = h.scroller.scrollTop;
      for (const li of Array.from(h.content.querySelectorAll('li:not(.self-vp-spacer)'))) {
        const y = h.layout.top(li);
        if (y + realHeight(li) > top) return { text: li.textContent, offset: y - top };
      }
      return null;
    };
    let checked = 0;
    const steps = (step: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const before = itemTop();
        const y = h.scroller.scrollTop;
        scrollTo(h, y + step);
        const after = itemTop();
        const moved = h.scroller.scrollTop - y;
        if (before && after && before.text === after.text) {
          checked++;
          expect(after.offset - before.offset).toBeCloseTo(-moved, 5);
        }
      }
    };
    steps(13, 600);
    // Jump into the middle of the list (items estimated), then up through unmeasured items.
    scrollTo(h, 40_000);
    steps(-13, 600);
    expect(checked).toBeGreaterThan(200);
  });

  it('lists the items of a windowed list and scrolls one of them into view (search, D78)', () => {
    const h = harness();
    const v = preview(h);
    const list = `<ul>${Array.from({ length: 2000 }, (_, i) => `<li data-h="${i % 4 === 0 ? 80 : 25}">item ${i} of the table of contents</li>`).join('')}</ul>`;
    v.set({ css: '', blocks: [...blocks(3), { from: 40, to: 50, html: list }, ...blocks(50).map((b) => ({ ...b, from: b.from + 60, to: b.to + 60 }))] });
    expect(v.listItems(0)).toBeNull();
    for (const k of [1500, 7, 1999, 640]) {
      v.scrollToListItem(3, k, 50);
      const items = v.listItems(3);
      expect(items?.length).toBe(2000);
      const item = items?.[k] as Element;
      expect(item.textContent).toBe(`item ${k} of the table of contents`);
      expect(item.isConnected, `item ${k} is mounted`).toBe(true);
      expect(Math.abs(h.layout.top(item) - (h.scroller.scrollTop + 50)), `item ${k} is 50 px below the top`).toBeLessThanOrEqual(1);
    }
  });

  it('reuses the elements of unchanged blocks on a new result, and hydrates only new plugin blocks', () => {
    const h = harness();
    const hydrated: string[] = [];
    const v = preview(h, { hydrate: (el) => hydrated.push(el.textContent ?? '') });
    const bs = blocks(50);
    bs[1] = { from: 10, to: 18, html: '<div data-self-plugin="mermaid" data-h="80">graph</div>' };
    v.set({ css: '', blocks: bs });
    expect(hydrated).toEqual(['graph']);
    const before = Array.from(h.content.querySelectorAll<HTMLElement>('.self-block'));
    // An edit in block 3 shifts everything after it by 5.
    const next = bs.map((b, i) => (i < 3 ? b : { from: b.from + 5, to: b.to + 5, html: i === 3 ? '<p data-h="40">edited</p>' : b.html }));
    v.set({ css: '', blocks: next });
    const after = Array.from(h.content.querySelectorAll<HTMLElement>('.self-block'));
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe(before[1]); // the hydrated plugin block survives
    expect(after[3]).not.toBe(before[3]);
    expect(after[3]?.textContent).toBe('edited');
    expect(after[4]).toBe(before[4]);
    expect(after[4]?.dataset['from']).toBe(String(next[4]?.from));
    expect(hydrated).toEqual(['graph']);
    expect(mountedBlocks(h)).toEqual(next.slice(0, after.length).map((b) => [b.from, b.html]));
  });

  it('keeps hydrated blocks aside when they scroll away and remounts them without hydrating again', () => {
    const h = harness();
    let calls = 0;
    const v = preview(h, { hydrate: () => calls++ });
    const bs = blocks(400);
    bs[0] = { from: 0, to: 8, html: '<div data-self-plugin="math" data-h="60">x</div>' };
    v.set({ css: '', blocks: bs });
    const el = h.content.querySelector('[data-self-plugin]');
    expect(calls).toBe(1);
    scrollTo(h, 8000);
    expect(h.content.querySelector('[data-self-plugin]')).toBeNull();
    scrollTo(h, 0);
    expect(h.content.querySelector('[data-self-plugin]')).toBe(el);
    expect(calls).toBe(1);
  });

  it('maps positions both ways for scroll sync, and scrolls to a block', () => {
    const h = harness();
    const v = preview(h);
    const bs = blocks(1000);
    v.set({ css: '', blocks: bs });
    let prev = -Infinity;
    for (let i = 0; i < v.count(); i++) {
      const s = v.segment(i);
      expect(s.top).toBeGreaterThanOrEqual(prev);
      expect(s.bottom).toBeGreaterThanOrEqual(s.top);
      prev = s.top;
    }
    expect(v.span(7)).toEqual({ from: 70, to: 78 });
    expect(v.indexAtPos(0)).toBe(0);
    expect(v.indexAtPos(75)).toBe(7);
    expect(v.indexAtPos(999_999)).toBe(999);
    v.scrollToIndex(600);
    const el = v.elementAt(600);
    expect(el).toBeDefined();
    expect(Math.abs(h.layout.top(el as HTMLElement) - h.scroller.scrollTop)).toBeLessThanOrEqual(1);
    // Mounted blocks' segments are their real positions.
    expect(v.segment(600).top).toBeCloseTo(h.layout.top(el as HTMLElement), 3);
  });

  it('prints everything on demand and virtualises again after', () => {
    const h = harness();
    const v = preview(h);
    const bs = blocks(300);
    v.set({ css: 'p{}', blocks: bs });
    expect(v.fullHtml()).toBe(previewHtml({ css: 'p{}', blocks: bs }));
    v.expandAll();
    expect(mountedBlocks(h)).toEqual(bs.map((b) => [b.from, b.html]));
    v.collapse();
    expect(mountedBlocks(h).length).toBeLessThan(60);
    expect(mountedBlocks(h)[0]?.[0]).toBe(0);
  });

  it('follows the zoom: spacers in CSS pixels, heights in proportion; clears for an empty result', () => {
    const h = harness();
    const v = preview(h);
    const bs = blocks(500);
    v.set({ css: '', blocks: bs });
    // Measure every block, then back to the top.
    for (let y = 0; y < h.total(); y += VH) scrollTo(h, y);
    scrollTo(h, 0);
    const before = h.total();
    const topFrom = topBlock(h)?.from;
    zoom = 2; // the browser now draws everything twice as tall...
    v.setZoom(2); // ...and the preview is told
    expect(h.total()).toBeGreaterThan(before * 1.95);
    expect(h.total()).toBeLessThan(before * 2.05);
    expect(topBlock(h)?.from).toBe(topFrom);
    v.set({ css: '', blocks: [] });
    expect(h.content.querySelectorAll('.self-block')).toHaveLength(0);
  });

  it('drives scroll sync through its geometry, ignoring its own anchoring scrolls', async () => {
    const DOC = Array.from({ length: 200 }, (_, i) => `para ${i}\n`).join('\n');
    const view: EditorView = mount(DOC, selfscribe({ parse: async (s) => engineResult(s), mode: 'source' }));
    try {
      await until(() => getResult(view.state) !== null);
      const s = view.scrollDOM;
      s.getBoundingClientRect = () => ({ top: 0, bottom: 300, height: 300, left: 0, right: 0, width: 0, x: 0, y: 0, toJSON() {} }) as DOMRect;
      Object.defineProperty(view, 'documentTop', { get: () => -s.scrollTop });
      (view as { lineBlockAt: (pos: number) => BlockInfo }).lineBlockAt = (pos: number) => {
        const n = view.state.doc.lineAt(pos).number;
        return { top: (n - 1) * 20, bottom: n * 20, height: 20 } as BlockInfo;
      };
      const h = harness();
      const v = preview(h);
      const result = getResult(view.state);
      v.set(result);
      const stop = syncScroll(view, h.scroller, v);
      // Editor line 201 is block 100's start: the preview scrolls to block 100's top.
      s.scrollTop = 4000;
      s.dispatchEvent(new Event('scroll'));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      // happy-dom fires no scroll event for a programmatic scroll; a browser would.
      h.scroller.dispatchEvent(new Event('scroll'));
      const el = v.elementAt(100);
      expect(el).toBeDefined();
      expect(Math.abs(h.layout.top(el as HTMLElement) - h.scroller.scrollTop)).toBeLessThanOrEqual(1);
      stop();
    } finally {
      view.destroy();
    }
  });
});

describe('VirtualPreview for document styles (D79)', () => {
  it('decorates every placed block with its index, reused or new, and again on request', () => {
    const h = harness();
    const seen = new Map<number, number>();
    let calls = 0;
    const v = preview(h, {
      decorate: (el, i) => {
        calls++;
        el.dataset['index'] = String(i);
        seen.set(Number(el.dataset['from']), i);
      },
    });
    const bs = blocks(500);
    v.set({ css: '', blocks: bs });
    for (const el of Array.from(h.content.querySelectorAll<HTMLElement>('.self-block'))) {
      expect(Number(el.dataset['index'])).toBe(Number(el.dataset['from']) / 10);
    }
    scrollTo(h, 4000);
    for (const el of Array.from(h.content.querySelectorAll<HTMLElement>('.self-block'))) {
      expect(Number(el.dataset['index'])).toBe(Number(el.dataset['from']) / 10);
    }
    // A new result with one block inserted at the top: reused elements get their new index.
    const shifted = [{ from: 0, to: 5, html: '<p data-h="20">new</p>' }, ...bs.map((b) => ({ ...b, from: b.from + 10, to: b.to + 10 }))];
    v.set({ css: '', blocks: shifted });
    for (const el of Array.from(h.content.querySelectorAll<HTMLElement>('.self-block'))) {
      expect(Number(el.dataset['index'])).toBe(Number(el.dataset['from']) / 10);
    }
    const before = calls;
    v.redecorate();
    expect(calls - before).toBe(h.content.querySelectorAll('.self-block').length);
  });

  it('mounts every block when asked (columns), keeps them through scrolling, and windows again after', () => {
    const h = harness();
    const v = preview(h);
    const bs = blocks(300);
    v.set({ css: '', blocks: bs });
    expect(h.content.querySelectorAll('.self-block').length).toBeLessThan(60);
    v.setMountAll(true);
    expect(v.mountsAll()).toBe(true);
    expect(mountedBlocks(h).map(([from]) => from)).toEqual(bs.map((b) => b.from));
    expect(h.content.querySelector('.self-vp-spacer:not(:last-child)')).toBeNull();
    scrollTo(h, 3000);
    expect(h.content.querySelectorAll('.self-block').length).toBe(300);
    v.set({ css: '', blocks: blocks(280) });
    expect(h.content.querySelectorAll('.self-block').length).toBe(280);
    // Going to a block (find, links) scrolls to it.
    v.scrollToIndex(200, 10);
    const el = v.elementAt(200) as HTMLElement;
    expect(h.layout.top(el) - h.scroller.scrollTop).toBe(10);
    v.setMountAll(false);
    expect(h.content.querySelectorAll('.self-block').length).toBeLessThan(60);
    const top = topBlock(h);
    expect(top).not.toBeNull();
  });
});
