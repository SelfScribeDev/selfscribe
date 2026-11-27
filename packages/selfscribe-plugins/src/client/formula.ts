/**
 * `formula`: a formula with each name in it given a value, worked out on the page, with fields
 * the reader can change to see what follows.
 *
 *   ```formula
 *   # What the shop takes in a month
 *   revenue = visitors × conversion × price
 *   visitors: 12,000 | people a month
 *   conversion: 2.5% | of visitors buy
 *   price: £40 | the average order
 *   ```
 *
 * `result = expression` is a formula (names, numbers, `+ - * / ^`, brackets, `× ÷ ·`); any other
 * line is `name: amount | note`, the amount as people write it (`12,000`, `2.5%`, `£40`, `12k`).
 * A later formula may use an earlier result. `>` lights a name; `# Title` first is a caption.
 * A changed field works the results out again, nothing is written back, and "As written" resets.
 * Without the plugin the block is its own text: the formula, then what each name stands for.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { type Amount, readAmount, sayValue } from "./odds.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export type Expr = { k: "num"; v: number } | { k: "name"; n: string } | { k: "neg"; a: Expr } | { k: "op"; op: string; a: Expr; b: Expr };
export interface Tok { k: "num" | "name" | "op"; text: string; v: number }

const SIGN: Record<string, string> = { "×": "*", "·": "*", "÷": "/", "−": "-" };
const PRETTY: Record<string, string> = { "*": "×", "/": "÷", "-": "−" };
const SAID: Record<string, string> = { "+": "plus", "-": "minus", "*": "times", "/": "divided by", "^": "to the power of" };
/** Names match whatever their case and spacing: `Unit cost`, `unit_cost`. */
export const keyOf = (name: string): string => name.trim().toLowerCase().replace(/[\s_]+/g, " ");
const WORD /* letters, accented ones too, but not the × and ÷ among them */ = "[A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F][\\w\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F]*";
const TOKEN = new RegExp(`\\s*(?:([£$€¥]?(?:\\d[\\d,]*(?:\\.\\d+)?|\\.\\d+)(?:k|K|M|bn)?%?(?![A-Za-z\\d]))|(${WORD}(?: +${WORD})*)|([-+*/^()×·÷−]))`, "y");

/** Reads `visitors × conversion × price` into a tree, with no eval; two things side by side (`2 price`) are multiplied. Never throws: what it cannot read is `error`. */
export function parseExpr(src: string): { expr: Expr | null; toks: Tok[]; error: string } {
  const toks: Tok[] = [];
  for (let at = 0; src.slice(at).trim(); at = TOKEN.lastIndex) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(src);
    if (!m) return { expr: null, toks: [], error: `"${src.slice(at).trim().charAt(0)}" cannot stand in a formula` };
    toks.push(m[1] ? { k: "num", text: m[1], v: readAmount(m[1])?.value ?? NaN } : m[2] ? { k: "name", text: m[2], v: 0 } : { k: "op", text: SIGN[m[3] as string] ?? (m[3] as string), v: 0 });
  }
  if (!toks.length) return { expr: null, toks, error: "there is nothing after the =" };
  let [i, error] = [0, ""];
  const op = (...ops: string[]): string => (toks[i]?.k === "op" && ops.includes(toks[i]?.text as string) ? (toks[i++] as Tok).text : "");
  const fail = (msg: string): Expr => ((error ||= msg), { k: "num", v: NaN });
  const atom = (): Expr => {
    const t = toks[i];
    if (!t) return fail("something is missing at the end");
    if (t.k !== "op") return i++, t.k === "num" ? { k: "num", v: t.v } : { k: "name", n: keyOf(t.text) };
    if (!op("(")) return fail(`"${t.text}" stands where a name or a number should`);
    const e = sum();
    return op(")") ? e : fail("a bracket is opened and not closed");
  };
  const unary = (): Expr => (op("-") ? { k: "neg", a: unary() } : op("+") ? unary() : power());
  const power = (a = atom()): Expr => (op("^") ? { k: "op", op: "^", a, b: unary() } : a);
  const product = (): Expr => {
    for (let a = unary(); ; ) {
      const o = op("*", "/");
      const next = toks[i];
      if (!o && !(next && (next.k !== "op" || next.text === "("))) return a;
      a = { k: "op", op: o || "*", a, b: unary() };
    }
  };
  const sum = (): Expr => {
    for (let a = product(), o = op("+", "-"); ; o = op("+", "-")) if (o) a = { k: "op", op: o, a, b: product() }; else return a;
  };
  const expr = sum();
  if (!error && i < toks.length) fail(toks[i]?.text === ")" ? "a bracket is closed that was never opened" : `"${toks[i]?.text}" is out of place`);
  return { expr: error ? null : expr, toks, error };
}

