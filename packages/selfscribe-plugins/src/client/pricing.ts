/**
 * `pricing`: plans side by side, each a card with its price, who it is for and what it includes.
 *
 *   ```pricing
 *   # Plans for Harbour Books
 *   | Starter | *Team | Company
 *   Price: Free | £8 a user a month | Talk to us
 *   For: one person | a team of up to 50 | everyone
 *   Projects: 3 | unlimited | unlimited
 *   Storage: 1 GB | 50 GB | as much as you need
 *   Single sign-on: no | no | yes
 *   Priority support: no | yes | yes
 *   => Every plan starts with a month free.
 *   ```
 *
 * The first line names the plans, each after a bar; `*` before one marks the plan recommended,
 * which is raised and carries a ribbon (a line `label: Most popular` changes its word). A
 * `Price:` row is drawn large in each card's head, the amount large and the words after it
 * small; a `For:` row (or `Best for:`, `Who:`) goes under the plan's name. Every other row is a
 * feature, one cell a plan: `yes` and `no` become a tick and a quiet dash, anything else is
 * shown as written. `>` before a feature lights it. A line that starts `=>` is a note under the
 * cards. A `# Title` line first is a caption.
 *
 * On a phone the cards stack, the recommended one first. Without the plugin the block is its
 * own text: a list of what each plan costs and includes.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { readAmount } from "./split.js";
import { linesOf, titleOf } from "./tones.js";

export type PricingMark = "yes" | "no" | null;
export interface PricingCell { text: string; mark: PricingMark }
export interface PricingRow { feature: string; cells: PricingCell[]; lit: boolean; line: number }
export interface Pricing {
  title: string;
  plans: string[];
  /** Which plan is recommended, or -1. */
  pick: number;
  label: string;
  prices: string[];
  fors: string[];
  rows: PricingRow[];
  note: string;
  problems: { line: number; message: string }[];
}

