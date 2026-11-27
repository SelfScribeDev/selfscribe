/**
 * pgfkeys style resolution for the `tikz` plugin (after NuaLatex's styles.js): the subset of
 * TikZ options that changes what is drawn, `/.style` definitions and arrow specifications.
 */

import { isColorKey, type ColorCtx } from "./color.js";
import { dim, findClose, num, parseOpts, PT, stripComments, unbrace, type Opt } from "./lex.js";

export interface Font {
  fam: string;
  series: "m" | "b";
  shape: "n" | "it" | "sl";
  size: number;
  bskip: number;
  sc: boolean;
  color?: string;
  bg?: string;
  dy?: number;
  ul?: boolean;
  phantom?: boolean;
  upright?: boolean;
  math?: boolean;
}

/** LaTeX's sizes for a 10 pt document: [size, baselineskip] in pt. */
const SIZES: Record<string, [number, number]> = {
  tiny: [5, 6], scriptsize: [7, 8], footnotesize: [8, 9.5], small: [9, 11], normalsize: [10, 12],
  large: [12, 14], Large: [14.4, 18], LARGE: [17.28, 22], huge: [20.74, 25], Huge: [24.88, 30],
};
export const SIZE_NAMES = Object.keys(SIZES);
export const baseFont = (): Font => ({ fam: "rm", series: "m", shape: "n", size: 10, bskip: 12, sc: false });

/** Applies LaTeX font switches (`\sffamily\small\bfseries`) to a copy of `font`. */
export function applyFontCmds(str: string, font: Font): Font {
  const f: Font = { ...font };
  const re = /\\([a-zA-Z@]+)(\s*\{([^{}]*)\}\s*\{([^{}]*)\})?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(str))) {
    const c = m[1] ?? "";
    const size = SIZES[c];
    if (size) [f.size, f.bskip] = size;
    else if (c === "fontsize" && m[3]) {
      f.size = parseFloat(m[3]) || f.size;
      f.bskip = parseFloat(m[4] ?? "") || f.size * 1.2;
    } else if (c === "sffamily" || c === "textsf") f.fam = "sf";
    else if (c === "rmfamily" || c === "textrm") f.fam = "rm";
    else if (c === "ttfamily" || c === "texttt") f.fam = "tt";
    else if (c === "bfseries" || c === "textbf") f.series = "b";
    else if (c === "mdseries") f.series = "m";
    else if (c === "itshape" || c === "textit") f.shape = "it";
    else if (c === "slshape") f.shape = "sl";
    else if (c === "scshape") f.sc = true;
    else if (c === "upshape") {
      f.shape = "n";
      f.sc = false;
    } else if (c === "normalfont") Object.assign(f, { fam: "rm", series: "m", shape: "n", sc: false });
    else if (c === "color" && m[3]) f.color = m[3];
  }
  return f;
}

// ------------------------------------------------------------------ the style registry

export interface StyleDef {
  v: string;
  def?: string;
}
export type Registry = Map<string, StyleDef>;

/** Registers `e` when it defines a style (`name/.style={…}`); true if it did. */
export function defineKey(reg: Registry, e: Opt): boolean {
  if (e.v === undefined) return false;
  const m = /^(.+?)\/\.(style|append style|prefix style|default|style 2 args|code)$/.exec(e.k);
  if (!m) return false;
  const name = (m[1] ?? "").trim();
  const what = m[2];
  const body = unbrace(e.v);
  const cur = reg.get(name) ?? { v: "" };
  if (what === "style" || what === "style 2 args") reg.set(name, { v: body, def: cur.def });
  else if (what === "append style") reg.set(name, { v: cur.v ? `${cur.v}, ${body}` : body, def: cur.def });
  else if (what === "prefix style") reg.set(name, { v: cur.v ? `${body}, ${cur.v}` : body, def: cur.def });
  else if (what === "default") reg.set(name, { v: cur.v, def: body });
  else reg.set(name, { v: "", def: cur.def });
  return true;
}

