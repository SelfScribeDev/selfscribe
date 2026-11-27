/**
 * `sources`: citations numbered in the order they are first made, and a list of the sources
 * cited, each linked to the other.
 *
 *   Shade cools a pavement by 15 °C [@smith2021, p. 4], and more in a narrow street [@lee2019; @smith2021].
 *
 *   ```sources
 *   [smith2021] Smith, J. (2021). Street trees and summer heat. *Journal of Urban Ecology* 7(2). https://doi.org/10.1093/jue/juab012
 *   [lee2019] Lee, K., & Park, S. (2019). Canyon streets at noon. *Urban Climate* 28.
 *   ```
 *
 * One target for both halves: the inline form (a span) is a citation, the block (a div) is a
 * list. A source is a line `[key] the reference as it should read`; an indented line carries the
 * one above on. `style author-year` cites as (Smith 2021) and sorts the list by name, `style
 * superscript` as a raised number; the default is [1]. `all` lists the sources nobody cites too,
 * and a `# Title` line first is a heading over the list. A citation is items separated by `;`,
 * each `@key`, with a locator after a comma and words before the `@` kept (`[@a, p. 4; see @b]`).
 * A key no list has is marked in the text and named under the list.
 *
 * A citation's number depends on every citation before it, and the list on all of them, so the
 * plugin reads the whole document. Where the host lets plugins read the text (`ctx.edits.read`,
 * the editor) it scans that, because the editor's preview has only the blocks on screen in the
 * page. Elsewhere (an export, a static page, a gallery) the page holds the whole document, and
 * the plugin reads the citations and lists in it. A watcher on the page, as `toc` has, draws
 * them all again when blocks come and go. Without the plugin a citation shows its key and the
 * list its lines.
 */

import type { ClientPlugin, EditHost, HydrateContext } from "selfscribe/client";
import { h, prepare, sourceOf, whenConnected } from "./dom.js";
import { ensureBlockStyle } from "./block-style.js";
import { CSS } from "./sources.css.js";

export type SourcesStyle = "numbered" | "superscript" | "author-year";

export interface Source {
  key: string;
  /** The reference as written (continuation lines joined). */
  text: string;
  line: number;
  /** Family names for an author-year citation; empty when none could be read. */
  names: string[];
  etAl: boolean;
  /** `2021`, `2021a`, `n.d.`, or empty. */
  year: string;
}

export interface SourceList {
  title: string;
  style: SourcesStyle | null;
  all: boolean;
  sources: Source[];
  problems: { line: number; message: string }[];
}

export interface CiteItem {
  key: string;
  prefix: string;
  locator: string;
}

export interface SourcesModel {
  style: SourcesStyle;
  byKey: Map<string, Source>;
  /** The known keys in the order they are first cited. */
  order: string[];
  number: Map<string, number>;
  /** How many times each known key is cited. */
  uses: Map<string, number>;
  /** Keys cited that no list has, in the order first cited. */
  unknown: string[];
}

// ------------------------------------------------------------------ reading a citation

const keyChar = (c: string): boolean => /[\p{L}\p{N}_:./-]/u.test(c);

/** The items of a citation's content: `smith2021, p. 4; see @lee2019` (the first `@` is the rule's). */
export function parseCite(content: string): CiteItem[] {
  const out: CiteItem[] = [];
  for (const raw of content.split(";")) {
    const t = raw.trim();
    if (!t) continue;
    const at = t.indexOf("@");
    const prefix = at < 0 ? "" : t.slice(0, at).trim();
    const rest = at < 0 ? t : t.slice(at + 1);
    let end = 0;
    while (end < rest.length && keyChar(rest[end] as string)) end++;
    let key = rest.slice(0, end);
    while (/[.:]$/.test(key)) key = key.slice(0, -1);
    if (!key) continue;
    const after = rest.slice(end).trim();
    out.push({ key, prefix, locator: after.startsWith(",") ? after.slice(1).trim() : "" });
  }
  return out;
}

// ------------------------------------------------------------------ reading a list

const STYLES: [RegExp, SourcesStyle][] = [
  [/^(?:numbered|numbers?|numeric|\[1\])$/i, "numbered"],
  [/^(?:superscript|super|raised)$/i, "superscript"],
  [/^(?:author[\s-]*year|harvard|apa|names?)$/i, "author-year"],
];

const INITIALS = /^(?:\p{Lu}\.?[\s-]*)+$/u;

