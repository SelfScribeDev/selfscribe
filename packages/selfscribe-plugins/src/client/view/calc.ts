/**
 * Calculated columns (D120, D139), the client half: the same closed language as the engine's
 * (`selfscribe-plugins` `data/calc.rs`): numbers, amounts (`3w`, `10wd`), dates, `today`, text
 * in single quotes and the record's earlier columns, with `+ - * /`, comparisons, `and`, `or`,
 * `not`, parentheses and a fixed set of functions (`if`, `round`, `min`, `max`, `abs`,
 * `concat`, `join`, `days`, `today()`). The engine fills every value in the payload; the client
 * computes them again when a record changes, and fills `today` when the host gave the engine no
 * date. Lookups (`client.email`) and totals over related rows (`sum(jobs.total)`) need another
 * table, so they keep the engine's value. Both halves meet in `spec/conformance/data/vectors.json`.
 */
import { civilFromDays, cmpDec, isoDate, parseBool, parseDate, parseDec, decText, ratingOf, type Column, type Dec } from "./model.js";
import { parseAmount, shiftDay, type Amount } from "./dates.js";

type CmpOp = "=" | "!=" | "<" | "<=" | ">" | ">=";

type Ex =
  | { k: "num"; d: Dec }
  | { k: "amount"; a: Amount }
  | { k: "today" }
  | { k: "date"; day: number }
  | { k: "text"; t: string }
  | { k: "col"; c: number }
  | { k: "look"; c: number; f: string }
  | { k: "agg"; f: "sum" | "avg" | "count"; table: string; col: string | null }
  | { k: "neg"; x: Ex }
  | { k: "not"; x: Ex }
  | { k: "logic"; op: "and" | "or"; a: Ex; b: Ex }
  | { k: "cmp"; op: CmpOp; a: Ex; b: Ex }
  | { k: "call"; f: Fn; args: Ex[] }
  | { k: "bin"; op: "+" | "-" | "*" | "/"; a: Ex; b: Ex };

/** The functions (D139), with how many values each takes. */
const FUNCTIONS = {
  if: [2, 3],
  round: [1, 2],
  min: [1, 99],
  max: [1, 99],
  abs: [1, 1],
  concat: [1, 99],
  join: [2, 99],
  days: [2, 2],
  today: [0, 0],
} as const;
type Fn = keyof typeof FUNCTIONS;
const AGGREGATES = new Set(["sum", "avg", "count"]);

type Tok = { t: "num" | "name" | "quoted" | "text"; v: string } | { t: "date"; day: number } | { t: "sym"; v: string };

function lex(s: string): Tok[] | null {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i] as string;
    if (/\s/.test(c)) i += 1;
    else if (/\d/.test(c) || (c === "." && /\d/.test(s[i + 1] ?? ""))) {
      const date = s.slice(i, i + 10);
      const d = date[4] === "-" ? parseDate(date) : null;
      if (d) {
        out.push({ t: "date", day: Math.floor(d.key / 86400000) });
        i += 10;
        continue;
      }
      const m = /^[A-Za-z0-9.]+/.exec(s.slice(i)) as RegExpExecArray;
      out.push({ t: "num", v: m[0] });
      i += m[0].length;
    } else if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z0-9_]+/.exec(s.slice(i)) as RegExpExecArray;
      out.push({ t: "name", v: m[0] });
      i += m[0].length;
    } else if (c === '"') {
      const end = s.indexOf('"', i + 1);
      if (end < 0) return null;
      out.push({ t: "quoted", v: s.slice(i + 1, end) });
      i = end + 1;
    } else if (c === "'") {
      // Text in single quotes; two quotes stand for one ('it''s').
      let j = i + 1;
      let text = "";
      for (;;) {
        if (j >= s.length) return null;
        if (s[j] === "'") {
          if (s[j + 1] === "'") {
            text += "'";
            j += 2;
            continue;
          }
          break;
        }
        text += s[j];
        j += 1;
      }
      out.push({ t: "text", v: text });
      i = j + 1;
    } else if ((c === "<" || c === ">" || c === "!") && s[i + 1] === "=") {
      out.push({ t: "sym", v: `${c}=` });
      i += 2;
    } else if ("+-*/().,;=<>".includes(c)) {
      out.push({ t: "sym", v: c });
      i += 1;
    } else return null;
  }
  return out;
}