export function evaluate(e: Expr, get: (key: string) => number): number {
  if (e.k === "num") return e.v;
  if (e.k === "name") return get(e.n);
  if (e.k === "neg") return -evaluate(e.a, get);
  const [a, b] = [evaluate(e.a, get), evaluate(e.b, get)];
  return e.op === "+" ? a + b : e.op === "-" ? a - b : e.op === "*" ? a * b : e.op === "/" ? (b === 0 ? NaN : a / b) : a ** b;
}

/** The names in an expression, each once, in the order they stand. */
const namesIn = (e: Expr | null, into: string[] = []): string[] =>
  e?.k === "name" ? (into.includes(e.n) ? into : [...into, e.n]) : e?.k === "neg" ? namesIn(e.a, into) : e?.k === "op" ? namesIn(e.b, namesIn(e.a, into)) : into;

export interface FormulaTerm { name: string; key: string; amount: Amount; note: string; lit: boolean; line: number }
export interface FormulaLine { name: string; key: string; source: string; expr: Expr | null; toks: Tok[]; uses: string[]; line: number }
export interface Formula { title: string; formulas: FormulaLine[]; terms: FormulaTerm[]; problems: { line: number; message: string }[] }

/** Works out every formula, with `values` (by key) in place of the values as written. */
export function solve(f: Formula, values: Record<string, number> = {}, loops?: Set<string>): Record<string, number> {
  const out: Record<string, number> = {};
  const busy = new Set<string>();
  const get = (key: string): number => {
    const fl = f.formulas.find((x) => x.key === key);
    if (key in out || !fl) return out[key] ?? values[key] ?? f.terms.find((t) => t.key === key)?.amount.value ?? NaN;
    if (busy.has(key)) return loops?.add(key), NaN;
    busy.add(key);
    out[key] = fl.expr ? evaluate(fl.expr, get) : NaN;
    busy.delete(key);
    return out[key] as number;
  };
  for (const fl of f.formulas) get(fl.key);
  return out;
}

export function parseFormula(source: string): Formula {
  const out: Formula = { title: "", formulas: [], terms: [], problems: [] };
  const say = (line: number, message: string) => out.problems.push({ line, message });
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = out.formulas.length + out.terms.length === 0 && !out.title ? titleOf(t) : null;
    if (title !== null) { out.title = title; continue; }
    const body = t.replace(/^>\s+/, "");
    const fm = /^([^=:]*[^\s=:])\s*=\s*(.*)$/.exec(body);
    const tm = fm ? null : /^(.*?\S)\s*:\s*(.*)$/.exec(body);
    if (fm) {
      const [name, src] = [(fm[1] as string).trim(), (fm[2] as string).trim()];
      const { expr, toks, error } = parseExpr(src);
      if (error) say(line, `the formula for "${name}" cannot be read: ${error}`);
      out.formulas.push({ name, key: keyOf(name), source: src, expr, toks, uses: namesIn(expr), line });
    } else if (tm) {
      const name = tm[1] as string;
      const [said = "", ...rest] = cellsOf(tm[2] as string);
      const amount = readAmount(said);
      if (!amount) { say(line, `write a value as a number, as  ${name}: 40  ("${said}" is not one)`); continue; }
      let note = rest.join(" | ");
      // Long words after the number are a note, not a unit: `12,000 people a month`.
      if (amount.rest.length > 14 && !note) [note, amount.rest] = [amount.rest, ""];
      const before = out.terms.findIndex((x) => x.key === keyOf(name));
      if (before >= 0) { say(line, `"${name}" is given a value twice, and the last is used`); out.terms.splice(before, 1); }
      out.terms.push({ name, key: keyOf(name), amount, note, lit: body !== t, line });
    } else say(line, `write a formula as  total = price * count  and a value as  price: £40  ("${t}" is neither)`);
  }
  const worked = new Set(out.formulas.map((x) => x.key));
  for (const fl of out.formulas) for (const key of fl.uses) {
    if (worked.has(key) || out.terms.some((x) => x.key === key)) continue;
    const name = fl.toks.find((x) => x.k === "name" && keyOf(x.text) === key)?.text ?? key;
    say(fl.line, `"${name}" is in the formula but has no value: add a line such as  ${name}: 10`);
  }
  for (const term of out.terms) {
    if (worked.has(term.key)) say(term.line, `"${term.name}" is worked out by a formula, so the value given here is left out`);
    else if (!out.formulas.some((x) => x.uses.includes(term.key))) say(term.line, `"${term.name}" has a value but is in no formula`);
  }
  const loops = new Set<string>();
  solve(out, {}, loops);
  for (const fl of out.formulas) if (loops.has(fl.key)) say(fl.line, `"${fl.name}" is worked out from itself, round a loop`);
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

