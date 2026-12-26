/**
 * `trail`: what happens, step by step, as a list that reads in the flow of the text: a dot a
 * step on one line, branches indented under the question they answer, and what belongs to each
 * step (who does it, a time, a note) lined up in quiet columns beside it.
 *
 *   ```trail
 *   Basket checked out | customer
 *   Card accepted? | card issuer
 *     yes: Order number sent by email | shop
 *     no: Ask for another card
 *   Packed at the warehouse | | same day
 *   Handed to the courier | warehouse team | ≤4h
 *   ```
 *
 * Indent a line to put it on a branch; `yes:` at its start is the branch's name. Everything after
 * a ` | ` is a side column (leave one empty to skip it). `[x]`, `[>]`, `[ ]` and `[!]` at the
 * start of a step mark it done, now, to do and failed. A line that ends in `?` is a decision.
 *
 * With `lanes: Customer, Shop, Bank` as the first line it is a message trail: each line is
 * `Customer -> Shop: what is sent` (`-->` for a reply), drawn as an arrow between the lanes.
 *
 * A bare line `across` (or `horizontal`) before the first step lays the steps left to right, on
 * as many rows as they need: a branch is listed under the step it hangs from, and the side
 * columns are small lines under each step (so they no longer line up as columns). On a block
 * narrower than 520 pixels it falls back to the list down the page. Lanes are always down the page.
 *
 * A reader can click a step (or press Enter or Space on it) to tick it done. The tick is the
 * reader's own and lasts while the page is open: it is never written to the document, and on
 * paper only the marks written in the text show.
 *
 * Without the plugin the block is its own text, which already reads as an indented list.
 */

import type { ClientPlugin } from "selfscribe/client";
import { ensureBlockStyle } from "./block-style.js";
import { h, prepare, s, sourceOf } from "./dom.js";
import { CSS } from "./trail.css.js";

export type TrailMark = "done" | "now" | "todo" | "fail";

export interface TrailRow {
  /** How far in: 0 on the main line, 1 on a branch of it. */
  depth: number;
  /** A branch's name (`yes`), shown small before its text. */
  tag: string;
  text: string;
  /** The side columns, in order; an empty one keeps its place. */
  extras: string[];
  mark: TrailMark | null;
  /** A sign or a number of the writer's own (`[🚀]`, `[1]`), drawn on the line in place of the dot. */
  sign?: string;
  decision: boolean;
  /** A message between lanes (`lanes:` trails only). */
  from?: number;
  to?: number;
  reply?: boolean;
  line: number;
}

export interface Trail {
  /** The lanes of a message trail; empty for a trail of steps. */
  lanes: string[];
  /** Steps laid left to right (`across`), wrapping to more rows. */
  across: boolean;
  rows: TrailRow[];
  problems: { line: number; message: string }[];
}

const MARKS: Record<string, TrailMark> = { x: "done", X: "done", ">": "now", " ": "todo", "": "todo", "!": "fail" };
const MARK_WORD: Record<TrailMark, string> = { done: "done", now: "now", todo: "to do", fail: "failed" };

