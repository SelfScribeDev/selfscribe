/**
 * Small DOM helpers shared by the client halves: element builders (text always goes in as
 * text, never as markup), the cards every plugin uses for loading, notices and errors, the
 * page's light/dark reading, and a watcher for theme changes.
 */

import { h, s, type Child } from "./el.js";
import { ensureStyles } from "./styles.js";

export { h, s, SVG_NS } from "./el.js";

/** Icons (24-unit viewBox, stroked), drawn after lucide's shapes. */
const ICONS: Record<string, string[]> = {
  alert: ["M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z", "M12 9v4", "M12 17h.01"],
  play: ["M6 3v18l15-9Z"],
  palette: ["M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z", "M13.5 6.5h.01", "M17.5 10.5h.01", "M6.5 12.5h.01", "M8.5 7.5h.01"],
  external: ["M15 3h6v6", "M10 14 21 3", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"],
  globe: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z", "M2 12h20", "M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z"],
  sigma: ["M18 7V4H6l6 8-6 8h12v-3"],
  monitor: ["M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z", "M8 21h8", "M12 17v4"],
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"],
  code: ["m16 18 6-6-6-6", "m8 6-6 6 6 6"],
  hand: ["M18 11V6a2 2 0 0 0-4 0v5", "M14 10V4a2 2 0 0 0-4 0v2", "M10 10.5V6a2 2 0 0 0-4 0v8", "M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"],
  "map-pin": ["M20 10c0 4.99-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 14.99 4 10a8 8 0 0 1 16 0", "M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"],
  route: ["M6 16a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z", "M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15", "M18 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"],
  pentagon: ["M3.5 8.7c-.7.5-1 1.4-.7 2.2l2.8 8.7c.3.8 1 1.4 1.9 1.4h9.1c.9 0 1.6-.6 1.9-1.4l2.8-8.7c.3-.8 0-1.7-.7-2.2l-7.4-5.3a2.1 2.1 0 0 0-2.4 0Z"],
  circle: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z"],
  fit: ["M15 3h6v6", "M9 21H3v-6", "M21 3l-7 7", "M3 21l7-7"],
  download: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m7 10 5 5 5-5", "M12 15V3"],
  upload: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m17 8-5-5-5 5", "M12 3v12"],
  plus: ["M5 12h14", "M12 5v14"],
  minus: ["M5 12h14"],
  search: ["M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14", "M20 20l-4.2-4.2"],
  pencil: ["M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5Z", "m15 5 4 4"],
};

export function icon(doc: Document, name: keyof typeof ICONS | string, cls = "selfp-icon"): SVGElement {
  const svg = s(doc, "svg", {
    class: cls,
    viewBox: "0 0 24 24",
    width: 16,
    height: 16,
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  });
  for (const d of ICONS[name] ?? []) svg.appendChild(s(doc, "path", { d }));
  return svg;
}

/** Marks `element` as hydrated by plugin `name` and makes sure the stylesheet is present. */
export function prepare(element: Element, name: string): Document {
  const doc = element.ownerDocument;
  ensureStyles(doc, element);
  element.classList.add("selfp", `selfp-${name}`);
  return doc;
}

// ------------------------------------------------------------------ rewritten blocks (D255)

/** The block `element` is in, when a rewrite rule turned it from the document's own notation. */
function rewrittenBlock(element: Element): Element | null {
  return element.closest("[data-self-rewrite]");
}

/** What the reader sees under a rewritten block where it could otherwise be changed by hand. */
export const REWRITTEN_NOTE = "Written in a notation of this document's own. Change it in the text.";

/**
 * The edit host a plugin may offer its own editing through (Edit, Draw, a vote, a tick).
 * None on a rewritten block: the plugin reads the rewritten text, not the words written, so a
 * change it made would land on the wrong text. There the block is marked with
 * `data-selfp-rewritten`, which shows {@link REWRITTEN_NOTE} under it.
 */
export function editsFor<E>(element: Element, ctx: { edits?: E } | undefined): E | undefined {
  const edits = ctx?.edits;
  if (!edits) return undefined;
  if (rewrittenBlock(element)) {
    element.setAttribute("data-selfp-rewritten", "");
    element.setAttribute("aria-description", REWRITTEN_NOTE);
    return undefined;
  }
  return edits;
}

/**
 * The line to name in a problem about line `line` (1-based) of a block's text. In a rewritten
 * block it is the line the person wrote, read from the engine's line map (`data-self-rewrite`:
 * for each line of the text, the body line it came from; 0 for a line the notation adds).
 */
export function lineLabel(element: Element, line: number): string {
  const map = rewrittenBlock(element)?.getAttribute("data-self-rewrite");
  if (map === null || map === undefined) return `Line ${line}`;
  const from = Number(map.trim().split(/\s+/)[line - 1]);
  if (!Number.isInteger(from)) return `Line ${line}`;
  return from > 0 ? `Line ${from} as written` : "A line your notation adds";
}

/** A source listing with line numbers; `bad` (1-based) is highlighted. */
export function sourceBlock(doc: Document, source: string, bad?: number): HTMLElement {
  const code = h(doc, "code");
  const lines = source.replace(/\s+$/, "").split(/\r?\n/);
  lines.forEach((line, i) => {
    const row = h(doc, "span", { class: i + 1 === bad ? "selfp-line selfp-line-bad" : "selfp-line" }, line === "" ? " " : line);
    code.appendChild(row);
  });
  return h(doc, "pre", { class: "selfp-source", translate: "no" }, code);
}

export interface CardOptions {
  tone: "error" | "info" | "loading";
  icon?: string;
  title: string;
  message?: string | Node;
  source?: string;
  badLine?: number;
  actions?: Node[];
}

/** A card: a loading state, a notice or an error, with the source below. */
export function card(doc: Document, o: CardOptions): HTMLElement {
  const head = h(doc, "div", { class: "selfp-card-head" });
  if (o.tone === "loading") head.appendChild(h(doc, "span", { class: "selfp-spinner", "aria-hidden": "true" }));
  else head.appendChild(icon(doc, o.icon ?? (o.tone === "error" ? "alert" : "code")));
  head.appendChild(h(doc, "span", { class: "selfp-card-title" }, o.title));
  const body: Child[] = [head];
  if (o.message !== undefined) {
    body.push(typeof o.message === "string" ? h(doc, "div", { class: "selfp-card-msg" }, o.message) : o.message);
  }
  if (o.actions && o.actions.length > 0) body.push(h(doc, "div", { class: "selfp-card-actions" }, ...o.actions));
  if (o.source !== undefined && o.source.trim() !== "") body.push(sourceBlock(doc, o.source, o.badLine));
  return h(
    doc,
    "div",
    { class: `selfp-card selfp-card-${o.tone}`, role: o.tone === "error" ? "alert" : o.tone === "loading" ? "status" : "note" },
    ...body,
  );
}

/** The error card for plugin `title`, keeping the source visible. */
export function errorCard(doc: Document, title: string, message: string, source?: string, badLine?: number): HTMLElement {
  return card(doc, { tone: "error", title, message, source, badLine });
}

// ------------------------------------------------------------------ colours and themes

/** `[r, g, b]` (0..255) of a CSS colour written as hex or `rgb()`; `null` otherwise. */
export function parseColor(value: string): [number, number, number] | null {
  const v = value.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    const hex = m[1] ?? "";
    if (hex.length === 3 || hex.length === 4) {
      return [0, 1, 2].map((i) => parseInt((hex[i] ?? "0") + (hex[i] ?? "0"), 16)) as [number, number, number];
    }
    if (hex.length === 6 || hex.length === 8) {
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
    }
    return null;
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(v);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

export function toHex(rgb: readonly number[]): string {
  return `#${rgb.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0")).join("")}`;
}

/** `a` mixed with `b`: `t` = 1 is all `a`. */
export function mix(a: string, b: string, t: number): string {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return a;
  return toHex(x.map((c, i) => c * t + (y[i] ?? 0) * (1 - t)));
}

export function luminance(color: string): number | null {
  const c = parseColor(color);
  if (!c) return null;
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function computed(el: Element): CSSStyleDeclaration | null {
  const view = el.ownerDocument.defaultView;
  try {
    return view ? view.getComputedStyle(el) : null;
  } catch {
    return null;
  }
}

/** A custom property's value on `el` (resolved by the browser), or `fallback`. */
export function token(el: Element, name: string, fallback: string): string {
  const v = computed(el)?.getPropertyValue(name).trim() ?? "";
  return v === "" ? fallback : v;
}

/** True when the page around `el` is dark: its text colour is light. */
export function isDark(el: Element): boolean {
  const style = computed(el);
  const color = style?.color ?? "";
  const lum = luminance(color);
  if (lum !== null && color !== "") return lum > 0.4;
  const scheme = style?.getPropertyValue("color-scheme") ?? "";
  if (/dark/.test(scheme) && !/light/.test(scheme)) return true;
  return false;
}

const themeListeners = new Set<() => void>();
const watchedDocs = new WeakSet<Document>();
let pending: ReturnType<typeof setTimeout> | undefined;

function fire(): void {
  if (pending !== undefined) clearTimeout(pending);
  pending = setTimeout(() => {
    pending = undefined;
    for (const fn of [...themeListeners]) {
      try {
        fn();
      } catch {
        // one listener must not stop the others
      }
    }
  }, 60);
}

/**
 * Calls `fn` (debounced) when the page's theme may have changed: attributes of `<html>` or
 * `<body>` (`data-theme`, `class`, `style`) or the system colour scheme. Returns a remover.
 */
export function onThemeChange(doc: Document, fn: () => void): () => void {
  themeListeners.add(fn);
  if (!watchedDocs.has(doc)) {
    watchedDocs.add(doc);
    const view = doc.defaultView as (Window & typeof globalThis) | null;
    const MO = view?.MutationObserver;
    if (MO) {
      const mo = new MO(fire);
      const opts = { attributes: true, attributeFilter: ["data-theme", "class", "style"] };
      mo.observe(doc.documentElement, opts);
      if (doc.body) mo.observe(doc.body, opts);
    }
    try {
      view?.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", fire);
    } catch {
      // no matchMedia (tests)
    }
  }
  return () => themeListeners.delete(fn);
}

/**
 * The width `el` is laid out at, in CSS pixels, or 0 when it has none. Not its size on screen:
 * a page drawn small (a card's picture, a zoomed view) is scaled with a transform, and a
 * renderer sized to the screen width would draw its notes and labels too large for the page.
 */
export function layoutWidth(el: Element): number {
  const w = (el as HTMLElement).offsetWidth;
  if (typeof w === "number" && w > 0) return w;
  return el.getBoundingClientRect?.().width || 0;
}

/**
 * Calls `fn` once, when `el` is first in the page (never if it already is). A block drawn
 * before the host puts it in the page cannot read the page's colours yet: it draws again then.
 */
export function whenConnected(el: Element, fn: () => void): () => void {
  if (el.isConnected) return () => undefined;
  const view = el.ownerDocument.defaultView;
  const IO = view?.IntersectionObserver;
  if (IO) {
    const io = new IO(() => {
      if (!el.isConnected) return;
      io.disconnect();
      fn();
    });
    io.observe(el);
    return () => io.disconnect();
  }
  // No IntersectionObserver: look again on the next few frames.
  let tries = 0;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    if (el.isConnected) fn();
    else if (tries++ < 120) view?.requestAnimationFrame?.(tick);
  };
  view?.requestAnimationFrame?.(tick);
  return () => {
    stopped = true;
  };
}

/** Keeps `data-selfp-scheme="dark|light"` on elements with class `selfp-scheme`, for CSS. */
export function trackScheme(el: HTMLElement): void {
  const doc = el.ownerDocument;
  el.classList.add("selfp-scheme");
  el.setAttribute("data-selfp-scheme", isDark(el) ? "dark" : "light");
  if (schemeDocs.has(doc)) return;
  schemeDocs.add(doc);
  onThemeChange(doc, () => {
    for (const e of Array.from(doc.querySelectorAll<HTMLElement>(".selfp-scheme"))) {
      e.setAttribute("data-selfp-scheme", isDark(e) ? "dark" : "light");
    }
  });
}
const schemeDocs = new WeakSet<Document>();

/** First family of a CSS `font-family` list, unquoted (for renderers that take one name). */
export function firstFamily(list: string, fallback: string): string {
  const first = list.split(",")[0]?.trim().replace(/^['"]|['"]$/g, "") ?? "";
  return first === "" || /[;\n#[\]]/.test(first) ? fallback : first;
}

/** The text a plugin element was given by the engine (verbatim content). */
export function sourceOf(element: Element): string {
  return element.textContent ?? "";
}
