/**
 * `split`: one whole divided into named shares, drawn as a single bar with a legend.
 *
 *   ```split
 *   # Where the month's pay goes
 *   Rent: £900
 *   Food: £320
 *   > Travel: £140 | season ticket
 *   Bills: £180
 *   Savings: £400
 *   of £2,400
 *   ```
 *
 * Each line is `Name: amount`. The shares are worked out from the amounts; an amount written
 * `35%` is that much of the whole. A line `of 2400` states the whole, and what the shares do not
 * fill is drawn as what is left. Amounts are read as people write them (`1,200`, `12k`, `£40`,
 * `8 h`, `30 min`) and must be of one kind. ` | note` adds a small note; `>` before a name
 * lights it. A `# Title` line first is a caption.
 *
 * Every share, however small, keeps a sliver of the bar. Without the plugin the block is its
 * own text: a list of names and amounts.
 *
 * The amount reading here is also used by `budget`.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

type Family = "time" | "size" | "length" | "weight" | "energy";
const UNITS: Record<string, [Family, number]> = {};
const unit = (family: Family, factor: number, ...names: string[]) => names.forEach((n) => (UNITS[n] = [family, factor]));
unit("time", 1e-9, "ns");
unit("time", 1e-6, "us", "µs", "μs");
unit("time", 1e-3, "ms");
unit("time", 1, "s", "sec", "secs", "second", "seconds");
unit("time", 60, "min", "mins", "minute", "minutes");
unit("time", 3600, "h", "hr", "hrs", "hour", "hours");
unit("time", 86400, "d", "day", "days");
unit("time", 604800, "wk", "week", "weeks");
unit("time", 31557600, "y", "yr", "yrs", "year", "years");
unit("size", 1, "B", "byte", "bytes");
unit("size", 1e3, "KB", "kB");
unit("size", 1e6, "MB");
unit("size", 1e9, "GB");
unit("size", 1e12, "TB");
unit("size", 1024, "KiB");
unit("size", 1048576, "MiB");
unit("size", 1073741824, "GiB");
unit("length", 1e-3, "mm");
unit("length", 1e-2, "cm");
unit("length", 1, "m");
unit("length", 1e3, "km");
unit("weight", 1e-6, "mg");
unit("weight", 1e-3, "g");
unit("weight", 1, "kg");
unit("weight", 1e3, "t");
unit("weight", 0.45359237, "lb", "lbs");
unit("weight", 0.028349523, "oz");
unit("weight", 6.35029318, "st");
unit("energy", 1, "kcal", "Cal", "cal");
unit("energy", 1 / 4.184, "kJ");
const MULT: Record<string, number> = { "": 1, k: 1e3, K: 1e3, M: 1e6, bn: 1e9 };

/** An amount as read: its value in the base unit of its kind, and how it was written. */
export interface Amount {
  value: number;
  /** A family of units (`time`), a currency sign (`£`), `%`, a unit as written (`users`), or ``. */
  kind: string;
  /** How to say amounts like it: the unit as written, its size, a sign before, a `k` after. */
  unit: string;
  factor: number;
  pre: string;
  mult: string;
}

const NUM = String.raw`(\d[\d,]*(?:\.\d+)?|\.\d+)`;
const ONE = new RegExp(String.raw`^([-−]?)\s*([£$€¥]?)\s*([-−]?)${NUM}\s*(?:(k|K|M|bn)(?![A-Za-z]))?\s*(.*)$`);

