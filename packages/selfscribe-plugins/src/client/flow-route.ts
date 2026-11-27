/**
 * `flow`: the paths of links. Orthogonal links are found by Flowcraft's A* search over a
 * sparse grid made from the edges of the boxes, so they go round nodes rather than through
 * them, prefer the middle of a channel, and pay for bends and for running along or across
 * links already drawn. Several links on one side of a box get spread-out attachment points.
 * Straight and curved links go from edge to edge. Crossings get small hops, and labels are
 * slid along their link until they clear the boxes and the other labels. No DOM here.
 */

import { isPart, type ArrowKind, type FlowDiagram, type FlowLink, type FlowNode } from "./flow-parse.js";
import { sourceOf, terminalSide } from "./flow-circuit.js";
import { FONT, SHAPE_DEFS, TABLE_HEAD, TABLE_ROW, linkLabel, measure, underText, type Bound, type Box, type Layout, type Pt } from "./flow-layout.js";

const r1 = (v: number) => Math.round(v * 10) / 10;
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
const unit = (dx: number, dy: number): Pt => {
  const l = Math.hypot(dx, dy) || 1;
  return { x: dx / l, y: dy / l };
};
const center = (b: Box): Pt => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ arrow heads

export interface ArrowPart {
  mode: "fill" | "stroke" | "hollow";
  d: string;
}
/** Arrow heads in local space: the tip at 0,0 pointing along +x. `back` is how far the line stops short. */
export const ARROW_DEFS: Record<ArrowKind, { back: number; parts: (s: number) => ArrowPart[] }> = {
  none: { back: 0, parts: () => [] },
  arrow: { back: 0.8, parts: (s) => [{ mode: "fill", d: `M0,0L${-s},${-s * 0.45}L${-s * 0.78},0L${-s},${s * 0.45}Z` }] },
  triangle: { back: 1, parts: (s) => [{ mode: "fill", d: `M0,0L${-s},${-s * 0.5}L${-s},${s * 0.5}Z` }] },
  open: { back: 0, parts: (s) => [{ mode: "stroke", d: `M${-s},${-s * 0.5}L0,0L${-s},${s * 0.5}` }] },
  diamond: { back: 1.8, parts: (s) => [{ mode: "fill", d: `M0,0L${-s * 0.9},${-s * 0.42}L${-s * 1.8},0L${-s * 0.9},${s * 0.42}Z` }] },
  odiamond: { back: 1.8, parts: (s) => [{ mode: "hollow", d: `M0,0L${-s * 0.9},${-s * 0.42}L${-s * 1.8},0L${-s * 0.9},${s * 0.42}Z` }] },
  circle: { back: 0.8, parts: (s) => [{ mode: "fill", d: `M0,0a${s * 0.4},${s * 0.4} 0 1 0 ${-s * 0.8},0a${s * 0.4},${s * 0.4} 0 1 0 ${s * 0.8},0Z` }] },
  many: { back: 0, parts: (s) => [{ mode: "stroke", d: `M${-s},0L0,${-s * 0.55}M${-s},0L0,0M${-s},0L0,${s * 0.55}` }] },
  one: { back: 0, parts: (s) => [{ mode: "stroke", d: `M${-s * 0.45},${-s * 0.55}V${s * 0.55}M${-s * 0.85},${-s * 0.55}V${s * 0.55}` }] },
};
export const arrowSize = (heavy: boolean) => (heavy ? 13 : 10);

// ------------------------------------------------------------------ ends of links

type Side = "e" | "w" | "s" | "n";
const DIRS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SIDES: readonly Side[] = ["e", "w", "s", "n"];
const SIDE_INDEX: Record<Side, number> = { e: 0, w: 1, s: 2, n: 3 };
const OPP: Record<Side, Side> = { e: "w", w: "e", n: "s", s: "n" };

interface End {
  b: Box;
  c: Pt;
  bound: Bound;
  rows: number;
  /** A circuit part: its wires meet the ends of its symbol, never slid along a side. */
  part?: boolean;
  /** How far its words reach under it: a link from below meets it under them, not through them. */
  drop?: number;
}
interface Cand {
  p: Pt;
  dir: readonly [number, number];
  pen: number;
  tag: Side | "fixed";
  al?: boolean;
}

