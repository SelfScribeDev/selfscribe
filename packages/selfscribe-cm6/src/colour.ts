// Colour arithmetic for the rules block's colour picker (D129): parse what the browser
// understands, move between RGB and HSV for the picker's square, write hex back, and suggest
// a dark-page shade of a colour by keeping its hue and lifting its lightness in OKLCH.
// Pure functions except `parseColour`, which asks the browser's own parser.

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0 to 1. */
  a: number;
}

export interface Hsva {
  /** 0 to 360. */
  h: number;
  /** 0 to 1. */
  s: number;
  v: number;
  a: number;
}

const clamp = (x: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, x));

/** `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`. */
export function parseHex(text: string): Rgba | null {
  const m = /^#([0-9a-f]{3,8})$/i.exec(text.trim());
  if (!m) return null;
  let h = m[1] as string;
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
  if (h.length !== 6 && h.length !== 8) return null;
  const n = (i: number): number => Number.parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

let probe: CanvasRenderingContext2D | null | undefined;

/** Any CSS colour the browser knows, as RGBA; null when it is not one (or there is no DOM). */
export function parseColour(text: string): Rgba | null {
  const hex = parseHex(text);
  if (hex) return hex;
  if (probe === undefined) {
    try {
      probe = globalThis.document?.createElement('canvas').getContext('2d') ?? null;
    } catch {
      probe = null;
    }
  }
  if (!probe) return null;
  // Two different starting colours: a value the parser refuses leaves each unchanged.
  probe.fillStyle = '#010203';
  probe.fillStyle = text;
  const first = String(probe.fillStyle);
  probe.fillStyle = '#030201';
  probe.fillStyle = text;
  if (String(probe.fillStyle) !== first) return null;
  const hexOut = parseHex(first);
  if (hexOut) return hexOut;
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(first);
  return m ? { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) } : null;
}

const hex2 = (n: number): string => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0');

/** `#rrggbb`, or `#rrggbbaa` when not opaque. */
export function toHexString(c: Rgba): string {
  const base = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return c.a >= 0.999 ? base : `${base}${hex2(c.a * 255)}`;
}

export function rgbToHsv(c: Rgba): Hsva {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max, a: c.a };
}

export function hsvToRgb(c: Hsva): Rgba {
  const h = (((c.h % 360) + 360) % 360) / 60;
  const x = c.v * c.s;
  const y = x * (1 - Math.abs((h % 2) - 1));
  const [r, g, b] = h < 1 ? [x, y, 0] : h < 2 ? [y, x, 0] : h < 3 ? [0, x, y] : h < 4 ? [0, y, x] : h < 5 ? [y, 0, x] : [x, 0, y];
  const m = c.v - x;
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255, a: c.a };
}

// sRGB <-> OKLab (Björn Ottosson's matrices).
const toLinear = (u: number): number => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const fromLinear = (u: number): number => (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055);

export function toOklch(c: Rgba): { l: number; c: number; h: number } {
  const r = toLinear(c.r / 255);
  const g = toLinear(c.g / 255);
  const b = toLinear(c.b / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: (Math.atan2(B, A) * 180) / Math.PI };
}

export function fromOklch(o: { l: number; c: number; h: number }, alpha = 1): Rgba {
  const A = o.c * Math.cos((o.h * Math.PI) / 180);
  const B = o.c * Math.sin((o.h * Math.PI) / 180);
  const l = (o.l + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (o.l - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (o.l - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return { r: clamp(fromLinear(r)) * 255, g: clamp(fromLinear(g)) * 255, b: clamp(fromLinear(b)) * 255, a: alpha };
}

/**
 * The same colour for a dark page: its hue kept; an ink (anything but a pale tint) lifted to a
 * light shade that reads on a dark page, a pale tint or paper turned deep; its chroma eased a
 * little so a bright colour does not glare. Hex out.
 */
export function suggestDark(colour: string): string | null {
  const c = parseColour(colour);
  if (!c) return null;
  const o = toOklch(c);
  const l = o.l < 0.68 ? clamp(0.62 + (0.68 - o.l) * 0.45, 0.72, 0.9) : clamp(1.12 - o.l, 0.2, 0.42);
  return toHexString(fromOklch({ l, c: o.c * 0.9, h: o.h }, c.a));
}

/** A short everyday name for a colour's hue family (`red`, `teal`, `grey`…), for naming palette entries. */
export function hueName(colour: string): string {
  const c = parseColour(colour);
  if (!c) return 'colour';
  const o = toOklch(c);
  if (o.c < 0.03) return o.l > 0.85 ? 'paper' : o.l < 0.25 ? 'ink' : 'grey';
  const h = (o.h + 360) % 360;
  // Hue bands in OKLCH degrees (red sits near 29, green near 142, blue near 264).
  const names: [number, string][] = [
    [12, 'pink'],
    [42, 'red'],
    [68, 'orange'],
    [92, 'amber'],
    [112, 'yellow'],
    [132, 'lime'],
    [165, 'green'],
    [195, 'teal'],
    [228, 'cyan'],
    [272, 'blue'],
    [302, 'violet'],
    [332, 'purple'],
    [360, 'pink'],
  ];
  return names.find(([limit]) => h < limit)?.[1] ?? 'colour';
}