/** The family names in the authors part of a reference: `Smith, J., & Lee, K.`, `Ada Lovelace`, `World Health Organization`. */
export function familyNames(authors: string): { names: string[]; etAl: boolean } {
  let s = authors.replace(/\s+/g, " ").trim();
  const etAl = /\bet\.?\s*al\b\.?/i.test(s);
  s = s.replace(/,?\s*\bet\.?\s*al\b\.?/i, "").replace(/[\s,;:]+$/, "").trim();
  if (!s) return { names: [], etAl };
  if (s.includes(";")) return { names: s.split(/\s*;\s*/).filter(Boolean).map((p) => (p.includes(",") ? (p.split(",")[0] as string).trim() : (p.split(" ").pop() as string))), etAl };
  const parts = s.split(/\s*,\s*|\s+&\s+|\s+and\s+/i).map((p) => p.replace(/^(?:&|and)\s+/i, "").replace(/\.$/, "").trim()).filter(Boolean);
  if (parts.some((p) => INITIALS.test(p))) return { names: parts.filter((p) => !INITIALS.test(p)), etAl };
  // No initials: given name first, or one name for an organisation.
  if (parts.length === 1) {
    const words = (parts[0] as string).split(" ");
    return { names: [words.length === 2 ? (words[1] as string) : (parts[0] as string)], etAl };
  }
  return { names: parts.map((p) => p.split(" ").pop() as string), etAl };
}

/** A source's names and year, read from the reference as written. */
export function readSource(key: string, text: string, line: number): Source {
  const paren = /^(.*?)\s*\((\d{4}[a-z]?|n\.\s?d\.|in press|forthcoming)\)/i.exec(text);
  let authors = "";
  let year = "";
  if (paren) {
    authors = paren[1] as string;
    year = (paren[2] as string).replace(/^n\.\s?d\.$/i, "n.d.");
  } else {
    const y = /\b(1[5-9]\d\d|20\d\d)[a-z]?\b/.exec(text);
    year = y ? (y[0] as string) : "";
    // The names are what comes before the year, or, with no year, before the first full stop
    // that ends more than an initial.
    authors = (y ? text.slice(0, y.index) : (/^(.*?\S{2,})\.\s/.exec(text)?.[1] ?? text)).replace(/[,.\s]+$/, "");
  }
  const { names, etAl } = familyNames(authors);
  return { key, text, line, names, etAl, year };
}

export function parseSources(text: string): SourceList {
  const out: SourceList = { title: "", style: null, all: false, sources: [], problems: [] };
  const seen = new Map<string, number>();
  let last: { key: string; text: string; line: number } | null = null;
  const drafts: { key: string; text: string; line: number }[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const t = raw.trim();
    if (!t || t.startsWith("//")) return;
    if (!out.title && !drafts.length && /^#\s+\S/.test(t)) {
      out.title = t.replace(/^#\s+/, "");
      return;
    }
    const src = /^\[([^\]\s]+)\]\s*(.*)$/.exec(t);
    if (src) {
      const key = (src[1] as string).replace(/^@/, "");
      const before = seen.get(key);
      if (before !== undefined) {
        out.problems.push({ line, message: `[${key}] is already the source on line ${before}, and that one is used` });
        last = null;
        return;
      }
      seen.set(key, line);
      last = { key, text: (src[2] as string).trim(), line };
      drafts.push(last);
      return;
    }
    if (/^\s/.test(raw) && last) {
      last.text = `${last.text} ${t}`.trim();
      return;
    }
    const style = /^style\s*:?\s+(.+)$/i.exec(t);
    if (style) {
      const hit = STYLES.find(([re]) => re.test((style[1] as string).trim()))?.[1];
      if (hit) out.style = hit;
      else out.problems.push({ line, message: `"${(style[1] as string).trim()}" is not a style: write numbered, superscript or author-year` });
      return;
    }
    if (/^(?:list\s+|show\s+)?all(?:\s+of\s+them)?$/i.test(t)) {
      out.all = true;
      return;
    }
    out.problems.push({ line, message: `write a source as  [smith2021] Smith, J. (2021). Title.  ("${t.length > 40 ? `${t.slice(0, 39)}…` : t}" has no [key] in front)` });
  });
  out.sources = drafts.map((d) => readSource(d.key, d.text, d.line));
  return out;
}

// ------------------------------------------------------------------ the whole document

/** What the document cites and lists, in order: each citation's content and each list's text. */
export interface Found { cites: string[]; lists: string[] }

