/**
 * A board's rules that need no page (D249): where the order of cards lives, the number a card
 * dropped between two others takes, a column's limit, where a drop lands among a column's cards,
 * and the question a board asks its host about the moves a flow allows. The view draws them.
 */

import type { Column, Row } from "./model.js";

/** The column that holds the cards' order: a number column called `order`, `rank`, `position` or `seq`. */
export function rankColumn(columns: readonly Column[]): number {
  return columns.findIndex((c) => c.type === "number" && c.calc === undefined && c.readonly !== true && /^(order|rank|position|pos|seq|sequence|sort\s*order)$/i.test(c.name.trim()));
}

const num = (v: string | null | undefined): number | null => {
  const t = (v ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** A number as a cell holds it: whole when it can be, else at most four decimals. */
function numText(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 10000) / 10000);
}

/**
 * The rank a card takes between the card above (`above`) and the one below (`below`), as the
 * cells hold them; null for no card there. Halfway between two; one past the card above; one
 * before the card below; 1 in an empty column. Null when the two are equal or out of order, so
 * no number fits between them.
 */
export function rankBetween(above: string | null, below: string | null): string | null {
  const a = num(above);
  const b = num(below);
  if (a !== null && b !== null) {
    if (b - a <= 0.0002) return null;
    const mid = (a + b) / 2;
    // A whole number when one fits, so ranks stay easy to read and type.
    const whole = Math.floor(a) + 1;
    return numText(whole < b ? whole : mid);
  }
  if (a !== null) return numText(Math.floor(a) + 1);
  if (b !== null) return numText(Math.ceil(b) - 1);
  return "1";
}

/** Cards in rank order: those without a rank keep their place after the ranked ones. */
export function byRank(rows: readonly Row[], rank: number): Row[] {
  return rows
    .map((r, k) => ({ r, k, n: num(r.cells[rank]) }))
    .sort((x, y) => (x.n === null ? (y.n === null ? x.k - y.k : 1) : y.n === null ? -1 : x.n - y.n || x.k - y.k))
    .map((x) => x.r);
}

/** A column's limit (D249): its own, else every column's, else none. Values match in any case. */
export function limitOf(limits: readonly (readonly [string | null, number])[] | undefined, value: string): number | null {
  if (!limits) return null;
  const v = value.trim().toLowerCase();
  const own = limits.find(([k]) => k !== null && k.trim().toLowerCase() === v);
  if (own) return own[1];
  const all = limits.find(([k]) => k === null);
  return all ? all[1] : null;
}

/** The limits as view text: `limit 5, doing 2, "in review" 1`. */
export function limitsText(limits: readonly (readonly [string | null, number])[], word: (v: string) => string): string {
  return `limit ${limits.map(([k, n]) => (k === null ? String(n) : `${word(k)} ${n}`)).join(", ")}`;
}

/**
 * Where a drop at height `y` lands among a column's cards (their tops and heights, top to
 * bottom, the dragged card left out): the place of the first card whose middle is below `y`.
 */
export function slotAt(cards: readonly { top: number; height: number }[], y: number): number {
  const i = cards.findIndex((c) => y < c.top + c.height / 2);
  return i < 0 ? cards.length : i;
}

/** How fast a drag near an edge scrolls (pixels a frame): faster the nearer, none outside `edge`. */
export function edgeSpeed(at: number, start: number, end: number, edge = 48, most = 18): number {
  if (end - start < edge * 3) return 0;
  if (at < start + edge) return -Math.ceil(most * Math.min(1, (start + edge - at) / edge));
  if (at > end - edge) return Math.ceil(most * Math.min(1, (at - (end - edge)) / edge));
  return 0;
}

/**
 * The question a board asks before a card moves (D249), as a `selfscribe:moves` event on the
 * view's element: which of `values` the record may go to from `was` in `column`. A host that
 * knows (the editor, where a flow follows the column) calls `reply` with, for each value it
 * refuses, the reason; a value it leaves out is allowed. Nobody answering allows every move.
 */
export interface MovesQuestion {
  /** The data block's name, when it has one. */
  name: string | null;
  /** The data file, when the records are in one. */
  file: string | null;
  column: string;
  was: string;
  values: string[];
  /** The record's cells, by column name. */
  record: Record<string, string>;
  reply(answer: Record<string, string | null> | Promise<Record<string, string | null>>): void;
}

export const MOVES_EVENT = "selfscribe:moves";

/** Asks the host which moves it refuses (value → reason); empty when nobody answers. */
export function askMoves(el: Element, q: Omit<MovesQuestion, "reply">): Promise<Map<string, string>> {
  let answer: Promise<Record<string, string | null>> | null = null;
  const detail: MovesQuestion = { ...q, reply: (a) => void (answer = Promise.resolve(a)) };
  const View = el.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  const Custom = View?.CustomEvent ?? globalThis.CustomEvent;
  if (Custom) el.dispatchEvent(new Custom(MOVES_EVENT, { detail, bubbles: true, composed: true }));
  const pending = answer as Promise<Record<string, string | null>> | null;
  if (!pending) return Promise.resolve(new Map());
  return pending.then(
    (a) => {
      const out = new Map<string, string>();
      for (const [k, why] of Object.entries(a ?? {})) if (typeof why === "string" && why) out.set(k.trim().toLowerCase(), why);
      return out;
    },
    () => new Map<string, string>(),
  );
}
