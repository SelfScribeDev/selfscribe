/**
 * `calc` (v1.7): calculator notes, in the manner of Soulver and Numi. Each line of the block
 * that ends in `=` shows its result after the `=`, drawn on the page; nothing is written into
 * the text.
 *
 *   rent 900 + bills 120 =
 *   food 45 * 4 =
 *   total = rent + bills + food
 *   per person = total / 3
 *
 * Words before a number are its label, and a label names the part of the sum it starts
 * (`rent` is 900, `bills` 120, `food` 180). `name = expression` names a line's result, and a
 * name can be several words. Operators are `+ - * / % ^` and brackets, with percentages
 * (`20% of 80`, `80 + 10%`). A currency symbol before or after a number (`£12`, `12 €`) is kept
 * through the sums, and two currencies never mix. Numbers are exact decimals, as in the data
 * views' totals; thousands separators are fine. `sum =` and `avg =` add up the results above,
 * back to a blank line. Inline, `[calc 12 * 4]` shows 48 in a sentence (not `[= … ]`: the
 * meter's `[= … =]` would take it). No eval: a small parser.
 *
 * `price [£320,000] 100,000 to 600,000` is a number to change on the page, with a slider, and
 * `[x] VAT` a tick (D283). A result that rests on one can be pulled left and right: the number
 * under it follows. Both write the block's own text, as one undo step.
 *
 * A document is one sheet (D285): a name made in one block can be used in the others, above or
 * below, and in a sentence (`[calc left * 12]`). `sum(bills.amount)` adds up a column of one of
 * its tables, and `budget: left` is a number of another document. All of it follows a change
 * as it is made. `calc-doc.ts` says where documents come from, `calc-scope.ts` works them out.
 */

import type { ClientPlugin, EditHost, HydrateContext } from "selfscribe/client";
import { easyStep, pullOf, readInput, restsOn, sayNumber, withRaw, withTick, type CalcInput, type Pull, type Work } from "./calc-inputs.js";
import { calcDocIn, calcHost, docsIn, readDoc, isInlineSum, keepSum, linkKey, noteLinked, onCalcChanged, sumOf, type CalcDoc } from "./calc-doc.js";
import { freeze, scopeOf, solve, thaw, valueIn, type OtherValue, type Solved } from "./calc-scope.js";
import { editsFor, h, prepare, sourceOf } from "./dom.js";
import { locate } from "./poll.js";
import { pageValue } from "./view/dateshow.js";
import { cmpDec, decText, parseDec, type Dec } from "./view/model.js";
import { CURRENCY_VAR } from "./view/numbers.js";

// ------------------------------------------------------------------ exact decimals

/** Digits kept after the point in a division or a root. */
const PREC = 20;
/** Digits before the point beyond which a number is "too big". */
const MAX_INT = 40;

const TEN = (n: number): bigint => 10n ** BigInt(n);
const absB = (x: bigint): bigint => (x < 0n ? -x : x);

/** `d` without trailing zeros after the point. */
function norm(d: Dec): Dec {
  let { m, s } = d;
  while (s > 0 && m % 10n === 0n) {
    m /= 10n;
    s--;
  }
  return { m, s };
}

/** `n / d` rounded half away from zero. */
function roundDiv(n: bigint, d: bigint): bigint {
  const q = n / d;
  const r = n % d;
  if (absB(r) * 2n >= absB(d)) return q + ((n < 0n) !== (d < 0n) ? -1n : 1n);
  return q;
}

/** `d` rounded to `places` after the point. */
export function roundDec(d: Dec, places: number): Dec {
  if (d.s <= places) return d;
  return norm({ m: roundDiv(d.m, TEN(d.s - places)), s: places });
}

function align(a: Dec, b: Dec): [bigint, bigint, number] {
  const s = Math.max(a.s, b.s);
  return [a.m * TEN(s - a.s), b.m * TEN(s - b.s), s];
}

const ONE: Dec = { m: 1n, s: 0 };
const HUNDRED: Dec = { m: 100n, s: 0 };

function addD(a: Dec, b: Dec): Dec {
  const [x, y, s] = align(a, b);
  return norm({ m: x + y, s });
}
function subD(a: Dec, b: Dec): Dec {
  const [x, y, s] = align(a, b);
  return norm({ m: x - y, s });
}
function mulD(a: Dec, b: Dec): Dec {
  return roundDec(norm({ m: a.m * b.m, s: a.s + b.s }), PREC);
}
function divD(a: Dec, b: Dec): Dec | null {
  if (b.m === 0n) return null;
  // a/b = a.m·10^b.s / (b.m·10^a.s), with PREC digits after the point.
  return norm({ m: roundDiv(a.m * TEN(b.s + PREC), b.m * TEN(a.s)), s: PREC });
}
function modD(a: Dec, b: Dec): Dec | null {
  if (b.m === 0n) return null;
  const [x, y, s] = align(a, b);
  return norm({ m: x % y, s });
}
function intDigits(d: Dec): number {
  return (absB(d.m) / TEN(d.s)).toString().length;
}
/** A JavaScript number as a decimal (for the rare power with a fraction). */
function fromNumber(n: number): Dec | null {
  if (!Number.isFinite(n)) return null;
  const t = n.toPrecision(15);
  return parseDec(t.includes("e") ? Number(t).toFixed(Math.min(PREC, 15)) : t);
}
function powD(a: Dec, b: Dec): Dec | null | "big" {
  const e = norm(b);
  if (e.s === 0 && absB(e.m) <= 400n) {
    let r = ONE;
    const n = Number(absB(e.m));
    for (let i = 0; i < n; i++) {
      r = mulD(r, a);
      if (intDigits(r) > MAX_INT) return "big";
    }
    return e.m < 0n ? divD(ONE, r) : r;
  }
  const f = Math.pow(Number(decText(a)), Number(decText(b)));
  if (Number.isNaN(f)) return null;
  if (!Number.isFinite(f) || Math.abs(f) >= 1e40) return "big";
  return fromNumber(f);
}

