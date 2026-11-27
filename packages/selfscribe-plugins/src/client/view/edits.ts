/**
 * Write-back (D83): the minimal text change for a cell edit, a new record or a removed record,
 * in the format the records are written in. Changes are UTF-8 byte offsets of the text the
 * records live in (the document or a data file), each with the text it expects to replace.
 */

import { csvField, fieldSpans } from "../csv.js";
import { listItems, parseBool, parseDec, type Column, type Format, type Payload, type Row } from "./model.js";

export interface Change {
  from: number;
  to: number;
  insert: string;
  expect: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const TAB = "\t";

/** The text the records live in, with its UTF-8 bytes. */
export class Source {
  readonly bytes: Uint8Array;
  constructor(readonly text: string) {
    this.bytes = encoder.encode(text);
  }
  slice(from: number, to: number): string {
    return decoder.decode(this.bytes.subarray(from, to));
  }
  change(from: number, to: number, insert: string): Change {
    return { from, to, insert, expect: this.slice(from, to) };
  }
  /** Byte offset of the start of the line holding `at`. */
  lineStart(at: number): number {
    let i = at;
    while (i > 0 && this.bytes[i - 1] !== 10) i--;
    return i;
  }
  /** Byte offset just after the line break at `at` (or `at` when there is none). */
  afterBreak(at: number): number {
    let i = at;
    if (this.bytes[i] === 13) i++;
    if (this.bytes[i] === 10) i++;
    return i;
  }
}

export const utf8len = (s: string): number => encoder.encode(s).length;

const oneLine = (v: string): string => v.replace(/\r?\n/g, " ");

// ------------------------------------------------------------------ CSV and TSV

/** A field as a record's line holds it (client/csv.ts): on one line, quoted when it would not read back as itself. */
export function encodeField(value: string, delim: string): string {
  return csvField(value, { delimiter: delim, oneLine: true });
}

function delimOf(format: Format): string {
  return format === "tsv" ? TAB : ",";
}

/** The separator a body's header uses between fields (`, ` or `,`; a tab for TSV). */
function separator(src: Source, p: Payload): string {
  if (p.source.format === "tsv") return TAB;
  const body = src.slice(p.source.body[0], Math.min(p.source.body[1], p.source.body[0] + 4096));
  const first = body.split("\n").find((l) => l.trim() !== "") ?? "";
  return /, /.test(first) ? ", " : ",";
}

// ------------------------------------------------------------------ JSON

interface Member {
  key: string;
  start: number;
  valueStart: number;
  valueEnd: number;
}

/** The members of one JSON object's text (UTF-16 indices) and where its `}` is. */
export function jsonMembers(obj: string): { members: Member[]; close: number } | null {
  let i = 0;
  const ws = () => {
    while (i < obj.length && /\s/.test(obj[i] as string)) i++;
  };
  const str = (): string | null => {
    if (obj[i] !== '"') return null;
    const from = i;
    i++;
    while (i < obj.length && obj[i] !== '"') i += obj[i] === "\\" ? 2 : 1;
    i++;
    try {
      return JSON.parse(obj.slice(from, i)) as string;
    } catch {
      return null;
    }
  };
  const skipValue = () => {
    const c = obj[i];
    if (c === '"') {
      str();
      return;
    }
    if (c === "{" || c === "[") {
      let depth = 0;
      while (i < obj.length) {
        const ch = obj[i];
        if (ch === '"') {
          str();
          continue;
        }
        if (ch === "{" || ch === "[") depth++;
        if (ch === "}" || ch === "]") {
          depth--;
          if (depth === 0) {
            i++;
            return;
          }
        }
        i++;
      }
      return;
    }
    while (i < obj.length && !/[\s,}\]]/.test(obj[i] as string)) i++;
  };
  ws();
  if (obj[i] !== "{") return null;
  i++;
  const members: Member[] = [];
  for (;;) {
    ws();
    if (obj[i] === "}") return { members, close: i };
    const start = i;
    const key = str();
    if (key === null) return null;
    ws();
    if (obj[i] !== ":") return null;
    i++;
    ws();
    const valueStart = i;
    skipValue();
    members.push({ key, start, valueStart, valueEnd: i });
    ws();
    if (obj[i] === ",") i++;
    else if (obj[i] === "}") return { members, close: i };
    else return null;
  }
}

/** A cell as a JSON value, by the column's type. */
export function jsonValue(col: Column, value: string): string {
  const v = value.trim();
  if (v === "") return col.type === "text" || col.type === "url" ? '""' : "null";
  if (col.type === "number" && parseDec(v)) return v.replace(/^\+/, "");
  if (col.type === "bool" || col.type === "toggle") {
    const b = parseBool(v);
    if (b !== null) return String(b);
  }
  if (col.type === "list") return JSON.stringify(listItems(v));
  if (col.type === "rating" && /^\d+$/.test(v)) return v;
  return JSON.stringify(value);
}

