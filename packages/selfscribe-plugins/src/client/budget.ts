/**
 * `budget`: parts that add up against a limit. A time budget for a page load, a day's
 * calories, the weight allowed in a suitcase, the money for a project.
 *
 *   ```budget
 *   # Loading the page on a phone
 *   limit: 1 s
 *   DNS lookup: 60 ms
 *   Connect and TLS: 180 ms
 *   > Server: 320 ms
 *   Download: 240 ms
 *   Render: 150 ms
 *   ```
 *
 * The first line (after a `# Title`) is the limit: `limit: 1 s`, or `of 1 s`. Every line after
 * it is `Part: amount`, read as people write amounts (`150 ms`, `1.2 s`, `23 kg`, `£1,200`,
 * `450 kcal`); `20%` is that much of the limit. The parts are laid end to end along one track as
 * wide as the limit, and what they leave is labelled as left. When they come to more than the
 * limit, the track grows past a clear limit mark, and what is over is struck through in red
 * and said. ` | note` adds a small note; `>` before a name lights it.
 *
 * Without the plugin the block is its own text: a limit and a list of what uses it.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { type Amount, oneKind, readAmount, sayLike, sayShare } from "./split.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export interface BudgetPart {
  name: string;
  note: string;
  /** The amount as written. */
  said: string;
  value: number;
  lit: boolean;
  line: number;
}

export interface Budget {
  title: string;
  /** In the base unit of the amounts' kind (seconds, bytes, kilograms), or null when none was given. */
  limit: number | null;
  parts: BudgetPart[];
  used: number;
  left: number;
  over: number;
  /** How amounts are said: like the limit, or else like the first part. */
  like: Amount | null;
  problems: { line: number; message: string }[];
}