// ------------------------------------------------------------------ values

/** A number with its currency (or none), or a percentage (`pct`: 20 means 20%). */
export interface CalcValue {
  v: Dec;
  unit: string | null;
  pct: boolean;
}

/** A sum that went wrong, with a short reason for the reader. */
export class CalcError extends Error {}

export const plain = (v: Dec): CalcValue => ({ v, unit: null, pct: false });

/** The currency symbols read before or after a number. */
export const CURRENCIES = "$£€¥₹₩₽₺₪₫฿₴₦₱¢";

function unitOf(a: CalcValue, b: CalcValue, what: string): string | null {
  if (a.unit && b.unit && a.unit !== b.unit) throw new CalcError(`Can't ${what} ${a.unit} and ${b.unit}`);
  return a.unit ?? b.unit;
}
function need(d: Dec | null, why = "Division by zero"): Dec {
  if (d === null) throw new CalcError(why);
  if (intDigits(d) > MAX_INT) throw new CalcError("Too big");
  return d;
}
/** A percentage as the fraction it stands for (20% is 0.2). */
function fraction(x: CalcValue): CalcValue {
  return x.pct ? { v: need(divD(x.v, HUNDRED)), unit: x.unit, pct: false } : x;
}

export function add(a: CalcValue, b: CalcValue, sign: 1 | -1 = 1): CalcValue {
  const op = sign === 1 ? addD : subD;
  // `80 + 10%` is 80 and a tenth more; `80 - 10%` a tenth less.
  if (b.pct && !a.pct) return { v: mulD(a.v, op(ONE, need(divD(b.v, HUNDRED)))), unit: a.unit, pct: false };
  if (a.pct && !b.pct) return add(fraction(a), b, sign);
  return { v: need(op(a.v, b.v)), unit: unitOf(a, b, sign === 1 ? "add" : "subtract"), pct: a.pct && b.pct };
}

export function mul(a: CalcValue, b: CalcValue): CalcValue {
  if (a.pct && b.pct) return { v: need(divD(mulD(a.v, b.v), HUNDRED)), unit: null, pct: true };
  const x = fraction(a);
  const y = fraction(b);
  return { v: need(mulD(x.v, y.v)), unit: unitOf(x, y, "multiply"), pct: false };
}

export function div(a: CalcValue, b: CalcValue): CalcValue {
  if (a.pct && !b.pct && !b.unit) return { v: need(divD(a.v, b.v)), unit: null, pct: true };
  const x = fraction(a);
  const y = fraction(b);
  if (x.unit && y.unit && x.unit !== y.unit) throw new CalcError(`Can't divide ${x.unit} by ${y.unit}`);
  // £ / £ is a plain ratio; £ / 3 stays in pounds.
  return { v: need(divD(x.v, y.v)), unit: y.unit ? null : x.unit, pct: false };
}

function mod(a: CalcValue, b: CalcValue): CalcValue {
  const x = fraction(a);
  const y = fraction(b);
  return { v: need(modD(x.v, y.v)), unit: unitOf(x, y, "take"), pct: false };
}

function pow(a: CalcValue, b: CalcValue): CalcValue {
  const x = fraction(a);
  const y = fraction(b);
  if (y.unit) throw new CalcError(`Can't raise to ${y.unit}`);
  const r = powD(x.v, y.v);
  if (r === "big") throw new CalcError("Too big");
  return { v: need(r, "No real result"), unit: x.unit, pct: false };
}

const neg = (a: CalcValue): CalcValue => ({ ...a, v: { m: -a.v.m, s: a.v.s } });

/** The functions calculator notes share with calculated columns (D139). */
const CALLS = new Set(["round", "min", "max", "abs"]);

function callFn(name: string, args: readonly CalcValue[]): CalcValue {
  const [first, second] = args;
  if (!first) throw new CalcError(`${name} needs a number`);
  if (name === "abs") {
    if (args.length > 1) throw new CalcError("abs takes one number");
    return first.v.m < 0n ? neg(first) : first;
  }
  if (name === "round") {
    if (args.length > 2) throw new CalcError("round takes a number and how many places");
    let places = 0;
    if (second) {
      const n = second.v;
      if (second.unit || second.pct || n.m < 0n || n.m % TEN(n.s) !== 0n || n.m / TEN(n.s) > 15n) throw new CalcError("round's places are a whole number up to 15");
      places = Number(n.m / TEN(n.s));
    }
    const x = fraction(first);
    return { v: roundDec(x.v, places), unit: x.unit, pct: false };
  }
  // min and max: the values must share a currency.
  let best = first;
  for (const a of args.slice(1)) {
    unitOf(best, a, "compare");
    const c = cmpDec(fraction(a).v, fraction(best).v);
    if (name === "min" ? c < 0 : c > 0) best = a;
  }
  return best;
}

// ------------------------------------------------------------------ reading an expression

type Tok =
  | { t: "num"; v: Dec; text: string }
  | { t: "word"; w: string }
  | { t: "cur"; c: string }
  | { t: "op"; o: string }
  /** `budget: left`: a number of another document. */
  | { t: "doc"; name: string; what: string }
  /** `sum(bills.amount)`: a total of a table. */
  | { t: "tab"; fn: string; table: string; column: string | null };

/** What a sum can use beyond its own block. */
export interface CalcScope {
  names: ReadonlyMap<string, CalcValue>;
  table(fn: string, table: string, column: string | null): CalcValue;
  other: OtherValue;
}

