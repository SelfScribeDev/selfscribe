/**
 * The `chart` client half: CSV-like text to an SVG chart, built with DOM calls (every label
 * is a text node, so nothing in the data can become markup). Colours are CSS custom
 * properties (`--selfp-c1` … `--selfp-c8`) set by the palette class, so a chart follows the
 * theme live. Accessible: the SVG is `role="img"` with a label, and a visually hidden table
 * carries the data.
 */

import type { ClientPlugin } from "selfscribe/client";
import { errorCard, h, prepare, s, sourceOf } from "./dom.js";
import { parseChart, type ChartData, type ChartKind, type ChartSpec } from "./chart-parse.js";

/** The width a chart is drawn at where the page does not say (a copy to keep, a page not laid out yet). */
const W = 640;
/** Screen pixels a unit of the drawing takes: its 11px labels read as the page's small text. */
const SCALE = 1.1;
const COLORS = 8;
let chartCount = 0;

// ------------------------------------------------------------------ scales and numbers

export interface Ticks {
  min: number;
  max: number;
  step: number;
  ticks: number[];
}

/**
 * A step of 1, 2 or 5 times a power of ten near `range`. A step of 2.5 is left out: on whole
 * numbers its ticks (2.5, 7.5) were rounded to labels that read 3, 8, 13.
 */
function niceNum(range: number, round: boolean): number {
  const exp = Math.floor(Math.log10(range));
  const f = range / 10 ** exp;
  const nf = round ? (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) : f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return nf * 10 ** exp;
}

/** Nice axis ticks covering `lo..hi` with about `count` intervals; whole steps for `whole` numbers. */
export function niceTicks(lo: number, hi: number, count = 5, whole = false): Ticks {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 1, step: 0.2, ticks: [0, 0.2, 0.4, 0.6, 0.8, 1] };
  if (lo === hi) {
    const pad = lo === 0 ? 1 : Math.abs(lo) * 0.5;
    lo -= lo === 0 ? 0 : pad;
    hi += pad;
  }
  // Counts and points have no halves: their axis steps by 1 at least.
  const step = whole ? Math.max(1, niceNum((hi - lo) / count, true)) : niceNum((hi - lo) / count, true);
  const min = Math.floor(lo / step + 1e-9) * step;
  const max = Math.ceil(hi / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : Number(v.toPrecision(12)));
  return { min, max, step, ticks };
}

/** Formats a value for axes and tooltips: grouping, compact above 10 000, the spec's prefix and unit. */
export function formatter(spec: Pick<ChartSpec, "prefix" | "unit">, step: number): (v: number) => string {
  const decimals = step > 0 && step < 1 ? Math.min(6, Math.ceil(-Math.log10(step) - 1e-9) + (String(step).includes("5") ? 1 : 0)) : 0;
  const plain = new Intl.NumberFormat("en", { maximumFractionDigits: decimals });
  const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
  const unitSep = spec.unit === "" || /^[%°‰]/.test(spec.unit) ? "" : " ";
  return (v) => {
    const body = Math.abs(v) >= 10000 ? compact.format(v) : plain.format(v);
    const signed = spec.prefix !== "" && v < 0 ? `-${spec.prefix}${body.slice(1)}` : `${spec.prefix}${body}`;
    return `${signed}${spec.unit === "" ? "" : unitSep + spec.unit}`;
  };
}

/** A tooltip value: full precision (up to 4 decimals), same prefix and unit. */
function exactFormatter(spec: Pick<ChartSpec, "prefix" | "unit">): (v: number) => string {
  const f = new Intl.NumberFormat("en", { maximumFractionDigits: 4 });
  const unitSep = spec.unit === "" || /^[%°‰]/.test(spec.unit) ? "" : " ";
  return (v) => `${v < 0 && spec.prefix ? "-" + spec.prefix + f.format(-v) : spec.prefix + f.format(v)}${spec.unit === "" ? "" : unitSep + spec.unit}`;
}