export function buildModel(found: Found): SourcesModel & { lists: SourceList[] } {
  const lists = found.lists.map(parseSources);
  const byKey = new Map<string, Source>();
  for (const l of lists) for (const s of l.sources) if (!byKey.has(s.key)) byKey.set(s.key, s);
  const style = lists.find((l) => l.style)?.style ?? "numbered";
  const order: string[] = [];
  const uses = new Map<string, number>();
  const unknown: string[] = [];
  for (const c of found.cites) {
    for (const it of parseCite(c)) {
      if (!byKey.has(it.key)) {
        if (!unknown.includes(it.key)) unknown.push(it.key);
        continue;
      }
      if (!order.includes(it.key)) order.push(it.key);
      uses.set(it.key, (uses.get(it.key) ?? 0) + 1);
    }
  }
  return { style, byKey, order, number: new Map(order.map((k, i) => [k, i + 1])), uses, unknown, lists };
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The open and close of a one-slot pattern (`[@_]`), or null. */
function slotEnds(pattern: string): [string, string] | null {
  const parts = pattern.split("_");
  return parts.length === 2 && parts[0] ? [parts[0], parts[1] ?? ""] : null;
}

/**
 * The citations and lists in a document's text, found the way its own rules find them: the
 * inline and block rules that make `sources` (`[@_]` and a ```sources block when it has none of
 * its own), skipping the rules block, code and code blocks, and the longer patterns of other
 * rules that win where they match (`[@tbl:_]`, `[@eq:_]`).
 */
export function scanDocument(text: string): Found {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  let start = 0;
  const rules: string[] = [];
  if (/^~~~\s*selfscribe\b/.test(lines[0] ?? "")) {
    let i = 1;
    while (i < lines.length && !/^~~~\s*$/.test(lines[i] as string)) rules.push(lines[i++] as string);
    start = i + 1;
  }
  let inline: [string, string][] = [];
  let blocks: [RegExp, RegExp][] = [];
  const others: string[] = [];
  for (const r of rules) {
    const m = /^\s*inline\s+(\S+)\s+->\s+(\S+)/.exec(r);
    if (m) {
      const ends = slotEnds(m[1] as string);
      if (ends && m[2] === "sources") inline.push(ends);
      else if (ends) others.push(ends[0]);
      continue;
    }
    const b = /^\s*block\s+(.+?)\s+\.\.\.\s+(.+?)\s+->\s+sources\b/.exec(r);
    if (b) {
      const re = (side: string): RegExp => new RegExp(`^\\s*${side.trim().split(/\s+/).map(escape).join("\\s*")}\\s*$`);
      blocks.push([re(b[1] as string), re(b[2] as string)]);
    }
  }
  if (!inline.length) inline = [["[@", "]"]];
  if (!blocks.length) blocks = [[/^\s*```\s*sources\s*$/, /^\s*```\s*$/]];
  const longer = others.filter((o) => inline.some(([open]) => o.length > open.length && o.startsWith(open)));
  const cites: { at: number; text: string }[] = [];
  const lists: string[] = [];
  let fence: RegExp | null = null;
  let list: { close: RegExp; lines: string[] } | null = null;
  for (let i = start; i < lines.length; i++) {
    const line = lines[i] as string;
    if (list) {
      if (list.close.test(line)) {
        lists.push(list.lines.join("\n"));
        list = null;
      } else list.lines.push(line);
      continue;
    }
    if (fence) {
      if (fence.test(line)) fence = null;
      continue;
    }
    const opener = blocks.find(([open]) => open.test(line));
    if (opener) {
      list = { close: opener[1], lines: [] };
      continue;
    }
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (f) {
      const mark = f[1] as string;
      fence = new RegExp(`^\\s*${escape(mark[0] as string)}{${mark.length},}\\s*$`);
      continue;
    }
    // Code in a line is text, not a citation: blank it out, keeping the places of the rest.
    const plain = line.replace(/(`+)[^`]*?\1/g, (m) => " ".repeat(m.length));
    for (const [open, close] of inline) {
      const re = new RegExp(`${escape(open)}([^\\n]*?)${escape(close)}`, "g");
      for (const m of plain.matchAll(re)) {
        const at = m.index ?? 0;
        if (longer.some((o) => plain.startsWith(o, at))) continue;
        cites.push({ at: i * 1e6 + at, text: (m[1] as string).trim() });
      }
    }
  }
  cites.sort((a, b) => a.at - b.at);
  return { cites: cites.map((c) => c.text), lists };
}

const RAW = new WeakMap<Element, string>();
const isCite = (el: Element): boolean => el.tagName.toLowerCase() === "span";
const rawOf = (el: Element): string => RAW.get(el) ?? sourceOf(el);

/** The citations and lists drawn in a page, in order. */
export function scanPage(root: ParentNode): Found {
  const found: Found = { cites: [], lists: [] };
  for (const el of Array.from(root.querySelectorAll('[data-self-plugin="sources"]'))) {
    if (isCite(el)) found.cites.push(rawOf(el));
    else found.lists.push(rawOf(el));
  }
  return found;
}

// ------------------------------------------------------------------ drawing

const slug = (key: string): string => key.replace(/[^A-Za-z0-9_-]+/g, "-");
export const entryId = (key: string): string => `cite-${slug(key)}`;
export const useId = (key: string, n: number): string => `cite-${slug(key)}-${n}`;

/** The names for an author-year citation: Smith, Smith and Lee, Smith et al., or the title's first words. */
export function shortNames(s: Source): string {
  const n = s.names;
  if (n.length === 0) {
    const words = (s.text.split(/\.\s/)[0] ?? s.text).replace(/[*_]/g, "").split(/\s+/);
    return words.length > 4 ? `${words.slice(0, 4).join(" ")}…` : words.join(" ");
  }
  if (n.length >= 3 || s.etAl) return `${n[0]} et al.`;
  return n.length === 2 ? `${n[0]} and ${n[1]}` : (n[0] as string);
}

const plainText = (text: string): string => text.replace(/\*([^*\n]+)\*/g, "$1");

/** A reference's text: `*italics*` as emphasis, web addresses and `doi:` as links. */
export function entryNodes(doc: Document, text: string): Node[] {
  const out: Node[] = [];
  const re = /\*([^*\n]+)\*|(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])|\bdoi:\s?(10\.\d{4,9}\/[^\s<>"]+[^\s<>".,;:!?)\]])/gi;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) out.push(doc.createTextNode(text.slice(last, at)));
    if (m[1] !== undefined) out.push(h(doc, "em", undefined, m[1]));
    else if (m[2] !== undefined) out.push(h(doc, "a", { href: m[2], rel: "noopener", target: "_blank" }, m[2]));
    else out.push(h(doc, "a", { href: `https://doi.org/${m[3]}`, rel: "noopener", target: "_blank" }, m[0]));
    last = at + m[0].length;
  }
  if (last < text.length) out.push(doc.createTextNode(text.slice(last)));
  return out;
}