function boundaryToward(b: Box, bound: Bound, tx: number, ty: number): Pt {
  const c = center(b);
  const dx = tx - c.x;
  const dy = ty - c.y;
  const hw = b.w / 2;
  const hh = b.h / 2;
  if (!dx && !dy) return c;
  let t: number;
  if (bound === "ellipse") t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
  else if (bound === "diamond") t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/** A point on side `side` of `b`, `t` of the way along it, on the outline of a round or diamond shape. */
/**
 * The straight line across the gap between facing sides of boxes `a` and `b`, when they are
 * from 12 (room for an arrowhead) to under 40 apart and share a band at least 8 wide across
 * it: through the middle of that band. Null otherwise (D256).
 */
function straightAcross(a: End, b: End): [Pt, Pt] | null {
  const A = a.b;
  const B = b.b;
  const gap = (lo1: number, len1: number, lo2: number, len2: number) => (lo2 >= lo1 + len1 ? lo2 - (lo1 + len1) : lo1 >= lo2 + len2 ? lo1 - (lo2 + len2) : -1);
  const gx = gap(A.x, A.w, B.x, B.w);
  const gy = gap(A.y, A.h, B.y, B.h);
  if (gx >= 12 && gx < 40 && gy < 0) {
    const lo = Math.max(A.y, B.y);
    const hi = Math.min(A.y + A.h, B.y + B.h);
    if (hi - lo < 8) return null;
    const y = (lo + hi) / 2;
    const right = B.x > A.x;
    return [sidePoint(A, right ? "e" : "w", (y - A.y) / A.h, a.bound), sidePoint(B, right ? "w" : "e", (y - B.y) / B.h, b.bound)];
  }
  if (gy >= 12 && gy < 40 && gx < 0 && !a.drop && !b.drop) {
    const lo = Math.max(A.x, B.x);
    const hi = Math.min(A.x + A.w, B.x + B.w);
    if (hi - lo < 8) return null;
    const x = (lo + hi) / 2;
    const down = B.y > A.y;
    return [sidePoint(A, down ? "s" : "n", (x - A.x) / A.w, a.bound), sidePoint(B, down ? "n" : "s", (x - B.x) / B.w, b.bound)];
  }
  return null;
}

function sidePoint(b: Box, side: Side, t = 0.5, bound: Bound = "rect"): Pt {
  const p = side === "e" ? { x: b.x + b.w, y: b.y + b.h * t } : side === "w" ? { x: b.x, y: b.y + b.h * t } : side === "s" ? { x: b.x + b.w * t, y: b.y + b.h } : { x: b.x + b.w * t, y: b.y };
  if (bound === "rect") return p;
  const c = center(b);
  const bend = (u: number) => (bound === "diamond" ? 1 - Math.abs(u) : Math.sqrt(1 - u * u));
  if (side === "n" || side === "s") return { x: p.x, y: c.y + (side === "s" ? 1 : -1) * (b.h / 2) * bend(clamp((p.x - c.x) / (b.w / 2), -0.98, 0.98)) };
  return { x: c.x + (side === "e" ? 1 : -1) * (b.w / 2) * bend(clamp((p.y - c.y) / (b.h / 2), -0.98, 0.98)), y: p.y };
}

/** Where a link meets side `side` of an end: on its outline, or under the words that sit below it. */
function endPoint(e: End, side: Side, t = 0.5): Pt {
  const p = sidePoint(e.b, side, t, e.bound);
  return side === "s" && e.drop ? { x: p.x, y: e.b.y + e.b.h + e.drop } : p;
}

/** A written side (`e`, or `e2` for a table's second row; `r2` picks the side facing `other`). */
function portPoint(e: End, port: string, other: Pt): Cand | null {
  const m = /^([nesw]|r)(\d+)?$/.exec(port);
  if (!m) return null;
  const side = (m[1] === "r" ? (other.x >= e.c.x ? "e" : "w") : m[1]) as Side;
  const p = endPoint(e, side);
  if (m[2] && (side === "e" || side === "w") && e.rows > 0) p.y = e.b.y + TABLE_HEAD + (clamp(Number(m[2]), 1, e.rows) - 0.5) * TABLE_ROW;
  return { p, dir: DIRS[SIDE_INDEX[side]] ?? [1, 0], pen: 0, tag: "fixed" };
}

function candidates(e: End, port: string | undefined, other: Pt, want: Side | null): Cand[] {
  if (port) {
    const pp = portPoint(e, port, other);
    if (pp) return [pp];
  }
  const dx = other.x - e.c.x;
  const dy = other.y - e.c.y;
  const L = Math.hypot(dx, dy) || 1;
  // A link that runs back against the flow (its other end is behind the side the flow would
  // use) leaves and arrives across the flow instead: the wanted side would have it turn right
  // round, and the side behind is where the forward links come in.
  const wd = want ? (DIRS[SIDE_INDEX[want]] ?? [1, 0]) : null;
  const back = !!wd && (wd[0] * dx + wd[1] * dy) / L < -0.5;
  return SIDES.map((s) => {
    const d = DIRS[SIDE_INDEX[s]] ?? [1, 0];
    const dot = (d[0] * dx + d[1] * dy) / L;
    let pen = dot > 0.35 ? 0 : dot > -0.2 ? 60 : 140;
    if (want && back) pen = pen / 2 + (s === want || s === OPP[want] ? 260 : 0);
    else if (want) pen = pen / 2 + (s === want ? 0 : s === OPP[want] ? 170 : 70);
    return { p: endPoint(e, s), dir: d, pen, tag: s };
  });
}

/** Adds variants of `mine` slid along their side to line up with a facing candidate, for a straight run. */
function align(mine: Cand[], theirs: Cand[], e: End): void {
  if (e.bound !== "rect" || e.part) return;
  const add: Cand[] = [];
  for (const a of mine) {
    if (a.tag === "fixed" || a.al) continue;
    for (const b of theirs) {
      if (a.dir[0] && b.dir[0] === -a.dir[0]) {
        const y = b.p.y;
        if (y > e.b.y + 6 && y < e.b.y + e.b.h - 6 && Math.abs(y - a.p.y) > 0.5) add.push({ ...a, p: { x: a.p.x, y }, pen: a.pen - 2, al: true });
      }
      if (a.dir[1] && b.dir[1] === -a.dir[1]) {
        const x = b.p.x;
        if (x > e.b.x + 6 && x < e.b.x + e.b.w - 6 && Math.abs(x - a.p.x) > 0.5) add.push({ ...a, p: { x, y: a.p.y }, pen: a.pen - 2, al: true });
      }
      // At right angles: slide to where the other end's first step lands, for a single bend.
      if (a.dir[1] && b.dir[0]) {
        const x = b.p.x + b.dir[0] * 20;
        if (x > e.b.x + 6 && x < e.b.x + e.b.w - 6 && Math.abs(x - a.p.x) > 0.5) add.push({ ...a, p: { x, y: a.p.y }, pen: a.pen - 2, al: true });
      }
      if (a.dir[0] && b.dir[1]) {
        const y = b.p.y + b.dir[1] * 20;
        if (y > e.b.y + 6 && y < e.b.y + e.b.h - 6 && Math.abs(y - a.p.y) > 0.5) add.push({ ...a, p: { x: a.p.x, y }, pen: a.pen - 2, al: true });
      }
    }
  }
  mine.push(...add);
}

// ------------------------------------------------------------------ A* on a sparse grid

class Heap {
  private a: [number, number][] = [];
  get size() {
    return this.a.length;
  }
  push(k: number, v: number): void {
    const a = this.a;
    a.push([k, v]);
    let i = a.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if ((a[p] as [number, number])[0] <= (a[i] as [number, number])[0]) break;
      [a[p], a[i]] = [a[i] as [number, number], a[p] as [number, number]];
      i = p;
    }
  }
  pop(): [number, number] {
    const a = this.a;
    const top = a[0] as [number, number];
    const last = a.pop() as [number, number];
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && (a[l] as [number, number])[0] < (a[m] as [number, number])[0]) m = l;
        if (r < a.length && (a[r] as [number, number])[0] < (a[m] as [number, number])[0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i] as [number, number], a[m] as [number, number]];
        i = m;
      }
    }
    return top;
  }
}

export interface Seg {
  v: boolean;
  /** x of a vertical segment, y of a horizontal one. */
  at: number;
  lo: number;
  hi: number;
}
export function segsOf(pts: Pt[]): Seg[] {
  const out: Seg[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1] as Pt;
    const b = pts[i] as Pt;
    if (Math.abs(a.x - b.x) < 0.01) out.push({ v: true, at: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) });
    else if (Math.abs(a.y - b.y) < 0.01) out.push({ v: false, at: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) });
  }
  return out;
}

/**
 * The cheapest orthogonal path from one of `starts` to one of `goals` that keeps `m` clear of
 * every obstacle, or null. `busy` are segments of links already routed: running along one or
 * crossing it costs extra.
 */
