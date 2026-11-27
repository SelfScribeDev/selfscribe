/**
 * TeX text inside TikZ nodes (after NuaLatex's text.js): symbols, accents, `\textbf` and the
 * other font commands, `$…$` with sub- and superscripts, `\\` line breaks and `text width`
 * wrapping. Tokens carry plain strings only; the renderer puts them in text nodes.
 *
 * Widths come from a `Measure` the caller passes (a canvas in the browser); without one a
 * table of average glyph widths is used, which is close enough for tests.
 */

import { dim, findClose, PT, skipWs } from "./lex.js";
import { applyFontCmds, SIZE_NAMES, type Font } from "./styles.js";

/** Width of `s` in `f`, in em. */
export type Measure = (s: string, f: Font) => number;

const SYM_TEXT: Record<string, string> = {
  ldots: "…", dots: "…", textellipsis: "…", textbackslash: "\\", textasciitilde: "~", textasciicircum: "^", textbar: "|",
  textless: "<", textgreater: ">", textendash: "–", textemdash: "—", textbullet: "•", textperiodcentered: "·",
  textquoteleft: "‘", textquoteright: "’", textquotedblleft: "“", textquotedblright: "”", copyright: "©", textcopyright: "©",
  textregistered: "®", texttrademark: "™", textdegree: "°", S: "§", P: "¶", dag: "†", ddag: "‡", pounds: "£", euro: "€", texteuro: "€",
  checkmark: "✓", textdollar: "$", textunderscore: "_", textsection: "§", LaTeX: "LaTeX", TeX: "TeX", i: "ı", o: "ø", O: "Ø",
  ss: "ß", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", l: "ł", L: "Ł", textminus: "−", textpm: "±", texttimes: "×",
  textrightarrow: "→", textleftarrow: "←", textuparrow: "↑", textdownarrow: "↓", textmu: "µ",
  guillemotleft: "«", guillemotright: "»", textexclamdown: "¡", textquestiondown: "¿",
};
const SYM_MATH: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ϵ", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι",
  kappa: "κ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", varpi: "ϖ", rho: "ρ", varrho: "ϱ", sigma: "σ", varsigma: "ς", tau: "τ",
  upsilon: "υ", phi: "ϕ", varphi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Xi: "Ξ", Pi: "Π",
  Sigma: "Σ", Upsilon: "Υ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  rightarrow: "→", to: "→", leftarrow: "←", gets: "←", Rightarrow: "⇒", Leftarrow: "⇐", leftrightarrow: "↔", Leftrightarrow: "⇔",
  longrightarrow: "⟶", longleftarrow: "⟵", Longrightarrow: "⟹", mapsto: "↦", uparrow: "↑", downarrow: "↓", iff: "⟺", implies: "⟹",
  times: "×", cdot: "⋅", pm: "±", mp: "∓", div: "÷", ast: "∗", star: "⋆", circ: "∘", bullet: "∙", oplus: "⊕", otimes: "⊗",
  leq: "≤", le: "≤", geq: "≥", ge: "≥", neq: "≠", ne: "≠", approx: "≈", equiv: "≡", sim: "∼", simeq: "≃", cong: "≅", propto: "∝", ll: "≪", gg: "≫",
  infty: "∞", partial: "∂", nabla: "∇", sum: "∑", prod: "∏", int: "∫", oint: "∮",
  in: "∈", notin: "∉", ni: "∋", subset: "⊂", subseteq: "⊆", supset: "⊃", supseteq: "⊇", cup: "∪", cap: "∩", setminus: "∖", emptyset: "∅", varnothing: "∅",
  forall: "∀", exists: "∃", neg: "¬", land: "∧", wedge: "∧", lor: "∨", vee: "∨", top: "⊤", bot: "⊥", vdash: "⊢", models: "⊨",
  ldots: "…", cdots: "⋯", vdots: "⋮", ddots: "⋱", prime: "′", angle: "∠", perp: "⊥", parallel: "∥", mid: "∣",
  langle: "⟨", rangle: "⟩", lceil: "⌈", rceil: "⌉", lfloor: "⌊", rfloor: "⌋", lbrace: "{", rbrace: "}", vert: "|", Vert: "‖",
  hbar: "ℏ", ell: "ℓ", Re: "ℜ", Im: "ℑ", aleph: "ℵ", dagger: "†", ddagger: "‡", triangle: "△", square: "□", Box: "□",
  diamond: "⋄", clubsuit: "♣", heartsuit: "♡", spadesuit: "♠", diamondsuit: "♢", degree: "°", colon: ":", dots: "…",
};
const ACCENTS: Record<string, string> = { "'": "́", "`": "̀", "^": "̂", '"': "̈", "~": "̃", "=": "̄", ".": "̇", u: "̆", v: "̌", H: "̋", c: "̧", k: "̨", r: "̊", d: "̣", b: "̱" };
const FONT_SWITCH = new Set(["bfseries", "mdseries", "itshape", "slshape", "upshape", "scshape", "rmfamily", "sffamily", "ttfamily", "normalfont"]);
const TEXT_FONT: Record<string, Partial<Font>> = { textbf: { series: "b" }, textmd: { series: "m" }, textit: { shape: "it" }, textsl: { shape: "sl" }, textup: { shape: "n" }, textsc: { sc: true }, texttt: { fam: "tt" }, textsf: { fam: "sf" }, textrm: { fam: "rm" }, textnormal: { fam: "rm", series: "m", shape: "n" } };
const NO_OP = new Set(["selectfont", "centering", "raggedright", "raggedleft", "strut", "noindent", "hfill", "null", "relax", "displaystyle", "textstyle", "scriptstyle", "left", "right", "big", "Big", "bigg", "Bigg"]);
const MATH_OPS = new Set(["sin", "cos", "tan", "cot", "sec", "csc", "arcsin", "arccos", "arctan", "sinh", "cosh", "tanh", "log", "ln", "lg", "exp", "lim", "max", "min", "sup", "inf", "det", "dim", "ker", "deg", "arg", "gcd", "Pr"]);
const DROP_ARG = new Set(["vphantom", "label", "ref", "footnote", "index", "vspace"]);