/** Which use of its key each item of each citation is, counted down the page: for the ids the list's back-links point at. */
function useNumbers(cites: Element[], model: SourcesModel): Map<Element, number[]> {
  const count = new Map<string, number>();
  const out = new Map<Element, number[]>();
  for (const el of cites) {
    out.set(el, parseCite(rawOf(el)).map((it) => {
      if (!model.byKey.has(it.key)) return 0;
      const n = (count.get(it.key) ?? 0) + 1;
      count.set(it.key, n);
      return n;
    }));
  }
  return out;
}

export function drawCite(doc: Document, el: Element, items: CiteItem[], model: SourcesModel, uses: number[] = []): void {
  el.replaceChildren();
  const style = model.style;
  el.setAttribute("data-style", style);
  const parts: Node[] = [];
  items.forEach((it, i) => {
    const src = model.byKey.get(it.key);
    const bits: Node[] = [];
    if (it.prefix) bits.push(doc.createTextNode(`${it.prefix} `));
    if (!src) {
      bits.push(h(doc, "span", { class: "selfp-src-bad", title: `No source called ${it.key} in the sources list` }, `${it.key}?`));
    } else {
      const n = model.number.get(it.key) ?? 0;
      const who = `${shortNames(src)} ${src.year || "n.d."}`;
      const label = `${style === "author-year" ? who : String(n)}${it.locator ? `, ${it.locator}` : ""}`;
      const use = uses[i] ?? 0;
      bits.push(h(doc, "a", { class: "selfp-src-ref", href: `#${entryId(it.key)}`, id: use ? useId(it.key, use) : undefined, title: plainText(src.text), "aria-label": style === "author-year" ? undefined : `source ${n}, ${who}${it.locator ? `, ${it.locator}` : ""}` }, label));
    }
    if (i > 0) parts.push(doc.createTextNode(style === "author-year" || items.some((x) => x.locator || x.prefix) ? "; " : ", "));
    parts.push(...bits);
  });
  if (style === "superscript") el.appendChild(h(doc, "sup", { class: "selfp-src-sup" }, ...parts));
  else el.append(style === "author-year" ? "(" : "[", ...parts, style === "author-year" ? ")" : "]");
}

