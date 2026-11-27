/**
 * TikZ geometry for the `tikz` plugin (after NuaLatex's geometry.js): node sizes and anchors,
 * clipping lines at node borders, `|-` and `-|` routes, bends, arcs, plots, rounded corners,
 * arrow tips and labels on paths. Everything is in cm with y up; nothing here touches the DOM.
 */

import { type ColorCtx } from "./color.js";
import { dim, findClose, num, parseOpts, PT, skipWs, splitTop, unbrace, type Opt } from "./lex.js";
import { parseCoord, type Coord, type El, type Item, type Picture, type Pt } from "./parser.js";
import { applyOpts, childState, copyState, finish, PLACE, scanStyles, type Env, type Registry, type State, type Tip } from "./styles.js";
import { layoutText, type Measure, type TextLayout } from "./text.js";

const EPS = 1e-6;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);

// ------------------------------------------------------------------ boxes and transforms

export interface BBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}
export const bboxEmpty = (): BBox => ({ x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
export const bboxValid = (b: BBox) => Number.isFinite(b.x1) && Number.isFinite(b.x2);
function bboxAdd(b: BBox, x: number, y: number, pad = 0): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  b.x1 = Math.min(b.x1, x - pad);
  b.x2 = Math.max(b.x2, x + pad);
  b.y1 = Math.min(b.y1, y - pad);
  b.y2 = Math.max(b.y2, y + pad);
}
function bboxUnion(a: BBox, b: BBox): void {
  if (!bboxValid(b)) return;
  bboxAdd(a, b.x1, b.y1);
  bboxAdd(a, b.x2, b.y2);
}

interface Mat {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}
const I: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const mul = (m: Mat, n: Mat): Mat => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, e: m.a * n.e + m.c * n.f + m.e, f: m.b * n.e + m.d * n.f + m.f });
const ap = (m: Mat, x: number, y: number): Pt => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
const apLin = (m: Mat, x: number, y: number): Pt => ({ x: m.a * x + m.c * y, y: m.b * x + m.d * y });

function optTransform(opts: readonly Opt[]): Mat {
  let m = I;
  const fin = (v: number) => (Number.isFinite(v) ? v : 0);
  for (const o of opts) {
    const v = o.v;
    switch (o.k) {
      case "shift": {
        const p = /\(([^()]*)\)/.exec(v ?? "")?.[1];
        const xy = p ? splitTop(p, ",") : [];
        if (xy.length === 2) m = mul(m, { ...I, e: fin(dim(xy[0])), f: fin(dim(xy[1])) });
        break;
      }
      case "xshift":
        m = mul(m, { ...I, e: fin(dim(v)) });
        break;
      case "yshift":
        m = mul(m, { ...I, f: fin(dim(v)) });
        break;
      case "scale":
      case "xscale":
      case "yscale": {
        const s = num(v);
        if (Number.isFinite(s)) m = mul(m, { ...I, a: o.k === "yscale" ? 1 : s, d: o.k === "xscale" ? 1 : s });
        break;
      }
      case "x":
      case "y": {
        const s = dim(v);
        if (Number.isFinite(s)) m = mul(m, { ...I, a: o.k === "x" ? s : 1, d: o.k === "y" ? s : 1 });
        break;
      }
      case "rotate": {
        const r = rad(fin(num(v)));
        m = mul(m, { a: Math.cos(r), b: Math.sin(r), c: -Math.sin(r), d: Math.cos(r), e: 0, f: 0 });
        break;
      }
    }
  }
  return m;
}

// ------------------------------------------------------------------ nodes and anchors

export interface NodeG {
  kind: "node";
  name: string;
  st: State | null;
  shape: string;
  rot: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  osx: number;
  osy: number;
  fontSize: number;
  layout: TextLayout | null;
  tw: number;
  th: number;
  baseY: number;
}

const COMPASS: Record<string, [number, number]> = { center: [0, 0], north: [0, 1], south: [0, -1], east: [1, 0], west: [-1, 0], "north east": [1, 1], "north west": [-1, 1], "south east": [1, -1], "south west": [-1, -1] };

const coordG = (name: string, p: Pt): NodeG => ({ kind: "node", name, st: null, shape: "coordinate", rot: 0, cx: p.x, cy: p.y, w: 0, h: 0, osx: 0, osy: 0, fontSize: 10, layout: null, tw: 0, th: 0, baseY: 0 });

function borderLocal(g: NodeG, angDeg: number): Pt {
  const hw = g.w / 2 + g.osx;
  const hh = g.h / 2 + g.osy;
  const dx = Math.cos(rad(angDeg));
  const dy = Math.sin(rad(angDeg));
  if (g.shape === "coordinate" || (hw < EPS && hh < EPS)) return { x: 0, y: 0 };
  let t: number;
  switch (g.shape) {
    case "circle":
      t = hw;
      break;
    case "ellipse":
      t = 1 / Math.sqrt((dx / hw) ** 2 + (dy / hh) ** 2);
      break;
    case "diamond":
      t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
      break;
    default:
      t = Math.min(Math.abs(dx) > EPS ? hw / Math.abs(dx) : Infinity, Math.abs(dy) > EPS ? hh / Math.abs(dy) : Infinity);
  }
  return { x: dx * t, y: dy * t };
}

function anchorLocal(g: NodeG, anc: string | null | undefined): Pt | null {
  const hw = g.w / 2 + g.osx;
  const hh = g.h / 2 + g.osy;
  const a = (anc ?? "").trim();
  if (a === "" || a === "center") return { x: 0, y: 0 };
  if (/^-?\d+(\.\d+)?$/.test(a)) return borderLocal(g, parseFloat(a));
  const ex = 0.43 * g.fontSize * PT;
  switch (a) {
    case "north":
      return { x: 0, y: hh };
    case "south":
      return { x: 0, y: -hh };
    case "east":
      return { x: hw, y: 0 };
    case "west":
      return { x: -hw, y: 0 };
    case "base":
      return { x: 0, y: g.baseY };
    case "base west":
      return { x: -hw, y: g.baseY };
    case "base east":
      return { x: hw, y: g.baseY };
    case "mid":
      return { x: 0, y: g.baseY + ex / 2 };
    case "mid west":
      return { x: -hw, y: g.baseY + ex / 2 };
    case "mid east":
      return { x: hw, y: g.baseY + ex / 2 };
    case "text":
      return { x: -g.tw / 2, y: g.baseY };
  }
  const cp = COMPASS[a];
  if (!cp) return null;
  if (g.shape === "rectangle") return { x: cp[0] * hw, y: cp[1] * hh };
  return borderLocal(g, deg(Math.atan2(cp[1], cp[0])));
}

const rotV = (v: Pt, d: number): Pt => {
  if (!d) return v;
  const c = Math.cos(rad(d));
  const s = Math.sin(rad(d));
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
};
/** The point of anchor `anc` (`north east`, `base`, `30` …) of a node; null for an unknown name. */
export function anchorPoint(g: NodeG, anc: string): Pt | null {
  const l = anchorLocal(g, anc);
  if (!l) return null;
  const v = rotV(l, g.rot);
  return { x: g.cx + v.x, y: g.cy + v.y };
}
export function borderPoint(g: NodeG, angDeg: number): Pt {
  const v = rotV(borderLocal(g, angDeg - g.rot), g.rot);
  return { x: g.cx + v.x, y: g.cy + v.y };
}
function borderToward(g: NodeG, p: Pt): Pt {
  const dx = p.x - g.cx;
  const dy = p.y - g.cy;
  if (Math.abs(dx) < EPS && Math.abs(dy) < EPS) return { x: g.cx, y: g.cy };
  return borderPoint(g, deg(Math.atan2(dy, dx)));
}
export function compassFor(d: number): string {
  const a = ((d % 360) + 360) % 360;
  return ["east", "north east", "north", "north west", "west", "south west", "south", "south east"][Math.round(a / 45) % 8] ?? "east";
}