function jsonObject(p: Payload, values: Readonly<Record<string, string>>): string {
  const parts = p.columns
    .filter((c) => c.calc === undefined && (values[c.name] ?? "").trim() !== "")
    .map((c) => `${JSON.stringify(c.name)}: ${jsonValue(c, values[c.name] ?? "")}`);
  return `{${parts.join(", ")}}`;
}

// ------------------------------------------------------------------ the three edits

/** The change that sets column `col` of `row` to `value`. */
export function setCell(src: Source, p: Payload, row: Row, col: number, value: string): Change[] {
  const column = p.columns[col];
  // A calculated column (D120) is never written.
  if (!column || column.calc !== undefined) return [];
  const rec = src.slice(row.start, row.end);
  const at = (i: number) => row.start + utf8len(rec.slice(0, i));
  const format = p.source.format;
  if (format === "csv" || format === "tsv") {
    const d = delimOf(format);
    const fields = fieldSpans(rec, d);
    const enc = encodeField(value, d);
    // Calculated columns take no field: the field is the column's place among the others.
    const place = p.columns.slice(0, col).filter((c) => c.calc === undefined).length;
    const f = fields[place];
    // An empty field right after its comma takes the space the other fields have (`2, 15`).
    const tight = f !== undefined && f.start === f.end && enc !== "" && f.start > 0 && rec[f.start - 1] === d && /\s$/.test(separator(src, p));
    if (f) return [src.change(at(f.start), at(f.end), tight ? ` ${enc}` : enc)];
    const sep = separator(src, p);
    const tail = rec.replace(/[ \t]+$/, "");
    const insert = `${sep.repeat(place - fields.length + 1)}${enc}`.replace(/[ \t]+$/, "");
    return [src.change(at(tail.length), row.end, insert)];
  }
  if (format === "json" || format === "jsonl") {
    const obj = jsonMembers(rec);
    if (!obj) return [];
    const m = obj.members.find((x) => x.key === column.name);
    const json = jsonValue(column, value);
    if (m) return [src.change(at(m.valueStart), at(m.valueEnd), json)];
    const entry = `${JSON.stringify(column.name)}: ${json}`;
    const last = obj.members[obj.members.length - 1];
    if (!last) return [src.change(at(obj.close), at(obj.close), entry)];
    return [src.change(at(last.valueEnd), at(last.valueEnd), `, ${entry}`)];
  }
  // records: `field: value` lines
  const v = oneLine(value).trim();
  let offset = 0;
  for (const raw of rec.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const m = /^([A-Za-z_][A-Za-z0-9_-]*)[ \t]*:/.exec(line);
    if (m && m[1] === column.name) {
      const colon = offset + m[0].length;
      return [src.change(at(colon), at(offset + line.length), v === "" ? "" : ` ${v}`)];
    }
    offset += raw.length + 1;
  }
  if (v === "") return [];
  return [src.change(row.end, row.end, `\n${column.name}: ${v}`)];
}

/** Where a new last record goes: after the body's last line. */
function appendAt(src: Source, p: Payload): { at: number; before: string; after: string } {
  const end = p.source.body[1];
  if (p.source.file === null) return { at: end, before: "\n", after: "" };
  const endsWithBreak = end > 0 && src.bytes[end - 1] === 10;
  return endsWithBreak ? { at: end, before: "", after: "\n" } : { at: end, before: "\n", after: "" };
}

/** The change that adds a record with `values` (by column name) at the end. */
export function addRecord(src: Source, p: Payload, rows: readonly Row[], values: Readonly<Record<string, string>>): Change[] {
  const format = p.source.format;
  const { at, before, after } = appendAt(src, p);
  if (format === "csv" || format === "tsv") {
    const d = delimOf(format);
    const joined = p.columns
      .filter((c) => c.calc === undefined)
      .map((c) => encodeField(values[c.name] ?? "", d))
      .join(separator(src, p));
    const line = d === TAB ? joined.replace(/\t+$/, "") : joined.replace(/ +$/, "");
    return [src.change(at, at, `${before}${line}${after}`)];
  }
  if (format === "jsonl") return [src.change(at, at, `${before}${jsonObject(p, values)}${after}`)];
  if (format === "records") {
    const fields = p.columns
      .filter((c) => c.calc === undefined && (values[c.name] ?? "").trim() !== "")
      .map((c) => `${c.name}: ${oneLine(values[c.name] ?? "").trim()}`);
    if (fields.length === 0) return [];
    const lead = rows.length === 0 ? before : `${before}\n`;
    return [src.change(at, at, `${lead}${fields.join("\n")}${after}`)];
  }
  // json: after the last object, or into the empty array
  const obj = jsonObject(p, values);
  const last = rows[rows.length - 1];
  if (last) {
    const indent = /^[ \t]*/.exec(src.slice(src.lineStart(last.start), last.start))?.[0] ?? "";
    return [src.change(last.end, last.end, `,\n${indent}${obj}`)];
  }
  const body = src.slice(p.source.body[0], p.source.body[1]);
  const close = body.lastIndexOf("]");
  if (close < 0) return [];
  const pos = p.source.body[0] + utf8len(body.slice(0, close));
  return [src.change(pos, pos, obj)];
}

