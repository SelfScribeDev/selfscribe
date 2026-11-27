/**
 * `truth`: a truth table worked out from a logic expression, or several side by side.
 *
 *   ```truth
 *   # When the alarm sounds
 *   alarm = door and not key
 *   siren = alarm or test
 *   ```
 *
 * One expression a line, alone or named (`alarm = …`; a later line may use the name). `and or
 * not xor`, `&& || !`, `∧ ∨ ¬`, `& | ~`, `->` or `implies`, `<->` or `iff`, brackets, and `true`,
 * `false`, `1`, `0` are understood. The other names are the inputs, in the order they first
 * appear, up to six. A line `steps` adds a quiet column for each bracketed part, a line `bits`
 * writes 1 and 0 for the marks, `>` before a line lights its column, and a `# Title` line first
 * is a caption. Under the table it says in how many rows each is true, and which agree in every row.
 *
 * Without the plugin the block is its own text: the expressions, one a line.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

type Op = "and" | "or" | "xor" | "implies" | "iff";
export type Logic = { k: "var"; name: string } | { k: "const"; v: boolean } | { k: "not"; a: Logic } | { k: "op"; op: Op; a: Logic; b: Logic };

const WORDS: Record<string, Op | "not"> = {
  and: "and", "&&": "and", "&": "and", "∧": "and", "·": "and", or: "or", "||": "or", "|": "or", "∨": "or", "+": "or",
  xor: "xor", "⊕": "xor", "^": "xor", implies: "implies", "->": "implies", "→": "implies", iff: "iff", "<->": "iff", "<=>": "iff", "↔": "iff",
  not: "not", "!": "not", "~": "not", "¬": "not",
};
const TOKEN = /\s*(<->|<=>|->|&&|\|\||[&|!~¬∧∨⊕^()·+↔→]|[A-Za-z_][\w']*|[01])/y;

export interface Parsed { expr: Logic | null; steps: { text: string; expr: Logic }[]; names: string[]; ops: number; error: string }

/** Reads `A and (B or not C)`, with no eval. Never throws: what it cannot read is `error`. */
export function parseLogic(src: string): Parsed {
  const toks: { text: string; start: number; end: number }[] = [];
  for (let at = 0; src.slice(at).trim(); at = TOKEN.lastIndex) {
    TOKEN.lastIndex = at;
    const m = TOKEN.exec(src);
    if (!m) return { expr: null, steps: [], names: [], ops: 0, error: `"${src.slice(at).trim().charAt(0)}" is not part of logic: use and, or, not and brackets` };
    toks.push({ text: m[1] as string, start: TOKEN.lastIndex - (m[1] as string).length, end: TOKEN.lastIndex });
  }
  const out: Parsed = { expr: null, steps: [], names: [], ops: 0, error: toks.length ? "" : "there is no expression" };
  let i = 0;
  const word = (t?: { text: string }) => (t ? WORDS[t.text.toLowerCase()] : undefined);
  const take = (op: Op | "not"): boolean => (word(toks[i]) === op ? (i++, out.ops++, true) : false);
  const fail = (msg: string): Logic => ((out.error ||= msg), { k: "const", v: false });
  const atom = (): Logic => {
    const t = toks[i++];
    if (!t) return fail("something is missing at the end");
    if (t.text === "(") {
      const inner = iff();
      const close = toks[i];
      if (close?.text !== ")") return fail("a bracket is opened and not closed");
      i++;
      out.steps.push({ text: src.slice(t.start, close.end), expr: inner });
      return inner;
    }
    if (/^(true|1)$/i.test(t.text) || /^(false|0)$/i.test(t.text)) return { k: "const", v: /^(true|1)$/i.test(t.text) };
    if (word(t) || !/^[A-Za-z_]/.test(t.text)) return fail(`"${t.text}" stands where a name should`);
    if (!out.names.includes(t.text)) out.names.push(t.text);
    return { k: "var", name: t.text };
  };
  const not = (): Logic => (take("not") ? { k: "not", a: not() } : atom());
  const chain = (op: Op, next: () => Logic) => (): Logic => {
    let a = next();
    while (take(op)) a = { k: "op", op, a, b: next() };
    return a;
  };
  const and = chain("and", not);
  const or = chain("or", chain("xor", and));
  const implies = (): Logic => {
    const a = or();
    return take("implies") ? { k: "op", op: "implies", a, b: implies() } : a;
  };
  const iff = chain("iff", implies);
  const expr = iff();
  if (!out.error && i < toks.length) fail(toks[i]?.text === ")" ? "a bracket is closed that was never opened" : `"${toks[i]?.text}" is out of place`);
  // A bracket round the whole line is the result itself, not a step; a part written twice is one step.
  out.steps = out.steps.filter((s, k, all) => s.text.trim() !== src.trim() && all.findIndex((x) => x.text === s.text) === k);
  return out.error ? { ...out, expr: null } : { ...out, expr };
}