const PRICE = /^(price|prices|cost|costs|fee|fees)$/i;
const FOR = /^(for|best for|who|who for|who it is for|who it's for|ideal for)$/i;
const split = (text: string): string[] => text.split(/\s*\|\s*/).map((c) => c.trim());

export function readCell(raw: string): PricingCell {
  if (/^(yes|included|✓|✔)$/i.test(raw)) return { text: "", mark: "yes" };
  if (/^(no|[-–—]|✗|✕)$/i.test(raw)) return { text: "", mark: "no" };
  return { text: raw, mark: null };
}

/** `£8 a user a month` as the amount to draw large and the words around it to draw small. */
export function splitPrice(text: string): { lead: string; amount: string; rest: string } {
  const m = /^((?:[Ff]rom|[Oo]nly|[Jj]ust|[Nn]ow)\s+)?([-−]?[£$€¥]?\s?\d(?:[\d,]*\d)?(?:\.\d+)?(?:k|K|M|bn)?)(?![\d.])\s*(.*)$/.exec(text.trim());
  if (!m || !readAmount(m[2] as string)) return { lead: "", amount: "", rest: text.trim() };
  return { lead: (m[1] ?? "").trim(), amount: m[2] as string, rest: m[3] as string };
}

export function parsePricing(source: string): Pricing {
  const out: Pricing = { title: "", plans: [], pick: -1, label: "Recommended", prices: [], fors: [], rows: [], note: "", problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.plans.length) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
      // The plans: `| Starter | *Team`, or `Starter | *Team` with no colon.
      if (t.startsWith("|") || (t.includes("|") && !t.includes(":"))) {
        out.plans = split(t.replace(/^\|\s*/, "").replace(/\s*\|$/, "")).map((p, i) => {
          if (!p.startsWith("*")) return p;
          if (out.pick < 0) out.pick = i;
          return p.replace(/^\*\s*/, "");
        });
        continue;
      }
      out.problems.push({ line, message: "name the plans first, each after a bar:  | Starter | *Team | Company" });
      continue;
    }
    if (t.startsWith("=>")) {
      out.note = t.replace(/^=>\s*/, "");
      continue;
    }
    const label = /^label\s*:\s*([^|]+)$/i.exec(t);
    if (label) {
      out.label = (label[1] as string).trim();
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s*(.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    if (!m) {
      out.problems.push({ line, message: `write a row as  Feature: Starter's | Team's | Company's  ("${t}" has no colon)` });
      continue;
    }
    const name = m[1] as string;
    const cells = (m[2] as string) ? split(m[2] as string) : [];
    const n = out.plans.length;
    if (cells.length !== n) out.problems.push({ line, message: `"${name}" has ${cells.length} ${cells.length === 1 ? "value" : "values"} for ${n} ${n === 1 ? "plan" : "plans"}: give one for each plan, in order` });
    const fit = out.plans.map((_, i) => cells[i] ?? "");
    if (PRICE.test(name)) out.prices = fit;
    else if (FOR.test(name)) out.fors = fit;
    else out.rows.push({ feature: name, cells: fit.map(readCell), lit, line });
  }
  return out;
}

function say(p: Pricing, i: number): string {
  const price = p.prices[i] ?? "";
  const who = p.fors[i] ?? "";
  return [p.plans[i], i === p.pick ? p.label.toLowerCase() : "", price, who ? `for ${who.replace(/^for\s+/i, "")}` : ""].filter(Boolean).join(", ");
}

export function drawPricing(doc: Document, element: Element, p: Pricing): void {
  element.textContent = "";
  if (p.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, p.title));
  const n = p.plans.length;
  const grid = h(doc, "div", { class: `selfp-pp-grid${p.pick >= 0 ? " has-pick" : ""}`, role: "list", style: `--pp-rows:${3 + p.rows.length};--pp-n:${n}`, "aria-label": p.title || `${n} ${n === 1 ? "plan" : "plans"}` });
  p.plans.forEach((plan, i) => {
    const card = h(doc, "div", { class: `selfp-pp-plan${i === p.pick ? " is-pick" : ""}`, role: "listitem", "aria-label": say(p, i) });
    if (i === p.pick) card.appendChild(h(doc, "div", { class: "selfp-pp-ribbon", "aria-hidden": "true" }, p.label));
    card.appendChild(h(doc, "div", { class: "selfp-pp-name", "aria-hidden": "true" }, plan));
    card.appendChild(h(doc, "div", { class: "selfp-pp-for", "aria-hidden": "true" }, p.fors[i] ?? ""));
    const price = h(doc, "div", { class: "selfp-pp-price", "aria-hidden": "true" });
    const { lead, amount, rest } = splitPrice(p.prices[i] ?? "");
    if (amount) {
      if (lead) price.appendChild(h(doc, "span", { class: "selfp-pp-small" }, `${lead} `));
      price.appendChild(h(doc, "span", { class: "selfp-pp-amount" }, amount));
      if (rest) price.appendChild(h(doc, "span", { class: "selfp-pp-small" }, /^[,./;]/.test(rest) ? rest : ` ${rest}`));
    } else if (rest) {
      price.appendChild(h(doc, "span", { class: `selfp-pp-amount${rest.length > 6 ? " is-words" : ""}` }, rest));
    }
    card.appendChild(price);
    const list = h(doc, "ul", { class: "selfp-pp-feats", "aria-label": `What ${plan} includes` });
    for (const r of p.rows) {
      const c = r.cells[i] as PricingCell;
      const li = h(doc, "li", { class: [c.mark ? `is-${c.mark}` : "", r.lit ? "is-lit" : ""].filter(Boolean).join(" ") || undefined });
      li.appendChild(h(doc, "span", { class: "selfp-pp-feat" }, r.feature));
      if (c.mark) li.appendChild(h(doc, "span", { class: "selfp-pp-mark", role: "img", "aria-label": c.mark === "yes" ? "included" : "not included" }));
      else li.appendChild(h(doc, "span", { class: "selfp-pp-val" }, c.text));
      list.appendChild(li);
    }
    card.appendChild(list);
    grid.appendChild(card);
  });
  element.appendChild(grid);
  if (p.note) element.appendChild(h(doc, "p", { class: "selfp-pp-note" }, p.note));
  if (p.problems.length) {
    const first = p.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${p.problems.length > 1 ? ` (${p.problems.length - 1} more)` : ""}`));
  }
}

export function createPricingClient(): ClientPlugin {
  return {
    name: "pricing",
    hydrate(element) {
      const p = parsePricing(sourceOf(element));
      // No plans named, or nothing said about them: not a price list, and the text stays as it was.
      if (p.plans.length === 0 || (p.rows.length === 0 && !p.prices.length)) return;
      const doc = prepare(element, "pricing");
      element.setAttribute("contenteditable", "false");
      drawPricing(doc, element, p);
    },
  };
}
