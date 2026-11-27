/**
 * `ledger`: double-entry bookkeeping as T-accounts. Each entry puts the same amount on the
 * debit side of one account and the credit side of another; the block draws every account as
 * a T, debits on the left and credits on the right, and checks that the whole balances.
 *
 *   ```ledger
 *   # The bakery's first week
 *   Owner puts in cash: Cash 5,000 / Capital 5,000
 *   Buy an oven: Equipment 2,400 / Cash 2,400
 *   Buy flour on credit: Stock 300 / Suppliers 300
 *   > Sell bread for cash: Cash 450 / Sales 450
 *   Pay the flour bill: Suppliers 300 / Cash 300
 *   ```
 *
 * Each line is an entry: `What happened: Debit account amount / Credit account amount`. Put
 * several accounts on a side with ` + ` (`Cash 300 + Bank 200 / Sales 500`), and leave the
 * amount off the one account of a side to take the other side's total. Each amount in a T
 * carries its entry's number, and pointing at an entry lights its amounts. ` | note` adds a
 * small note; `>` before an entry lights it. An entry whose sides differ is a problem said in
 * words, and the line under the Ts says whether all the debits equal all the credits.
 *
 * Without the plugin the block is its own text: a journal, one entry a line.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { readAmount, sayNumber } from "./split.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export interface LedgerPosting {
  account: string;
  amount: number;
}

export interface LedgerEntry {
  /** Counted from 1, as the entries stand. */
  n: number;
  what: string;
  note: string;
  debits: LedgerPosting[];
  credits: LedgerPosting[];
  lit: boolean;
  line: number;
}

export interface LedgerAccount {
  name: string;
  debits: { n: number; amount: number }[];
  credits: { n: number; amount: number }[];
  /** Debits less credits: above nought is a debit balance, below a credit one. */
  balance: number;
}

export interface Ledger {
  title: string;
  entries: LedgerEntry[];
  /** In the order they are first named. */
  accounts: LedgerAccount[];
  debits: number;
  credits: number;
  /** A currency sign written before amounts, and whether any had pence. */
  sign: string;
  pence: boolean;
  problems: { line: number; message: string }[];
}

const sum = (ps: { amount: number }[]): number => ps.reduce((s, p) => s + p.amount, 0);
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

