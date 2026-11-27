/**
 * Selfscribe's code tokenizer (D84): no dependencies, one combined regular expression per
 * grammar, run over the whole code block at once. A grammar is an ordered list of rules; at
 * each position the earliest match wins, ties going to the rule listed first. A rule may
 * tokenize its match again with another grammar (`inside`), or with the grammar of a
 * language named by the match (`embed`, for fenced code in Markdown and `<script>` in HTML).
 *
 * Patterns must not have capturing groups of their own (use `(?:...)`); lookbehind is fine.
 */

/** Token classes (D84): `k b t f v s e n l c m o p r g a x h u i d em st`. */
export type TokenClass =
  | "k"
  | "b"
  | "t"
  | "f"
  | "v"
  | "s"
  | "e"
  | "n"
  | "l"
  | "c"
  | "m"
  | "o"
  | "p"
  | "r"
  | "g"
  | "a"
  | "x"
  | "h"
  | "u"
  | "i"
  | "d"
  | "em"
  | "st";

export interface Rule {
  /** The class of the whole match, or `null` for plain text (useful with `inside`). */
  cls: TokenClass | null;
  pattern: RegExp | string;
  /** Tokenize the match with this grammar instead (its unmatched text gets `cls`). */
  inside?: Grammar | (() => Grammar);
  /** The language of the match's inner text: `[lang, innerStart, innerEnd]` (offsets in the match). */
  embed?: (match: string) => [string, number, number] | null;
}

export interface Grammar {
  rules: readonly Rule[];
  /** Extra flags for the combined expression (`i` for case-insensitive languages). */
  flags?: string;
  /** Compiled lazily. */
  re?: RegExp;
}

/** One token: class (null = plain) and text. */
export type Token = [TokenClass | null, string];

export type Resolve = (lang: string) => Grammar | null;

function compile(g: Grammar): RegExp {
  if (g.re) return g.re;
  const parts = g.rules.map((r) => `(${typeof r.pattern === "string" ? r.pattern : r.pattern.source})`);
  g.re = new RegExp(parts.join("|"), `gm${g.flags ?? ""}`);
  return g.re;
}

function push(out: Token[], cls: TokenClass | null, text: string): void {
  if (text === "") return;
  const last = out[out.length - 1];
  if (last && last[0] === cls) last[1] += text;
  else out.push([cls, text]);
}

/** Tokens of `code` under grammar `g`; `outer` is the class of unmatched text. */
export function tokenize(code: string, g: Grammar, resolve: Resolve, outer: TokenClass | null = null, depth = 0): Token[] {
  const out: Token[] = [];
  if (depth > 6) {
    push(out, outer, code);
    return out;
  }
  // A copy per call: a block that embeds its own language (a `selfscribe` fence inside a
  // Selfscribe document) tokenizes with the same grammar again, and a shared regex would have
  // its position reset under the outer loop, which then started over forever.
  const re = new RegExp(compile(g));
  re.lastIndex = 0;
  let pos = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    const text = m[0];
    if (text === "") {
      re.lastIndex++;
      continue;
    }
    let k = 1;
    while (k < m.length && m[k] === undefined) k++;
    const rule = g.rules[k - 1];
    push(out, outer, code.slice(pos, m.index));
    pos = m.index + text.length;
    if (!rule) {
      push(out, outer, text);
      continue;
    }
    if (rule.embed) {
      const e = rule.embed(text);
      const sub = e ? resolve(e[0]) : null;
      if (e && sub) {
        push(out, rule.cls, text.slice(0, e[1]));
        for (const t of tokenize(text.slice(e[1], e[2]), sub, resolve, null, depth + 1)) push(out, t[0], t[1]);
        push(out, rule.cls, text.slice(e[2]));
        continue;
      }
    }
    if (rule.inside) {
      const sub = typeof rule.inside === "function" ? rule.inside() : rule.inside;
      for (const t of tokenize(text, sub, resolve, rule.cls, depth + 1)) push(out, t[0], t[1]);
      continue;
    }
    push(out, rule.cls, text);
  }
  push(out, outer, code.slice(pos));
  return out;
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ESC[c] ?? c);
}

export interface HtmlOptions {
  /** Wrap every line in `span.selfhl-line` (line numbers, marked lines). */
  lines?: boolean;
  /** 1-based line numbers to mark. */
  marked?: ReadonlySet<number>;
}

/**
 * The tokens as HTML: `<span class="selfhl-X">` around classed text, escaped. The text content
 * of the result is exactly the code. With `lines`, a trailing line break stays outside the
 * last line (no empty numbered line).
 */
export function toHtml(tokens: readonly Token[], options: HtmlOptions = {}): string {
  if (!options.lines) {
    let html = "";
    for (const [cls, text] of tokens) html += cls ? `<span class="selfhl-${cls}">${escapeHtml(text)}</span>` : escapeHtml(text);
    return html;
  }
  const marked = options.marked ?? new Set<number>();
  const full = tokens.map((t) => t[1]).join("");
  const trailing = full.endsWith("\n");
  const total = full.split("\n").length - (trailing ? 1 : 0);
  let line = 1;
  const open = (n: number) => `<span class="selfhl-line${marked.has(n) ? " selfhl-mark" : ""}">`;
  let html = open(1);
  for (const [cls, text] of tokens) {
    const pieces = text.split("\n");
    pieces.forEach((piece, i) => {
      if (i > 0) {
        if (line >= total) {
          // The final line break: after the last line.
          html += "</span>\n";
          line++;
          return;
        }
        line++;
        html += `</span>\n${open(line)}`;
      }
      if (piece !== "") html += cls ? `<span class="selfhl-${cls}">${escapeHtml(piece)}</span>` : escapeHtml(piece);
    });
  }
  if (line <= total) html += "</span>";
  return html;
}

/** `\b(?:a|b|c)\b` for a list of words. */
export function words(list: string): string {
  const alts = list
    .split(/\s+/)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return `\\b(?:${alts.join("|")})\\b`;
}
