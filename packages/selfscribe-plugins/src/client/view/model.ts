/**
 * The data model of a view (D80-D82): the engine's payload, typed values, the filter
 * language's evaluation, ordering, grouping and totals. Pure functions, no DOM. The rules are
 * the engine's (selfscribe-plugins `data`), checked against the same vectors
 * (`spec/conformance/data/vectors.json`).
 */

import { parseLink, relative, shiftDay } from "./dates.js";
import { isSignatureCell } from "../signature.js";

export type ColType = "text" | "number" | "date" | "bool" | "choice" | "list" | "url" | "rating" | "toggle" | "suggest" | "signature";
export type Format = "csv" | "tsv" | "json" | "jsonl" | "records";
export type Kind = "table" | "cards" | "board" | "list" | "calendar" | "gantt" | "form" | "chart" | "stats" | "heat" | "map" | "flow";

/**
 * Where a record is on a map (D219): a latitude and a longitude column (`lat`/`latitude`,
 * `lng`/`lon`/`long`/`longitude`), else one column of `lat, lng` (`where`, `location`,
 * `coords`, `position`, `geo`, …). Null when the columns hold no places.
 */
export type GeoCols = { lat: number; lng: number } | { both: number };

export function geoOf(columns: readonly Column[], rows: readonly (readonly string[])[] = []): GeoCols | null {
  const find = (re: RegExp) => columns.findIndex((c) => re.test(c.name.trim()));
  // The plain names first, then names that hold them (`start_lat`, `Latitude (deg)`, `lon`).
  let lat = find(/^(lat|latitude)$/i);
  let lng = find(/^(lng|lon|long|longitude)$/i);
  if (lat < 0 || lng < 0) {
    lat = find(/(^|[^a-z])lat(itude)?([^a-z]|$)/i);
    lng = find(/(^|[^a-z])(lng|lon|long|longitude)([^a-z]|$)/i);
  }
  if (lat >= 0 && lng >= 0 && lat !== lng) return { lat, lng };
  const both = find(/^(where|location|coords?|coordinates|position|latlng|lat,\s*lng|geo|gps|place)$/i);
  if (both >= 0) return { both };
  // A column whose values all read as `lat, lng`, whatever it is called.
  if (rows.length) {
    for (let i = 0; i < columns.length; i++) {
      const vals = rows.map((r) => (r[i] ?? "").trim()).filter(Boolean).slice(0, 20);
      if (vals.length && vals.every((v) => placeOf({ both: 0 }, [v]) !== null)) return { both: i };
    }
  }
  return null;
}