/** The index of a column: exact, else the only one equal ignoring case (D80). */
function colIndex(columns: readonly Column[], name: string): number {
  const exact = columns.findIndex((c) => c.name === name);
  if (exact >= 0) return exact;
  const lower = name.toLowerCase();
  const hits = columns.map((c, i) => (c.name.toLowerCase() === lower ? i : -1)).filter((i) => i >= 0);
  return hits.length === 1 ? (hits[0] as number) : -1;
}

/** Parses an expression over `columns` (the calculated column's earlier ones); null if it does not parse. */
export function parseCalc(text: string, columns: readonly Column[]): Ex | null {
  const toks = lex(text);
  if (!toks) return null;
  let pos = 0;
  const sym = (v: string) => {
    const t = toks[pos];
    return t?.t === "sym" && t.v === v;
  };
  const word = (v: string) => {
    const t = toks[pos];
    return t?.t === "name" && t.v === v;
  };
  const fail = (): never => {
    throw new Error("calc");
  };
  const args = (): Ex[] => {
    // After the "(": values separated by "," or ";", up to ")".
    const out: Ex[] = [];
    if (sym(")")) {
      pos += 1;
      return out;
    }
    for (;;) {
      out.push(expr());
      if (sym(",") || sym(";")) {
        pos += 1;
        continue;
      }
      if (!sym(")")) fail();
      pos += 1;
      return out;
    }
  };
  const factor = (): Ex => {
    const t = toks[pos++] ?? fail();
    if (t.t === "sym") {
      if (t.v === "-") return { k: "neg", x: factor() };
      if (t.v === "(") {
        const e = expr();
        if (!sym(")")) fail();
        pos += 1;
        return e;
      }
      return fail();
    }
    if (t.t === "num") {
      const d = parseDec(t.v);
      if (d) return { k: "num", d };
      const a = parseAmount(t.v);
      return a ? { k: "amount", a } : fail();
    }
    if (t.t === "date") return { k: "date", day: t.day };
    if (t.t === "text") return { k: "text", t: t.v };
    if (t.t === "name" && t.v === "not") return { k: "not", x: cmp() };
    if (t.t === "name" && sym("(")) {
      pos += 1;
      const name = t.v.toLowerCase();
      if (AGGREGATES.has(name)) {
        // sum(jobs.total), avg(jobs.hours), count(jobs): the rows of another table that point here.
        const table = toks[pos++];
        if (!table || (table.t !== "name" && table.t !== "quoted")) fail();
        let col: string | null = null;
        if (sym(".")) {
          pos += 1;
          const f = toks[pos++];
          if (!f || (f.t !== "name" && f.t !== "quoted")) fail();
          col = (f as { v: string }).v;
        }
        if (!sym(")")) fail();
        pos += 1;
        if ((name === "count") !== (col === null)) fail();
        return { k: "agg", f: name as "sum" | "avg" | "count", table: (table as { v: string }).v, col };
      }
      if (!(name in FUNCTIONS)) fail();
      const list = args();
      const [lo, hi] = FUNCTIONS[name as Fn];
      if (list.length < lo || list.length > hi) fail();
      if (name === "today") return { k: "today" };
      return { k: "call", f: name as Fn, args: list };
    }
    if (t.t === "name" && t.v === "today") return { k: "today" };
    const c = colIndex(columns, (t as { v: string }).v);
    if (c < 0) fail();
    if (sym(".")) {
      pos += 1;
      const f = toks[pos++];
      if (!f || (f.t !== "name" && f.t !== "quoted")) fail();
      return { k: "look", c, f: (f as { v: string }).v };
    }
    return { k: "col", c };
  };
  const term = (): Ex => {
    let left = factor();
    while (sym("*") || sym("/")) {
      const op = (toks[pos++] as { v: "*" | "/" }).v;
      left = { k: "bin", op, a: left, b: factor() };
    }
    return left;
  };
  const sum = (): Ex => {
    let left = term();
    while (sym("+") || sym("-")) {
      const op = (toks[pos++] as { v: "+" | "-" }).v;
      left = { k: "bin", op, a: left, b: term() };
    }
    return left;
  };
  const cmp = (): Ex => {
    const left = sum();
    const t = toks[pos];
    if (t?.t === "sym" && ["=", "!=", "<", "<=", ">", ">="].includes(t.v)) {
      pos += 1;
      return { k: "cmp", op: t.v as CmpOp, a: left, b: sum() };
    }
    return left;
  };
  const and = (): Ex => {
    let left = cmp();
    while (word("and")) {
      pos += 1;
      left = { k: "logic", op: "and", a: left, b: cmp() };
    }
    return left;
  };
  const expr = (): Ex => {
    let left = and();
    while (word("or")) {
      pos += 1;
      left = { k: "logic", op: "or", a: left, b: and() };
    }
    return left;
  };
  try {
    const e = expr();
    return pos === toks.length ? e : null;
  } catch {
    return null;
  }
}