export function truthOf(e: Logic, get: (name: string) => boolean): boolean {
  if (e.k === "const") return e.v;
  if (e.k === "var") return get(e.name);
  if (e.k === "not") return !truthOf(e.a, get);
  const [a, b] = [truthOf(e.a, get), truthOf(e.b, get)];
  return e.op === "and" ? a && b : e.op === "or" ? a || b : e.op === "xor" ? a !== b : e.op === "implies" ? !a || b : a === b;
}

export interface TruthLine { name: string; source: string; parsed: Parsed; lit: boolean; line: number }
export interface Truth { title: string; lines: TruthLine[]; vars: string[]; steps: boolean; bits: boolean; problems: { line: number; message: string }[] }

export function parseTruth(source: string): Truth {
  const out: Truth = { title: "", lines: [], vars: [], steps: false, bits: false, problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.lines.length && !out.title && titleOf(t) !== null) { out.title = titleOf(t) as string; continue; }
    if (/^(steps|bits)$/i.test(t)) { out[t.toLowerCase() as "steps" | "bits"] = true; continue; }
    const body = t.replace(/^>\s+/, "");
    const named = /^([A-Za-z_][\w']*)\s*=(?![=>])\s*(.*)$/.exec(body);
    const src = named ? (named[2] as string) : body;
    const parsed = parseLogic(src);
    if (parsed.error) { out.problems.push({ line, message: `"${src}" cannot be read: ${parsed.error}` }); continue; }
    out.lines.push({ name: named?.[1] ?? "", source: src.trim(), parsed, lit: body !== t, line });
  }
  const defined = new Set(out.lines.map((l) => l.name).filter(Boolean));
  for (const l of out.lines) for (const n of l.parsed.names) if (!defined.has(n) && !out.vars.includes(n)) out.vars.push(n);
  if (out.vars.length > 6) out.problems.push({ line: out.lines[0]?.line ?? 1, message: `there are ${out.vars.length} names (${out.vars.join(", ")}) and a table holds six: split it into smaller expressions` });
  const table = workOut(out);
  out.lines.forEach((l, k) => { if (table.loops.has(k)) out.problems.push({ line: l.line, message: `"${l.name}" is worked out from itself, round a loop` }); });
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

/** Every row of the table: the inputs, each line's steps and each line's result. */
export function workOut(t: Truth): { inputs: boolean[][]; results: boolean[][]; steps: boolean[][][]; loops: Set<number> } {
  const loops = new Set<number>();
  const rows = t.vars.length > 6 ? 0 : 2 ** t.vars.length;
  const inputs = Array.from({ length: rows }, (_, r) => t.vars.map((_, i) => ((r >> (t.vars.length - 1 - i)) & 1) === 1));
  const at = (row: boolean[]) => {
    const busy = new Set<number>();
    const get = (name: string): boolean => {
      const v = t.vars.indexOf(name);
      if (v >= 0) return row[v] as boolean;
      const k = t.lines.findIndex((l) => l.name === name);
      if (k < 0 || busy.has(k)) return loops.add(k), false;
      busy.add(k);
      const out = truthOf(t.lines[k]?.parsed.expr as Logic, get);
      busy.delete(k);
      return out;
    };
    return get;
  };
  const results = t.lines.map((l) => inputs.map((row) => truthOf(l.parsed.expr as Logic, at(row))));
  const steps = t.lines.map((l) => l.parsed.steps.map((s) => inputs.map((row) => truthOf(s.expr, at(row)))));
  loops.delete(-1);
  return { inputs, results, steps, loops };
}

/** What a line is called in words: its name, or the expression as written. */
const label = (doc: Document, l: TruthLine) => (l.name ? h(doc, "b", undefined, l.name) : h(doc, "code", undefined, l.source));

export function drawTruth(doc: Document, element: Element, t: Truth): void {
  element.textContent = "";
  if (t.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, t.title));
  const { inputs, results, steps } = workOut(t);
  if (inputs.length && t.lines.length) {
    const cell = (v: boolean, cls: string) => {
      const td = h(doc, "td", { class: `${cls}${v ? " is-true" : " is-false"}` });
      td.appendChild(t.bits ? doc.createTextNode(v ? "1" : "0") : h(doc, "span", { class: "selfp-tt-mark", role: "img", "aria-label": v ? "true" : "false" }));
      return td;
    };
    const table = h(doc, "table", { class: `selfp-tt-table${t.bits ? " is-bits" : ""}`, "aria-label": t.title || `Truth table of ${t.lines.map((l) => l.name || l.source).join(", ")}` });
    const head = h(doc, "tr");
    for (const v of t.vars) head.appendChild(h(doc, "th", { scope: "col", class: "selfp-tt-var" }, v));
    t.lines.forEach((l) => {
      if (t.steps) for (const s of l.parsed.steps) head.appendChild(h(doc, "th", { scope: "col", class: "selfp-tt-step" }, h(doc, "code", undefined, s.text)));
      const th = h(doc, "th", { scope: "col", class: `selfp-tt-result${l.lit ? " is-lit" : ""}` }, label(doc, l));
      if (l.name) th.appendChild(h(doc, "code", { class: "selfp-tt-src" }, l.source));
      head.appendChild(th);
    });
    const body = h(doc, "tbody");
    inputs.forEach((row, r) => {
      const tr = h(doc, "tr");
      row.forEach((v) => tr.appendChild(cell(v, "selfp-tt-var")));
      t.lines.forEach((l, k) => {
        if (t.steps) steps[k]?.forEach((col) => tr.appendChild(cell(col[r] as boolean, "selfp-tt-step")));
        tr.appendChild(cell(results[k]?.[r] as boolean, `selfp-tt-result${l.lit ? " is-lit" : ""}`));
      });
      body.appendChild(tr);
    });
    table.append(h(doc, "thead", undefined, head), body);
    element.appendChild(h(doc, "div", { class: "selfp-tt-wrap" }, table));
    const say = h(doc, "div", { class: "selfp-tt-say" });
    t.lines.forEach((l, k) => {
      const yes = results[k]?.filter(Boolean).length ?? 0;
      const words = yes === inputs.length ? ` is always true, in all ${yes} rows.` : yes === 0 ? " is never true." : ` is true in ${yes} of ${inputs.length} rows.`;
      say.appendChild(h(doc, "p", undefined, label(doc, l), words));
    });
    // Lines that agree in every row are the same, said once for each set of them.
    const seen = new Set<number>();
    t.lines.forEach((_, k) => {
      const same = t.lines.map((_, j) => j).filter((j) => j >= k && !seen.has(j) && results[j]?.join() === results[k]?.join());
      if (same.length < 2) return;
      for (const j of same) seen.add(j);
      const p = h(doc, "p", { class: "selfp-tt-same" });
      same.forEach((j, n) => p.append(n === 0 ? "" : n === same.length - 1 ? " and " : ", ", label(doc, t.lines[j] as TruthLine)));
      p.append(same.length === 2 ? " are the same in every row." : " are all the same in every row.");
      say.appendChild(p);
    });
    element.appendChild(say);
  }
  if (t.problems.length) {
    const first = t.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${t.problems.length > 1 ? ` (${t.problems.length - 1} more)` : ""}`));
  }
}

export function createTruthClient(): ClientPlugin {
  return {
    name: "truth",
    hydrate(element) {
      const t = parseTruth(sourceOf(element));
      // No line with logic in it (an operator, or a name given to one): the text stays as it was written.
      if (!t.lines.some((l) => l.parsed.ops > 0 || l.name)) return;
      const doc = prepare(element, "truth");
      element.setAttribute("contenteditable", "false");
      drawTruth(doc, element, t);
    },
  };
}
