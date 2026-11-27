/**
 * `toc`: a contents list of the document's headings, linked to them (D137).
 *
 *   ```toc
 *   levels: 2-3
 *   numbered: yes
 *   title: Contents
 *   ```
 *
 * Every line is optional. Without `levels`, a document with one level-1 heading (its title)
 * lists levels 2 and 3, and any other lists 1 to 3. `title: none` leaves the title out. The
 * links use the headings' ids, or the slug a `#heading` link finds (lower case, spaces as
 * dashes, `-1`, `-2` for repeats), so they work in the preview and in every export. In a live
 * page the list follows the headings as they change; Word export turns the block into a real
 * contents field (`data-levels`).
 */

import type { ClientPlugin } from "selfscribe/client";
// Not `dom.js`: an export draws contents with `drawContents` from here, and `dom.js` brings the
// stylesheet of every plugin with it. The block's own client is handed `prepare` (catalog.ts).
import { h } from "./el.js";

const sourceOf = (element: Element): string => element.textContent ?? "";

export interface TocOptions {
  /** The heading levels listed, or null for the automatic choice. */
  levels: [number, number] | null;
  numbered: boolean;
  /** The title above the list; "" for none. */
  title: string;
}

/** Reads the block's lines (`levels: 2-3`, `numbered: yes`, `title: …`); unknown lines are ignored. */
export function parseToc(text: string): TocOptions {
  const out: TocOptions = { levels: null, numbered: false, title: "Contents" };
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*([a-z-]+)\s*[:=]\s*(.*?)\s*$/i.exec(raw);
    if (!m) continue;
    const key = (m[1] ?? "").toLowerCase();
    const value = m[2] ?? "";
    if (key === "levels" || key === "level" || key === "depth") {
      const r = /^([1-6])\s*(?:(?:-|–|to|\.\.)\s*([1-6]))?$/i.exec(value);
      // `levels: 2-3`; one number is "down to that level" (`levels: 2` lists 1 and 2).
      if (r) {
        const a = Number(r[1]);
        const b = r[2] ? Number(r[2]) : null;
        out.levels = b === null ? [1, a] : [Math.min(a, b), Math.max(a, b)];
      }
    } else if (key === "numbered" || key === "numbers") out.numbered = /^(yes|y|on|true|1)$/i.test(value);
    else if (key === "title") out.title = /^(none|no|off|-)$/i.test(value) ? "" : value;
  }
  return out;
}