export function nodeBBox(g: NodeG, outer = false): BBox {
  const b = bboxEmpty();
  if (g.shape === "coordinate") return b;
  const hw = g.w / 2 + (outer ? g.osx : 0);
  const hh = g.h / 2 + (outer ? g.osy : 0);
  const pad = outer ? 0 : (g.st?.lw ?? 0) / 2;
  for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const) {
    const v = rotV({ x, y }, g.rot);
    bboxAdd(b, g.cx + v.x, g.cy + v.y, pad);
  }
  const sh = g.st?.shadow;
  if (sh && !outer) {
    bboxAdd(b, b.x1 + Math.min(0, sh.dx), b.y1 + Math.min(0, sh.dy));
    bboxAdd(b, b.x2 + Math.max(0, sh.dx), b.y2 + Math.max(0, sh.dy));
  }
  return b;
}

// ------------------------------------------------------------------ arrow tips

export type TipCmd = ["M" | "L", number, number] | ["C", number, number, number, number, number, number] | ["Z"];
export interface TipShape {
  cmds: TipCmd[];
  fill: boolean;
  len: number;
  back: number;
  width: number;
  color: string | null;
}

function tipDims(name: string, o: Record<string, string | true>, lwPt: number) {
  const scale = parseFloat(String(o.scale ?? "")) || 1;
  let Lp: number;
  let Wp: number;
  let inset = 0;
  let kind = "fill";
  switch (name) {
    case "Stealth":
    case "stealth":
    case "stealth'":
      Lp = 3 + 4.5 * lwPt;
      Wp = 0.75 * Lp;
      inset = 0.325 * Lp;
      break;
    case "Latex":
    case "latex":
    case "latex'":
      Lp = 3 + 4.5 * lwPt;
      Wp = 0.75 * Lp;
      kind = "latex";
      break;
    case "Triangle":
    case "triangle 45":
    case "triangle 60":
    case "triangle 90":
    case "open triangle 45":
    case "open triangle 60":
    case "open triangle 90":
      Lp = 3 + 3 * lwPt;
      Wp = name.endsWith("90") ? 2 * Lp : name.endsWith("45") ? 0.83 * Lp : Lp;
      kind = name.startsWith("open") ? "open" : "fill";
      break;
    case "Kite":
      Lp = 3 + 4 * lwPt;
      Wp = 0.75 * Lp;
      inset = -0.25 * Lp;
      break;
    case "Circle":
    case "o":
    case "*":
    case "circle":
    case "open circle":
      Lp = 2.4 + 3.2 * lwPt;
      Wp = Lp;
      kind = name === "o" || name === "open circle" ? "ocircle" : "circle";
      break;
    case "Square":
    case "square":
    case "open square":
    case "Rectangle":
      Lp = 2 + 2.6 * lwPt;
      Wp = name === "Rectangle" ? Lp * 0.75 : Lp;
      kind = name === "open square" ? "osquare" : "square";
      break;
    case "Diamond":
    case "diamond":
    case "open diamond":
      Lp = 3 + 4 * lwPt;
      Wp = Lp * 0.6;
      kind = name === "open diamond" ? "odiamond" : "diamond";
      break;
    case "Bar":
    case "|":
      Lp = 0;
      Wp = 3 + 3.5 * lwPt;
      kind = "bar";
      break;
    case "Straight Barb":
    case "angle 45":
    case "angle 60":
    case "angle 90":
    case "Implies":
      Lp = 1.5 + 1.8 * lwPt;
      Wp = name === "angle 90" ? 4 * Lp : 2.8 * Lp;
      kind = "barb";
      break;
    default:
      // to, To, >, Computer Modern Rightarrow, Classical TikZ Rightarrow
      Lp = 1.1 + 2.3 * lwPt;
      Wp = 2.3 * Lp + lwPt;
      kind = "to";
  }
  const len = (v: string | true | undefined): number | null => {
    if (typeof v !== "string") return null;
    const m = v.trim().split(/\s+/);
    const d = dim(m[0], "pt") / PT;
    return Number.isFinite(d) ? d + (m[1] ? parseFloat(m[1]) * lwPt : 0) : null;
  };
  Lp = len(o.length) ?? Lp;
  Wp = len(o.width) ?? Wp;
  if (typeof o["width'"] === "string") Wp = parseFloat(o["width'"]) * Lp;
  if (typeof o.inset === "string") inset = dim(o.inset, "pt") / PT || 0;
  Lp *= scale;
  Wp *= scale;
  inset *= scale;
  if (o.open && kind === "fill") kind = "open";
  if (o.open && kind === "latex") kind = "olatex";
  if (o.open && kind === "circle") kind = "ocircle";
  const back: Record<string, number> = { fill: Lp - Math.max(inset, 0) * 0.9, latex: Lp * 0.85, open: Lp, olatex: Lp, circle: Lp, ocircle: Lp, square: Lp, osquare: Lp, diamond: Lp, odiamond: Lp, bar: 0, barb: lwPt * 0.5, to: lwPt * 0.6 };
  const color = typeof o.color === "string" ? o.color : typeof o.fill === "string" ? o.fill : null;
  return { L: Lp * PT, W: Wp * PT, inset: inset * PT, kind, back: (back[kind] ?? 0) * PT, color };
}

function circleCmds(cx: number, cy: number, r: number): TipCmd[] {
  const k = 0.5523 * r;
  return [["M", cx + r, cy], ["C", cx + r, cy + k, cx + k, cy + r, cx, cy + r], ["C", cx - k, cy + r, cx - r, cy + k, cx - r, cy], ["C", cx - r, cy - k, cx - k, cy - r, cx, cy - r], ["C", cx + k, cy - r, cx + r, cy - k, cx + r, cy], ["Z"]];
}