/** Whether an expression reads another table (the client keeps the engine's value then). */
export function usesLookup(e: Ex): boolean {
  switch (e.k) {
    case "look":
    case "agg":
      return true;
    case "neg":
    case "not":
      return usesLookup(e.x);
    case "bin":
    case "cmp":
    case "logic":
      return usesLookup(e.a) || usesLookup(e.b);
    case "call":
      return e.args.some(usesLookup);
    default:
      return false;
  }
}

/** Whether a form can work `e` out itself (D171): no totals of other rows, and every lookup through a column whose linked records are carried. */
function formCan(e: Ex, columns: readonly Column[]): boolean {
  switch (e.k) {
    case "agg":
      return false;
    case "look":
      return columns[e.c]?.link?.peek !== undefined;
    case "neg":
    case "not":
      return formCan(e.x, columns);
    case "bin":
    case "cmp":
    case "logic":
      return formCan(e.a, columns) && formCan(e.b, columns);
    case "call":
      return e.args.every((a) => formCan(a, columns));
    default:
      return true;
  }
}

/**
 * A form's calculator (D171): like `calculator`, and it reads lookups from the linked records
 * the payload carries. `cols` are the columns it fills; null when there are none.
 */
export function formCalculator(columns: readonly Column[]): {
  cols: ReadonlySet<number>;
  /** The columns that follow a value (D175): `run` fills the ones left empty. */
  follows: ReadonlySet<number>;
  run(cells: string[], today: number | null, off?: readonly number[]): void;
  /** What a column that follows a value would hold for these cells, whatever is typed in it. */
  source(i: number, cells: readonly string[], today: number | null, off?: readonly number[]): string;
} | null {
  const prepared = columns
    .map((col, i) => {
      const text = col.calc ?? col.follows;
      return { i, follow: col.calc === undefined, e: text === undefined ? null : parseCalc(text, columns.slice(0, i)) };
    })
    .filter((x): x is { i: number; follow: boolean; e: Ex } => x.e !== null && formCan(x.e, columns));
  if (prepared.length === 0) return null;
  return {
    cols: new Set(prepared.filter((x) => !x.follow).map((x) => x.i)),
    follows: new Set(prepared.filter((x) => x.follow).map((x) => x.i)),
    run(cells, today, off = []) {
      for (const { i, follow, e } of prepared) if (!follow || (cells[i] ?? "").trim() === "") cells[i] = calcValue(e, columns, cells, today, off);
    },
    source(i, cells, today, off = []) {
      const p = prepared.find((x) => x.i === i);
      return p ? calcValue(p.e, columns, cells, today, off) : "";
    },
  };
}