/** The sources a list shows, in the order it shows them. */
export function listed(list: SourceList, model: SourcesModel): Source[] {
  const shown = list.sources.filter((s) => model.number.has(s.key) || list.all);
  if (model.style === "author-year") {
    const sortKey = (s: Source): string => `${s.names.join(" ") || plainText(s.text)} ${s.year} ${plainText(s.text)}`;
    return shown.sort((a, b) => sortKey(a).localeCompare(sortKey(b), undefined, { sensitivity: "base" }));
  }
  // Cited ones by number; the rest, with `all`, after them as written.
  return shown.sort((a, b) => (model.number.get(a.key) ?? Infinity) - (model.number.get(b.key) ?? Infinity) || a.line - b.line);
}

export function drawList(doc: Document, el: Element, list: SourceList, model: SourcesModel, first: boolean): void {
  el.replaceChildren();
  const style = model.style;
  el.setAttribute("data-style", style);
  if (list.title) el.appendChild(h(doc, "p", { class: "selfp-src-title" }, list.title));
  const shown = listed(list, model);
  if (shown.length) {
    const ol = h(doc, style === "author-year" ? "ul" : "ol", { class: `selfp-src-list is-${style}` });
    for (const s of shown) {
      const n = model.number.get(s.key);
      const li = h(doc, "li", { id: entryId(s.key), class: `selfp-src-entry${n ? "" : " is-uncited"}` });
      if (style !== "author-year") li.appendChild(h(doc, "span", { class: "selfp-src-num", "aria-hidden": n ? undefined : "true" }, n ? (style === "superscript" ? `${n}.` : `[${n}]`) : ""));
      const body = h(doc, "span", { class: "selfp-src-text" }, ...entryNodes(doc, s.text));
      const times = model.uses.get(s.key) ?? 0;
      if (times) {
        const back = h(doc, "span", { class: "selfp-src-back" });
        if (times === 1) back.appendChild(h(doc, "a", { href: `#${useId(s.key, 1)}`, "aria-label": "Back to where it is cited", title: "Back to where it is cited" }, "↑"));
        else {
          back.appendChild(h(doc, "span", { "aria-hidden": "true" }, "↑"));
          for (let k = 1; k <= times; k++) back.appendChild(h(doc, "a", { href: `#${useId(s.key, k)}`, "aria-label": `Back to citation ${k} of ${times}`, title: `Back to citation ${k} of ${times}` }, String.fromCharCode(96 + Math.min(k, 26))));
        }
        body.append(" ", back);
      } else body.append(" ", h(doc, "span", { class: "selfp-src-note" }, "not cited"));
      li.appendChild(body);
      ol.appendChild(li);
    }
    el.appendChild(ol);
  } else {
    el.appendChild(h(doc, "p", { class: "selfp-src-empty" }, list.sources.length ? "None of these sources is cited yet. Cite one in the text as [@key]." : "No sources yet. Write one a line, as  [smith2021] Smith, J. (2021). Title."));
  }
  if (first && model.unknown.length) {
    el.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Cited but not in the list: ${model.unknown.join(", ")}.`));
  }
  if (list.problems.length) {
    const p = list.problems[0] as { line: number; message: string };
    el.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${list.problems.length > 1 ? ` (${list.problems.length - 1} more)` : ""}`));
  }
}

// ------------------------------------------------------------------ pages

/** Every citation and list drawn in one document, and how they were last worked out. */
interface Page {
  root: ParentNode;
  els: Set<Element>;
  edits: EditHost | null;
  model: (SourcesModel & { lists: SourceList[] }) | null;
  /** What each element was last drawn from, so a redraw that changes nothing writes nothing. */
  drawn: WeakMap<Element, string>;
  pending: Promise<void> | null;
  observer: MutationObserver | null;
  timer: ReturnType<typeof setTimeout> | null;
}

const PAGES = new WeakMap<object, Page>();

/** The document an element is drawn in: its page, an export's drawing box, else the root it was drawn from. */
function rootOf(el: Element, ctxRoot: ParentNode | undefined): ParentNode {
  const page = el.closest(".self-doc, .self-export-render");
  if (page) return page;
  if (ctxRoot && (ctxRoot as Node).contains?.(el)) return ctxRoot;
  return el.getRootNode() as unknown as ParentNode;
}

