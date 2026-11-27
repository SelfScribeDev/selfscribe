/**
 * The code highlighter's entry (D84): the info string, and code to highlighted HTML. Pure
 * functions with no DOM, so the site can highlight at build time with the same output.
 */

import { toHtml, tokenize, type Grammar, type Token } from "./core.js";
import { grammarOf, knownLang, langLabel } from "./langs.js";

export { langLabel, knownLang } from "./langs.js";
export type { Token } from "./core.js";

/** Blocks longer than this stay plain (D84). */
export const MAX_CODE = 200_000;

/** What a code block's `lang` attribute says (D84). */
export interface CodeInfo {
  /** The language as written (first word), `""` when none. */
  lang: string;
  /** `true` / `false` from `lines` / `nolines`, else `null` (the setting decides). */
  lines: boolean | null;
  /** 1-based lines to mark, from `{2,4-6}`. */
  marked: Set<number>;
  /** A file name from `title=NAME` (quotes allowed). */
  title: string | null;
}

/** Reads `LANG [lines|nolines] [{2,4-6}] [title=NAME]`. */
export function parseInfo(info: string): CodeInfo {
  const out: CodeInfo = { lang: "", lines: null, marked: new Set(), title: null };
  const rest = info.trim();
  const tokens = rest.match(/title=(?:"[^"]*"|'[^']*'|\S+)|\{[^}]*\}|\S+/g) ?? [];
  tokens.forEach((t, i) => {
    const lower = t.toLowerCase();
    if (lower === "lines" || lower === "linenums" || lower === "numbers") out.lines = true;
    else if (lower === "nolines" || lower === "no-lines") out.lines = false;
    else if (t.startsWith("{") && t.endsWith("}")) {
      for (const part of t.slice(1, -1).split(",")) {
        const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
        if (!m) continue;
        const a = Number(m[1]);
        const b = m[2] ? Number(m[2]) : a;
        for (let n = Math.min(a, b); n <= Math.max(a, b) && n - Math.min(a, b) < 5000; n++) out.marked.add(n);
      }
    } else if (lower.startsWith("title=")) out.title = t.slice(6).replace(/^["']|["']$/g, "");
    else if (i === 0) out.lang = t.replace(/^\{\.?|\}$/g, "").replace(/^language-/, "");
  });
  return out;
}

const resolve = (lang: string): Grammar | null => grammarOf(lang);

/** The tokens of `code` in `lang`, or `null` when the language is unknown, plain or too long. */
export function tokens(code: string, lang: string): Token[] | null {
  const g = grammarOf(lang);
  if (!g || code.length > MAX_CODE) return null;
  return tokenize(code, g, resolve);
}

/**
 * Highlighted HTML for `code` (whose text content is `code` exactly), or `null` when there is
 * nothing to colour and no lines to draw.
 */
export function highlightHtml(code: string, lang: string, options: { lines?: boolean; marked?: ReadonlySet<number> } = {}): string | null {
  const t = tokens(code, lang);
  const lines = options.lines === true || (options.marked?.size ?? 0) > 0;
  if (!t && !lines) return null;
  return toHtml(t ?? [[null, code]], { lines, marked: options.marked });
}

/** A language's display name for a code block's bar (`""` when there is none). */
export function blockLabel(info: CodeInfo): string {
  if (info.title) return info.title;
  if (!info.lang) return "";
  return knownLang(info.lang) ? langLabel(info.lang) : info.lang;
}

/** Whether the highlighter colours `lang` (a known language that is not plain text). */
export function canHighlight(lang: string): boolean {
  return grammarOf(lang) !== null;
}
