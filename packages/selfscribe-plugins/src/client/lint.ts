/**
 * `lint` (v1.5): a style check for the document it sits in. Each line of the block is a check:
 *
 *   words AND OR NOT IF THEN ELSE UNLESS   as Conditions
 *   words very really quite just           as Weasel words   highlight
 *   ending ing                             as -ing words      underline
 *   starting un                            as un- words
 *   long 30                                (sentences over 30 words)
 *   passive                                (was / were / been … + a past participle)
 *   repeats                                (the the)
 *   adverbs                                (words ending in -ly)
 *
 * `as LABEL` names a check; a last word `underline`, `highlight` or `colour` says how its
 * hits are drawn. `# Title` names the card; `//` lines are comments. An empty block runs a
 * sensible set. The card lists every check with its count (click a count to go through the
 * hits) and a switch to show or hide it; the hits are marked in the rendered page, never in
 * the text. Nothing is written back, and code, other plugins' widgets and form fields are
 * left alone.
 */

import type { ClientPlugin } from "selfscribe/client";
import { escapeRegExp as esc } from "./text.js";
import { h, prepare, sourceOf } from "./dom.js";

export type LintKind = "words" | "exact" | "ending" | "starting" | "long" | "passive" | "repeats" | "adverbs";
export type LintLook = "underline" | "highlight" | "colour";

export interface LintCheck {
  id: string;
  kind: LintKind;
  label: string;
  args: string[];
  look: LintLook;
  colour: string;
}

const COLOURS = ["#d9480f", "#1c7ed6", "#2f9e44", "#ae3ec9", "#e67700", "#0c8599", "#c2255c", "#5f3dc4"];

const DEFAULT = ["words AND OR NOT IF THEN ELSE UNLESS as Conditions colour", "words very really quite just actually basically as Weasel words highlight", "ending ing as -ing words underline", "long 30", "passive", "repeats"].join("\n");

const LABELS: Record<LintKind, (args: string[]) => string> = {
  words: (a) => a.slice(0, 4).join(", ") + (a.length > 4 ? "…" : ""),
  exact: (a) => a.slice(0, 4).join(", ") + (a.length > 4 ? "…" : ""),
  ending: (a) => a.map((x) => `-${x}`).join(", ") + " words",
  starting: (a) => a.map((x) => `${x}-`).join(", ") + " words",
  long: (a) => `Sentences over ${a[0] ?? 30} words`,
  passive: () => "Passive voice (a guess)",
  repeats: () => "Repeated words",
  adverbs: () => "-ly adverbs",
};

const DEFAULT_LOOK: Record<LintKind, LintLook> = { words: "highlight", exact: "colour", ending: "underline", starting: "underline", long: "highlight", passive: "underline", repeats: "highlight", adverbs: "underline" };

/** The checks of a block's text (the default set for an empty block). */
export function parseLint(text: string): { title: string; checks: LintCheck[]; problems: string[] } {
  const src = text.trim() === "" ? DEFAULT : text;
  let title = "";
  const checks: LintCheck[] = [];
  const problems: string[] = [];
  for (const raw of src.split(/\r?\n/)) {
    const line = raw.replace(/\s\/\/.*$/, "").trim();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("#")) {
      title = line.replace(/^#+\s*/, "");
      continue;
    }
    let words = line.split(/\s+/);
    const kind = (words[0] ?? "").toLowerCase() as LintKind;
    if (!(kind in LABELS)) {
      problems.push(`“${words[0]}” is not a check (words, exact, ending, starting, long, passive, repeats, adverbs).`);
      continue;
    }
    words = words.slice(1);
    let look = DEFAULT_LOOK[kind];
    const last = (words[words.length - 1] ?? "").toLowerCase();
    if (last === "underline" || last === "highlight" || last === "colour" || last === "color") {
      look = last === "color" ? "colour" : (last as LintLook);
      words = words.slice(0, -1);
    }
    let label = "";
    const as = words.findIndex((w) => w.toLowerCase() === "as");
    if (as >= 0) {
      label = words.slice(as + 1).join(" ");
      words = words.slice(0, as);
    }
    const args = words.map((w) => w.replace(/^-|-$/g, "")).filter(Boolean);
    if ((kind === "words" || kind === "exact" || kind === "ending" || kind === "starting") && args.length === 0) {
      problems.push(`“${line}” needs words to look for.`);
      continue;
    }
    if (kind === "long" && args[0] !== undefined && !/^\d+$/.test(args[0])) {
      problems.push(`“${line}”: long takes a number of words.`);
      continue;
    }
    checks.push({ id: `c${checks.length}`, kind, label: label || LABELS[kind](args), args, look, colour: COLOURS[checks.length % COLOURS.length] as string });
  }
  return { title, checks, problems };
}