type Val = { k: "num"; d: Dec } | { k: "date"; day: number } | { k: "amount"; a: Amount } | { k: "text"; t: string } | { k: "bool"; b: boolean };

function typed(col: Column | undefined, cell: string): Val | null {
  const v = cell.trim();
  if (!v) return null;
  if (col?.type === "number") {
    const d = parseDec(v);
    return d ? { k: "num", d } : null;
  }
  if (col?.type === "rating") {
    const n = ratingOf(v);
    return n === null ? null : { k: "num", d: { m: BigInt(n), s: 0 } };
  }
  if (col?.type === "date") {
    const d = parseDate(v);
    return d ? { k: "date", day: Math.floor(d.key / 86400000) } : null;
  }
  if (col?.type === "bool" || col?.type === "toggle") {
    const b = parseBool(v);
    return b === null ? null : { k: "bool", b };
  }
  return { k: "text", t: v };
}

function whole(d: Dec): number | null {
  const p = 10n ** BigInt(d.s);
  return d.m % p === 0n ? Number(d.m / p) : null;
}

/** Exact arithmetic, as the engine's (D120). */
export function arith(op: "+" | "-" | "*" | "/", a: Dec, b: Dec): Dec | null {
  const keep = Math.max(a.s, b.s);
  const at = (d: Dec, s: number) => d.m * 10n ** BigInt(s - d.s);
  let d: Dec;
  if (op === "+") d = { m: at(a, keep) + at(b, keep), s: keep };
  else if (op === "-") d = { m: at(a, keep) - at(b, keep), s: keep };
  else if (op === "*") d = { m: a.m * b.m, s: a.s + b.s };
  else {
    if (b.m === 0n) return null;
    const shift = 15 + b.s;
    const num = shift >= a.s ? a.m * 10n ** BigInt(shift - a.s) : a.m / 10n ** BigInt(a.s - shift);
    let q = num / b.m;
    const r = num % b.m;
    const abs = (x: bigint) => (x < 0n ? -x : x);
    const twice = abs(r) * 2n;
    const den = abs(b.m);
    const neg = num < 0n !== b.m < 0n;
    if (r !== 0n && (twice > den || (twice === den && q % 2n !== 0n))) q += neg ? -1n : 1n;
    d = { m: q, s: 15 };
  }
  while (d.s > keep && d.m % 10n === 0n) d = { m: d.m / 10n, s: d.s - 1 };
  return d;
}

/** `d` with exactly `places` digits after the point, halves rounded away from zero (D139). */
export function roundDec(d: Dec, places: number): Dec {
  if (places >= d.s) return { m: d.m * 10n ** BigInt(places - d.s), s: places };
  const p = 10n ** BigInt(d.s - places);
  const neg = d.m < 0n;
  const abs = neg ? -d.m : d.m;
  let q = abs / p;
  if ((abs % p) * 2n >= p) q += 1n;
  return { m: neg ? -q : q, s: places };
}

/** The words of a value in a text (`concat`, `join`). */
function textOf(v: Val): string {
  if (v.k === "num") return decText(v.d);
  if (v.k === "date") return isoDate(civilFromDays(v.day));
  if (v.k === "text") return v.t;
  if (v.k === "bool") return v.b ? "yes" : "no";
  return "";
}

/** Whether a value counts as yes: an empty value is no, so is 0 and empty text. */
function truthy(v: Val | null): boolean {
  if (!v) return false;
  if (v.k === "bool") return v.b;
  if (v.k === "num") return v.d.m !== 0n;
  if (v.k === "text") return v.t !== "";
  return true;
}