export function parseLedger(source: string): Ledger {
  const out: Ledger = { title: "", entries: [], accounts: [], debits: 0, credits: 0, sign: "", pence: false, problems: [] };
  const byKey = new Map<string, LedgerAccount>();
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = out.entries.length === 0 && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [body = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const m = /^(.*?\S)\s*:\s+(.*)$/.exec(body);
    const what = m ? (m[1] as string) : "";
    const rest = m ? (m[2] as string) : body;
    const sides = rest.split(/\s+\/\s+/).length === 2 ? rest.split(/\s+\/\s+/) : rest.split("/");
    if (sides.length !== 2) {
      out.problems.push({ line, message: `write an entry as  What happened: Debit account amount / Credit account amount  ("${t}" has ${sides.length > 2 ? "more than one" : "no"} / between the sides)` });
      continue;
    }
    let bad = false;
    // Each side: accounts joined by +, each with its amount, or one without to take the other side's total.
    const read = (side: string, drop: RegExp): (LedgerPosting & { open: boolean })[] =>
      side.split(/\s+\+\s+/).map((raw) => {
        const p = raw.trim().replace(drop, "");
        const am = /^(.*?\S)\s+([-−]?[£$€¥]?\s?\d[\d,]*(?:\.\d+)?(?:k|K|M|bn)?)$/.exec(p);
        const a = am ? readAmount(am[2] as string) : null;
        if (am && a) {
          if (a.pre) out.sign ||= a.pre;
          if (Math.abs(a.value % 1) > 1e-9) out.pence = true;
          return { account: am[1] as string, amount: a.value, open: false };
        }
        if (!p || /^[-−]?[£$€¥]?\d/.test(p)) {
          bad = true;
          out.problems.push({ line, message: p ? `"${p}" needs an account name before the amount` : `"${t}" has a side with no account on it` });
        }
        return { account: p, amount: 0, open: true };
      });
    const dr = read(sides[0] as string, /^(?:dr|debit)\s+/i);
    const cr = read(sides[1] as string, /^(?:cr|credit)\s+/i);
    if (bad) continue;
    // One account left without an amount takes what makes its side equal the other.
    for (const [mine, other] of [[dr, cr], [cr, dr]] as const) {
      const open = mine.filter((p) => p.open);
      if (open.length === 1 && other.every((p) => !p.open)) (open[0] as LedgerPosting).amount = sum(other) - sum(mine);
    }
    if ([...dr, ...cr].some((p) => p.open && p.amount === 0)) {
      out.problems.push({ line, message: `"${what || rest}" needs an amount on each account, or on all but one` });
      continue;
    }
    const n = out.entries.length + 1;
    const entry: LedgerEntry = { n, what, note: note.join(" | "), debits: dr.map(({ account, amount }) => ({ account, amount })), credits: cr.map(({ account, amount }) => ({ account, amount })), lit, line };
    out.entries.push(entry);
    const dt = sum(entry.debits);
    const ct = sum(entry.credits);
    if (!near(dt, ct)) out.problems.push({ line, message: `"${what || `Entry ${n}`}" puts ${sayNumber(dt)} on the debit side and ${sayNumber(ct)} on the credit side, and the two sides of an entry must be equal` });
    for (const [side, posts] of [["debits", entry.debits], ["credits", entry.credits]] as const) {
      for (const p of posts) {
        const key = p.account.toLowerCase().replace(/\s+/g, " ");
        let acc = byKey.get(key);
        if (!acc) {
          acc = { name: p.account, debits: [], credits: [], balance: 0 };
          byKey.set(key, acc);
          out.accounts.push(acc);
        }
        acc[side].push({ n, amount: p.amount });
      }
    }
  }
  for (const a of out.accounts) a.balance = sum(a.debits) - sum(a.credits);
  out.debits = out.accounts.reduce((s, a) => s + sum(a.debits), 0);
  out.credits = out.accounts.reduce((s, a) => s + sum(a.credits), 0);
  return out;
}

