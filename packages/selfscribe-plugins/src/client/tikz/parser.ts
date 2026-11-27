/**
 * TikZ source → picture model, for the `tikz` plugin (after NuaLatex's parser.js).
 *
 * All lengths are in cm and y points up, as in TikZ. What the model does not cover
 * (`\foreach`, `\matrix`, `\pic`, unknown environments…) is listed in `skipped` with its line,
 * so the picture still draws and the reader is told what is missing. A real syntax error
 * (an unclosed group, a statement without its `;`) makes `parseTikz` return an error.
 */

import { dim, find, findClose, lineAt, num, parseOpts, skipWs, splitTop, type Opt } from "./lex.js";

export interface Pt {
  x: number;
  y: number;
}

interface CoordBase {
  /** `+` or `++` (relative), or empty. */
  rel: string;
  opts?: Opt[];
}
export type Coord = CoordBase &
  (
    | { type: "xy"; x: number; y: number }
    | { type: "polar"; a: number; r: number }
    | { type: "node"; name: string; anchor: string }
    | { type: "perp"; op: "|-" | "-|"; a: Coord; b: Coord }
    | { type: "calc"; raw: string }
    | { type: "raw"; raw: string }
  );

export type PathOp = "--" | "|-" | "-|" | "rectangle" | "to" | "edge" | "grid" | "circle" | "ellipse" | "arc";
export type El =
  | { t: "c"; c: Coord }
  | { t: "op"; op: PathOp; opts: Opt[]; arg: string | null }
  | { t: "controls"; cs: Coord[] }
  | { t: "node"; opts: Opt[]; name: string | null; at: Coord | null; text: string }
  | { t: "coordname"; opts: Opt[]; name: string | null }
  | { t: "cycle" }
  | { t: "plot"; opts: Opt[]; pts: Pt[] }
  | { t: "plotfn"; opts: Opt[]; x: string; y: string }
  | { t: "opts"; opts: Opt[] };

interface ItemBase {
  scope: number | null;
  layer: string;
  line: number;
}
export type Item = ItemBase &
  (
    | { kind: "node"; name: string; opts: Opt[]; at: Coord | null; text: string }
    | { kind: "coordinate"; name: string; opts: Opt[]; at: Coord | null }
    | { kind: "path"; cmd: string; opts: Opt[]; els: El[] }
  );

export interface Scope {
  opts: Opt[];
  parent: number | null;
}

export interface Picture {
  picOpts: Opt[];
  items: Item[];
  scopes: Scope[];
  layers: string[];
  /** Source text that defines styles and colours (`\tikzset`, `\definecolor`, the preamble). */
  defs: string[];
  /** What was left out, with its line. */
  skipped: { what: string; line: number }[];
}

export type ParseResult = { ok: true; pic: Picture } | { ok: false; message: string; line: number };

class TikzSyntaxError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(message);
  }
}

// ------------------------------------------------------------------ coordinates