export type Tok =
  | { t: "txt"; s: string; f: Font }
  | { t: "sp"; f: Font }
  | { t: "hs"; w: number }
  | { t: "br"; skip: number }
  | { t: "rule"; w: number; opts: string; f: Font };

/**
 * An inline `\tikz\draw[opts] (0,0) -- (L,0);` (a legend's sample line) as a rule of width L
 * in pt with the draw options; any other inline picture is a gap of 1 em.
 */
function inlineTikz(s: string, i: number, f: Font): { tok: Tok; e: number } {
  let k = readOpt(s, i).e;
  k = skipWs(s, k, false);
  let code: string;
  if (s[k] === "{") {
    const e = findClose(s, k);
    code = e < 0 ? s.slice(k + 1) : s.slice(k + 1, e);
    k = e < 0 ? s.length : e + 1;
  } else {
    let d = 0;
    let e = k;
    for (; e < s.length; e++) {
      const c = s[e];
      if (c === "\\") e++;
      else if (c === "{" || c === "[" || c === "(") d++;
      else if (c === "}" || c === "]" || c === ")") d--;
      else if (c === ";" && d <= 0) break;
    }
    code = s.slice(k, e + 1);
    k = e + 1;
  }
  const m = /^\s*\\draw\s*/.exec(code);
  if (m) {
    let j = m[0].length;
    let opts = "";
    if (code[j] === "[") {
      const e = findClose(code, j);
      if (e > 0) {
        opts = code.slice(j + 1, e);
        j = e + 1;
      }
    }
    const line = /^\s*\(\s*0\s*,\s*0\s*\)\s*--\s*\(\s*([^,()]+?)\s*,\s*0\s*\)/.exec(code.slice(j));
    const w = line ? dim(line[1]) / PT : NaN;
    if (Number.isFinite(w) && w > 0) return { tok: { t: "rule", w, opts, f: { ...f } }, e: k };
  }
  return { tok: { t: "hs", w: f.size }, e: k };
}