/** A number with thousands separators (`1,200.50`, `1_000`, `1'000`) or without. */
const NUM = /^(?:\d{1,3}(?:[,_'’]\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d*)?|\.\d+)/;
const WORD = /^[\p{L}_][\p{L}\p{N}_'’]*/u;

const TABLE = /^(sum|avg|average|count|min|max)\(\s*([\p{L}_][\p{L}\p{N}_-]*)\s*(?:\.\s*("[^"\n]+"|[^(),"\n]+?))?\s*\)/iu;

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i] as string;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const rest = src.slice(i);
    const d = readDoc(rest);
    if (d) {
      out.push({ t: "doc", name: d.name, what: d.what });
      i += d.length;
      continue;
    }
    const tab = TABLE.exec(rest);
    if (tab && (tab[3] !== undefined || (tab[1] as string).toLowerCase() === "count")) {
      const fn = (tab[1] as string).toLowerCase();
      out.push({ t: "tab", fn: fn === "average" ? "avg" : fn, table: tab[2] as string, column: tab[3]?.replace(/^"|"$/g, "") ?? null });
      i += tab[0].length;
      continue;
    }
    const n = NUM.exec(rest);
    if (n) {
      const text = n[0];
      const v = parseDec(text.replace(/[,_'’]/g, "").replace(/\.$/, ""));
      if (!v) throw new CalcError(`Can't read ${text}`);
      out.push({ t: "num", v, text });
      i += text.length;
      continue;
    }
    const w = WORD.exec(rest);
    if (w) {
      out.push({ t: "word", w: w[0] });
      i += w[0].length;
      continue;
    }
    if (CURRENCIES.includes(c)) {
      out.push({ t: "cur", c });
      i++;
      continue;
    }
    const op = { "−": "-", "×": "*", "÷": "/", "·": "*" }[c] ?? c;
    if ("+-*/%^(),;".includes(op)) {
      out.push({ t: "op", o: op });
      i++;
      continue;
    }
    throw new CalcError(`Can't read “${c}”`);
  }
  return out;
}

/** A name as it is looked up: lower case, single spaces. */
export const nameKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, " ");

export interface Parsed {
  value: CalcValue;
  /** Labels of the top-level parts of the sum, with the part each one names. */
  labels: { name: string; value: CalcValue }[];
  /** How many parts the sum has at the top level (`a + b` has two). */
  parts: number;
}

/**
 * Evaluates one expression. `vars` holds the names defined so far (by `nameKey`); `after`
 * records currencies written after their number, so results show them the same way. `scope`
 * holds what is outside the block.
 */
export function evaluate(src: string, vars: ReadonlyMap<string, CalcValue> = new Map(), after?: Set<string>, scope?: CalcScope): Parsed {
  const find = (key: string): CalcValue | undefined => vars.get(key) ?? scope?.names.get(key);
  const toks = tokenize(src);
  let p = 0;
  const peek = (k = 0): Tok | undefined => toks[p + k];
  const isOp = (tok: Tok | undefined, o: string): boolean => tok?.t === "op" && tok.o === o;
  const isWord = (tok: Tok | undefined): tok is { t: "word"; w: string } => tok?.t === "word";
  const startsValue = (tok: Tok | undefined): boolean => tok?.t === "num" || tok?.t === "cur" || tok?.t === "doc" || tok?.t === "tab" || isOp(tok, "(");
  const labels: Parsed["labels"] = [];
  let depth = 0;
  let parts = 0;

  /** A function name with its bracket: `round(`, `min(` (the same words as data columns). */
  const isCall = (k = 0): boolean => isWord(peek(k)) && CALLS.has((peek(k) as { w: string }).w.toLowerCase()) && isOp(peek(k + 1), "(");

  /** A run of words: a label when a number follows, else a name to look up. */
  const words = (): { label: string | null; value: CalcValue | null } => {
    const run: string[] = [];
    const start = p;
    while (isWord(peek()) && !isCall()) run.push((peek() as { w: string }).w), p++;
    // `deposit of price`, where deposit is a percentage: `of` is worked out, not part of a name.
    const of = run.findIndex((w, i) => i > 0 && w.toLowerCase() === "of" && find(nameKey(run.slice(0, i).join(" ")))?.pct === true);
    if (of > 0 && !find(nameKey(run.join(" ")))) {
      p = start + of;
      return { label: null, value: find(nameKey(run.slice(0, of).join(" "))) as CalcValue };
    }
    if (startsValue(peek()) || isCall()) return { label: run.join(" "), value: null };
    const key = nameKey(run.join(" "));
    const v = find(key);
    if (!v) throw new CalcError(`Unknown name “${run.join(" ")}”`);
    return { label: null, value: v };
  };

  const primary = (): { value: CalcValue; label: string | null } => {
    let label: string | null = null;
    if (isWord(peek()) && !isCall()) {
      const r = words();
      if (r.value) return { value: r.value, label: null };
      label = r.label;
    }
    if (isCall()) {
      const name = (peek() as { w: string }).w.toLowerCase();
      p += 2;
      depth++;
      const args: CalcValue[] = [];
      if (!isOp(peek(), ")")) {
        for (;;) {
          args.push(sum());
          if (isOp(peek(), ",") || isOp(peek(), ";")) {
            p++;
            continue;
          }
          break;
        }
      }
      depth--;
      if (!isOp(peek(), ")")) throw new CalcError("A bracket is not closed");
      p++;
      return { value: callFn(name, args), label };
    }
    const tok = peek();
    if (!tok) throw new CalcError("Something is missing at the end");
    if (tok.t === "doc") {
      p++;
      if (!scope) throw new CalcError(`No document “${tok.name}” here`);
      const v = scope.other(tok.name, tok.what);
      if (v) return { value: v, label };
      // The document's own name: `budget: left` in the budget itself.
      const own = find(nameKey(tok.what));
      if (own) return { value: own, label };
      if (tok.what.includes("(")) return { value: evaluate(tok.what, new Map(), after, scope).value, label };
      throw new CalcError(`Unknown name “${tok.what}”`);
    }
    if (tok.t === "tab") {
      p++;
      if (!scope) throw new CalcError(`No table “${tok.table}” here`);
      return { value: scope.table(tok.fn, tok.table, tok.column), label };
    }
    if (tok.t === "cur") {
      p++;
      const n = peek();
      if (n?.t !== "num") throw new CalcError(`A number goes after ${tok.c}`);
      p++;
      return { value: { v: n.v, unit: tok.c, pct: false }, label };
    }
    if (tok.t === "num") {
      p++;
      const c = peek();
      if (c?.t === "cur") {
        p++;
        after?.add(c.c);
        return { value: { v: tok.v, unit: c.c, pct: false }, label };
      }
      return { value: plain(tok.v), label };
    }
    if (isOp(tok, "(")) {
      p++;
      depth++;
      const v = sum();
      depth--;
      if (!isOp(peek(), ")")) throw new CalcError("A bracket is not closed");
      p++;
      return { value: v, label };
    }
    throw new CalcError(tok.t === "op" ? `Something is missing before ${tok.o}` : "Can't read this");
  };

  /** A primary with its `%`, `of` and trailing label words. */
  const postfix = (): { value: CalcValue; label: string | null } => {
    const r = primary();
    let value = r.value;
    // `%` is a percentage unless a number, a bracket or a name follows (then it is modulo).
    if (isOp(peek(), "%") && !value.pct) {
      const n = peek(1);
      const modulo = startsValue(n) || isNameAt(p + 1);
      if (!modulo) {
        p++;
        if (value.unit) throw new CalcError(`A percentage can't have ${value.unit}`);
        value = { v: value.v, unit: null, pct: true };
      }
    }
    if (value.pct && isWord(peek()) && (peek() as { w: string }).w.toLowerCase() === "of") {
      p++;
      value = mul(value, unary());
    }
    // Words after a number that end the part are a label too: `4 weeks`.
    if (isWord(peek())) {
      let k = p;
      while (isWord(toks[k])) k++;
      if (startsValue(toks[k]) || isWord(toks[k])) throw new CalcError("An operator is missing");
      p = k;
    }
    return { value, label: r.label };
  };

  /** Whether the words at `k` are a name defined above. */
  const isNameAt = (k: number): boolean => {
    const run: string[] = [];
    for (let tok = toks[k]; isWord(tok); tok = toks[++k]) run.push(tok.w);
    return run.length > 0 && find(nameKey(run.join(" "))) !== undefined;
  };

  const power = (): { value: CalcValue; label: string | null } => {
    const base = postfix();
    if (isOp(peek(), "^")) {
      p++;
      return { value: pow(base.value, unary()), label: base.label };
    }
    return base;
  };

  const unaryL = (): { value: CalcValue; label: string | null } => {
    if (isOp(peek(), "-")) {
      p++;
      const r = unaryL();
      return { value: neg(r.value), label: r.label };
    }
    if (isOp(peek(), "+")) {
      p++;
      return unaryL();
    }
    return power();
  };
  const unary = (): CalcValue => unaryL().value;

  const term = (): { value: CalcValue; label: string | null } => {
    const first = unaryL();
    let value = first.value;
    for (;;) {
      const tok = peek();
      if (isOp(tok, "*")) {
        p++;
        value = mul(value, unary());
      } else if (isOp(tok, "/")) {
        p++;
        value = div(value, unary());
      } else if (isOp(tok, "%")) {
        p++;
        value = mod(value, unary());
      } else break;
    }
    return { value, label: first.label };
  };

  const sum = (): CalcValue => {
    const top = depth === 0;
    const first = term();
    if (top) parts++;
    if (top && first.label) labels.push({ name: first.label, value: first.value });
    let value = first.value;
    for (;;) {
      const tok = peek();
      const sign = isOp(tok, "+") ? 1 : isOp(tok, "-") ? -1 : 0;
      if (!sign) break;
      p++;
      const next = term();
      if (top) parts++;
      if (top && next.label) labels.push({ name: next.label, value: next.value });
      value = add(value, next.value, sign as 1 | -1);
    }
    return value;
  };

  if (toks.length === 0) throw new CalcError("Nothing to work out");
  const value = sum();
  const left = peek();
  if (left) throw new CalcError(isOp(left, ")") ? "A bracket is not opened" : "An operator is missing");
  return { value, labels, parts };
}

// ------------------------------------------------------------------ showing a value

const group = (int: string): string => int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** A value as the page shows it: `£1,020`, `118.33 €`, `12.5%`, `0.333333`. */
export function formatValue(x: CalcValue, after: ReadonlySet<string> = new Set()): string {
  const places = x.unit ? 2 : 6;
  const d = roundDec(x.v, places);
  // Money with pence shows both digits: £2.50.
  let text = decText(d);
  if (x.unit && d.s === 1) text += "0";
  const negative = text.startsWith("-");
  const body = negative ? text.slice(1) : text;
  const [int = "", frac] = body.split(".");
  const n = `${group(int)}${frac ? `.${frac}` : ""}`;
  const sign = negative ? "-" : "";
  if (x.pct) return `${sign}${n}%`;
  if (!x.unit) return `${sign}${n}`;
  return after.has(x.unit) ? `${sign}${n} ${x.unit}` : `${sign}${x.unit}${n}`;
}

// ------------------------------------------------------------------ a block of lines

export interface CalcLine {
  /** The line as written. */
  text: string;
  kind: "blank" | "title" | "comment" | "text" | "calc" | "input";
  /** For `input`: the box, slider or tick on the line. */
  input?: CalcInput;
  /** For `calc`: whether the line ends in `=` (the result goes right after it). */
  trailing: boolean;
  /** The name the result was given, if any. */
  name: string | null;
  value: CalcValue | null;
  result: string | null;
  error: string | null;
}

export interface CalcSheet {
  title: string;
  lines: CalcLine[];
  /** Every name the block makes, by `nameKey`. */
  names: ReadonlyMap<string, CalcValue>;
}

const NAME = /^[\p{L}_][\p{L}\p{N}_'’]*(?:\s+[\p{L}_][\p{L}\p{N}_'’]*)*$/u;
const AGGREGATES: Record<string, "sum" | "avg"> = { sum: "sum", total: "sum", avg: "avg", average: "avg", mean: "avg" };