/** A tip's outline with its point at the origin, pointing along +x (cm, y up). */
export function tipShape(tip: Tip, lw: number): TipShape {
  const t = tipDims(tip.name, tip.o, lw / PT);
  const L = t.L;
  const hw = t.W / 2;
  const poly = (pts: [number, number][], close: boolean): TipCmd[] => [...pts.map(([x, y], i): TipCmd => [i ? "L" : "M", x, y]), ...(close ? [["Z"] as TipCmd] : [])];
  let cmds: TipCmd[];
  let fill = true;
  switch (t.kind) {
    case "fill":
    case "open":
      cmds = poly([[0, 0], [-L, hw], [-L + t.inset, 0], [-L, -hw]], true);
      fill = t.kind === "fill";
      break;
    case "latex":
    case "olatex":
      cmds = [["M", 0, 0], ["C", -L * 0.3, hw * 0.15, -L * 0.7, hw * 0.55, -L, hw], ["L", -L, -hw], ["C", -L * 0.7, -hw * 0.55, -L * 0.3, -hw * 0.15, 0, 0], ["Z"]];
      fill = t.kind === "latex";
      break;
    case "circle":
    case "ocircle":
      cmds = circleCmds(-L / 2, 0, L / 2);
      fill = t.kind === "circle";
      break;
    case "square":
    case "osquare":
      cmds = poly([[0, hw], [-L, hw], [-L, -hw], [0, -hw]], true);
      fill = t.kind === "square";
      break;
    case "diamond":
    case "odiamond":
      cmds = poly([[0, 0], [-L / 2, hw], [-L, 0], [-L / 2, -hw]], true);
      fill = t.kind === "diamond";
      break;
    case "bar":
      cmds = poly([[0, hw], [0, -hw]], false);
      fill = false;
      break;
    case "barb":
      cmds = poly([[-L, hw], [0, 0], [-L, -hw]], false);
      fill = false;
      break;
    default:
      cmds = [["M", -L, hw], ["C", -L * 0.55, hw * 0.55, -L * 0.1, hw * 0.12, 0, 0], ["C", -L * 0.1, -hw * 0.12, -L * 0.55, -hw * 0.55, -L, -hw]];
      fill = false;
  }
  return { cmds, fill, len: L, back: t.back, width: t.W, color: t.color };
}

// ------------------------------------------------------------------ curves

export type Piece = { k: "L"; a: Pt; b: Pt } | { k: "C"; a: Pt; c1: Pt; c2: Pt; b: Pt };
export interface Subpath {
  pieces: Piece[];
  closed: boolean;
  main: boolean;
  edge?: boolean;
  grid?: boolean;
  rounded?: boolean;
  st?: State;
}

const bez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => {
  const u = 1 - t;
  return { x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y };
};
const bezTan = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt => {
  const u = 1 - t;
  return { x: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x), y: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y) };
};
const splitBez = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): [Pt[], Pt[]] => {
  const l = (a: Pt, b: Pt) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const a = l(p0, p1);
  const b = l(p1, p2);
  const c = l(p2, p3);
  const d = l(a, b);
  const e = l(b, c);
  const f = l(d, e);
  return [
    [p0, a, d, f],
    [f, e, c, p3],
  ];
};
const bezLen = (p0: Pt, p1: Pt, p2: Pt, p3: Pt) => {
  let len = 0;
  let prev = p0;
  for (let i = 1; i <= 16; i++) {
    const q = bez(p0, p1, p2, p3, i / 16);
    len += dist(prev, q);
    prev = q;
  }
  return len;
};
const pieceLen = (p: Piece) => (p.k === "L" ? dist(p.a, p.b) : bezLen(p.a, p.c1, p.c2, p.b));
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function trimEnd(p: Piece, d: number): Piece {
  const len = pieceLen(p);
  if (d <= 0 || len < EPS) return p;
  const t = Math.max(0, 1 - d / len);
  if (p.k === "L") return { k: "L", a: p.a, b: lerp(p.a, p.b, t) };
  const [s] = splitBez(p.a, p.c1, p.c2, p.b, t);
  return { k: "C", a: s[0] ?? p.a, c1: s[1] ?? p.c1, c2: s[2] ?? p.c2, b: s[3] ?? p.b };
}
function trimStart(p: Piece, d: number): Piece {
  const len = pieceLen(p);
  if (d <= 0 || len < EPS) return p;
  const t = Math.min(1, d / len);
  if (p.k === "L") return { k: "L", a: lerp(p.a, p.b, t), b: p.b };
  const [, s] = splitBez(p.a, p.c1, p.c2, p.b, t);
  return { k: "C", a: s[0] ?? p.a, c1: s[1] ?? p.c1, c2: s[2] ?? p.c2, b: s[3] ?? p.b };
}
const endDir = (p: Piece) => {
  const from = p.k === "L" ? p.a : dist(p.c2, p.b) > EPS ? p.c2 : p.c1;
  return Math.atan2(p.b.y - from.y, p.b.x - from.x);
};
const startDir = (p: Piece) => {
  const from = p.k === "L" ? p.b : dist(p.c1, p.a) > EPS ? p.c1 : p.c2;
  return Math.atan2(p.a.y - from.y, p.a.x - from.x);
};

/** TikZ's `rounded corners` between straight pieces that meet. */
function roundCorners(pieces: Piece[], r: number, closed: boolean): Piece[] {
  if (!(r > 0) || pieces.length < 2) return pieces;
  const n = pieces.length;
  const out = pieces.map((p) => ({ ...p }));
  const joints: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (!closed && j === 0) continue;
    const p = out[i];
    const q = out[j];
    if (p?.k !== "L" || q?.k !== "L" || dist(p.b, q.a) > 1e-4) continue;
    joints.push(i);
  }
  const hasStart = new Set(joints.map((i) => (i + 1) % n));
  const hasEnd = new Set(joints);
  const curves: { after: number; c: Piece }[] = [];
  for (const i of joints) {
    const j = (i + 1) % n;
    const p = out[i];
    const q = out[j];
    if (!p || !q) continue;
    const p0 = p.a;
    const p1 = p.b;
    const p2 = q.b;
    const d1 = dist(p0, p1);
    const d2 = dist(p1, p2);
    if (d1 < EPS || d2 < EPS) continue;
    const cross = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x);
    if (Math.abs(cross) < 1e-9) continue;
    const cr = Math.min(r, hasStart.has(i) ? d1 / 2 : d1, hasEnd.has(j) ? d2 / 2 : d2);
    const q1 = { x: p1.x - ((p1.x - p0.x) / d1) * cr, y: p1.y - ((p1.y - p0.y) / d1) * cr };
    const q2 = { x: p1.x + ((p2.x - p1.x) / d2) * cr, y: p1.y + ((p2.y - p1.y) / d2) * cr };
    const k = 0.5523;
    p.b = q1;
    q.a = q2;
    curves.push({ after: i, c: { k: "C", a: q1, c1: lerp(q1, p1, k), c2: lerp(q2, p1, k), b: q2 } });
  }
  const res: Piece[] = [];
  out.forEach((p, i) => {
    res.push(p);
    for (const c of curves) if (c.after === i) res.push(c.c);
  });
  return res;
}

// ------------------------------------------------------------------ the scene

export interface TipEnd {
  at: Pt;
  dir: number;
  shape: TipShape;
  st: State;
}
export interface PathG {
  kind: "path";
  st: State;
  subpaths: Subpath[];
  labels: NodeG[];
  ends: TipEnd[];
  bbox: BBox;
}
export interface SceneItem {
  geom: NodeG | PathG;
  layer: number;
  order: number;
}
export interface GEnv extends Env {
  measure?: Measure;
}
export interface Scene {
  env: GEnv;
  picSt: State;
  items: SceneItem[];
  nodes: Map<string, NodeG>;
  bbox: BBox;
}

interface Resolved extends Pt {
  g: NodeG | null;
  cycle?: boolean;
}
type Lookup = (name: string) => NodeG | null;

