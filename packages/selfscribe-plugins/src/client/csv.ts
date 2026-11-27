/**
 * CSV and TSV, read and written one way for the whole tree (D49, D66.2). No imports and no DOM,
 * so the plugins, the editor and the tests can all use it.
 *
 * Reading a field: spaces and tabs before it are skipped; a field that then starts with `"` is
 * quoted (`""` inside is a quote, the delimiter and line breaks are text), and whatever follows
 * its closing quote is trimmed and kept; any other field is trimmed. A quote that is never
 * closed runs to the end. This is the engine's `csv::parse_line`, so a data block reads here as
 * it is drawn.
 */

// ------------------------------------------------------------------ reading

/** One line of a data block or data file, cut into values as the engine cuts it. */
export function splitLine(line: string, delimiter = ","): string[] {
  const out: string[] = [];
  const n = line.length;
  let i = 0;
  for (;;) {
    while (i < n && line[i] !== delimiter && (line[i] === " " || line[i] === "\t")) i++;
    let value = "";
    if (line[i] === '"') {
      i++;
      while (i < n) {
        const c = line[i++] as string;
        if (c !== '"') value += c;
        else if (line[i] === '"') {
          value += '"';
          i++;
        } else break;
      }
      const from = i;
      while (i < n && line[i] !== delimiter) i++;
      value += line.slice(from, i).trim();
    } else {
      const from = i;
      while (i < n && line[i] !== delimiter) i++;
      value = line.slice(from, i).trim();
    }
    out.push(value);
    if (i >= n) return out;
    i++;
  }
}

/** Where each field's text is in a line (UTF-16 indices), without the spaces around it: to edit a field in place. */
export function fieldSpans(line: string, delimiter = ","): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  const n = line.length;
  let i = 0;
  for (;;) {
    while (i < n && line[i] !== delimiter && (line[i] === " " || line[i] === "\t")) i++;
    const start = i;
    if (line[i] === '"') {
      i++;
      while (i < n) {
        if (line[i] !== '"') i++;
        else if (line[i + 1] === '"') i += 2;
        else {
          i++;
          break;
        }
      }
    }
    while (i < n && line[i] !== delimiter) i++;
    let end = i;
    while (end > start && (line[end - 1] === " " || line[end - 1] === "\t")) end--;
    out.push({ start, end });
    if (i >= n) return out;
    i++;
  }
}

/** The value of one field's text, as `fieldSpans` finds it: `"a ""b"""` is `a "b"`. */
export function fieldValue(raw: string): string {
  return splitLine(raw, "\n")[0] ?? "";
}

export interface ReadOptions {
  /** `,` (the default), `\t`, `;` or `|`. */
  delimiter?: string;
  /**
   * `field` (the default): a field that starts with `"` is quoted, as in a data block.
   * `cell`: a quote counts only around a whole cell, as a spreadsheet puts cells on the
   * clipboard; a field whose quote does not close right before the delimiter or the end of
   * the line (`"Hi" she said`) is read as it is written.
   */
  quotes?: "field" | "cell";
}

/**
 * The rows of a whole CSV or TSV text: fields read as `splitLine` reads them, except that a
 * quoted field may hold line breaks (a CR LF or a CR inside one is read as LF). A row ends at LF,
 * CR LF or CR. A leading byte-order mark is dropped, and so are rows with no value at all (blank
 * lines, the end of the text).
 */
export function parseCsv(text: string, options: ReadOptions = {}): string[][] {
  const d = options.delimiter ?? ",";
  const cells = options.quotes === "cell";
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const n = src.length;
  const ends = (k: number): boolean => k >= n || src[k] === d || src[k] === "\n" || src[k] === "\r";
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;
  for (;;) {
    while (i < n && src[i] !== d && (src[i] === " " || src[i] === "\t")) i++;
    const start = i;
    let value = "";
    if (src[i] === '"') {
      let j = i + 1;
      let closed = false;
      while (j < n) {
        const c = src[j] as string;
        if (c === '"') {
          if (src[j + 1] === '"') {
            value += '"';
            j += 2;
            continue;
          }
          closed = true;
          j++;
          break;
        }
        if (c === "\r") {
          value += "\n";
          j += src[j + 1] === "\n" ? 2 : 1;
          continue;
        }
        value += c;
        j++;
      }
      let k = j;
      while (!ends(k)) k++;
      const tail = src.slice(j, k).trim();
      if (cells && (!closed || tail !== "")) {
        k = start;
        while (!ends(k)) k++;
        value = src.slice(start, k).trim();
      } else value += tail;
      i = k;
    } else {
      while (!ends(i)) i++;
      value = src.slice(start, i).trim();
    }
    row.push(value);
    if (i >= n) break;
    if (src[i] === d) {
      i++;
      continue;
    }
    i += src[i] === "\r" && src[i + 1] === "\n" ? 2 : 1;
    rows.push(row);
    row = [];
  }
  rows.push(row);
  return rows.filter((r) => r.some((c) => c !== ""));
}