/** Every line of a calc block, worked out from the top down. */
export function evaluateSheet(text: string, scope?: CalcScope): CalcSheet {
  const vars = new Map<string, CalcValue>();
  const after = new Set<string>();
  const sheet: CalcSheet = { title: "", lines: [], names: vars };
  /** Results since the last blank line or `sum =`, for `sum` and `avg`. */
  let run: CalcValue[] = [];
  const plainLine = (raw: string, kind: CalcLine["kind"]): CalcLine => ({ text: raw, kind, trailing: false, name: null, value: null, result: null, error: null });
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) {
      sheet.lines.push(plainLine(raw, "blank"));
      run = [];
      continue;
    }
    if (line.startsWith("#")) {
      const heading = line.replace(/^#+\s*/, "");
      if (!sheet.title && sheet.lines.every((l) => l.kind === "blank")) {
        sheet.title = heading;
        sheet.lines.push(plainLine(raw, "title"));
      } else sheet.lines.push(plainLine(raw, "comment"));
      continue;
    }
    if (line.startsWith("//")) {
      sheet.lines.push(plainLine(raw, "comment"));
      continue;
    }
    const input = readInput(line);
    if (input) {
      const out: CalcLine = { ...plainLine(raw, "input"), name: input.name, input };
      if (input.tick) out.value = plain({ m: input.on ? 1n : 0n, s: 0 });
      else if (input.shape) {
        out.value = evaluate(input.raw, new Map(), after).value;
        run.push(out.value);
      } else out.error = input.raw ? "This is not a number" : "Type a number";
      if (out.value) vars.set(nameKey(input.name), out.value);
      sheet.lines.push(out);
      continue;
    }
    const trailing = /[^=]=$/.test(line) || line === "=";
    let body = trailing ? line.slice(0, -1).trim() : line;
    let name: string | null = null;
    const eq = body.indexOf("=");
    if (eq >= 0) {
      const left = body.slice(0, eq).trim();
      const right = body.slice(eq + 1).trim();
      // `a = b` with a name on the left names the line; anything else is prose (`2 + 2 = 4`).
      if (!NAME.test(left) || !right || right.includes("=")) {
        sheet.lines.push(plainLine(raw, "text"));
        continue;
      }
      name = left;
      body = right;
    } else if (!trailing) {
      sheet.lines.push(plainLine(raw, "text"));
      continue;
    }
    const out: CalcLine = { text: raw, kind: "calc", trailing, name, value: null, result: null, error: null };
    try {
      const agg = AGGREGATES[nameKey(body)];
      let value: CalcValue;
      if (agg && !vars.has(nameKey(body))) {
        if (run.length === 0) throw new CalcError(`Nothing above to ${agg === "sum" ? "add up" : "average"}`);
        value = run.slice(1).reduce((a, b) => add(a, b), run[0] as CalcValue);
        if (agg === "avg") value = div(value, plain({ m: BigInt(run.length), s: 0 }));
        name ??= nameKey(body);
      } else {
        const parsed = evaluate(body, vars, after, scope);
        value = parsed.value;
        for (const l of parsed.labels) vars.set(nameKey(l.name), l.value);
        // A line of one labelled part (`food 45 * 4 =`) names its result by that label.
        if (!name && parsed.parts === 1) name = parsed.labels[0]?.name ?? null;
      }
      if (name) vars.set(nameKey(name), value);
      out.name = name;
      out.value = value;
      out.result = formatValue(value, after);
      // `sum =` and `avg =` cover the lines above them, not each other.
      if (!agg) run.push(value);
    } catch (e) {
      out.error = e instanceof CalcError ? e.message : "Can't work this out";
    }
    sheet.lines.push(out);
  }
  // A result shows currencies the way the block writes them, even before the first `12 €`.
  for (const l of sheet.lines) if (l.value) l.result = formatValue(l.value, after);
  return sheet;
}

