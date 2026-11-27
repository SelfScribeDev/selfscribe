/**
 * `scale`: things placed along one measure, so their sizes can be seen against each other.
 *
 *   ```scale
 *   # How long things take
 *   Read from memory: 100 ns
 *   Read from an SSD: 150 us
 *   Round trip in a data centre: 0.5 ms
 *   > A disk seek: 10 ms
 *   Packet to another continent and back: 150 ms
 *   ```
 *
 * Each line is `What: amount`. Amounts in units of one kind are brought to one measure: times
 * (ns, us, ms, s, min, h, d, y), sizes (B, KB, MB, GB, TB), lengths (nm, um, mm, cm, m, km)
 * and weights (mg, g, kg, t); `3k`, `2M` and `1bn` are thousands, millions and billions. When
 * the largest is a thousand times the smallest, each step along the line is ten times the one
 * before (a line that says `log` or `linear` chooses). `>` before a name lights it. A `# Title`
 * line first is a caption.
 *
 * Without the plugin the block is its own text: a list of names and amounts.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

type Family = "time" | "size" | "length" | "weight";
const UNITS: Record<string, [Family, number]> = {
  ns: ["time", 1e-9], us: ["time", 1e-6], "µs": ["time", 1e-6], "μs": ["time", 1e-6], ms: ["time", 1e-3], s: ["time", 1], sec: ["time", 1],
  min: ["time", 60], h: ["time", 3600], hr: ["time", 3600], d: ["time", 86400], day: ["time", 86400], days: ["time", 86400],
  y: ["time", 31557600], yr: ["time", 31557600], year: ["time", 31557600], years: ["time", 31557600],
  B: ["size", 1], KB: ["size", 1e3], kB: ["size", 1e3], MB: ["size", 1e6], GB: ["size", 1e9], TB: ["size", 1e12], PB: ["size", 1e15],
  nm: ["length", 1e-9], um: ["length", 1e-6], "µm": ["length", 1e-6], mm: ["length", 1e-3], cm: ["length", 1e-2], m: ["length", 1], km: ["length", 1e3],
  mg: ["weight", 1e-6], g: ["weight", 1e-3], kg: ["weight", 1], t: ["weight", 1e3],
};
/** The units an amount is said in, smallest first. */
const SAY: Record<Family, [number, string][]> = {
  time: [[1e-9, "ns"], [1e-6, "µs"], [1e-3, "ms"], [1, "s"], [60, "min"], [3600, "h"], [86400, "d"], [31557600, "y"]],
  size: [[1, "B"], [1e3, "KB"], [1e6, "MB"], [1e9, "GB"], [1e12, "TB"], [1e15, "PB"]],
  length: [[1e-9, "nm"], [1e-6, "µm"], [1e-3, "mm"], [1, "m"], [1e3, "km"]],
  weight: [[1e-6, "mg"], [1e-3, "g"], [1, "kg"], [1e3, "t"]],
};
const MANY: Record<string, number> = { k: 1e3, M: 1e6, bn: 1e9 };

export interface ScaleRow {
  name: string;
  /** The amount as written. */
  said: string;
  value: number;
  lit: boolean;
  line: number;
}

export interface Scale {
  title: string;
  /** What the amounts are measured in: a family of units, or the unit as written (`users`, `£`, ``). */
  kind: string;
  log: boolean;
  rows: ScaleRow[];
  lo: number;
  hi: number;
  ticks: number[];
  problems: { line: number; message: string }[];
}

const trim = (v: number): string => String(Number(v.toPrecision(3)));

/** An amount in words: `150 µs`, `2.5 GB`, `3k users`. */
export function sayAmount(v: number, kind: string): string {
  const steps = SAY[kind as Family];
  if (steps) {
    if (v === 0) return "0";
    let best = steps[0] as [number, string];
    for (const st of steps) if (Math.abs(v) >= st[0] * 0.9995) best = st;
    return `${trim(v / best[0])} ${best[1]}`;
  }
  const a = Math.abs(v);
  const n = a >= 1e9 ? `${trim(v / 1e9)}bn` : a >= 1e6 ? `${trim(v / 1e6)}M` : a >= 1e4 ? `${trim(v / 1e3)}k` : trim(v);
  return /^[£$€]$/.test(kind) ? `${kind}${n}` : kind ? `${n} ${kind}` : n;
}

