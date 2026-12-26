// `selfscribe/morph`: a text turning into its page, word by word (D280). Two laid-out surfaces are
// read, the source text and the rendered page; every word that is on both travels from one place
// to the other, the marks shrink into the words they mark, and what only the page has fades in.
// The caller gives a time from 0 (all text) to 1 (all page), so it can play or follow a slider.
//
// Nothing here parses Selfscribe: a word is matched with the same word in the same block, in order.

/** A word, or a run of marks, as it stands on one of the two surfaces. */
export interface MorphWord {
  text: string;
  /** Letters and digits, or marks only. */
  word: boolean;
  /** The block it is in; words are matched within a block. */
  block: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** How it looks: the CSS a copy of it needs. */
  look: string;
}

export interface MorphOptions {
  /** How far the words are spread over the time, 0 (all together) to 0.6 (one by one). */
  stagger?: number;
}

const TOKENS = /[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*|[^\s\p{L}\p{N}\p{M}]+/gu;

const LOOK = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-caps', 'font-stretch', 'font-feature-settings', 'letter-spacing', 'color', 'text-transform', 'line-height'] as const;

function lookOf(el: Element, root: Element, grounds: boolean): string {
  const s = getComputedStyle(el);
  const parts = LOOK.map((p) => `${p}: ${s.getPropertyValue(p)}`);
  // A line under or through the text belongs to an element around it.
  const lines = new Set<string>();
  for (let e: Element | null = el; e; e = e === root ? null : e.parentElement) {
    const line = getComputedStyle(e).textDecorationLine;
    if (line && line !== 'none') for (const l of line.split(' ')) lines.add(l);
  }
  // Light words on a dark box carry the box with them, or they could not be read on the way.
  for (let e: Element | null = grounds ? el : null; e && e !== root; e = e.parentElement) {
    const ground = getComputedStyle(e).backgroundColor;
    if (/^rgb\(|^#|^color\([^/]*\)$/.test(ground)) {
      parts.push(`background-color: ${ground}`, `box-shadow: 0 0 0 2px ${ground}`);
      break;
    }
  }
  if (lines.size) parts.push(`text-decoration-line: ${[...lines].join(' ')}`);
  return parts.join('; ');
}

/**
 * The words of `root` as laid out, relative to `origin`. `blockOf` gives a text node's block, or
 * null to leave it out. `grounds` lets words carry the box they stand on (the page's words need
 * it, a text's lines do not). At most `limit` are read.
 */
export function wordsOf(root: Element, origin: DOMRect, blockOf: (node: Text) => number | null, { grounds = false, limit = 1500 }: { grounds?: boolean; limit?: number } = {}): MorphWord[] {
  const out: MorphWord[] = [];
  const looks = new Map<Element, string>();
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node && out.length < limit; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement;
    if (!parent || !node.data.trim() || parent.closest('script, style, svg, [hidden]')) continue;
    const block = blockOf(node);
    if (block === null) continue;
    let look = looks.get(parent);
    for (const m of node.data.matchAll(TOKENS)) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (!r || r.width === 0 || r.height === 0) continue;
      if (look === undefined) looks.set(parent, (look = lookOf(parent, root, grounds)));
      out.push({ text: m[0], word: /[\p{L}\p{N}]/u.test(m[0]), block, x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height, look });
    }
  }
  return out;
}

const same = (s: string): string => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"');

/** The longest common run of words of two blocks, in order: index pairs. */
export function matchWords(a: readonly string[], b: readonly string[]): [number, number][] {
  const n = a.length;
  const m = b.length;
  const width = m + 1;
  const best = new Uint16Array((n + 1) * width);
  const at = (i: number, j: number): number => best[i * width + j] ?? 0;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i * width + j] = a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) out.push([i++, j++]);
    else if (at(i + 1, j) >= at(i, j + 1)) i++;
    else j++;
  }
  return out;
}

/** What moves: a word on both sides, or one with nowhere to go or come from. */
interface Mover {
  from: MorphWord | null;
  to: MorphWord | null;
  /** For a mark: the word it shrinks into. */
  into: Mover | null;
  a: HTMLElement | null;
  b: HTMLElement | null;
  delay: number;
}