function inOrder(els: Iterable<Element>): Element[] {
  return [...els].filter((e) => e.isConnected).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : a === b ? 0 : 1));
}

async function workOut(page: Page): Promise<void> {
  let found: Found | null = null;
  const live = inOrder(page.els);
  if (page.edits && live[0]) {
    try {
      const text = await page.edits.read(live[0], null);
      if (typeof text === "string") found = scanDocument(text);
    } catch {
      // The page itself is read instead.
    }
  }
  page.model = buildModel(found ?? scanPage(page.root));
  draw(page);
}

function draw(page: Page): void {
  const model = page.model;
  if (!model) return;
  const live = inOrder(page.els);
  const cites = live.filter(isCite);
  const uses = useNumbers(cites, model);
  const sig = JSON.stringify([model.style, model.order, [...model.uses], model.unknown, [...model.byKey.values()].map((s) => [s.key, s.text])]);
  // The first list of the page also names the keys no list has.
  let firstList = true;
  for (const el of live) {
    const doc = el.ownerDocument;
    if (isCite(el)) {
      const u = uses.get(el) ?? [];
      const key = `${sig}|${u.join(",")}`;
      if (page.drawn.get(el) === key) continue;
      page.drawn.set(el, key);
      drawCite(doc, el, parseCite(rawOf(el)), model, u);
    } else {
      const key = `${sig}|${firstList}`;
      if (page.drawn.get(el) !== key) {
        page.drawn.set(el, key);
        drawList(doc, el, parseSources(rawOf(el)), model, firstList);
      }
      firstList = false;
    }
  }
}

/** Works the page out again, once for every element hydrated in the same moment. */
function refresh(page: Page): Promise<void> {
  page.pending ??= Promise.resolve().then(async () => {
    page.pending = null;
    await workOut(page);
  });
  return page.pending;
}

function watch(page: Page, el: Element): void {
  if (page.observer || el.closest("[data-self-static]")) return;
  const view = el.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  const MO = view?.MutationObserver ?? (typeof MutationObserver === "undefined" ? undefined : MutationObserver);
  if (!MO) return;
  page.observer = new MO((records) => {
    // What it draws itself is not a change of the document.
    const ours = (n: Node | null): boolean => !!(n && (n.nodeType === 1 ? (n as Element) : n.parentElement)?.closest('[data-self-plugin="sources"]'));
    if (records.every((r) => ours(r.target))) return;
    if (page.timer) clearTimeout(page.timer);
    page.timer = setTimeout(() => {
      page.timer = null;
      if (![...page.els].some((e) => e.isConnected)) return;
      void refresh(page);
    }, 250);
  });
  page.observer.observe(page.root as unknown as Node, { childList: true, subtree: true, characterData: true });
}

function forget(page: Page, el: Element): void {
  page.els.delete(el);
  if ([...page.els].some((e) => e.isConnected)) return;
  page.observer?.disconnect();
  page.observer = null;
  if (page.timer) clearTimeout(page.timer);
  page.timer = null;
  PAGES.delete(page.root);
}

async function enter(el: Element, ctx: HydrateContext | undefined): Promise<() => void> {
  const root = rootOf(el, ctx?.root);
  let page = PAGES.get(root);
  if (!page) {
    page = { root, els: new Set(), edits: null, model: null, drawn: new WeakMap(), pending: null, observer: null, timer: null };
    PAGES.set(root, page);
  }
  page.els.add(el);
  if (ctx?.edits) page.edits = ctx.edits;
  watch(page, el);
  await refresh(page);
  const p = page;
  return () => forget(p, el);
}

export function createSourcesClient(): ClientPlugin {
  return {
    name: "sources",
    async hydrate(element, ctx) {
      if (!RAW.has(element)) RAW.set(element, sourceOf(element));
      prepare(element, "sources");
      ensureBlockStyle(element, "sources", CSS);
      element.classList.add(isCite(element) ? "selfp-src-cite" : "selfp-src-block");
      element.setAttribute("contenteditable", "false");
      if (element.isConnected) return enter(element, ctx);
      // Drawn before it is in the page: it joins its document once it is there.
      let leave: (() => void) | null = null;
      const stop = whenConnected(element, () => {
        void enter(element, ctx).then((f) => (leave = f));
      });
      return () => {
        stop();
        leave?.();
      };
    },
  };
}