/** The change that removes `row` (with its line break, or its comma in JSON). */
/**
 * The changes that move a record to just before `to.before` or just after `to.after` (D180),
 * with one of its cells set on the way (the group it is moved into). Records that are lines
 * of text only (CSV, TSV, JSON Lines); for the others, and for a move to where the record
 * already is, only the cell is set.
 */
export function moveRecord(src: Source, p: Payload, rows: readonly Row[], row: Row, to: { before?: Row; after?: Row }, set?: readonly [number, string] | readonly (readonly [number, string])[]): Change[] {
  // One cell (a line's group) or several (a card's column and lane, D249).
  const sets: (readonly [number, string])[] = set === undefined ? [] : typeof set[0] === "number" ? [set as readonly [number, string]] : [...(set as readonly (readonly [number, string])[])];
  // Each cell's change made on the text as the earlier ones left it, then as one change of the record.
  let cell: Change[] = [];
  if (sets.length === 1) cell = setCell(src, p, row, sets[0]![0], sets[0]![1]);
  else if (sets.length > 1) {
    let text = src.text;
    let end = row.end;
    for (const [c, v] of sets) {
      const s = new Source(text);
      const ch = setCell(s, p, { ...row, end }, c, v);
      if (ch.length !== 1 || ch[0]!.from < row.start || ch[0]!.to > end) return sets.flatMap(([k, x]) => setCell(src, p, row, k, x));
      text = apply(text, ch);
      end += utf8len(ch[0]!.insert) - (ch[0]!.to - ch[0]!.from);
    }
    cell = [src.change(row.start, row.end, new Source(text).slice(row.start, end))];
  }
  const format = p.source.format;
  const i = rows.findIndex((r) => r.index === row.index);
  const j = to.before ? rows.findIndex((r) => r.index === to.before?.index) : to.after ? rows.findIndex((r) => r.index === to.after?.index) + 1 : -1;
  if ((format !== "csv" && format !== "tsv" && format !== "jsonl") || i < 0 || j < 0 || j === i || j === i + 1) return cell;
  // The record's line as it will read, with the cells set.
  let line = src.slice(row.start, row.end);
  const c = cell[0];
  if (c && cell.length === 1 && c.from >= row.start && c.to <= row.end) line = `${src.slice(row.start, c.from)}${c.insert}${src.slice(c.to, row.end)}`;
  const gone = deleteRecord(src, p, rows, row);
  const target = rows[j];
  if (target) return [...gone, src.change(src.lineStart(target.start), src.lineStart(target.start), `${line}\n`)];
  const last = rows[rows.length - 1];
  return last ? [...gone, src.change(last.end, last.end, `\n${line}`)] : cell;
}

export function deleteRecord(src: Source, p: Payload, rows: readonly Row[], row: Row): Change[] {
  const format = p.source.format;
  if (format === "json") {
    const i = rows.findIndex((r) => r.index === row.index);
    const next = rows[i + 1];
    const prev = rows[i - 1];
    if (next) return [src.change(row.start, next.start, "")];
    if (prev) return [src.change(prev.end, row.end, "")];
    return [src.change(row.start, row.end, "")];
  }
  const start = src.lineStart(row.start);
  const [bodyStart, bodyEnd] = p.source.body;
  let end = src.afterBreak(row.end);
  if (format === "records" && end > row.end) {
    // The blank line after a record goes too.
    const blank = src.afterBreak(end);
    if (blank > end) end = blank;
  }
  if ((end === row.end || end > bodyEnd) && start > bodyStart) {
    // The last line: take the break before it instead.
    let from = start - 1;
    if (from > 0 && src.bytes[from - 1] === 13) from--;
    if (format === "records" && from > 0 && src.bytes[from - 1] === 10) from--;
    return [src.change(from, row.end, "")];
  }
  return [src.change(start, Math.min(end, bodyEnd), "")];
}

/** Applies changes to a text (UTF-8 offsets), for tests and previews. */
export function apply(text: string, changes: readonly Change[]): string {
  const src = new Source(text);
  let out = "";
  let pos = 0;
  for (const c of [...changes].sort((a, b) => a.from - b.from)) {
    out += src.slice(pos, c.from) + c.insert;
    pos = c.to;
  }
  return out + src.slice(pos, src.bytes.length);
}