/** What a value is counted in, a currency sign, `%` or nothing: money times a count is money, money over money a plain number. */
export function unitOf(f: Formula, e: Expr | null | undefined, seen = new Set<string>()): string {
  if (!e || e.k === "num") return "";
  if (e.k === "neg") return unitOf(f, e.a, seen);
  if (e.k === "name") {
    const fl = f.formulas.find((x) => x.key === e.n);
    const a = f.terms.find((t) => t.key === e.n)?.amount;
    return fl && !seen.has(e.n) ? unitOf(f, fl.expr, new Set(seen).add(e.n)) : a?.pre || (a?.mult === "%" ? "%" : "");
  }
  const [a, b] = [unitOf(f, e.a, seen), unitOf(f, e.b, seen)];
  const money = (u: string) => u !== "" && u !== "%";
  if (e.op === "+" || e.op === "-") return [a, b].find(money) ?? (a === "%" || b === "%" ? "%" : "");
  if (e.op === "*") return money(a) !== money(b) ? (money(a) ? a : b) : a === "%" && b === "%" ? "%" : "";
  return e.op === "/" && !money(b) && (money(a) || (a === "%" && b === "")) ? a : "";
}

export function drawFormula(doc: Document, element: Element, f: Formula): void {
  element.textContent = "";
  if (f.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, f.title));
  // Every name takes a colour, in the order the formulas first name it.
  const order: string[] = [];
  for (const fl of f.formulas) for (const key of [fl.key, ...fl.uses]) if (!order.includes(key)) order.push(key);
  const colour = (key: string) => `--fml-c:${tone(Math.max(0, order.indexOf(key)))}`;
  const values: Record<string, number> = {};
  const fields: { term: FormulaTerm; input: HTMLInputElement; card: HTMLElement }[] = [];
  const outs: { key: string; el: HTMLElement }[] = [];
  const root = h(doc, "div", { class: "selfp-fml-root" });
  const output = (key: string, cls: string): HTMLElement => {
    const el = h(doc, "output", { class: cls, "aria-live": cls === "selfp-fml-val" ? "polite" : undefined });
    return outs.push({ key, el }), el;
  };
  for (const fl of f.formulas) {
    const box = h(doc, "div", { class: "selfp-fml-box", role: "group", "aria-label": `${fl.name} = ${fl.source}` });
    const spoken = fl.toks.map((t) => (t.k === "op" ? (SAID[t.text] ?? "") : t.text)).filter(Boolean).join(" ");
    const eq = h(doc, "div", { class: "selfp-fml-eq", role: "math", "aria-label": `${fl.name} equals ${spoken || fl.source}` });
    eq.append(h(doc, "span", { class: "selfp-fml-name", style: colour(fl.key) }, fl.name), " ", h(doc, "span", { class: "selfp-fml-op" }, "="), fl.toks.length ? "" : ` ${fl.source}`);
    fl.toks.forEach((t, i) => {
      const [prev, next] = [fl.toks[i - 1], fl.toks[i + 1]];
      if (t.text === "^" && next && next.k !== "op") return; // drawn as a raised power
      const el = t.k === "name" ? h(doc, "span", { class: "selfp-fml-name", style: colour(keyOf(t.text)) }, t.text) : h(doc, "span", { class: t.k === "num" ? "selfp-fml-num" : "selfp-fml-op" }, PRETTY[t.text] ?? t.text);
      eq.append(t.text === ")" || prev?.text === "(" ? "" : " ", prev?.text === "^" && t.k !== "op" ? h(doc, "sup", undefined, el) : el);
    });
    const terms = h(doc, "div", { class: "selfp-fml-terms" });
    for (const key of fl.uses) {
      const term = f.terms.find((x) => x.key === key);
      const worked = f.formulas.some((x) => x.key === key);
      if (term && !worked && !fields.some((x) => x.term === term)) {
        const a = term.amount;
        const unit = [a.mult, a.rest].filter(Boolean).join(" ");
        const card = h(doc, "label", { class: `selfp-fml-term${term.lit ? " is-lit" : ""}`, style: colour(key) });
        const input = h(doc, "input", { type: "number", step: "any", value: String(a.shown), "aria-label": `${term.name}${unit ? `, in ${unit}` : ""}${a.pre ? `, in ${a.pre}` : ""}` }) as HTMLInputElement;
        const field = h(doc, "span", { class: "selfp-fml-field" }, a.pre && h(doc, "span", { class: "selfp-fml-unit", "aria-hidden": "true" }, a.pre), input, unit && h(doc, "span", { class: "selfp-fml-unit", "aria-hidden": "true" }, unit));
        card.append(h(doc, "span", { class: "selfp-fml-tname" }, term.name), field, term.note && h(doc, "span", { class: "selfp-fml-note" }, term.note));
        input.addEventListener("input", () => {
          values[key] = (input.value.trim() === "" ? NaN : Number(input.value)) * a.scale;
          update();
        });
        fields.push({ term, input, card });
        terms.appendChild(card);
      } else {
        // A result worked out above, a value whose field is above, or a name with no value.
        const given = h(doc, "div", { class: `selfp-fml-term is-given${term || worked ? "" : " is-missing"}`, style: colour(key) });
        const name = term?.name ?? f.formulas.find((x) => x.key === key)?.name ?? fl.toks.find((x) => keyOf(x.text) === key)?.text ?? key;
        given.append(h(doc, "span", { class: "selfp-fml-tname" }, name), term || worked ? output(key, "selfp-fml-said") : h(doc, "span", { class: "selfp-fml-note" }, "no value given"));
        terms.appendChild(given);
      }
    }
    const result = h(doc, "div", { class: "selfp-fml-out", style: colour(fl.key) }, h(doc, "span", { class: "selfp-fml-name" }, fl.name), h(doc, "span", { class: "selfp-fml-op", "aria-hidden": "true" }, "="), output(fl.key, "selfp-fml-val"));
    box.append(eq, terms.children.length ? terms : "", result);
    root.appendChild(box);
  }
  const reset = h(doc, "button", { type: "button", class: "selfp-fml-reset", disabled: true }, "As written") as HTMLButtonElement;
  reset.addEventListener("click", () => {
    for (const x of fields) [x.input.value, values[x.term.key]] = [String(x.term.amount.shown), x.term.amount.value];
    update();
  });
  if (fields.length) root.appendChild(reset);
  element.appendChild(root);
  function update(): void {
    const worked = solve(f, values);
    for (const o of outs) {
      const unit = unitOf(f, { k: "name", n: o.key });
      o.el.textContent = sayValue(worked[o.key] ?? values[o.key] ?? f.terms.find((t) => t.key === o.key)?.amount.value ?? NaN, unit === "%" ? "" : unit, unit === "%");
    }
    const moved = fields.map((x) => x.card.classList.toggle("is-changed", x.input.value.trim() === "" || Number(x.input.value) !== x.term.amount.shown));
    reset.disabled = !moved.includes(true);
  }
  update();
  if (f.problems.length) {
    const first = f.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${f.problems.length > 1 ? ` (${f.problems.length - 1} more)` : ""}`));
  }
}

export function createFormulaClient(): ClientPlugin {
  return {
    name: "formula",
    hydrate(element) {
      const f = parseFormula(sourceOf(element));
      // No formula: this is not one, and the text stays as it was written.
      if (f.formulas.length === 0) return;
      const doc = prepare(element, "formula");
      element.setAttribute("contenteditable", "false");
      drawFormula(doc, element, f);
    },
  };
}
