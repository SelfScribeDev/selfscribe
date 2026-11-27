/**
 * TeX-aware scanning for the `tikz` plugin (after NuaLatex's lex.js and util.js): balanced
 * groups, `%` comments, pgfkeys option lists, TeX dimensions and pgfmath-style arithmetic.
 * Arithmetic is a small parser of its own: nothing here is ever evaluated as code.
 */

export interface Opt {
  k: string;
  v?: string;
}

const CLOSE: Record<string, string> = { "{": "}", "[": "]", "(": ")" };

/** Index of the character closing the group opened at `s[i]` (`{`, `[` or `(`), or -1. */
export function findClose(s: string, i: number): number {
  const open = s[i] ?? "";
  const close = CLOSE[open];
  if (!close) return -1;
  let depth = 0;
  let brace = 0;
  for (let j = i; j < s.length; j++) {
    const ch = s[j];
    if (ch === "\\") {
      j++;
      continue;
    }
    if (ch === "%") {
      const e = s.indexOf("\n", j);
      if (e < 0) return -1;
      j = e;
      continue;
    }
    if (open !== "{") {
      if (ch === "{") {
        brace++;
        continue;
      }
      if (ch === "}") {
        brace--;
        continue;
      }
      if (brace > 0) continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}

function isCommentPos(s: string, i: number): boolean {
  const ls = s.lastIndexOf("\n", i - 1) + 1;
  for (let j = ls; j < i; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "%") return true;
  }
  return false;
}

/** `indexOf` that skips matches inside `%` comments. */
export function find(s: string, needle: string, from = 0): number {
  let i = s.indexOf(needle, from);
  while (i >= 0 && isCommentPos(s, i)) i = s.indexOf(needle, i + 1);
  return i;
}

export function skipWs(s: string, i: number, comments = true): number {
  while (i < s.length) {
    const ch = s[i] ?? "";
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (comments && ch === "%") {
      const e = s.indexOf("\n", i);
      i = e < 0 ? s.length : e + 1;
      continue;
    }
    break;
  }
  return i;
}

export function stripComments(s: string): string {
  return s
    .split("\n")
    .map((line) => {
      for (let j = 0; j < line.length; j++) {
        if (line[j] === "\\") {
          j++;
          continue;
        }
        if (line[j] === "%") return line.slice(0, j);
      }
      return line;
    })
    .join("\n");
}

/** `{x}` → `x` (one level, only when the braces wrap the whole value). */
export function unbrace(v: string | undefined): string {
  if (v === undefined) return "";
  let s = v.trim();
  if (s[0] === "{" && findClose(s, 0) === s.length - 1) s = s.slice(1, -1).trim();
  return s;
}

/** Splits at top-level `sep` (not inside `{}`, `()` or `[]`). */
export function splitTop(s: string, sep = ","): string[] {
  const out: string[] = [];
  let cur = "";
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] ?? "";
    if (ch === "\\") {
      cur += ch + (s[i + 1] ?? "");
      i++;
      continue;
    }
    if (ch === "{" || ch === "(" || ch === "[") depth++;
    else if (ch === "}" || ch === ")" || ch === "]") depth--;
    if (depth === 0 && s.startsWith(sep, i)) {
      out.push(cur);
      cur = "";
      i += sep.length - 1;
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/** A pgfkeys option list (the inside of `[...]`) as `{k, v?}` entries, comments dropped. */
export function parseOpts(src: string | undefined): Opt[] {
  const out: Opt[] = [];
  if (!src) return out;
  const s = stripComments(src);
  const push = (raw: string) => {
    const t = raw.replace(/\s+/g, " ").trim();
    if (!t) return;
    let eq = -1;
    let d = 0;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === "{" || ch === "(" || ch === "[") d++;
      else if (ch === "}" || ch === ")" || ch === "]") d--;
      else if (ch === "=" && d === 0) {
        eq = i;
        break;
      }
    }
    out.push(eq < 0 ? { k: t } : { k: t.slice(0, eq).trim(), v: t.slice(eq + 1).trim() });
  };
  for (const part of splitTop(s, ",")) push(part);
  return out;
}


// ------------------------------------------------------------------ units and arithmetic

/** One TeX point in centimetres; every length inside the plugin is in cm. */
export const PT = 2.54 / 72.27;
const UNITS: Record<string, number> = {
  cm: 1,
  mm: 0.1,
  pt: PT,
  bp: 2.54 / 72,
  in: 2.54,
  pc: 12 * PT,
  dd: (1238 / 1157) * PT,
  cc: ((12 * 1238) / 1157) * PT,
  sp: PT / 65536,
  px: 2.54 / 96,
};

