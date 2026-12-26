// The colours of a rules block as numbers: what the engine writes for style words and palettes
// (hex, names, rgb(), color-mix(), light-dark(), var()), worked out without a browser.

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** A colour on light pages and on dark ones. */
export type Shades = readonly [light: Rgba, dark: Rgba];

const rgb = (r: number, g: number, b: number, a = 1): Rgba => ({ r, g, b, a });

// CSS names, six hex digits each.
const NAMES: Record<string, string> = Object.fromEntries(
  `aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ffe4c4 black 000000
blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00
chocolate d2691e coral ff7f50 cornflowerblue 6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b
darkcyan 008b8b darkgoldenrod b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b
darkmagenta 8b008b darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a
darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1
darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff
firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ffd700
goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4
indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00
lemonchiffon fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3
lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa
lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32
linen faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3
mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc
mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead
navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid da70d6
palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9
peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f
royalblue 4169e1 saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d
silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f
steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ee82ee wheat f5deb3
white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32`
    .split(/\s+/)
    .reduce<[string, string][]>((all, w, i, list) => (i % 2 ? all : [...all, [w, list[i + 1] as string]]), []),
);

function hex(text: string): Rgba | null {
  let h = text;
  if (!/^[0-9a-f]+$/i.test(h)) return null;
  if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('');
  if (h.length !== 6 && h.length !== 8) return null;
  const n = (i: number): number => Number.parseInt(h.slice(i, i + 2), 16);
  return rgb(n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1);
}

/** Splits on `sep` outside brackets. */
export function splitTop(text: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === sep && depth === 0) {
      out.push(text.slice(from, i));
      from = i + 1;
    }
  }
  out.push(text.slice(from));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Relative luminance (WCAG). */
export function luminance(c: Rgba): number {
  const f = (v: number): number => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

/** Near-black or white, whichever reads better on `c`. */
export function readsOn(c: Rgba): Rgba {
  const l = luminance(c) + 0.05;
  return l / 0.059 >= 1.05 / l ? rgb(0x16, 0x18, 0x1d) : rgb(255, 255, 255);
}

export interface ColourScope {
  /** `var(--name)` as written, or undefined. */
  variable(name: string): string | undefined;
  /** What `currentColor` stands for, on the page being worked out. */
  current: Rgba;
}

function hue(h: number, s: number, l: number, a: number): Rgba {
  const f = (n: number): number => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return rgb(f(0), f(8), f(4), a);
}

/** The value of a CSS colour on a light or a dark page; null when it is not one we know. */
export function colour(text: string, dark: boolean, scope: ColourScope, depth = 0): Rgba | null {
  const t = text.trim();
  if (depth > 12 || !t) return null;
  if (t.startsWith('#')) return hex(t.slice(1));
  const lower = t.toLowerCase();
  if (lower === 'transparent') return rgb(0, 0, 0, 0);
  if (lower === 'currentcolor') return scope.current;
  const named = Object.hasOwn(NAMES, lower) ? NAMES[lower] : undefined;
  if (named) return hex(named);
  const m = /^([a-z-]+)\((.*)\)$/is.exec(t);
  if (!m) return null;
  const fn = (m[1] as string).toLowerCase();
  const inner = m[2] as string;
  const args = splitTop(inner, ',');
  const again = (s: string | undefined): Rgba | null => (s === undefined ? null : colour(s, dark, scope, depth + 1));
  if (fn === 'var') {
    const value = scope.variable((args[0] ?? '').replace(/^--/, ''));
    return (value === undefined ? null : again(value)) ?? again(args[1]);
  }
  if (fn === 'light-dark') return again(args[dark ? 1 : 0]);
  if (fn === 'color-mix') {
    const part = (s: string | undefined): { c: Rgba | null; p: number | null } => {
      const words = splitTop(s ?? '', ' ');
      const at = words.findIndex((w) => /^[\d.]+%$/.test(w));
      const p = at < 0 ? null : Number.parseFloat(words[at] as string) / 100;
      return { c: again(words.filter((_w, i) => i !== at).join(' ')), p };
    };
    const a = part(args[1]);
    const b = part(args[2]);
    if (!a.c || !b.c) return null;
    const pa = a.p ?? (b.p === null ? 0.5 : 1 - b.p);
    const pb = b.p ?? 1 - pa;
    const total = pa + pb || 1;
    const wa = pa / total;
    const alpha = a.c.a * wa + b.c.a * (1 - wa);
    if (alpha === 0) return rgb(0, 0, 0, 0);
    const mix = (x: number, y: number): number => (x * (a.c as Rgba).a * wa + y * (b.c as Rgba).a * (1 - wa)) / alpha;
    return rgb(mix(a.c.r, b.c.r), mix(a.c.g, b.c.g), mix(a.c.b, b.c.b), alpha * Math.min(1, total));
  }
  if (/^(rgb|hsl)a?$/.test(fn)) {
    const v = inner.split(/[\s,/]+/).filter(Boolean);
    const num = (s: string | undefined, whole: number): number => (s === undefined ? whole : s.endsWith('%') ? (Number.parseFloat(s) / 100) * whole : Number.parseFloat(s));
    const alpha = num(v[3], 1);
    const c = fn.startsWith('rgb') ? rgb(num(v[0], 255), num(v[1], 255), num(v[2], 255), alpha) : hue(Number.parseFloat(v[0] ?? '0'), num(v[1], 1), num(v[2], 1), alpha);
    return Object.values(c).every(Number.isFinite) ? c : null;
  }
  // A gradient is its first colour: a letter has one.
  if (/gradient$/.test(fn)) {
    for (const a of args) {
      const c = again(splitTop(a, ' ')[0]);
      if (c) return c;
    }
  }
  return null;
}
