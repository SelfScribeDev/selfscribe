/**
 * xcolor for the `tikz` plugin (after NuaLatex's color.js): base colours, dvipsnames,
 * `\definecolor` and `\colorlet`, and mixes such as `blue!80!black`.
 *
 * A colour is kept as a mix of three things: a fixed RGB, the theme's text colour and the
 * theme's background. In the `auto` theme `black` is the text colour and `white` the
 * background, so a mix like `blue!20` (blue with white) stays readable on a dark page; the
 * CSS for such a colour is a `color-mix()` of `currentColor` and `--selfp-bg`.
 */

export type RGB = [number, number, number];

/** `rgb` is premultiplied by its weight `w`; `w + fg + bg` is 1. */
export interface Paint {
  rgb: RGB;
  w: number;
  fg: number;
  bg: number;
}

export interface DiagramTheme {
  /** Whether black and white become the theme's text and background colours. */
  remap: boolean;
  bg: string;
  fg: string;
  hues: Record<string, string>;
}

export interface ColorCtx {
  defs: Map<string, RGB | { expr: string }>;
  /** Black and white follow the page (CSS), not a fixed theme. */
  live: boolean;
  theme: DiagramTheme | null;
  /**
   * The page's text and background colours as read from the page, when they could be read.
   * With them, `live` colours come out as plain hex, lifted for contrast on a dark page.
   */
  page?: { fg: RGB; bg: RGB } | null;
}

/** How a colour is used: a line or text needs contrast, a fill (an area) does not. */
export type ColorUse = "line" | "fill";

/** xcolor's base colours, exactly as xcolor.sty defines them. */
export const BASE: Record<string, RGB> = {
  red: [1, 0, 0],
  green: [0, 1, 0],
  blue: [0, 0, 1],
  cyan: [0, 1, 1],
  magenta: [1, 0, 1],
  yellow: [1, 1, 0],
  black: [0, 0, 0],
  white: [1, 1, 1],
  gray: [0.5, 0.5, 0.5],
  darkgray: [0.25, 0.25, 0.25],
  lightgray: [0.75, 0.75, 0.75],
  brown: [0.75, 0.5, 0.25],
  lime: [0.75, 1, 0],
  olive: [0.5, 0.5, 0],
  orange: [1, 0.5, 0],
  pink: [1, 0.75, 0.75],
  purple: [0.75, 0, 0.25],
  teal: [0, 0.5, 0.5],
  violet: [0.5, 0, 0.5],
};

/** dvipsnames, as sRGB approximations of their CMYK definitions. */
const DVIPS: Record<string, string> = {
  Apricot: "FBB982", Aquamarine: "00B5BE", Bittersweet: "C04F17", Black: "221E1F", Blue: "2D2F92", BlueGreen: "00B3B8",
  BlueViolet: "473992", BrickRed: "B6321C", Brown: "792500", BurntOrange: "F7921D", CadetBlue: "74729A", CarnationPink: "F282B4",
  Cerulean: "00A2E3", CornflowerBlue: "41B0E4", Cyan: "00AEEF", Dandelion: "FDBC42", DarkOrchid: "A4538A", Emerald: "00A99D",
  ForestGreen: "009B55", Fuchsia: "8C368C", Goldenrod: "FFDF42", Gray: "949698", Green: "00A64F", GreenYellow: "DFE674",
  JungleGreen: "00A99A", Lavender: "F49EC4", LimeGreen: "8DC73E", Magenta: "EC008C", Mahogany: "A9341F", Maroon: "AF3235",
  Melon: "F89E7B", MidnightBlue: "006795", Mulberry: "A93C93", NavyBlue: "006EB8", OliveGreen: "3C8031", Orange: "F58137",
  OrangeRed: "ED135A", Orchid: "AF72B0", Peach: "F7965A", Periwinkle: "7977B8", PineGreen: "008B72", Plum: "92268F",
  ProcessBlue: "00B0F0", Purple: "99479B", RawSienna: "974006", Red: "ED1B23", RedOrange: "F26035", RedViolet: "A1246B",
  Rhodamine: "EF559F", RoyalBlue: "0071BC", RoyalPurple: "613F99", RubineRed: "ED017D", Salmon: "F69289", SeaGreen: "3FBC9D",
  Sepia: "671800", SkyBlue: "46C5DD", SpringGreen: "C6DC67", Tan: "DA9D76", TealBlue: "00AEB3", Thistle: "D883B7",
  Turquoise: "00B4CE", Violet: "58429B", VioletRed: "EF58A0", White: "FFFFFF", WildStrawberry: "EE2967", Yellow: "FFF200",
  YellowGreen: "98CC70", YellowOrange: "FAA21A",
};