// ------------------------------------------------------------------ numbers changed on the page

const utf8 = (t: string): number => new TextEncoder().encode(t).length;
const asNumber = (x: CalcValue | null): number | null => (x ? Number(decText(x.v)) : null);

/** A sum on the page, worked out again when something it could rest on changes. */
interface Shown {
  el: Element;
  root: ParentNode;
  text: () => string;
  update: (scope: CalcScope) => void;
}
const onPage = new Set<Shown>();
/** Blocks whose slider or result is being moved: their text now, ahead of the document's. */
const drafts = new Map<Element, { was: string; now: string }>();

/** One pass over the page: documents are worked out once each. */
class Round {
  private readonly docs = new Map<CalcDoc, CalcDoc>();
  private readonly solved = new Map<CalcDoc, Solved>();
  private readonly roots = new Map<ParentNode, CalcDoc>();
  private readonly used = new Set<Element>();
  /** Another document is still being read. */
  waiting = false;

  /** `doc` with what is being moved in it. */
  private now(doc: CalcDoc): CalcDoc {
    const known = this.docs.get(doc);
    if (known) return known;
    let sums = doc.sums;
    for (const [el, d] of drafts) {
      const i = sums.findIndex((s) => s.text === d.was);
      if (i < 0) continue;
      this.used.add(el);
      sums = sums.map((s, k) => (k === i ? { ...s, text: d.now } : s));
    }
    const out = sums === doc.sums ? doc : { ...doc, sums };
    this.docs.set(doc, out);
    return out;
  }

  private other(from: Element, via: readonly CalcDoc[]): OtherValue {
    return (name, what) => {
      const host = calcHost();
      const doc = host?.other?.(name, from) ?? null;
      if (doc === "loading") {
        this.waiting = true;
        throw new CalcError(`Reading ${name}…`);
      }
      if (!doc) {
        const kept = host?.frozen?.[linkKey(name, what)];
        const v = kept ? thaw(kept) : null;
        if (v) return v;
        throw new CalcError(`No document “${name}” here`);
      }
      if (doc === via[0] && via.length === 1) return null;
      if (via.includes(doc)) throw new CalcError(`“${name}” and this one wait for each other`);
      const v = valueIn(this.now(doc), name, what, this.other(from, [...via, doc]));
      noteLinked(linkKey(name, what), freeze(v));
      return v;
    };
  }

