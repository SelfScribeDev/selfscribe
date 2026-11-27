/**
 * TikZ text in, an SVG element out: the renderer on its own, with no block, no cards and no
 * stylesheet behind it, so a page that draws only TikZ loads only this. The `tikz` plugin
 * (`../tikz.ts`) puts its frame, notes and error cards around it.
 */

import { DIAGRAM_THEMES, newColorCtx, scanColorDefs, type RGB } from "./color.js";
import { buildScene } from "./geometry.js";
import { parseTikz } from "./parser.js";
import { familyOf, renderScene } from "./render.js";
import type { Measure } from "./text.js";

/** Text widths from a canvas, in em; undefined where there is no canvas (tests). */
export function canvasMeasure(doc: Document): Measure | undefined {
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = doc.createElement("canvas").getContext("2d");
  } catch {
    ctx = null;
  }
  if (!ctx || typeof ctx.measureText !== "function") return undefined;
  const c = ctx;
  const cache = new Map<string, number>();
  return (s, f) => {
    const font = `${f.shape === "n" ? "" : "italic "}${f.sc ? "small-caps " : ""}${f.series === "b" ? 700 : 400} 100px ${familyOf(f)}`;
    const key = `${font}|${s}`;
    let w = cache.get(key);
    if (w === undefined) {
      c.font = font;
      w = c.measureText(s).width / 100;
      if (cache.size > 4000) cache.clear();
      cache.set(key, w);
    }
    return w;
  };
}

/** True for an alpha that lets what is behind show through more than the colour itself (a tint, or nothing). */
function seeThrough(alpha: string | undefined): boolean {
  if (alpha === undefined) return false;
  const a = parseFloat(alpha) / (alpha.endsWith("%") ? 100 : 1);
  return a < 0.5;
}

/**
 * A computed CSS colour as 0..1 RGB: `rgb()`, `rgba()` or `color(srgb …)`. Null when it is
 * transparent or only a tint over what is behind it (a frame's faint wash is not the page's
 * colour).
 */
export function readCssColor(v: string): RGB | null {
  const t = v.trim().toLowerCase();
  let m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(t);
  if (m) {
    if (seeThrough(m[4])) return null;
    return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  }
  m = /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(t);
  if (m) {
    if (seeThrough(m[4])) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return [0, 2, 4].map((i) => parseInt((m?.[1] ?? "").slice(i, i + 2), 16) / 255) as RGB;
  return null;
}

/**
 * The text colour at `el` and the first opaque background behind it. When nothing opaque is
 * behind it (a virtualised preview hydrates blocks before they are in the page), the page's
 * colours are read instead: a `.self-page`, the `--doc-bg`/`--ed-bg` tokens, then the body.
 * A page that paints no background at all (the browser's own canvas shows) is taken as dark
 * when its text is light, and white otherwise.
 */
export function pageColors(el: Element): { fg: RGB; bg: RGB } | null {
  const doc = el.ownerDocument;
  const view = doc.defaultView;
  if (!view) return null;
  try {
    const style = (e: Element) => view.getComputedStyle(e);
    const walk = (from: Element | null, read: (e: Element) => RGB | null): RGB | null => {
      for (let e = from; e; e = e.parentElement) {
        const c = read(e);
        if (c) return c;
      }
      return null;
    };
    const fgOf = (e: Element) => readCssColor(style(e).color);
    const bgOf = (e: Element) => readCssColor(style(e).backgroundColor);
    const token = (name: string) => readCssColor(style(doc.documentElement).getPropertyValue(name));
    const page = doc.querySelector(".self-page");
    let fg = el.isConnected ? walk(el, fgOf) : null;
    let bg = el.isConnected ? walk(el, bgOf) : null;
    bg ??= (page && bgOf(page)) || token("--doc-bg") || token("--ed-bg") || (doc.body && bgOf(doc.body)) || bgOf(doc.documentElement);
    fg ??= (page && fgOf(page)) || token("--doc-fg") || (doc.body && fgOf(doc.body)) || fgOf(doc.documentElement);
    if (fg && !bg) bg = 0.2126 * fg[0] + 0.7152 * fg[1] + 0.0722 * fg[2] > 0.5 ? [0.07, 0.07, 0.07] : [1, 1, 1];
    return fg && bg ? { fg, bg } : null;
  } catch {
    return null;
  }
}

/** What {@link drawTikz} gives: the picture, or what is wrong with the text and on which line. */
export type TikzDrawn = { ok: true; svg: SVGElement; skipped: readonly { what: string; line: number }[] } | { ok: false; message: string; line: number };

/**
 * TikZ text in, an SVG element out. `theme` is one of the diagram themes, or `auto` (the
 * default): black and white become `page`'s text and background colours when they are given,
 * else stay as written.
 */
export function drawTikz(doc: Document, source: string, options: { theme?: string; page?: { fg: RGB; bg: RGB } | null } = {}): TikzDrawn {
  const theme = DIAGRAM_THEMES[options.theme ?? "auto"] ?? null;
  const parsed = parseTikz(source);
  if (!parsed.ok) return { ok: false, message: parsed.message, line: parsed.line };
  const colorCtx = newColorCtx(theme, theme === null);
  for (const d of parsed.pic.defs) scanColorDefs(d, colorCtx);
  if (!theme && options.page) colorCtx.page = options.page;
  try {
    const scene = buildScene(parsed.pic, { colorCtx, measure: canvasMeasure(doc) });
    if (scene.items.length === 0) return { ok: false, message: "Nothing to draw. Write \\draw, \\node or \\fill commands, each ending in ;.", line: 0 };
    return { ok: true, svg: renderScene(doc, scene, { colorCtx, label: "TikZ picture" }), skipped: parsed.pic.skipped };
  } catch (e) {
    return { ok: false, message: `Could not draw this picture: ${e instanceof Error ? e.message : String(e)}`, line: 0 };
  }
}

/** The diagram themes' own page and text colours, by name (none for `auto`). */
export function themeColors(name: string | undefined): { bg: string; fg: string } | null {
  const theme = DIAGRAM_THEMES[name ?? "auto"];
  return theme ? { bg: theme.bg, fg: theme.fg } : null;
}