function readArg(s: string, i: number): { a: string; e: number } {
  i = skipWs(s, i, false);
  if (s[i] === "{") {
    const e = findClose(s, i);
    return e < 0 ? { a: s.slice(i + 1), e: s.length } : { a: s.slice(i + 1, e), e: e + 1 };
  }
  if (s[i] === "\\") {
    const m = /^\\([a-zA-Z]+|.)/.exec(s.slice(i));
    const a = m?.[0] ?? "\\";
    return { a, e: i + a.length };
  }
  return { a: s[i] ?? "", e: i + 1 };
}
function readOpt(s: string, i: number): { a: string | null; e: number } {
  const j = skipWs(s, i, false);
  if (s[j] === "[") {
    const e = findClose(s, j);
    if (e > 0) return { a: s.slice(j + 1, e), e: e + 1 };
  }
  return { a: null, e: i };
}

const sameFont = (a: Font, b: Font) =>
  a.fam === b.fam && a.series === b.series && a.shape === b.shape && a.size === b.size && a.color === b.color && a.sc === b.sc &&
  (a.dy ?? 0) === (b.dy ?? 0) && !!a.ul === !!b.ul && !!a.phantom === !!b.phantom && a.bg === b.bg;

/** Node text as tokens, plus an alignment the text asked for (`\centering`…). */
export function tokenize(tex: string, font: Font): { toks: Tok[]; align: string | null } {
  const toks: Tok[] = [];
  let align: string | null = null;
  const push = (s: string, f: Font) => {
    if (!s) return;
    const last = toks[toks.length - 1];
    if (last && last.t === "txt" && sameFont(last.f, f)) last.s += s;
    else toks.push({ t: "txt", s, f: { ...f } });
  };
  const space = (f: Font) => {
    const last = toks[toks.length - 1];
    if (!last || last.t === "sp" || last.t === "br") return;
    toks.push({ t: "sp", f: { ...f } });
  };
  const sub = (f: Font, up: boolean): Font => ({ ...f, size: f.size * 0.7, dy: (f.dy ?? 0) + (up ? 0.36 : -0.18) * f.size });
  const run = (s: string, f: Font, depth: number, math: boolean): void => {
    if (depth > 30) return;
    let i = 0;
    while (i < s.length) {
      const ch = s[i] ?? "";
      if (ch === "{") {
        const e = findClose(s, i);
        run(e < 0 ? s.slice(i + 1) : s.slice(i + 1, e), { ...f }, depth + 1, math);
        i = e < 0 ? s.length : e + 1;
        continue;
      }
      if (ch === "}") {
        i++;
        continue;
      }
      if (ch === "%") {
        const e = s.indexOf("\n", i);
        i = e < 0 ? s.length : e + 1;
        continue;
      }
      if (ch === "$" && !math) {
        let j = i + 1;
        const dbl = s[j] === "$";
        if (dbl) j++;
        let k = j;
        while (k < s.length && !(s[k] === "$" && s[k - 1] !== "\\")) k++;
        run(s.slice(j, k), { ...f, math: true }, depth + 1, true);
        i = k + (dbl ? 2 : 1);
        continue;
      }
      if (math && (ch === "^" || ch === "_")) {
        const r = readArg(s, i + 1);
        run(r.a, sub(f, ch === "^"), depth + 1, true);
        i = r.e;
        continue;
      }
      if (ch === "\\") {
        const nx = s[i + 1] ?? "";
        if (nx === "\\") {
          let j = i + 2;
          if (s[j] === "*") j++;
          const o = readOpt(s, j);
          const skip = o.a ? dim(o.a, "cm", f.size) : 0;
          toks.push({ t: "br", skip: Number.isFinite(skip) ? skip : 0 });
          i = o.e;
          continue;
        }
        if (/[a-zA-Z@]/.test(nx)) {
          const name = /^[a-zA-Z@]+/.exec(s.slice(i + 1))?.[0] ?? "";
          let j = i + 1 + name.length;
          const j0 = j;
          const skipSp = () => {
            while (j < s.length && /[ \t\n]/.test(s[j] ?? "")) j++;
          };
          const arg = () => readArg(s, j);
          if (FONT_SWITCH.has(name) || SIZE_NAMES.includes(name)) {
            Object.assign(f, applyFontCmds(`\\${name}`, f));
            skipSp();
            i = j;
            continue;
          }
          if (name === "em") {
            f.shape = f.shape === "it" ? "n" : "it";
            skipSp();
            i = j;
            continue;
          }
          if (NO_OP.has(name)) {
            if (name === "centering") align = "center";
            if (name === "raggedright") align = "left";
            if (name === "raggedleft") align = "right";
            skipSp();
            i = j;
            continue;
          }
          if (name === "color") {
            const a = arg();
            f.color = a.a;
            i = a.e;
            continue;
          }
          const tf = TEXT_FONT[name];
          if (tf) {
            const a = arg();
            run(a.a, { ...f, ...tf }, depth + 1, false);
            i = a.e;
            continue;
          }
          if (name === "emph") {
            const a = arg();
            run(a.a, { ...f, shape: f.shape === "it" ? "n" : "it" }, depth + 1, math);
            i = a.e;
            continue;
          }
          if (name === "underline" || name === "uline") {
            const a = arg();
            run(a.a, { ...f, ul: true }, depth + 1, math);
            i = a.e;
            continue;
          }
          if (name === "textcolor" || name === "colorbox") {
            const c = arg();
            const a = readArg(s, c.e);
            run(a.a, { ...f, ...(name === "textcolor" ? { color: c.a } : { bg: c.a }) }, depth + 1, math);
            i = a.e;
            continue;
          }
          if (name === "textsuperscript" || name === "textsubscript") {
            const a = arg();
            run(a.a, sub(f, name === "textsuperscript"), depth + 1, math);
            i = a.e;
            continue;
          }
          if (name === "phantom" || name === "hphantom") {
            const a = arg();
            run(a.a, { ...f, phantom: true }, depth + 1, math);
            i = a.e;
            continue;
          }
          if (DROP_ARG.has(name)) {
            const o = readOpt(s, j);
            i = readArg(s, o.e).e;
            continue;
          }
          if (name === "tikz") {
            const r = inlineTikz(s, j, f);
            toks.push(r.tok);
            i = r.e;
            continue;
          }
          if (name === "hspace") {
            let k = j;
            if (s[k] === "*") k++;
            const a = readArg(s, k);
            const w = dim(a.a, "cm", f.size) / PT;
            if (Number.isFinite(w)) toks.push({ t: "hs", w });
            i = a.e;
            continue;
          }
          const quad: Record<string, number> = { quad: 1, qquad: 2, enspace: 0.5, enskip: 0.5, thinspace: 1 / 6 };
          const q = quad[name];
          if (q !== undefined) {
            toks.push({ t: "hs", w: f.size * q });
            skipSp();
            i = j;
            continue;
          }
          if (name === "newline" || name === "linebreak" || name === "par") {
            toks.push({ t: "br", skip: 0 });
            skipSp();
            i = j;
            continue;
          }
          if (name === "frac" || name === "dfrac" || name === "tfrac") {
            const a = arg();
            const b = readArg(s, a.e);
            run(a.a, { ...f }, depth + 1, true);
            push("⁄", f);
            run(b.a, { ...f }, depth + 1, true);
            i = b.e;
            continue;
          }
          if (name === "sqrt") {
            const o = readOpt(s, j);
            const a = readArg(s, o.e);
            push("√", { ...f, shape: "n" });
            run(a.a, { ...f }, depth + 1, true);
            i = a.e;
            continue;
          }
          if (["mathrm", "mathsf", "mathtt", "operatorname", "text", "textup", "mbox", "hbox"].includes(name)) {
            const a = arg();
            const nf: Font = { ...f, shape: "n", upright: true, ...(name === "mathsf" ? { fam: "sf" } : name === "mathtt" ? { fam: "tt" } : {}) };
            run(a.a, nf, depth + 1, name === "text" || name === "mbox" || name === "hbox" || name === "textup" ? false : math);
            i = a.e;
            continue;
          }
          if (name === "mathbf" || name === "boldsymbol" || name === "bm") {
            const a = arg();
            run(a.a, { ...f, series: "b", upright: name === "mathbf" }, depth + 1, math);
            i = a.e;
            continue;
          }
          if (name === "mathit") {
            const a = arg();
            run(a.a, { ...f, shape: "it" }, depth + 1, math);
            i = a.e;
            continue;
          }
          const acc = ACCENTS[name];
          if (acc && name.length === 1) {
            const a = arg();
            push((a.a.replace(/^\\i$/, "ı") + acc).normalize("NFC"), f);
            i = a.e;
            continue;
          }
          const sm = SYM_MATH[name];
          const st = SYM_TEXT[name];
          if (math && MATH_OPS.has(name)) {
            push(name, { ...f, shape: "n", upright: true });
            toks.push({ t: "hs", w: f.size / 6 });
            skipSp();
            i = j;
            continue;
          }
          if (math && sm) {
            // Lowercase Greek is italic in TeX's math, like other letters.
            push(sm, { ...f, shape: /^[α-ω]$/.test(sm) || sm === "ϵ" || sm === "ϕ" || sm === "ϑ" || sm === "ϱ" || sm === "ϖ" ? "it" : "n", upright: true });
            skipSp();
            i = j;
            continue;
          }
          if (st) {
            push(st, f);
            if (s[j] === "{" && s[j + 1] === "}") j += 2;
            else skipSp();
            i = j;
            continue;
          }
          if (sm) {
            push(sm, f);
            skipSp();
            i = j;
            continue;
          }
          // An unknown command: show its last braced argument, as the best guess at its text.
          j = j0;
          j = readOpt(s, j).e;
          if (s[skipWs(s, j, false)] === "{") {
            const a = readArg(s, j);
            run(a.a, { ...f }, depth + 1, math);
            i = a.e;
            continue;
          }
          skipSp();
          i = j;
          continue;
        }
        // control symbols
        if (nx === ",") {
          toks.push({ t: "hs", w: f.size / 6 });
          i += 2;
          continue;
        }
        if (nx === ";" || nx === ":" || nx === ">") {
          toks.push({ t: "hs", w: (f.size * (nx === ";" ? 5 : 4)) / 18 });
          i += 2;
          continue;
        }
        if (nx === "!" || nx === "-" || nx === "/") {
          i += 2;
          continue;
        }
        if (nx === " ") {
          space(f);
          i += 2;
          continue;
        }
        const acc = ACCENTS[nx];
        if (acc) {
          const a = readArg(s, i + 2);
          push((a.a + acc).normalize("NFC"), f);
          i = a.e;
          continue;
        }
        if (nx) push(nx, f);
        i += 2;
        continue;
      }
      if (ch === "~") {
        push(" ", f);
        i++;
        continue;
      }
      if (/\s/.test(ch)) {
        if (!math) space(f);
        i++;
        continue;
      }
      if (!math && ch === "-" && s[i + 1] === "-") {
        if (s[i + 2] === "-") {
          push("—", f);
          i += 3;
        } else {
          push("–", f);
          i += 2;
        }
        continue;
      }
      if (!math && (ch === "`" || ch === "'")) {
        const two = s[i + 1] === ch;
        push(ch === "`" ? (two ? "“" : "‘") : two ? "”" : "’", f);
        i += two ? 2 : 1;
        continue;
      }
      if (math) {
        if (/[a-zA-Z]/.test(ch)) push(ch, { ...f, shape: f.upright ? f.shape : "it", fam: f.upright ? f.fam : "rm" });
        else if (ch === "-") push("−", { ...f, shape: "n" });
        else if (ch === "'") push("′", f);
        else if (/[+=<>]/.test(ch)) {
          toks.push({ t: "hs", w: f.size * 0.2 });
          push(ch, { ...f, shape: "n" });
          toks.push({ t: "hs", w: f.size * 0.2 });
        } else push(ch, { ...f, shape: "n" });
        i++;
        continue;
      }
      push(ch, f);
      i++;
    }
  };
  run(tex, { ...font }, 0, false);
  return { toks, align };
}

