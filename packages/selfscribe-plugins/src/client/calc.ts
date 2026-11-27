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
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cmpDec, decText, parseDec, type Dec } from "./view/model.js";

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

const plain = (v: Dec): CalcValue => ({ v, unit: null, pct: false });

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

type Tok = { t: "num"; v: Dec; text: string } | { t: "word"; w: string } | { t: "cur"; c: string } | { t: "op"; o: string };

/** A number with thousands separators (`1,200.50`, `1_000`, `1'000`) or without. */
const NUM = /^(?:\d{1,3}(?:[,_'’]\d{3})+(?!\d)(?:\.\d+)?|\d+(?:\.\d*)?|\.\d+)/;
const WORD = /^[\p{L}_][\p{L}\p{N}_'’]*/u;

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
 * records currencies written after their number, so results show them the same way.
 */
export function evaluate(src: string, vars: ReadonlyMap<string, CalcValue> = new Map(), after?: Set<string>): Parsed {
  const toks = tokenize(src);
  let p = 0;
  const peek = (k = 0): Tok | undefined => toks[p + k];
  const isOp = (tok: Tok | undefined, o: string): boolean => tok?.t === "op" && tok.o === o;
  const isWord = (tok: Tok | undefined): tok is { t: "word"; w: string } => tok?.t === "word";
  const startsValue = (tok: Tok | undefined): boolean => tok?.t === "num" || tok?.t === "cur" || isOp(tok, "(");
  const labels: Parsed["labels"] = [];
  let depth = 0;
  let parts = 0;

  /** A function name with its bracket: `round(`, `min(` (the same words as data columns). */
  const isCall = (k = 0): boolean => isWord(peek(k)) && CALLS.has((peek(k) as { w: string }).w.toLowerCase()) && isOp(peek(k + 1), "(");

  /** A run of words: a label when a number follows, else a name to look up. */
  const words = (): { label: string | null; value: CalcValue | null } => {
    const run: string[] = [];
    while (isWord(peek()) && !isCall()) run.push((peek() as { w: string }).w), p++;
    if (startsValue(peek()) || isCall()) return { label: run.join(" "), value: null };
    const key = nameKey(run.join(" "));
    const v = vars.get(key);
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
    return run.length > 0 && vars.has(nameKey(run.join(" ")));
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
  kind: "blank" | "title" | "comment" | "text" | "calc";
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
}

const NAME = /^[\p{L}_][\p{L}\p{N}_'’]*(?:\s+[\p{L}_][\p{L}\p{N}_'’]*)*$/u;
const AGGREGATES: Record<string, "sum" | "avg"> = { sum: "sum", total: "sum", avg: "avg", average: "avg", mean: "avg" };

/** Every line of a calc block, worked out from the top down. */
export function evaluateSheet(text: string): CalcSheet {
  const vars = new Map<string, CalcValue>();
  const after = new Set<string>();
  const sheet: CalcSheet = { title: "", lines: [] };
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
        const parsed = evaluate(body, vars, after);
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

// ------------------------------------------------------------------ the plugin

export function createCalcClient(): ClientPlugin {
  return {
    name: "calc",
    hydrate(element) {
      const doc = prepare(element, "calc");
      const src = sourceOf(element);
      element.setAttribute("contenteditable", "false");
      const inline = element.getAttribute("kind") === "inline" || (!src.includes("\n") && element.tagName.toLowerCase() === "span");
      if (inline) {
        const expr = src.trim();
        let text: string;
        let error = false;
        try {
          const after = new Set<string>();
          text = formatValue(evaluate(expr, new Map(), after).value, after);
        } catch (e) {
          text = expr;
          error = true;
          element.setAttribute("title", e instanceof CalcError ? e.message : "Can't work this out");
        }
        if (!error) element.setAttribute("title", `${expr} = ${text}`);
        element.toggleAttribute("data-error", error);
        element.replaceChildren(h(doc, "output", { class: "selfp-calc-inline", "aria-label": error ? `${expr}: ${element.getAttribute("title")}` : `${expr} = ${text}` }, text));
        return;
      }
      const sheet = evaluateSheet(src);
      const root = h(doc, "figure", { class: "selfp-calc-root" });
      if (sheet.title) root.appendChild(h(doc, "figcaption", { class: "selfp-calc-title" }, sheet.title));
      const body = h(doc, "div", { class: "selfp-calc-lines" });
      // Trailing blank lines of the block are not part of the sheet.
      let end = sheet.lines.length;
      while (end > 0 && sheet.lines[end - 1]?.kind === "blank") end--;
      for (const l of sheet.lines.slice(0, end)) {
        if (l.kind === "title") continue;
        const row = h(doc, "div", { class: `selfp-calc-line is-${l.kind}${l.error ? " is-error" : ""}` });
        if (l.kind === "blank") {
          body.appendChild(row);
          continue;
        }
        row.appendChild(h(doc, "span", { class: "selfp-calc-src" }, l.text.trim()));
        if (l.result !== null) {
          if (!l.trailing) row.appendChild(h(doc, "span", { class: "selfp-calc-eq", "aria-hidden": "true" }, "="));
          row.appendChild(h(doc, "output", { class: "selfp-calc-result" }, l.result));
        } else if (l.error) row.appendChild(h(doc, "span", { class: "selfp-calc-note", role: "note" }, l.error));
        body.appendChild(row);
      }
      root.appendChild(body);
      element.replaceChildren(root);
    },
  };
}