export function drawLedger(doc: Document, element: Element, l: Ledger): void {
  element.textContent = "";
  if (l.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, l.title));
  const fig = (v: number) => (l.pence ? group2(v) : sayNumber(Math.round(v * 100) / 100));
  const money = (v: number) => `${v < 0 ? "-" : ""}${l.sign}${fig(Math.abs(v))}`;
  const root = h(doc, "div", { class: "selfp-lg-root" });

  const list = h(doc, "ol", { class: "selfp-lg-entries", "aria-label": "Entries" });
  const lights: { n: number; el: HTMLElement }[] = [];
  for (const e of l.entries) {
    const off = !near(sum(e.debits), sum(e.credits));
    const words = `${e.n}. ${e.what || `Entry ${e.n}`}: debit ${e.debits.map((p) => `${p.account} ${fig(p.amount)}`).join(" and ")}; credit ${e.credits.map((p) => `${p.account} ${fig(p.amount)}`).join(" and ")}${off ? "; the two sides differ" : ""}${e.note ? `. ${e.note}` : ""}`;
    const li = h(doc, "li", { class: `selfp-lg-entry${e.lit ? " is-lit" : ""}${off ? " is-off" : ""}`, tabindex: "0", "aria-label": words });
    li.append(h(doc, "span", { class: "selfp-lg-num", "aria-hidden": "true" }, String(e.n)), h(doc, "span", { class: "selfp-lg-what", "aria-hidden": "true" }, e.what || `Entry ${e.n}`));
    if (e.note) li.appendChild(h(doc, "span", { class: "selfp-lg-note", "aria-hidden": "true" }, e.note));
    if (off) li.appendChild(h(doc, "span", { class: "selfp-lg-off", "aria-hidden": "true" }, `debits ${fig(sum(e.debits))}, credits ${fig(sum(e.credits))}`));
    list.appendChild(li);
    lights.push({ n: e.n, el: li });
  }
  root.appendChild(list);

  // A T is at least wide enough for two columns of the longest amount (about 8 px a figure), each with its number.
  const longest = Math.max(4, ...l.accounts.flatMap((a) => [...a.debits, ...a.credits, { amount: sum(a.debits) }, { amount: sum(a.credits) }].map((p) => fig(p.amount).length)));
  const ts = h(doc, "div", { class: "selfp-lg-ts", role: "list", "aria-label": "Accounts", style: `--lg-w:${Math.max(180, 2 * (longest * 8 + 40) + 26)}px` });
  const litN = new Set(l.entries.filter((e) => e.lit).map((e) => e.n));
  l.accounts.forEach((a, i) => {
    const side = (ps: { n: number; amount: number }[]) => ps.map((p) => `${fig(p.amount)} (entry ${p.n})`).join(", ") || "nothing";
    const bal = near(a.balance, 0) ? "nil" : `${fig(Math.abs(a.balance))} ${a.balance > 0 ? "debit" : "credit"}`;
    const t = h(doc, "div", { class: "selfp-lg-t", role: "listitem", style: `--lg-c:${tone(i)}`, "aria-label": `${a.name}: debits ${side(a.debits)}; credits ${side(a.credits)}; balance ${bal}` });
    t.appendChild(h(doc, "div", { class: "selfp-lg-name", "aria-hidden": "true" }, a.name));
    const cols = h(doc, "div", { class: "selfp-lg-cols", "aria-hidden": "true" });
    for (const [cls, ps] of [["is-dr", a.debits], ["is-cr", a.credits]] as const) {
      const col = h(doc, "div", { class: `selfp-lg-side ${cls}` });
      for (const p of ps) {
        const row = h(doc, "div", { class: `selfp-lg-post${litN.has(p.n) ? " is-lit" : ""}` }, h(doc, "span", { class: "selfp-lg-ref" }, String(p.n)), h(doc, "span", { class: "selfp-lg-amt" }, fig(p.amount)));
        col.appendChild(row);
        lights.push({ n: p.n, el: row });
      }
      cols.appendChild(col);
    }
    if (a.debits.length > 1 || a.credits.length > 1) {
      cols.append(h(doc, "div", { class: "selfp-lg-sum is-dr" }, fig(sum(a.debits))), h(doc, "div", { class: "selfp-lg-sum is-cr" }, fig(sum(a.credits))));
    }
    t.appendChild(cols);
    t.appendChild(h(doc, "div", { class: `selfp-lg-bal${near(a.balance, 0) ? " is-nil" : a.balance > 0 ? " is-dr" : " is-cr"}`, "aria-hidden": "true" }, `Balance ${bal}`));
    ts.appendChild(t);
  });
  root.appendChild(ts);

  const even = near(l.debits, l.credits);
  root.appendChild(h(doc, "p", { class: `selfp-lg-check${even ? " is-even" : " is-off"}`, role: "status" }, even ? `Debits ${money(l.debits)} and credits ${money(l.credits)} are equal: the books balance.` : `Debits ${money(l.debits)} and credits ${money(l.credits)} differ by ${money(Math.abs(l.debits - l.credits))}: the books do not balance.`));
  element.appendChild(root);

  // Pointing at an entry lights its amounts in every account.
  for (const { n, el } of lights) {
    if (el.tagName !== "LI") continue;
    const on = (yes: boolean) => () => {
      root.classList.toggle("has-on", yes);
      for (const x of lights) if (x.n === n) x.el.classList.toggle("is-on", yes);
    };
    el.addEventListener("mouseenter", on(true));
    el.addEventListener("mouseleave", on(false));
    el.addEventListener("focus", on(true));
    el.addEventListener("blur", on(false));
  }
  if (l.problems.length) {
    const first = l.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${l.problems.length > 1 ? ` (${l.problems.length - 1} more)` : ""}`));
  }
}

const group2 = (v: number): string => {
  const [i = "", d = "00"] = Math.abs(v).toFixed(2).split(".");
  return `${v < 0 ? "-" : ""}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${d}`;
};

export function createLedgerClient(): ClientPlugin {
  return {
    name: "ledger",
    hydrate(element) {
      const l = parseLedger(sourceOf(element));
      // No entry with two sides: the text stays as it was written.
      if (l.entries.length === 0) return;
      const doc = prepare(element, "ledger");
      element.setAttribute("contenteditable", "false");
      drawLedger(doc, element, l);
    },
  };
}