/** Adds the styles of `\tikzset{…}` and `\tikzstyle{name}=[…]` in `src`. */
export function scanStyles(src: string, reg: Registry): void {
  const s = stripComments(src);
  let i = s.indexOf("\\tikzset");
  while (i >= 0) {
    const b = s.indexOf("{", i);
    const e = b < 0 ? -1 : findClose(s, b);
    if (e < 0) break;
    for (const o of parseOpts(s.slice(b + 1, e))) defineKey(reg, o);
    i = s.indexOf("\\tikzset", e);
  }
  const re = /\\tikzstyle\s*\{([^}]+)\}\s*(\+?)=\s*\[/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const open = m.index + m[0].length - 1;
    const e = findClose(s, open);
    if (e < 0) break;
    defineKey(reg, { k: `${(m[1] ?? "").trim()}/.${m[2] ? "append style" : "style"}`, v: `{${s.slice(open + 1, e)}}` });
    re.lastIndex = e;
  }
}

// ------------------------------------------------------------------ arrows

export interface Tip {
  name: string;
  o: Record<string, string | true>;
}
export interface Arrows {
  start: Tip[];
  end: Tip[];
}

const TIP_RE =
  /^(Stealth|Latex|Triangle|To|Kite|Square|Circle|Bar|Bracket|Parenthesis|Straight Barb|Hooks|Arc Barb|Tee Barb|Classical TikZ Rightarrow|Computer Modern Rightarrow|Implies|Rays|Rectangle|Diamond|Ellipse|Turned Square|Round Cap|Butt Cap|Triangle Cap|Fast Triangle|Fast Round|latex'|latex|stealth'|stealth|to|triangle 45|triangle 60|triangle 90|open triangle 45|open triangle 60|open triangle 90|open diamond|diamond|open square|square|open circle|circle|angle 45|angle 60|angle 90|\||>|<|o|\*)/;

export function parseTips(side: string): Tip[] | null {
  const tips: Tip[] = [];
  let s = side.trim();
  let guard = 0;
  while (s && guard++ < 10) {
    if (s[0] === "{") {
      const e = findClose(s, 0);
      const inner = e < 0 ? null : parseTips(s.slice(1, e));
      if (!inner) return null;
      tips.push(...inner);
      s = s.slice(e + 1).trim();
      continue;
    }
    const m = TIP_RE.exec(s);
    if (!m) return null;
    const name = m[1] ?? "";
    const t: Tip = { name, o: {} };
    s = s.slice(name.length).trim();
    if (s[0] === "[") {
      const e = findClose(s, 0);
      if (e < 0) return null;
      for (const o of parseOpts(s.slice(1, e))) t.o[o.k] = o.v === undefined ? true : o.v;
      s = s.slice(e + 1).trim();
    }
    tips.push(t);
  }
  return tips;
}