export function parseCoord(inner: string, rel = ""): Coord {
  let t = inner.trim();
  let opts: Opt[] | undefined;
  if (t[0] === "$" && t[t.length - 1] === "$") return { type: "calc", raw: t, rel };
  if (t[0] === "[") {
    const e = findClose(t, 0);
    if (e > 0) {
      opts = parseOpts(t.slice(1, e));
      t = t.slice(e + 1).trim();
    }
  }
  const base = opts ? { rel, opts } : { rel };
  const perp = splitTop(t, "|-");
  const perp2 = perp.length === 1 ? splitTop(t, "-|") : null;
  const pp = perp.length === 2 ? perp : perp2 && perp2.length === 2 ? perp2 : null;
  if (pp) {
    const strip = (x: string) => x.trim().replace(/^\((.*)\)$/, "$1");
    return { ...base, type: "perp", op: perp.length === 2 ? "|-" : "-|", a: parseCoord(strip(pp[0] ?? "")), b: parseCoord(strip(pp[1] ?? "")) };
  }
  const comma = splitTop(t, ",");
  if (comma.length === 2) {
    const x = dim(comma[0]);
    const y = dim(comma[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? { ...base, type: "xy", x, y } : { ...base, type: "raw", raw: t };
  }
  const colon = splitTop(t, ":");
  if (colon.length === 2) {
    const a = num(colon[0]);
    const r = dim(colon[1]);
    if (Number.isFinite(a) && Number.isFinite(r)) return { ...base, type: "polar", a, r };
  }
  const m = /^([^.]+?)(?:\.(.+))?$/.exec(t);
  if (t && m && !/[(){}[\]$]/.test(t)) return { ...base, type: "node", name: (m[1] ?? "").trim(), anchor: (m[2] ?? "").trim() };
  return { ...base, type: "raw", raw: t };
}

// ------------------------------------------------------------------ node specs and paths

interface NodeSpec {
  opts: Opt[];
  name: string | null;
  at: Coord | null;
  text: string | null;
  end: number;
}

/** Reads `[opts] (name) at (c) {text}` from `s[i]`; null when it is not one. */
function readNodeSpec(s: string, i: number, allowNoText: boolean): NodeSpec | null {
  const r: NodeSpec = { opts: [], name: null, at: null, text: null, end: i };
  for (let guard = 0; guard < 50; guard++) {
    i = skipWs(s, i);
    const ch = s[i];
    if (ch === "[" || ch === "(" || ch === "{") {
      const e = findClose(s, i);
      if (e < 0) return null;
      const inner = s.slice(i + 1, e);
      if (ch === "[") r.opts = r.opts.concat(parseOpts(inner));
      else if (ch === "(") r.name = inner.trim();
      else {
        r.text = inner;
        r.end = e + 1;
        return r;
      }
      i = e + 1;
      continue;
    }
    if (s.startsWith("at", i) && /[\s(]/.test(s[i + 2] ?? "")) {
      i = skipWs(s, i + 2);
      if (s[i] !== "(") return null;
      const e = findClose(s, i);
      if (e < 0) return null;
      r.at = parseCoord(s.slice(i + 1, e));
      i = e + 1;
      continue;
    }
    if (allowNoText) {
      r.end = i;
      return r;
    }
    return null;
  }
  return null;
}

function readOptsRun(s: string, j: number): { opts: Opt[]; j: number } | null {
  let opts: Opt[] = [];
  j = skipWs(s, j);
  while (s[j] === "[") {
    const e = findClose(s, j);
    if (e < 0) return null;
    opts = opts.concat(parseOpts(s.slice(j + 1, e)));
    j = skipWs(s, e + 1);
  }
  return { opts, j };
}

/** The text after `\draw` (up to its `;`) as options and path elements; null when unsupported. */
export function parsePath(s: string): { opts: Opt[]; els: El[] } | null {
  let i = 0;
  let opts: Opt[] = [];
  const els: El[] = [];
  let rel = "";
  for (let guard = 0; guard < 5000; guard++) {
    i = skipWs(s, i);
    if (i >= s.length) return { opts, els };
    const ch = s[i];
    if (ch === "[") {
      const e = findClose(s, i);
      if (e < 0) return null;
      const o = parseOpts(s.slice(i + 1, e));
      if (!els.length) opts = opts.concat(o);
      else els.push({ t: "opts", opts: o });
      i = e + 1;
      continue;
    }
    if (ch === "+") {
      rel = s[i + 1] === "+" ? "++" : "+";
      i += rel.length;
      continue;
    }
    if (ch === "(") {
      const e = findClose(s, i);
      if (e < 0) return null;
      els.push({ t: "c", c: parseCoord(s.slice(i + 1, e), rel) });
      rel = "";
      i = e + 1;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === "--" || two === "|-" || two === "-|") {
      els.push({ t: "op", op: two, opts: [], arg: null });
      i += 2;
      continue;
    }
    if (two === "..") {
      let j = skipWs(s, i + 2);
      if (!s.startsWith("controls", j)) return null;
      j = skipWs(s, j + 8);
      const cs: Coord[] = [];
      for (let k = 0; k < 2; k++) {
        let r2 = "";
        if (s[j] === "+") {
          r2 = s[j + 1] === "+" ? "++" : "+";
          j += r2.length;
        }
        if (s[j] !== "(") return null;
        const e = findClose(s, j);
        if (e < 0) return null;
        cs.push(parseCoord(s.slice(j + 1, e), r2));
        j = skipWs(s, e + 1);
        if (k === 0 && s.startsWith("and", j)) {
          j = skipWs(s, j + 3);
          continue;
        }
        break;
      }
      if (!s.startsWith("..", j)) return null;
      els.push({ t: "controls", cs });
      i = j + 2;
      continue;
    }
    const word = /^[a-zA-Z]+/.exec(s.slice(i, i + 20))?.[0];
    if (!word) return null;
    const j = i + word.length;
    if (word === "node" || word === "coordinate") {
      const r = readNodeSpec(s, j, word === "coordinate");
      if (!r) return null;
      els.push(word === "node" ? { t: "node", opts: r.opts, name: r.name, at: r.at, text: r.text ?? "" } : { t: "coordname", opts: r.opts, name: r.name });
      i = r.end;
      continue;
    }
    if (word === "rectangle" || word === "to" || word === "edge" || word === "grid" || word === "circle" || word === "ellipse" || word === "arc") {
      const o = readOptsRun(s, j);
      if (!o) return null;
      let k = o.j;
      let arg: string | null = null;
      if ((word === "circle" || word === "ellipse" || word === "arc") && s[k] === "(") {
        const e = findClose(s, k);
        if (e < 0) return null;
        arg = s.slice(k + 1, e).trim();
        k = e + 1;
      }
      els.push({ t: "op", op: word, opts: o.opts, arg });
      i = k;
      continue;
    }
    if (word === "cycle") {
      els.push({ t: "cycle" });
      i = j;
      continue;
    }
    if (word === "plot") {
      const o = readOptsRun(s, j);
      if (!o) return null;
      let k = o.j;
      if (s.startsWith("coordinates", k)) {
        k = skipWs(s, k + 11);
        if (s[k] !== "{") return null;
        const e = findClose(s, k);
        if (e < 0) return null;
        const pts: Pt[] = [];
        const re = /\(([^()]*)\)/g;
        let m: RegExpExecArray | null;
        const inner = s.slice(k + 1, e);
        while ((m = re.exec(inner))) {
          const c = parseCoord(m[1] ?? "");
          if (c.type !== "xy") return null;
          pts.push({ x: c.x, y: c.y });
        }
        els.push({ t: "plot", opts: o.opts, pts });
        i = e + 1;
        continue;
      }
      if (s[k] === "(") {
        const e = findClose(s, k);
        if (e < 0) return null;
        const xy = splitTop(s.slice(k + 1, e), ",");
        if (xy.length !== 2) return null;
        els.push({ t: "plotfn", opts: o.opts, x: (xy[0] ?? "").trim(), y: (xy[1] ?? "").trim() });
        i = e + 1;
        continue;
      }
      return null;
    }
    return null;
  }
  return null;
}

// ------------------------------------------------------------------ statements

const PATH_CMDS = new Set(["draw", "path", "fill", "filldraw", "shade", "shadedraw", "clip", "pattern", "useasboundingbox"]);
/** Commands that only define things; their text is kept for styles and colours. */
const DEFS = new Set(["tikzset", "tikzstyle", "definecolor", "colorlet", "usetikzlibrary", "usepackage", "pgfdeclarelayer", "pgfsetlayers", "tikzexternaldisable", "centering", "noindent", "small", "footnotesize", "scriptsize", "large", "Large"]);

/** End (after the `;`) of the statement starting at `i`, or -1. */
function readStatement(s: string, i: number): number {
  let depth = 0;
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
    if (ch === "{" || ch === "[" || ch === "(") depth++;
    else if (ch === "}" || ch === "]" || ch === ")") depth--;
    else if (ch === ";" && depth <= 0) return j + 1;
  }
  return -1;
}
/** End of a line-based command: its balanced groups, to the end of the line. */
function readLineCmd(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const ch = s[j];
    if (ch === "\\") {
      j++;
      continue;
    }
    if (ch === "{" || ch === "[") depth++;
    else if (ch === "}" || ch === "]") depth--;
    else if (ch === "\n" && depth <= 0) return j;
  }
  return s.length;
}
/** Start of the `\end{env}` matching an environment whose body starts at `i`, or -1. */
function readEnvEnd(s: string, i: number, env: string): number {
  const b = `\\begin{${env}}`;
  const e = `\\end{${env}}`;
  let depth = 1;
  let j = i;
  while (j < s.length) {
    const nb = find(s, b, j);
    const ne = find(s, e, j);
    if (ne < 0) return -1;
    if (nb >= 0 && nb < ne) {
      depth++;
      j = nb + b.length;
      continue;
    }
    depth--;
    j = ne + e.length;
    if (depth === 0) return ne;
  }
  return -1;
}

/** The picture body (between `\begin{tikzpicture}` and its end) into `pic`. */
function parseContent(s: string, base: number, pic: Picture, src: string): void {
  const line = (i: number) => lineAt(src, base + i);
  let scope: number | null = null;
  let layer = "main";
  const scopeStack: (number | null)[] = [];
  const layerStack: string[] = [];
  const skip = (what: string, i: number) => pic.skipped.push({ what, line: line(i) });
  let i = 0;
  while (i < s.length) {
    const ch = s[i] ?? "";
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "%") {
      const e = s.indexOf("\n", i);
      i = e < 0 ? s.length : e;
      continue;
    }
    if (ch !== "\\") {
      // Stray text (a Markdown fence pasted from a chat…): TikZ ignores it, and so do we.
      const e = s.indexOf("\n", i);
      i = e < 0 ? s.length : e;
      continue;
    }
    const m = /^\\([a-zA-Z@]+)\*?\s*/.exec(s.slice(i, i + 64));
    if (!m) {
      i = readLineCmd(s, i);
      continue;
    }
    const cmd = m[1] ?? "";
    let j = i + m[0].length;
    if (cmd === "begin" || cmd === "end") {
      if (s[j] !== "{") throw new TikzSyntaxError(`\\${cmd} needs an environment name in braces.`, line(i));
      const ee = findClose(s, j);
      if (ee < 0) throw new TikzSyntaxError(`\\${cmd}{ is not closed.`, line(i));
      const env = s.slice(j + 1, ee).trim();
      j = ee + 1;
      if (cmd === "end") {
        if (env === "scope") scope = scopeStack.pop() ?? null;
        else if (env === "pgfonlayer") layer = layerStack.pop() ?? "main";
        i = j;
        continue;
      }
      if (env === "scope") {
        j = skipWs(s, j);
        let opts: Opt[] = [];
        if (s[j] === "[") {
          const e = findClose(s, j);
          if (e < 0) throw new TikzSyntaxError("The options of this scope are not closed with ].", line(j));
          opts = parseOpts(s.slice(j + 1, e));
          j = e + 1;
        }
        if (readEnvEnd(s, j, "scope") < 0) throw new TikzSyntaxError("This \\begin{scope} has no \\end{scope}.", line(i));
        pic.scopes.push({ opts, parent: scope });
        scopeStack.push(scope);
        scope = pic.scopes.length - 1;
        i = j;
        continue;
      }
      if (env === "pgfonlayer") {
        j = skipWs(s, j);
        const e = findClose(s, j);
        if (s[j] !== "{" || e < 0) throw new TikzSyntaxError("pgfonlayer needs a layer name in braces.", line(i));
        layerStack.push(layer);
        layer = s.slice(j + 1, e).trim();
        i = e + 1;
        continue;
      }
      const end = readEnvEnd(s, j, env);
      if (end < 0) throw new TikzSyntaxError(`This \\begin{${env}} has no \\end{${env}}.`, line(i));
      skip(`\\begin{${env}}`, i);
      i = end + `\\end{${env}}`.length;
      continue;
    }
    if (cmd === "pgfdeclarelayer" || cmd === "pgfsetlayers") {
      const e = s[j] === "{" ? findClose(s, j) : -1;
      if (e < 0) throw new TikzSyntaxError(`\\${cmd} needs its argument in braces.`, line(i));
      const arg = s.slice(j + 1, e);
      if (cmd === "pgfsetlayers") {
        pic.layers = arg.split(",").map((x) => x.trim()).filter(Boolean);
        if (!pic.layers.includes("main")) pic.layers.push("main");
      } else if (!pic.layers.includes(arg.trim())) pic.layers.unshift(arg.trim());
      i = e + 1;
      continue;
    }
    if (cmd === "foreach") {
      let stop = -1;
      const inPos = s.indexOf(" in", j);
      if (inPos >= 0) {
        let k = skipWs(s, inPos + 3);
        if (s[k] === "{") k = skipWs(s, findClose(s, k) + 1);
        stop = s[k] === "{" ? findClose(s, k) + 1 : readStatement(s, k);
      }
      skip("\\foreach", i);
      i = stop > 0 ? stop : readLineCmd(s, i);
      continue;
    }
    if (cmd === "node" || cmd === "coordinate" || PATH_CMDS.has(cmd) || cmd === "matrix" || cmd === "pic") {
      const e = readStatement(s, i);
      if (e < 0) throw new TikzSyntaxError(`This \\${cmd} has no closing ; (or a bracket in it is not closed).`, line(i));
      const body = s.slice(j, e - 1);
      const item = statement(cmd, body, { scope, layer, line: line(i) });
      if (item) pic.items.push(item);
      else skip(cmd === "matrix" || cmd === "pic" ? `\\${cmd}` : `part of a \\${cmd}`, i);
      if (cmd === "clip") skip("\\clip (the picture is not clipped)", i);
      i = e;
      continue;
    }
    const lineEnd = readLineCmd(s, i);
    if (DEFS.has(cmd)) pic.defs.push(s.slice(i, lineEnd));
    else skip(`\\${cmd}`, i);
    i = lineEnd;
  }
}