function compare(op: CmpOp, x: Val, y: Val): boolean | null {
  let c: number;
  if (x.k === "num" && y.k === "num") c = cmpDec(x.d, y.d);
  else if (x.k === "date" && y.k === "date") c = x.day - y.day;
  else if ((x.k === "text" && y.k === "text") || (x.k === "bool" && y.k === "bool")) {
    // Text and yes/no are equal or not (text ignoring case); they have no order.
    if (op !== "=" && op !== "!=") return null;
    const same = x.k === "text" && y.k === "text" ? x.t.toLowerCase() === y.t.toLowerCase() : (x as { b: boolean }).b === (y as { b: boolean }).b;
    return op === "=" ? same : !same;
  } else return null;
  switch (op) {
    case "=":
      return c === 0;
    case "!=":
      return c !== 0;
    case "<":
      return c < 0;
    case "<=":
      return c <= 0;
    case ">":
      return c > 0;
    default:
      return c >= 0;
  }
}

function call(f: Fn, args: readonly Ex[], ev: (e: Ex) => Val | null): Val | null {
  switch (f) {
    case "if":
      return truthy(ev(args[0] as Ex)) ? ev(args[1] as Ex) : args[2] ? ev(args[2]) : null;
    case "round": {
      const x = ev(args[0] as Ex);
      if (x?.k !== "num") return null;
      let places = 0;
      if (args[1]) {
        const p = ev(args[1]);
        const n = p?.k === "num" ? whole(p.d) : null;
        if (n === null || n < 0 || n > 15) return null;
        places = n;
      }
      return { k: "num", d: roundDec(x.d, places) };
    }
    case "abs": {
      const x = ev(args[0] as Ex);
      return x?.k === "num" ? { k: "num", d: { m: x.d.m < 0n ? -x.d.m : x.d.m, s: x.d.s } } : null;
    }
    case "min":
    case "max": {
      // Empty values are left out, as a spreadsheet's MIN and MAX do.
      let best: Val | null = null;
      for (const a of args) {
        const v = ev(a);
        if (!v) continue;
        if (v.k !== "num" && v.k !== "date") return null;
        if (best && best.k !== v.k) return null;
        const c = best === null ? 0 : v.k === "num" ? cmpDec(v.d, (best as { d: Dec }).d) : v.day - (best as { day: number }).day;
        if (best === null || (f === "min" ? c < 0 : c > 0)) best = v;
      }
      return best;
    }
    case "concat":
      return { k: "text", t: args.map((a) => {
        const v = ev(a);
        return v ? textOf(v) : "";
      }).join("") };
    case "join": {
      const sep = ev(args[0] as Ex);
      const parts = args.slice(1).map((a) => {
        const v = ev(a);
        return v ? textOf(v) : "";
      });
      return { k: "text", t: parts.filter((p) => p !== "").join(sep ? textOf(sep) : "") };
    }
    case "days": {
      const a = ev(args[0] as Ex);
      const b = ev(args[1] as Ex);
      return a?.k === "date" && b?.k === "date" ? { k: "num", d: { m: BigInt(b.day - a.day), s: 0 } } : null;
    }
    case "today":
      return null;
  }
}