// ------------------------------------------------------------------ layout

export interface Run {
  /** A `rule` run carries the draw options of an inline `	ikz` line in `s`. */
  t: "txt" | "sp" | "hs" | "rule";
  s: string;
  f: Font | null;
  /** x from the line's left edge, and width, in cm. */
  x: number;
  w: number;
}
export interface Line {
  runs: Run[];
  x: number;
  /** Baseline, from the top of the text block, in cm. */
  y: number;
  w: number;
  asc: number;
  desc: number;
}
export interface TextLayout {
  w: number;
  h: number;
  lines: Line[];
  empty: boolean;
}

const NARROW = /[ijlI.,;:'|!`ı]/;
const WIDE = /[mwMW@—]/;
/** Average glyph widths in em, for when nothing can measure. */
export const estimate: Measure = (s, f) => {
  let w = 0;
  for (const ch of s) {
    if (f.fam === "tt") w += 0.525;
    else if (NARROW.test(ch)) w += 0.28;
    else if (WIDE.test(ch)) w += 0.83;
    else if (/[A-Z]/.test(ch)) w += 0.68;
    else if (ch === " ") w += 0.33;
    else w += 0.5;
  }
  return f.series === "b" ? w * 1.07 : w;
};

interface Item {
  t: "txt" | "sp" | "hs" | "br" | "rule";
  s: string;
  f: Font | null;
  w: number;
  asc: number;
  desc: number;
  skip: number;
}

function trimLine(ln: Item[]): Item[] {
  let a = 0;
  let b = ln.length;
  while (a < b && ln[a]?.t === "sp") a++;
  while (b > a && ln[b - 1]?.t === "sp") b--;
  return ln.slice(a, b);
}

/** Lays out node text: lines, runs and the block's size (all in cm). */
export function layoutText(tex: string, font: Font, opts: { align?: string | null; textWidth?: number | null; measure?: Measure } = {}): TextLayout {
  const measure = opts.measure ?? estimate;
  const tk = tokenize(tex, font);
  const mw = (s: string, f: Font) => measure(s, f) * f.size;
  const items: Item[] = tk.toks.map((t): Item => {
    if (t.t === "txt") return { t: "txt", s: t.s, f: t.f, w: mw(t.s, t.f), asc: t.f.size * 0.74 + Math.max(0, t.f.dy ?? 0), desc: t.f.size * 0.24 - Math.min(0, t.f.dy ?? 0), skip: 0 };
    if (t.t === "sp") return { t: "sp", s: " ", f: t.f, w: mw(" ", t.f), asc: 0, desc: 0, skip: 0 };
    if (t.t === "hs") return { t: "hs", s: "", f: null, w: t.w, asc: 0, desc: 0, skip: 0 };
    if (t.t === "rule") return { t: "rule", s: t.opts, f: t.f, w: t.w, asc: t.f.size * 0.5, desc: 0, skip: 0 };
    return { t: "br", s: "", f: null, w: 0, asc: 0, desc: 0, skip: t.skip };
  });
  const rawLines: Item[][] = [[]];
  const skips = [0];
  for (const it of items) {
    if (it.t === "br") {
      rawLines.push([]);
      skips.push(it.skip);
    } else rawLines[rawLines.length - 1]?.push(it);
  }
  const maxW = opts.textWidth ? opts.textWidth / PT : Infinity;
  const lines: { items: Item[]; skip: number }[] = [];
  rawLines.forEach((ln, li) => {
    const trimmed = trimLine(ln);
    const skip0 = skips[li] ?? 0;
    if (!Number.isFinite(maxW)) {
      lines.push({ items: trimmed, skip: skip0 });
      return;
    }
    // Words: runs between spaces, so a line breaks only at a space.
    const words: Item[][] = [];
    let cur: Item[] = [];
    for (const it of trimmed) {
      if (it.t === "sp") {
        if (cur.length) words.push(cur);
        cur = [];
        words.push([it]);
        continue;
      }
      if (it.t === "txt" && it.f && it.s.includes(" ")) {
        const f = it.f;
        const parts = it.s.split(" ");
        parts.forEach((p, k) => {
          if (p) cur.push({ ...it, s: p, w: mw(p, f) });
          if (k < parts.length - 1) {
            if (cur.length) words.push(cur);
            cur = [];
            words.push([{ t: "sp", s: " ", f, w: mw(" ", f), asc: 0, desc: 0, skip: 0 }]);
          }
        });
        continue;
      }
      cur.push(it);
    }
    if (cur.length) words.push(cur);
    let line: Item[] = [];
    let lw = 0;
    let first = true;
    for (const wd of words) {
      const ww = wd.reduce((a, b) => a + b.w, 0);
      const isSp = wd.length === 1 && wd[0]?.t === "sp";
      if (!isSp && lw + ww > maxW + 0.01 && line.length) {
        lines.push({ items: trimLine(line), skip: first ? skip0 : 0 });
        first = false;
        line = [];
        lw = 0;
      }
      if (isSp && !line.length) continue;
      line.push(...wd);
      lw += ww;
    }
    lines.push({ items: trimLine(line), skip: first ? skip0 : 0 });
  });
  const bskip = font.bskip || font.size * 1.2;
  const out: Line[] = [];
  let maxLW = 0;
  lines.forEach((ln, k) => {
    let x = 0;
    let asc = 0;
    let desc = 0;
    const runs: Run[] = [];
    for (const it of ln.items) {
      runs.push({ t: it.t === "br" ? "hs" : it.t, s: it.s, f: it.f, x, w: it.w });
      x += it.w;
      asc = Math.max(asc, it.asc);
      desc = Math.max(desc, it.desc);
    }
    const prev = out[k - 1];
    const y = prev ? prev.y + Math.max(bskip, prev.desc + asc + 1) + ln.skip / PT : asc;
    maxLW = Math.max(maxLW, x);
    out.push({ runs, w: x, asc, desc, y, x: 0 });
  });
  const last = out[out.length - 1];
  const empty = !out.some((l) => l.runs.some((r) => r.t === "txt"));
  const h = empty || !last ? 0 : last.y + last.desc;
  const boxW = Number.isFinite(maxW) ? maxW : maxLW;
  const align = opts.align ?? tk.align ?? "center";
  for (const ln of out) {
    ln.x = align === "left" || align === "justify" || align === "flush left" ? 0 : align === "right" || align === "flush right" ? boxW - ln.w : (boxW - ln.w) / 2;
  }
  return {
    w: empty ? 0 : boxW * PT,
    h: h * PT,
    empty,
    lines: out.map((ln) => ({ x: ln.x * PT, y: ln.y * PT, w: ln.w * PT, asc: ln.asc * PT, desc: ln.desc * PT, runs: ln.runs.map((r) => ({ ...r, x: r.x * PT, w: r.w * PT })) })),
  };
}