  scope(s: Pick<Shown, "el" | "root" | "text">): CalcScope {
    let doc = calcHost()?.docOf(s.el) ?? null;
    if (!doc) {
      doc = this.roots.get(s.root) ?? calcDocIn(s.root, pageValue(s.el, CURRENCY_VAR));
      this.roots.set(s.root, doc);
    }
    const text = s.text();
    const at = doc.sums.findIndex((x) => x.text === text || x.text.trim() === text);
    const here = this.now(doc);
    const other = this.other(s.el, [doc]);
    let all = this.solved.get(doc);
    if (!all) this.solved.set(doc, (all = solve(here, other)));
    return scopeOf(here, all.reach(at < 0 ? here.sums.length : at), other);
  }

  /** A moved number is the document's own once no document holds the old text. */
  end(): void {
    for (const el of drafts.keys()) if (!this.used.has(el)) drafts.delete(el);
  }
}

let queued = false;
/** Works the page out again, once, before it is next painted. */
function soon(): void {
  if (queued || onPage.size === 0) return;
  queued = true;
  const run = (): void => {
    queued = false;
    const round = new Round();
    for (const s of [...onPage]) if (onPage.has(s)) s.update(round.scope(s));
    round.end();
  };
  if (typeof requestAnimationFrame === "function" && typeof document !== "undefined" && document.visibilityState === "visible") requestAnimationFrame(run);
  else setTimeout(run, 0);
}
onCalcChanged(soon);

/**
 * The control in use when a block was written: the host draws the block anew, so the same
 * control in the new one gets the keyboard back.
 */
let resume: { text: string; key: string; until: number } | null = null;

/** Writes the block's new text through the host (one undo step). */
async function propose(edits: EditHost, element: Element, src: string, next: string, root?: ParentNode): Promise<boolean> {
  const text = await edits.read(element, null);
  if (text === null) return false;
  const twins = Array.from((root ?? element.ownerDocument).querySelectorAll('[data-self-plugin="calc"]')).filter((e) => (sumOf(e) ?? e.textContent) === src);
  const block = locate(text, src, Math.max(0, twins.indexOf(element)));
  if (!block) return false;
  const old = text.slice(block.from, block.to);
  const insert = old.includes("\r\n") ? next.replace(/\r?\n/g, "\r\n") : next;
  const from = utf8(text.slice(0, block.from));
  return edits.propose(element, { file: null, within: [from, from + utf8(old)], changes: [{ from, to: from + utf8(old), insert, expect: old }], label: "Change a number" });
}

/** Which lines went wrong: when that changes, other results can be pulled, so the block is drawn anew. */
const troubles = (sheet: CalcSheet): string => sheet.lines.map((l) => (l.error ? "!" : ".")).join("");

/**
 * Draws a block with numbers to change, and keeps it up to date while they are. Returns what to
 * call when something outside the block changed; it answers false when the block needs drawing anew.
 */