export function parseBudget(source: string): Budget {
  const out: Budget = { title: "", limit: null, parts: [], used: 0, left: 0, over: 0, like: null, problems: [] };
  const read: { a: Amount; line: number; said: string; part: BudgetPart | null }[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = read.length === 0 && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    const lim = /^(?:limit|of|budget|allowance|max|maximum|cap)\s*:?\s+(.+)$/i.exec(t);
    if (lim) {
      const a = readAmount(lim[1] as string);
      if (!a || a.kind === "%" || a.value <= 0) out.problems.push({ line, message: `write the limit as an amount, as  limit: 200 ms  ("${lim[1]}" is not one)` });
      else if (read.some((x) => !x.part)) out.problems.push({ line, message: "the limit is given twice: keep one  limit:  line" });
      else read.unshift({ a, line, said: lim[1] as string, part: null });
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s+(\S.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    const [said = "", ...note] = m ? cellsOf(m[2] as string) : [];
    const a = m ? readAmount(said) : null;
    if (!m || !a) {
      out.problems.push({ line, message: `write each part as  Part: amount  ("${t}" has no amount after a colon)` });
      continue;
    }
    if (a.value < 0) {
      out.problems.push({ line, message: `"${said}" is below nought: write what the part uses` });
      continue;
    }
    read.push({ a, line, said, part: { name: m[1] as string, note: note.join(" | "), said, value: a.value, lit, line } });
  }
  const { kept, like } = oneKind(read, out.problems);
  const limit = kept.find((x) => !x.part) ?? null;
  out.limit = limit ? limit.a.value : null;
  out.like = like;
  for (const x of kept) {
    if (!x.part) continue;
    if (x.a.kind === "%" && out.limit === null) {
      out.problems.push({ line: x.line, message: `"${x.said}" is a share of the limit, and there is no limit: write one first, as  limit: 200 ms` });
      continue;
    }
    out.parts.push({ ...x.part, value: x.a.kind === "%" ? (x.a.value * (out.limit as number)) / 100 : x.a.value });
  }
  if (out.limit === null && out.parts.length) out.problems.unshift({ line: out.parts[0]?.line ?? 1, message: "there is no limit: write one first, as  limit: 200 ms" });
  out.like ??= out.parts.length ? { value: 0, kind: "", unit: "", factor: 1, pre: "", mult: "" } : null;
  out.used = out.parts.reduce((s, p) => s + p.value, 0);
  const cap = out.limit ?? out.used;
  // Sums of decimals (0.1 + 0.2) are not quite exact: a hair either way is on the limit.
  const diff = Math.abs(out.used - cap) < cap * 1e-9 ? 0 : out.used - cap;
  out.left = Math.max(0, -diff);
  out.over = Math.max(0, diff);
  return out;
}

const pct = (f: number): string => `${Number((f * 100).toFixed(3))}%`;
const flex = (v: number): string => `flex:${Number(v.toPrecision(6))} 1 0px`;

export function drawBudget(doc: Document, element: Element, b: Budget): void {
  element.textContent = "";
  if (b.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, b.title));
  const like = b.like as Amount;
  const say = (v: number) => sayLike(v, like);
  const cap = b.limit ?? b.used;
  const lit = b.parts.some((p) => p.lit);
  const state = b.limit === null ? `${say(b.used)} in all` : b.over ? `${say(b.used)} against a limit of ${say(b.limit)}, over by ${say(b.over)}` : `${say(b.used)} of a limit of ${say(b.limit)}, ${say(b.left)} left`;
  const box = h(doc, "div", { class: `selfp-bu-box${b.over ? " is-over" : ""}` });
  // The whole track is as wide as the limit, or as what is used when that is more.
  const span = Math.max(cap, b.used) || 1;
  const at = cap / span;
  if (b.limit !== null) {
    const head = h(doc, "div", { class: "selfp-bu-head", "aria-hidden": "true" });
    head.appendChild(h(doc, "span", { class: `selfp-bu-limit${at < 0.3 ? " is-after" : ""}`, style: at < 0.3 ? `left:${pct(at)}` : `right:${pct(1 - at)}` }, `limit ${say(b.limit)}`));
    box.appendChild(head);
  }
  const track = h(doc, "div", { class: `selfp-bu-track${lit ? " has-lit" : ""}`, role: "img", "aria-label": `${b.title || "Budget"}: ${state}. ${b.parts.map((p) => `${p.name} ${p.said}`).join("; ")}` });
  const fill = h(doc, "span", { class: "selfp-bu-fill" });
  b.parts.forEach((p, i) => {
    if (p.value > 0) fill.appendChild(h(doc, "i", { class: `selfp-bu-seg${p.lit ? " is-lit" : ""}`, style: `${flex(p.value)};--bu-c:${tone(i)}`, title: `${p.name}: ${p.said}` }));
  });
  if (b.left > 0) fill.appendChild(h(doc, "i", { class: "selfp-bu-seg is-left", style: flex(b.left) }, b.left / span >= 0.12 ? "left" : ""));
  if (b.over > 0) fill.appendChild(h(doc, "i", { class: "selfp-bu-over", style: `left:${pct(at)}` }));
  track.appendChild(fill);
  if (b.limit !== null) track.appendChild(h(doc, "i", { class: `selfp-bu-mark${at >= 1 ? " is-end" : ""}`, style: `left:${pct(at)}` }));
  box.appendChild(track);
  const foot = h(doc, "div", { class: "selfp-bu-foot" });
  foot.appendChild(h(doc, "span", { class: "selfp-bu-used" }, b.limit === null ? `${say(b.used)} in all` : `${say(b.used)} of ${say(b.limit)}`));
  if (b.limit !== null) foot.appendChild(h(doc, "span", { class: b.over ? "selfp-bu-overby" : "selfp-bu-leftby" }, b.over ? `over by ${say(b.over)}` : b.left ? `${say(b.left)} left` : "exactly on the limit"));
  box.appendChild(foot);
  element.appendChild(box);

  const legend = h(doc, "div", { class: `selfp-bu-legend${lit ? " has-lit" : ""}`, role: "list", "aria-label": b.limit === null ? "Parts" : "Parts, each with its share of the limit" });
  const row = (name: string, said: string, of: string, cls: string, c: string, note: string, label: string) => {
    const item = h(doc, "div", { class: `selfp-bu-item${cls}`, role: "listitem", style: c ? `--bu-c:${c}` : undefined, "aria-label": label });
    const who = h(doc, "span", { class: "selfp-bu-name", "aria-hidden": "true" }, name);
    if (note) who.appendChild(h(doc, "span", { class: "selfp-bu-note" }, note));
    item.append(h(doc, "i", { class: "selfp-bu-swatch", "aria-hidden": "true" }), who, h(doc, "span", { class: "selfp-bu-said", "aria-hidden": "true" }, said), h(doc, "span", { class: "selfp-bu-pct", "aria-hidden": "true" }, of));
    legend.appendChild(item);
  };
  const share = (v: number) => (b.limit ? sayShare(v / b.limit) : "");
  b.parts.forEach((p, i) => row(p.name, p.said, share(p.value), p.lit ? " is-lit" : "", tone(i), p.note, `${p.name}: ${p.said}${b.limit ? `, ${share(p.value)} of the limit` : ""}`));
  row("Together", say(b.used), share(b.used), ` is-total${b.over ? " is-over" : ""}`, "", "", `Together: ${state}`);
  element.appendChild(legend);
  if (b.problems.length) {
    const first = b.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${b.problems.length > 1 ? ` (${b.problems.length - 1} more)` : ""}`));
  }
}

export function createBudgetClient(): ClientPlugin {
  return {
    name: "budget",
    hydrate(element) {
      const b = parseBudget(sourceOf(element));
      // Nothing that uses a limit: the text stays as it was written.
      if (b.parts.length === 0 || (b.limit === null && b.parts.length < 2)) return;
      const doc = prepare(element, "budget");
      element.setAttribute("contenteditable", "false");
      drawBudget(doc, element, b);
    },
  };
}
