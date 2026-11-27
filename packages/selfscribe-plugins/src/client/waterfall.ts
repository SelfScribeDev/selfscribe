/**
 * `waterfall`: where an amount starts, the steps up and down from it, and where it ends.
 *
 *   ```waterfall
 *   # From salary to take-home
 *   Salary: £4,200
 *   Income tax: -640
 *   National insurance: -310
 *   Pension: -210 | 5% of pay
 *   Bonus: +150
 *   = Take-home
 *   ```
 *
 * The first `Name: amount` is the start, a full bar from nought. Every amount after it is a
 * step: a fall (`-640`) or a rise (`+150`, or no sign), each floating from where the one before
 * ended. A line `= Name` is a total, a full bar at the sum so far; there can be several
 * (subtotals). `= Name: 3,190` also checks the sum, and says so when the two differ. `>` before
 * a name lights it, ` | ` adds a note under it, and a line `=> ` is a conclusion under the
 * picture. A `# Title` line first is a caption. A bare line `costs` says the amounts are
 * costs, so a fall is drawn as good news and a rise as bad.
 *
 * Without the plugin the block is its own text: a list of amounts that reads as a sum.
 *
 * The amount helpers here (`readAmount`, `sayAmount`) are shared by `funnel`, `through` and `arc`.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf } from "./tones.js";

/** How the writer writes amounts: a currency before, a unit after, `12k` style, decimals. */
export interface AmountStyle {
  pre: string;
  post: string;
  short: boolean;
  places: number;
}

export interface Amount extends AmountStyle {
  value: number;
  /** Whether the amount was written with a sign of its own. */
  signed: boolean;
}

const SHORT: Record<string, number> = { k: 1e3, K: 1e3, m: 1e6, M: 1e6, mn: 1e6, bn: 1e9, B: 1e9 };
const AMOUNT = /^([+\-−–]?)\s*([£$€¥₹]?)\s*([+\-−–]?)(\d[\d,]*(?:\.\d+)?|\.\d+)(?:(k|K|M|m|mn|bn|B)(?![A-Za-z]))?\s*([^\d|]{0,16})$/;

/** An amount as people write it: `4,200`, `-640`, `+£150`, `12k`, `2.5M`, `35%`, `3 kWh`. Null when it is not one. */
export function readAmount(text: string): Amount | null {
  const m = AMOUNT.exec(text.trim());
  if (!m) return null;
  const sign = m[1] || m[3] || "";
  const digits = (m[4] as string).replace(/,/g, "");
  const value = Number(digits) * (SHORT[m[5] ?? ""] ?? 1) * (/[-−–]/.test(sign) ? -1 : 1);
  if (!Number.isFinite(value)) return null;
  return { value: Number(value.toPrecision(12)), signed: sign !== "", pre: m[2] ?? "", post: (m[6] ?? "").trim(), short: !!m[5], places: m[5] ? 0 : (digits.split(".")[1] ?? "").length };
}

/** One style from all the amounts of a block: the first currency and unit seen, the most decimals. */
export function styleOf(amounts: AmountStyle[]): AmountStyle {
  return {
    pre: amounts.find((a) => a.pre)?.pre ?? "",
    post: amounts.find((a) => a.post)?.post ?? "",
    short: amounts.some((a) => a.short),
    places: Math.min(3, Math.max(0, ...amounts.map((a) => a.places))),
  };
}