function drawLive(doc: Document, element: Element, src: string, body: HTMLElement, end: number, ctx: HydrateContext | undefined, first: CalcScope): (scope: CalcScope) => boolean {
  let scope = first;
  const work: Work = (t) => evaluateSheet(t, scope).lines.map((l) => asNumber(l.value));
  const edits = editsFor(element, ctx);
  let text = src;
  /** What the document holds: `text` is ahead of it while a slider moves. */
  let saved = src;
  let sheet = evaluateSheet(text, scope);
  const drawnAs = troubles(sheet);
  const under = restsOn(text, work);
  const redraw: (() => void)[] = [];
  const say = h(doc, "p", { class: "selfp-calc-say", role: "status" });

  const redo = (): void => {
    sheet = evaluateSheet(text, scope);
    for (const f of redraw) f();
  };
  const show = (next: string): void => {
    text = next;
    redo();
    // What rests on this block elsewhere moves with it.
    if (text === saved) drafts.delete(element);
    else drafts.set(element, { was: saved, now: text });
    soon();
  };
  /** One write at a time, so the second is made on what the first left. */
  let queue: Promise<void> = Promise.resolve();
  const commit = (key: string): void => {
    if (!edits) return;
    queue = queue.then(async () => {
      const next = text;
      if (next === saved) return;
      resume = { text: next, key, until: Date.now() + 1500 };
      const ok = await propose(edits, element, saved, next, ctx?.root).catch(() => false);
      if (ok) {
        saved = next;
        keepSum(element, next);
        say.textContent = "";
        return;
      }
      resume = null;
      show(saved);
      say.textContent = "The text changed since this was drawn. Try again.";
    });
  };

  const inputRow = (at: number): HTMLElement => {
    const first = sheet.lines[at]?.input as CalcInput;
    const now = (): CalcInput => sheet.lines[at]?.input ?? first;
    const row = h(doc, "div", { class: "selfp-calc-line is-input", "data-self-interactive": "" });
    if (first.tick) {
      const box = h(doc, "input", { type: "checkbox", "data-key": `${at}` }) as HTMLInputElement;
      box.addEventListener("change", () => {
        show(withTick(text, at, box.checked));
        commit(`${at}`);
      });
      row.append(h(doc, "label", { class: "selfp-calc-tick" }, box, first.name));
      redraw.push(() => {
        box.checked = now().on;
      });
      return row;
    }
    const field = h(doc, "input", { type: "text", class: "selfp-calc-box", inputmode: "decimal", autocomplete: "off", spellcheck: "false", "aria-label": first.name, "data-key": `${at}` }) as HTMLInputElement;
    row.append(h(doc, "span", { class: "selfp-calc-name" }, first.name), field);
    field.addEventListener("input", () => show(withRaw(text, at, field.value)));
    field.addEventListener("change", () => {
      // `250000` typed over `£320,000` keeps the pound sign and the comma.
      const shape = readInput(`x [${field.value}]`)?.shape;
      if (shape && first.shape && !shape.pre && !shape.post) show(withRaw(text, at, sayNumber(shape.n, { ...first.shape, dec: Math.max(shape.dec, first.shape.dec) })));
      commit(`${at}`);
    });
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter") field.blur();
      else if (e.key === "Escape") {
        show(saved);
        field.blur();
      } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && now().shape) {
        e.preventDefault();
        const s = now().shape as NonNullable<CalcInput["shape"]>;
        const step = (first.range?.step ?? 10 ** -s.dec) * (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
        show(withRaw(text, at, sayNumber(s.n + step, s)));
      }
    });
    const range = first.range;
    const slider = range ? (h(doc, "input", { type: "range", class: "selfp-calc-slider", min: String(range.lo), max: String(range.hi), step: "any", "aria-label": first.name, "data-key": `${at}s` }) as HTMLInputElement) : null;
    if (slider && range) {
      const put = (v: number): void => {
        const s = now().shape ?? first.shape;
        const n = Math.max(range.lo, Math.min(range.hi, Math.round(v / range.step) * range.step));
        if (s) show(withRaw(text, at, sayNumber(n, s)));
      };
      slider.addEventListener("input", () => put(Number(slider.value)));
      slider.addEventListener("change", () => commit(`${at}s`));
      slider.addEventListener("keydown", (e) => {
        const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
        if (by === undefined) return;
        e.preventDefault();
        put((now().shape?.n ?? range.lo) + by * range.step);
        commit(`${at}s`);
      });
      row.append(slider);
    }
    const note = h(doc, "span", { class: "selfp-calc-note", role: "note" });
    row.append(note);
    redraw.push(() => {
      const i = now();
      if (doc.activeElement !== field || readInput(`x [${field.value}]`)?.shape?.n !== i.shape?.n) field.value = i.raw;
      if (slider && range && i.shape) {
        slider.value = String(i.shape.n);
        const part = Math.max(0, Math.min(1, (i.shape.n - range.lo) / (range.hi - range.lo)));
        slider.style.setProperty("--at", `${(part * 100).toFixed(2)}%`);
        slider.setAttribute("aria-valuetext", i.raw);
      }
      note.textContent = sheet.lines[at]?.error ?? "";
    });
    return row;
  };

  /** A result that rests on numbers above it is pulled sideways, or moved with the arrow keys. */
  const pullable = (at: number, out: HTMLElement): void => {
    const rests = under.get(at);
    if (!rests) return;
    const giver = pullOf(text, at, rests, work)?.input;
    const name = giver === undefined ? null : (sheet.lines[giver]?.name ?? null);
    if (giver === undefined || !name) return;
    const ranged = sheet.lines[giver]?.input?.range != null;
    out.classList.add("is-pulled");
    for (const [k, v] of Object.entries({ role: "slider", tabindex: "0", "data-self-interactive": "", "data-key": `${at}a`, title: `Pull to change ${name}`, "aria-label": `${sheet.lines[at]?.name ?? "Result"}, changes ${name}` })) out.setAttribute(k, v);
    const steps = (p: Pull): number => easyStep((ranged ? p.max - p.min : Math.abs(p.now) || p.max - p.min) / 300);
    let pull: Pull | null = null;
    let from = 0;
    const mark = (on: boolean): void => {
      out.classList.toggle("is-held", on);
      body.children[giver]?.classList.toggle("is-giving", on);
    };
    const move = (p: Pull, by: number): void => {
      const step = steps(p);
      show(p.to(Math.max(p.min, Math.min(p.max, Math.round((p.now + by * step) / step) * step))));
    };
    out.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      pull = pullOf(text, at, rests, work);
      if (!pull) return;
      e.preventDefault();
      from = e.clientX;
      out.setPointerCapture?.(e.pointerId);
      out.focus({ preventScroll: true });
      mark(true);
    });
    out.addEventListener("pointermove", (e) => {
      if (pull) move(pull, Math.round(e.clientX - from));
    });
    const done = (keep: boolean): void => {
      if (!pull) return;
      pull = null;
      mark(false);
      if (keep) commit(`${at}a`);
      else show(saved);
    };
    out.addEventListener("pointerup", () => done(true));
    out.addEventListener("pointercancel", () => done(false));
    out.addEventListener("keydown", (e) => {
      if (e.key === "Escape") return done(false);
      const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
      if (by === undefined || pull) return;
      e.preventDefault();
      const p = pullOf(text, at, rests, work);
      if (!p) return;
      move(p, by);
      commit(`${at}a`);
    });
    redraw.push(() => {
      const v = asNumber(sheet.lines[at]?.value ?? null);
      if (v !== null) out.setAttribute("aria-valuenow", String(v));
      out.setAttribute("aria-valuetext", sheet.lines[at]?.result ?? "");
    });
  };

  for (let at = 0; at < end; at++) {
    const line = sheet.lines[at] as CalcLine;
    // Every line has its row, so a line's place is its row's place.
    if (line.kind === "title") body.appendChild(h(doc, "div", { hidden: "" }));
    else if (line.kind === "input") body.appendChild(inputRow(at));
    else {
      const row = drawLine(doc, line, element);
      body.appendChild(row);
      if (line.kind !== "calc") continue;
      const out = row.querySelector<HTMLElement>(".selfp-calc-result") ?? h(doc, "output", { class: "selfp-calc-result" });
      const note = row.querySelector<HTMLElement>(".selfp-calc-note") ?? h(doc, "span", { class: "selfp-calc-note", role: "note" });
      if (!out.parentNode) row.append(out);
      row.append(note);
      pullable(at, out);
      redraw.push(() => {
        const l = sheet.lines[at];
        out.textContent = l?.result ?? "";
        note.textContent = l?.error ?? "";
        row.classList.toggle("is-error", !!l?.error);
      });
    }
  }
  body.after(say);
  for (const f of redraw) f();
  if (resume && resume.text === src && Date.now() < resume.until) {
    const key = resume.key;
    resume = null;
    // The host puts the block on the page after this.
    setTimeout(() => {
      const active = doc.activeElement;
      if (element.isConnected && (!active || active === doc.body || !active.isConnected || element.contains(active))) body.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
    }, 0);
  }
  return (next) => {
    scope = next;
    redo();
    return troubles(sheet) === drawnAs || element.contains(doc.activeElement) || body.querySelector(".is-held") !== null;
  };
}

