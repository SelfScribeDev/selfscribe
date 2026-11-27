/**
 * `sheet`: a ruled table to write in by hand, as in a log, a checklist or a set of readings.
 *
 *   ```sheet
 *   # Key readings
 *   | Reading | From | Value | OK
 *   widths: 50% 10% 25% 15%
 *   == Empty
 *   Smallest gap at the top | 2.1 | (mm) | [ ]
 *   > Platform level, worst corner | 2.2 | (mm) | [ ]
 *   == With the car
 *   Touched in the forced test? | 3.13 | [ ] No  [ ] Yes |
 *   + 4 rows
 *   ```
 *
 * The first line that starts with a bar names the columns; it is repeated at the top of each
 * printed page. Each line after it is a row, its cells split by ` | `. An empty cell is a blank
 * to write in, and a cell in brackets, `(mm)`, is a blank with that hint small in its corner.
 * `[ ]` is a printed tick box and `[x]` a ticked one; several with words are tick options.
 * `+ 4 rows` adds blank rows to carry on by hand (`+ 4 rows tall` for taller ones), a line
 * `tall` makes every row tall enough for two lines of writing, and `== Name` starts a group of
 * rows under a heading across the table. `+ 6 rows like above` repeats the row before it, tick
 * boxes and all. A cell `<` joins the cell to its left, which then spans both columns. In the
 * header `1..31` is thirty-one columns, and a line `dense` sets the sheet small and tight for
 * such a grid. In a cell `**bold**`, a link `[words](https://…)` and `___` (a blank to write
 * on) are drawn, and ` // ` starts a small second line. A row that starts with a bar has an
 * empty first cell, unless every row starts with one. `widths:` gives each column a share (`40%`, `narrow`,
 * `wide`; columns not given share what is left). `>` before a row lights it, and a `# Title`
 * line first is a caption. A first column of numbers is narrow and set to the right.
 *
 * Rows and columns from a list, as a document keeps one in a setting (`set checks Area clear ·
 * Locks`, which arrives here filled in wherever `{{checks}}` was written):
 *
 *   + rows for: Area clear · No oil leaks · Locks              one row an item, the rest blank
 *   + rows for: {{checks}} like above                          the rest as in the row above
 *   | Check | each: Mon · Tue · Wed                            one column an item
 *
 * Items are split at ` · `, or at `;` when there is no middle dot, and kept as written
 * ("1 Area clear" stays so). An empty list, or a `{{name}}` never filled in, is a problem.
 * A line `landscape` sets `data-self-page="landscape"` on the block, for the print rules to turn
 * that page sideways; on screen nothing changes.
 *
 * Without the plugin the block is its own text: a plain table, one row a line.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { drawTicks, listOf, pageOf, placeTicks, plainOf, richText, ticksOf, twoLines, type Tick } from "./paper-text.js";
import { linesOf, titleOf } from "./tones.js";
import { bodyStart, insertAt, keepSource, markSlot, rawLines, spanOf, tickSpans, type Slot } from "./slots.js";

/** `joined`: a cell written `<`, part of the cell to its left, which then spans both columns. */
export type SheetCell = { kind: "text"; text: string } | { kind: "blank" } | { kind: "hint"; text: string } | { kind: "ticks"; text: string; options: Tick[] } | { kind: "joined" };
/**
 * `src`: for each cell, where its text is (or goes) in the source, for typing into it where drawn
 * (slots.ts). `raw`: the cells as written, for rows that repeat this one.
 */
export interface SheetRow { cells: SheetCell[]; lit: boolean; tall: boolean; line: number; src?: (Slot | undefined)[]; raw?: string[] }
export interface SheetGroup { name: string; rows: SheetRow[]; line: number; src?: Slot }
export interface Sheet {
  title: string;
  titleSrc?: Slot;
  columns: string[];
  /** Where each column's name is in the source, when the header names each one as written. */
  columnsSrc?: Slot[];
  /** Each column's share of the width in per cent, or [] when no `widths:` line is given. */
  widths: number[];
  tall: boolean;
  /** Small type and tight cells, for a grid of many narrow columns (a month of days). */
  dense: boolean;
  /** Printed on a page turned sideways (the export's print rules read `data-self-page`). */
  landscape: boolean;
  /** The first column holds only numbers. */
  numbered: boolean;
  /** The rows before any `== Name` are a group with no name. */
  groups: SheetGroup[];
  problems: { line: number; message: string }[];
}

