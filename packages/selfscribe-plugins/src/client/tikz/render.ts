/**
 * Scene → SVG for the `tikz` plugin (after NuaLatex's render.js). Elements are built with the
 * `s()` helper, so node text only ever becomes text nodes.
 */

import { s } from "../el.js";
import { css, type ColorCtx, type ColorUse } from "./color.js";
import { bboxValid, labelNode, type NodeG, type PathG, type Piece, type Scene, type TipEnd } from "./geometry.js";
import { parseOpts, PT } from "./lex.js";
import type { Pt } from "./parser.js";
import { applyOpts, baseState, type Font, type State } from "./styles.js";

/** CSS pixels per cm (96 per inch). */
export const PX = 96 / 2.54;
const n2 = (v: number) => +v.toFixed(2);
const X = (x: number) => n2(x * PX);
const Y = (y: number) => n2(-y * PX);

/** Font stacks for TeX's families: system fonts only, nothing is fetched. */
export const FAMILIES: Record<string, string> = {
  rm: "'Latin Modern Roman','CMU Serif','Cambria Math',Cambria,'Times New Roman',serif",
  sf: "system-ui,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif",
  tt: "ui-monospace,'Cascadia Code',Consolas,Menlo,monospace",
};
export const familyOf = (f: Font) => FAMILIES[f.fam] ?? FAMILIES.rm ?? "serif";

type Attrs = Record<string, string | number | undefined>;

interface Ctx {
  doc: Document;
  col: (expr: string | null | undefined, fb?: string | null, use?: ColorUse) => string | null;
  scene: Scene;
}