const trim3 = (v: number): string => String(Number(v.toPrecision(3)));
const group = (v: number, places: number): string => {
  const [whole = "0", frac] = v.toFixed(places).split(".");
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${frac ? `.${frac}` : ""}`;
};

/** An amount in the writer's own style: `£3,190`, `−640`, `+150`, `1.8k`, `35%`. */
export function sayAmount(v: number, st: AmountStyle, signed = false): string {
  const a = Math.abs(v);
  const n = st.short ? (a >= 1e9 ? `${trim3(a / 1e9)}bn` : a >= 1e6 ? `${trim3(a / 1e6)}M` : a >= 1e3 ? `${trim3(a / 1e3)}k` : trim3(a)) : group(a, st.places);
  const sign = v < 0 && Number(n.replace(/[^\d.]/g, "")) !== 0 ? "−" : signed && v > 0 ? "+" : "";
  const post = !st.post ? "" : /^[%‰°]/.test(st.post) ? st.post : ` ${st.post}`;
  return `${sign}${st.pre}${n}${post}`;
}

export type WaterfallKind = "start" | "step" | "total";

export interface WaterfallRow {
  name: string;
  note: string;
  kind: WaterfallKind;
  /** The bar runs from `from` to `to`; a step's change is `to - from`. */
  from: number;
  to: number;
  lit: boolean;
  line: number;
}

export interface Waterfall {
  title: string;
  rows: WaterfallRow[];
  style: AmountStyle;
  lo: number;
  hi: number;
  verdict: string;
  /** The amounts are costs (a bare line `costs`): a fall is good news and a rise is bad. */
  costs?: boolean;
  problems: { line: number; message: string }[];
}

export function parseWaterfall(source: string): Waterfall {
  const out: Waterfall = { title: "", rows: [], style: styleOf([]), lo: 0, hi: 1, verdict: "", problems: [] };
  const seen: Amount[] = [];
  let run = 0;
  const totals: { row: WaterfallRow; said: Amount; text: string }[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (out.rows.length === 0 && !out.title) {
      const title = titleOf(t);
      if (title !== null) {
        out.title = title;
        continue;
      }
    }
    if (/^=>(\s|$)/.test(t)) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    // A bridge of costs: a fall is a saving (drawn as good) and a rise an overspend.
    if (/^(costs?|spending|lower is better)$/i.test(t)) {
      out.costs = true;
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [main = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const base = { note: note.join(" | "), lit, line };
    if (main.startsWith("=")) {
      const m = /^=\s*(.*?)\s*(?::\s*(.*))?$/.exec(main) as RegExpExecArray;
      const name = m[1] || "Total";
      if (out.rows.length === 0) {
        out.problems.push({ line, message: `a total needs a start above it: begin with a line such as  Salary: 4,200  ("${t}")` });
        continue;
      }
      const row: WaterfallRow = { ...base, name, kind: "total", from: 0, to: run };
      out.rows.push(row);
      if (m[2]) {
        const said = readAmount(m[2]);
        if (said) totals.push({ row, said, text: m[2] });
        else out.problems.push({ line, message: `"${m[2]}" is not an amount: write it as  = ${name}: 1,200` });
      }
      continue;
    }
    const m = /^(.*\S)\s*:\s*(\S.*)$/.exec(main);
    const amt = m ? readAmount(m[2] as string) : null;
    if (!m || !amt) {
      out.problems.push({ line, message: m ? `"${m[2]}" is not an amount: write it as 1,200, -300 or +45` : `write a step as  Name: -300  ("${t}" has no amount after a colon)` });
      continue;
    }
    seen.push(amt);
    const from = out.rows.length === 0 ? 0 : run;
    run = Number((from + amt.value).toPrecision(12));
    out.rows.push({ ...base, name: m[1] as string, kind: out.rows.length === 0 ? "start" : "step", from, to: run });
  }
  out.style = styleOf(seen);
  // A total written out must agree with the sum, to within its own rounding.
  for (const { row, said, text } of totals) {
    if (Math.abs(said.value - row.to) > 0.5 * 10 ** -said.places + 1e-9 * Math.abs(row.to)) {
      out.problems.push({ line: row.line, message: `"${row.name}" is written as ${text}, but the lines above it come to ${sayAmount(row.to, out.style)}` });
    }
  }
  out.problems.sort((a, b) => a.line - b.line);
  const ends = out.rows.flatMap((r) => [r.from, r.to]);
  out.lo = Math.min(0, ...ends);
  out.hi = Math.max(0, ...ends);
  if (out.hi === out.lo) out.hi = out.lo + 1;
  return out;
}

const pct = (f: number) => `${Number((f * 100).toFixed(2))}%`;

/** What a row says in words, for a reader who cannot see the bars. */
function sayRow(r: WaterfallRow, st: AmountStyle): string {
  const note = r.note ? `. ${r.note}` : "";
  if (r.kind === "start") return `${r.name}: starts at ${sayAmount(r.to, st)}${note}`;
  if (r.kind === "total") return `${r.name}: ${sayAmount(r.to, st)} in all${note}`;
  const d = r.to - r.from;
  return `${r.name}: ${d < 0 ? "down" : "up"} ${sayAmount(Math.abs(d), st)}, to ${sayAmount(r.to, st)}${note}`;
}

export function drawWaterfall(doc: Document, element: Element, w: Waterfall): void {
  element.textContent = "";
  if (w.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, w.title));
  if (w.rows.length) {
    const at = (v: number) => (v - w.lo) / (w.hi - w.lo);
    const first = w.rows[0] as WaterfallRow;
    const last = w.rows[w.rows.length - 1] as WaterfallRow;
    const label = w.title || `From ${first.name}, ${sayAmount(first.to, w.style)}, to ${sayAmount(last.to, w.style)}`;
    const list = h(doc, "div", { class: `selfp-wf-list${w.rows.some((r) => r.lit) ? " has-lit" : ""}${w.costs ? " is-costs" : ""}`, role: "list", "aria-label": label });
    w.rows.forEach((r, i) => {
      const d = r.to - r.from;
      const way = r.kind !== "step" ? "" : d < 0 ? " is-down" : " is-up";
      const row = h(doc, "div", { class: `selfp-wf-row is-${r.kind}${way}${r.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": sayRow(r, w.style) });
      const name = h(doc, "span", { class: "selfp-wf-name", "aria-hidden": "true" }, h(doc, "span", { class: "selfp-wf-label" }, r.name));
      if (r.note) name.appendChild(h(doc, "span", { class: "selfp-wf-note" }, r.note));
      const track = h(doc, "span", { class: "selfp-wf-track", "aria-hidden": "true" });
      if (w.lo < 0) track.appendChild(h(doc, "i", { class: "selfp-wf-zero", style: `left:${pct(at(0))}` }));
      // A thin line joins where one bar ends to where the next begins: half in this row, half in the next.
      if (i > 0) track.appendChild(h(doc, "i", { class: "selfp-wf-join is-in", style: `left:${pct(at(r.kind === "step" ? r.from : r.to))}` }));
      if (i < w.rows.length - 1) track.appendChild(h(doc, "i", { class: "selfp-wf-join is-out", style: `left:${pct(at(r.to))}` }));
      track.appendChild(h(doc, "i", { class: "selfp-wf-bar", style: `left:${pct(at(Math.min(r.from, r.to)))};width:${pct(Math.abs(at(r.to) - at(r.from)))}` }));
      const said = r.kind === "step" ? sayAmount(d, w.style, true) : sayAmount(r.to, w.style);
      row.append(name, track, h(doc, "span", { class: "selfp-wf-said", "aria-hidden": "true" }, said));
      list.appendChild(row);
    });
    element.appendChild(list);
  }
  if (w.verdict) element.appendChild(h(doc, "p", { class: "selfp-wf-verdict" }, w.verdict));
  if (w.problems.length) {
    const p = w.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${w.problems.length > 1 ? ` (${w.problems.length - 1} more)` : ""}`));
  }
}

export function createWaterfallClient(): ClientPlugin {
  return {
    name: "waterfall",
    hydrate(element) {
      const w = parseWaterfall(sourceOf(element));
      // No amount to start from: this is not a waterfall, and the text stays as it was written.
      if (w.rows.length === 0) return;
      const doc = prepare(element, "waterfall");
      element.setAttribute("contenteditable", "false");
      drawWaterfall(doc, element, w);
    },
  };
}