const NARROW = 8;
const MAX_ROWS = 100;
/** A line's cells. `lead`: a bar at the start is only a bar (Markdown's way); otherwise it follows an empty first cell. */
const split = (t: string, lead = true): string[] => (lead ? t.replace(/^\|\s*/, "") : t).replace(/\s*\|$/, "").split(/\s*\|\s*/).map((c) => c.trim());
/** Header cells, with a run written once: `1..31` is thirty-one columns, `each: Mon · Tue` one a day. */
const columnsOf = (t: string, problem: (m: string) => void): string[] =>
  split(t).flatMap((c) => {
    const each = /^each\s*:\s*(.*)$/i.exec(c);
    if (each) {
      const list = listOf(each[1] as string, "each:", "each: Mon · Tue · Wed");
      if (list.problem) problem(list.problem);
      return list.items.length ? list.items : [""];
    }
    const run = /^(\d{1,3})\s*\.\.\s*(\d{1,3})$/.exec(c);
    const [a, b] = run ? [Number(run[1]), Number(run[2])] : [0, -1];
    return run && b >= a && b - a < 62 ? Array.from({ length: b - a + 1 }, (_, i) => String(a + i)) : [c];
  });
/** Lines that are not rows: a caption, a setting, a rule, a group, more blank rows. */
const NOT_A_ROW = /^(#|tall$|dense$|landscape$|widths?\s*:|==|\+\s*\d|\+\s*rows?\s+for\b)|^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/i;
/** `+ rows for: A · B · C`, with `like above` at the end to copy the other cells from the row above. */
const ROWS_FOR = /^\+\s*rows?\s+for\s*:?\s*(.*?)(\s+like\s+(?:the\s+)?(?:one\s+)?(?:above|last|that))?$/i;

export function cellOf(raw: string): SheetCell {
  const text = raw.trim();
  if (text === "<") return { kind: "joined" };
  if (!text || /^_+$/.test(text)) return { kind: "blank" };
  const hint = /^\((.+)\)$/.exec(text);
  if (hint) return { kind: "hint", text: (hint[1] as string).trim() };
  const ticks = ticksOf(text);
  return ticks ? { kind: "ticks", text: ticks.label, options: ticks.options } : { kind: "text", text };
}

/** Per cent for each column from `50% 10% wide narrow`; a column not given takes one share of what is left, `wide` two. */
function widthsOf(words: string[], n: number, numbered: boolean, problem: (m: string) => void): number[] {
  if (words.length > n) problem(`there are ${words.length} widths and ${n} columns: give one width a column`);
  let fixed = 0;
  let shares = 0;
  const each = Array.from({ length: n }, (_, i) => {
    const given = words[i] && !/^(auto|-|\*)$/.test(words[i] as string) ? (words[i] as string) : "";
    const w = (given || (i === 0 && numbered ? "narrow" : "")).toLowerCase();
    const pc = /^(\d+(?:\.\d+)?)\s*%?$/.exec(w);
    if (pc || w === "narrow") return { pc: pc ? Number(pc[1]) : NARROW, share: 0 };
    if (w && w !== "wide") problem(`"${words[i]}" is not a width: write a share like 40%, or narrow or wide`);
    return { pc: 0, share: w === "wide" ? 2 : 1 };
  });
  for (const e of each) (fixed += e.pc), (shares += e.share);
  if (fixed > 100.5 || (shares && fixed >= 100)) {
    problem(`the widths come to ${Math.round(fixed)}%${shares ? " before the columns not given" : ""}: make them add up to 100% or less`);
    return [];
  }
  return each.map((e) => Math.round((e.share ? ((100 - fixed) * e.share) / shares : (e.pc * 100) / Math.max(fixed, 100)) * 10) / 10);
}

/**
 * Where each cell of a line is, as `split` reads it: `[from, to)` in the line, empty where the
 * cell is. `bar`: the line ends with a bar. `end`: where the line's words end.
 */
export function cellSpans(raw: string, lead: boolean, lit: boolean): { spans: [number, number][]; bar: boolean; end: number } {
  let a = bodyStart(raw, lit);
  const end = raw.trimEnd().length;
  let b = end;
  if (lead) {
    const m = /^\|\s*/.exec(raw.slice(a, b));
    if (m) a += m[0].length;
  }
  const tail = /\s*\|$/.exec(raw.slice(a, b));
  if (tail) b -= tail[0].length;
  const seg = raw.slice(a, b);
  const spans: [number, number][] = [];
  let last = 0;
  for (const m of seg.matchAll(/\s*\|\s*/g)) {
    spans.push([a + last, a + (m.index ?? 0)]);
    last = (m.index ?? 0) + m[0].length;
  }
  spans.push([a + last, a + seg.length]);
  return { spans, bar: !!tail, end };
}

/** A row written out as a line, the way `split` reads it back. */
export function rowLine(cells: string[], lead: boolean): string {
  if (lead) return `| ${cells.join(" | ")} |`.replace(/\s+\|$/, " |");
  return (cells[0] ? cells.join(" | ") : `| ${cells.slice(1).join(" | ")}`).trimEnd();
}

/** A cell with its tick boxes as new objects, without places in the source (a copy drawn again lower down). */
const bare = (c: SheetCell): SheetCell => (c.kind === "ticks" ? { ...c, options: c.options.map((o) => ({ text: o.text, ticked: o.ticked })) } : c);

/** Where the text of a written cell is, or goes. `i`: its column; the line has `spans` cells. */
function cellSlot(raw: string, start: number, cell: SheetCell, i: number, line: ReturnType<typeof cellSpans>): Slot | undefined {
  const span = line.spans[i];
  if (!span) {
    // Past the cells written: bars are added up to this column.
    const bars = i - line.spans.length + (line.bar ? 0 : 1);
    return { from: start + line.end, to: start + line.end, pre: ` ${"| ".repeat(Math.max(0, bars))}`, blank: "" };
  }
  if (cell.kind === "joined" || cell.kind === "ticks") return undefined;
  if (cell.kind === "text") return { from: start + span[0], to: start + span[1] };
  if (cell.kind === "blank" && span[1] > span[0]) return { from: start + span[0], to: start + span[1], blank: raw.slice(span[0], span[1]) };
  // Empty, or a hint in brackets that stays after what is written.
  return insertAt(raw, span[0], start);
}

/**
 * The places to type into and tick in rows added by `+ N rows` (from `run`, the line's words,
 * at `at` in the source): writing in row `j` writes the rows up to it out in full, and the rest
 * stay a `+ N rows` line under them.
 */
function runSlots(rows: SheetRow[], base: string[], lead: boolean, run: { text: string; at: number; indent: string; tall: boolean; like: boolean }): void {
  const n = rows.length;
  rows.forEach((row, j) => {
    const left = n - j - 1;
    const before = Array.from({ length: j }, () => rowLine(base, lead) + "\n" + run.indent).join("");
    // Rows like the one above are written out too: under the written row, `like above` would copy it.
    const after = left === 0 ? "" : run.like ? Array.from({ length: left }, () => `\n${run.indent}${rowLine(base, lead)}`).join("") : `\n${run.indent}+ ${left} ${left === 1 ? "row" : "rows"}${run.tall ? " tall" : ""}`;
    const written = (cells: string[]): string => before + rowLine(cells, lead) + after;
    row.src = row.cells.map((c, i) => {
      if (c.kind === "joined" || c.kind === "ticks") return undefined;
      const mark = "\u0000";
      const cells = base.slice();
      cells[i] = c.kind === "hint" ? `${mark} ${base[i] ?? ""}` : mark;
      const [pre = "", post = ""] = written(cells).split(mark);
      return { from: run.at, to: run.at + run.text.length, pre, post, blank: run.text };
    });
    row.cells.forEach((c, i) => {
      if (c.kind !== "ticks") return;
      const ticks = tickSpans(base[i] ?? "");
      c.options.forEach((o, k) => {
        const t = ticks[k];
        if (!t) return;
        const cell = base[i] ?? "";
        const cells = base.slice();
        cells[i] = cell.slice(0, t.box[0]) + t.flip + cell.slice(t.box[1]);
        o.src = { flip: { from: run.at, to: run.at + run.text.length, flip: written(cells) }, words: -1 };
      });
    });
  });
}

export function parseSheet(source: string): Sheet {
  const out: Sheet = { title: "", columns: [], widths: [], tall: false, dense: false, landscape: false, numbered: false, groups: [], problems: [] };
  let widths: { words: string[]; line: number } | null = null;
  // Rows written Markdown's way all start with a bar. When some do not, a bar at the start of
  // a row is there for a reason: the first cell is empty.
  const rowLines = linesOf(source).map((l) => l.text.trim().replace(/^>\s+/, "")).filter((t) => !NOT_A_ROW.test(t)).slice(1);
  const lead = rowLines.every((t) => t.startsWith("|"));
  let last: SheetRow | null = null;
  const group = (): SheetGroup => {
    if (!out.groups.length) out.groups.push({ name: "", rows: [], line: 0 });
    return out.groups[out.groups.length - 1] as SheetGroup;
  };
  const raws = rawLines(source);
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const { text: rawText, start } = raws[line - 1] ?? { text: "", start: -1 };
    const slot = (span: [number, number] | null): Slot | undefined => (span && start >= 0 ? { from: start + span[0], to: start + span[1] } : undefined);
    const caption = !out.title && !out.columns.length && !out.groups.length ? titleOf(t) : null;
    if (caption !== null) {
      out.title = caption;
      out.titleSrc = slot(spanOf(rawText, caption, bodyStart(rawText, false) + 1));
    } else if (/^tall$/i.test(t)) out.tall = true;
    else if (/^dense$/i.test(t)) out.dense = true;
    else if (/^landscape$/i.test(t)) out.landscape = true;
    else if (/^widths?\s*:/i.test(t)) widths = { words: t.replace(/^widths?\s*:\s*/i, "").split(/[\s,|]+/).filter(Boolean), line };
    else if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(t)) continue; // a Markdown rule under the header
    else if (!out.columns.length) {
      if (t.startsWith("|")) {
        out.columns = columnsOf(t, (message) => out.problems.push({ line, message }));
        // Each name where it is written, when none was a run (`1..31`, `each:`).
        const named = start >= 0 ? cellSpans(rawText, true, false).spans : [];
        if (named.length === out.columns.length && named.every((s, i) => rawText.slice(s[0], s[1]) === out.columns[i])) out.columnsSrc = named.map((s) => (s[1] > s[0] ? (slot(s) as Slot) : insertAt(rawText, s[0], start)));
      } else out.problems.push({ line, message: `start with a line naming the columns, each after a bar, like  | Reading | Value | OK  ("${t.slice(0, 40)}" comes before it)` });
    } else if (/^==\s*\S/.test(t)) {
      const name = t.replace(/^==\s*/, "").replace(/\s*=+$/, "");
      out.groups.push({ name, rows: [], line, src: slot(spanOf(rawText, name, rawText.indexOf("==") + 2)) });
    } else if (ROWS_FOR.test(t)) {
      // One row an item of a list, the item in the first cell; the other cells blank, or those of the row above.
      const m = ROWS_FOR.exec(t) as RegExpExecArray;
      const list = listOf(m[1] as string, "+ rows for:", "+ rows for: Area clear · No oil leaks · Locks");
      if (list.problem) out.problems.push({ line, message: list.problem });
      if (list.items.length > MAX_ROWS) out.problems.push({ line, message: `${list.items.length} rows is more than a sheet holds: add ${MAX_ROWS} at most` });
      const like = m[2] ? last : null;
      if (m[2] && !like) out.problems.push({ line, message: `"like above" has no row above it to copy: write the row first, then  + rows for: … like above` });
      const rest = (): SheetCell[] => out.columns.slice(1).map((_, i) => (like?.cells[i + 1] ? bare(like.cells[i + 1] as SheetCell) : { kind: "blank" as const }));
      for (const item of list.items.slice(0, MAX_ROWS)) group().rows.push({ cells: [{ kind: "text", text: item }, ...rest()], lit: false, tall: !!like?.tall, line });
    } else {
      const more = /^\+\s*(\d+)\s*(?:blank\s+|more\s+)?rows?(\s+tall)?(\s+like\s+(?:the\s+)?(?:one\s+)?(?:above|last|that))?$/i.exec(t);
      if (more) {
        const n = Number(more[1]);
        if (n > MAX_ROWS) out.problems.push({ line, message: `${n} rows is more than a sheet holds: add ${MAX_ROWS} at most` });
        // `like above`: the row before it again, with its tick boxes and printed cells.
        const like: SheetRow | null = more[3] ? last : null;
        if (more[3] && !like) out.problems.push({ line, message: `"like above" has no row above it to repeat: write the row first, then  + ${n} rows like above` });
        const added: SheetRow[] = [];
        for (let i = 0; i < Math.min(n, MAX_ROWS); i++) added.push({ cells: like ? like.cells.map(bare) : out.columns.map(() => ({ kind: "blank" as const })), lit: false, tall: !!more[2] || !!like?.tall, line });
        group().rows.push(...added);
        // Typing in one of them writes it out; only a run of fewer rows than asked for stays as it is.
        if (start >= 0 && n <= MAX_ROWS && (!more[3] || like?.raw)) {
          const at = bodyStart(rawText, false);
          runSlots(added, like?.raw ?? out.columns.map(() => ""), lead, { text: rawText.slice(at).trimEnd(), at: start + at, indent: rawText.slice(0, at), tall: !!more[2], like: !!more[3] });
        }
        continue;
      }
      const lit = /^>\s+/.test(t);
      const raw = split(lit ? t.replace(/^>\s+/, "") : t, lead);
      if (raw.length > out.columns.length) out.problems.push({ line, message: `the row "${(raw[0] ?? "").slice(0, 40)}" has ${raw.length} cells and the header ${out.columns.length}: join two cells or add a column to the header` });
      // A `<` with nothing to its left to join is an empty cell.
      last = { cells: out.columns.map((_, i) => (i === 0 && raw[0] === "<" ? { kind: "blank" as const } : cellOf(raw[i] ?? ""))), lit, tall: false, line, raw: out.columns.map((_, i) => raw[i] ?? "") };
      if (start >= 0) {
        const cells = cellSpans(rawText, lead, lit);
        // The cells as `split` read them (no tab inside a cell): each is a place to type, its tick boxes to tick.
        if (cells.spans.length === raw.length && cells.spans.every((s, i) => rawText.slice(s[0], s[1]) === raw[i])) {
          const row = last;
          row.src = row.cells.map((c, i) => cellSlot(rawText, start, c, i, cells));
          row.cells.forEach((c, i) => {
            const s = cells.spans[i];
            if (c.kind === "ticks" && s) placeTicks(c.options, rawText, start, s[0], s[1]);
          });
        }
      }
      group().rows.push(last);
    }
  }
  const firsts = out.groups.flatMap((g) => g.rows).map((r) => r.cells[0]).filter((c): c is { kind: "text"; text: string } => c?.kind === "text");
  out.numbered = out.columns.length > 1 && firsts.length > 0 && firsts.every((c) => /^[-+]?\d[\d.,]*$/.test(c.text));
  if (widths && out.columns.length) {
    const at = widths.line;
    out.widths = widthsOf(widths.words, out.columns.length, out.numbered, (message) => out.problems.push({ line: at, message }));
  }
  for (const g of out.groups) if (!g.rows.length && g.name) out.problems.push({ line: g.line, message: `the group "${g.name}" has no rows under it: add rows, or  + 3 rows  for blank ones` });
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