function resolveCoord(c: Coord | null, T: Mat, ref: Pt | null, lookup: Lookup): Resolved | null {
  if (!c) return null;
  let r: Resolved | null = null;
  switch (c.type) {
    case "xy":
    case "polar": {
      const x = c.type === "xy" ? c.x : c.r * Math.cos(rad(c.a));
      const y = c.type === "xy" ? c.y : c.r * Math.sin(rad(c.a));
      if (c.rel && ref) {
        const d = apLin(T, x, y);
        r = { x: ref.x + d.x, y: ref.y + d.y, g: null };
      } else r = { ...ap(T, x, y), g: null };
      break;
    }
    case "node": {
      const g = lookup(c.name);
      if (!g) return null;
      if (c.anchor) {
        const p = anchorPoint(g, c.anchor);
        if (!p) return null;
        r = { ...p, g: null };
      } else r = { x: g.cx, y: g.cy, g: g.shape !== "coordinate" && !c.opts?.length ? g : null };
      break;
    }
    case "perp": {
      const a = resolveCoord(c.a, T, ref, lookup);
      const b = resolveCoord(c.b, T, ref, lookup);
      if (!a || !b) return null;
      r = c.op === "|-" ? { x: a.x, y: b.y, g: null } : { x: b.x, y: a.y, g: null };
      break;
    }
    case "calc": {
      const p = evalCalc(c.raw, T, ref, lookup);
      r = p ? { ...p, g: null } : null;
      break;
    }
    default:
      return null;
  }
  if (!r) return null;
  if (c.opts?.length) {
    let x = 0;
    let y = 0;
    for (const o of c.opts) {
      if (o.k === "xshift") x += dim(o.v) || 0;
      else if (o.k === "yshift") y += dim(o.v) || 0;
    }
    const d = apLin(T, x, y);
    r.x += d.x;
    r.y += d.y;
  }
  return r;
}

/** `$(a)!0.5!(b)$`, `$(a) + (1,0)$`, `$2*(a)$` and chains of them. */
function evalCalc(raw: string, T: Mat, ref: Pt | null, lookup: Lookup): Pt | null {
  const s = raw.trim().replace(/^\$|\$$/g, "").trim();
  let i = 0;
  const readCoord = (): Pt | null => {
    let k = skipWs(s, i);
    let scalar = 1;
    const m = /^([-+]?\d*\.?\d+)\s*\*\s*/.exec(s.slice(k));
    if (m) {
      scalar = parseFloat(m[1] ?? "1");
      k += m[0].length;
    }
    if (s[k] !== "(") return null;
    const e = findClose(s, k);
    if (e < 0) return null;
    i = e + 1;
    const r = resolveCoord(parseCoord(s.slice(k + 1, e)), T, ref, lookup);
    return r ? { x: r.x * scalar, y: r.y * scalar } : null;
  };
  let val = readCoord();
  if (!val) return null;
  for (let guard = 0; guard < 20; guard++) {
    i = skipWs(s, i);
    if (i >= s.length) break;
    if (s[i] === "!") {
      const e = s.indexOf("!", i + 1);
      if (e < 0) return null;
      const f = s.slice(i + 1, e).trim();
      i = e + 1;
      const oth = readCoord();
      if (!oth) return null;
      const fn = num(f);
      if (Number.isFinite(fn)) val = lerp(val, oth, fn);
      else {
        const d = dim(f);
        if (Number.isFinite(d)) val = lerp(val, oth, d / (dist(val, oth) || 1));
      }
      continue;
    }
    if (s[i] === "+" || s[i] === "-") {
      const sign = s[i] === "+" ? 1 : -1;
      i++;
      const oth = readCoord();
      if (!oth) return null;
      val = { x: val.x + sign * oth.x, y: val.y + sign * oth.y };
      continue;
    }
    return null;
  }
  return val;
}

function nodeState(parentSt: State, env: GEnv, extra: readonly Opt[] | null, opts: readonly Opt[]): State {
  const st = childState(parentSt, true);
  const every = env.reg.get("every node");
  if (every) applyOpts(parseOpts(every.v), st, env);
  if (parentSt.nodesOpts.length) applyOpts(parentSt.nodesOpts, st, env);
  if (extra) applyOpts(extra, st, env);
  applyOpts(opts, st, env);
  return finish(st);
}

interface NodeSpec {
  text: string;
  at?: Coord | null;
  atPoint?: Pt;
  opts: readonly Opt[];
  name?: string;
}

export function nodeGeom(spec: NodeSpec, parentSt: State, T: Mat, env: GEnv, lookup: Lookup, extra: readonly Opt[] | null = null): NodeG {
  const st = nodeState(parentSt, env, extra, spec.opts);
  let shape = st.shape;
  if (/rectangle|cylinder|trapezium|tape|signal|chamfered|split|single arrow|double arrow/.test(shape)) shape = "rectangle";
  if (/regular polygon|star|cloud|semicircle|isosceles|kite|dart/.test(shape)) shape = "circle";
  if (!["rectangle", "circle", "ellipse", "diamond", "coordinate"].includes(shape)) shape = "rectangle";
  const g: NodeG = { ...coordG(spec.name || st.name || "", { x: 0, y: 0 }), st, shape, rot: st.rotate, fontSize: st.font.size };
  const lay = shape !== "coordinate" && spec.text.trim() ? layoutText(spec.text, st.font, { align: st.align, textWidth: st.textWidth, measure: env.measure }) : null;
  g.layout = lay && !lay.empty ? lay : null;
  const tw = g.layout?.w ?? 0;
  const th = g.layout?.h ?? 0;
  g.tw = tw;
  g.th = th;
  const ix = st.innerXcm;
  const iy = st.innerYcm;
  if (shape === "circle") g.w = g.h = Math.max(st.minW, st.minH, Math.hypot(tw, th) + 2 * ix);
  else if (shape === "ellipse") {
    g.w = Math.max(st.minW, Math.SQRT2 * (tw + 2 * ix));
    g.h = Math.max(st.minH, Math.SQRT2 * (th + 2 * iy));
  } else if (shape === "diamond") {
    const d = tw + th + 2 * ix + 2 * iy;
    g.w = Math.max(st.minW, d);
    g.h = Math.max(st.minH, d);
  } else if (shape !== "coordinate") {
    g.w = Math.max(st.minW, tw + 2 * ix);
    g.h = Math.max(st.minH, th + 2 * iy);
  }
  g.osx = shape === "coordinate" ? 0 : st.outerXcm;
  g.osy = shape === "coordinate" ? 0 : st.outerYcm;
  const first = g.layout?.lines[0];
  g.baseY = first ? th / 2 - first.y : -0.25 * st.font.size * PT;
  if (st.fit) {
    const fb = bboxEmpty();
    const re = /\(([^()]*)\)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(st.fit))) {
      const c = parseCoord(m[1] ?? "");
      const n = c.type === "node" && !c.anchor ? lookup(c.name) : null;
      if (n) bboxUnion(fb, nodeBBox(n, true));
      else {
        const r = resolveCoord(c, T, null, lookup);
        if (r) bboxAdd(fb, r.x, r.y);
      }
    }
    if (bboxValid(fb)) {
      g.w = Math.max(st.minW, fb.x2 - fb.x1 + 2 * ix);
      g.h = Math.max(st.minH, fb.y2 - fb.y1 + 2 * iy);
      g.cx = (fb.x1 + fb.x2) / 2;
      g.cy = (fb.y1 + fb.y2) / 2;
      return g;
    }
  }
  let base: Pt | null = null;
  const pos = st.positioning;
  if (pos) {
    const [rn = "", ra] = pos.of.replace(/^\(|\)$/g, "").split(".");
    const ref = lookup(rn.trim());
    const place = PLACE[pos.dir];
    if (ref && place) {
      const [anc, sx, sy] = place;
      const dy = pos.dist ? (pos.dist[0] ?? st.nodeDistY) : st.nodeDistY;
      const dx = pos.dist ? (pos.dist[1] ?? pos.dist[0] ?? st.nodeDistX) : st.nodeDistX;
      const opp: Record<string, string> = { south: "north", north: "south", east: "west", west: "east", "south east": "north west", "south west": "north east", "north east": "south west", "north west": "south east" };
      const rp = st.onGrid ? { x: ref.cx, y: ref.cy } : (anchorPoint(ref, ra ? ra.trim() : (opp[anc] ?? "center")) ?? { x: ref.cx, y: ref.cy });
      base = { x: rp.x + sx * (Number.isFinite(dx) ? dx : 1), y: rp.y + sy * (Number.isFinite(dy) ? dy : 1) };
      if (st.onGrid) st.anchor = "center";
    }
  }
  if (!base && spec.atPoint) base = spec.atPoint;
  if (!base && spec.at) base = resolveCoord(spec.at, T, null, lookup);
  if (!base && st.at) {
    const m = /\(([^()]*)\)/.exec(st.at);
    if (m) base = resolveCoord(parseCoord(m[1] ?? ""), T, null, lookup);
  }
  base ??= ap(T, 0, 0);
  const sh = apLin(T, st.shiftX, st.shiftY);
  const off = rotV(anchorLocal(g, st.anchor) ?? { x: 0, y: 0 }, g.rot);
  g.cx = base.x + sh.x - off.x;
  g.cy = base.y + sh.y - off.y;
  return g;
}