/** A line's words, with the name of another document as a link to it. */
function wordsOf(doc: Document, text: string, from: Element | null): (string | Element)[] {
  const host = calcHost();
  if (!host?.hrefOf || !from) return [text];
  const out: (string | Element)[] = [];
  let kept = 0;
  for (const d of docsIn(text)) {
    const href = host.hrefOf(d.name, from);
    if (!href) continue;
    out.push(text.slice(kept, d.from), h(doc, "a", { class: "self-wikilink", "data-self-link": d.name, href }, text.slice(d.from, d.to)));
    kept = d.to;
  }
  out.push(text.slice(kept));
  return out;
}

function drawLine(doc: Document, l: CalcLine, from: Element | null = null): HTMLElement {
  const row = h(doc, "div", { class: `selfp-calc-line is-${l.kind}${l.error ? " is-error" : ""}` });
  // What this number is called, for a host that offers to use it elsewhere.
  if (l.name && l.value) row.setAttribute("data-calc-name", l.name);
  if (l.kind === "blank") return row;
  row.appendChild(h(doc, "span", { class: "selfp-calc-src" }, ...(l.kind === "calc" ? wordsOf(doc, l.text.trim(), from) : [l.text.trim()])));
  if (l.result !== null) {
    if (!l.trailing) row.appendChild(h(doc, "span", { class: "selfp-calc-eq", "aria-hidden": "true" }, "="));
    row.appendChild(h(doc, "output", { class: "selfp-calc-result" }, l.result));
  } else if (l.error) row.appendChild(h(doc, "span", { class: "selfp-calc-note", role: "note" }, l.error));
  return row;
}

/** An input on a page that stands still (an export, print): its name and what is in it. */
function drawStill(doc: Document, l: CalcLine): HTMLElement {
  const i = l.input as CalcInput;
  const row = h(doc, "div", { class: "selfp-calc-line is-input" });
  row.append(h(doc, "span", { class: "selfp-calc-name" }, i.name), h(doc, "output", { class: "selfp-calc-result" }, i.tick ? (i.on ? "yes" : "no") : i.raw));
  return row;
}

// ------------------------------------------------------------------ the plugin

export function createCalcClient(): ClientPlugin {
  return {
    name: "calc",
    hydrate(element, ctx) {
      const doc = prepare(element, "calc");
      const src = sumOf(element) ?? sourceOf(element);
      keepSum(element, src);
      element.setAttribute("contenteditable", "false");
      const still = element.closest("[data-self-static]") !== null;
      const me: Shown = { el: element, root: ctx?.root ?? element, text: () => sumOf(element) ?? src, update: () => undefined };
      const round = new Round();
      if (isInlineSum(element, src)) me.update = drawInline(doc, element, src.trim(), round.scope(me));
      else me.update = drawBlock(doc, element, me.text, round.scope(me), ctx, still);
      if (still) {
        // A page to keep waits for the other documents its numbers come from.
        const wait = async (): Promise<void> => {
          // One document read may need another.
          for (let i = 0, r = round; i < 8 && r.waiting; i++) {
            await calcHost()?.settled?.();
            r = new Round();
            me.update(r.scope(me));
          }
        };
        return round.waiting ? wait() : undefined;
      }
      onPage.add(me);
      // The rest of the page may be drawn after this block, or before a name it makes.
      soon();
      return () => {
        onPage.delete(me);
      };
    },
  };
}

/** A sum in a sentence. */
function drawInline(doc: Document, element: Element, expr: string, first: CalcScope): (scope: CalcScope) => void {
  let was = "";
  const draw = (scope: CalcScope): void => {
    let text: string;
    let why = "";
    try {
      const after = new Set<string>();
      text = formatValue(evaluate(expr, new Map(), after, scope).value, after);
    } catch (e) {
      text = expr;
      why = e instanceof CalcError ? e.message : "Can't work this out";
    }
    if (was === `${text}\n${why}`) return;
    was = `${text}\n${why}`;
    element.setAttribute("title", why || `${expr} = ${text}`);
    element.toggleAttribute("data-error", why !== "");
    element.replaceChildren(h(doc, "output", { class: "selfp-calc-inline", "aria-label": why ? `${expr}: ${why}` : `${expr} = ${text}` }, text));
  };
  draw(first);
  return draw;
}

/** A block of lines. */
function drawBlock(doc: Document, element: Element, text: () => string, first: CalcScope, ctx: HydrateContext | undefined, still: boolean): (scope: CalcScope) => void {
  let live: ((scope: CalcScope) => boolean) | null = null;
  let was = "";
  const draw = (scope: CalcScope): void => {
    const src = text();
    const sheet = evaluateSheet(src, scope);
    if (!live) {
      // Drawn again only when a result differs: a selection in the block stays.
      const now = sheet.lines.map((l) => l.result ?? l.error ?? "").join("\n");
      if (was === `=${now}`) return;
      was = `=${now}`;
    }
    const root = h(doc, "figure", { class: "selfp-calc-root" });
    if (sheet.title) root.appendChild(h(doc, "figcaption", { class: "selfp-calc-title" }, sheet.title));
    const body = h(doc, "div", { class: "selfp-calc-lines" });
    // Trailing blank lines of the block are not part of the sheet.
    let end = sheet.lines.length;
    while (end > 0 && sheet.lines[end - 1]?.kind === "blank") end--;
    root.appendChild(body);
    if (!still && sheet.lines.some((l) => l.input)) {
      element.replaceChildren(root);
      live = drawLive(doc, element, src, body, end, ctx, scope);
      return;
    }
    for (const l of sheet.lines.slice(0, end)) if (l.kind !== "title") body.appendChild(l.input ? drawStill(doc, l) : drawLine(doc, l, element));
    element.replaceChildren(root);
  };
  draw(first);
  return (scope) => {
    if (!live?.(scope)) draw(scope);
  };
}