/** Rough text width in viewBox units at `size` (the UI font's average advance). */
function textWidth(text: string, size = 11): number {
  let w = 0;
  for (const ch of text) w += /[ilj.,:;'|!1 ]/.test(ch) ? 0.3 : /[mwMW@%]/.test(ch) ? 0.85 : /[A-Z0-9]/.test(ch) ? 0.64 : 0.54;
  return w * size;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const color = (i: number) => `selfp-s${(i % COLORS) + 1}`;

// ------------------------------------------------------------------ rendering

interface Ctx {
  /** The drawing's width in its own units. */
  w: number;
  doc: Document;
  spec: ChartSpec;
  data: ChartData;
  svg: SVGElement;
  id: string;
  fmt: (v: number) => string;
  exact: (v: number) => string;
}

function svgRoot(doc: Document, width: number, height: number, label: string): SVGElement {
  return s(doc, "svg", {
    class: "selfp-chart-svg",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": label,
    preserveAspectRatio: "xMidYMid meet",
  });
}

function tip(doc: Document, text: string): SVGElement {
  return s(doc, "title", undefined, text);
}

/** A bar as a path with rounded ends away from the baseline. */
function barPath(x: number, y: number, w: number, hgt: number, r: number, dir: "up" | "down" | "right" | "left" | "none"): string {
  const rr = Math.max(0, Math.min(r, w / 2, hgt / 2));
  if (rr === 0 || dir === "none") return `M${x},${y}h${w}v${hgt}h${-w}Z`;
  const f = (n: number) => Number(n.toFixed(2));
  switch (dir) {
    case "up":
      return `M${f(x)},${f(y + hgt)}V${f(y + rr)}Q${f(x)},${f(y)} ${f(x + rr)},${f(y)}H${f(x + w - rr)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + rr)}V${f(y + hgt)}Z`;
    case "down":
      return `M${f(x)},${f(y)}V${f(y + hgt - rr)}Q${f(x)},${f(y + hgt)} ${f(x + rr)},${f(y + hgt)}H${f(x + w - rr)}Q${f(x + w)},${f(y + hgt)} ${f(x + w)},${f(y + hgt - rr)}V${f(y)}Z`;
    case "right":
      return `M${f(x)},${f(y)}H${f(x + w - rr)}Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + rr)}V${f(y + hgt - rr)}Q${f(x + w)},${f(y + hgt)} ${f(x + w - rr)},${f(y + hgt)}H${f(x)}Z`;
    case "left":
      return `M${f(x + w)},${f(y)}H${f(x + rr)}Q${f(x)},${f(y)} ${f(x)},${f(y + rr)}V${f(y + hgt - rr)}Q${f(x)},${f(y + hgt)} ${f(x + rr)},${f(y + hgt)}H${f(x + w)}Z`;
  }
}

/** Per category, the value range of the plotted marks (stacked sums, or raw values). */
function valueRange(ctx: Ctx): [number, number] {
  const { data, spec } = ctx;
  let lo = Infinity;
  let hi = -Infinity;
  if (spec.stacked) {
    for (let i = 0; i < data.categories.length; i++) {
      let pos = 0;
      let neg = 0;
      for (const s of data.series) {
        const v = s.values[i] ?? 0;
        if (v >= 0) pos += v;
        else neg += v;
      }
      lo = Math.min(lo, neg);
      hi = Math.max(hi, pos);
    }
  } else {
    for (const s of data.series)
      for (const v of s.values) {
        if (v === null) continue;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
  }
  if (!Number.isFinite(lo)) return [0, 1];
  return [lo, hi];
}

/** Every value is a whole number (points, counts, whole pounds). */
function wholeData(data: ChartData): boolean {
  return data.series.every((s) => s.values.every((v) => v === null || Number.isInteger(v)));
}

function yScale(ctx: Ctx, includeZero: boolean, count: number): Ticks {
  let [lo, hi] = valueRange(ctx);
  if (includeZero) {
    lo = Math.min(0, lo);
    hi = Math.max(0, hi);
  }
  if (ctx.spec.min !== undefined) lo = ctx.spec.min;
  if (ctx.spec.max !== undefined) hi = ctx.spec.max;
  const t = niceTicks(lo, hi, count, wholeData(ctx.data));
  if (ctx.spec.min !== undefined) t.min = ctx.spec.min;
  if (ctx.spec.max !== undefined) t.max = ctx.spec.max;
  t.ticks = t.ticks.filter((v) => v >= t.min - t.step / 1e6 && v <= t.max + t.step / 1e6);
  return t;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Horizontal gridlines and y tick labels; returns the value to y mapping. */
function valueAxisY(ctx: Ctx, t: Ticks, box: Box): (v: number) => number {
  const { doc, svg } = ctx;
  const y = (v: number) => box.bottom - ((v - t.min) / (t.max - t.min || 1)) * (box.bottom - box.top);
  const g = s(doc, "g", { class: "selfp-axis selfp-axis-y" });
  for (const v of t.ticks) {
    const yy = Number(y(v).toFixed(2));
    g.appendChild(s(doc, "line", { class: v === 0 ? "selfp-zero" : "selfp-grid", x1: box.left, x2: box.right, y1: yy, y2: yy }));
    g.appendChild(s(doc, "text", { x: box.left - 8, y: yy, "text-anchor": "end", "dominant-baseline": "middle" }, ctx.fmt(v)));
  }
  svg.appendChild(g);
  return y;
}

/** Vertical gridlines and x tick labels for a value axis. */
function valueAxisX(ctx: Ctx, t: Ticks, box: Box, fmt = ctx.fmt): (v: number) => number {
  const { doc, svg } = ctx;
  const x = (v: number) => box.left + ((v - t.min) / (t.max - t.min || 1)) * (box.right - box.left);
  const g = s(doc, "g", { class: "selfp-axis selfp-axis-x" });
  for (const v of t.ticks) {
    const xx = Number(x(v).toFixed(2));
    g.appendChild(s(doc, "line", { class: v === 0 ? "selfp-zero" : "selfp-grid", x1: xx, x2: xx, y1: box.top, y2: box.bottom }));
    g.appendChild(s(doc, "text", { x: xx, y: box.bottom + 18, "text-anchor": "middle" }, fmt(v)));
  }
  svg.appendChild(g);
  return x;
}

function axisTitles(ctx: Ctx, box: Box, height: number, xLabel?: string, yLabel?: string): void {
  const { doc, svg } = ctx;
  if (xLabel) {
    svg.appendChild(
      s(doc, "text", { class: "selfp-axis-title", x: (box.left + box.right) / 2, y: height - 6, "text-anchor": "middle" }, xLabel),
    );
  }
  if (yLabel) {
    const cy = (box.top + box.bottom) / 2;
    svg.appendChild(
      s(doc, "text", { class: "selfp-axis-title", x: 14, y: cy, "text-anchor": "middle", transform: `rotate(-90 14 ${cy})` }, yLabel),
    );
  }
}

/** Category labels under a band axis; rotated when they do not fit. Returns the extra height used. */
function categoryLabelsHeight(ctx: Ctx, band: number): { rotate: boolean; extra: number } {
  const longest = Math.max(...ctx.data.categories.map((c) => textWidth(truncate(c, 18))));
  if (longest <= band * 0.92) return { rotate: false, extra: 0 };
  return { rotate: true, extra: Math.min(longest * 0.7, 80) };
}

function yTickWidth(ctx: Ctx, t: Ticks): number {
  return Math.max(...t.ticks.map((v) => textWidth(ctx.fmt(v)))) + 14;
}

/** A chart's height when its text names none: lower on a phone, a little higher across a wide page. */
const tall = (ctx: Ctx, usual: number): number => Math.round(usual * Math.min(1.12, Math.max(0.72, 0.6 + (0.4 * ctx.w) / W)));

function renderBars(ctx: Ctx): SVGElement {
  const { doc, spec, data } = ctx;
  const n = data.categories.length;
  const height = spec.height ?? tall(ctx, 340);
  const t = yScale(ctx, true, 5);
  const yw = yTickWidth(ctx, t);
  const left = yw + (spec.yLabel ? 22 : 4);
  const band0 = (ctx.w - left - 12) / Math.max(1, n);
  const labels = categoryLabelsHeight(ctx, band0);
  const box: Box = { left, right: ctx.w - 12, top: 14, bottom: height - 30 - labels.extra - (spec.xLabel ? 20 : 0) };
  const svg = (ctx.svg = svgRoot(doc, ctx.w, height, ariaLabel(spec, data)));
  const y = valueAxisY(ctx, t, box);
  const band = (box.right - box.left) / Math.max(1, n);
  const groupW = band * (spec.stacked || data.series.length === 1 ? 0.62 : 0.78);
  const barW = spec.stacked ? groupW : groupW / data.series.length;
  const gap = !spec.stacked && data.series.length > 1 ? Math.min(3, barW * 0.12) : 0;
  const zero = y(Math.max(t.min, Math.min(t.max, 0)));

  const marks = s(doc, "g", { class: "selfp-marks" });
  for (let i = 0; i < n; i++) {
    const cx = box.left + band * i + band / 2;
    let pos = 0;
    let neg = 0;
    // Stacked: the outermost segment of each side gets the rounded end.
    const lastPos = spec.stacked ? lastIndex(data.series.map((s) => (s.values[i] ?? 0) > 0)) : -1;
    const lastNeg = spec.stacked ? lastIndex(data.series.map((s) => (s.values[i] ?? 0) < 0)) : -1;
    data.series.forEach((ser, j) => {
      const v = ser.values[i];
      if (v === null || v === undefined) return;
      let y0: number;
      let y1: number;
      if (spec.stacked) {
        const base = v >= 0 ? pos : neg;
        y0 = y(base);
        y1 = y(base + v);
        if (v >= 0) pos += v;
        else neg += v;
      } else {
        y0 = zero;
        y1 = y(v);
      }
      const x = spec.stacked ? cx - groupW / 2 : cx - groupW / 2 + j * barW + gap / 2;
      const top = Math.min(y0, y1);
      const hgt = Math.max(0.5, Math.abs(y1 - y0));
      const dir = spec.stacked ? (j === lastPos ? "up" : j === lastNeg ? "down" : "none") : v >= 0 ? "up" : "down";
      const p = s(doc, "path", {
        class: `selfp-bar ${color(j)}${spec.stacked ? " selfp-seg" : ""}`,
        d: barPath(x, top, barW - gap, hgt, 4, dir),
        "data-series": j,
      });
      p.appendChild(tip(doc, `${data.categories[i]} · ${ser.name}: ${ctx.exact(v)}`));
      marks.appendChild(p);
      if (spec.values && (!spec.stacked || j === lastPos)) {
        const label = spec.stacked ? ctx.fmt(pos) : ctx.fmt(v);
        const ly = v >= 0 || spec.stacked ? top - 5 : top + hgt + 12;
        marks.appendChild(
          s(doc, "text", { class: "selfp-value", x: spec.stacked ? cx : x + (barW - gap) / 2, y: ly, "text-anchor": "middle" }, label),
        );
      }
    });
  }
  svg.appendChild(marks);
  categoryAxis(ctx, box, band, labels.rotate);
  axisTitles(ctx, box, height, spec.xLabel, spec.yLabel);
  return svg;
}

function lastIndex(flags: boolean[]): number {
  for (let i = flags.length - 1; i >= 0; i--) if (flags[i]) return i;
  return -1;
}

function categoryAxis(ctx: Ctx, box: Box, band: number, rotate: boolean): void {
  const { doc, svg, data } = ctx;
  const g = s(doc, "g", { class: "selfp-axis selfp-axis-x" });
  const every = rotate && band < 9 ? Math.ceil(9 / band) : 1;
  data.categories.forEach((c, i) => {
    if (i % every !== 0) return;
    const cx = Number((box.left + band * i + band / 2).toFixed(2));
    const text = truncate(c, 18);
    const attrs = rotate
      ? { x: cx, y: box.bottom + 14, "text-anchor": "end", transform: `rotate(-40 ${cx} ${box.bottom + 14})` }
      : { x: cx, y: box.bottom + 19, "text-anchor": "middle" };
    const el = s(doc, "text", attrs, text);
    if (text !== c) el.appendChild(tip(doc, c));
    g.appendChild(el);
  });
  svg.appendChild(g);
}

function renderHBars(ctx: Ctx): SVGElement {
  const { doc, spec, data } = ctx;
  const n = data.categories.length;
  const perRow = spec.stacked || data.series.length === 1 ? 30 : 16 * data.series.length + 12;
  const plotH = spec.height ? spec.height - 48 : Math.max(120, n * perRow);
  const t = yScale(ctx, true, ctx.w < 420 ? 3 : 5);
  const labelW = Math.min(160, Math.max(...data.categories.map((c) => textWidth(truncate(c, 24)))) + 14);
  const box: Box = { left: labelW + 6, right: ctx.w - 24, top: 8, bottom: 8 + plotH };
  const height = box.bottom + 30 + (spec.xLabel ? 20 : 0);
  const svg = (ctx.svg = svgRoot(doc, ctx.w, height, ariaLabel(spec, data)));
  const x = valueAxisX(ctx, t, box);
  const band = plotH / Math.max(1, n);
  const groupH = band * (spec.stacked || data.series.length === 1 ? 0.64 : 0.8);
  const barH = spec.stacked ? groupH : groupH / data.series.length;
  const zero = x(Math.max(t.min, Math.min(t.max, 0)));
  const marks = s(doc, "g", { class: "selfp-marks" });
  const labels = s(doc, "g", { class: "selfp-axis selfp-axis-cat" });
  for (let i = 0; i < n; i++) {
    const cy = box.top + band * i + band / 2;
    const name = data.categories[i] ?? "";
    const text = truncate(name, 24);
    const lab = s(doc, "text", { x: box.left - 10, y: cy, "text-anchor": "end", "dominant-baseline": "middle" }, text);
    if (text !== name) lab.appendChild(tip(doc, name));
    labels.appendChild(lab);
    let pos = 0;
    let neg = 0;
    const lastPos = spec.stacked ? lastIndex(data.series.map((s) => (s.values[i] ?? 0) > 0)) : -1;
    const lastNeg = spec.stacked ? lastIndex(data.series.map((s) => (s.values[i] ?? 0) < 0)) : -1;
    data.series.forEach((ser, j) => {
      const v = ser.values[i];
      if (v === null || v === undefined) return;
      let x0: number;
      let x1: number;
      if (spec.stacked) {
        const base = v >= 0 ? pos : neg;
        x0 = x(base);
        x1 = x(base + v);
        if (v >= 0) pos += v;
        else neg += v;
      } else {
        x0 = zero;
        x1 = x(v);
      }
      const yy = spec.stacked ? cy - groupH / 2 : cy - groupH / 2 + j * barH + 1;
      const hh = spec.stacked ? groupH : barH - 2;
      const left = Math.min(x0, x1);
      const w = Math.max(0.5, Math.abs(x1 - x0));
      const dir = spec.stacked ? (j === lastPos ? "right" : j === lastNeg ? "left" : "none") : v >= 0 ? "right" : "left";
      const p = s(doc, "path", {
        class: `selfp-bar ${color(j)}${spec.stacked ? " selfp-seg" : ""}`,
        d: barPath(left, yy, w, hh, 4, dir),
        "data-series": j,
      });
      p.appendChild(tip(doc, `${name} · ${ser.name}: ${ctx.exact(v)}`));
      marks.appendChild(p);
      if (spec.values && (!spec.stacked || j === lastPos)) {
        const label = spec.stacked ? ctx.fmt(pos) : ctx.fmt(v);
        const lx = v >= 0 || spec.stacked ? left + w + 5 : left - 5;
        marks.appendChild(
          s(doc, "text", { class: "selfp-value", x: lx, y: yy + hh / 2, "dominant-baseline": "middle", "text-anchor": v >= 0 || spec.stacked ? "start" : "end" }, label),
        );
      }
    });
  }
  svg.appendChild(marks);
  svg.appendChild(labels);
  axisTitles(ctx, box, height, spec.xLabel ?? spec.yLabel, undefined);
  return svg;
}

function renderLines(ctx: Ctx, area: boolean): SVGElement {
  const { doc, spec, data } = ctx;
  const n = data.categories.length;
  const height = spec.height ?? tall(ctx, 320);
  const t = yScale(ctx, area, 5);
  const yw = yTickWidth(ctx, t);
  const left = yw + (spec.yLabel ? 22 : 4);
  const band0 = (ctx.w - left - 20) / Math.max(1, n - 1);
  const labels = categoryLabelsHeight(ctx, band0);
  const box: Box = { left, right: ctx.w - 20, top: 14, bottom: height - 30 - labels.extra - (spec.xLabel ? 20 : 0) };
  const svg = (ctx.svg = svgRoot(doc, ctx.w, height, ariaLabel(spec, data)));
  const y = valueAxisY(ctx, t, box);
  const step = n > 1 ? (box.right - box.left) / (n - 1) : 0;
  const px = (i: number) => (n > 1 ? box.left + step * i : (box.left + box.right) / 2);
  const defs = s(doc, "defs");
  svg.appendChild(defs);
  const layers = s(doc, "g", { class: "selfp-marks" });
  const dots = s(doc, "g", { class: "selfp-dots" });
  const base = new Array<number>(n).fill(0);
  const f = (v: number) => Number(v.toFixed(2));

  data.series.forEach((ser, j) => {
    const cls = color(j);
    const pts: ([number, number] | null)[] = ser.values.map((v, i) => {
      if (v === null) return spec.stacked && area ? [px(i), y(base[i] ?? 0)] : null;
      const top = spec.stacked && area ? (base[i] ?? 0) + v : v;
      return [px(i), y(top)];
    });
    const lower = base.slice();
    if (spec.stacked && area) ser.values.forEach((v, i) => (base[i] = (base[i] ?? 0) + (v ?? 0)));
    // Runs of consecutive points: gaps (blank cells) break the line.
    const runs: [number, number][][] = [];
    let run: [number, number][] = [];
    const runIdx: number[][] = [];
    let idx: number[] = [];
    pts.forEach((p, i) => {
      if (p) {
        run.push(p);
        idx.push(i);
      } else if (run.length) {
        runs.push(run);
        runIdx.push(idx);
        run = [];
        idx = [];
      }
    });
    if (run.length) {
      runs.push(run);
      runIdx.push(idx);
    }
    const g = s(doc, "g", { class: `selfp-series ${cls}`, "data-series": j });
    if (area) {
      const gid = `${ctx.id}-g${j}`;
      const grad = s(
        doc,
        "linearGradient",
        { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 },
        s(doc, "stop", { offset: "0%", class: `selfp-stop-top ${cls}` }),
        s(doc, "stop", { offset: "100%", class: `selfp-stop-bottom ${cls}` }),
      );
      defs.appendChild(grad);
      runs.forEach((r, k) => {
        const ids = runIdx[k] ?? [];
        const floor = ids.map((i) => [px(i), spec.stacked ? y(lower[i] ?? 0) : y(Math.max(t.min, 0))] as [number, number]).reverse();
        const d = `M${r.map((p) => `${f(p[0])},${f(p[1])}`).join("L")}L${floor.map((p) => `${f(p[0])},${f(p[1])}`).join("L")}Z`;
        g.appendChild(s(doc, "path", { class: "selfp-area", d, fill: `url(#${gid})` }));
      });
    }
    for (const r of runs) {
      if (r.length > 1) g.appendChild(s(doc, "path", { class: "selfp-line", d: `M${r.map((p) => `${f(p[0])},${f(p[1])}`).join("L")}` }));
    }
    layers.appendChild(g);
    const dg = s(doc, "g", { class: `selfp-series ${cls}`, "data-series": j });
    ser.values.forEach((v, i) => {
      const p = pts[i];
      if (v === null || !p) return;
      const c = s(doc, "circle", { class: "selfp-dot", cx: f(p[0]), cy: f(p[1]), r: n > 40 ? 2 : 3.5 });
      c.appendChild(tip(doc, `${data.categories[i]} · ${ser.name}: ${ctx.exact(v)}`));
      dg.appendChild(c);
      if (spec.values && data.series.length === 1) {
        dg.appendChild(s(doc, "text", { class: "selfp-value", x: f(p[0]), y: f(p[1]) - 9, "text-anchor": "middle" }, ctx.fmt(v)));
      }
    });
    dots.appendChild(dg);
  });
  svg.appendChild(layers);
  svg.appendChild(dots);
  // Category labels, centred on the points.
  const g = s(doc, "g", { class: "selfp-axis selfp-axis-x" });
  const maxLabels = Math.floor((box.right - box.left) / 34);
  const every = labels.rotate ? Math.max(1, Math.ceil(n / Math.max(1, maxLabels * 1.6))) : Math.max(1, Math.ceil(n / Math.max(1, maxLabels)));
  data.categories.forEach((c, i) => {
    if (i % every !== 0 && i !== n - 1) return;
    const cx = f(px(i));
    const text = truncate(c, 18);
    const attrs = labels.rotate
      ? { x: cx, y: box.bottom + 14, "text-anchor": "end", transform: `rotate(-40 ${cx} ${box.bottom + 14})` }
      : { x: cx, y: box.bottom + 19, "text-anchor": n > 1 && i === 0 ? "start" : n > 1 && i === n - 1 ? "end" : "middle" };
    g.appendChild(s(doc, "text", attrs, text));
  });
  svg.appendChild(g);
  axisTitles(ctx, box, height, spec.xLabel, spec.yLabel);
  return svg;
}

function renderScatter(ctx: Ctx): SVGElement {
  const { doc, spec, data } = ctx;
  const height = spec.height ?? tall(ctx, 340);
  const t = yScale(ctx, false, 5);
  const xt = niceTicks(Math.min(...data.xs), Math.max(...data.xs), ctx.w < 420 ? 3 : 6, data.xs.every(Number.isInteger));
  const yw = yTickWidth(ctx, t);
  const left = yw + (spec.yLabel ? 22 : 4);
  const box: Box = { left, right: ctx.w - 16, top: 14, bottom: height - 30 - (spec.xLabel ? 20 : 0) };
  const svg = (ctx.svg = svgRoot(doc, ctx.w, height, ariaLabel(spec, data)));
  const y = valueAxisY(ctx, t, box);
  const xfmt = formatter({ prefix: "", unit: "" }, xt.step);
  const x = valueAxisX(ctx, xt, box, xfmt);
  const marks = s(doc, "g", { class: "selfp-marks" });
  data.series.forEach((ser, j) => {
    const g = s(doc, "g", { class: `selfp-series ${color(j)}`, "data-series": j });
    ser.values.forEach((v, i) => {
      const xv = data.xs[i];
      if (v === null || xv === undefined) return;
      const c = s(doc, "circle", { class: "selfp-point", cx: x(xv).toFixed(2), cy: y(v).toFixed(2), r: 5 });
      c.appendChild(tip(doc, `${data.series.length > 1 ? ser.name + ": " : ""}(${xfmt(xv)}, ${ctx.exact(v)})`));
      g.appendChild(c);
    });
    marks.appendChild(g);
  });
  svg.appendChild(marks);
  axisTitles(ctx, box, height, spec.xLabel ?? data.header, spec.yLabel);
  return svg;
}

function renderPie(ctx: Ctx, donut: boolean): { svg: SVGElement; legend: HTMLElement } {
  const { doc, spec, data } = ctx;
  const ser = data.series[0];
  const values = (ser?.values ?? []).map((v) => (v === null ? 0 : v));
  const total = values.reduce((a, b) => a + b, 0);
  const size = 280;
  const r = 128;
  const ri = donut ? 80 : 0;
  const c = size / 2;
  const svg = (ctx.svg = svgRoot(doc, size, size, ariaLabel(spec, data)));
  svg.classList.add("selfp-pie-svg");
  const marks = s(doc, "g", { class: "selfp-marks" });
  const labels = s(doc, "g", { class: "selfp-slice-labels" });
  let a0 = -Math.PI / 2;
  const f = (v: number) => Number(v.toFixed(2));
  const pct = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
  values.forEach((v, i) => {
    if (v <= 0) return;
    const frac = v / total;
    const a1 = a0 + frac * Math.PI * 2;
    const cls = color(i);
    let d: string;
    if (frac >= 0.9999) {
      d = donut
        ? `M${c},${c - r}A${r},${r} 0 1 1 ${c - 0.01},${c - r}ZM${c},${c - ri}A${ri},${ri} 0 1 0 ${c + 0.01},${c - ri}Z`
        : `M${c},${c - r}A${r},${r} 0 1 1 ${c - 0.01},${c - r}Z`;
    } else {
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (a: number, rad: number) => `${f(c + rad * Math.cos(a))},${f(c + rad * Math.sin(a))}`;
      d = donut
        ? `M${p(a0, r)}A${r},${r} 0 ${large} 1 ${p(a1, r)}L${p(a1, ri)}A${ri},${ri} 0 ${large} 0 ${p(a0, ri)}Z`
        : `M${c},${c}L${p(a0, r)}A${r},${r} 0 ${large} 1 ${p(a1, r)}Z`;
    }
    const path = s(doc, "path", { class: `selfp-slice ${cls}`, d, "data-series": i, "fill-rule": "evenodd" });
    path.appendChild(tip(doc, `${data.categories[i]}: ${ctx.exact(v)} (${pct.format(frac)})`));
    marks.appendChild(path);
    if (frac >= 0.06) {
      const mid = (a0 + a1) / 2;
      const lr = donut ? (r + ri) / 2 : r * 0.64;
      labels.appendChild(
        s(
          doc,
          "text",
          { class: "selfp-slice-label", x: f(c + lr * Math.cos(mid)), y: f(c + lr * Math.sin(mid)), "text-anchor": "middle", "dominant-baseline": "central" },
          pct.format(frac),
        ),
      );
    }
    a0 = a1;
  });
  svg.appendChild(marks);
  svg.appendChild(labels);
  if (donut) {
    svg.appendChild(s(doc, "text", { class: "selfp-donut-total", x: c, y: c - 4, "text-anchor": "middle" }, ctx.fmt(total)));
    svg.appendChild(s(doc, "text", { class: "selfp-donut-label", x: c, y: c + 18, "text-anchor": "middle" }, truncate(ser?.name && ser.name !== "Value" ? ser.name : "Total", 20)));
  }
  const legend = h(doc, "ul", { class: "selfp-legend selfp-legend-pie" });
  values.forEach((v, i) => {
    const b = h(
      doc,
      "button",
      { type: "button", class: "selfp-legend-item", "data-series": i, "aria-pressed": "true" },
      h(doc, "span", { class: `selfp-swatch ${color(i)}`, "aria-hidden": "true" }),
      h(doc, "span", { class: "selfp-legend-name" }, data.categories[i] ?? ""),
      h(doc, "span", { class: "selfp-legend-value" }, `${ctx.fmt(v)} · ${pct.format(total ? v / total : 0)}`),
    );
    legend.appendChild(h(doc, "li", undefined, b));
  });
  return { svg, legend };
}

function ariaLabel(spec: ChartSpec, data: ChartData): string {
  const kinds: Record<string, string> = {
    bar: spec.stacked ? "Stacked bar chart" : data.series.length > 1 ? "Grouped bar chart" : "Bar chart",
    hbar: spec.stacked ? "Stacked horizontal bar chart" : "Horizontal bar chart",
    line: "Line chart",
    area: spec.stacked ? "Stacked area chart" : "Area chart",
    pie: "Pie chart",
    donut: "Donut chart",
    scatter: "Scatter plot",
  };
  const what = kinds[spec.kind] ?? "Chart";
  return spec.title ? `${what}: ${spec.title}` : `${what} of ${data.series.map((s) => s.name).join(", ")}`;
}

function dataTable(doc: Document, spec: ChartSpec, data: ChartData, exact: (v: number) => string): HTMLElement {
  const head = h(doc, "tr", undefined, h(doc, "th", { scope: "col" }, data.header || (spec.kind === "scatter" ? "x" : "Category")));
  for (const s of data.series) head.appendChild(h(doc, "th", { scope: "col" }, s.name));
  const body = h(doc, "tbody");
  data.categories.forEach((c, i) => {
    const tr = h(doc, "tr", undefined, h(doc, "th", { scope: "row" }, c));
    for (const s of data.series) {
      const v = s.values[i];
      tr.appendChild(h(doc, "td", undefined, v === null || v === undefined ? "" : exact(v)));
    }
    body.appendChild(tr);
  });
  // The data for screen readers, hidden inside a clipped box: a table ignores `height: 1px`,
  // and a hidden table as tall as its rows made slides and pages think they had overflowed.
  return h(
    doc,
    "div",
    { class: "selfp-sr-only" },
    h(doc, "table", undefined, h(doc, "caption", undefined, spec.title ?? "Chart data"), h(doc, "thead", undefined, head), body),
  );
}

function seriesLegend(doc: Document, data: ChartData): HTMLElement {
  const ul = h(doc, "ul", { class: "selfp-legend" });
  data.series.forEach((s, i) => {
    ul.appendChild(
      h(
        doc,
        "li",
        undefined,
        h(
          doc,
          "button",
          { type: "button", class: "selfp-legend-item", "data-series": i, "aria-pressed": "true", title: "Show or hide this series" },
          h(doc, "span", { class: `selfp-swatch ${color(i)}`, "aria-hidden": "true" }),
          h(doc, "span", { class: "selfp-legend-name" }, s.name),
        ),
      ),
    );
  });
  return ul;
}

/** Legend buttons dim or restore their series (and pie slices). */
function wireLegend(figure: HTMLElement): void {
  figure.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    const btn = target?.closest?.("button.selfp-legend-item");
    if (!btn || !figure.contains(btn)) return;
    e.stopPropagation();
    const i = btn.getAttribute("data-series") ?? "";
    const on = btn.getAttribute("aria-pressed") !== "false";
    btn.setAttribute("aria-pressed", on ? "false" : "true");
    for (const el of Array.from(figure.querySelectorAll(`svg [data-series="${i}"]`))) el.classList.toggle("selfp-off", on);
  });
}

/** Builds the chart figure (or throws a `ChartError`-shaped message through the result). */
export function renderChart(doc: Document, text: string, palette: string): HTMLElement {
  const parsed = parseChart(text);
  if (!parsed.ok) return errorCard(doc, "Chart", parsed.error.message, text, parsed.error.line);
  return drawChart(doc, parsed.spec, parsed.data, palette);
}

/** A chart's settings with the defaults the `chart` block uses, for other plugins (a data view's chart). */
export function chartSpec(kind: ChartKind, more: Partial<ChartSpec> = {}): ChartSpec {
  return { kind, type: kind, stacked: false, legend: undefined, values: false, unit: "", prefix: "", ...more };
}

/**
 * Draws a chart of `data` as a figure: the SVG (bars, lines, areas or slices), a legend when
 * there are several series, and a hidden table of the numbers. The `chart` block and data
 * views' charts both draw through here; the figure needs a `selfp-chart` ancestor for its look.
 */
export function drawChart(doc: Document, spec: ChartSpec, data: ChartData, palette = "theme"): HTMLElement {
  const all = data.series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  const probe = niceTicks(Math.min(0, ...all), Math.max(0, ...all), 5, wholeData(data));
  const ctx: Ctx = {
    doc,
    spec,
    data,
    svg: s(doc, "svg"),
    w: W,
    id: `selfp-chart-${++chartCount}`,
    fmt: formatter(spec, probe.step),
    exact: exactFormatter(spec),
  };
  // Axis labels use the axis' own step.
  if (spec.kind !== "pie" && spec.kind !== "donut") {
    const t = yScale(ctx, spec.kind === "bar" || spec.kind === "hbar" || spec.kind === "area", 5);
    ctx.fmt = formatter(spec, t.step);
  }
  const pal = spec.palette ?? palette;
  const figure = h(doc, "figure", { class: `selfp-figure selfp-chart-figure selfp-pal-${pal} selfp-kind-${spec.kind}` });
  if (spec.title || spec.subtitle) {
    const header = h(doc, "figcaption", { class: "selfp-chart-head" });
    if (spec.title) header.appendChild(h(doc, "div", { class: "selfp-chart-title" }, spec.title));
    if (spec.subtitle) header.appendChild(h(doc, "div", { class: "selfp-chart-subtitle" }, spec.subtitle));
    figure.appendChild(header);
  }
  const multi = data.series.length > 1;
  const showLegend = spec.legend ?? (multi || spec.kind === "pie" || spec.kind === "donut");
  if (spec.kind === "pie" || spec.kind === "donut") {
    const { svg, legend } = renderPie(ctx, spec.kind === "donut");
    const row = h(doc, "div", { class: "selfp-pie-row" }, h(doc, "div", { class: "selfp-pie-wrap" }, svg));
    if (showLegend) row.appendChild(legend);
    figure.appendChild(row);
  } else {
    if (showLegend && multi) figure.appendChild(seriesLegend(doc, data));
    const draw = (): SVGElement =>
      spec.kind === "hbar"
        ? renderHBars(ctx)
        : spec.kind === "line" || spec.kind === "area"
          ? renderLines(ctx, spec.kind === "area")
          : spec.kind === "scatter"
            ? renderScatter(ctx)
            : renderBars(ctx);
    const plot = h(doc, "div", { class: "selfp-chart-plot" }, draw());
    figure.appendChild(plot);
    plots.set(figure, {
      plot,
      at: (w) => {
        if (Math.abs(w - ctx.w) < 12) return false;
        ctx.w = w;
        plot.replaceChildren(draw());
        // Series hidden from the legend stay hidden.
        for (const b of Array.from(figure.querySelectorAll('button.selfp-legend-item[aria-pressed="false"]')))
          for (const el of Array.from(plot.querySelectorAll(`[data-series="${b.getAttribute("data-series") ?? ""}"]`))) el.classList.add("selfp-off");
        return true;
      },
    });
  }
  if (spec.caption) figure.appendChild(h(doc, "div", { class: "selfp-chart-caption" }, spec.caption));
  figure.appendChild(dataTable(doc, spec, data, ctx.exact));
  wireLegend(figure);
  return figure;
}

/** The charts that can be drawn at another width. */
const plots = new WeakMap<HTMLElement, { plot: HTMLElement; at: (w: number) => boolean }>();

/**
 * Keeps a chart as wide as its place on the page, with its labels at one size: a picture made
 * larger or smaller would take its words with it. `drawn` runs after each new drawing. Call it
 * once the figure is in its element; a copy to keep (`data-self-static`) stays as drawn.
 */
export function fitChart(figure: HTMLElement, drawn?: () => void): () => void {
  const p = plots.get(figure);
  if (!p || figure.closest("[data-self-static]")) return () => undefined;
  const fit = (): void => {
    const px = p.plot.clientWidth;
    if (px > 0 && p.at(Math.min(1200, Math.max(260, Math.round(px / SCALE))))) drawn?.();
  };
  fit();
  const RO = (figure.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver;
  if (!RO) return () => undefined;
  const ro = new RO(fit);
  ro.observe(p.plot);
  return () => ro.disconnect();
}

export function createChartClient(settings: { palette?: unknown }): ClientPlugin {
  const palette = typeof settings.palette === "string" ? settings.palette : "theme";
  return {
    name: "chart",
    hydrate(element) {
      const doc = prepare(element, "chart");
      const text = sourceOf(element);
      const figure = renderChart(doc, text, palette);
      element.replaceChildren(figure);
      return fitChart(figure);
    },
  };
}