const LETTER = "\\p{L}\\p{N}'’";

const IS_LETTER = /[\p{L}\p{N}'’]/u;

/** The regular expression of a word check (flags `gu`, plus `i` where case does not count). Word edges are checked by `findHits`. */
export function checkPattern(c: LintCheck): RegExp | null {
  const L = `[${LETTER}]`;
  switch (c.kind) {
    case "words":
      return new RegExp(`(?:${c.args.map(esc).join("|")})`, "giu");
    case "exact":
      return new RegExp(`(?:${c.args.map(esc).join("|")})`, "gu");
    case "ending":
      return new RegExp(`${L}{2,}(?:${c.args.map(esc).join("|")})`, "giu");
    case "starting":
      return new RegExp(`(?:${c.args.map(esc).join("|")})${L}{2,}`, "giu");
    case "adverbs":
      return new RegExp(`${L}{3,}ly`, "giu");
    case "passive":
      return new RegExp(`(?:am|is|are|was|were|be|been|being|get|got|gets)\\s+(?:${L}+ly\\s+)?${L}+(?:ed|en|wn|nt)`, "giu");
    case "repeats":
      return new RegExp(`(${L}+)\\s+\\1`, "giu");
    default:
      return null;
  }
}

/** Hits of the word checks in `text`: whole words only, non-overlapping; the first check (then the leftmost) wins. */
export function findHits(text: string, checks: readonly LintCheck[]): { from: number; to: number; check: LintCheck }[] {
  const hits: { from: number; to: number; check: LintCheck }[] = [];
  const edge = (i: number): boolean => i < 0 || i >= text.length || !IS_LETTER.test(text.charAt(i));
  for (const c of checks) {
    const re = checkPattern(c);
    if (!re) continue;
    for (const m of text.matchAll(re)) {
      const from = m.index ?? 0;
      const to = from + m[0].length;
      // A match inside a longer word is not a hit (OR in ORANGE, ing in "kings'").
      if (!edge(from - 1) || !edge(to)) continue;
      if (to > from && !hits.some((x) => from < x.to && to > x.from)) hits.push({ from, to, check: c });
    }
  }
  return hits.sort((a, b) => a.from - b.from);
}

/** Sentences of `text` longer than `limit` words, as ranges. */
export function longSentences(text: string, limit: number): { from: number; to: number; words: number }[] {
  const out: { from: number; to: number; words: number }[] = [];
  for (const m of text.matchAll(/[^.!?]+[.!?]*/g)) {
    const words = m[0].trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    if (words > limit) {
      const lead = m[0].length - m[0].trimStart().length;
      out.push({ from: (m.index ?? 0) + lead, to: (m.index ?? 0) + m[0].trimEnd().length, words });
    }
  }
  return out;
}

const SKIP = "pre, code, kbd, samp, script, style, textarea, input, select, button, .selfp, [data-self-interactive], .selfp-lint-card, .katex, math, svg";
// Leaf blocks: an element of these holding no other block (a rule's `div.clause` counts too).
const BLOCKS = "p, li, blockquote, td, th, dd, dt, h1, h2, h3, h4, h5, h6, figcaption, div";

/** Takes the page's marks away (the text is as the engine drew it). */
function unmark(root: Element): void {
  for (const s of Array.from(root.querySelectorAll("span.selfp-lint-hit"))) {
    s.replaceWith(...Array.from(s.childNodes));
  }
  for (const b of Array.from(root.querySelectorAll("[data-lint-long]"))) {
    b.removeAttribute("data-lint-long");
    b.removeAttribute("title");
    (b as HTMLElement).style.removeProperty("--lint");
    if (b.getAttribute("style") === "") b.removeAttribute("style");
  }
  root.normalize();
}

/** Marks the hits in `root`; returns the marks by check. */
function mark(root: Element, checks: readonly LintCheck[], shown: ReadonlySet<string>): Map<string, Element[]> {
  const doc = root.ownerDocument;
  const found = new Map<string, Element[]>(checks.map((c) => [c.id, []]));
  const words = checks.filter((c) => c.kind !== "long" && shown.has(c.id));
  // Long sentences mark their block (a sentence can cross links and emphasis).
  for (const c of checks.filter((x) => x.kind === "long" && shown.has(x.id))) {
    const limit = Number(c.args[0] ?? 30);
    for (const b of Array.from(root.querySelectorAll(BLOCKS))) {
      if (b.closest(SKIP) || b.querySelector(BLOCKS)) continue;
      const long = longSentences(b.textContent ?? "", limit);
      if (long.length) {
        b.setAttribute("data-lint-long", c.id);
        b.setAttribute("title", `${long.length === 1 ? "A sentence" : `${long.length} sentences`} over ${limit} words (${long.map((l) => l.words).join(", ")})`);
        (b as HTMLElement).style.setProperty("--lint", c.colour);
        found.get(c.id)?.push(b);
      }
    }
  }
  if (words.length === 0) return found;
  const nodes: Text[] = [];
  const collect = (el: Element): void => {
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) {
        if ((n.textContent ?? "").trim()) nodes.push(n as Text);
      } else if (n.nodeType === 1 && !(n as Element).matches(SKIP)) collect(n as Element);
    }
  };
  if (!root.matches(SKIP)) collect(root);
  for (const node of nodes) {
    const text = node.textContent ?? "";
    const hits = findHits(text, words);
    if (hits.length === 0) continue;
    const frag = doc.createDocumentFragment();
    let at = 0;
    for (const hit of hits) {
      if (hit.from > at) frag.append(text.slice(at, hit.from));
      const span = h(doc, "span", { class: `selfp-lint-hit selfp-lint-${hit.check.look}`, title: hit.check.label, "data-lint": hit.check.id, style: `--lint:${hit.check.colour}` }, text.slice(hit.from, hit.to));
      frag.append(span);
      found.get(hit.check.id)?.push(span);
      at = hit.to;
    }
    if (at < text.length) frag.append(text.slice(at));
    node.replaceWith(frag);
  }
  return found;
}