/** Reads a trail. Never fails: a line it cannot place is a problem, and the rest is drawn. */
export function parseTrail(source: string): Trail {
  const trail: Trail = { lanes: [], across: false, rows: [], problems: [] };
  const indents: number[] = [];
  let acrossLine = 0;
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((raw, i) => {
    const ln = i + 1;
    if (!raw.trim() || /^\s*\/\//.test(raw)) return;
    if (/^\s*(across|horizontal)\s*$/i.test(raw) && trail.rows.length === 0) {
      trail.across = true;
      acrossLine = ln;
      return;
    }
    const lanes = /^\s*lanes\s*:\s*(.+)$/i.exec(raw);
    if (lanes && trail.rows.length === 0 && trail.lanes.length === 0) {
      trail.lanes = (lanes[1] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      if (trail.lanes.length < 2) trail.problems.push({ line: ln, message: "lanes names at least two, with commas between: lanes: Page, Server" });
      return;
    }
    // How far in: against the lines above, so two spaces, four or a tab all work.
    const width = (/^[ \t]*/.exec(raw)?.[0] ?? "").replace(/\t/g, "    ").length;
    while (indents.length && width < (indents[indents.length - 1] as number)) indents.pop();
    if (!indents.length || width > (indents[indents.length - 1] as number)) indents.push(width);
    const depth = trail.rows.length === 0 ? 0 : Math.min(indents.length - 1, (trail.rows[trail.rows.length - 1] as TrailRow).depth + 1);
    const cells = raw.trim().split(/\s*\|\s*/);
    let text = cells[0] ?? "";
    const row: TrailRow = { depth, tag: "", text: "", extras: cells.slice(1), mark: null, decision: false, line: ln };
    const mark = /^\[([xX> !]?)\]\s+/.exec(text);
    // A sign of the writer's own on the line instead of a dot: `[🚀] Launch`, or a number, `[1]`.
    const sign = mark ? null : /^\[(\d{1,2}|[^\]\sA-Za-z0-9]{1,4})\]\s+/u.exec(text);
    if (mark) {
      row.mark = MARKS[mark[1] ?? ""] ?? null;
      text = text.slice(mark[0].length);
    } else if (sign) {
      row.sign = sign[1];
      text = text.slice(sign[0].length);
    }
    if (trail.lanes.length) {
      const m = /^(.+?)\s*(-->|->)\s*(.+?)\s*:\s*(.*)$/.exec(text);
      const at = (name: string) => trail.lanes.findIndex((x) => x.toLowerCase() === name.trim().toLowerCase());
      if (!m || at(m[1] ?? "") < 0 || at(m[3] ?? "") < 0) {
        trail.problems.push({ line: ln, message: `a message is written From -> To: what is sent, with lanes from ${trail.lanes.join(", ")}` });
        return;
      }
      row.depth = 0;
      row.from = at(m[1] ?? "");
      row.to = at(m[3] ?? "");
      row.reply = m[2] === "-->";
      text = m[4] ?? "";
    } else if (depth > 0) {
      // A branch may start with its name: `yes: …`, `on error: …`.
      const tag = /^([^\s:][^:]{0,17}):\s+(?=\S)/.exec(text);
      if (tag) {
        row.tag = (tag[1] ?? "").trim();
        text = text.slice(tag[0].length);
      }
    }
    row.text = text.trim();
    row.decision = /\?$/.test(row.text);
    trail.rows.push(row);
  });
  if (trail.across && trail.lanes.length) {
    trail.across = false;
    trail.problems.push({ line: acrossLine, message: "messages between lanes are always drawn down the page, so take out the line across" });
  }
  return trail;
}

/** Where the lines of the rail go in each row (worked out from the depths alone). */
export interface RailCell {
  /** Levels whose line passes straight through this row. */
  pass: number[];
  /** A line comes down to this row's dot from the row above on its own level. */
  up: boolean;
  /** This row starts a branch: a bend comes in from the level before. */
  bend: boolean;
  /** A line goes on down from this row's dot. */
  down: boolean;
}

export function railOf(rows: readonly { depth: number }[]): RailCell[] {
  // Level `k` goes on below row `i` when a later row is on it before anything shallower.
  const goesOn = (i: number, k: number): boolean => {
    for (let j = i + 1; j < rows.length; j++) {
      const d = (rows[j] as { depth: number }).depth;
      if (d < k) return false;
      if (d === k) return true;
    }
    return false;
  };
  const cameFrom = (i: number, k: number): boolean => {
    for (let j = i - 1; j >= 0; j--) {
      const d = (rows[j] as { depth: number }).depth;
      if (d < k) return false;
      if (d === k) return true;
    }
    return false;
  };
  return rows.map((r, i) => {
    const d = r.depth;
    const pass: number[] = [];
    for (let k = 0; k < d; k++) if (goesOn(i, k)) pass.push(k);
    const up = cameFrom(i, d);
    const next = rows[i + 1];
    return { pass, up, bend: d > 0 && !up, down: goesOn(i, d) || (next !== undefined && next.depth > d) };
  });
}

const STEP = 18;
const PAD = 9;
const DOT_Y = 12;

function dot(doc: Document, x: number, row: TrailRow): SVGElement {
  const cls = `selfp-trail-dot${row.mark ? ` is-${row.mark}` : ""}`;
  if (row.sign) {
    const num = /^\d+$/.test(row.sign);
    const g = s(doc, "g", { class: `selfp-trail-sign${num ? " is-number" : ""}` });
    g.appendChild(s(doc, "circle", { cx: x, cy: DOT_Y, r: 8.5 }));
    const t = s(doc, "text", { x, y: DOT_Y, "text-anchor": "middle", "dominant-baseline": "central" });
    t.textContent = row.sign;
    g.appendChild(t);
    return g;
  }
  if (row.decision) return s(doc, "path", { class: `${cls} is-decision`, d: `M${x} ${DOT_Y - 5}L${x + 5} ${DOT_Y}L${x} ${DOT_Y + 5}L${x - 5} ${DOT_Y}Z` });
  return s(doc, "circle", { class: cls, cx: x, cy: DOT_Y, r: row.mark === "now" ? 4.5 : 3.5 });
}

function stepRail(doc: Document, row: TrailRow, cell: RailCell, width: number): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-trail-rail", width, height: "100%", "aria-hidden": "true", focusable: "false" });
  const x = (k: number) => PAD + k * STEP;
  for (const k of cell.pass) svg.appendChild(s(doc, "line", { class: "selfp-trail-line", x1: x(k), y1: 0, x2: x(k), y2: "100%" }));
  const here = x(row.depth);
  if (cell.bend) svg.appendChild(s(doc, "path", { class: "selfp-trail-line", d: `M${x(row.depth - 1)} 0Q${x(row.depth - 1)} ${DOT_Y} ${here - 4} ${DOT_Y}`, fill: "none" }));
  if (cell.up) svg.appendChild(s(doc, "line", { class: "selfp-trail-line", x1: here, y1: 0, x2: here, y2: DOT_Y }));
  if (cell.down) svg.appendChild(s(doc, "line", { class: "selfp-trail-line", x1: here, y1: DOT_Y, x2: here, y2: "100%" }));
  svg.appendChild(dot(doc, here, row));
  return svg;
}