export function astar(starts: Cand[], goals: Cand[], obstacles: Box[], region: Box, busy: Seg[] = [], m = 20, bend = 56, stub = m, own: Box[] = []): { pts: Pt[]; s: Cand; g: Cand } | null {
  // `stub` is how far a link runs straight out of a box before it may turn: at least the margin.
  const stubs = [...starts, ...goals].map((q) => ({ x: q.p.x + q.dir[0] * stub, y: q.p.y + q.dir[1] * stub }));
  // Each box grows by the margin, but never so far that it swallows a stub. A box that a stub
  // only comes close to is still in the way, as the box itself with no margin; one that every
  // way out of an end runs into cannot be avoided and is left out, so there is still a route.
  const side = (b: Box, s: Pt) => Math.max(b.x - s.x, s.x - b.x - b.w, b.y - s.y, s.y - b.y - b.h);
  const shut = (b: Box, from: number, to: number) => to > from && stubs.slice(from, to).every((s) => side(b, s) <= 1);
  // The two boxes the link joins are in its way too: it goes round its own box to a side it
  // did not leave from, with the same margin, never through it or along its edge. (Not a box
  // an end is inside of, as a group is for a node in it.)
  const inf = [...obstacles.filter((b) => !shut(b, 0, starts.length) && !shut(b, starts.length, stubs.length)), ...own.filter((b) => stubs.every((s) => side(b, s) >= 0))]
    .map((b) => {
      const g = Math.max(0, Math.min(m, ...stubs.map((s) => side(b, s))) - 1);
      return { x0: b.x - g, y0: b.y - g, x1: b.x + b.w + g, y1: b.y + b.h + g, own: own.includes(b) };
    });
  const X = new Set([region.x, region.x + region.w]);
  const Y = new Set([region.y, region.y + region.h]);
  for (const o of inf) {
    X.add(o.x0 - 1).add(o.x1 + 1);
    Y.add(o.y0 - 1).add(o.y1 + 1);
  }
  for (const s of stubs) {
    X.add(s.x);
    Y.add(s.y);
  }
  // Grid lines at every edge, plus one down the middle of each wide channel.
  const lines = (set: Set<number>): number[] => {
    const a = [...set].sort((p, q) => p - q);
    const out = [a[0] ?? 0];
    for (const v of a.slice(1)) {
      const last = out[out.length - 1] ?? 0;
      if (v - last < 0.5) continue;
      if (v - last > 2 * m) out.push((v + last) / 2);
      out.push(v);
    }
    return out;
  };
  // The grid stays inside the region: boxes outside it are not obstacles, so a path there could cross them.
  const xs = lines(new Set([...X].filter((v) => v >= region.x && v <= region.x + region.w)));
  const ys = lines(new Set([...Y].filter((v) => v >= region.y && v <= region.y + region.h)));
  const NX = xs.length;
  const NY = ys.length;
  if (NX * NY > 90000) return null;
  const xa = (i: number) => xs[i] ?? 0;
  const ya = (j: number) => ys[j] ?? 0;
  const near = (arr: number[], v: number): number => {
    let lo = 0;
    let hi = arr.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((arr[mid] ?? 0) < v - 0.01) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs((arr[lo - 1] ?? 0) - v) < Math.abs((arr[lo] ?? 0) - v)) lo--;
    return lo;
  };
  const blk = new Uint8Array(NX * NY);
  const bH = new Uint8Array(NX * NY);
  const bV = new Uint8Array(NX * NY);
  for (const o of inf) {
    const i0 = near(xs, o.x0);
    const i1 = near(xs, o.x1);
    const j0 = near(ys, o.y0);
    const j1 = near(ys, o.y1);
    for (let i = i0; i <= i1 && i < NX; i++) {
      for (let j = j0; j <= j1 && j < NY; j++) {
        const x = xa(i);
        const y = ya(j);
        const k = i * NY + j;
        if (x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1) blk[k] = 1;
        const mx = (x + xa(i + 1)) / 2;
        const my = (y + ya(j + 1)) / 2;
        if (i + 1 < NX && y > o.y0 && y < o.y1 && mx > o.x0 && mx < o.x1) bH[k] = 1;
        if (j + 1 < NY && x > o.x0 && x < o.x1 && my > o.y0 && my < o.y1) bV[k] = 1;
      }
    }
  }
  // Extra cost per grid edge: hugging a box, and running along or across another link.
  const pH = new Float32Array(NX * NY);
  const pV = new Float32Array(NX * NY);
  const hugX = new Set<number>();
  const hugY = new Set<number>();
  for (const o of inf) {
    // Leaving a box, a link runs beside it: only other boxes are ones to keep off.
    if (o.own) continue;
    hugX.add(o.x0 - 1).add(o.x1 + 1);
    hugY.add(o.y0 - 1).add(o.y1 + 1);
  }
  for (let i = 0; i < NX; i++) {
    for (let j = 0; j < NY; j++) {
      const k = i * NY + j;
      if (hugY.has(ya(j)) && i + 1 < NX) pH[k] = (pH[k] ?? 0) + (xa(i + 1) - xa(i)) * 0.35;
      if (hugX.has(xa(i)) && j + 1 < NY) pV[k] = (pV[k] ?? 0) + (ya(j + 1) - ya(j)) * 0.35;
    }
  }
  const CROSS = 110;
  for (const sg of busy) {
    const [along, across, pa, pc, na, nc] = sg.v ? [ys, xs, pV, pH, NY, NX] : [xs, ys, pH, pV, NX, NY];
    // Grid edges lying on the segment.
    for (let c = 0; c < nc; c++) {
      if (Math.abs((across[c] ?? 0) - sg.at) > 4) continue;
      for (let a = 0; a + 1 < na; a++) {
        const a0 = along[a] ?? 0;
        const a1 = along[a + 1] ?? 0;
        if (a0 < sg.lo - 0.5 || a1 > sg.hi + 0.5) continue;
        const k = sg.v ? c * NY + a : a * NY + c;
        pa[k] = (pa[k] ?? 0) + 2.5 * (a1 - a0) + 24;
      }
    }
    // Grid edges crossing it.
    for (let a = 0; a < na; a++) {
      const v = along[a] ?? 0;
      if (v <= sg.lo + 0.5 || v >= sg.hi - 0.5) continue;
      for (let c = 0; c + 1 < nc; c++) {
        const c0 = (across[c] ?? 0) - sg.at;
        const c1 = (across[c + 1] ?? 0) - sg.at;
        // A grid line exactly on the segment splits the cost between the two edges that meet there.
        const cost = c0 < -0.01 && c1 > 0.01 ? CROSS : (Math.abs(c0) <= 0.01 && c1 > 0.01) || (c0 < -0.01 && Math.abs(c1) <= 0.01) ? CROSS / 2 : 0;
        if (cost) {
          const k = sg.v ? c * NY + a : a * NY + c;
          pc[k] = (pc[k] ?? 0) + cost;
        }
      }
    }
  }

  const N = NX * NY * 4;
  const g = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const from = new Int32Array(N).fill(-1);
  const heap = new Heap();
  const dirIndex = (d: readonly [number, number]) => DIRS.findIndex((v) => v[0] === d[0] && v[1] === d[1]);
  const gs = goals.map((q, k) => {
    const s = stubs[starts.length + k] ?? q.p;
    return { q, i: near(xs, s.x), j: near(ys, s.y), arrive: dirIndex([-q.dir[0], -q.dir[1]]) };
  });
  const h = (i: number, j: number) => Math.min(...gs.map((q) => Math.abs(xa(i) - xa(q.i)) + Math.abs(ya(j) - ya(q.j))));
  starts.forEach((q, k) => {
    const s = stubs[k] ?? q.p;
    const i = near(xs, s.x);
    const j = near(ys, s.y);
    const id = (i * NY + j) * 4 + dirIndex(q.dir);
    const c = q.pen + m;
    if (c < (g[id] ?? Infinity)) {
      g[id] = c;
      from[id] = k;
      heap.push(c + h(i, j), id);
    }
  });
  const goalAt = new Map<number, number[]>();
  gs.forEach((q, k) => goalAt.set(q.i * NY + q.j, [...(goalAt.get(q.i * NY + q.j) ?? []), k]));
  let best: { id: number; k: number } | null = null;
  let bestCost = Infinity;
  while (heap.size) {
    const [f, id] = heap.pop();
    if (f >= bestCost) break;
    const d = id & 3;
    const cell = id >> 2;
    const i = (cell / NY) | 0;
    const j = cell % NY;
    const gc = g[id] ?? Infinity;
    if (f - h(i, j) > gc + 1e-6) continue;
    for (const k of goalAt.get(cell) ?? []) {
      const q = gs[k];
      // Never into a box by doubling back: a link that reached the stub heading away from the
      // box would turn right round on itself there.
      if (!q || (d ^ 1) === q.arrive) continue;
      const c = gc + (d === q.arrive ? 0 : bend) + q.q.pen + m;
      if (c < bestCost) {
        bestCost = c;
        best = { id, k };
      }
    }
    for (let nd = 0; nd < 4; nd++) {
      if ((d ^ 1) === nd) continue; // no turning back
      let ni = i;
      let nj = j;
      let pe = 0;
      if (nd === 0) {
        if (i + 1 >= NX || bH[i * NY + j]) continue;
        ni = i + 1;
        pe = pH[i * NY + j] ?? 0;
      } else if (nd === 1) {
        if (i - 1 < 0 || bH[(i - 1) * NY + j]) continue;
        ni = i - 1;
        pe = pH[(i - 1) * NY + j] ?? 0;
      } else if (nd === 2) {
        if (j + 1 >= NY || bV[i * NY + j]) continue;
        nj = j + 1;
        pe = pV[i * NY + j] ?? 0;
      } else {
        if (j - 1 < 0 || bV[i * NY + j - 1]) continue;
        nj = j - 1;
        pe = pV[i * NY + j - 1] ?? 0;
      }
      if (blk[ni * NY + nj]) continue;
      const len = Math.abs(xa(ni) - xa(i)) + Math.abs(ya(nj) - ya(j));
      const nid = (ni * NY + nj) * 4 + nd;
      const c = gc + Math.max(len * 0.4, len + pe) + (nd === d ? 0 : bend);
      if (c < (g[nid] ?? Infinity) - 1e-6) {
        g[nid] = c;
        prev[nid] = id;
        from[nid] = from[id] ?? -1;
        heap.push(c + h(ni, nj), nid);
      }
    }
  }
  if (!best) return null;
  const path: Pt[] = [];
  for (let cur = best.id; cur >= 0; cur = prev[cur] ?? -1) {
    const cell = cur >> 2;
    path.push({ x: xa((cell / NY) | 0), y: ya(cell % NY) });
  }
  path.reverse();
  const s = starts[from[best.id] ?? 0] as Cand;
  const gq = goals[best.k] as Cand;
  return { pts: simplify([{ ...s.p }, ...path, { ...gq.p }]), s, g: gq };
}