/** Reads `1,200`, `12k`, `-£300`, `35%`, `150 ms`, `1 h 30 min`, `23 kg`. Null when it is not an amount. */
export function readAmount(text: string): Amount | null {
  const t = text.trim();
  // Several parts of one family, as `1 h 30 min` or `2 st 4 lb`: added up, said in the first one's unit.
  const parts = /^(?:\d[\d,.]*\s*[A-Za-zµμ]+\s*){2,}$/.test(t) ? [...t.matchAll(/(\d[\d,.]*)\s*([A-Za-zµμ]+)/g)] : [];
  if (parts.length > 1 && parts.every((p) => UNITS[p[2] as string]?.[0] === UNITS[parts[0]?.[2] as string]?.[0] && UNITS[p[2] as string])) {
    const [family, factor] = UNITS[parts[0]?.[2] as string] as [Family, number];
    const value = parts.reduce((sum, p) => sum + Number((p[1] as string).replace(/,/g, "")) * (UNITS[p[2] as string] as [Family, number])[1], 0);
    return { value, kind: family, unit: parts[0]?.[2] as string, factor, pre: "", mult: "" };
  }
  const m = ONE.exec(t);
  if (!m) return null;
  const neg = (m[1] || m[3]) ? -1 : 1;
  const n = Number((m[4] as string).replace(/,/g, "")) * neg;
  const mult = m[5] ?? "";
  const rest = (m[6] ?? "").trim();
  const known = UNITS[rest];
  if (rest === "%") return { value: n, kind: "%", unit: "%", factor: 1, pre: "", mult: "" };
  if (m[2]) return rest ? null : { value: n * (MULT[mult] ?? 1), kind: m[2], unit: "", factor: 1, pre: m[2], mult };
  if (known) return { value: n * (MULT[mult] ?? 1) * known[1], kind: known[0], unit: rest, factor: known[1], pre: "", mult };
  // Any other word after the number is a unit of its own: `users`, `EUR`, `points`.
  if (rest && !/^[A-Za-z€£$¥][\w/.€£$¥ -]{0,15}$/.test(rest)) return null;
  return { value: n * (MULT[mult] ?? 1), kind: rest.toLowerCase(), unit: rest, factor: 1, pre: "", mult };
}

const group = (s: string): string => s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** A number as people write it: `2,060`, `1.5`, `0.25`, money to the penny when it has pence. */
export function sayNumber(v: number, money = false): string {
  const a = Math.abs(v);
  const r = money && a % 1 > 0.004 ? a.toFixed(2) : String(a >= 100 ? Math.round(a) : a >= 1 ? Number(a.toFixed(2)) : Number(a.toPrecision(2)));
  const [i = "", d] = r.split(".");
  return `${v < 0 ? "-" : ""}${group(i)}${d ? `.${d}` : ""}`;
}

/** The units an amount may be said in when its own is too big or too small, smallest first. */
const LADDER: Record<string, [number, string][]> = {
  time: [[1e-9, "ns"], [1e-6, "µs"], [1e-3, "ms"], [1, "s"], [60, "min"], [3600, "h"], [86400, "d"]],
  size: [[1, "B"], [1e3, "KB"], [1e6, "MB"], [1e9, "GB"], [1e12, "TB"]],
  length: [[1e-3, "mm"], [1e-2, "cm"], [1, "m"], [1e3, "km"]],
  weight: [[1e-6, "mg"], [1e-3, "g"], [1, "kg"], [1e3, "t"]],
};

/** An amount in the words and unit of another, as `35 ms`, `£1,200`, `12.5k`. */
export function sayLike(v: number, a: Amount): string {
  const n = v / a.factor / (MULT[a.mult] ?? 1);
  const ladder = LADDER[a.kind];
  if (ladder && v !== 0 && (Math.abs(n) < 1 || Math.abs(n) >= 1000)) {
    // Out of its own unit's comfortable range: `0.05 s` is said `50 ms`.
    let best = ladder[0] as [number, string];
    for (const st of ladder) if (Math.abs(v) >= st[0] * 0.9995) best = st;
    return `${sayNumber(v / best[0])} ${best[1]}`;
  }
  if (a.pre) return `${n < 0 ? "-" : ""}${a.pre}${sayNumber(Math.abs(n), !a.mult)}${a.mult}`;
  const said = `${sayNumber(n)}${a.mult}`;
  return a.unit === "%" ? `${said}%` : a.unit ? `${said} ${a.unit}` : said;
}

/** A share of a whole: `37.5%`, `4%`, `<0.1%`. */
export function sayShare(f: number): string {
  const p = f * 100;
  if (p > 0 && p < 0.1) return "<0.1%";
  return `${p < 10 ? Number(p.toFixed(1)) : Math.round(p)}%`;
}