function evaluate(e: Ex, columns: readonly Column[], cells: readonly string[], today: number | null, off: readonly number[]): Val | null {
  const ev = (x: Ex): Val | null => evaluate(x, columns, cells, today, off);
  switch (e.k) {
    case "num":
      return { k: "num", d: e.d };
    case "amount":
      return { k: "amount", a: e.a };
    case "today":
      return today === null ? null : { k: "date", day: today };
    case "date":
      return { k: "date", day: e.day };
    case "text":
      return { k: "text", t: e.t };
    case "col":
      return typed(columns[e.c], cells[e.c] ?? "");
    case "look": {
      // The record the cell names, where the payload carries the linked records (a form, D171).
      const link = columns[e.c]?.link;
      const peek = link?.peek;
      if (!link || !peek) return null;
      const key = (cells[e.c] ?? "").trim();
      const k = link.at.findIndex(([v]) => v === key);
      const f = peek.columns.indexOf(e.f);
      const cell = (k >= 0 && f >= 0 ? (peek.records[k]?.[f] ?? "") : "").trim();
      if (!cell) return null;
      // The other table's types are not carried: a number reads as one, a date as one.
      const n = parseDec(cell);
      if (n) return { k: "num", d: n };
      const day = parseDate(cell);
      return day ? { k: "date", day: Math.floor(day.key / 86400000) } : { k: "text", t: cell };
    }
    case "agg":
      return null;
    case "neg": {
      const x = ev(e.x);
      if (x?.k === "num") return { k: "num", d: { m: -x.d.m, s: x.d.s } };
      if (x?.k === "amount") return { k: "amount", a: { n: -x.a.n, unit: x.a.unit } };
      return null;
    }
    case "not":
      return { k: "bool", b: !truthy(ev(e.x)) };
    case "logic": {
      const a = truthy(ev(e.a));
      return { k: "bool", b: e.op === "and" ? a && truthy(ev(e.b)) : a || truthy(ev(e.b)) };
    }
    case "cmp": {
      const x = ev(e.a);
      const y = ev(e.b);
      if (!x || !y) return null;
      const b = compare(e.op, x, y);
      return b === null ? null : { k: "bool", b };
    }
    case "call":
      return call(e.f, e.args, ev);
    case "bin": {
      const x = ev(e.a);
      const y = ev(e.b);
      if (!x || !y) return null;
      if (x.k === "num" && y.k === "num") {
        const d = arith(e.op, x.d, y.d);
        return d ? { k: "num", d } : null;
      }
      const sign = e.op === "-" ? -1 : 1;
      if ((e.op === "+" || e.op === "-") && x.k === "date" && y.k === "amount") {
        const day = shiftDay(x.day, sign, y.a, off);
        return day === null ? null : { k: "date", day };
      }
      if (e.op === "+" && x.k === "amount" && y.k === "date") {
        const day = shiftDay(y.day, 1, x.a, off);
        return day === null ? null : { k: "date", day };
      }
      if ((e.op === "+" || e.op === "-") && x.k === "date" && y.k === "num") {
        const n = whole(y.d);
        return n === null ? null : { k: "date", day: x.day + sign * n };
      }
      if (e.op === "+" && x.k === "num" && y.k === "date") {
        const n = whole(x.d);
        return n === null ? null : { k: "date", day: y.day + n };
      }
      if (e.op === "-" && x.k === "date" && y.k === "date") return { k: "num", d: { m: BigInt(x.day - y.day), s: 0 } };
      return null;
    }
  }
}

/** A calculated cell's text: `""` when it is empty or cannot be computed. */
export function calcValue(e: Ex, columns: readonly Column[], cells: readonly string[], today: number | null, off: readonly number[] = []): string {
  const v = evaluate(e, columns, cells, today, off);
  return v ? textOf(v) : "";
}

/**
 * A function that computes one record's calculated cells again, left to right, in place; null
 * when the columns have none. Lookups and totals over other tables keep the value they had; so
 * does a column whose expression does not parse (the engine reported it).
 */
export function calculator(columns: readonly Column[]): ((cells: string[], today: number | null, off?: readonly number[]) => void) | null {
  const prepared = columns
    .map((col, i) => ({ i, e: col.calc === undefined ? null : parseCalc(col.calc, columns.slice(0, i)) }))
    .filter((x): x is { i: number; e: Ex } => x.e !== null && !usesLookup(x.e));
  if (prepared.length === 0) return null;
  return (cells, today, off = []) => {
    for (const { i, e } of prepared) cells[i] = calcValue(e, columns, cells, today, off);
  };
}