const FUNCS: Record<string, (...a: number[]) => number> = {
  sin: (d = 0) => Math.sin((d * Math.PI) / 180),
  cos: (d = 0) => Math.cos((d * Math.PI) / 180),
  tan: (d = 0) => Math.tan((d * Math.PI) / 180),
  asin: (v = 0) => (Math.asin(v) * 180) / Math.PI,
  acos: (v = 0) => (Math.acos(v) * 180) / Math.PI,
  atan: (v = 0) => (Math.atan(v) * 180) / Math.PI,
  atan2: (y = 0, x = 0) => (Math.atan2(y, x) * 180) / Math.PI,
  sqrt: (v = 0) => Math.sqrt(v),
  abs: (v = 0) => Math.abs(v),
  exp: (v = 0) => Math.exp(v),
  ln: (v = 0) => Math.log(v),
  log10: (v = 0) => Math.log10(v),
  pow: (a = 0, b = 0) => a ** b,
  min: (...a) => Math.min(...a),
  max: (...a) => Math.max(...a),
  floor: (v = 0) => Math.floor(v),
  ceil: (v = 0) => Math.ceil(v),
  round: (v = 0) => Math.round(v),
  deg: (r = 0) => (r * 180) / Math.PI,
  rad: (d = 0) => (d * Math.PI) / 180,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

/**
 * A pgfmath-style expression: numbers, `+ - * / ^`, brackets, `pi`, `e`, degree-based
 * `sin cos tan` and friends, the `r` suffix (radians) and variables such as `\x`. NaN when
 * the text is anything else.
 */
export function evalExpr(src: string, vars: Readonly<Record<string, number>> = {}): number {
  const s = src;
  let i = 0;
  const ws = () => {
    while (i < s.length && /\s/.test(s[i] ?? "")) i++;
  };
  const fail = (): never => {
    throw new Error("expr");
  };
  const expr = (): number => {
    let v = term();
    for (;;) {
      ws();
      const ch = s[i];
      if (ch === "+") {
        i++;
        v += term();
      } else if (ch === "-") {
        i++;
        v -= term();
      } else return v;
    }
  };
  const term = (): number => {
    let v = unary();
    for (;;) {
      ws();
      const ch = s[i];
      if (ch === "*") {
        i++;
        v *= unary();
      } else if (ch === "/") {
        i++;
        v /= unary();
      } else return v;
    }
  };
  const unary = (): number => {
    ws();
    if (s[i] === "-") {
      i++;
      return -unary();
    }
    if (s[i] === "+") {
      i++;
      return unary();
    }
    return power();
  };
  const power = (): number => {
    const b = postfix();
    ws();
    if (s[i] === "^") {
      i++;
      return b ** unary();
    }
    return b;
  };
  const postfix = (): number => {
    const v = primary();
    ws();
    // `\x r`: the value is in radians (pgfmath), so turn it into degrees.
    if (s[i] === "r" && !/[A-Za-z]/.test(s[i + 1] ?? "")) {
      i++;
      return (v * 180) / Math.PI;
    }
    return v;
  };
  const primary = (): number => {
    ws();
    const ch = s[i] ?? "";
    if (ch === "(" || ch === "{") {
      i++;
      const v = expr();
      ws();
      if (s[i] !== (ch === "(" ? ")" : "}")) fail();
      i++;
      return v;
    }
    const num = /^(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/i.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return Number(num[0]);
    }
    const v = /^\\[A-Za-z@]+/.exec(s.slice(i));
    if (v) {
      i += v[0].length;
      const val = vars[v[0]];
      if (val === undefined) fail();
      return val ?? NaN;
    }
    const id = /^[A-Za-z][A-Za-z0-9]*/.exec(s.slice(i));
    if (id) {
      i += id[0].length;
      const name = id[0];
      const fn = FUNCS[name];
      ws();
      if (fn && s[i] === "(") {
        i++;
        const args: number[] = [];
        ws();
        if (s[i] !== ")") {
          for (;;) {
            args.push(expr());
            ws();
            if (s[i] === ",") {
              i++;
              continue;
            }
            break;
          }
        }
        if (s[i] !== ")") fail();
        i++;
        return fn(...args);
      }
      const c = CONSTS[name];
      if (c !== undefined) return c;
      fail();
    }
    return fail();
  };
  try {
    const v = expr();
    ws();
    if (i < s.length) return NaN;
    return Number.isFinite(v) ? v : NaN;
  } catch {
    return NaN;
  }
}

/** A plain number or expression (no units). */
export function num(str: string | undefined, vars?: Readonly<Record<string, number>>): number {
  const s = String(str ?? "").trim();
  return s ? evalExpr(s, vars) : NaN;
}

/**
 * A TeX length or simple length arithmetic, in cm. Bare numbers use `defUnit`; em and ex are
 * relative to `emPt` (the font size in pt). NaN when it cannot be read.
 */
export function dim(str: string | undefined, defUnit = "cm", emPt = 10, vars?: Readonly<Record<string, number>>): number {
  if (str === undefined) return NaN;
  let s = String(str).trim();
  while (/^\{[\s\S]*\}$/.test(s) && findClose(s, 0) === s.length - 1) s = s.slice(1, -1).trim();
  if (!s) return NaN;
  let hadUnit = false;
  const f = (u: string): number => (u === "em" ? emPt * PT : u === "ex" ? emPt * 0.43 * PT : (UNITS[u] ?? NaN));
  s = s.replace(/\\pgflinewidth/g, () => {
    hadUnit = true;
    return `(${0.4 * PT})`;
  });
  s = s.replace(/(\d*\.?\d+(?:e[-+]?\d+)?)\s*(cm|mm|pt|bp|in|pc|dd|cc|sp|px|em|ex)(?![a-zA-Z])/gi, (_m, n: string, u: string) => {
    hadUnit = true;
    return `(${parseFloat(n) * f(u.toLowerCase())})`;
  });
  const v = evalExpr(s, vars);
  if (!Number.isFinite(v)) return NaN;
  return hadUnit ? v : v * (f(defUnit) || 1);
}

/** 1-based line of offset `i` in `s`. */
export function lineAt(s: string, i: number): number {
  let n = 1;
  for (let j = 0; j < i && j < s.length; j++) if (s[j] === "\n") n++;
  return n;
}