const sayCell = (c: SheetCell): string => (c.kind === "text" ? plainOf(c.text) : c.kind === "joined" ? "" : c.kind === "hint" ? `blank, ${c.text}` : c.kind === "blank" ? "blank" : [c.text, ...c.options.map((o) => `${o.text || "tick box"} ${o.ticked ? "ticked" : "not ticked"}`)].filter(Boolean).join(", "));

function drawCell(doc: Document, c: SheetCell, first: boolean, numbered: boolean, span: number, slot?: Slot): HTMLElement {
  const kind = c.kind === "ticks" && c.options.length === 1 && !c.options[0]?.text && !c.text ? "box" : c.kind;
  const td = markSlot(h(doc, "td", { class: [`is-${kind}`, first && numbered ? "is-num" : ""].filter(Boolean).join(" "), colspan: span > 1 ? span : undefined }), slot);
  if (c.kind === "text") {
    const [main, sub] = twoLines(c.text);
    // Blanks in a cell written as it is are places to type of their own.
    const at = slot && slot.blank === undefined ? slot.from : -1;
    td.append(...richText(doc, main, "sh", at));
    if (sub) td.appendChild(h(doc, "span", { class: "selfp-sh-sub" }, ...richText(doc, sub, "sh", at >= 0 ? at + c.text.indexOf(sub, main.length) : -1)));
  }
  else if (c.kind === "hint") td.appendChild(h(doc, "span", { class: "selfp-sh-hint" }, c.text));
  else if (c.kind === "ticks") {
    if (c.text) td.appendChild(h(doc, "span", { class: "selfp-sh-q" }, c.text));
    td.appendChild(drawTicks(doc, "sh", c.options));
  }
  return td;
}