export function parseScale(source: string): Scale {
  const out: Scale = { title: "", kind: "", log: false, rows: [], lo: 0, hi: 1, ticks: [], problems: [] };
  let chosen: boolean | null = null;
  let kind: string | null = null;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (out.rows.length === 0) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
    }
    if (/^(log|linear)$/i.test(t)) {
      chosen = t.toLowerCase() === "log";
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*\S)\s*:\s+(\S.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    const am = m ? /^([£$€]?)(-?\d[\d,]*(?:\.\d+)?)\s*(k|M|bn)?(?![A-Za-zµμ])\s*(.*)$/.exec(m[2] as string) : null;
    if (!m || !am) {
      out.problems.push({ line, message: `write each line as  What: amount  ("${t}" has no amount after a colon)` });
      continue;
    }
    const unit = (am[4] ?? "").trim();
    const known = UNITS[unit];
    const mine = known ? known[0] : am[1] || unit;
    if (kind === null) kind = mine;
    if (mine !== kind) {
      out.problems.push({ line, message: `"${m[2]}" is not the same kind of amount as the ones before it` });
      continue;
    }
    const value = Number((Number((am[2] as string).replace(/,/g, "")) * (MANY[am[3] ?? ""] ?? 1) * (known ? known[1] : 1)).toPrecision(12));
    out.rows.push({ name: m[1] as string, said: m[2] as string, value, lit, line });
  }
  out.kind = kind ?? "";
  if (out.rows.length === 0) return out;
  const vals = out.rows.map((r) => r.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  out.log = min > 0 && (chosen ?? max / min >= 1000);
  if (out.log) {
    let a = Math.floor(Math.log10(min) + 1e-9);
    let b = Math.ceil(Math.log10(max) - 1e-9);
    if (b <= a) b = a + 1;
    // Many decades: a tick every thousandfold, on the units people say (µs, ms, s).
    const step = b - a > 6 ? 3 : b - a > 3 ? 2 : 1;
    if (step === 3) {
      a = Math.floor(a / 3) * 3;
      b = Math.ceil(b / 3) * 3;
    } else if ((b - a) % step) b += step - ((b - a) % step);
    out.lo = 10 ** a;
    out.hi = 10 ** b;
    for (let e = a; e <= b; e += step) out.ticks.push(10 ** e);
  } else {
    const top = Math.max(max, 0);
    const bottom = Math.min(min, 0);
    const span = top - bottom || 1;
    const rough = span / 4;
    const mag = 10 ** Math.floor(Math.log10(rough));
    const step = ([1, 2, 2.5, 5, 10].find((s) => s * mag >= rough) ?? 10) * mag;
    out.lo = Math.floor(bottom / step) * step;
    out.hi = Math.ceil(top / step) * step || step;
    for (let v = out.lo; v <= out.hi + step / 1e6; v += step) out.ticks.push(Number(v.toPrecision(12)));
  }
  return out;
}

/** Where an amount sits along the line, from 0 to 1. */
export function placeOn(sc: Scale, v: number): number {
  const f = sc.log ? (x: number) => Math.log10(x) : (x: number) => x;
  return Math.min(1, Math.max(0, (f(v) - f(sc.lo)) / (f(sc.hi) - f(sc.lo) || 1)));
}

const pct = (f: number) => `${Number((f * 100).toFixed(2))}%`;

export function drawScale(doc: Document, element: Element, sc: Scale): void {
  element.textContent = "";
  if (sc.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, sc.title));
  if (sc.rows.length) {
    const grid = h(doc, "div", { class: `selfp-sc-grid${sc.rows.some((r) => r.lit) ? " has-lit" : ""}`, role: "list", "aria-label": sc.title || "Amounts along one measure" });
    const axis = h(doc, "div", { class: "selfp-sc-axis", "aria-hidden": "true" });
    sc.ticks.forEach((t, i) => {
      const where = placeOn(sc, t);
      axis.appendChild(h(doc, "span", { class: `selfp-sc-tick${i === 0 ? " is-first" : i === sc.ticks.length - 1 ? " is-last" : ""}`, style: `left:${pct(where)}` }, sayAmount(t, sc.kind)));
    });
    grid.append(h(doc, "span"), axis, h(doc, "span"));
    const zero = sc.log ? 0 : placeOn(sc, 0);
    for (const r of sc.rows) {
      const at = placeOn(sc, r.value);
      const row = h(doc, "div", { class: `selfp-sc-row${r.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": `${r.name}: ${r.said}` });
      const track = h(doc, "div", { class: "selfp-sc-track", "aria-hidden": "true" });
      for (const t of sc.ticks) track.appendChild(h(doc, "i", { class: "selfp-sc-line", style: `left:${pct(placeOn(sc, t))}` }));
      track.appendChild(h(doc, "i", { class: "selfp-sc-bar", style: `left:${pct(Math.min(zero, at))};width:${pct(Math.abs(at - zero))}` }));
      track.appendChild(h(doc, "i", { class: "selfp-sc-dot", style: `left:${pct(at)}` }));
      row.append(h(doc, "span", { class: "selfp-sc-name", "aria-hidden": "true" }, r.name), track, h(doc, "span", { class: "selfp-sc-said", "aria-hidden": "true" }, r.said));
      grid.appendChild(row);
    }
    element.appendChild(grid);
    if (sc.log) element.appendChild(h(doc, "div", { class: "selfp-sc-foot" }, `Each step along the line is ${sc.ticks.length > 1 ? trim((sc.ticks[1] as number) / (sc.ticks[0] as number)) : "10"} times the one before.`));
  }
  if (sc.problems.length) {
    const first = sc.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${sc.problems.length > 1 ? ` (${sc.problems.length - 1} more)` : ""}`));
  }
}

export function createScaleClient(): ClientPlugin {
  return {
    name: "scale",
    hydrate(element) {
      const sc = parseScale(sourceOf(element));
      // Fewer than two amounts is nothing to compare: the text stays as it was written.
      if (sc.rows.length < 2 && sc.problems.length === 0) return;
      const doc = prepare(element, "scale");
      element.setAttribute("contenteditable", "false");
      drawScale(doc, element, sc);
    },
  };
}
