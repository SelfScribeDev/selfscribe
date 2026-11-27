/**
 * Rules that change how records look (D259): `when due < today and status is not done -> red`,
 * `when total > 1000 -> bold in total`, `when owner is empty -> grey mark`. The test is the
 * filter language the views already read (D81, `parseFilter`), with a few plain words besides:
 * `is`, `is not`, `is empty`, `is not empty`. A column of a linked table is written through the
 * column that links to it: `when after.end > due -> red` (a task whose phase ends after it is
 * due). What a rule gives: a colour (the map's colour words, a tone, `#hex`), `bold`, `faded`,
 * `strike`, `mark` (a small ! beside the title), and `in COLUMN` to give it to that cell alone.
 * A rule that cannot be read says why; the others still apply.
 */

import { COLOR_WORDS } from "./rule-words.js";
import { evaluate, parseFilter, tableOf, type Column, type DateVal, type Row, type Table, type Test } from "./model.js";

export interface Look {
  color?: string;
  bold?: boolean;
  faded?: boolean;
  strike?: boolean;
  mark?: boolean;
}

export interface Rule {
  /** As written, without `when`. */
  text: string;
  test: Test;
  look: Look;
  /** `in COLUMN`: only that cell (a table); elsewhere the whole record. */
  cell: string | null;
}

/** A linked table, for a rule that reads through a link column: its columns and its records. */
export interface LinkedTable {
  columns: readonly Column[];
  rows: readonly Row[];
}

/** `is`, `is not`, `is empty`, `is not empty` as the filter language writes them. */
export function plainWords(text: string): string {
  return text
    .replace(/\b([\w.]+|"[^"]*")\s+is\s+not\s+empty\b/gi, "$1")
    .replace(/\b([\w.]+|"[^"]*")\s+is\s+empty\b/gi, "not $1")
    .replace(/\s+is\s+not\s+/gi, " != ")
    .replace(/\s+is\s+/gi, " = ");
}

const LOOK_WORDS = new Set(["bold", "faded", "strike", "mark"]);

/** The columns a rule may name: the table's own, and `link.column` for each link column whose table is known. */
export function ruleTable(columns: readonly Column[], linked: (col: Column) => LinkedTable | null): { table: Table; extra: { at: number; via: number; col: number; of: LinkedTable }[] } {
  const all: Column[] = [...columns];
  const extra: { at: number; via: number; col: number; of: LinkedTable }[] = [];
  columns.forEach((c, via) => {
    if (!c.link) return;
    const of = linked(c);
    if (!of) return;
    of.columns.forEach((oc, col) => {
      extra.push({ at: all.length, via, col, of });
      all.push({ ...oc, name: `${c.name}.${oc.name}` });
    });
  });
  return { table: tableOf(all), extra };
}

/** Reads one rule: `TEST -> LOOK…`. Throws with why it cannot be read. */
export function readRule(written: string, table: Table): Rule {
  // A comma before the next rule (`… -> red, when …`) is not part of this one.
  const text = written.replace(/\s*,\s*$/, "");
  const arrow = text.lastIndexOf("->");
  if (arrow < 0) throw new Error("a highlight reads: when TEST -> red (or bold, faded, strike, mark)");
  const test = text.slice(0, arrow).trim();
  const words = text.slice(arrow + 2).trim().split(/\s+/).filter(Boolean);
  if (!test) throw new Error("a highlight needs a test before ->");
  const look: Look = {};
  let cell: string | null = null;
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const low = w.toLowerCase();
    if (low === "in") {
      const name = words[i + 1];
      if (!name) throw new Error("'in' needs a column");
      if (table.index(name) < 0) throw new Error(`unknown column '${name}'`);
      cell = table.columns[table.index(name)]!.name;
      i++;
    } else if (LOOK_WORDS.has(low)) look[low as "bold"] = true;
    else if (low in COLOR_WORDS || /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(w)) look.color = COLOR_WORDS[low] ?? w;
    else throw new Error(`'${w}' is not a colour, bold, faded, strike or mark`);
  }
  if (!Object.keys(look).length) throw new Error("say what the highlight does after ->: a colour, bold, faded, strike or mark");
  const parsed = parseFilter(plainWords(test), table);
  if ("error" in parsed) throw new Error(parsed.error);
  const terms = parsed.terms.map((c) => c.test);
  return { text: text.trim(), test: terms.length === 1 ? terms[0]! : { and: terms }, look, cell };
}

/** The rules of a view, read; those that cannot be read, with why. */
export function readRules(texts: readonly string[], table: Table): { rules: Rule[]; problems: { text: string; why: string }[] } {
  const rules: Rule[] = [];
  const problems: { text: string; why: string }[] = [];
  for (const t of texts) {
    try {
      rules.push(readRule(t, table));
    } catch (e) {
      problems.push({ text: t, why: e instanceof Error ? e.message : String(e) });
    }
  }
  return { rules, problems };
}

/** A record's cells with the linked columns filled: the first linked record whose title its link names. */
export function cellsWithLinks(r: Row, columns: readonly Column[], extra: ReturnType<typeof ruleTable>["extra"]): string[] {
  const out = [...r.cells];
  const found = new Map<number, Row | null>();
  for (const x of extra) {
    let o = found.get(x.via);
    if (o === undefined) {
      const name = (r.cells[x.via] ?? "").split(/[,;|]/)[0]?.trim().toLowerCase() ?? "";
      const key = keyColumn(x.of);
      o = name ? (x.of.rows.find((row) => (row.cells[key] ?? "").trim().toLowerCase() === name) ?? null) : null;
      found.set(x.via, o);
    }
    out[x.at] = o ? (o.cells[x.col] ?? "") : "";
  }
  void columns;
  return out;
}

/** The column of a linked table its names are: `name`, `title`, else its first. */
function keyColumn(t: LinkedTable): number {
  const k = t.columns.findIndex((c) => /^(name|title)$/i.test(c.name));
  return k >= 0 ? k : 0;
}

/** What the rules make of a record: the later rule wins where two say the same; a cell rule only for its cell. */
export function lookOf(rules: readonly Rule[], cells: readonly string[], table: Table, today: DateVal | null, cell: string | null = null, off: readonly number[] = []): Look {
  const out: Look = {};
  for (const r of rules) {
    if (r.cell !== cell) continue;
    if (!evaluate(r.test, cells, table, today, off)) continue;
    Object.assign(out, r.look);
  }
  return out;
}

/** A view's line with a rule added: after a comma when it has rules already, so each one's end shows. */
export function addRule(line: string, text: string): string {
  const base = line.replace(/\s+$/, "");
  return /\bwhen\b/.test(base) ? `${base}, when ${text}` : `${base} when ${text}`;
}

/** A view's line with a rule taken out, and the comma that went with it. */
export function takeOutRule(line: string, text: string): string {
  const esc = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return line
    .replace(new RegExp(`,\\s*when\\s+${esc}(?=\\s*(,|$|\\s))`), "")
    .replace(new RegExp(`\\s*when\\s+${esc}\\s*,?`), " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+$/, "");
}

/** A rule as written in the view's line: `when TEST -> LOOK`. */
export function ruleLine(test: string, look: Look, cell: string | null = null): string {
  const words = [look.color ? (Object.entries(COLOR_WORDS).find(([, v]) => v === look.color)?.[0] ?? look.color) : "", look.bold ? "bold" : "", look.faded ? "faded" : "", look.strike ? "strike" : "", look.mark ? "mark" : ""].filter(Boolean);
  return `when ${test.trim()} -> ${words.join(" ")}${cell ? ` in ${cell}` : ""}`;
}
