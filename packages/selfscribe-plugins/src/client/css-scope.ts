/**
 * Stylesheets kept to one part of the page (v1.5 X24, X25): every selector is put inside
 * `scope`, and `:root`, `html`, `body`, `.self-page` and `.self-doc` become the scope itself. With
 * `safe`, what could fetch or escape is left out, as for a rule's `{ … }` block (D42): url(),
 * image(), expression(), javascript:, backslash escapes, @import and @font-face.
 */

export interface ScopedCss {
  css: string;
  /** What was left out, for a note (`url(…) in .hero`). */
  dropped: string[];
}

const DENY = ["url(", "image(", "image-set(", "expression(", "javascript:", "\\", "<", ">"];
const ROOT = String.raw`(?::root|html|body|\.self-page|\.self-doc|\.self-palette)`;
// A page root, or `:where()` / `:is()` of page roots only: the engine writes a document's
// palette and `class` rules as `:where(.self-doc, .self-palette) .NAME`.
const ROOTS = new RegExp(String.raw`^(${ROOT}|:(?:where|is)\(\s*${ROOT}(?:\s*,\s*${ROOT})*\s*\))(?=$|[\s.#:[>+~])`);

/** `text` split at the commas outside brackets and quotes (a selector list: `:is(a, b) p, h1`). */
export function splitTopLevel(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (const c of text) {
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
    else if (c === "," && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  out.push(cur);
  return out;
}

/** Puts `selector` (a list) inside `scope`. */
export function scopeSelector(selector: string, scope: string): string {
  return splitTopLevel(selector)
    .map((part) => {
      // `html body .self-doc h1` is `SCOPE h1`; `.self-doc.self-s-dark h1` is `SCOPE.self-s-dark h1`.
      let rest = part.trim();
      let onRoot = false;
      for (let m = ROOTS.exec(rest); m; m = ROOTS.exec(rest)) {
        onRoot = true;
        rest = rest.slice(m[0].length);
        if (!/^\s/.test(rest)) break;
        rest = rest.trimStart();
        onRoot = false;
      }
      if (rest === "") return scope;
      return onRoot ? `${scope}${rest}` : `${scope} ${rest}`;
    })
    .join(", ");
}

/** Declarations of a style text, split on the semicolons outside brackets and quotes. */
export function splitDeclarations(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote = "";
  let cur = "";
  for (const c of text) {
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (c === ";" && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

type Grouping =CSSRule & { conditionText: string; cssRules: CSSRuleList };

/** Where a string that starts at `i` (a quote) ends: the index after its closing quote. */
function stringEnd(text: string, i: number): number {
  const q = text[i];
  let j = i + 1;
  while (j < text.length && text[j] !== q) j += text[j] === "\\" ? 2 : 1;
  return j + 1;
}

/** `css` without its comments (strings are left alone). */
function withoutComments(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === '"' || c === "'") {
      const j = stringEnd(css, i);
      out += css.slice(i, j);
      i = j;
    } else if (c === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2);
      i = end < 0 ? css.length : end + 2;
      out += " ";
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/**
 * The style rules of `css` as written, in order, the way `scopeCss` visits them: at the top
 * level and inside `@media`, `@supports` and `@container`. Each is its selector and its own
 * declarations (a rule nested inside it is left out).
 */
export function writtenRules(css: string): { prelude: string; body: string }[] {
  const text = withoutComments(css);
  const out: { prelude: string; body: string }[] = [];
  let i = 0;
  const skipBlock = (): void => {
    for (let depth = 1; i < text.length && depth > 0; ) {
      const c = text[i];
      if (c === '"' || c === "'") {
        i = stringEnd(text, i);
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") depth--;
      i++;
    }
  };
  const readBlock = (): string => {
    let kept = "";
    let decl = "";
    while (i < text.length) {
      const c = text[i] ?? "";
      if (c === '"' || c === "'") {
        const j = stringEnd(text, i);
        decl += text.slice(i, j);
        i = j;
      } else if (c === "{") {
        // A nested rule: its selector was read as a declaration so far.
        i++;
        skipBlock();
        decl = "";
      } else if (c === "}") {
        i++;
        break;
      } else if (c === ";") {
        kept += `${decl};`;
        decl = "";
        i++;
      } else {
        decl += c;
        i++;
      }
    }
    return kept + decl;
  };
  const list = (top: boolean): void => {
    let start = i;
    while (i < text.length) {
      const c = text[i];
      if (c === '"' || c === "'") {
        i = stringEnd(text, i);
      } else if (c === ";") {
        start = ++i;
      } else if (c === "}") {
        i++;
        if (!top) return;
        start = i;
      } else if (c === "{") {
        const prelude = text.slice(start, i).trim();
        i++;
        if (/^@(media|supports|container)\b/i.test(prelude)) list(false);
        else if (prelude.startsWith("@")) skipBlock();
        else out.push({ prelude, body: readBlock() });
        start = i;
      } else i++;
    }
  };
  list(true);
  return out;
}

/** A serialised declaration list that lost values: a shorthand written with var() and then a longhand of it. */
function lostValues(text: string): boolean {
  return splitDeclarations(text).some((d) => /^[^:]+:\s*(!\s*important)?$/i.test(d));
}

export function scopeCss(css: string, scope: string, doc: Document, safe = false): ScopedCss {
  const dropped: string[] = [];
  const view = doc.defaultView as (Window & { CSSStyleSheet?: typeof CSSStyleSheet }) | null;
  const Sheet = view?.CSSStyleSheet ?? (globalThis as { CSSStyleSheet?: typeof CSSStyleSheet }).CSSStyleSheet;
  if (!css.trim() || !Sheet) return { css: "", dropped };
  let sheet: CSSStyleSheet;
  const source = css.replace(/@import[^;]*;?/gi, (m) => (dropped.push(m.trim()), ""));
  try {
    sheet = new Sheet();
    sheet.replaceSync(source);
  } catch {
    return { css: "", dropped: ["the stylesheet could not be read"] };
  }
  // The browser expands a shorthand written with var() only when the page is drawn. Followed
  // by one of its longhands in the same rule (`font: var(--f); font-weight: 700`), it can no
  // longer write the shorthand back, and its other longhands read empty. Such a rule keeps its
  // declarations as written: the rules as written are lined up with the parsed ones by selector.
  const styleRules = (rules: CSSRuleList): CSSStyleRule[] =>
    Array.from(rules).flatMap((r) => ("selectorText" in r && "style" in r ? [r as CSSStyleRule] : "conditionText" in r && "cssRules" in r ? styleRules((r as Grouping).cssRules) : []));
  const written = new Map<CSSStyleRule, string>();
  const parsed = styleRules(sheet.cssRules);
  if (parsed.some((r) => lostValues(r.style.cssText))) {
    const selectorOf = (prelude: string): string | null => {
      try {
        const one = new Sheet();
        one.replaceSync(`${prelude} {}`);
        const r = one.cssRules[0];
        return r && "selectorText" in r ? (r as CSSStyleRule).selectorText : null;
      } catch {
        return null;
      }
    };
    const rules = writtenRules(source);
    let k = 0;
    for (const rule of parsed) {
      for (let j = k; j < rules.length; j++) {
        const w = rules[j];
        if (w && selectorOf(w.prelude) === rule.selectorText) {
          written.set(rule, w.body);
          k = j + 1;
          break;
        }
      }
    }
  }
  const declarations = (rule: CSSStyleRule, where: string): string => {
    const own = lostValues(rule.style.cssText) ? written.get(rule) : undefined;
    const out: string[] = [];
    for (const decl of splitDeclarations(own ?? rule.style.cssText)) {
      const lower = decl.toLowerCase();
      if (safe && DENY.some((d) => lower.includes(d))) {
        dropped.push(`${decl.split(":")[0]?.trim() ?? "a declaration"} in ${where}`);
        continue;
      }
      out.push(decl);
    }
    return out.join("; ");
  };
  const walk = (rules: CSSRuleList): string[] => {
    const out: string[] = [];
    for (const r of Array.from(rules)) {
      if ("selectorText" in r && "style" in r) {
        const rule = r as CSSStyleRule;
        const body = declarations(rule, rule.selectorText);
        if (body) out.push(`${scopeSelector(rule.selectorText, scope)} { ${body} }`);
      } else if ("conditionText" in r && "cssRules" in r) {
        const g = r as Grouping;
        const inner = walk(g.cssRules);
        const at = g.cssText.trimStart().toLowerCase().startsWith("@supports") ? "@supports" : "@media";
        if (inner.length) out.push(`${at} ${g.conditionText} {\n${inner.join("\n")}\n}`);
      } else if ("name" in r && "cssRules" in r && /^@(-webkit-)?keyframes/i.test(r.cssText)) {
        if (!safe || !DENY.some((d) => r.cssText.toLowerCase().includes(d))) out.push(r.cssText);
        else dropped.push(r.cssText.split("{")[0]?.trim() ?? "@keyframes");
      } else {
        // @font-face, @import, @page and the rest reach outside the scope or the page.
        dropped.push(r.cssText.split("{")[0]?.trim() ?? "a rule");
      }
    }
    return out;
  };
  return { css: walk(sheet.cssRules).join("\n"), dropped };
}