/** Drops repeated points and points in the middle of a straight run. */
function simplify(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of pts) {
    const l = out[out.length - 1];
    if (l && Math.abs(l.x - p.x) < 0.01 && Math.abs(l.y - p.y) < 0.01) continue;
    out.push(p);
  }
  for (let i = out.length - 2; i > 0; i--) {
    const a = out[i - 1] as Pt;
    const b = out[i] as Pt;
    const c = out[i + 1] as Pt;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (Math.abs(cross) < 0.01 && dot >= 0) out.splice(i, 1);
  }
  return out;
}

/** A plain elbow between two boxes, for when the search finds nothing. */
function elbow(ba: Box, bb: Box): Pt[] {
  const ca = center(ba);
  const cb = center(bb);
  const gapX = Math.max(bb.x - (ba.x + ba.w), ba.x - (bb.x + bb.w));
  const gapY = Math.max(bb.y - (ba.y + ba.h), ba.y - (bb.y + bb.h));
  if (gapX > 0 && gapX >= gapY) {
    const right = cb.x > ca.x;
    const sx = right ? ba.x + ba.w : ba.x;
    const ex = right ? bb.x : bb.x + bb.w;
    const mx = (sx + ex) / 2;
    return [{ x: sx, y: ca.y }, { x: mx, y: ca.y }, { x: mx, y: cb.y }, { x: ex, y: cb.y }];
  }
  if (gapY > 0) {
    const down = cb.y > ca.y;
    const sy = down ? ba.y + ba.h : ba.y;
    const ey = down ? bb.y : bb.y + bb.h;
    const my = (sy + ey) / 2;
    return [{ x: ca.x, y: sy }, { x: ca.x, y: my }, { x: cb.x, y: my }, { x: cb.x, y: ey }];
  }
  return [boundaryToward(ba, "rect", cb.x, cb.y), boundaryToward(bb, "rect", ca.x, ca.y)];
}

const segHits = (a: Pt, b: Pt, o: Box) => Math.max(a.x, b.x) > o.x + 1 && Math.min(a.x, b.x) < o.x + o.w - 1 && Math.max(a.y, b.y) > o.y + 1 && Math.min(a.y, b.y) < o.y + o.h - 1;

const lengthOf = (P: readonly Pt[]): number => P.slice(1).reduce((n, q, i) => n + dist(P[i] as Pt, q), 0);

/** How far apart two boxes are: across the gap that parts them, below 0 when they overlap. */
export function gapBetween(A: Box, B: Box): number {
  const gx = Math.max(B.x - (A.x + A.w), A.x - (B.x + B.w));
  const gy = Math.max(B.y - (A.y + A.h), A.y - (B.y + B.h));
  return Math.max(gx, gy);
}

/**
 * The same ends joined by one Z (out of the first point the way the route leaves, across halfway,
 * into the last the way it arrives), when the route leaves and arrives going the same way and is
 * longer than that Z; null otherwise.
 */
function plainZ(P: readonly Pt[]): Pt[] | null {
  const a = P[0] as Pt;
  const a1 = P[1] as Pt;
  const b = P[P.length - 1] as Pt;
  const b1 = P[P.length - 2] as Pt;
  const down = Math.abs(a1.x - a.x) < 0.5 && Math.abs(b1.x - b.x) < 0.5;
  const along = Math.abs(a1.y - a.y) < 0.5 && Math.abs(b1.y - b.y) < 0.5;
  let z: Pt[];
  if (down && Math.sign(a1.y - a.y) === Math.sign(b.y - b1.y) && Math.sign(b.y - a.y) === Math.sign(a1.y - a.y) && Math.abs(b.y - a.y) >= 16) {
    const my = (a.y + b.y) / 2;
    z = [a, { x: a.x, y: my }, { x: b.x, y: my }, b];
  } else if (along && Math.sign(a1.x - a.x) === Math.sign(b.x - b1.x) && Math.sign(b.x - a.x) === Math.sign(a1.x - a.x) && Math.abs(b.x - a.x) >= 16) {
    const mx = (a.x + b.x) / 2;
    z = [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b];
  } else return null;
  return lengthOf(z) < lengthOf(P) - 1 ? z : null;
}

/**
 * A straight line between two ends too close for a route round anything: across the gap
 * between facing sides (the `k`-th of `n` links between them spaced along what the two sides
 * share), an elbow between boxes corner to corner, or centre to centre where they overlap.
 */
function straightBetween(a: End, b: End, k: number, n: number): Pt[] {
  const A = a.b;
  const B = b.b;
  const gx = Math.max(B.x - (A.x + A.w), A.x - (B.x + B.w));
  const gy = Math.max(B.y - (A.y + A.h), A.y - (B.y + B.h));
  const f = (Math.max(0, k) + 1) / (Math.max(1, n) + 1);
  if (gx >= 0 && gy < 0) {
    const lo = Math.max(A.y, B.y);
    const hi = Math.min(A.y + A.h, B.y + B.h);
    const y = lo + (hi - lo) * f;
    const right = B.x > A.x;
    return [sidePoint(A, right ? "e" : "w", (y - A.y) / A.h, a.bound), sidePoint(B, right ? "w" : "e", (y - B.y) / B.h, b.bound)];
  }
  if (gy >= 0 && gx < 0) {
    const lo = Math.max(A.x, B.x);
    const hi = Math.min(A.x + A.w, B.x + B.w);
    const x = lo + (hi - lo) * f;
    const down = B.y > A.y;
    return [endPoint(a, down ? "s" : "n", (x - A.x) / A.w), endPoint(b, down ? "n" : "s", (x - B.x) / B.w)];
  }
  if (gx >= 0 && gy >= 0) return elbow(A, B);
  return [boundaryToward(A, a.bound, b.c.x, b.c.y), boundaryToward(B, b.bound, a.c.x, a.c.y)];
}

// ------------------------------------------------------------------ paths