// ------------------------------------------------------------------ paths

interface Op {
  op: string;
  a: Resolved | null;
  b?: Resolved;
  opts?: Opt[];
  arg?: string | null;
  cs?: Coord[];
  nodes: { el: Extract<El, { t: "node" | "coordname" }>; def: number }[];
  pts?: Pt[];
  smooth?: boolean;
  tension?: number;
  cont?: boolean;
  arc?: { c: Pt; rx: number; ry: number; s: number; e: number; pieces: Piece[] };
  posFn?: (t: number) => Pt;
  tanFn?: (t: number) => number;
}

function arcOp(cur: Resolved, opts: Opt[], arg: string | null, st: State, env: GEnv, T: Mat): Op | null {
  const o = opts.length ? applyOpts(opts, copyState(st), env) : st;
  let s = o.startAngle;
  let e = o.endAngle;
  let rx = o.xradius ?? o.radius;
  let ry = o.yradius ?? o.radius;
  if (o.deltaAngle !== null && s !== null) e = s + o.deltaAngle;
  if (arg) {
    const p = arg.split(":");
    if (p.length >= 3) {
      s = num(p[0]);
      e = num(p[1]);
      const rr = p.slice(2).join(":").split(/\s+and\s+/);
      rx = dim(rr[0]);
      ry = rr[1] ? dim(rr[1]) : rx;
    }
  }
  if (s === null || e === null || rx === null || !Number.isFinite(s) || !Number.isFinite(e) || !Number.isFinite(rx)) return null;
  if (ry === null || !Number.isFinite(ry)) ry = rx;
  const lin = apLin(T, rx, ry);
  rx = Math.abs(lin.x);
  ry = Math.abs(lin.y);
  const c = { x: cur.x - rx * Math.cos(rad(s)), y: cur.y - ry * Math.sin(rad(s)) };
  const pieces: Piece[] = [];
  const n = Math.max(1, Math.ceil(Math.abs(e - s) / 90));
  const step = (e - s) / n;
  for (let i = 0; i < n; i++) {
    const a0 = rad(s + step * i);
    const a1 = rad(s + step * (i + 1));
    const k = (4 / 3) * Math.tan((a1 - a0) / 4);
    const p0 = { x: c.x + rx * Math.cos(a0), y: c.y + ry * Math.sin(a0) };
    const p3 = { x: c.x + rx * Math.cos(a1), y: c.y + ry * Math.sin(a1) };
    pieces.push({ k: "C", a: p0, c1: { x: p0.x - k * rx * Math.sin(a0), y: p0.y + k * ry * Math.cos(a0) }, c2: { x: p3.x + k * rx * Math.sin(a1), y: p3.y - k * ry * Math.cos(a1) }, b: p3 });
  }
  const end = pieces[pieces.length - 1]?.b ?? cur;
  return { op: "arc", a: cur, b: { x: end.x, y: end.y, g: null }, nodes: [], arc: { c, rx, ry, s, e, pieces } };
}

function plotPoints(el: { opts: Opt[]; x: string; y: string }, st: State, env: GEnv, T: Mat): Pt[] {
  const o = applyOpts(el.opts, copyState(st), env);
  const [a, b] = o.domain ?? [-5, 5];
  const n = o.samples;
  const pts: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = a + ((b - a) * i) / (n - 1);
    const vars = { [o.variable]: t };
    const x = dim(el.x, "cm", 10, vars);
    const y = dim(el.y, "cm", 10, vars);
    if (Number.isFinite(x) && Number.isFinite(y)) pts.push(ap(T, x, y));
  }
  return pts;
}