export function drawSheet(doc: Document, element: Element, s: Sheet): void {
  element.textContent = "";
  pageOf(element, s.landscape);
  if (s.title) element.appendChild(markSlot(h(doc, "div", { class: "selfp-cap" }, s.title), s.titleSrc));
  const n = s.columns.length;
  const rows = s.groups.reduce((sum, g) => sum + g.rows.length, 0);
  const wrap = h(doc, "div", { class: "selfp-sh-wrap", role: "region", tabindex: "0", "aria-label": s.title || `Table to fill in, ${n} columns: ${s.columns.join(", ")}` });
  const table = h(doc, "table", { class: `selfp-sh-table${s.tall ? " is-tall" : ""}${s.dense ? " is-dense" : ""}`, style: `--sh-n:${n}` });
  // A dense grid with no widths given: the first column for the words, the rest alike.
  const widths = s.widths.length ? s.widths : s.dense && n > 8 ? [22, ...Array.from({ length: n - 1 }, () => Math.round(7800 / (n - 1)) / 100)] : [];
  if (widths.length) table.classList.add("is-fixed");
  if (widths.length) table.appendChild(h(doc, "colgroup", undefined, ...widths.map((w) => h(doc, "col", { style: `width:${w}%` }))));
  table.appendChild(h(doc, "thead", undefined, h(doc, "tr", undefined, ...s.columns.map((name, i) => {
    const at = s.columnsSrc?.[i];
    return markSlot(h(doc, "th", { scope: "col", class: i === 0 && s.numbered ? "is-num" : undefined }, ...richText(doc, name, "sh", at && at.blank === undefined ? at.from : -1)), at);
  }))));
  for (const g of s.groups) {
    const body = h(doc, "tbody", { class: g.name ? "selfp-sh-part" : undefined });
    if (g.name) body.appendChild(h(doc, "tr", { class: "selfp-sh-group" }, markSlot(h(doc, "th", { scope: "rowgroup", colspan: n }, ...richText(doc, g.name, "sh", g.src?.from ?? -1)), g.src)));
    for (const r of g.rows) {
      const tr = h(doc, "tr", { class: [r.lit ? "is-lit" : "", r.tall ? "is-tall" : ""].filter(Boolean).join(" ") || undefined, "aria-label": r.cells.map((c, i) => (c.kind === "joined" ? "" : `${plainOf(s.columns[i] ?? "")}: ${sayCell(c)}`)).filter(Boolean).join("; ") });
      r.cells.forEach((c, i) => {
        if (c.kind === "joined") return;
        let span = 1;
        while (r.cells[i + span]?.kind === "joined") span++;
        tr.appendChild(drawCell(doc, c, i === 0, s.numbered, span, r.src?.[i]));
      });
      body.appendChild(tr);
    }
    table.appendChild(body);
  }
  if (!rows) table.appendChild(h(doc, "tbody", undefined, h(doc, "tr", undefined, ...s.columns.map(() => h(doc, "td", { class: "is-blank" })))));
  wrap.appendChild(table);
  element.appendChild(wrap);
  if (s.problems.length) {
    const first = s.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${s.problems.length > 1 ? ` (${s.problems.length - 1} more)` : ""}`));
  }
}

export function createSheetClient(): ClientPlugin {
  return {
    name: "sheet",
    hydrate(element) {
      const source = sourceOf(element);
      const s = parseSheet(source);
      // No header line naming the columns: not a sheet, and the text stays as it was written.
      if (s.columns.length === 0 || s.columns.every((c) => !c)) return;
      const doc = prepare(element, "sheet");
      keepSource(element, source);
      element.setAttribute("contenteditable", "false");
      drawSheet(doc, element, s);
    },
  };
}