function roundedPath(pts: Pt[], r: number): string {
  const first = pts[0] as Pt;
  let d = `M${r1(first.x)},${r1(first.y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1] as Pt;
    const b = pts[i] as Pt;
    const c = pts[i + 1] as Pt;
    const k = Math.min(r, dist(a, b) / 2, dist(b, c) / 2);
    const u1 = unit(b.x - a.x, b.y - a.y);
    const u2 = unit(c.x - b.x, c.y - b.y);
    d += `L${r1(b.x - u1.x * k)},${r1(b.y - u1.y * k)}Q${r1(b.x)},${r1(b.y)} ${r1(b.x + u2.x * k)},${r1(b.y + u2.y * k)}`;
  }
  const last = pts[pts.length - 1] as Pt;
  return `${d}L${r1(last.x)},${r1(last.y)}`;
}

/** Like `roundedPath`, with a small hop wherever a straight run crosses one of `segs`. */
export function jumpPath(pts: Pt[], r: number, segs: Seg[], hop = 5): string {
  const n = pts.length;
  const at = (i: number) => pts[i] as Pt;
  const k = pts.map((p, i) => (i === 0 || i === n - 1 ? 0 : Math.min(r, dist(at(i - 1), p) / 2, dist(p, at(i + 1)) / 2)));
  let d = `M${r1(at(0).x)},${r1(at(0).y)}`;
  for (let i = 0; i < n - 1; i++) {
    const a = at(i);
    const b = at(i + 1);
    const len = dist(a, b);
    if (!len) continue;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const s0 = k[i] ?? 0;
    const s1 = len - (k[i + 1] ?? 0);
    const H = Math.abs(uy) < 1e-6;
    const V = Math.abs(ux) < 1e-6;
    const hits: number[] = [];
    for (const s of H || V ? segs : []) {
      if (H && s.v && Math.min(a.x, b.x) < s.at - 0.5 && s.at + 0.5 < Math.max(a.x, b.x) && s.lo < a.y - 0.5 && a.y + 0.5 < s.hi) hits.push(Math.abs(s.at - a.x));
      if (V && !s.v && Math.min(a.y, b.y) < s.at - 0.5 && s.at + 0.5 < Math.max(a.y, b.y) && s.lo < a.x - 0.5 && a.x + 0.5 < s.hi) hits.push(Math.abs(s.at - a.y));
    }
    for (const t of hits.sort((p, q) => p - q)) {
      if (t - hop < s0 + 1 || t + hop > s1 - 1) continue;
      const sweep = H ? (ux > 0 ? 1 : 0) : uy > 0 ? 0 : 1;
      d += `L${r1(a.x + ux * (t - hop))},${r1(a.y + uy * (t - hop))}A${hop},${hop} 0 0 ${sweep} ${r1(a.x + ux * (t + hop))},${r1(a.y + uy * (t + hop))}`;
    }
    d += `L${r1(a.x + ux * s1)},${r1(a.y + uy * s1)}`;
    const kk = k[i + 1] ?? 0;
    if (i + 1 < n - 1 && kk) {
      const c = at(i + 2);
      const l2 = dist(b, c) || 1;
      d += `Q${r1(b.x)},${r1(b.y)} ${r1(b.x + ((c.x - b.x) / l2) * kk)},${r1(b.y + ((c.y - b.y) / l2) * kk)}`;
    }
  }
  return d;
}

/** The point `f` (0..1) of the way along a polyline. */
export function alongPoly(poly: Pt[], f: number): Pt {
  const lens: number[] = [];
  let total = 0;
  for (let i = 1; i < poly.length; i++) {
    const l = dist(poly[i - 1] as Pt, poly[i] as Pt);
    lens.push(l);
    total += l;
  }
  let target = clamp(f, 0, 1) * total;
  for (let i = 0; i < lens.length; i++) {
    const l = lens[i] ?? 0;
    if (target <= l || i === lens.length - 1) {
      const t = l ? target / l : 0;
      const a = poly[i] as Pt;
      const b = poly[i + 1] as Pt;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    target -= l;
  }
  return { ...(poly[0] ?? { x: 0, y: 0 }) };
}

// ------------------------------------------------------------------ every link

export interface LinkGeom {
  link: FlowLink;
  /** The route, from edge to edge, before the ends are trimmed for arrow heads. */
  pts: Pt[];
  /** The line as drawn, sampled: for bounds and labels. */
  poly: Pt[];
  d: string;
  start: Pt;
  end: Pt;
  /** Directions the heads point, outward at the start and forward at the end. */
  dirS: Pt;
  dirE: Pt;
  size: number;
  /** Where its words go, as wrapped; `full` is the whole of them when they were cut short. */
  label: (Box & { lines: string[]; full?: string }) | null;
  /**
   * Both ends were placed by hand so close together (`gap` apart, below 0 when they overlap)
   * that the link could only go round the outside: it is drawn straight across, and the
   * reading says so (flow.ts).
   */
  cramped?: { gap: number };
}

const FLOW_SIDE: Record<string, [Side, Side]> = { LR: ["e", "w"], RL: ["w", "e"], TB: ["s", "n"], BT: ["n", "s"] };

/** Routes every link of `d` over the boxes of `lay`. */
export function routeFlow(d: FlowDiagram, lay: Layout): LinkGeom[] {
  /** How far a node's words reach under it, when they sit below its shape (0 when they are on it). */
  const under = (n: FlowNode | undefined): number => {
    const b = n && lay.nodes.get(n.id);
    return n?.labelBelow && n.text && b ? 6 + underText(n, b.w).h : 0;
  };
  const boxOf = (id: string) => lay.nodes.get(id) ?? lay.groups.get(id);
  const endOf = (id: string): End | null => {
    const b = boxOf(id);
    if (!b) return null;
    const n = d.nodes.find((x) => x.id === id);
    return { b, c: center(b), bound: n ? SHAPE_DEFS[n.shape].bound : "rect", rows: n?.shape === "table" ? n.rows.length : 0, part: !!n && isPart(n.shape), drop: under(n) };
  };
  // A wire leaves a part from the end its symbol sends current out of, and comes in at the
  // other: a ground is joined from above, a junction from any side.
  const partPort = (L: FlowLink, which: "from" | "to"): string | undefined => {
    const id = L[which];
    const n = d.nodes.find((x) => x.id === id);
    if (!n || !isPart(n.shape)) return undefined;
    if (n.shape === "ground") return "n";
    if (n.shape === "junction") {
      // A wire that runs back against the flow (closing a loop) leaves forwards and comes in
      // from behind, so it goes round the outside instead of through the parts in between.
      const a = lay.nodes.get(L.from);
      const b = lay.nodes.get(L.to);
      const dir = d.direction;
      if (!a || !b || !flow) return undefined;
      const pos = (x: Box) => (dir === "LR" ? x.x : dir === "RL" ? -x.x : dir === "TB" ? x.y : -x.y);
      return pos(a) > pos(b) + 1 ? flow[which === "from" ? 0 : 1] : undefined;
    }
    return terminalSide(lay.turn.get(id) ?? 0, sourceOf(L) === id ? "out" : "in");
  };
  // A shape with its words under it is in the way as far down as its words reach.
  const obstacles = [...lay.nodes.entries()].map(([id, b]): [string, Box] => {
    const drop = under(d.nodes.find((x) => x.id === id));
    return [id, drop ? { ...b, h: b.h + drop } : b];
  });
  // With the layout's own positions, links leave in the direction of the flow.
  const flow = d.nodes.every((n) => n.x === undefined) ? FLOW_SIDE[d.direction] : undefined;
  const routeOf = (L: FlowLink) => L.route ?? d.route;

  interface Job {
    L: FlowLink;
    ea: End;
    eb: End;
    obs: Box[];
    region: Box;
    own: Box[];
    reach: number;
    r:{ pts: Pt[]; s: Cand; g: Cand } | null;
    sp?: { side: Side; t: number };
    gp?: { side: Side; t: number };
  }
  // A decision's links leave from different corners: the one most nearly straight ahead from
  // the point facing the flow, the others from the side their target is on.
  const forced = new Map<string, Side>();
  for (const n of d.nodes) {
    const e = endOf(n.id);
    const outs = d.links.filter((L) => L.from === n.id && L.to !== n.id && !L.fromPort && routeOf(L) === "ortho");
    if (!e || e.bound !== "diamond" || outs.length < 2) continue;
    const TB = d.direction === "TB" || d.direction === "BT";
    const off = (L: FlowLink) => {
      const c = endOf(L.to)?.c ?? e.c;
      return TB ? c.x - e.c.x : c.y - e.c.y;
    };
    const ahead = outs.reduce((a, b) => (Math.abs(off(b)) < Math.abs(off(a)) - 10 ? b : a));
    const main = flow?.[0];
    if (main) forced.set(ahead.id, main);
    let spare: Side = TB ? "e" : "s";
    for (const L of outs) {
      if (L === ahead && main) continue;
      const o = off(L);
      const side: Side = TB ? (o < -1 ? "w" : o > 1 ? "e" : spare) : o < -1 ? "n" : o > 1 ? "s" : spare;
      forced.set(L.id, side);
      spare = side === "e" ? "w" : side === "w" ? "e" : side === "s" ? "n" : "s";
    }
  }
  const fromPort = (L: FlowLink) => L.fromPort ?? forced.get(L.id) ?? partPort(L, "from");
  const toPort = (L: FlowLink) => L.toPort ?? partPort(L, "to");

  const jobs: Job[] = [];
  for (const L of d.links) {
    const ea = endOf(L.from);
    const eb = endOf(L.to);
    if (!ea || !eb || L.from === L.to || routeOf(L) !== "ortho" || lay.routes.has(L.id)) continue;
    const x0 = Math.min(ea.b.x, eb.b.x) - 260;
    const y0 = Math.min(ea.b.y, eb.b.y) - 260;
    const region = { x: x0, y: y0, w: Math.max(ea.b.x + ea.b.w, eb.b.x + eb.b.w) + 260 - x0, h: Math.max(ea.b.y + ea.b.h, eb.b.y + eb.b.h) + 260 - y0 };
    const obs = obstacles
      .filter(([id, b]) => id !== L.from && id !== L.to && !(b.x > region.x + region.w || b.x + b.w < region.x || b.y > region.y + region.h || b.y + b.h < region.y))
      .map(([, b]) => b);
    const S = candidates(ea, fromPort(L), eb.c, flow?.[0] ?? null);
    const G = candidates(eb, toPort(L), ea.c, flow?.[1] ?? null);
    align(S, G, ea);
    align(G, S, eb);
    // With room between the two boxes, a link runs 28 straight before it turns, so an arrowhead
    // has a shaft behind it after the corner is rounded; boxes close together keep the short run.
    const apart = Math.max(Math.max(ea.b.x, eb.b.x) - Math.min(ea.b.x + ea.b.w, eb.b.x + eb.b.w), Math.max(ea.b.y, eb.b.y) - Math.min(ea.b.y + ea.b.h + (ea.drop ?? 0), eb.b.y + eb.b.h + (eb.drop ?? 0)));
    const reach = apart >= 72 ? 28 : 20;
    const own = [ea, eb].map((e) => ({ ...e.b, h: e.b.h + (e.drop ?? 0) }));
    jobs.push({ L, ea, eb, obs, own, region, reach, r: astar(S, G, obs, region, [], 20, 56, reach, own) });
  }
  // Several links on one side of a box get evenly spaced attachment points, in the order of their other ends.
  const sides = new Map<string, { j: Job; end: "s" | "g"; other: Pt }[]>();
  for (const j of jobs) {
    if (!j.r) continue;
    if (j.r.s.tag !== "fixed") sides.set(`${j.L.from}|${j.r.s.tag}`, [...(sides.get(`${j.L.from}|${j.r.s.tag}`) ?? []), { j, end: "s", other: j.eb.c }]);
    if (j.r.g.tag !== "fixed") sides.set(`${j.L.to}|${j.r.g.tag}`, [...(sides.get(`${j.L.to}|${j.r.g.tag}`) ?? []), { j, end: "g", other: j.ea.c }]);
  }
  for (const [key, list] of sides) {
    if (list.length < 2) continue;
    const side = key.split("|").pop() as Side;
    const across = side === "n" || side === "s";
    list.sort((a, b) => (across ? a.other.x - b.other.x || a.other.y - b.other.y : a.other.y - b.other.y || a.other.x - b.other.x));
    // Each link attaches facing its other end where it can, so a link that lines up stays
    // straight; the rest are pushed apart to at least 18 units.
    const e0 = list[0]?.end === "s" ? list[0].j.ea : list[0]?.j.eb;
    // Wires at one end of a part all meet at that end, as at a joint.
    if (!e0 || e0.part) continue;
    const len = across ? e0.b.w : e0.b.h;
    const [lo, hi] = e0.bound !== "rect" ? [0.25, 0.75] : [0.12, 0.88];
    const gap = Math.min(18 / len, (hi - lo) / (list.length - 1));
    const ts = list.map((o) => clamp(across ? (o.other.x - e0.b.x) / len : (o.other.y - e0.b.y) / len, lo, hi));
    for (let i = 1; i < ts.length; i++) ts[i] = Math.max(ts[i] ?? 0, (ts[i - 1] ?? 0) + gap);
    for (let i = ts.length - 1; i >= 0; i--) ts[i] = Math.min(ts[i] ?? 0, i === ts.length - 1 ? hi : (ts[i + 1] ?? 0) - gap);
    list.forEach((o, i) => {
      o.j[o.end === "s" ? "sp" : "gp"] = { side, t: ts[i] ?? 0.5 };
    });
  }
  // Route again, longest first, each paying to run along or across the ones before it.
  const laid: Seg[] = [];
  const span =(j: Job) => Math.abs(j.ea.c.x - j.eb.c.x) + Math.abs(j.ea.c.y - j.eb.c.y);
  // A link may move to another side of a box only if no other link uses that side.
  const used = new Set<string>();
  for (const j of jobs) if (j.r) used.add(`${j.L.from}|${j.r.s.tag}`).add(`${j.L.to}|${j.r.g.tag}`);
  const order = jobs.filter((x) => x.r).sort((a, b) => span(b) - span(a));
  const own = new Map<Job, Seg[]>();
  // Twice: the second time each link is routed against all the others as they now lie, so a
  // long link laid first gives way to a short one that had only one way to go.
  for (const j of order.length <= 80 ? [...order].reverse().concat(order) : order) {
    const first = j.r as NonNullable<Job["r"]>;
    const mine = own.get(j);
    const busy = mine ? order.flatMap((o) => (o === j ? [] : (own.get(o) ?? []))) : laid;
    const pin =(e: End, p: { side: Side; t: number }): Cand[] => [{ p: endPoint(e, p.side, p.t), dir: DIRS[SIDE_INDEX[p.side]] ?? [1, 0], pen: 0, tag: p.side }];
    const S = j.sp ? pin(j.ea, j.sp) : candidates(j.ea, fromPort(j.L), j.eb.c, flow?.[0] ?? null).filter((c) => c.tag === first.s.tag || !used.has(`${j.L.from}|${c.tag}`));
    const G = j.gp ? pin(j.eb, j.gp) : candidates(j.eb, toPort(j.L), j.ea.c, flow?.[1] ?? null).filter((c) => c.tag === first.g.tag || !used.has(`${j.L.to}|${c.tag}`));
    if (!j.sp) align(S, G, j.ea);
    if (!j.gp) align(G, S, j.eb);
    const sameWay = S.length === 1 && G.length === 1 && S[0]?.dir[0] === G[0]?.dir[0] && S[0]?.dir[1] === G[0]?.dir[1];
    const again = astar(S, G, j.obs, j.region, busy, sameWay ? 44 : 20, 56, sameWay ? 44 : j.reach, j.own);
    if (again) j.r = again;
    const segs = segsOf((j.r as NonNullable<Job["r"]>).pts);
    own.set(j, segs);
    if (!mine) laid.push(...segs);
  }
  // A route with a tiny jog between facing sides becomes one straight line when nothing is in the way.
  const routes = new Map<string, Pt[]>();
  /** Links between boxes placed too close (flow.ts says so), with how far apart they are. */
  const cramped = new Map<string, number>();
  /** A box or a placement given `at X,Y`. */
  const byHand = (id: string): boolean => {
    const n = d.nodes.find((x) => x.id === id);
    if (n) return n.x !== undefined && n.y !== undefined;
    const g = d.groups.find((x) => x.id === id);
    return !!g?.use && g.x !== undefined;
  };
  for (const j of jobs) {
    let P = j.r?.pts ?? elbow(j.ea.b, j.eb.b);
    const a = P[0] as Pt;
    const b = P[P.length - 1] as Pt;
    if (j.r && P.length >= 3 && !j.ea.part && !j.eb.part) {
      const dx = Math.abs(a.x - b.x);
      const dy = Math.abs(a.y - b.y);
      const u = unit(b.x - a.x, b.y - a.y);
      const dA = unit((P[1] as Pt).x - a.x, (P[1] as Pt).y - a.y);
      const dB = unit((P[P.length - 2] as Pt).x - b.x, (P[P.length - 2] as Pt).y - b.y);
      const facing = u.x * dA.x + u.y * dA.y > 0.9 && -(u.x * dB.x + u.y * dB.y) > 0.9;
      // Meet halfway, so the line stays level, when both boxes reach that far.
      const within = (v: number, lo: number, len: number) => v > lo + 4 && v < lo + len - 4;
      const my = (a.y + b.y) / 2;
      const mx = (a.x + b.x) / 2;
      const { ea, eb } = j;
      const flat =
        dy <= 8 && dx > 40 && within(my, ea.b.y, ea.b.h) && within(my, eb.b.y, eb.b.h)
          ? [endPoint(ea, b.x > a.x ? "e" : "w", (my - ea.b.y) / ea.b.h), endPoint(eb, b.x > a.x ? "w" : "e", (my - eb.b.y) / eb.b.h)]
          : dx <= 8 && dy > 40 && within(mx, ea.b.x, ea.b.w) && within(mx, eb.b.x, eb.b.w)
            ? [endPoint(ea, b.y > a.y ? "s" : "n", (mx - ea.b.x) / ea.b.w), endPoint(eb, b.y > a.y ? "n" : "s", (mx - eb.b.x) / eb.b.w)]
            : null;
      if (flat && facing && !j.obs.some((o) => segHits(flat[0] as Pt, flat[1] as Pt, o))) P = flat;
    }
    // Two boxes side by side closer than the search's stubs allow (less than 40 apart) were
    // gone round, the line hanging in a loop under the gap: their only link is one straight line
    // across it, through the middle of what they share, when nothing is in the way (D256).
    if (j.r && P.length > 2 && !j.sp && !j.gp && !j.L.fromPort && !j.L.toPort && !forced.has(j.L.id) && !j.ea.part && !j.eb.part) {
      const across = straightAcross(j.ea, j.eb);
      const alone = d.links.filter((M) => (M.from === j.L.from && M.to === j.L.to) || (M.from === j.L.to && M.to === j.L.from)).length === 1;
      if (across && alone && !j.obs.some((o) => segHits(across[0], across[1], o))) P = across;
    }
    // A route that turns back on itself between two stubs (down, across, up a little, across,
    // down: the stubs of two boxes a row apart overshooting each other) becomes one plain Z when
    // nothing is in the way: the row link of `joined all` drew a kink.
    if (j.r && P.length >= 5 && !j.ea.part && !j.eb.part) {
      const z = plainZ(P);
      if (z && !z.slice(1).some((q, i) => j.obs.some((o) => segHits(z[i] as Pt, q, o)))) P = z;
    }
    // Two boxes placed by hand so close together that the search could only go round the
    // outside (a stray loop): one straight line between them, and a problem under the drawing.
    if (j.r && P.length > 2 && !j.ea.part && !j.eb.part && byHand(j.L.from) && byHand(j.L.to)) {
      const gap = gapBetween(j.ea.b, j.eb.b);
      const a = P[0] as Pt;
      const b = P[P.length - 1] as Pt;
      if (gap < 40 && lengthOf(P) > Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + 24) {
        const twins = d.links.filter((M) => (M.from === j.L.from && M.to === j.L.to) || (M.from === j.L.to && M.to === j.L.from));
        P = straightBetween(j.ea, j.eb, twins.indexOf(j.L), twins.length);
        cramped.set(j.L.id, gap);
      }
    }
    routes.set(j.L.id, P);
  }
  centreJunctions(d, lay, routes);

  // Geometry, arrow heads, hops and labels, in the order the links were written.
  const out: LinkGeom[] = [];
  const drawn: Seg[] = [];
  const labels: Box[] = [];
  const placed: { label: Box; tries: Pt[] }[] = [];
  const nodeBoxes = [...lay.nodes.values()];
  for (const L of d.links) {
    const ea = endOf(L.from);
    const eb = endOf(L.to);
    if (!ea || !eb) continue;
    const route = routeOf(L);
    let pts: Pt[];
    let curve: [Pt, Pt, Pt, Pt] | null = null;
    if (L.from === L.to) {
      const b = ea.b;
      const y = b.y + b.h * 0.3;
      const x = b.x + b.w;
      pts = [{ x, y }, { x: x + 28, y }, { x: x + 28, y: b.y - 22 }, { x: b.x + b.w * 0.7, y: b.y - 22 }, { x: b.x + b.w * 0.7, y: b.y }];
    } else if (route === "ortho") pts = (lay.routes.get(L.id) ?? routes.get(L.id) ?? elbow(ea.b, eb.b)).map((p) => ({ ...p }));
    else {
      const pa = L.fromPort ? portPoint(ea, L.fromPort, eb.c)?.p : undefined;
      const pb = L.toPort ? portPoint(eb, L.toPort, ea.c)?.p : undefined;
      const s = pa ?? boundaryToward(ea.b, ea.bound, (pb ?? eb.c).x, (pb ?? eb.c).y);
      const e = pb ?? boundaryToward(eb.b, eb.bound, (pa ?? ea.c).x, (pa ?? ea.c).y);
      pts = [s, e];
      if (route === "curved") {
        // Leave and arrive square to the sides, bending in between.
        const normal = (b: Box, p: Pt): Pt => {
          const c = center(b);
          const dx = (p.x - c.x) / (b.w || 1);
          const dy = (p.y - c.y) / (b.h || 1);
          return Math.abs(dx) >= Math.abs(dy) ? { x: Math.sign(dx) || 1, y: 0 } : { x: 0, y: Math.sign(dy) || 1 };
        };
        const n1 = normal(ea.b, s);
        const n2 = normal(eb.b, e);
        let k = Math.max(30, dist(s, e) * 0.4);
        if (n1.x * n2.x + n1.y * n2.y > 0.5) k = Math.min(k, 36 + dist(s, e) * 0.12);
        curve = [s, { x: s.x + n1.x * k, y: s.y + n1.y * k }, { x: e.x + n2.x * k, y: e.y + n2.y * k }, e];
      }
    }
    if (pts.length < 2) pts = [ea.c, eb.c];
    const size = arrowSize(L.heavy);
    const backS = ARROW_DEFS[L.start].back * size;
    const backE = ARROW_DEFS[L.end].back * size;
    let path: string;
    let dirS: Pt;
    let dirE: Pt;
    let poly: Pt[];
    if (curve) {
      const [p0, c1, c2, p3] = curve;
      dirS = unit(p0.x - c1.x, p0.y - c1.y);
      dirE = unit(p3.x - c2.x, p3.y - c2.y);
      const s = { x: p0.x - dirS.x * backS, y: p0.y - dirS.y * backS };
      const e = { x: p3.x - dirE.x * backE, y: p3.y - dirE.y * backE };
      path = `M${r1(s.x)},${r1(s.y)}C${r1(c1.x)},${r1(c1.y)} ${r1(c2.x)},${r1(c2.y)} ${r1(e.x)},${r1(e.y)}`;
      poly = [];
      for (let t = 0; t <= 16; t++) {
        const u = t / 16;
        const v = 1 - u;
        poly.push({ x: v * v * v * p0.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u * u * u * p3.x, y: v * v * v * p0.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u * u * u * p3.y });
      }
    } else {
      const n = pts.length;
      const p0 = pts[0] as Pt;
      const p1 = pts[1] as Pt;
      const q0 = pts[n - 1] as Pt;
      const q1 = pts[n - 2] as Pt;
      dirS = unit(p0.x - p1.x, p0.y - p1.y);
      dirE = unit(q0.x - q1.x, q0.y - q1.y);
      const tp = pts.map((p) => ({ ...p }));
      (tp[0] as Pt).x -= dirS.x * backS;
      (tp[0] as Pt).y -= dirS.y * backS;
      (tp[n - 1] as Pt).x -= dirE.x * backE;
      (tp[n - 1] as Pt).y -= dirE.y * backE;
      const corner = route === "straight" ? 0 : 8;
      path = drawPath(tp, corner, route === "ortho" && d.hops ? drawn : []);
      if (route === "ortho") drawn.push(...segsOf(pts));
      poly = pts;
    }
    let label: LinkGeom["label"] = null;
    if (L.text) {
      const { lines, cut } = linkLabel(L.text);
      const fs = FONT - 1;
      const w = Math.max(...lines.map((l) => measure(l, fs))) + 14;
      const h = lines.length * fs * 1.28 + 8;
      const hit = (p: Pt) => {
        const R = { x: p.x - w / 2 - 3, y: p.y - h / 2 - 3, w: w + 6, h: h + 6 };
        return [...nodeBoxes, ...labels].some((b) => !(R.x > b.x + b.w || R.x + R.w < b.x || R.y > b.y + b.h || R.y + R.h < b.y));
      };
      // First choice: the middle of the first straight run, from the source, with room for
      // the label. Then beside a run too short to hold it, then anywhere along the line.
      const tries: Pt[] = [];
      const runs = curve ? [] : poly.slice(1).map((b, i) => ({ a: poly[i] as Pt, b }));
      for (const { a, b } of runs) {
        const flat = Math.abs(a.y - b.y) < 0.5;
        if (dist(a, b) >= (flat ? w : h) + 18) tries.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
      for (const { a, b } of [...runs].sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b))) {
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (Math.abs(a.y - b.y) < 0.5) tries.push({ x: m.x, y: m.y - h / 2 - 4 }, { x: m.x, y: m.y + h / 2 + 4 });
        else tries.push({ x: m.x + w / 2 + 4, y: m.y }, { x: m.x - w / 2 - 4, y: m.y });
      }
      for (const f of [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]) tries.push(alongPoly(poly, f));
      const p = tries.find((q) => !hit(q)) ?? tries[0] ?? alongPoly(poly, 0.5);
      label = { x: p.x - w / 2, y: p.y - h / 2, w, h, lines, ...(cut ? { full: L.text } : {}) };
      labels.push(label);
      placed.push({ label, tries });
    }
    const tight = cramped.get(L.id);
    out.push({ link: L, pts, poly, d: path, start: pts[0] as Pt, end: pts[pts.length - 1] as Pt, dirS, dirE, size, label, ...(tight !== undefined ? { cramped: { gap: tight } } : {}) });
  }
  separateLabels(placed, nodeBoxes);
  return out;
}

/** How much two boxes overlap, as an area, with `pad` round the first. */
function overlapArea(a: Box, b: Box, pad = 0): number {
  const w = Math.min(a.x + a.w + pad, b.x + b.w) - Math.max(a.x - pad, b.x);
  const h = Math.min(a.y + a.h + pad, b.y + b.h) - Math.max(a.y - pad, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/**
 * Labels are placed one at a time, so the second of two links between the same nodes (one each
 * way) can find every spot taken and land on the first. Here any label that overlaps another
 * moves to whichever of its own spots (on or right beside its line) overlaps least: covering a
 * box costs far more than touching a label, and an earlier spot wins a tie. A few passes let a
 * pair of labels step aside for each other.
 */
function separateLabels(placed: { label: Box; tries: Pt[] }[], nodeBoxes: Box[]): void {
  const cost = (me: Box, others: Box[]) => nodeBoxes.reduce((s, b) => s + overlapArea(me, b, 3) * 50, 0) + others.reduce((s, b) => s + overlapArea(me, b, 3), 0);
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const it of placed) {
      const others = placed.filter((o) => o !== it).map((o) => o.label);
      if (!others.some((o) => overlapArea(it.label, o) > 0)) continue;
      let best = { x: it.label.x, y: it.label.y };
      let bestCost = cost(it.label, others);
      it.tries.forEach((p, i) => {
        const box = { x: p.x - it.label.w / 2, y: p.y - it.label.h / 2, w: it.label.w, h: it.label.h };
        const c = cost(box, others) + i * 0.01;
        if (c < bestCost - 0.5) {
          bestCost = c;
          best = { x: box.x, y: box.y };
        }
      });
      if (best.x !== it.label.x || best.y !== it.label.y) {
        it.label.x = best.x;
        it.label.y = best.y;
        moved = true;
      }
    }
    if (!moved) break;
  }
}

/**
 * Wires that reach a junction from one side often join a little before it and run the last
 * stretch together, so the dot sits beside the point where they meet. Each such dot moves along
 * its wire to that point, and every wire at it ends there. A junction with wires on a side at
 * right angles to the move is left alone, since those would need routing again. This moves the
 * junction's box in `lay` too, so it is drawn where the wires now meet.
 */
function centreJunctions(d: FlowDiagram, lay: Layout, routes: Map<string, Pt[]>): void {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  for (const n of d.nodes) {
    if (n.shape !== "junction") continue;
    const b = lay.nodes.get(n.id);
    if (!b) continue;
    const c = center(b);
    const touching = d.links.filter((L) => L.from !== L.to && (L.from === n.id || L.to === n.id));
    // Each wire as points that end at the junction.
    const ends = touching.map((L) => {
      const P = routes.get(L.id);
      return P && P.length >= 2 ? { id: L.id, flip: L.from === n.id, pts: L.from === n.id ? [...P].reverse() : [...P] } : null;
    });
    if (ends.some((e) => !e)) continue;
    const list = ends as { id: string; flip: boolean; pts: Pt[] }[];
    const sideOf = (p: Pt): Side => (near(p.x, b.x + b.w) ? "e" : near(p.x, b.x) ? "w" : near(p.y, b.y) ? "n" : "s");
    const bySide = new Map<Side, typeof list>();
    for (const e of list) {
      const s = sideOf(e.pts[e.pts.length - 1] as Pt);
      bySide.set(s, [...(bySide.get(s) ?? []), e]);
    }
    // The side where two or more wires come in along the same line, and the corner nearest
    // the dot where the last of them turns onto it.
    let meet: { side: Side; p: Pt } | null = null;
    let bad = false;
    for (const [side, es] of bySide) {
      if (es.length < 2) continue;
      const across = side === "e" || side === "w";
      const corners = es.map((e) => (e.pts.length >= 3 ? (e.pts[e.pts.length - 2] as Pt) : null));
      if (corners.some((p) => !p || !(across ? near(p.y, c.y) : near(p.x, c.x)))) {
        bad = true;
        break;
      }
      const dist = (p: Pt) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y);
      const p = (corners as Pt[]).reduce((a, q) => (dist(q) < dist(a) ? q : a));
      if (meet) bad = true;
      meet = { side, p: { ...p } };
    }
    if (bad || !meet) continue;
    // Only wires along the same line may follow the dot.
    const m = meet;
    const axisOk = [...bySide.keys()].every((s) => s === m.side || s === OPP[m.side]);
    if (!axisOk) continue;
    const moved = list.map((e) => ({ e, pts: simplify([...e.pts.slice(0, -1), { ...m.p }]) }));
    if (moved.some((x) => x.pts.length < 2)) continue;
    b.x = Math.round((b.x + m.p.x - c.x) * 10) / 10;
    b.y = Math.round((b.y + m.p.y - c.y) * 10) / 10;
    for (const { e, pts } of moved) routes.set(e.id, e.flip ? pts.reverse() : pts);
  }
}

function drawPath(pts: Pt[], corner: number, segs: Seg[]): string {
  return segs.length ? jumpPath(pts, corner, segs) : roundedPath(pts, corner);
}