function statement(cmd: string, body: string, base: ItemBase): Item | null {
  if (cmd === "node" || cmd === "coordinate") {
    const r = readNodeSpec(body, 0, cmd === "coordinate");
    if (r && skipWs(body, r.end) >= body.length) {
      if (cmd === "node") return { ...base, kind: "node", name: r.name ?? "", opts: r.opts, at: r.at, text: r.text ?? "" };
      if (r.name) return { ...base, kind: "coordinate", name: r.name, opts: r.opts, at: r.at };
      return null;
    }
    // `\node … {A} edge (b);` and the like: read it as a path that starts with a node.
    const p = parsePath(`${cmd} ${body}`);
    return p ? { ...base, kind: "path", cmd: "path", opts: p.opts, els: p.els } : null;
  }
  if (PATH_CMDS.has(cmd)) {
    const p = parsePath(body);
    return p ? { ...base, kind: "path", cmd, opts: p.opts, els: p.els } : null;
  }
  return null;
}

/**
 * Parses a picture: a bare body, a `tikzpicture` environment, or a whole LaTeX document
 * (the preamble is read for `\tikzset` and `\definecolor`, then only the picture is used).
 */
export function parseTikz(srcIn: string): ParseResult {
  const src = srcIn.replace(/\r\n?/g, "\n");
  const pic: Picture = { picOpts: [], items: [], scopes: [], layers: ["main"], defs: [], skipped: [] };
  try {
    let body = src;
    let bodyAt = 0;
    const dc = find(src, "\\begin{document}");
    if (dc >= 0) {
      pic.defs.push(src.slice(0, dc));
      bodyAt = dc + "\\begin{document}".length;
      const ed = find(src, "\\end{document}", bodyAt);
      body = src.slice(bodyAt, ed < 0 ? src.length : ed);
    } else if (find(src, "\\documentclass") >= 0) {
      return { ok: false, message: "This document has no \\begin{document}.", line: lineAt(src, find(src, "\\documentclass")) };
    }
    const tb = find(body, "\\begin{tikzpicture}");
    if (tb < 0) {
      parseContent(body, bodyAt, pic, src);
      return { ok: true, pic };
    }
    let i = skipWs(body, tb + "\\begin{tikzpicture}".length);
    if (body[i] === "[") {
      const e = findClose(body, i);
      if (e < 0) return { ok: false, message: "The picture's options are not closed with ].", line: lineAt(src, bodyAt + i) };
      pic.picOpts = parseOpts(body.slice(i + 1, e));
      i = e + 1;
    }
    const te = readEnvEnd(body, i, "tikzpicture");
    if (te < 0) return { ok: false, message: "This \\begin{tikzpicture} has no \\end{tikzpicture}.", line: lineAt(src, bodyAt + tb) };
    // Definitions written before the picture (in a document body) still apply.
    pic.defs.push(body.slice(0, tb));
    parseContent(body.slice(i, te), bodyAt + i, pic, src);
    const more = find(body, "\\begin{tikzpicture}", te);
    if (more >= 0) pic.skipped.push({ what: "a second tikzpicture", line: lineAt(src, bodyAt + more) });
    return { ok: true, pic };
  } catch (e) {
    if (e instanceof TikzSyntaxError) return { ok: false, message: e.message, line: e.line };
    throw e;
  }
}