export function pathGeom(it: Extract<Item, { kind: "path" }>, parentSt: State, T: Mat, env: GEnv, scene: Scene, lookup: Lookup): PathG {
  const st = applyOpts(it.opts, childState(parentSt, false), env);
  if (it.cmd === "draw" || it.cmd === "filldraw" || it.cmd === "shadedraw") st.draw ??= "current";
  if (it.cmd === "fill" || it.cmd === "filldraw") st.fill ??= "current";
  if (it.cmd === "shade" || it.cmd === "shadedraw") st.fill ??= "gray!30";
  if (it.cmd === "clip" || it.cmd === "useasboundingbox") {
    st.draw = null;
    st.fill = null;
  }
  const res: PathG = { kind: "path", st, subpaths: [], labels: [], ends: [], bbox: bboxEmpty() };
  // Pass A: resolve coordinates and group them into operations.
  const ops: Op[] = [];
  let cur: Resolved | null = null;
  let ref: Pt | null = null;
  let subStart: Resolved | null = null;
  let pending: Op | null = null;
  let lastOp: Op | null = null;
  const endAt = (r: Resolved) => {
    if (pending) {
      pending.b = r;
      ops.push(pending);
      lastOp = pending;
      pending = null;
    } else {
      const mv: Op = { op: "move", a: null, b: r, nodes: [] };
      ops.push(mv);
      lastOp = mv;
      subStart = r;
    }
    cur = r;
  };
  for (const el of it.els) {
    if (el.t === "c" || el.t === "cycle") {
      const r: Resolved | null = el.t === "cycle" ? (subStart ? { ...(subStart as Resolved), cycle: true, g: null } : null) : resolveCoord(el.c, T, ref, lookup);
      if (!r) {
        pending = null;
        cur = null;
        continue;
      }
      endAt(r);
      if (el.t === "c" && el.c.rel !== "+") ref = r;
      continue;
    }
    if (el.t === "op" || el.t === "controls") {
      if (!cur) continue;
      if (el.t === "controls") {
        pending = { op: "controls", a: cur, cs: el.cs, nodes: [] };
        continue;
      }
      if (el.op === "circle" || el.op === "ellipse") {
        const o: Op = { op: el.op, a: cur, opts: el.opts, arg: el.arg, nodes: [] };
        ops.push(o);
        lastOp = o;
        continue;
      }
      if (el.op === "arc") {
        const o = arcOp(cur, el.opts, el.arg, st, env, T);
        if (o?.b) {
          ops.push(o);
          lastOp = o;
          cur = o.b;
          ref = cur;
        }
        continue;
      }
      pending = { op: el.op, a: cur, opts: el.opts, nodes: [] };
      continue;
    }
    if (el.t === "node" || el.t === "coordname") {
      const holder: Op | null = pending ?? lastOp;
      holder?.nodes.push({ el, def: pending ? 0.5 : 1 });
      continue;
    }
    if (el.t === "plot" || el.t === "plotfn") {
      const pts = el.t === "plot" ? el.pts.map((p) => ap(T, p.x, p.y)) : plotPoints(el, st, env, T);
      if (!pts.length) continue;
      const pst = applyOpts(el.opts, copyState(st), env);
      const o: Op = { op: "plot", pts, smooth: pst.smooth, tension: pst.tension, cont: !!pending, a: cur, nodes: [] };
      pending = null;
      ops.push(o);
      lastOp = o;
      const lastPt = pts[pts.length - 1] ?? { x: 0, y: 0 };
      cur = { ...lastPt, g: null };
      ref = cur;
      continue;
    }
  }
  // Pass B: the geometry of each operation.
  let sub: Subpath | null = null;
  const newSub = (): Subpath => {
    const s: Subpath = { pieces: [], closed: false, main: true };
    res.subpaths.push(s);
    return s;
  };
  const addPiece = (p: Piece) => {
    const last = sub?.pieces[sub.pieces.length - 1];
    if (!sub || sub.closed || (last && dist(last.b, p.a) > 1e-5)) sub = newSub();
    sub.pieces.push(p);
  };
  const clip = (R: Resolved, toward: Pt): Pt => (R.g ? borderToward(R.g, toward) : { x: R.x, y: R.y });
  const closeIf = (B: Resolved | undefined) => {
    if (B?.cycle && sub) sub.closed = true;
  };
  const line = (a: Pt, b: Pt) => {
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    return { posFn: (t: number) => lerp(a, b, t), tanFn: () => ang };
  };
  for (const op of ops) {
    const A = op.a;
    const B = op.b;
    switch (op.op) {
      case "move":
        sub = null;
        if (B) op.posFn = () => ({ x: B.x, y: B.y });
        op.tanFn = () => 0;
        break;
      case "--": {
        if (!A || !B) break;
        const a = clip(A, B);
        const b = clip(B, A);
        addPiece({ k: "L", a, b });
        closeIf(B);
        Object.assign(op, line(a, b));
        break;
      }
      case "|-":
      case "-|": {
        if (!A || !B) break;
        const K = op.op === "|-" ? { x: A.x, y: B.y } : { x: B.x, y: A.y };
        const a = clip(A, K);
        const b = clip(B, K);
        addPiece({ k: "L", a, b: K });
        addPiece({ k: "L", a: K, b });
        closeIf(B);
        const a1 = Math.atan2(K.y - a.y, K.x - a.x);
        const a2 = Math.atan2(b.y - K.y, b.x - K.x);
        op.posFn = (t) => (t <= 0.5 ? lerp(a, K, t * 2) : lerp(K, b, t * 2 - 1));
        op.tanFn = (t) => (t <= 0.5 ? a1 : a2);
        break;
      }
      case "rectangle": {
        if (!A || !B) break;
        const x1 = Math.min(A.x, B.x);
        const x2 = Math.max(A.x, B.x);
        const y1 = Math.min(A.y, B.y);
        const y2 = Math.max(A.y, B.y);
        const pieces = roundCorners(
          [
            { k: "L", a: { x: x1, y: y1 }, b: { x: x2, y: y1 } },
            { k: "L", a: { x: x2, y: y1 }, b: { x: x2, y: y2 } },
            { k: "L", a: { x: x2, y: y2 }, b: { x: x1, y: y2 } },
            { k: "L", a: { x: x1, y: y2 }, b: { x: x1, y: y1 } },
          ],
          st.rounded,
          true,
        );
        res.subpaths.push({ pieces, closed: true, main: true, rounded: true });
        sub = null;
        Object.assign(op, line(A, B));
        op.tanFn = () => 0;
        break;
      }
      case "to":
      case "edge": {
        if (!A || !B) break;
        const est = op.opts?.length ? applyOpts(op.opts, copyState(st), env) : st;
        const ang = deg(Math.atan2(B.y - A.y, B.x - A.x));
        let piece: Piece;
        if (est.bend !== null || est.out !== null || est.in !== null) {
          const outA = est.out ?? ang + (est.bend ?? 0);
          const inA = est.in ?? ang + 180 - (est.bend ?? 0);
          const a = A.g ? borderPoint(A.g, outA) : { x: A.x, y: A.y };
          const b = B.g ? borderPoint(B.g, inA) : { x: B.x, y: B.y };
          const d = dist(a, b) * 0.3915 * est.looseness;
          const c1 = { x: a.x + d * Math.cos(rad(outA)), y: a.y + d * Math.sin(rad(outA)) };
          const c2 = { x: b.x + d * Math.cos(rad(inA)), y: b.y + d * Math.sin(rad(inA)) };
          piece = { k: "C", a, c1, c2, b };
          op.posFn = (t) => bez(a, c1, c2, b, t);
          op.tanFn = (t) => {
            const v = bezTan(a, c1, c2, b, t);
            return Math.atan2(v.y, v.x);
          };
        } else {
          const a = clip(A, B);
          const b = clip(B, A);
          piece = { k: "L", a, b };
          Object.assign(op, line(a, b));
        }
        if (op.op === "edge") res.subpaths.push({ pieces: [piece], closed: false, main: false, edge: true, st: est });
        else addPiece(piece);
        break;
      }
      case "controls": {
        if (!A || !B || !op.cs) break;
        const c1 = resolveCoord(op.cs[0] ?? null, T, A, lookup);
        const c2 = op.cs[1] ? resolveCoord(op.cs[1], T, B, lookup) : c1;
        if (!c1 || !c2) break;
        const a = A.g ? borderToward(A.g, c1) : { x: A.x, y: A.y };
        const b = B.g ? borderToward(B.g, c2) : { x: B.x, y: B.y };
        addPiece({ k: "C", a, c1, c2, b });
        closeIf(B);
        op.posFn = (t) => bez(a, c1, c2, b, t);
        op.tanFn = (t) => {
          const v = bezTan(a, c1, c2, b, t);
          return Math.atan2(v.y, v.x);
        };
        break;
      }
      case "circle":
      case "ellipse": {
        if (!A) break;
        const o = op.opts?.length ? applyOpts(op.opts, copyState(st), env) : st;
        let rx = o.xradius ?? o.radius ?? NaN;
        let ry = o.yradius ?? o.radius ?? NaN;
        if (op.arg) {
          const parts = op.arg.split(/\s+and\s+/);
          rx = dim(parts[0]);
          ry = parts[1] ? dim(parts[1]) : rx;
        }
        if (!Number.isFinite(rx)) rx = 1;
        if (!Number.isFinite(ry)) ry = rx;
        const lin = apLin(T, rx, ry);
        rx = Math.abs(lin.x);
        ry = Math.abs(lin.y);
        const c = { x: A.x, y: A.y };
        const k = 0.5523;
        res.subpaths.push({
          pieces: [
            { k: "C", a: { x: c.x + rx, y: c.y }, c1: { x: c.x + rx, y: c.y + ry * k }, c2: { x: c.x + rx * k, y: c.y + ry }, b: { x: c.x, y: c.y + ry } },
            { k: "C", a: { x: c.x, y: c.y + ry }, c1: { x: c.x - rx * k, y: c.y + ry }, c2: { x: c.x - rx, y: c.y + ry * k }, b: { x: c.x - rx, y: c.y } },
            { k: "C", a: { x: c.x - rx, y: c.y }, c1: { x: c.x - rx, y: c.y - ry * k }, c2: { x: c.x - rx * k, y: c.y - ry }, b: { x: c.x, y: c.y - ry } },
            { k: "C", a: { x: c.x, y: c.y - ry }, c1: { x: c.x + rx * k, y: c.y - ry }, c2: { x: c.x + rx, y: c.y - ry * k }, b: { x: c.x + rx, y: c.y } },
          ],
          closed: true,
          main: true,
        });
        sub = null;
        op.posFn = () => c;
        op.tanFn = () => 0;
        break;
      }
      case "arc": {
        const arc = op.arc;
        if (!arc) break;
        const s: Subpath = { pieces: arc.pieces, closed: false, main: true };
        const last = sub?.pieces[sub.pieces.length - 1];
        const first = arc.pieces[0];
        // An arc continues the current line when it starts where that line ended.
        if (sub && !sub.closed && last && first && dist(last.b, first.a) < 1e-5) sub.pieces.push(...arc.pieces);
        else {
          res.subpaths.push(s);
          sub = s;
        }
        op.posFn = (t) => {
          const an = rad(arc.s + (arc.e - arc.s) * t);
          return { x: arc.c.x + arc.rx * Math.cos(an), y: arc.c.y + arc.ry * Math.sin(an) };
        };
        op.tanFn = (t) => rad(arc.s + (arc.e - arc.s) * t + (arc.e > arc.s ? 90 : -90));
        break;
      }
      case "grid": {
        if (!A || !B) break;
        const o = op.opts?.length ? applyOpts(op.opts, copyState(st), env) : st;
        const stepV = apLin(T, o.step, o.step);
        const sx = Math.abs(stepV.x) || 1;
        const sy = Math.abs(stepV.y) || 1;
        const x1 = Math.min(A.x, B.x);
        const x2 = Math.max(A.x, B.x);
        const y1 = Math.min(A.y, B.y);
        const y2 = Math.max(A.y, B.y);
        let guard = 0;
        for (let x = Math.ceil(x1 / sx - 1e-9) * sx; x <= x2 + 1e-9 && guard++ < 1000; x += sx) res.subpaths.push({ pieces: [{ k: "L", a: { x, y: y1 }, b: { x, y: y2 } }], closed: false, main: false, grid: true });
        for (let y = Math.ceil(y1 / sy - 1e-9) * sy; y <= y2 + 1e-9 && guard++ < 2000; y += sy) res.subpaths.push({ pieces: [{ k: "L", a: { x: x1, y }, b: { x: x2, y } }], closed: false, main: false, grid: true });
        sub = null;
        Object.assign(op, line(A, B));
        op.tanFn = () => 0;
        break;
      }
      case "plot": {
        const pts = (op.pts ?? []).slice();
        if (op.cont && A) pts.unshift({ x: A.x, y: A.y });
        if (op.smooth && pts.length > 2) {
          const k = ((op.tension ?? 0.55) / 3) * 1.1;
          for (let i = 0; i < pts.length - 1; i++) {
            const p1 = pts[i] as Pt;
            const p2 = pts[i + 1] as Pt;
            const p0 = pts[i - 1] ?? p1;
            const p3 = pts[i + 2] ?? p2;
            addPiece({ k: "C", a: p1, c1: { x: p1.x + (p2.x - p0.x) * k, y: p1.y + (p2.y - p0.y) * k }, c2: { x: p2.x - (p3.x - p1.x) * k, y: p2.y - (p3.y - p1.y) * k }, b: p2 });
          }
        } else for (let i = 0; i < pts.length - 1; i++) addPiece({ k: "L", a: pts[i] as Pt, b: pts[i + 1] as Pt });
        op.posFn = (t) => {
          const idx = Math.min(pts.length - 1, Math.max(0, t * (pts.length - 1)));
          const i0 = Math.floor(idx);
          const p = pts[i0] ?? { x: 0, y: 0 };
          return lerp(p, pts[Math.min(pts.length - 1, i0 + 1)] ?? p, idx - i0);
        };
        op.tanFn = () => 0;
        break;
      }
    }
  }
  if (st.rounded > 0) for (const sp of res.subpaths) if (!sp.rounded && !sp.grid) sp.pieces = roundCorners(sp.pieces, st.rounded, sp.closed);
  // Arrow tips, and shortening the line under them.
  const arrowsFor = (spList: Subpath[], stx: State) => {
    const ar = stx.arrows;
    const open = spList.filter((sp) => !sp.closed && sp.pieces.length);
    const first = open[0];
    const last = open[open.length - 1];
    if (!first || !last || !stx.draw) return;
    const mapTip = (t: Tip): Tip[] => (t.name === ">" || t.name === "<" ? stx.defaultTip.map((d) => ({ ...d, o: { ...d.o, ...t.o } })) : [t]);
    const endTips = ar ? ar.end.flatMap(mapTip) : [];
    const startTips = ar ? ar.start.flatMap(mapTip) : [];
    const shorten = (sp: Subpath, atEnd: boolean, tips: Tip[], sh: number) => {
      const idx = atEnd ? sp.pieces.length - 1 : 0;
      const pc = sp.pieces[idx];
      if (!pc) return;
      const len = pieceLen(pc);
      const trim = atEnd ? trimEnd : trimStart;
      const tipAt = trim(pc, sh);
      let back = 0;
      let off = 0;
      const dir = atEnd ? endDir(pc) : startDir(pc);
      tips.forEach((t, k) => {
        const shp = tipShape(t, stx.lw);
        const cut = k === 0 ? tipAt : trim(tipAt, off);
        res.ends.push({ at: atEnd ? cut.b : cut.a, dir, shape: shp, st: stx });
        off += shp.len;
        back = off - shp.len + shp.back;
      });
      if (sh + back > 0 && len > EPS) sp.pieces[idx] = trim(pc, Math.min(len * 0.98, sh + back));
    };
    shorten(last, true, endTips, stx.shortenEnd);
    shorten(first, false, startTips, stx.shortenStart);
  };
  arrowsFor(res.subpaths.filter((sp) => sp.main), st);
  for (const sp of res.subpaths) if (sp.edge && sp.st) arrowsFor([sp], sp.st);
  // Nodes on the path.
  for (const op of ops) {
    for (const n of op.nodes) {
      if (n.el.t === "coordname") {
        const p = op.posFn ? op.posFn(n.def) : op.b;
        if (n.el.name && p) scene.nodes.set(n.el.name, coordG(n.el.name, p));
        continue;
      }
      const el = n.el;
      const lst = nodeState(st, env, null, el.opts);
      let t = lst.pos ?? n.def;
      if (op.op === "move") t = 1;
      const pt = el.at ? resolveCoord(el.at, T, null, lookup) : op.posFn ? op.posFn(t) : (op.b ?? op.a);
      if (!pt) continue;
      const extra: Opt[] = [];
      if (lst.sloped && op.tanFn) {
        let a = deg(op.tanFn(t));
        if (a > 90.0001) a -= 180;
        if (a < -90.0001) a += 180;
        extra.push({ k: "rotate", v: String(+a.toFixed(2)) });
      }
      if (lst.auto && op.tanFn && !lst.anchor) {
        const right = (lst.auto === "right") !== lst.swap;
        extra.push({ k: "anchor", v: compassFor(deg(op.tanFn(t)) + (right ? 90 : -90)) });
      }
      const g = nodeGeom({ text: el.text, opts: extra.length ? el.opts.concat(extra) : el.opts, atPoint: { x: pt.x, y: pt.y }, name: el.name ?? "" }, st, T, env, lookup);
      res.labels.push(g);
      if (el.name) scene.nodes.set(el.name, g);
    }
  }
  const pad = st.lw / 2;
  for (const sp of res.subpaths) {
    for (const pc of sp.pieces) {
      bboxAdd(res.bbox, pc.a.x, pc.a.y, pad);
      bboxAdd(res.bbox, pc.b.x, pc.b.y, pad);
      if (pc.k === "C") for (let i = 1; i < 8; i++) {
        const q = bez(pc.a, pc.c1, pc.c2, pc.b, i / 8);
        bboxAdd(res.bbox, q.x, q.y, pad);
      }
    }
  }
  for (const e of res.ends) bboxAdd(res.bbox, e.at.x, e.at.y, e.shape.width / 2 + e.shape.len * 0.2 + pad);
  for (const g of res.labels) bboxUnion(res.bbox, nodeBBox(g));
  return res;
}

