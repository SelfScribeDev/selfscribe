/**
 * `horizons`: a roadmap in columns, now, next and later (or quarters, or phases), with a card
 * for each piece of work.
 *
 *   ```horizons
 *   # Where the product is going
 *   Now
 *   [>] Faster search | Ana
 *   [x] New sign-up flow
 *   Next
 *   Offline mode | needs the sync work first
 *   Team accounts
 *   Later
 *   A phone app
 *   ```
 *
 * A heading starts a column and the lines under it are its cards. A heading is a line that
 * ends in a colon (`Spring:`), or a word a roadmap uses (now, next, later, soon, Q3, Q1 2027,
 * 2027, H2, Phase 2, `Phase 2: Build`, a month or a season), or, when the cards are indented under their
 * headings, any line that is not indented. Each card is `Name | note or owner`; `[x]` before it
 * is done, `[>]` under way, `[ ]` or nothing still to do, and `>` lights it. A line that says
 * `lanes` makes each card `Theme: name`, and the cards are set in rows by theme across the
 * columns. A `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: a list under each heading.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf, tone } from "./tones.js";

export type HorizonMark = "done" | "now" | "todo";
export interface HorizonCard { name: string; note: string; mark: HorizonMark; lit: boolean; theme: string; line: number }
export interface HorizonColumn { name: string; cards: HorizonCard[]; line: number }
export interface Horizons {
  title: string;
  lanes: boolean;
  columns: HorizonColumn[];
  /** The themes of a `lanes` roadmap, in the order they first appear. */
  themes: string[];
  /** A heading was marked plainly (a colon, a known word, or indented cards under it). */
  sure: boolean;
  problems: { line: number; message: string }[];
}

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const KNOWN = new RegExp(
  `^(?:now|next|later|soon|someday|eventually|future|done|backlog|ideas|(?:this|next) (?:week|month|quarter|year)|(?:q[1-4]|h[12]|fy\\s?\\d{2,4})(?:[\\s/-]+\\d{2,4})?|\\d{4}(?:[\\s/-]+(?:q[1-4]|h[12]))?|v\\d[\\d.]{0,5}|(?:phase|stage|step|wave|release|sprint|milestone|horizon)(?:\\s*\\d{1,3}(?:\\.\\d+)?|\\s+(?:[a-z]|[ivx]{1,4}|one|two|three|four|five|six))|(?:${MONTHS}|spring|summer|autumn|fall|winter)(?:\\s+\\d{4})?)$`,
  "i",
);
/** `Phase 1: Discovery` is a heading too. */
const NAMED_PHASE = /^(?:phase|stage|step|wave|release|sprint|milestone)\s*\d{1,3}\s*[:–-]\s+\S/i;
const MARKS: Record<string, HorizonMark> = { x: "done", X: "done", ">": "now", " ": "todo", "": "todo" };
const SAY: Record<HorizonMark, string> = { done: "done", now: "under way", todo: "" };

export function parseHorizons(source: string): Horizons {
  const out: Horizons = { title: "", lanes: false, columns: [], themes: [], sure: false, problems: [] };
  const lines = linesOf(source);
  const indents = lines.map((l) => (/^ */.exec(l.text)?.[0] ?? "").length);
  const least = Math.min(...indents);
  const indented = indents.some((n) => n > least);
  lines.forEach(({ text, line }, k) => {
    const t = text.trim();
    const title = titleOf(t);
    if (title !== null && !out.title && !out.columns.length) {
      out.title = title;
      return;
    }
    if (/^lanes$/i.test(t)) {
      out.lanes = true;
      return;
    }
    const plain = !/\|/.test(t) && !/^(?:>\s|\[[xX> ]?\]\s)/.test(t);
    const colon = plain && /\S\s*:$/.test(t);
    const known = plain && (KNOWN.test(t) || NAMED_PHASE.test(t));
    const byIndent = plain && indented && indents[k] === least;
    if (colon || known || byIndent || (plain && !out.columns.length)) {
      if (colon || known || byIndent) out.sure = true;
      out.columns.push({ name: t.replace(/\s*:$/, ""), cards: [], line });
      return;
    }
    const col = out.columns[out.columns.length - 1];
    if (!col) {
      out.problems.push({ line, message: `start with a heading for the first column, such as  Now  or  Q1:  ("${t}" is a card)` });
      return;
    }
    // `> [x] Name` and `[x] > Name` both light a card; in lanes the marks may follow the theme.
    let lit = false;
    let mark = "";
    const marks = (text: string): string => {
      const m = /^(>\s+)?(?:\[([xX> ]?)\]\s*)?(>\s+)?/.exec(text) as RegExpExecArray;
      if (m[1] || m[3]) lit = true;
      if (m[2] !== undefined) mark = m[2];
      return text.slice(m[0].length);
    };
    const [name = "", ...note] = marks(t).split(/\s*\|\s*/);
    let theme = "";
    let what = name;
    if (out.lanes) {
      const m = /^([^:]{1,40}?)\s*:\s+(\S.*)$/.exec(name);
      if (m) [theme, what] = [m[1] as string, marks(m[2] as string)];
      else out.problems.push({ line, message: `in lanes, write each card as  Theme: name  ("${name}" has no theme, so it is set under Other)` });
    }
    col.cards.push({ name: what, note: note.filter(Boolean).join(" | "), mark: MARKS[mark] ?? "todo", lit, theme, line });
  });
  if (out.lanes) {
    for (const c of out.columns) for (const card of c.cards) if (!out.themes.includes(card.theme)) out.themes.push(card.theme);
    // Cards with no theme go last, under Other.
    out.themes.sort((a, b) => Number(a === "") - Number(b === ""));
  }
  return out;
}