function pairUp(source: readonly MorphWord[], page: readonly MorphWord[]): Mover[] {
  const group = (list: readonly MorphWord[]): Map<number, MorphWord[]> => {
    const by = new Map<number, MorphWord[]>();
    for (const w of list) {
      const g = by.get(w.block);
      if (g) g.push(w);
      else by.set(w.block, [w]);
    }
    return by;
  };
  const left = group(source);
  const right = group(page);
  const movers: Mover[] = [];
  const mover = (from: MorphWord | null, to: MorphWord | null): Mover => ({ from, to, into: null, a: null, b: null, delay: 0 });
  for (const block of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(block) ?? [];
    const b = right.get(block) ?? [];
    const pairs = matchWords(a.map((w) => same(w.text)), b.map((w) => same(w.text)));
    const toOf = new Map(pairs);
    const taken = new Set(pairs.map(([, j]) => j));
    const mine = a.map((w, i) => mover(w, toOf.has(i) ? (b[toOf.get(i) as number] as MorphWord) : null));
    for (const [i, m] of mine.entries()) {
      if (m.to) continue;
      // An opening mark goes into the word after it, a closing one into the word before.
      const next = mine.slice(i + 1).find((x) => x.to);
      const prev = mine.slice(0, i).reverse().find((x) => x.to);
      const gap = (x: Mover | undefined): number => (x?.from && m.from ? Math.abs(x.from.y - m.from.y) * 20 + Math.min(Math.abs(x.from.x - m.from.x - m.from.w), Math.abs(m.from.x - x.from.x - x.from.w)) : Infinity);
      m.into = (gap(next) <= gap(prev) ? next : prev) ?? null;
    }
    movers.push(...mine, ...b.flatMap((w, j) => (taken.has(j) ? [] : [mover(null, w)])));
  }
  return movers;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => t * t * (3 - 2 * t);
const clamp = (t: number): number => Math.min(1, Math.max(0, t));

/** The moving words, drawn in `stage` (a positioned box the size of the two surfaces). */
export class Morph {
  private readonly movers: Mover[];
  private readonly stagger: number;
  private frame = 0;
  private time = 0;

  constructor(
    private readonly stage: HTMLElement,
    source: readonly MorphWord[],
    page: readonly MorphWord[],
    options: MorphOptions = {},
  ) {
    this.stagger = options.stagger ?? 0.35;
    this.movers = pairUp(source, page);
    // The words on both sides set the pace, so the first of them moves as soon as the time does.
    const rows = this.movers.flatMap((m) => (m.from && m.to ? [m.from.y] : []));
    const above = Math.max(0, rows.reduce((a, b) => Math.min(a, b), stage.clientHeight));
    const tall = Math.max(1, Math.min(stage.clientHeight, rows.reduce((a, b) => Math.max(a, b), 0)) - above);
    const wide = Math.max(1, stage.clientWidth);
    const bits = document.createDocumentFragment();
    const copy = (w: MorphWord): HTMLElement => {
      const el = document.createElement('span');
      el.style.cssText = `${w.look}; position: absolute; left: 0; top: 0; margin: 0; white-space: pre; transform-origin: 0 0; line-height: ${w.h}px; pointer-events: none; will-change: transform`;
      el.textContent = w.text;
      bits.append(el);
      return el;
    };
    for (const m of this.movers) {
      if (m.from) m.a = copy(m.from);
      if (m.to) m.b = copy(m.to);
      const w = m.from ?? (m.to as MorphWord);
      // Reading order: the top of the text goes first.
      m.delay = clamp((w.y - above + (w.x / wide) * 30) / tall) * this.stagger;
    }
    stage.append(bits);
    this.set(0);
  }

  /** How many words are on both sides. */
  get matched(): number {
    return this.movers.filter((m) => m.from && m.to).length;
  }

  private local(m: Mover): number {
    return ease(clamp((this.time - m.delay) / (1 - this.stagger)));
  }

  /** Shows the moment `t`, 0 the text and 1 the page. */
  set(t: number): void {
    this.time = clamp(t);
    for (const m of this.movers) {
      const s = this.local(m);
      if (m.from && m.to) {
        const { from, to } = m;
        const x = mix(from.x, to.x, s);
        const y = mix(from.y, to.y, s);
        const w = mix(from.w, to.w, s);
        const h = mix(from.h, to.h, s);
        this.place(m.a, x, y, w / from.w, h / from.h, Math.min(1, 2 - 2 * s));
        this.place(m.b, x, y, w / to.w, h / to.h, Math.min(1, 2 * s));
      } else if (m.from) {
        // A mark shrinks into its word on the way.
        const goal = m.into?.to;
        const gone = clamp(s * 1.6);
        const k = goal ? 1 - gone : 1;
        const x = goal ? mix(m.from.x, goal.x, s) : m.from.x;
        const y = goal ? mix(m.from.y, goal.y + goal.h / 2, s) : m.from.y;
        this.place(m.a, x, y, k, k, 1 - gone);
      } else if (m.to) {
        this.place(m.b, m.to.x, m.to.y, 1, 1, clamp(s * 2 - 1));
      }
    }
  }

  private place(el: HTMLElement | null, x: number, y: number, sx: number, sy: number, opacity: number): void {
    if (!el) return;
    el.style.opacity = opacity.toFixed(3);
    if (opacity > 0) el.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
  }

  get at(): number {
    return this.time;
  }

  /** Plays to `to` in `ms`; `onTime` follows (for a slider). Resolves false when stopped on the way. */
  play(to: number, ms: number, onTime?: (t: number) => void): Promise<boolean> {
    this.stop();
    const from = this.time;
    const start = performance.now();
    return new Promise((done) => {
      this.stopped = () => done(false);
      const step = (now: number): void => {
        const k = ms <= 0 ? 1 : clamp((now - start) / ms);
        this.set(mix(from, to, k));
        onTime?.(this.time);
        if (k < 1) this.frame = requestAnimationFrame(step);
        else {
          this.stopped = null;
          done(true);
        }
      };
      this.frame = requestAnimationFrame(step);
    });
  }

  private stopped: (() => void) | null = null;

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.stopped?.();
    this.stopped = null;
  }

  destroy(): void {
    this.stop();
    for (const m of this.movers) {
      m.a?.remove();
      m.b?.remove();
    }
  }
}