/** A heading's slug, as `#heading` links find it: lower case, letters and digits, spaces as dashes. */
export function slugOf(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

export interface TocEntry {
  level: number;
  text: string;
  id: string;
}

const HEADINGS = "h1, h2, h3, h4, h5, h6";

/**
 * The headings of `root` in order, with the id each one has or will be given (the same as an
 * export's `withHeadingIds`: repeats get `-1`, `-2`), outside contents blocks and navigation.
 */
export function headingEntries(root: ParentNode): TocEntry[] {
  const taken = new Set<string>();
  for (const el of Array.from(root.querySelectorAll("[id]"))) taken.add(el.id);
  const seen = new Map<string, number>();
  const out: TocEntry[] = [];
  for (const hd of Array.from(root.querySelectorAll(HEADINGS))) {
    const text = (hd.textContent ?? "").replace(/\s+/g, " ").trim();
    const base = slugOf(hd.textContent ?? "");
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    if (hd.closest('[data-self-plugin="toc"], nav, .selfp-toc')) continue;
    let id = hd.id;
    if (!id) {
      if (!base) continue;
      id = n === 0 ? base : `${base}-${n}`;
      while (taken.has(id)) id = `${id}-x`;
      taken.add(id);
    }
    if (text) out.push({ level: Number(hd.tagName.slice(1)), text, id });
  }
  return out;
}

/** The levels a block lists: its own, else 2-3 under a single level-1 title, else 1-3. */
export function levelsFor(opts: TocOptions, entries: readonly TocEntry[]): [number, number] {
  if (opts.levels) return opts.levels;
  return entries.filter((e) => e.level === 1).length === 1 ? [2, 3] : [1, 3];
}

/** The nested list of the entries: a deeper heading goes in a list under the one before it. */
function list(doc: Document, entries: readonly TocEntry[], numbered: boolean): HTMLElement {
  const make = (): HTMLElement => h(doc, numbered ? "ol" : "ul", { class: "selfp-toc-list" });
  const top = make();
  const stack: { level: number; list: HTMLElement; last: HTMLElement | null }[] = [{ level: -1, list: top, last: null }];
  for (const e of entries) {
    while (stack.length > 1 && (stack[stack.length - 1] as { level: number }).level > e.level) stack.pop();
    let frame = stack[stack.length - 1] as { level: number; list: HTMLElement; last: HTMLElement | null };
    if (frame.level === -1) frame.level = e.level;
    else if (e.level > frame.level && frame.last) {
      const sub = make();
      frame.last.appendChild(sub);
      frame = { level: e.level, list: sub, last: null };
      stack.push(frame);
    }
    const li = h(doc, "li", { class: `selfp-toc-l${e.level}` }, h(doc, "a", { href: `#${encodeURIComponent(e.id)}` }, e.text));
    frame.list.appendChild(li);
    frame.last = li;
  }
  return top;
}

/** The entries a block shows and its levels. */
function shownOf(root: ParentNode, opts: TocOptions): { min: number; max: number; shown: TocEntry[]; key: string } {
  const all = headingEntries(root);
  const [min, max] = levelsFor(opts, all);
  const shown = all.filter((e) => e.level >= min && e.level <= max);
  return { min, max, shown, key: shown.map((e) => `${e.level} ${e.id} ${e.text}`).join("\n") };
}

/** Draws the contents of `root` into `element` (the block); returns the entries' signature. */
export function drawContents(element: Element, root: ParentNode, opts: TocOptions = parseToc(sourceOf(element))): string {
  const doc = element.ownerDocument;
  const { min, max, shown, key } = shownOf(root, opts);
  element.setAttribute("data-levels", `${min}-${max}`);
  if (opts.numbered) element.setAttribute("data-numbered", "");
  else element.removeAttribute("data-numbered");
  const nav = h(doc, "nav", { class: `selfp-toc-nav${opts.numbered ? " selfp-toc-numbered" : ""}`, "aria-label": opts.title || "Contents" });
  if (opts.title) nav.appendChild(h(doc, "p", { class: "selfp-toc-title" }, opts.title));
  if (shown.length) nav.appendChild(list(doc, shown, opts.numbered));
  else nav.appendChild(h(doc, "p", { class: "selfp-toc-empty" }, `No headings of level ${min === max ? min : `${min} to ${max}`} yet.`));
  element.replaceChildren(nav);
  return key;
}

/** The document a block is in: its page (`.self-doc`), an export's drawing box, else the root it was drawn from. */
function documentOf(element: Element, root: ParentNode): ParentNode {
  return element.closest(".self-doc, .self-export-render") ?? (root instanceof Element || root instanceof Document || root instanceof DocumentFragment ? root : element.ownerDocument);
}

const sources = new WeakMap<Element, TocOptions>();

/** `prepare` is `dom.ts`'s: it marks the block and makes sure the plugins' stylesheet is in the page. */
export function createTocClient(prepare: (element: Element, name: string) => unknown): ClientPlugin {
  return {
    name: "toc",
    hydrate(element, ctx) {
      prepare(element, "toc");
      const opts = sources.get(element) ?? parseToc(sourceOf(element));
      sources.set(element, opts);
      element.setAttribute("contenteditable", "false");
      const root = documentOf(element, ctx.root);
      let shown = drawContents(element, root, opts);
      // A static page (an export, a gallery) is drawn once.
      if (element.closest("[data-self-static]") || typeof MutationObserver === "undefined") return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const observer = new MutationObserver((records) => {
        if (!element.isConnected) {
          observer.disconnect();
          return;
        }
        // Its own drawing is not a change of the headings.
        if (records.every((r) => element.contains(r.target))) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          if (!element.isConnected) return;
          if (shownOf(root, opts).key !== shown) shown = drawContents(element, root, opts);
        }, 200);
      });
      observer.observe(root as Node, { childList: true, subtree: true, characterData: true });
      return () => {
        if (timer) clearTimeout(timer);
        observer.disconnect();
      };
    },
  };
}