// ------------------------------------------------------------------ building

export interface BuildOptions {
  colorCtx: ColorCtx;
  measure?: Measure;
}

/** Lays out a whole picture. */
export function buildScene(pic: Picture, o: BuildOptions): Scene {
  const reg: Registry = new Map();
  for (const d of pic.defs) scanStyles(d, reg);
  for (const opt of pic.picOpts) {
    // Picture options may define styles (`every node/.style=…`) as well as set things.
    if (/\/\./.test(opt.k)) scanStyles(`\\tikzset{${opt.k}=${opt.v ?? ""}}`, reg);
  }
  const env: GEnv = { reg, colorCtx: o.colorCtx, measure: o.measure };
  const picSt = applyOpts(pic.picOpts, childState(null, false), env);
  const rootT = optTransform(pic.picOpts);
  const scene: Scene = { env, picSt, items: [], nodes: new Map(), bbox: bboxEmpty() };
  const scopeCache = new Map<number, { T: Mat; st: State }>();
  const scopeInfo = (sid: number | null, depth = 0): { T: Mat; st: State } => {
    const sc = sid === null ? undefined : pic.scopes[sid];
    if (sid === null || !sc || depth > 50) return { T: rootT, st: picSt };
    const cached = scopeCache.get(sid);
    if (cached) return cached;
    const par = scopeInfo(sc.parent, depth + 1);
    const info = { T: mul(par.T, optTransform(sc.opts)), st: applyOpts(sc.opts, childState(par.st, false), env) };
    scopeCache.set(sid, info);
    return info;
  };
  const layerIdx = (l: string) => {
    const k = pic.layers.indexOf(l);
    return k < 0 ? pic.layers.indexOf("main") : k;
  };
  interface Rec {
    item: Item;
    order: number;
    T: Mat;
    st: State;
    geom?: NodeG | PathG | null;
    busy?: boolean;
  }
  const recs: Rec[] = pic.items.map((item, order) => ({ item, order, ...scopeInfo(item.scope) }));
  const byName = new Map<string, Rec>();
  for (const r of recs) if (r.item.kind !== "path" && r.item.name) byName.set(r.item.name, r);
  const ensure = (r: Rec): NodeG | null => {
    if (r.geom !== undefined) return r.geom?.kind === "node" ? r.geom : null;
    if (r.busy) return null;
    r.busy = true;
    const it = r.item;
    let g: NodeG | null = null;
    if (it.kind === "coordinate") {
      const st = applyOpts(it.opts, childState(r.st, true), env);
      const p = resolveCoord(it.at, r.T, null, lookup) ?? ap(r.T, 0, 0);
      const d = apLin(r.T, st.shiftX, st.shiftY);
      g = coordG(it.name, { x: p.x + d.x, y: p.y + d.y });
    } else if (it.kind === "node") {
      g = nodeGeom({ text: it.text, at: it.at, opts: it.opts, name: it.name }, r.st, r.T, env, lookup);
    }
    r.busy = false;
    r.geom = g;
    if (g && it.kind !== "path" && it.name) scene.nodes.set(it.name, g);
    if (g?.st?.name) scene.nodes.set(g.st.name, g);
    return g;
  };
  const lookup: Lookup = (name) => {
    const known = scene.nodes.get(name);
    if (known) return known;
    const r = byName.get(name);
    return r ? ensure(r) : null;
  };
  for (const r of recs) if (r.item.kind !== "path") ensure(r);
  for (const r of recs) {
    if (r.item.kind === "path") r.geom = pathGeom(r.item, r.st, r.T, env, scene, lookup);
    const g = r.geom;
    if (!g || (g.kind === "node" && g.shape === "coordinate")) continue;
    bboxUnion(scene.bbox, g.kind === "path" ? g.bbox : nodeBBox(g));
    if (g.kind === "node") for (const lb of g.st?.labels ?? []) bboxUnion(scene.bbox, nodeBBox(labelNode(g, lb.v, scene)));
    scene.items.push({ geom: g, layer: layerIdx(r.item.layer), order: r.order });
  }
  scene.items.sort((a, b) => a.layer - b.layer || a.order - b.order);
  return scene;
}

/** The node that `label={[opts]angle:text}` puts next to `g`. */
export function labelNode(g: NodeG, v: string, scene: Scene): NodeG {
  let text = v;
  let lopts: Opt[] = [];
  if (text[0] === "[") {
    const e = findClose(text, 0);
    if (e > 0) {
      lopts = parseOpts(text.slice(1, e));
      text = text.slice(e + 1);
    }
  }
  let ang = "above";
  const m = /^([a-z ]+|-?\d+(?:\.\d+)?)\s*:([\s\S]*)$/.exec(text);
  if (m) {
    ang = (m[1] ?? "").trim();
    text = m[2] ?? "";
  }
  const map: Record<string, number> = { above: 90, below: 270, left: 180, right: 0, "above left": 135, "above right": 45, "below left": 225, "below right": 315, north: 90, south: 270, east: 0, west: 180 };
  const d = map[ang] ?? (parseFloat(ang) || 90);
  const p = borderPoint(g, d);
  return nodeGeom({ text: unbrace(text), opts: [{ k: "anchor", v: compassFor(d + 180) }, ...lopts], atPoint: p }, scene.picSt, I, scene.env, () => null);
}