function cardOf(doc: Document, c: HorizonCard): HTMLElement {
  const said = [c.name, SAY[c.mark], c.note].filter(Boolean).join(", ");
  const el = h(doc, "div", { class: `selfp-hz-card is-${c.mark}${c.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": said });
  const top = h(doc, "div", { class: "selfp-hz-line", "aria-hidden": "true" });
  if (c.mark !== "todo") top.appendChild(h(doc, "span", { class: "selfp-hz-mark" }));
  top.appendChild(h(doc, "span", { class: "selfp-hz-name" }, c.name));
  el.appendChild(top);
  if (c.note) el.appendChild(h(doc, "div", { class: "selfp-hz-note", "aria-hidden": "true" }, c.note));
  return el;
}

const listOf = (doc: Document, label: string, cards: HorizonCard[]): HTMLElement => {
  const list = h(doc, "div", { class: "selfp-hz-cards", role: "list", "aria-label": label });
  for (const c of cards) list.appendChild(cardOf(doc, c));
  return list;
};

function headOf(doc: Document, col: HorizonColumn, i: number, count: number): HTMLElement {
  return h(doc, "div", { class: "selfp-hz-head", style: `--hz-c:${tone(i)}` }, h(doc, "b", { class: "selfp-hz-title" }, col.name), h(doc, "span", { class: "selfp-hz-count", "aria-hidden": "true" }, String(count)));
}

export function drawHorizons(doc: Document, element: Element, hz: Horizons): void {
  element.textContent = "";
  if (hz.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, hz.title));
  const n = hz.columns.length;
  const wrap = h(doc, "div", { class: "selfp-hz-wrap", role: "region", tabindex: "0", "aria-label": hz.title || `Roadmap: ${hz.columns.map((c) => c.name).join(", ")}` });
  const sayCount = (c: HorizonColumn) => `${c.name}: ${c.cards.length} ${c.cards.length === 1 ? "item" : "items"}`;
  if (hz.lanes) {
    const grid = h(doc, "div", { class: "selfp-hz-lanes", style: `--hz-n:${n}` });
    grid.appendChild(h(doc, "span", { class: "selfp-hz-corner", "aria-hidden": "true" }));
    hz.columns.forEach((c, i) => grid.appendChild(headOf(doc, c, i, c.cards.length)));
    for (const theme of hz.themes) {
      grid.appendChild(h(doc, "div", { class: "selfp-hz-theme" }, theme || "Other"));
      hz.columns.forEach((c, i) => {
        const cards = c.cards.filter((card) => card.theme === theme);
        const cell = listOf(doc, `${theme || "Other"}, ${c.name}: ${cards.length} ${cards.length === 1 ? "item" : "items"}`, cards);
        cell.setAttribute("style", `--hz-c:${tone(i)}`);
        grid.appendChild(cell);
      });
    }
    wrap.appendChild(grid);
  } else {
    const board = h(doc, "div", { class: `selfp-hz-board${n > 5 ? " is-many" : ""}`, style: `--hz-n:${n}` });
    hz.columns.forEach((c, i) => {
      const col = h(doc, "div", { class: "selfp-hz-col", style: `--hz-c:${tone(i)}` }, headOf(doc, c, i, c.cards.length));
      col.appendChild(c.cards.length ? listOf(doc, sayCount(c), c.cards) : h(doc, "p", { class: "selfp-hz-none" }, "nothing yet"));
      board.appendChild(col);
    });
    wrap.appendChild(board);
  }
  element.appendChild(wrap);
  if (hz.problems.length) {
    const first = hz.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${hz.problems.length > 1 ? ` (${hz.problems.length - 1} more)` : ""}`));
  }
}

export function createHorizonsClient(): ClientPlugin {
  return {
    name: "horizons",
    hydrate(element) {
      const hz = parseHorizons(sourceOf(element));
      // A plain list (one column whose heading is only the first line) is not a roadmap: the text stays.
      if (!hz.columns.length || (hz.columns.length < 2 && !hz.sure) || !hz.columns.some((c) => c.cards.length)) return;
      const doc = prepare(element, "horizons");
      element.setAttribute("contenteditable", "false");
      drawHorizons(doc, element, hz);
    },
  };
}