function laneRail(doc: Document, row: TrailRow, lanes: number, laneWidth: number): SVGElement {
  const width = lanes * laneWidth;
  const svg = s(doc, "svg", { class: "selfp-trail-rail", width, height: "100%", "aria-hidden": "true", focusable: "false" });
  const x = (k: number) => laneWidth / 2 + k * laneWidth;
  for (let k = 0; k < lanes; k++) svg.appendChild(s(doc, "line", { class: "selfp-trail-lane", x1: x(k), y1: 0, x2: x(k), y2: "100%" }));
  const [a, b] = [x(row.from ?? 0), x(row.to ?? 0)];
  if (a !== b) {
    const dir = b > a ? 1 : -1;
    svg.appendChild(s(doc, "line", { class: `selfp-trail-arrow${row.reply ? " is-reply" : ""}`, x1: a, y1: DOT_Y, x2: b - dir * 6, y2: DOT_Y }));
    svg.appendChild(s(doc, "path", { class: "selfp-trail-head", d: `M${b - dir * 7} ${DOT_Y - 4}L${b} ${DOT_Y}L${b - dir * 7} ${DOT_Y + 4}Z` }));
  }
  svg.appendChild(s(doc, "circle", { class: `selfp-trail-dot${row.mark ? ` is-${row.mark}` : ""}`, cx: a, cy: DOT_Y, r: 3.5 }));
  return svg;
}

/**
 * The steps left to right, a stop each on a line that wraps with them. A branch is listed under
 * the step it hangs from, indented by its depth; side columns are small lines under the text.
 */