export interface SplitShare {
  name: string;
  note: string;
  /** The amount as written. */
  said: string;
  value: number;
  lit: boolean;
  line: number;
}

export interface Split {
  title: string;
  shares: SplitShare[];
  /** The whole: the one stated, or what the shares add up to. */
  total: number;
  stated: boolean;
  /** What the shares leave of a stated whole. */
  rest: number;
  /** How amounts are said, after the first one read. */
  like: Amount | null;
  problems: { line: number; message: string }[];
}

/**
 * Brings amounts read from several lines to one kind: a bare number takes the kind of the
 * others (`of 2400` among `£900` and `£320`), and one of another kind is a problem. Percentages
 * are left as they are. Returns the amount to say the others like, or null.
 */
export function oneKind<T extends { a: Amount; line: number; said: string }>(items: T[], problems: { line: number; message: string }[]): { kept: T[]; like: Amount | null } {
  const like = items.find((x) => x.a.kind !== "" && x.a.kind !== "%")?.a ?? items.find((x) => x.a.kind !== "%")?.a ?? null;
  const kept = items.filter((x) => {
    if (x.a.kind === "%" || !like || x.a.kind === like.kind) return true;
    if (x.a.kind === "" && !x.a.unit) {
      x.a = { ...like, value: x.a.value * like.factor };
      return true;
    }
    problems.push({ line: x.line, message: `"${x.said}" is not the same kind of amount as the others` });
    return false;
  });
  return { kept, like };
}