export function hexToRgb(h: string): RGB | null {
  let s = h.replace(/^#/, "").trim();
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/i.test(s)) return null;
  return [parseInt(s.slice(0, 2), 16) / 255, parseInt(s.slice(2, 4), 16) / 255, parseInt(s.slice(4, 6), 16) / 255];
}

export function rgbHex(rgb: readonly number[]): string {
  return `#${rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** A colour from xcolor's model and spec (`\definecolor{c}{RGB}{10,20,30}`). */
export function fromModel(model: string, spec: string): RGB | null {
  const n = spec.split(/[\s,]+/).filter(Boolean).map(Number);
  const [a = 0, b = 0, c = 0, d = 0] = n;
  switch (model) {
    case "HTML":
      return hexToRgb(spec);
    case "rgb":
      return n.length >= 3 ? [a, b, c] : null;
    case "RGB":
      return n.length >= 3 ? [a / 255, b / 255, c / 255] : null;
    case "gray":
      return [a, a, a];
    case "cmyk":
      return [(1 - a) * (1 - d), (1 - b) * (1 - d), (1 - c) * (1 - d)];
    case "cmy":
      return [1 - a, 1 - b, 1 - c];
    default:
      return null;
  }
}

export function newColorCtx(theme: DiagramTheme | null, live: boolean): ColorCtx {
  const ctx: ColorCtx = { defs: new Map(), live, theme };
  for (const [k, v] of Object.entries(theme?.hues ?? {})) {
    const rgb = hexToRgb(v);
    if (rgb) ctx.defs.set(k, rgb);
  }
  return ctx;
}

/** Adds the `\definecolor` and `\colorlet` definitions found in `src`. */
export function scanColorDefs(src: string, ctx: ColorCtx): void {
  let m: RegExpExecArray | null;
  const re = /\\definecolor\s*\{([^}]+)\}\s*\{([^}]+)\}\s*\{([^}]+)\}/g;
  while ((m = re.exec(src))) {
    const rgb = fromModel((m[2] ?? "").trim(), (m[3] ?? "").trim());
    if (rgb) ctx.defs.set((m[1] ?? "").trim(), rgb);
  }
  const re2 = /\\colorlet\s*\{([^}]+)\}\s*\{([^}]+)\}/g;
  while ((m = re2.exec(src))) ctx.defs.set((m[1] ?? "").trim(), { expr: (m[2] ?? "").trim() });
}

const fixed = (rgb: RGB): Paint => ({ rgb: [...rgb], w: 1, fg: 0, bg: 0 });

function named(name: string, ctx: ColorCtx | undefined, depth: number): Paint | null {
  if (depth > 8) return null;
  const def = ctx?.defs.get(name);
  if (def) return Array.isArray(def) ? fixed(def) : parsePaint(def.expr, ctx, depth + 1);
  const th = ctx?.theme;
  if (ctx && (ctx.live || th?.remap)) {
    if (name === "black") return ctx.live ? { rgb: [0, 0, 0], w: 0, fg: 1, bg: 0 } : fixed(hexToRgb(th?.fg ?? "") ?? [0, 0, 0]);
    if (name === "white") return ctx.live ? { rgb: [0, 0, 0], w: 0, fg: 0, bg: 1 } : fixed(hexToRgb(th?.bg ?? "") ?? [1, 1, 1]);
  }
  const base = BASE[name];
  if (base) return fixed(base);
  const dv = DVIPS[name];
  if (dv) return fixed(hexToRgb(dv) ?? [0, 0, 0]);
  return null;
}

/** An xcolor expression (`blue!80!black`, `-red`, `{rgb,255:red,1;green,2;blue,3}`) as a paint. */
export function parsePaint(expr: string | undefined, ctx?: ColorCtx, depth = 0): Paint | null {
  if (expr === undefined) return null;
  let s = expr.trim();
  while (/^\{[\s\S]*\}$/.test(s)) s = s.slice(1, -1).trim();
  if (!s || s === "none") return null;
  let m = /^rgb\s*,\s*([\d.]+)\s*:\s*red\s*,\s*([\d.]+)\s*;\s*green\s*,\s*([\d.]+)\s*;\s*blue\s*,\s*([\d.]+)\s*$/i.exec(s);
  if (m) {
    const k = parseFloat(m[1] ?? "1") || 1;
    return fixed([Number(m[2]) / k, Number(m[3]) / k, Number(m[4]) / k]);
  }
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return fixed(hexToRgb(m[1] ?? "") ?? [0, 0, 0]);
  let neg = false;
  if (s[0] === "-") {
    neg = true;
    s = s.slice(1);
  }
  const parts = s.split("!").map((t) => t.trim());
  let cur = named(parts[0] ?? "", ctx, depth);
  if (!cur) return null;
  for (let i = 1; i < parts.length; i += 2) {
    const p = parseFloat(parts[i] ?? "");
    if (Number.isNaN(p)) return null;
    const next = parts[i + 1];
    const other = next !== undefined && next !== "" ? named(next, ctx, depth) : named("white", ctx, depth);
    if (!other) return null;
    const t = Math.max(0, Math.min(100, p)) / 100;
    const a: Paint = cur;
    cur = {
      rgb: [a.rgb[0] * t + other.rgb[0] * (1 - t), a.rgb[1] * t + other.rgb[1] * (1 - t), a.rgb[2] * t + other.rgb[2] * (1 - t)],
      w: a.w * t + other.w * (1 - t),
      fg: a.fg * t + other.fg * (1 - t),
      bg: a.bg * t + other.bg * (1 - t),
    };
  }
  if (neg) {
    // The complement of a theme colour has no CSS form: take black and white as they are.
    const rgb = plain(cur);
    cur = fixed([1 - rgb[0], 1 - rgb[1], 1 - rgb[2]]);
  }
  return cur;
}

/** The RGB of a paint, reading the theme's text colour as black and its background as white. */
function plain(p: Paint): RGB {
  return [p.rgb[0] + p.bg, p.rgb[1] + p.bg, p.rgb[2] + p.bg];
}

/** The 0..1 RGB of an expression, as TeX would print it (black is black). */
export function rgbOf(expr: string, ctx?: ColorCtx): RGB | null {
  const p = parsePaint(expr, ctx);
  return p ? plain(p) : null;
}

const pct = (v: number) => `${+(v * 100).toFixed(2)}%`;
const FG = "currentColor";
const BG = "var(--selfp-bg,Canvas)";

/** CSS for a paint: a hex colour, `currentColor`, the background, or a `color-mix()`. */
export function cssOf(p: Paint): string {
  const eps = 1e-6;
  const parts: [string, number][] = [];
  if (p.w > eps) parts.push([rgbHex(p.rgb.map((v) => v / p.w)), p.w]);
  if (p.fg > eps) parts.push([FG, p.fg]);
  if (p.bg > eps) parts.push([BG, p.bg]);
  const [a, b, c] = parts;
  if (!a) return FG;
  if (!b) return a[0];
  if (!c) return `color-mix(in srgb,${a[0]} ${pct(a[1] / (a[1] + b[1]))},${b[0]})`;
  return `color-mix(in srgb,${a[0]} ${pct(a[1])},color-mix(in srgb,${b[0]} ${pct(b[1] / (b[1] + c[1]))},${c[0]}))`;
}

/** CSS for an expression, or `fallback` when it is not a colour. */
export function css(expr: string | null | undefined, ctx: ColorCtx | undefined, fallback: string | null = null, use: ColorUse = "line"): string | null {
  if (expr === undefined || expr === null) return fallback;
  const p = parsePaint(expr, ctx);
  if (!p) return fallback;
  const page = ctx?.live ? ctx.page : null;
  if (!page) return cssOf(p);
  const rgb: RGB = [0, 1, 2].map((i) => (p.rgb[i] ?? 0) + page.fg[i]! * p.fg + page.bg[i]! * p.bg) as RGB;
  // A faint tint line (gray!40 for a grid) keeps the faintness it has on white paper.
  const faint = p.bg >= 0.5 ? contrast(plain(p), [1, 1, 1]) : Infinity;
  return rgbHex(forPage(rgb, page.bg, use, p.bg, faint));
}

// ------------------------------------------------------------------ contrast on dark pages

/** WCAG relative luminance of an sRGB colour (0..1 channels). */
export function luminance(rgb: readonly number[]): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(rgb[0] ?? 0) + 0.7152 * lin(rgb[1] ?? 0) + 0.0722 * lin(rgb[2] ?? 0);
}

/** WCAG contrast ratio of two colours (1 to 21). */
export function contrast(a: readonly number[], b: readonly number[]): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** sRGB → OKLCH ([L 0..1, C, h in radians]). */
function oklch(rgb: RGB): [number, number, number] {
  const [r, g, b] = rgb.map(toLin) as RGB;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

/** OKLCH → sRGB, clipped into the gamut. */
function fromOklch(L: number, C: number, h: number): RGB {
  const A = C * Math.cos(h);
  const B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return rgb.map((v) => Math.max(0, Math.min(1, toGamma(Math.max(0, v))))) as RGB;
}

/** A page is dark when its background is closer to black than to white. */
export const isDarkBg = (bg: readonly number[]) => luminance(bg) < 0.18;

/**
 * A colour made readable on the page, the way good dark modes do it. On a light page nothing
 * changes. On a dark page a line or text colour keeps its hue, its lightness is mirrored
 * (L' = 1 - L) when it is darker than middle grey, and it is lifted further until it has
 * 4.5:1 contrast with the background. A fill that is mostly background already (a tint such
 * as blue!15) stays as it is; a solid dark fill is lifted to 3:1, as marks such as dots are.
 * A faint line (a tint, such as a grid's gray!40) gets only the contrast it had on white.
 */
export function forPage(rgb: RGB, bg: RGB, use: ColorUse, bgShare = 0, onWhite = Infinity): RGB {
  if (!isDarkBg(bg)) return rgb;
  const target = Math.max(1.2, Math.min(use === "line" ? 4.5 : 3, onWhite));
  if (use === "fill" && bgShare >= 0.5) return rgb;
  if (contrast(rgb, bg) >= target) return rgb;
  let [L, C, h] = oklch(rgb);
  if (L < 0.5) L = 1 - L;
  let out = fromOklch(L, C, h);
  for (let i = 0; i < 60 && contrast(out, bg) < target; i++) {
    L = Math.min(1, L + 0.01);
    // Near white there is no room for colour: let the chroma go rather than the contrast.
    if (L > 0.9) C *= 0.9;
    out = fromOklch(L, C, h);
  }
  return out;
}

const NON_COLOR = new Set(["draw", "fill", "thick", "thin", "dashed", "dotted", "solid", "circle", "rectangle", "ellipse", "none", "text", "color"]);
/** Whether a bare option key is a colour (`\draw[red!50]`). */
export function isColorKey(k: string, ctx?: ColorCtx): boolean {
  if (!k || NON_COLOR.has(k) || /[=\s]/.test(k)) return false;
  return parsePaint(k, ctx) !== null;
}

/** NuaLatex's diagram themes, picked with the plugin's Theme setting. */
export const DIAGRAM_THEMES: Record<string, DiagramTheme> = {
  tex: { remap: false, bg: "#ffffff", fg: "#000000", hues: {} },
  dark: { remap: true, bg: "#16181d", fg: "#e8e8ea", hues: {} },
  mocha: { remap: true, bg: "#1e1e2e", fg: "#cdd6f4", hues: { blue: "#89b4fa", red: "#f38ba8", green: "#a6e3a1", orange: "#fab387", purple: "#cba6f7", teal: "#94e2d5", yellow: "#f9e2af", cyan: "#89dceb", magenta: "#f5c2e7", violet: "#b4befe", pink: "#f5c2e7", brown: "#eba0ac", gray: "#9399b2" } },
  nord: { remap: true, bg: "#2e3440", fg: "#eceff4", hues: { blue: "#81a1c1", red: "#bf616a", green: "#a3be8c", orange: "#d08770", purple: "#b48ead", teal: "#8fbcbb", yellow: "#ebcb8b", cyan: "#88c0d0" } },
  "solarized-light": { remap: true, bg: "#fdf6e3", fg: "#073642", hues: { blue: "#268bd2", red: "#dc322f", green: "#859900", orange: "#cb4b16", purple: "#6c71c4", teal: "#2aa198", yellow: "#b58900", magenta: "#d33682", cyan: "#2aa198" } },
  "solarized-dark": { remap: true, bg: "#002b36", fg: "#eee8d5", hues: { blue: "#268bd2", red: "#dc322f", green: "#859900", orange: "#cb4b16", purple: "#6c71c4", teal: "#2aa198", yellow: "#b58900", magenta: "#d33682", cyan: "#2aa198" } },
  blueprint: { remap: true, bg: "#0b3a6e", fg: "#e6f0ff", hues: { blue: "#9cc9ff", red: "#ffb4b4", green: "#b4ffcf", orange: "#ffd8a8", purple: "#e0c3ff", teal: "#a8fff0" } },
  mono: { remap: false, bg: "#ffffff", fg: "#000000", hues: { blue: "#404040", red: "#202020", green: "#555555", orange: "#606060", purple: "#303030", teal: "#4a4a4a", yellow: "#707070", cyan: "#505050", magenta: "#383838", violet: "#3a3a3a", pink: "#8a8a8a", brown: "#454545", lime: "#777777", olive: "#5a5a5a" } },
};