/** Sets `fill` or `stroke`: an attribute for plain colours, a style for `var()` and `color-mix()`. */
function paint(attrs: Attrs, prop: "fill" | "stroke", value: string | null): void {
  const v = value ?? "none";
  if (/^(#|currentColor$|none$)/.test(v)) attrs[prop] = v;
  else attrs.style = `${attrs.style ?? ""}${prop}:${v};`;
}

function pathD(pieces: readonly Piece[], closed: boolean, off: Pt = { x: 0, y: 0 }): string {
  const first = pieces[0];
  if (!first) return "";
  const px = (p: Pt) => `${X(p.x + off.x)} ${Y(p.y + off.y)}`;
  let d = `M ${px(first.a)}`;
  let last = first.a;
  for (const p of pieces) {
    if (Math.hypot(last.x - p.a.x, last.y - p.a.y) > 1e-5) d += ` M ${px(p.a)}`;
    d += p.k === "L" ? ` L ${px(p.b)}` : ` C ${px(p.c1)} ${px(p.c2)} ${px(p.b)}`;
    last = p.b;
  }
  return closed ? `${d} Z` : d;
}

const strokeOf = (st: State, cx: Ctx) => (st.draw ? cx.col(st.draw === "current" ? (st.color ?? "black") : st.draw, cx.col("black")) : null);
const fillOf = (st: State, cx: Ctx) => (st.fill ? cx.col(st.fill === "current" ? (st.color ?? "black") : st.fill, null, "fill") : null);
const opacity = (v: number | null | undefined) => (v !== null && v !== undefined && v < 1 ? n2(v) : undefined);
const dashOf = (st: State) => (st.dash ? st.dash.map((v) => n2(Math.max((v === "lw" ? st.lw / PT : v) * PT * PX, 0.3))).join(" ") : undefined);

function strokeAttrs(st: State, fill: string | null, stroke: string | null, a: Attrs = {}): Attrs {
  paint(a, "fill", fill);
  paint(a, "stroke", stroke);
  if (fill) a["fill-opacity"] = opacity(st.fillOpacity ?? st.opacity);
  if (stroke) {
    a["stroke-width"] = n2(st.lw * PX);
    a["stroke-opacity"] = opacity(st.drawOpacity ?? st.opacity);
    a["stroke-dasharray"] = dashOf(st);
  }
  return a;
}

// ------------------------------------------------------------------ tips

function tip(e: TipEnd, cx: Ctx): SVGElement {
  const st = e.st;
  const color = cx.col(e.shape.color ?? (st.draw === "current" ? (st.color ?? "black") : st.draw) ?? "black", "currentColor") ?? "currentColor";
  const d = e.shape.cmds
    .map((c) => {
      if (c[0] === "Z") return "Z";
      const nums = c.slice(1) as number[];
      const pts: string[] = [];
      for (let i = 0; i < nums.length; i += 2) pts.push(`${n2((nums[i] ?? 0) * PX)} ${n2(-(nums[i + 1] ?? 0) * PX)}`);
      return `${c[0]} ${pts.join(" ")}`;
    })
    .join(" ");
  const lw = n2(st.lw * PX);
  const a: Attrs = {
    d,
    transform: `translate(${X(e.at.x)} ${Y(e.at.y)}) rotate(${n2(-(e.dir * 180) / Math.PI)})`,
    "stroke-width": e.shape.fill ? n2(lw * 0.2) : lw,
    "stroke-linejoin": e.shape.fill ? "miter" : "round",
    "stroke-linecap": e.shape.fill ? undefined : "round",
    opacity: opacity(st.drawOpacity ?? st.opacity),
  };
  paint(a, "fill", e.shape.fill ? color : null);
  paint(a, "stroke", color);
  return s(cx.doc, "path", a);
}

// ------------------------------------------------------------------ text

const sameRunFont = (a: Font, b: Font) =>
  a.fam === b.fam && a.series === b.series && a.shape === b.shape && a.size === b.size && a.color === b.color && a.sc === b.sc && (a.dy ?? 0) === (b.dy ?? 0) && !!a.ul === !!b.ul && !!a.phantom === !!b.phantom && a.bg === b.bg;

function text(g: NodeG, cx: Ctx, color: string, textOpacity: number | undefined, out: SVGElement): void {
  const lay = g.layout;
  if (!lay) return;
  const top = g.cy + g.th / 2;
  const left = g.cx - g.tw / 2;
  for (const line of lay.lines) {
    const base = top - line.y;
    let group: { f: Font; x: number; w: number; parts: string[] } | null = null;
    const flush = () => {
      if (!group) return;
      const { f } = group;
      const str = group.parts.join("").replace(/\s+$/, "");
      if (str && !f.phantom) {
        const fill = f.color ? (cx.col(f.color, color) ?? color) : color;
        const y = base + (f.dy ?? 0) * PT;
        const x = left + line.x + group.x;
        if (f.bg) {
          const a: Attrs = { x: X(x), y: Y(y + f.size * 0.8 * PT), width: n2(group.w * PX), height: n2(f.size * 1.05 * PT * PX) };
          paint(a, "fill", cx.col(f.bg, "none", "fill"));
          out.appendChild(s(cx.doc, "rect", a));
        }
        const a: Attrs = {
          x: X(x),
          y: Y(y),
          "font-family": familyOf(f),
          "font-size": n2(f.size * PT * PX),
          "font-weight": f.series === "b" ? 700 : undefined,
          "font-style": f.shape === "it" || f.shape === "sl" ? "italic" : undefined,
          "font-variant": f.sc ? "small-caps" : undefined,
          "text-decoration": f.ul ? "underline" : undefined,
          "fill-opacity": textOpacity,
        };
        paint(a, "fill", fill);
        out.appendChild(s(cx.doc, "text", a, str));
      }
      group = null;
    };
    for (const r of line.runs) {
      if (r.t === "rule" && r.f) {
        // A legend's sample line: drawn with its own options, a little above the baseline.
        flush();
        const st = applyOpts(parseOpts(r.s), baseState(), cx.scene.env);
        st.draw ??= "current";
        const y = Y(base + r.f.size * 0.3 * PT);
        const a = strokeAttrs(st, null, strokeOf(st, cx), { x1: X(left + line.x + r.x), x2: X(left + line.x + r.x + r.w), y1: y, y2: y });
        out.appendChild(s(cx.doc, "line", a));
        continue;
      }
      if (r.t === "hs" || r.t === "rule" || !r.f) {
        flush();
        continue;
      }
      if (group && (r.t === "sp" || sameRunFont(group.f, r.f))) {
        group.parts.push(r.t === "sp" ? " " : r.s);
        group.w += r.w;
        continue;
      }
      flush();
      if (r.t === "sp") continue;
      group = { f: r.f, x: r.x, w: r.w, parts: [r.s] };
    }
    flush();
  }
}

// ------------------------------------------------------------------ nodes

function shape(g: NodeG, cx: Ctx, attrs: Attrs, dx = 0, dy = 0): SVGElement | null {
  const w = g.w * PX;
  const h = g.h * PX;
  const x = X(g.cx + dx);
  const y = Y(g.cy + dy);
  if (g.rot) attrs.transform = `rotate(${n2(-g.rot)} ${x} ${y})`;
  switch (g.shape) {
    case "coordinate":
      return null;
    case "circle":
      return s(cx.doc, "circle", { cx: x, cy: y, r: n2(w / 2), ...attrs });
    case "ellipse":
      return s(cx.doc, "ellipse", { cx: x, cy: y, rx: n2(w / 2), ry: n2(h / 2), ...attrs });
    case "diamond":
      return s(cx.doc, "polygon", { points: `${x},${n2(y - h / 2)} ${n2(x + w / 2)},${y} ${x},${n2(y + h / 2)} ${n2(x - w / 2)},${y}`, ...attrs });
    default: {
      const r = Math.min((g.st?.rounded ?? 0) * PX, w / 2, h / 2);
      return s(cx.doc, "rect", { x: n2(x - w / 2), y: n2(y - h / 2), width: n2(w), height: n2(h), rx: r > 0 ? n2(r) : undefined, ...attrs });
    }
  }
}

function node(g: NodeG, cx: Ctx, out: SVGElement): void {
  const st = g.st;
  if (!st) return;
  const stroke = strokeOf(st, cx);
  const fill = fillOf(st, cx);
  if (st.shadow && (fill || stroke)) {
    const a: Attrs = { stroke: "none", "fill-opacity": opacity(st.shadow.opacity * st.opacity) };
    paint(a, "fill", st.shadow.fill ? cx.col(st.shadow.fill, "#808080", "fill") : fill);
    const sh = shape(g, cx, a, st.shadow.dx, st.shadow.dy);
    if (sh) out.appendChild(sh);
  }
  if (fill || stroke) {
    const el = shape(g, cx, strokeAttrs(st, fill, stroke));
    if (el) out.appendChild(el);
    if (st.double && stroke) {
      const a: Attrs = { "stroke-width": n2(st.doubleDist * PX) };
      paint(a, "fill", null);
      paint(a, "stroke", cx.col("white", null, "fill"));
      const d = shape(g, cx, a);
      if (d) out.appendChild(d);
    }
  }
  const color = cx.col(st.textColor ?? st.color ?? "black", "currentColor") ?? "currentColor";
  const t = s(cx.doc, "g", g.rot ? { transform: `rotate(${n2(-g.rot)} ${X(g.cx)} ${Y(g.cy)})` } : {});
  text(g, cx, color, opacity(st.textOpacity ?? st.opacity), t);
  if (t.childNodes.length) out.appendChild(t);
  for (const lb of st.labels) {
    const lg = labelNode(g, lb.v, cx.scene);
    node(lg, cx, out);
    if (lb.kind === "pin") {
      const p = { x: g.cx, y: g.cy };
      const a: Attrs = { x1: X(p.x), y1: Y(p.y), x2: X(lg.cx), y2: Y(lg.cy), "stroke-width": 0.6, "stroke-opacity": 0.6 };
      paint(a, "stroke", "currentColor");
      out.insertBefore(s(cx.doc, "line", a), out.firstChild);
    }
  }
}

// ------------------------------------------------------------------ paths

function path(g: PathG, cx: Ctx, out: SVGElement): void {
  for (const sp of g.subpaths) {
    const st = sp.st ?? g.st;
    const d = pathD(sp.pieces, sp.closed);
    if (!d) continue;
    const stroke = strokeOf(st, cx);
    const fill = fillOf(st, cx);
    if (!stroke && !fill) continue;
    if (st.shadow && fill) {
      const a: Attrs = { d: pathD(sp.pieces, sp.closed, { x: st.shadow.dx, y: st.shadow.dy }), stroke: "none", "fill-opacity": opacity(st.shadow.opacity) };
      paint(a, "fill", st.shadow.fill ? cx.col(st.shadow.fill, "#808080", "fill") : fill);
      out.appendChild(s(cx.doc, "path", a));
    }
    const a = strokeAttrs(st, fill && (sp.closed || sp.main) ? fill : null, stroke, { d });
    if (stroke) {
      a["stroke-linejoin"] = st.lineJoin ?? (st.rounded ? "round" : "miter");
      a["stroke-linecap"] = st.lineCap ?? "butt";
    }
    out.appendChild(s(cx.doc, "path", a));
    if (st.double && stroke) {
      const b: Attrs = { d, "stroke-width": n2(st.doubleDist * PX) };
      paint(b, "fill", null);
      paint(b, "stroke", cx.col("white", null, "fill"));
      out.appendChild(s(cx.doc, "path", b));
    }
  }
  for (const e of g.ends) out.appendChild(tip(e, cx));
  for (const lg of g.labels) node(lg, cx, out);
}

// ------------------------------------------------------------------ the picture

export interface RenderOptions {
  colorCtx: ColorCtx;
  label?: string;
  /** Blank space around the drawing, in cm. */
  margin?: number;
}

/** The scene as an `<svg>` at its natural size (1 cm is 1 cm on screen). */
export function renderScene(doc: Document, scene: Scene, o: RenderOptions): SVGElement {
  const cx: Ctx = { doc, col: (e, fb = null, use = "line") => css(e, o.colorCtx, fb, use), scene };
  const bb = bboxValid(scene.bbox) ? scene.bbox : { x1: 0, y1: 0, x2: 1, y2: 1 };
  const m = o.margin ?? 0.1;
  const x1 = bb.x1 - m;
  const x2 = bb.x2 + m;
  const y1 = bb.y1 - m;
  const y2 = bb.y2 + m;
  const w = n2((x2 - x1) * PX);
  const h = n2((y2 - y1) * PX);
  const svg = s(doc, "svg", { class: "selfp-tikz-svg", viewBox: `${X(x1)} ${Y(y2)} ${w} ${h}`, width: w, height: h, role: "img", "aria-label": o.label ?? "TikZ picture" });
  for (const it of scene.items) {
    const g = s(doc, "g");
    if (it.geom.kind === "node") node(it.geom, cx, g);
    else path(it.geom, cx, g);
    if (g.childNodes.length) svg.appendChild(g);
  }
  return svg;
}

