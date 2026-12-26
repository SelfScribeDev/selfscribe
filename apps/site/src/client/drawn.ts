// Playing with a drawing (the fonts page): a bar is dragged, a star tapped, a column pulled up.
// What changes is the text, and the font draws the new text. What the text becomes is `play` of
// selfscribe-font; this file is the pointer.

import { holds, onDrawing, play, playOf, type Touch } from 'selfscribe-font/play';

/** A drawing under a pointer: its text now, and how to change it. */
export interface Drawing {
  name: string;
  text: string;
  /** Where it is, asked again after each change: a page may draw it anew. */
  el: () => Element | null;
  write: (text: string) => void;
  /** The hand is off: what the text was, and what it is. */
  done?: (start: string, now: string) => void;
}

/** The letter of `el` under `x`: some letters of a drawing have no width of their own. */
function letterAt(el: Element, x: number): number {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const r = document.createRange();
  let [at, best, nearest] = [0, 0, Infinity];
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    for (let i = 0; i < n.length && at < 400; i++, at++) {
      r.setStart(n, i);
      r.setEnd(n, i + 1);
      const b = r.getBoundingClientRect();
      if (b.width < 0.5) continue;
      const off = x < b.left ? b.left - x : x > b.right ? x - b.right : 0;
      if (off < nearest) [best, nearest] = [at, off];
    }
  }
  return best;
}

/** The box of the letters `from` to `to` of `el`. */
function boxOf(el: Element, from: number, to: number): DOMRect {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const r = document.createRange();
  r.selectNodeContents(el);
  let at = 0;
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    if (from >= at && from < at + n.length) r.setStart(n, from - at);
    if (to > at && to <= at + n.length) r.setEnd(n, to - at);
    at += n.length;
  }
  return r.getBoundingClientRect();
}

/** Lets the drawings inside `host` be played with; `find` says what is under a press. */
export function playIn(host: HTMLElement, find: (e: PointerEvent) => Drawing | null): void {
  let held: { d: Drawing; how: string; box: DOMRect; first: Touch; start: string; now: string; x: number; y: number; moved: boolean; id: number } | null = null;
  const touch = (box: DOMRect, at: number, e: PointerEvent): Touch => ({ x: (e.clientX - box.left) / box.width, y: (box.bottom - e.clientY) / box.height, at, ratio: box.width / box.height });
  const put = (text: string | null): void => {
    if (!held || text === null || text === held.now) return;
    held.now = text;
    held.d.write(text);
  };

  host.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const d = find(e);
    const el = d?.el();
    const how = d ? playOf(d.name) : null;
    if (!d || !el || !how) return;
    // The letters' own box: an element may be wider than its text, and a sentence than its drawing.
    const at = letterAt(el, e.clientX);
    const box = boxOf(el, ...holds(d.name, d.text, at));
    if (!box.width || !box.height) return;
    const first = touch(box, at, e);
    if (play(d.name, d.text, first) === null) return;
    held = { d, how, box, first, start: d.text, now: d.text, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
    if (how === 'press') return;
    // No text is selected by the drag. A finger still scrolls the page unless the drawing is pulled.
    e.preventDefault();
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => {
    if (!held && e.pointerType === 'mouse') {
      // The words around a drawing are only words.
      const el = e.composedPath().find((x): x is HTMLElement => x instanceof HTMLElement && x.dataset['play'] !== undefined);
      if (el) el.style.cursor = onDrawing(drawingOf(el), el.textContent ?? '', letterAt(el, e.clientX)) ? '' : 'auto';
    }
    if (!held || e.pointerId !== held.id || held.how === 'press') return;
    if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 3) return;
    held.moved = true;
    put(play(held.d.name, held.start, held.first, touch(held.box, held.first.at, e)));
  });
  const end = (e: PointerEvent): void => {
    if (!held || e.pointerId !== held.id) return;
    const still = Math.hypot(e.clientX - held.x, e.clientY - held.y) < 6;
    if (e.type === 'pointerup' && !held.moved && still) put(play(held.d.name, held.start, held.first));
    if (held.now !== held.start) held.d.done?.(held.start, held.now);
    held = null;
  };
  host.addEventListener('pointerup', end);
  host.addEventListener('pointercancel', end);
}

const drawingOf = (el: Element): string => getComputedStyle(el).getPropertyValue('--draw').trim();

/** The drawings of a rendered page, outermost elements only, with a cursor that says what each does. */
export function markDrawings(page: ParentNode): HTMLElement[] {
  const out = [...page.querySelectorAll<HTMLElement>('.self-block *')].filter((el) => {
    const name = drawingOf(el);
    return name !== '' && !(el.parentElement && drawingOf(el.parentElement) === name);
  });
  for (const el of out) {
    const how = playOf(drawingOf(el));
    if (how) el.dataset['play'] = how;
  }
  return out;
}

export const HANDS_CSS = '[data-play] { cursor: pointer; } [data-play="slide"] { cursor: ew-resize; touch-action: pan-y; } [data-play="lift"] { cursor: ns-resize; touch-action: none; }';

/** Where the text of a drawing is in the document it was drawn from; -1 when it cannot be told. */
export function placeOf(el: Element, source: string): number {
  const block = el.closest('.self-block');
  const [from, to] = [Number(block?.getAttribute('data-from')), Number(block?.getAttribute('data-to'))];
  const text = el.textContent ?? '';
  if (!block || !text || !Number.isFinite(from) || !Number.isFinite(to)) return -1;
  // The same text as often before it in the source as on the page.
  const before = document.createRange();
  before.setStart(block, 0);
  before.setEndBefore(el.firstChild ?? el);
  const off = before.toString().length;
  const shown = block.textContent ?? '';
  const own = source.slice(from, to);
  let i = own.indexOf(text);
  for (let j = shown.indexOf(text); j >= 0 && j < off && i >= 0; j = shown.indexOf(text, j + 1)) i = own.indexOf(text, i + 1);
  return i < 0 ? -1 : from + i;
}