/** `->`, `<->`, `-{Stealth[length=3mm]}`, `|-|` … as start and end tips; null if not arrows. */
export function parseArrowKey(k: string): Arrows | null {
  if (!k || (/[=]/.test(k) && !/[[{]/.test(k))) return null;
  if (k === "-") return { start: [], end: [] };
  let depth = 0;
  for (let i = 0; i < k.length; i++) {
    const ch = k[i];
    if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") depth--;
    else if (ch === "-" && depth === 0) {
      const a = k.slice(0, i);
      const b = k.slice(i + 1);
      const start = a ? parseTips(a) : [];
      const end = b ? parseTips(b) : [];
      return start && end ? { start, end } : null;
    }
  }
  return null;
}

// ------------------------------------------------------------------ the resolved state

export interface Shadow {
  dx: number;
  dy: number;
  opacity: number;
  fill: string | null;
}
export interface Label {
  kind: string;
  v: string;
}
export interface Positioning {
  dir: string;
  of: string;
  dist: number[] | null;
}

export interface State {
  draw: string | null;
  fill: string | null;
  color: string | null;
  textColor: string | null;
  lw: number;
  dash: (number | "lw")[] | null;
  rounded: number;
  arrows: Arrows | null;
  defaultTip: Tip[];
  shortenStart: number;
  shortenEnd: number;
  opacity: number;
  drawOpacity: number | null;
  fillOpacity: number | null;
  textOpacity: number | null;
  shape: string;
  minW: number;
  minH: number;
  innerX: string | null;
  innerY: string | null;
  outerX: string | null;
  outerY: string | null;
  innerXcm: number;
  innerYcm: number;
  outerXcm: number;
  outerYcm: number;
  textWidth: number | null;
  align: string | null;
  anchor: string | null;
  font: Font;
  rotate: number;
  shiftX: number;
  shiftY: number;
  pos: number | null;
  sloped: boolean;
  auto: string | null;
  swap: boolean;
  positioning: Positioning | null;
  nodeDistX: number;
  nodeDistY: number;
  onGrid: boolean;
  shadow: Shadow | null;
  fit: string | null;
  labels: Label[];
  bend: number | null;
  out: number | null;
  in: number | null;
  looseness: number;
  smooth: boolean;
  tension: number;
  step: number;
  radius: number | null;
  xradius: number | null;
  yradius: number | null;
  startAngle: number | null;
  endAngle: number | null;
  deltaAngle: number | null;
  double: boolean;
  doubleDist: number;
  nodesOpts: Opt[];
  lineCap: string | null;
  lineJoin: string | null;
  name: string | null;
  at: string | null;
  domain: [number, number] | null;
  samples: number;
  variable: string;
}

export interface Env {
  reg: Registry;
  colorCtx: ColorCtx;
}

export function baseState(): State {
  return {
    draw: null, fill: null, color: null, textColor: null,
    lw: 0.4 * PT, dash: null, rounded: 0, arrows: null, defaultTip: [{ name: "to", o: {} }], shortenStart: 0, shortenEnd: 0,
    opacity: 1, drawOpacity: null, fillOpacity: null, textOpacity: null,
    shape: "rectangle", minW: 0, minH: 0, innerX: null, innerY: null, outerX: null, outerY: null,
    innerXcm: 0, innerYcm: 0, outerXcm: 0, outerYcm: 0,
    textWidth: null, align: null, anchor: null, font: baseFont(), rotate: 0,
    shiftX: 0, shiftY: 0, pos: null, sloped: false, auto: null, swap: false,
    positioning: null, nodeDistX: 1, nodeDistY: 1, onGrid: false,
    shadow: null, fit: null, labels: [], bend: null, out: null, in: null, looseness: 1,
    smooth: false, tension: 0.55, step: 1, radius: null, xradius: null, yradius: null, startAngle: null, endAngle: null, deltaAngle: null,
    double: false, doubleDist: 0.6 * PT, nodesOpts: [], lineCap: null, lineJoin: null,
    name: null, at: null, domain: null, samples: 25, variable: "\\x",
  };
}

/** A copy of `st`, one level deep. */
export function copyState(st: State): State {
  const out = { ...st } as Record<string, unknown>;
  for (const [k, v] of Object.entries(out)) {
    if (Array.isArray(v)) out[k] = v.slice();
    else if (v && typeof v === "object") out[k] = { ...v };
  }
  return out as unknown as State;
}

const INHERIT_TO_NODES = ["color", "textColor", "font", "opacity", "textOpacity", "nodesOpts", "nodeDistX", "nodeDistY", "onGrid"] as const;

/** The state a path (or a node, `forNode`) starts from inside `parent`. */
export function childState(parent: State | null, forNode: boolean): State {
  if (!parent) return baseState();
  if (forNode) {
    const st = baseState();
    const p = copyState(parent);
    for (const k of INHERIT_TO_NODES) (st as unknown as Record<string, unknown>)[k] = p[k];
    return st;
  }
  const st = copyState(parent);
  Object.assign(st, { name: null, at: null, labels: [], pos: null, positioning: null, anchor: null, shiftX: 0, shiftY: 0, fit: null });
  return st;
}

const LW: Record<string, number> = { "ultra thin": 0.1, "very thin": 0.2, thin: 0.4, semithick: 0.6, thick: 0.8, "very thick": 1.2, "ultra thick": 1.6 };
const DASH: Record<string, (number | "lw")[] | null> = {
  solid: null, dashed: [3, 3], "densely dashed": [3, 2], "loosely dashed": [3, 6],
  dotted: ["lw", 2], "densely dotted": ["lw", 1], "loosely dotted": ["lw", 4],
  "dash dot": [3, 2, "lw", 2], "densely dash dot": [3, 1, "lw", 1], "loosely dash dot": [3, 4, "lw", 4],
  "dash dot dot": [3, 2, "lw", 2, "lw", 2], "densely dash dot dot": [3, 1, "lw", 1, "lw", 1], "loosely dash dot dot": [3, 4, "lw", 4, "lw", 4],
};
/** Placement keys: the anchor they set and the direction they move in. */
export const PLACE: Record<string, [string, number, number]> = {
  above: ["south", 0, 1], below: ["north", 0, -1], left: ["east", -1, 0], right: ["west", 1, 0],
  "above left": ["south east", -1, 1], "above right": ["south west", 1, 1], "below left": ["north east", -1, -1], "below right": ["north west", 1, -1],
};
const POS: Record<string, number> = { midway: 0.5, "near start": 0.25, "near end": 0.75, "very near start": 0.125, "very near end": 0.875, "at start": 0, "at end": 1 };
const SHAPES = new Set(["rectangle", "circle", "ellipse", "diamond", "coordinate", "rounded rectangle", "cylinder", "trapezium", "regular polygon", "star", "circle split", "rectangle split", "cloud", "signal", "tape", "semicircle", "isosceles triangle", "kite", "dart", "chamfered rectangle", "single arrow", "double arrow"]);

/** Resolves `opts` onto `st` (mutates and returns it). */
export function applyOpts(opts: readonly Opt[] | undefined, st: State, env: Env, depth = 0): State {
  if (!opts || depth > 24) return st;
  let reg = env.reg;
  for (const e of opts) {
    if (e.v !== undefined && /\/\.(style|append style|prefix style|default|style 2 args|code)$/.test(e.k)) {
      if (reg === env.reg) {
        reg = new Map(env.reg);
        env = { ...env, reg };
      }
      defineKey(reg, e);
      continue;
    }
    const def = reg.get(e.k);
    if (def) {
      if (e.k === "every node") continue;
      const arg = e.v !== undefined ? unbrace(e.v) : (def.def ?? "");
      applyOpts(parseOpts(def.v.replace(/#1/g, arg)), st, env, depth + 1);
      continue;
    }
    key(e.k, e.v, st, env);
  }
  return st;
}

function key(k: string, v: string | undefined, st: State, env: Env): void {
  const dimv = (x: string | undefined, d = "cm") => dim(x, d, st.font.size);
  const fin = (x: number, fallback: number) => (Number.isFinite(x) ? x : fallback);
  switch (k) {
    case "draw":
      st.draw = v === undefined ? "current" : v === "none" ? null : v;
      return;
    case "fill":
      st.fill = v === undefined ? "current" : v === "none" ? null : v;
      return;
    case "color":
      st.color = v ?? null;
      return;
    case "text":
      st.textColor = v ?? null;
      return;
    case "line width":
      st.lw = fin(dimv(v, "pt"), st.lw);
      return;
    case "opacity":
      st.opacity = fin(num(v), 1);
      return;
    case "draw opacity":
      st.drawOpacity = fin(num(v), 1);
      return;
    case "fill opacity":
      st.fillOpacity = fin(num(v), 1);
      return;
    case "text opacity":
      st.textOpacity = fin(num(v), 1);
      return;
    case "rounded corners":
      st.rounded = v === undefined ? 4 * PT : fin(dimv(v, "pt"), 4 * PT);
      return;
    case "sharp corners":
      st.rounded = 0;
      return;
    case "dash pattern": {
      const arr: (number | "lw")[] = [];
      const re = /(on|off)\s*([^\s]+)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(v ?? ""))) arr.push(/pgflinewidth/.test(m[2] ?? "") ? "lw" : fin(dimv(m[2], "pt") / PT, 1));
      st.dash = arr.length ? arr : null;
      return;
    }
    case "arrows": {
      const a = parseArrowKey(unbrace(v));
      if (a) st.arrows = a;
      return;
    }
    case ">": {
      const t = parseTips(unbrace(v));
      if (t && t.length) st.defaultTip = t;
      return;
    }
    case "shorten >":
      st.shortenEnd = fin(dimv(v, "pt"), 0);
      return;
    case "shorten <":
      st.shortenStart = fin(dimv(v, "pt"), 0);
      return;
    case "shape":
      st.shape = v ?? "rectangle";
      return;
    case "minimum width":
      st.minW = fin(dimv(v), 0);
      return;
    case "minimum height":
      st.minH = fin(dimv(v), 0);
      return;
    case "minimum size":
      st.minW = st.minH = fin(dimv(v), 0);
      return;
    case "inner sep":
      st.innerX = st.innerY = v ?? null;
      return;
    case "inner xsep":
      st.innerX = v ?? null;
      return;
    case "inner ysep":
      st.innerY = v ?? null;
      return;
    case "outer sep":
      st.outerX = st.outerY = v ?? null;
      return;
    case "outer xsep":
      st.outerX = v ?? null;
      return;
    case "outer ysep":
      st.outerY = v ?? null;
      return;
    case "text width": {
      const w = dimv(v);
      st.textWidth = Number.isFinite(w) ? w : null;
      return;
    }
    case "align":
      st.align = v ?? null;
      return;
    case "text centered":
      st.align = "center";
      return;
    case "text ragged":
    case "text badly ragged":
      st.align = "left";
      return;
    case "text ragged left":
      st.align = "right";
      return;
    case "anchor":
      st.anchor = v ?? null;
      return;
    case "font":
    case "node font":
      st.font = applyFontCmds(unbrace(v), st.font);
      return;
    case "rotate":
      st.rotate = fin(num(v), 0);
      return;
    case "xshift":
      st.shiftX += fin(dimv(v), 0);
      return;
    case "yshift":
      st.shiftY += fin(dimv(v), 0);
      return;
    case "shift": {
      const m = /\(([^()]*)\)/.exec(v ?? "");
      const p = m?.[1]?.split(",");
      if (p && p.length === 2) {
        st.shiftX += fin(dimv(p[0]), 0);
        st.shiftY += fin(dimv(p[1]), 0);
      }
      return;
    }
    case "pos":
      st.pos = fin(num(v), 0.5);
      return;
    case "sloped":
      st.sloped = true;
      return;
    case "auto":
      st.auto = v === "false" ? null : (v ?? "left");
      return;
    case "swap":
    case "'":
      st.swap = true;
      return;
    case "label":
    case "pin":
      st.labels.push({ kind: k, v: unbrace(v) });
      return;
    case "fit":
      st.fit = v ?? null;
      return;
    case "name":
      st.name = v ?? null;
      return;
    case "at":
      st.at = v ?? null;
      return;
    case "node distance": {
      const parts = (v ?? "").split(/\s+and\s+/);
      st.nodeDistY = fin(dimv(parts[0]), 1);
      st.nodeDistX = parts[1] ? fin(dimv(parts[1]), 1) : st.nodeDistY;
      return;
    }
    case "on grid":
      st.onGrid = v !== "false";
      return;
    case "drop shadow": {
      const sh: Shadow = { dx: 0.5 * 0.43 * st.font.size * PT, dy: -0.5 * 0.43 * st.font.size * PT, opacity: 0.5, fill: "black!50" };
      for (const o of parseOpts(unbrace(v))) {
        if (o.k === "opacity" || o.k === "shadow opacity" || o.k === "fill opacity") sh.opacity = fin(num(o.v), 0.5);
        else if (o.k === "shadow xshift") sh.dx = fin(dimv(o.v), sh.dx);
        else if (o.k === "shadow yshift") sh.dy = fin(dimv(o.v), sh.dy);
        else if (o.k === "fill" || o.k === "color") sh.fill = o.v ?? null;
      }
      st.shadow = sh;
      return;
    }
    case "bend left":
      st.bend = v === undefined ? 30 : fin(num(v), 30);
      return;
    case "bend right":
      st.bend = -(v === undefined ? 30 : fin(num(v), 30));
      return;
    case "out":
      st.out = fin(num(v), 0);
      return;
    case "in":
      st.in = fin(num(v), 0);
      return;
    case "looseness":
      st.looseness = fin(num(v), 1) || 1;
      return;
    case "smooth":
      st.smooth = true;
      return;
    case "sharp plot":
      st.smooth = false;
      return;
    case "tension":
      st.tension = fin(num(v), 0.55);
      return;
    case "step":
      st.step = fin(dimv(v), 1) || 1;
      return;
    case "radius":
      st.radius = fin(dimv(v), 1);
      return;
    case "x radius":
      st.xradius = fin(dimv(v), 1);
      return;
    case "y radius":
      st.yradius = fin(dimv(v), 1);
      return;
    case "start angle":
      st.startAngle = fin(num(v), 0);
      return;
    case "end angle":
      st.endAngle = fin(num(v), 0);
      return;
    case "delta angle":
      st.deltaAngle = fin(num(v), 0);
      return;
    case "double":
      st.double = true;
      return;
    case "double distance":
      st.doubleDist = fin(dimv(v, "pt"), 0.6 * PT);
      return;
    case "nodes":
      st.nodesOpts = st.nodesOpts.concat(parseOpts(unbrace(v)));
      return;
    case "line cap":
      st.lineCap = v ?? null;
      return;
    case "line join":
      st.lineJoin = v ?? null;
      return;
    case "domain": {
      const p = (v ?? "").split(":");
      const a = num(p[0]);
      const b = num(p[1]);
      if (Number.isFinite(a) && Number.isFinite(b)) st.domain = [a, b];
      return;
    }
    case "samples":
      st.samples = Math.max(2, Math.min(500, Math.round(fin(num(v), 25))));
      return;
    case "variable":
      st.variable = (v ?? "\\x").trim();
      return;
  }
  const lw = LW[k];
  if (lw !== undefined) {
    st.lw = lw * PT;
    return;
  }
  if (k in DASH) {
    st.dash = DASH[k] ?? null;
    return;
  }
  const pos = POS[k];
  if (pos !== undefined) {
    st.pos = pos;
    return;
  }
  const place = PLACE[k];
  if (place) {
    const [anc, sx, sy] = place;
    st.anchor = anc;
    if (v !== undefined && v !== "") {
      const m = /^(.*?)\bof\b\s*(.+)$/.exec(v);
      if (m) {
        const dists = (m[1] ?? "").trim() ? (m[1] ?? "").split(/\s+and\s+/).map((x) => dimv(x.trim())) : null;
        st.positioning = { dir: k, of: (m[2] ?? "").trim(), dist: dists };
      } else {
        const d = dimv(v);
        if (Number.isFinite(d)) {
          st.shiftX += sx * d;
          st.shiftY += sy * d;
        }
      }
    }
    return;
  }
  if (SHAPES.has(k)) {
    st.shape = k;
    return;
  }
  if (v === undefined) {
    const ar = parseArrowKey(k);
    if (ar) {
      st.arrows = ar;
      return;
    }
    if (isColorKey(k, env.colorCtx)) {
      st.color = k;
      return;
    }
  }
  // Any other key (scale, remember picture, …) changes nothing this renderer draws.
}

/** Final lengths that depend on the font size. */
export function finish(st: State): State {
  const em = st.font.size;
  const d = (x: string | null, def: number) => {
    const v = x === null ? def : dim(x, "cm", em);
    return Number.isFinite(v) ? v : def;
  };
  st.innerXcm = d(st.innerX, 0.3333 * em * PT);
  st.innerYcm = d(st.innerY, 0.3333 * em * PT);
  st.outerXcm = d(st.outerX, st.lw / 2);
  st.outerYcm = d(st.outerY, st.lw / 2);
  return st;
}