/** A record's place, from the columns `geoOf` found. */
export function placeOf(g: GeoCols, cells: readonly string[]): [number, number] | null {
  let lat: number, lng: number;
  if ("both" in g) {
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(cells[g.both] ?? "");
    if (!m) return null;
    lat = Number(m[1]);
    lng = Number(m[2]);
  } else {
    const a = (cells[g.lat] ?? "").trim();
    const b = (cells[g.lng] ?? "").trim();
    if (!a || !b) return null;
    lat = Number(a);
    lng = Number(b);
  }
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

/**
 * A column of countries (`country`, `nation`) or of regions (`state`, `province`, `region`,
 * `county`) that puts records on a map as shaded outlines (D257), when there are no lat and lng.
 */
export function areaColumn(columns: readonly Column[]): { col: number; pack: "countries" | "regions" } | null {
  const country = columns.findIndex((c) => /^(country|countries|nation)$/i.test(c.name.trim()));
  if (country >= 0) return { col: country, pack: "countries" };
  const region = columns.findIndex((c) => /^(state|province|region|county)$/i.test(c.name.trim()));
  return region >= 0 ? { col: region, pack: "regions" } : null;
}

/** The cells that put a record at `at`. */
export function placeCells(g: GeoCols, at: readonly [number, number]): [number, string][] {
  const c = (n: number) => String(Math.round(n * 1e6) / 1e6);
  return "both" in g ? [[g.both, `${c(at[0])}, ${c(at[1])}`]] : [[g.lat, c(at[0])], [g.lng, c(at[1])]];
}
export type Op = "=" | "!=" | "<" | "<=" | ">" | ">=" | "contains";
export type Agg = "count" | "sum" | "avg" | "min" | "max";

export interface Column {
  name: string;
  type: ColType;
  /** `choice` and `suggest` values. */
  choices?: string[];
  /** The stars of a `rating` column (D109). */
  max?: number;
  /** A calculated column's expression (D120): read-only, computed from the record. */
  calc?: string;
  /**
   * A `choice(from …)` column (D157): the source its values come from, the file its records
   * are in (null: this document), and where the record of each value starts in that text.
   */
  link?: {
    source: string;
    file: string | null;
    at: [string, number][];
    /** A table of a database has no text to open (D162): its first records, in the order of `at`. */
    peek?: { columns: string[]; records: string[][] };
  };
  /** Rules written after the type (D153). An empty cell is refused. */
  required?: boolean;
  /** A value another record has is refused. */
  unique?: boolean;
  /** `warn` (D209): a value outside `min`, `max` or `pattern` is written and marked, not refused. */
  warn?: boolean;
  /** Shown, never typed in (defaults and `when` still fill it). */
  readonly?: boolean;
  /** Left out unless the view's `columns` names it. */
  hidden?: boolean;
  /** What a new record starts with, as it would be typed (`today`, `todo`). */
  default?: string;
  /** Sets the cell when a change makes `test` true (and `else`, when it stops being true). */
  when?: { text: string; test: Test; then: string; else?: string };
  /** A form shows the field only while this test holds (D174). */
  if?: { text: string; test: Test };
  /** What an empty cell holds (D175): a sum such as `item.price`. A typed value takes its place. */
  follows?: string;
  /** The least and the most a cell may hold, and the shape its text must have (D179). */
  atLeast?: string;
  atMost?: string;
  pattern?: string;
  /** The people who change the column's cells (D178); absent: anyone. */
  editors?: string[];
  /** Set by the view where the person at the keyboard is not one of `editors`: who they are. */
  only?: string[];
  /** A record of table `add` is started when a change makes `test` true (D176). */
  on?: { text: string; test: Test; add: string };
  /** A line under the field in a form (D170). */
  help?: string;
  /** What an empty field shows, greyed (D170). */
  placeholder?: string;
}

/** One line of a form (D170): the fields side by side on it, under a group's heading. */
export interface FormLine {
  group: string | null;
  fields: string[];
  /** Another table's records, shown as lines of the form (D172): its name. */
  records?: string;
  /** The test the line's group is shown on (D210): `"Tax (if kind = firm)": vat | reg`. */
  if?: { text: string; test: Test };
}

/** A table a form shows as lines (D172): its records whose `via` names this record's `key`. */
export interface Related {
  name: string;
  via: string;
  key: string;
  payload: Payload;
}

/** Whether a view may type into the column: not a calculated one, not a `readonly` one. */
export function typed(col: Column): boolean {
  return col.calc === undefined && col.readonly !== true;
}

/**
 * Why `cells` cannot be saved as a record (D153), or null: a required cell left empty, a
 * value of a unique column that another record (not `self`) already has. With `only`, just
 * those columns are judged (the cells a change touches).
 */
export function refusal(columns: readonly Column[], cells: readonly string[], others: readonly Row[], self: Row | null, only?: ReadonlySet<number>, asked: (col: Column) => boolean = () => true): string | null {
  for (const [i, col] of columns.entries()) {
    if (col.calc !== undefined || (only && !only.has(i))) continue;
    const v = (cells[i] ?? "").trim();
    // A field shown only on a test (`if`, D174) is required only where the test holds.
    // A column that follows a value (D175) is never empty to its readers.
    if (col.required && v === "" && col.follows === undefined && asked(col)) return `${col.name} is required.`;
    // A value outside the column's least, most or shape (D179) is not written by a view.
    // With `warn` (D209) it is written, and marked.
    const outside = v !== "" && col.warn !== true && fitsType(col, v) ? breaks(col, v) : null;
    if (outside !== null) return `${outside} (${col.name}).`;
    if (col.unique && v !== "") {
      const low = v.toLowerCase();
      if (others.some((r) => r !== self && (r.cells[i] ?? "").trim().toLowerCase() === low)) return `'${v}' is already used: ${col.name} is unique.`;
    }
  }
  return null;
}

/**
 * What the columns' `when` rules set after a record went from `before` to `after` (D153):
 * `then` where the test became true, `else` where it stopped being true. A column the same
 * change typed into is left as typed. One pass: what a rule sets does not set off another.
 * `before` is null for a new record. `read` turns a value as written into the cell's text
 * (a date's `today`).
 */
export function triggered(
  columns: readonly Column[],
  table: Table,
  before: readonly string[] | null,
  after: readonly string[],
  touched: ReadonlySet<number>,
  today: DateVal | null,
  off: readonly number[],
  read: (i: number, value: string, current: string) => string,
): [number, string][] {
  const out: [number, string][] = [];
  for (const [i, col] of columns.entries()) {
    const w = col.when;
    if (!w || col.calc !== undefined || touched.has(i)) continue;
    const was = before !== null && evaluate(w.test, before, table, today, off);
    const now = evaluate(w.test, after, table, today, off);
    const set = !was && now ? w.then : was && !now ? w.else : undefined;
    if (set === undefined) continue;
    const value = read(i, set, after[i] ?? "");
    if (value !== (after[i] ?? "")) out.push([i, value]);
  }
  return out;
}

/** A rating cell's stars: a whole number, or stars written out (`★★★`, D109). */
export function ratingOf(v: string): number | null {
  const t = v.trim();
  if (t !== "" && /^[★*]+$/.test(t)) return [...t].length;
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** Yes/no columns: `bool`, and `toggle` (a switch). */
export function isBool(col: Column): boolean {
  return col.type === "bool" || col.type === "toggle";
}

export type Test =
  | { col: string; op?: undefined; values?: undefined }
  | { col: string; op: Op; values: string[] }
  | { and: Test[] }
  | { or: Test[] }
  | { not: Test };

export interface Chip {
  text: string;
  test: Test;
  /** Made by a column's menu (D154): the column, and the values ticked (`""`: an empty cell). */
  auto?: string;
  values?: string[];
}

export interface ViewOptions {
  kind: Kind;
  by: string | null;
  /** The end of a range, `to COLUMN` (D104); absent when the view has none. */
  to?: string | null;
  group: string | null;
  sort: [string, "asc" | "desc"][];
  filter: Chip[];
  columns: string[];
  page: number | null;
  search: string | null;
  totals: [Agg, string | null][];
  title: string | null;
  /** `plain`: part of a finished page, with no bar and totals without their words. */
  plain?: boolean;
  /** `find`: a plain view keeps a box to search it and its tags to pick from (D198). */
  find?: boolean;
  /** A chart view's type (D134): only on a chart. */
  chart?: "bar" | "hbar" | "line" | "area" | "pie" | "donut";
  /** How a chart groups a date column (`by due month`, D134); absent when not written. */
  period?: "day" | "week" | "month" | "quarter" | "year";
  /** `readonly` (D154): the view changes no record. */
  readonly?: boolean;
  /** `locked` (true): the view's line is never rewritten; `unlocked` (false): it is, at once. */
  locked?: boolean;
  /** `views a, b` (D154): the kinds offered, in order; empty offers no other. */
  views?: Kind[];
  /** `editors ana, tom` (D178): the people who change records here; absent: anyone. */
  editors?: string[];
  /** Set by the view where the person at the keyboard is not one of `editors`: who they are. */
  only?: string[];
  /** `as form sections` or `as form steps` (D174): how a form's groups are gone through. */
  flow?: "sections" | "steps";
  /** `linked card|line|none` (D213): how a form shows the record a picked value names; a line when left out. */
  linked?: "card" | "line" | "none";
  /** `layout Client: name | email, notes` (D170): a form's lines, in order. */
  layout?: FormLine[];
  /** `limit 3` or `limit doing 3` (D249): the cards a board's column should hold; null is every column's. */
  limits?: [string | null, number][];
  /** `tone COLUMN` (D249): the column whose value colours a board's cards. */
  tone?: string | null;
  /** `link NAME` (D250): the column a flow's arrows come from, or a table of links. */
  link?: string;
  /** `as flow down` or `as flow across` (D250). */
  direction?: "down" | "across";
  /** `when TEST -> LOOK` (D259): rules that colour, embolden, fade or mark records, as written. */
  when?: string[];
  /** `button Watered runs watered` (D267): `[label, action]`, drawn on each record. */
  buttons?: [string, string][];
}

export interface Payload {
  /** `query` (D155): the view shows a query of `name`, under this name of its own. */
  source: { name: string | null; query?: string; file: string | null; format: Format; body: [number, number]; view: [number, number] };
  columns: Column[];
  /** `[start, end, cell, cell, ...]`: UTF-8 byte span in its text, then one cell per column. */
  records: (number | string)[][];
  view: ViewOptions;
  /** The document's days off (`set holidays`, D119), ISO dates; working days skip them. */
  holidays?: string[];
  /** The tables a form's layout names as lines (D172). */
  related?: Related[];
  /** The tables a change of this one starts a record in (D176), without their records. */
  starts?: Related[];
  /** The cells that hold what their column follows (D175), as `[record, column]`. */
  followed?: [number, number][];
  /** Dates written as links to other dates (D225), as `[record, column, "as written"]`. */
  linked?: [number, number, string][];
}

/** One record, as the client uses it. */
export interface Row {
  /** Position in the payload (text order). */
  index: number;
  start: number;
  end: number;
  cells: string[];
  /** The columns whose cell was written empty and holds what the column follows (D175). */
  followed?: Set<number>;
  /** The date cells written as links (`+4wd`, `&+2d`, D225): what was written, by column. */
  linked?: Map<number, string>;
}

export function rowsOf(p: Payload): Row[] {
  const rows: Row[] = p.records.map((r, index) => ({
    index,
    start: r[0] as number,
    end: r[1] as number,
    cells: r.slice(2).map((c) => String(c)),
  }));
  // The cells written empty that hold what their column follows (D175).
  for (const [i, j] of p.followed ?? []) {
    const row = rows[i];
    if (row) (row.followed ??= new Set()).add(j);
  }
  for (const [i, j, raw] of p.linked ?? []) {
    const row = rows[i];
    if (row) (row.linked ??= new Map()).set(j, raw);
  }
  return rows;
}

// ------------------------------------------------------------------ exact decimals

/** An exact decimal `m / 10^s` (D80: at most 15 digits before and after the point). */
export interface Dec {
  m: bigint;
  s: number;
}

const MAX_DIGITS = 15;
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d{1,4})?$/;

export function parseDec(text: string): Dec | null {
  const v = text.trim();
  if (!NUMBER.test(v)) return null;
  const neg = v.startsWith("-");
  const body = v.replace(/^[+-]/, "");
  const [mant = "", expText] = body.split(/[eE]/);
  const exp = expText === undefined ? 0 : Number(expText);
  const [int = "", frac = ""] = mant.split(".");
  const digits = `${int}${frac}`.replace(/^0+/, "");
  if (digits.length > 40) return null;
  let scale = frac.length - exp;
  let m = digits === "" ? 0n : BigInt(digits);
  if (scale < 0) {
    if (-scale > 2 * MAX_DIGITS) return null;
    m *= 10n ** BigInt(-scale);
    scale = 0;
  }
  if (scale > MAX_DIGITS) return null;
  if (m / 10n ** BigInt(scale) >= 10n ** BigInt(MAX_DIGITS)) return null;
  return { m: neg ? -m : m, s: scale };
}

function at(d: Dec, s: number): bigint {
  return d.m * 10n ** BigInt(s - d.s);
}

export function cmpDec(a: Dec, b: Dec): number {
  const s = Math.max(a.s, b.s);
  const x = at(a, s);
  const y = at(b, s);
  return x < y ? -1 : x > y ? 1 : 0;
}

export function decText(d: Dec): string {
  const neg = d.m < 0n;
  let digits = (neg ? -d.m : d.m).toString();
  if (digits.length <= d.s) digits = "0".repeat(d.s + 1 - digits.length) + digits;
  const split = digits.length - d.s;
  const int = digits.slice(0, split);
  const frac = digits.slice(split);
  const sign = neg && d.m !== 0n ? "-" : "";
  return frac ? `${sign}${int}.${frac}` : `${sign}${int}`;
}

export function sumDec(values: Dec[]): Dec {
  const s = values.reduce((acc, d) => Math.max(acc, d.s), 0);
  return { m: values.reduce((acc, d) => acc + at(d, s), 0n), s };
}

export function avgDec(values: Dec[]): Dec | null {
  if (values.length === 0) return null;
  const total = sumDec(values);
  const n = BigInt(values.length);
  const num = total.m * 100n;
  let q = num / n;
  const r = num % n;
  const abs = (x: bigint) => (x < 0n ? -x : x);
  if (abs(r) * 2n >= abs(n)) q += num < 0n ? -1n : 1n;
  const d: Dec = { m: q, s: total.s + 2 };
  while (d.s > total.s && d.m % 10n === 0n) {
    d.m /= 10n;
    d.s -= 1;
  }
  return d;
}

// ------------------------------------------------------------------ dates

export interface DateVal {
  /** Milliseconds since 1970-01-01T00:00Z (a date is its day at 00:00 UTC). */
  key: number;
  ymd: [number, number, number];
  hasTime: boolean;
}

export function daysInMonth(y: number, m: number): number {
  if (m === 2) return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(m) ? 30 : m >= 1 && m <= 12 ? 31 : 0;
}

/** Days since 1970-01-01 of a proleptic Gregorian date. */
export function daysFromCivil(y0: number, m: number, d: number): number {
  const y = y0 - (m <= 2 ? 1 : 0);
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m > 2 ? m - 3 : m + 9) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civilFromDays(z0: number): [number, number, number] {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [y + (m <= 2 ? 1 : 0), m, d];
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?(Z|[+-]\d{2}:\d{2})?)?$/;

export function parseDate(text: string): DateVal | null {
  const m = DATE.exec(text.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  const days = daysFromCivil(y, mo, d);
  if (m[4] === undefined) return { key: days * 86400000, ymd: [y, mo, d], hasTime: false };
  const hh = Number(m[4]);
  const mm = Number(m[5]);
  const ss = m[6] === undefined ? 0 : Number(m[6]);
  if (hh > 23 || mm > 59 || ss > 59) return null;
  const ms = m[7] === undefined ? 0 : Number(m[7].slice(0, 3).padEnd(3, "0"));
  let offset = 0;
  const z = m[8];
  if (z !== undefined && z !== "Z") {
    const oh = Number(z.slice(1, 3));
    const om = Number(z.slice(4, 6));
    if (oh > 23 || om > 59) return null;
    offset = (z[0] === "-" ? -1 : 1) * (oh * 60 + om);
  }
  const secs = days * 86400 + hh * 3600 + mm * 60 + ss - offset * 60;
  return { key: secs * 1000 + ms, ymd: [y, mo, d], hasTime: true };
}

export function isoDate(ymd: readonly [number, number, number]): string {
  const [y, m, d] = ymd;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The reader's date, as the engine's host variable `today` would be (D81). */
export function localToday(now = new Date()): DateVal {
  const ymd: [number, number, number] = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  return { key: daysFromCivil(...ymd) * 86400000, ymd, hasTime: false };
}

// ------------------------------------------------------------------ other types

const TRUE = new Set(["yes", "true", "y", "x", "1"]);
const FALSE = new Set(["no", "false", "n", "0"]);

export function parseBool(v: string): boolean | null {
  const t = v.trim().toLowerCase();
  return TRUE.has(t) ? true : FALSE.has(t) ? false : null;
}

export function listItems(v: string): string[] {
  return v
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

const SCHEMES = new Set(["http", "https", "mailto", "tel", "ftp"]);

/** D43 on `a href`: an allowed scheme or relative. */
export function urlOk(v: string): boolean {
  // eslint-disable-next-line no-control-regex
  const clean = v.replace(/[\x00-\x20\x7f]/g, "");
  const colon = clean.indexOf(":");
  if (colon < 0) return true;
  const before = clean.slice(0, colon);
  if (/[/?#]/.test(before)) return true;
  return SCHEMES.has(before.toLowerCase());
}

/**
 * Why a non-empty, trimmed cell breaks its column's `min`, `max` or `pattern` (D179), in the
 * engine's words, or null. A limit is a number, a date, or for text a count of characters.
 */
export function breaks(col: Column, v: string): string | null {
  const text = col.type !== "number" && col.type !== "rating" && col.type !== "date";
  for (const [limit, low] of [[col.atLeast, true], [col.atMost, false]] as const) {
    if (limit === undefined) continue;
    let order: number | null = null;
    if (col.type === "number" || col.type === "rating") {
      const a = parseDec(v);
      const b = parseDec(limit);
      order = a && b ? cmpDec(a, b) : null;
    } else if (col.type === "date") {
      const a = parseDate(v);
      const b = parseDate(limit);
      order = a && b ? a.key - b.key : null;
    } else if (/^\d+$/.test(limit.trim())) order = [...v].length - Number(limit);
    if (order === null) continue;
    if (low && order < 0) return text ? `'${v}' is shorter than ${limit} characters` : `'${v}' is less than ${limit}`;
    if (!low && order > 0) return text ? `'${v}' is longer than ${limit} characters` : `'${v}' is more than ${limit}`;
  }
  const p = col.pattern;
  if (p !== undefined) {
    const chars = [...v];
    const mask = [...p];
    const fits = chars.length === mask.length && chars.every((c, k) => (mask[k] === "A" ? /\p{L}/u.test(c) : mask[k] === "9" ? /[0-9]/.test(c) : mask[k] === "*" || c === mask[k]));
    if (!fits) return `'${v}' does not fit the pattern ${p}`;
  }
  return null;
}

/** True when a non-empty, trimmed cell fits its column (D80) and its limits (D179). */
export function accepts(col: Column, v: string): boolean {
  return fitsType(col, v) && (col.warn === true || breaks(col, v) === null);
}

/** What a `warn` column says of a value outside its limits (D209); null when it has nothing to say. */
export function caution(col: Column, v: string): string | null {
  return col.warn === true && v !== "" && fitsType(col, v) ? breaks(col, v) : null;
}

/** True when a non-empty, trimmed cell fits its column's type (D80). */
export function fitsType(col: Column, v: string): boolean {
  switch (col.type) {
    case "number":
      return parseDec(v) !== null;
    case "date":
      // A link to other dates (`+4wd`, `&+2d`, D225) is worked out by the engine.
      return parseDate(v) !== null || parseLink(v) !== null;
    case "bool":
    case "toggle":
      return parseBool(v) !== null;
    case "rating": {
      const n = ratingOf(v);
      return n !== null && n <= (col.max ?? 5);
    }
    case "choice":
      return (col.choices ?? []).includes(v);
    case "url":
      return urlOk(v);
    // A signature (D258): pen lines and the date, in its own shape and size.
    case "signature":
      return isSignatureCell(v);
    default:
      return true;
  }
}

/** The warning the engine gives a bad cell, for form validation. */
export function badMessage(col: Column, v: string): string {
  if (fitsType(col, v)) return col.warn === true ? "" : (breaks(col, v) ?? "");
  switch (col.type) {
    case "number":
      return `'${v}' is not a number`;
    case "date":
      return `'${v}' is not a date`;
    case "bool":
    case "toggle":
      return `'${v}' is not yes or no`;
    case "rating":
      return `'${v}' is not a rating from 0 to ${col.max ?? 5}`;
    case "choice":
      return `'${v}' is not one of ${(col.choices ?? []).join(", ")}`;
    case "url":
      return `unsafe url '${v}'`;
    case "signature":
      return `'${v.slice(0, 40)}' is not a signature`;
    default:
      return "";
  }
}

export function textCmp(a: string, b: string): number {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  if (x !== y) return x < y ? -1 : 1;
  return a === b ? 0 : a < b ? -1 : 1;
}

function sign(n: number): number {
  return n < 0 ? -1 : n > 0 ? 1 : 0;
}

/** Orders two non-empty cells that both fit (or both do not fit) the column (D80). */
export function order(col: Column, a: string, b: string): number {
  // By type alone: a value outside its limits (D179) still sorts as what it is.
  const fa = fitsType(col, a);
  const fb = fitsType(col, b);
  if (fa !== fb) return fa ? -1 : 1;
  if (!fa) return textCmp(a, b);
  switch (col.type) {
    case "number":
      return cmpDec(parseDec(a) as Dec, parseDec(b) as Dec);
    case "date":
      return sign((parseDate(a) as DateVal).key - (parseDate(b) as DateVal).key);
    case "bool":
    case "toggle":
      return sign(Number(parseBool(a)) - Number(parseBool(b)));
    case "rating":
      return sign((ratingOf(a) ?? 0) - (ratingOf(b) ?? 0));
    case "choice": {
      const c = col.choices ?? [];
      return sign(c.indexOf(a) - c.indexOf(b));
    }
    default:
      return textCmp(a, b);
  }
}

// ------------------------------------------------------------------ filters (D81)

export interface Table {
  columns: Column[];
  /** Column index by name (exact, then the only case-insensitive match). */
  index(name: string): number;
}

export function tableOf(columns: Column[]): Table {
  return {
    columns,
    index(name) {
      const exact = columns.findIndex((c) => c.name === name);
      if (exact >= 0) return exact;
      const lower = name.toLowerCase();
      const hits = columns.map((c, i) => (c.name.toLowerCase() === lower ? i : -1)).filter((i) => i >= 0);
      return hits.length === 1 ? (hits[0] as number) : -1;
    },
  };
}

function valueDate(v: string, today: DateVal | null, off: readonly number[] = []): DateVal | null | "skip" {
  const rel = relative(v);
  if (rel) {
    if (!today) return "skip";
    const day = shiftDay(Math.floor(today.key / 86400000), rel[0], rel[1], off);
    return day === null ? null : { key: day * 86400000, ymd: civilFromDays(day), hasTime: false };
  }
  return parseDate(v);
}

/** How a cell compares with a value: a number, `null` (cannot compare) or `"skip"` (not applied). */
function compare(col: Column, cell: string, v: string, today: DateVal | null, off: readonly number[] = []): number | null | "skip" {
  switch (col.type) {
    case "number": {
      const a = parseDec(cell);
      const b = parseDec(v);
      return a && b ? cmpDec(a, b) : null;
    }
    case "date": {
      const c = parseDate(cell);
      if (!c) return null;
      const val = valueDate(v, today, off);
      if (val === "skip") return "skip";
      if (!val) return null;
      if (val.hasTime) return sign(c.key - val.key);
      const [y, m, d] = c.ymd;
      const [vy, vm, vd] = val.ymd;
      return sign(y - vy || m - vm || d - vd);
    }
    case "bool":
    case "toggle": {
      const a = parseBool(cell);
      const b = parseBool(v);
      return a === null || b === null ? null : sign(Number(a) - Number(b));
    }
    case "rating": {
      const a = ratingOf(cell);
      const b = ratingOf(v);
      return a === null || b === null ? null : sign(a - b);
    }
    case "choice": {
      const c = col.choices ?? [];
      const a = c.indexOf(cell);
      const b = c.indexOf(v);
      return a < 0 || b < 0 ? null : sign(a - b);
    }
    case "list": {
      const lv = v.toLowerCase();
      if (listItems(cell).some((i) => i.toLowerCase() === lv)) return 0;
      const o = textCmp(cell.toLowerCase(), lv);
      return o === 0 ? -1 : o;
    }
    default: {
      const x = cell.toLowerCase();
      const y = v.toLowerCase();
      return x < y ? -1 : x > y ? 1 : 0;
    }
  }
}

function contains(col: Column, cell: string, v: string): boolean {
  const lv = v.toLowerCase();
  if (col.type === "list") return listItems(cell).some((i) => i.toLowerCase().includes(lv));
  return cell.toLowerCase().includes(lv);
}

/** Evaluates a test on one record (D81). `today` is the reader's date. */
/** Whether a record passes a test. `off` are the document's holidays (D119), sorted day numbers. */
export function evaluate(t: Test, cells: readonly string[], table: Table, today: DateVal | null, off: readonly number[] = []): boolean {
  if ("and" in t) return t.and.every((x) => evaluate(x, cells, table, today, off));
  if ("or" in t) return t.or.some((x) => evaluate(x, cells, table, today, off));
  if ("not" in t) return !evaluate(t.not, cells, table, today, off);
  const i = table.index(t.col);
  const col = table.columns[i] ?? { name: t.col, type: "text" as const };
  const cell = (cells[i] ?? "").trim();
  if (t.op === undefined) return isBool(col) ? parseBool(cell) === true : col.type === "rating" ? (ratingOf(cell) ?? 0) > 0 : cell !== "";
  const values = t.values;
  if (!today && col.type === "date" && values.some((v) => relative(v) !== null)) return true;
  if (cell === "") return t.op === "!=";
  switch (t.op) {
    case "=":
      return values.some((v) => {
        const o = compare(col, cell, v, today, off);
        return o === "skip" || o === 0;
      });
    case "!=":
      return values.every((v) => compare(col, cell, v, today, off) !== 0);
    case "contains":
      return values.some((v) => contains(col, cell, v));
    default: {
      const o = compare(col, cell, values[0] ?? "", today, off);
      if (o === null) return false;
      if (o === "skip") return true;
      return t.op === "<" ? o < 0 : t.op === "<=" ? o <= 0 : t.op === ">" ? o > 0 : o >= 0;
    }
  }
}

/** A small parser for filters typed in the client (the chip builder), same grammar as D81. */
export function parseFilter(text: string, table: Table): { terms: Chip[] } | { error: string } {
  const toks = tokenize(text);
  let i = 0;
  const peek = () => toks[i];
  const wordIs = (w: string) => peek()?.kind === "word" && peek()?.text === w;
  const fail = (message: string): never => {
    throw new FilterError(message);
  };
  const needMore = (after: string) => {
    if (!peek()) fail(`expected a column after '${after}'`);
  };
  const orExpr = (): Test => {
    const alts = [andExpr()];
    while (wordIs("or")) {
      i++;
      needMore("or");
      alts.push(andExpr());
    }
    return alts.length === 1 ? (alts[0] as Test) : { or: alts };
  };
  const andExpr = (): Test => {
    const all = [unary()];
    while (wordIs("and")) {
      i++;
      needMore("and");
      all.push(unary());
    }
    return all.length === 1 ? (all[0] as Test) : { and: all };
  };
  const unary = (): Test => {
    if (wordIs("not")) {
      i++;
      needMore("not");
      return { not: unary() };
    }
    if (peek()?.kind === "(") {
      i++;
      needMore("(");
      const e = orExpr();
      if (peek()?.kind === ")") {
        i++;
        return e;
      }
      return fail("expected ')'");
    }
    return test();
  };
  const test = (): Test => {
    const t = peek();
    if (!t) return fail("expected a column");
    const isName = t.kind === "quoted" || (t.kind === "word" && !["and", "or", "not", "contains"].includes(t.text));
    if (!isName) return fail(`expected a column, found '${t.text}'`);
    const ci = table.index(t.text);
    if (ci < 0) return fail(`unknown column '${t.text}'`);
    const col = table.columns[ci] as Column;
    i++;
    const o = peek();
    let op: Op | null = null;
    if (o?.kind === "op") op = o.text as Op;
    else if (o?.kind === "word" && o.text === "contains") op = "contains";
    if (!op) return { col: col.name };
    i++;
    const values: string[] = [];
    for (;;) {
      const v = peek();
      if (!v || (v.kind !== "word" && v.kind !== "quoted")) return fail(`expected a value after '${values.length ? "|" : op}'`);
      i++;
      const ok =
        col.type === "date" ? parseDate(v.text) !== null || relative(v.text) !== null : col.type === "text" || col.type === "list" || col.type === "url" || accepts(col, v.text);
      if (!ok) fail(`${badMessage(col, v.text)} (column '${col.name}')`);
      values.push(v.text);
      if (peek()?.kind === "|") {
        if (op !== "=" && op !== "!=" && op !== "contains") fail("'|' needs =, != or contains");
        i++;
        continue;
      }
      break;
    }
    return { col: col.name, op, values };
  };
  try {
    const terms: { from: number; to: number; test: Test }[] = [];
    for (;;) {
      const from = i;
      const e = unary();
      terms.push({ from, to: i, test: e });
      if (wordIs("and")) {
        i++;
        needMore("and");
        continue;
      }
      break;
    }
    if (wordIs("or")) {
      const first = terms.splice(0).map((t) => t.test);
      const alts: Test[] = [first.length === 1 ? (first[0] as Test) : { and: first }];
      while (wordIs("or")) {
        i++;
        needMore("or");
        alts.push(andExpr());
      }
      terms.push({ from: 0, to: i, test: { or: alts } });
    }
    if (peek()) fail(`unexpected '${(peek() as Tok).text}'`);
    return { terms: terms.map((t) => ({ text: text.slice(toks[t.from]?.start ?? 0, toks[t.to - 1]?.end ?? 0), test: t.test })) };
  } catch (e) {
    if (e instanceof FilterError) return { error: e.message };
    throw e;
  }
}

class FilterError extends Error {}

interface Tok {
  kind: "word" | "quoted" | "op" | "(" | ")" | "|" | ",";
  text: string;
  start: number;
  end: number;
}

/** The engine's view tokenizer (D80, D81). */
export function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i] as string;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const start = i;
    if (c === "(" || c === ")" || c === "|" || c === ",") {
      out.push({ kind: c, text: c, start, end: i + 1 });
      i++;
    } else if (c === "!" && s[i + 1] === "=") {
      out.push({ kind: "op", text: "!=", start, end: i + 2 });
      i += 2;
    } else if (c === "<" || c === ">") {
      const eq = s[i + 1] === "=";
      out.push({ kind: "op", text: eq ? `${c}=` : c, start, end: i + (eq ? 2 : 1) });
      i += eq ? 2 : 1;
    } else if (c === "=") {
      out.push({ kind: "op", text: "=", start, end: i + 1 });
      i++;
    } else if (c === '"') {
      let text = "";
      let j = i + 1;
      for (; j < s.length; j++) {
        const ch = s[j] as string;
        if (ch === '"') break;
        if (ch === "\\" && (s[j + 1] === '"' || s[j + 1] === "\\")) {
          text += s[j + 1];
          j++;
        } else text += ch;
      }
      const end = Math.min(j + 1, s.length);
      out.push({ kind: "quoted", text, start, end });
      i = end;
    } else {
      let j = i;
      while (j < s.length && !/[\s,()|"=<>]/.test(s[j] as string) && !(s[j] === "!" && s[j + 1] === "=")) j++;
      out.push({ kind: "word", text: s.slice(i, j), start, end: j });
      i = j;
    }
  }
  return out;
}

// ------------------------------------------------------------------ the pipeline

export interface State {
  kind: Kind;
  sort: [string, "asc" | "desc"][];
  chips: Chip[];
  search: string;
  page: number;
  /** Rows per page (0: all, virtualised). */
  pageSize: number;
  /** Month shown by a calendar: [year, month]. */
  month: [number, number] | null;
  /** A board's columns folded shut (D249), by value, lower case. */
  folded?: string[];
  /** How a calendar shows (D259): a month, a week, a day or an agenda list. */
  calMode?: "month" | "week" | "day" | "agenda";
  /** The day a calendar is at (days since 1970-01-01). */
  calDay?: number;
}

/** Filters, searches and sorts (D80, D82). */
export function visibleRows(rows: readonly Row[], table: Table, shown: readonly number[], st: State, today: DateVal | null, off: readonly number[] = []): Row[] {
  const q = st.search.trim().toLowerCase();
  const out = rows.filter(
    (r) =>
      st.chips.every((c) => evaluate(c.test, r.cells, table, today, off)) &&
      (q === "" || shown.some((i) => (r.cells[i] ?? "").toLowerCase().includes(q))),
  );
  const keys = st.sort.map(([name, dir]) => [table.index(name), dir === "desc"] as const).filter(([i]) => i >= 0);
  if (keys.length === 0) return out;
  // Keys are computed once per record, not per comparison (10 000 records sort in a few ms).
  const cols = keys.map(([i, desc]) => ({ desc, keys: new Map(out.map((r) => [r, sortKey(table.columns[i] as Column, r.cells[i] ?? "")])) }));
  return out.sort((a, b) => {
    for (const { desc, keys: m } of cols) {
      const x = m.get(a) as SortKey;
      const y = m.get(b) as SortKey;
      if (x.rank !== y.rank) return x.rank - y.rank;
      if (x.rank === 2) continue;
      let o = x.k < y.k ? -1 : x.k > y.k ? 1 : 0;
      if (o === 0) o = x.raw === y.raw ? 0 : x.raw < y.raw ? -1 : 1;
      if (o !== 0) return desc ? -o : o;
    }
    return 0;
  });
}

/** A cell's place in a sort (D80): fitting values by type (rank 0), others by text (1), empty (2). */
export interface SortKey {
  rank: 0 | 1 | 2;
  k: bigint | number | string;
  raw: string;
}

export function sortKey(col: Column, value: string): SortKey {
  const v = value.trim();
  if (v === "") return { rank: 2, k: "", raw: "" };
  if (!fitsType(col, v)) return { rank: 1, k: v.toLowerCase(), raw: v };
  switch (col.type) {
    case "number": {
      const d = parseDec(v) as Dec;
      return { rank: 0, k: d.m * 10n ** BigInt(MAX_DIGITS - d.s), raw: "" };
    }
    case "date":
      return { rank: 0, k: (parseDate(v) as DateVal).key, raw: "" };
    case "bool":
    case "toggle":
      return { rank: 0, k: parseBool(v) ? 1 : 0, raw: "" };
    case "rating":
      return { rank: 0, k: ratingOf(v) ?? 0, raw: "" };
    case "choice":
      return { rank: 0, k: (col.choices ?? []).indexOf(v), raw: "" };
    default:
      return { rank: 0, k: v.toLowerCase(), raw: v };
  }
}

/** Groups by column `i` (D82): choices in order (all of them for a board), then first appearance, then empty. */
export function groupRows(rows: readonly Row[], col: Column, i: number, allChoices: boolean): { value: string; rows: Row[] }[] {
  const groups: { value: string; rows: Row[] }[] = (col.type === "choice" ? (col.choices ?? []) : []).map((value) => ({ value, rows: [] }));
  const none: Row[] = [];
  for (const r of rows) {
    const v = (r.cells[i] ?? "").trim();
    if (v === "") {
      none.push(r);
      continue;
    }
    const g = groups.find((x) => x.value === v);
    if (g) g.rows.push(r);
    else groups.push({ value: v, rows: [r] });
  }
  const kept = allChoices ? groups : groups.filter((g) => g.rows.length > 0);
  if (none.length > 0) kept.push({ value: "", rows: none });
  return kept;
}

export function records(n: number): string {
  return n === 1 ? "1 record" : `${n} records`;
}

/** One total over `rows` (D82), or `null` when it has no values. */
export function total(rows: readonly Row[], table: Table, agg: Agg, colName: string | null): string | null {
  if (agg === "count") return records(rows.length);
  const i = colName === null ? -1 : table.index(colName);
  const col = table.columns[i];
  if (!col) return null;
  const cells = rows
    .map((r) => (r.cells[i] ?? "").trim())
    .filter((v) => v !== "" && fitsType(col, v))
    // A rating counts its stars (`★★★` is 3).
    .map((v) => (col.type === "rating" ? String(ratingOf(v) ?? v) : v));
  if (agg === "sum" || agg === "avg") {
    const ds = cells.map((v) => parseDec(v) as Dec);
    if (agg === "sum") return decText(sumDec(ds));
    const a = avgDec(ds);
    return a ? decText(a) : null;
  }
  if (cells.length === 0) return null;
  return cells.reduce((best, v) => {
    const o = order(col, v, best);
    return (agg === "min" ? o < 0 : o > 0) ? v : best;
  });
}