/**
 * The delimiter most of a text's first 30 lines agree on: the one, of `candidates`, that cuts
 * the first line into the most fields (two at least) with four lines in five cut alike. Null when
 * none does.
 */
export function detectDelimiter(text: string, candidates: readonly string[] = ["\t", ",", ";", "|"]): string | null {
  const sample = text
    .split(/\r\n?|\n/)
    .filter((l) => l.trim() !== "")
    .slice(0, 30)
    .join("\n");
  let best: { delimiter: string; cols: number } | null = null;
  for (const delimiter of candidates) {
    const rows = parseCsv(sample, { delimiter });
    const cols = rows[0]?.length ?? 0;
    if (cols < 2) continue;
    const agree = rows.filter((r) => r.length === cols).length;
    if (agree >= Math.ceil(rows.length * 0.8) && (!best || cols > best.cols)) best = { delimiter, cols };
  }
  return best?.delimiter ?? null;
}

// ------------------------------------------------------------------ writing

export interface WriteOptions {
  /** `,` (the default) or `\t`. */
  delimiter?: string;
  /**
   * `needed` (the default): quoted when the value would not read back as itself. In CSV that is
   * a value holding the delimiter, a quote or a line break, or starting or ending with a space
   * (RFC 4180). In TSV, where tabs and line breaks have become spaces, it is a value holding a
   * quote or starting or ending with a space.
   * `always`: every field quoted (a query's results, D138).
   * `never`: no field quoted, for a plain TSV file (text/tab-separated-values has no quoting).
   */
  quote?: "needed" | "always" | "never";
  /**
   * A line break, with the spaces around it, becomes one space: for a data block or a data
   * file, which holds a record per line. TSV always does this.
   */
  oneLine?: boolean;
}

/** One field as CSV or TSV text. */
export function csvField(value: string, options: WriteOptions = {}): string {
  const d = options.delimiter ?? ",";
  const tsv = d === "\t";
  let v = value;
  if (options.oneLine || tsv) v = v.replace(/\s*(?:\r\n?|\n)\s*/g, " ");
  if (tsv) v = v.replace(/\t+/g, " ");
  const quote = options.quote ?? "needed";
  if (quote === "never") return v;
  const needs = quote === "always" || v.includes('"') || v !== v.trim() || (!tsv && (v.includes(d) || /[\r\n]/.test(v)));
  return needs ? `"${v.replace(/"/g, '""')}"` : v;
}

export interface LineOptions extends WriteOptions {
  /** What goes between fields: the delimiter (the default), or `, ` as a data block is often written. */
  separator?: string;
}

/** One record as a line of CSV or TSV, without a line break. */
export function csvLine(values: readonly string[], options: LineOptions = {}): string {
  return values.map((v) => csvField(v, options)).join(options.separator ?? options.delimiter ?? ",");
}

export interface FileOptions extends LineOptions {
  /** What ends each line: LF (the default), or CR LF (RFC 4180, which Excel expects). */
  eol?: string;
  /** Start with a byte-order mark, so Excel reads the text as UTF-8. */
  bom?: boolean;
}

/** Rows as a whole CSV or TSV text, each line ended by `eol` (the last one too). */
export function formatCsv(rows: readonly (readonly string[])[], options: FileOptions = {}): string {
  const eol = options.eol ?? "\n";
  return `${options.bom ? "﻿" : ""}${rows.map((r) => `${csvLine(r, options)}${eol}`).join("")}`;
}