function acrossOf(doc: Document, trail: Trail, said: (row: TrailRow) => string, label: (row: TrailRow, i: number, holder: Element) => HTMLElement): HTMLElement {
  const main = trail.rows.filter((r) => r.depth === 0).length;
  const across = h(doc, "div", { class: "selfp-trail-across", role: "list", "aria-label": `${main} steps, left to right` });
  let stop: HTMLElement | null = null;
  let forks: HTMLElement | null = null;
  let n = 0;
  const extras = (row: TrailRow) => row.extras.filter((e) => e.trim()).map((e) => h(doc, "span", { class: "selfp-trail-hextra", "aria-hidden": "true" }, e));
  trail.rows.forEach((row, i) => {
    if (row.depth === 0 || !stop) {
      n++;
      stop = h(doc, "div", { class: "selfp-trail-stop", role: "listitem", "aria-label": said(row), "data-mark": row.mark ?? undefined });
      const rail = h(doc, "span", { class: "selfp-trail-hrail", "aria-hidden": "true" });
      if (n > 1) rail.appendChild(h(doc, "span", { class: "selfp-trail-hline is-in" }));
      if (n < main) rail.appendChild(h(doc, "span", { class: "selfp-trail-hline is-out" }));
      rail.appendChild(s(doc, "svg", { class: "selfp-trail-hdot", width: 24, height: 24, focusable: "false" }, dot(doc, PAD, row)));
      stop.append(rail, label(row, i, stop), ...extras(row));
      across.appendChild(stop);
      forks = null;
      return;
    }
    if (!forks) {
      forks = h(doc, "div", { class: "selfp-trail-forks", role: "list" });
      stop.appendChild(forks);
    }
    const fork = h(doc, "div", { class: "selfp-trail-fork", role: "listitem", "aria-label": said(row), style: `--trail-d:${row.depth - 1}`, "data-mark": row.mark ?? undefined });
    fork.appendChild(s(doc, "svg", { class: "selfp-trail-fdot", width: 20, height: 24, "aria-hidden": "true", focusable: "false" }, dot(doc, 10, row)));
    fork.appendChild(h(doc, "span", { class: "selfp-trail-fbody" }, label(row, i, fork), ...extras(row)));
    forks.appendChild(fork);
  });
  return across;
}