export function createLintClient(): ClientPlugin {
  return {
    name: "lint",
    hydrate(element) {
      const doc = prepare(element, "lint");
      const { title, checks, problems } = parseLint(sourceOf(element));
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      const card = h(doc, "div", { class: "selfp-lint-card", role: "region", "aria-label": title || "Style check" });
      const head = h(doc, "div", { class: "selfp-lint-head" });
      const list = h(doc, "ul", { class: "selfp-lint-list" });
      card.append(head, list);
      if (problems.length) card.append(h(doc, "p", { class: "selfp-lint-note" }, problems.join(" ")));
      element.replaceChildren(card);

      // The document the check reads: the page (preview or export), not an editor widget.
      const root = element.closest(".self-doc, .ed-preview, article, main") ?? element.parentElement;
      const inEditor = !!element.closest(".cm-content");
      const shown = new Set(checks.map((c) => c.id));
      const cursor = new Map<string, number>();
      let marks = new Map<string, Element[]>();
      let observer: MutationObserver | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;

      const draw = (): void => {
        const total = [...marks.values()].reduce((n, m) => n + m.length, 0);
        head.replaceChildren(h(doc, "span", { class: "selfp-lint-title" }, title || "Style check"), h(doc, "span", { class: "selfp-lint-total" }, inEditor ? "Shown in the preview" : `${total} to look at`));
        list.replaceChildren(
          ...checks.map((c) => {
            const n = marks.get(c.id)?.length ?? 0;
            const li = h(doc, "li", { class: "selfp-lint-item", style: `--lint:${c.colour}` });
            const box = h(doc, "input", { type: "checkbox", "aria-label": `Show ${c.label}` }) as HTMLInputElement;
            box.checked = shown.has(c.id);
            box.addEventListener("change", () => {
              if (box.checked) shown.add(c.id);
              else shown.delete(c.id);
              run();
            });
            const count = h(doc, "button", { type: "button", class: "selfp-lint-count", title: n ? "Go to the next one" : "None", disabled: n ? null : "" }, String(n));
            count.addEventListener("click", () => {
              const list = marks.get(c.id) ?? [];
              if (!list.length) return;
              const i = ((cursor.get(c.id) ?? -1) + 1) % list.length;
              cursor.set(c.id, i);
              const el = list[i] as HTMLElement;
              el.scrollIntoView({ block: "center", behavior: "smooth" });
              el.classList.remove("selfp-lint-flash");
              void el.offsetWidth;
              el.classList.add("selfp-lint-flash");
            });
            li.append(h(doc, "label", { class: "selfp-lint-label" }, box, h(doc, "span", { class: `selfp-lint-swatch selfp-lint-${c.look}` }, "ab"), c.label), count);
            return li;
          }),
        );
      };

      const run = (): void => {
        if (!element.isConnected) {
          observer?.disconnect();
          return;
        }
        if (!root || inEditor) return draw();
        observer?.disconnect();
        unmark(root);
        marks = mark(root, checks, shown);
        draw();
        observer?.observe(root, { childList: true, subtree: true, characterData: true });
      };

      if (root && !inEditor && typeof MutationObserver !== "undefined") {
        // The page changes as the document is edited: mark it again when it settles.
        observer = new MutationObserver((records) => {
          if (records.every((r) => card.contains(r.target))) return;
          if (timer) clearTimeout(timer);
          timer = setTimeout(run, 300);
        });
      }
      // After the other plugins of the page have drawn.
      setTimeout(run, 0);
    },
  };
}
