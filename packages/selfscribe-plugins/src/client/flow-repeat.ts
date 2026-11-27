/**
 * `flow`: one drawn part placed many times (D256). A `repeat` line places a block as a row, a
 * column or a grid, and names the copies after it:
 *
 *   repeat cell as c 4x3 at 0,0 gap 20 n={i}      c1 … c12, four across and three down
 *   repeat cell as c 5 across gap 20 joined       c1 → c2 → … → c5
 *   repeat cell as c 4x2 joined all               c1 → … → c4 → c5 → … → c8, through the grid
 *   repeat rung as r 6 down join="{this}.l -> {below}.l"
 *
 * Each copy's values are worked out from `{i}` (from 1), `{row}`, `{col}`, the block's values
 * and small sums of them (`{i*2}`, `{row+1}`): numbers, + - * / and brackets, nothing more.
 * The copies are kept in order by `keep` rules the line brings (a row of each row, a column of
 * the first of each), so they sit side by side however big each one is drawn, and the line
 * stays one line: the copies are never written out. No DOM here.
 */

/** How many copies one line may make. */
export const REPEAT_MAX = 500;

/** A `repeat` line, as read. */
export interface FlowRepeat {
  block: string;
  /** The copies are named this and their number: `c1`, `c2` … */
  prefix: string;
  cols: number;
  rows: number;
  /** As written: `5 across`, `5 down`, or `4x3`. */
  way: "across" | "down" | "grid";
  x: number;
  y: number;
  gapX: number;
  gapY: number;
  /** The values as written, worked out for each copy. */
  values: Record<string, string>;
  /**
   * `joined`: each joined to the next in its row (down a column, to the one below); `joined all`:
   * each to the next by number, so the end of a row goes on to the start of the next.
   */
  joined: false | "rows" | "all";
  /** `join="{this}.out -> {next}.in"`: a link written for each copy that has the names it uses. */
  joins: string[];
  line: number;
}

/** One copy of a repeat: its name, its number (from 1, across then down), its row and column (from 1). */
export interface Copy {
  id: string;
  i: number;
  row: number;
  col: number;
}

/** The copies a repeat makes, in order. */
export function copiesOf(r: Pick<FlowRepeat, "prefix" | "cols" | "rows">): Copy[] {
  const out: Copy[] = [];
  for (let row = 1; row <= r.rows; row++) for (let col = 1; col <= r.cols; col++) out.push({ id: `${r.prefix}${(row - 1) * r.cols + col}`, i: (row - 1) * r.cols + col, row, col });
  return out;
}

/** The copy at `row`, `col` (from 1), or null past the edge. */
export function copyAt(r: Pick<FlowRepeat, "prefix" | "cols" | "rows">, row: number, col: number): string | null {
  return row >= 1 && col >= 1 && row <= r.rows && col <= r.cols ? `${r.prefix}${(row - 1) * r.cols + col}` : null;
}

/** A number as a value is written: whole when it is, else to four places. */
export function numberText(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e4) / 1e4);
}

const NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;

/**
 * Works out a small sum: numbers, names (whose values `vars` gives), + - * / and brackets.
 * Gives the number, or a sentence saying what is wrong with `{expr}`.
 */
export function sum(expr: string, vars: (name: string) => string | undefined): number | string {
  const shown = `“{${expr}}”`;
  const toks: string[] = [];
  const re = /\s*(\d+(?:\.\d+)?|[\p{L}_][\p{L}\p{N}_]*|[-+*/()]|\S)/uy;
  for (let m = re.exec(expr); m && m.index < expr.length; m = re.exec(expr)) toks.push(m[1] as string);
  if (!toks.length) return `${shown} is empty: write a value or a sum, like {i*2}`;
  const bad = toks.find((t) => !/^(\d+(\.\d+)?|[-+*/()])$/.test(t) && !NAME.test(t));
  if (bad) return `${shown} has “${bad}”: a sum here is numbers, i, row, col and the block's values, with + - * / and brackets`;
  let at = 0;
  let problem = "";
  const fail = (msg: string): number => {
    if (!problem) problem = msg;
    return NaN;
  };
  const atom = (): number => {
    const t = toks[at++];
    if (t === undefined) return fail(`${shown} is not a whole sum: something is missing at its end`);
    if (t === "-") return -atom();
    if (t === "+") return atom();
    if (t === "(") {
      const v = add();
      if (toks[at++] !== ")") return fail(`${shown} opens a bracket it does not close`);
      return v;
    }
    if (/^\d/.test(t)) return Number(t);
    if (NAME.test(t)) {
      const v = vars(t);
      if (v === undefined) return fail(`${shown} uses “${t}”, which is not i, row, col or a value given to the block`);
      const n = Number(v.trim());
      if (v.trim() === "" || !Number.isFinite(n)) return fail(`${shown}: ${t} is “${v}”, which is not a number`);
      return n;
    }
    return fail(`${shown} is not a whole sum: “${t}” is out of place`);
  };
  const mul = (): number => {
    let v = atom();
    while (toks[at] === "*" || toks[at] === "/") v = toks[at++] === "*" ? v * atom() : v / atom();
    return v;
  };
  const add = (): number => {
    let v = mul();
    while (toks[at] === "+" || toks[at] === "-") v = toks[at++] === "+" ? v + mul() : v - mul();
    return v;
  };
  const v = add();
  if (problem) return problem;
  if (at < toks.length) return `${shown} is not a whole sum: “${toks[at]}” is out of place`;
  if (!Number.isFinite(v)) return `${shown} does not come to a number (a division by nothing?)`;
  return v;
}

/**
 * `s` with each `{…}` worked out: a name gives its value as it is (text or a number), anything
 * else is a sum. What cannot be worked out is told to `problem` and left as written.
 */
export function fillValue(s: string, vars: (name: string) => string | undefined, problem: (message: string) => void): string {
  return s.replace(/\{([^{}]*)\}/g, (whole, inner: string) => {
    const e = inner.trim();
    if (NAME.test(e) || /^[\p{L}_][\p{L}\p{N}_-]*$/u.test(e)) {
      const v = vars(e);
      if (v !== undefined) return v;
      // A name with a dash is a name, never a sum (`{part-a}`).
      if (!NAME.test(e)) {
        problem(`“{${e}}” is not i, row, col or a value given to the block`);
        return whole;
      }
    }
    const n = sum(e, vars);
    if (typeof n === "string") {
      problem(n);
      return whole;
    }
    return numberText(n);
  });
}