/** Draws a trail into `element`. */
export function drawTrail(doc: Document, element: Element, trail: Trail): void {
  const columns = Math.max(0, ...trail.rows.map((r) => r.extras.length));
  const messages = trail.lanes.length > 0;
  const laneWidth = messages ? Math.max(58, ...trail.lanes.map((l) => l.length * 7 + 18)) : 0;
  const railWidth = messages ? trail.lanes.length * laneWidth : PAD * 2 + Math.max(0, ...trail.rows.map((r) => r.depth)) * STEP;
  const cells = railOf(trail.rows);
  // A column that is mostly amounts (420ms, ≤30s, 09:12, and a "minutes" among them) is set to
  // the right; a column of names with a number or two in it is not.
  const isAmount = (v: string) => /^[\s≤≥<>~±]*\d[\d.,:]*\s*\S{0,4}$/.test(v);
  const numeric = Array.from({ length: columns }, (_, c) => {
    const said = trail.rows.map((r) => (r.extras[c] ?? "").trim()).filter(Boolean);
    return said.length > 0 && said.filter(isAmount).length * 2 > said.length;
  });
  const said = (row: TrailRow) => [row.mark ? `${MARK_WORD[row.mark]}: ` : "", messages ? `${trail.lanes[row.from ?? 0]} to ${trail.lanes[row.to ?? 0]}: ` : row.tag ? `${row.tag}: ` : "", row.text, ...row.extras.filter(Boolean).map((e) => `, ${e}`)].join("");
  // A step's text, which a reader can press to tick the step done (both drawings of it at once).
  const ticked = trail.rows.map((r) => r.mark === "done");
  const holders: Element[][] = trail.rows.map(() => []);
  const presses: Element[][] = trail.rows.map(() => []);
  const tick = (i: number) => {
    ticked[i] = !ticked[i];
    const written = trail.rows[i]?.mark === "done";
    for (const el of holders[i] ?? []) {
      el.classList.toggle("is-ticked", !!ticked[i] && !written);
      el.classList.toggle("is-unticked", !ticked[i] && written);
    }
    for (const el of presses[i] ?? []) el.setAttribute("aria-pressed", String(ticked[i]));
  };
  const label = (row: TrailRow, i: number, holder: Element): HTMLElement => {
    const press = messages ? { "aria-hidden": "true" } : { role: "button", tabindex: 0, "aria-pressed": String(row.mark === "done"), "aria-label": `Mark done: ${row.text}` };
    const span = h(doc, "span", { class: `selfp-trail-text${row.mark ? ` is-${row.mark}` : ""}`, ...press });
    if (row.tag) span.appendChild(h(doc, "span", { class: "selfp-trail-tag" }, row.tag));
    span.appendChild(doc.createTextNode(row.text));
    if (!messages) {
      holders[i]?.push(holder);
      presses[i]?.push(span);
      span.addEventListener("click", () => tick(i));
      span.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        tick(i);
      });
    }
    return span;
  };
  const list = h(doc, "div", { class: `selfp-trail-list${messages ? " is-lanes" : ""}`, role: "list", style: `--trail-rail:${railWidth}px;grid-template-columns:${railWidth}px auto${" auto".repeat(columns)}` });
  if (messages) {
    const head = h(doc, "div", { class: "selfp-trail-lanes", "aria-hidden": "true" });
    for (const name of trail.lanes) head.appendChild(h(doc, "span", { style: `width:${laneWidth}px` }, name));
    list.appendChild(head);
    for (let c = 0; c <= columns; c++) list.appendChild(h(doc, "span", { class: "selfp-trail-gap", "aria-hidden": "true" }));
  }
  trail.rows.forEach((row, i) => {
    const item = h(doc, "div", { class: "selfp-trail-row", role: "listitem", "aria-label": said(row), "data-depth": row.depth, "data-mark": row.mark ?? undefined });
    // The drawing is as tall as its row, whatever the text beside it wraps to: a box the row
    // sizes, with the drawing laid over it (a drawing sized by itself would be 150 pixels tall).
    item.appendChild(h(doc, "span", { class: "selfp-trail-railbox", "aria-hidden": "true" }, messages ? laneRail(doc, row, trail.lanes.length, laneWidth) : stepRail(doc, row, cells[i] as RailCell, railWidth)));
    item.appendChild(label(row, i, item));
    for (let c = 0; c < columns; c++) item.appendChild(h(doc, "span", { class: `selfp-trail-extra${numeric[c] ? " is-number" : ""}`, "aria-hidden": "true" }, row.extras[c] ?? ""));
    list.appendChild(item);
  });
  if (trail.across && !messages) {
    // Both drawings are made; the stylesheet shows the one the block's width suits.
    element.replaceChildren(h(doc, "div", { class: "selfp-trail-wrap is-across" }, list, acrossOf(doc, trail, said, label)));
  } else element.replaceChildren(columns && !messages ? h(doc, "div", { class: "selfp-trail-wrap is-down" }, list) : list);
  if (trail.problems.length) {
    const first = trail.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-trail-problem", role: "note" }, `Line ${first.line}: ${first.message}.${trail.problems.length > 1 ? ` (${trail.problems.length - 1} more)` : ""}`));
  }
}

export function createTrailClient(): ClientPlugin {
  return {
    name: "trail",
    hydrate(element) {
      const trail = parseTrail(sourceOf(element));
      // Nothing to draw: the text stays as it was written.
      if (trail.rows.length === 0 && trail.problems.length === 0) return;
      const doc = prepare(element, "trail");
      ensureBlockStyle(element, "trail", CSS);
      element.setAttribute("contenteditable", "false");
      drawTrail(doc, element, trail);
    },
  };
}