export function parseSplit(source: string): Split {
  const out: Split = { title: "", shares: [], total: 0, stated: false, rest: 0, like: null, problems: [] };
  const read: { a: Amount; line: number; said: string; share: SplitShare | null }[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = out.shares.length === 0 && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    const of = /^(?:of|out of|total:?)\s+(.+)$/i.exec(t);
    if (of) {
      const a = readAmount(of[1] as string);
      if (a && a.kind !== "%" && a.value > 0 && !read.some((x) => !x.share)) read.push({ a, line, said: of[1] as string, share: null });
      else out.problems.push({ line, message: a && a.kind !== "%" && a.value > 0 ? "the whole is stated twice: keep one  of  line" : `write the whole as an amount, as  of 2400  ("${of[1]}" is not one)` });
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s+(\S.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    const [said = "", ...note] = m ? cellsOf(m[2] as string) : [];
    const a = m ? readAmount(said) : null;
    if (!m || !a) {
      out.problems.push({ line, message: `write each share as  Name: amount  ("${t}" has no amount after a colon)` });
      continue;
    }
    if (a.value < 0) {
      out.problems.push({ line, message: `"${said}" is below nought, and a share cannot be` });
      continue;
    }
    read.push({ a, line, said, share: { name: m[1] as string, note: note.join(" | "), said, value: a.value, lit, line } });
  }
  const { kept, like } = oneKind(read, out.problems);
  out.like = like ?? (kept.length ? { value: 0, kind: "%", unit: "%", factor: 1, pre: "", mult: "" } : null);
  const whole = kept.find((x) => !x.share) ?? null;
  const parts = kept.filter((x) => x.share);
  const P = parts.reduce((s, x) => s + (x.a.kind === "%" ? x.a.value : 0), 0);
  const S = parts.reduce((s, x) => s + (x.a.kind === "%" ? 0 : x.a.value), 0);
  const pcts = parts.length > 0 && P > 0;
  // The whole: stated; or, when some shares are percentages, what makes them right; or the sum.
  let total = whole ? whole.a.value : !pcts ? S : S === 0 ? 100 : P < 100 ? S / (1 - P / 100) : S;
  if (pcts && !whole && S > 0 && P >= 100) out.problems.push({ line: parts.find((x) => x.a.kind === "%")?.line ?? 1, message: `the percentages add up to ${Number(P.toFixed(2))}%, which leaves nothing for the rest` });
  out.shares = parts.map((x) => ({ ...(x.share as SplitShare), value: x.a.kind === "%" ? (x.a.value * total) / 100 : x.a.value }));
  const sum = out.shares.reduce((s, x) => s + x.value, 0);
  if (sum > total * 1.000001) {
    if (whole) out.problems.push({ line: whole.line, message: `the shares add up to ${sayLike(sum, out.like as Amount)}, more than the whole of ${sayLike(total, out.like as Amount)}` });
    else if (S === 0) out.problems.push({ line: parts[0]?.line ?? 1, message: `the percentages add up to ${Number(P.toFixed(2))}%, more than the whole` });
    total = sum;
  }
  out.total = total;
  out.stated = whole !== null || (pcts && S === 0);
  out.rest = Math.max(0, total - sum);
  if (out.rest < total * 1e-9) out.rest = 0;
  return out;
}

export function drawSplit(doc: Document, element: Element, sp: Split): void {
  element.textContent = "";
  if (sp.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, sp.title));
  const like = sp.like as Amount;
  const lit = sp.shares.some((x) => x.lit);
  const share = (v: number) => (sp.total > 0 ? v / sp.total : 0);
  const words = sp.shares.map((x) => `${x.name}: ${x.said}, ${sayShare(share(x.value))}`);
  if (sp.rest) words.push(`left: ${sayLike(sp.rest, like)}, ${sayShare(share(sp.rest))}`);
  const bar = h(doc, "div", { class: `selfp-sp-bar${lit ? " has-lit" : ""}`, role: "img", "aria-label": `${sp.title || "A whole in shares"}. ${words.join("; ")}` });
  sp.shares.forEach((x, i) => {
    if (x.value > 0) bar.appendChild(h(doc, "i", { class: `selfp-sp-seg${x.lit ? " is-lit" : ""}`, style: `flex:${Number(x.value.toPrecision(6))} 1 0px;--sp-c:${tone(i)}`, title: `${x.name}: ${x.said}` }));
  });
  if (sp.rest) bar.appendChild(h(doc, "i", { class: "selfp-sp-seg is-rest", style: `flex:${Number(sp.rest.toPrecision(6))} 1 0px`, title: "left" }));
  element.appendChild(bar);
  const legend = h(doc, "div", { class: `selfp-sp-legend${lit ? " has-lit" : ""}`, role: "list", "aria-label": "Shares" });
  const row = (name: string, said: string, of: string, cls: string, c: string, note = "", label = `${name}: ${said}, ${of}`) => {
    const item = h(doc, "div", { class: `selfp-sp-item${cls}`, role: "listitem", style: c ? `--sp-c:${c}` : undefined, "aria-label": label });
    const who = h(doc, "span", { class: "selfp-sp-name", "aria-hidden": "true" }, name);
    if (note) who.appendChild(h(doc, "span", { class: "selfp-sp-note" }, note));
    item.append(h(doc, "i", { class: "selfp-sp-swatch", "aria-hidden": "true" }), who, h(doc, "span", { class: "selfp-sp-said", "aria-hidden": "true" }, said), h(doc, "span", { class: "selfp-sp-pct", "aria-hidden": "true" }, of));
    legend.appendChild(item);
  };
  sp.shares.forEach((x, i) => row(x.name, x.said, sayShare(share(x.value)), x.lit ? " is-lit" : "", tone(i), x.note));
  if (sp.rest) row("left", sayLike(sp.rest, like), sayShare(share(sp.rest)), " is-rest", "");
  row(sp.stated ? "The whole" : "Together", sayLike(sp.total, like), "100%", " is-total", "", "", `${sp.stated ? "The whole" : "Together"}: ${sayLike(sp.total, like)}`);
  element.appendChild(legend);
  if (sp.problems.length) {
    const first = sp.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${sp.problems.length > 1 ? ` (${sp.problems.length - 1} more)` : ""}`));
  }
}

export function createSplitClient(): ClientPlugin {
  return {
    name: "split",
    hydrate(element) {
      const sp = parseSplit(sourceOf(element));
      // One amount on its own, with no whole, divides nothing: the text stays as it was written.
      if (sp.shares.length === 0 || (sp.shares.length === 1 && !sp.stated && sp.problems.length === 0)) return;
      const doc = prepare(element, "split");
      element.setAttribute("contenteditable", "false");
      drawSplit(doc, element, sp);
    },
  };
}
