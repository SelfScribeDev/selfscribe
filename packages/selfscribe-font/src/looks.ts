// How a rule's text looks as letters: its element's own look, its classes and its style, as a
// colour, a background, a cut and a size. What a letter cannot show (padding, columns, shadows)
// is left out.

import { colour, readsOn, splitTop, type ColourScope, type Rgba, type Shades } from './colour.js';

/** What stands in the place of a mark. */
export type Drawing = 'bullet' | 'box' | 'ticked' | 'rule' | 'bar' | 'edge';

export interface Look {
  /** Null: the colour of the text around the font. */
  fg: Shades | null;
  bg: Shades | null;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  caps: boolean;
  /** Size against the text around it. */
  scale: number;
  /** How far it is lifted, in ems of the text around it. */
  raise: number;
  /** The size and lift of the text the background was given to: small print in a bubble keeps the bubble's height. */
  ground: readonly [scale: number, raise: number];
  /** Not drawn, and no width. */
  gone: boolean;
}

export const PLAIN: Look = { fg: null, bg: null, bold: false, italic: false, underline: false, strike: false, caps: false, scale: 1, raise: 0, ground: [1, 0], gone: false };

/** The page a font is made for, when a colour has to be mixed with the text's own. */
const INK: Shades = [
  { r: 0x1f, g: 0x23, b: 0x28, a: 1 },
  { r: 0xe3, g: 0xe6, b: 0xeb, a: 1 },
];

/** What the rules say, as the engine reports them. */
export interface Styles {
  palette?: readonly { name: string; value: string; dark: string | null }[] | undefined;
  classes?: readonly { name: string; selector?: string; style: readonly string[] }[] | undefined;
}

const same = (css: string): readonly [string, string] => [css, css];

/** Elements that look like something with no style of their own (templates/styles.css). */
const ELEMENTS: Record<string, { set?: Partial<Look>; fg?: readonly [string, string]; bg?: readonly [string, string] }> = {
  h1: { set: { bold: true, scale: 1.4 } },
  h2: { set: { bold: true, scale: 1.22 } },
  h3: { set: { bold: true, scale: 1.1 } },
  h4: { set: { bold: true } },
  h5: { set: { bold: true } },
  h6: { set: { bold: true } },
  strong: { set: { bold: true } },
  b: { set: { bold: true } },
  th: { set: { bold: true } },
  dt: { set: { bold: true } },
  em: { set: { italic: true } },
  i: { set: { italic: true } },
  cite: { set: { italic: true } },
  dfn: { set: { italic: true } },
  del: { set: { strike: true }, fg: ['color-mix(in srgb, currentColor 60%, transparent)', 'color-mix(in srgb, currentColor 60%, transparent)'] },
  s: { set: { strike: true } },
  ins: { set: { underline: true } },
  u: { set: { underline: true } },
  a: { set: { underline: true }, fg: ['#0b5cc7', '#7cb7ff'] },
  mark: { bg: ['#fff0a6', '#56461a'] },
  code: { bg: same('rgba(127, 127, 127, 0.16)') },
  kbd: { bg: same('rgba(127, 127, 127, 0.22)'), set: { bold: true } },
  samp: { bg: same('rgba(127, 127, 127, 0.16)') },
  small: { set: { scale: 0.85 } },
  sup: { set: { scale: 0.7, raise: 0.35 } },
  footref: { set: { scale: 0.7, raise: 0.35 }, fg: ['#0b5cc7', '#7cb7ff'] },
  sub: { set: { scale: 0.7, raise: -0.15 } },
  footnote: { set: { scale: 0.85 } },
  math: { set: { italic: true } },
};

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** A size in ems of its surroundings, or null. */
function ems(value: string): number | null {
  const m = /^(-?[\d.]+)(em|rem|%|px|pt)?$/.exec(value.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  return m[2] === '%' ? n / 100 : m[2] === 'px' ? n / 16 : m[2] === 'pt' ? n / 12 : n;
}

export class Looks {
  private readonly palette = new Map<string, { value: string; dark: string | null }>();

  constructor(private readonly styles: Styles) {
    for (const p of styles.palette ?? []) this.palette.set(p.name, p);
  }

  private scope(own: ReadonlyMap<string, string>, dark: boolean, current: Rgba): ColourScope {
    return {
      current,
      variable: (name) => {
        const mine = own.get(name);
        if (mine !== undefined) return mine;
        const p = this.palette.get(name);
        if (p) return dark && p.dark ? p.dark : p.value;
        if (!name.startsWith('on-')) return undefined;
        const base = this.palette.get(name.slice(3));
        const c = base && colour(dark && base.dark ? base.dark : base.value, dark, this.scope(own, dark, current));
        return c ? `rgb(${readsOn(c).r} ${readsOn(c).g} ${readsOn(c).b})` : undefined;
      },
    };
  }

  /** One value on a light and a dark page. */
  private shades(css: readonly [string, string], own: ReadonlyMap<string, string>, around: Shades | null): Shades | null {
    const ink = around ?? INK;
    const light = colour(css[0], false, this.scope(own, false, ink[0]));
    const dark = colour(css[1], true, this.scope(own, true, ink[1]));
    return light && dark ? [light, dark] : null;
  }

  /** `around` with an element, its classes and its own declarations on top. */
  apply(around: Look, target: string, classes: readonly string[], decls: readonly string[], extra: readonly string[] = []): Look {
    const look: Look = { ...around, raise: 0 };
    const el = Object.hasOwn(ELEMENTS, target) ? ELEMENTS[target] : undefined;
    let scale = 1;
    if (el) {
      if (el.set) {
        const { scale: s, ...rest } = el.set;
        Object.assign(look, rest);
        scale = s ?? 1;
      }
      if (el.fg) look.fg = this.shades(el.fg, new Map(), around.fg);
      if (el.bg) look.bg = this.shades(el.bg, new Map(), around.fg);
    }
    const all = [...classes.flatMap((name) => (this.styles.classes ?? []).filter((c) => c.name === name && !c.selector).flatMap((c) => c.style)), ...extra, ...decls];
    const own = new Map<string, string>();
    const said = new Map<string, string>();
    for (const d of all) {
      const at = d.indexOf(':');
      if (at < 0) continue;
      const key = d.slice(0, at).trim().toLowerCase();
      const value = d.slice(at + 1).replace(/!important/i, '').trim();
      if (key.startsWith('--')) own.set(key.slice(2), value);
      else if (key === 'font') {
        // `700 0.75em/1.3 family`: the weight, the slant and the size are what letters show.
        for (const w of splitTop(value, ' ').slice(0, 4)) {
          if (/^(bold|bolder|[1-9]00)$/.test(w)) said.set('font-weight', w);
          else if (w === 'italic' || w === 'oblique') said.set('font-style', w);
          else if (/^[\d.]+(em|rem|%|px|pt)(\/.*)?$/.test(w)) said.set('font-size', w.replace(/\/.*/, ''));
        }
      }
      else {
        // The later one wins, and `background` and its longhand are one thing here.
        const name = key === 'background-color' ? 'background' : key;
        said.delete(name);
        said.set(name, value);
      }
    }
    const both = (v: string): readonly [string, string] => [v, v];
    const get = (k: string): string | undefined => said.get(k);

    const fg = get('color');
    if (fg && fg !== 'inherit') look.fg = this.shades(both(fg), own, around.fg) ?? look.fg;
    const bg = get('background');
    if (bg) {
      const c = bg === 'none' ? null : this.shades(both(bg), own, look.fg);
      look.bg = c && (c[0].a > 0 || c[1].a > 0) ? c : bg === 'none' ? around.bg : look.bg;
    }
    const weight = get('font-weight');
    if (weight) look.bold = weight === 'bold' || weight === 'bolder' || Number(weight) >= 550;
    const slant = get('font-style');
    if (slant) look.italic = slant !== 'normal';
    const line = get('text-decoration') ?? get('text-decoration-line');
    if (line) {
      look.underline = line.includes('underline');
      look.strike = line.includes('line-through');
    }
    const caps = get('text-transform');
    if (caps) look.caps = caps === 'uppercase';
    if (/small-caps/.test(get('font-variant') ?? '')) look.caps = true;
    const size = ems(get('font-size') ?? '');
    if (size !== null) scale = size;
    const lift = ems(get('vertical-align') ?? '');
    if (lift !== null) look.raise = lift;
    else if (get('vertical-align') === 'super') look.raise = 0.35;
    else if (get('position') === 'relative' && get('top')) look.raise = -(ems(get('top') as string) ?? 0);
    look.raise = clamp(look.raise * scale, -0.4, 1.2);
    look.scale = clamp(around.scale * scale, 0.65, 1.6);
    if (look.bg !== around.bg) look.ground = [look.scale, look.raise];
    if (get('display') === 'none') look.gone = true;
    const fade = Number(get('opacity') ?? 1);
    if (Number.isFinite(fade) && fade < 1) look.fg = this.faded(look.fg, clamp(fade, 0.25, 1));
    return look;
  }

  private faded(fg: Shades | null, by: number): Shades {
    const [a, b] = fg ?? INK;
    return [
      { ...a, a: a.a * by },
      { ...b, a: b.a * by },
    ];
  }

  /** The look of the marks themselves: quiet, on the same background. */
  mark(content: Look): Look {
    return { ...content, fg: this.faded(content.fg, 0.42), underline: false, strike: false, italic: false };
  }

  /**
   * The look of a mark that is a word (`Ana:`, `NOTE`): what the page writes before the text in
   * its place, when a class says so (`class msg::before { … }`), else quiet but readable.
   */
  name(content: Look, classes: readonly string[], decls: readonly string[]): Look {
    const before = (this.styles.classes ?? []).filter((c) => classes.includes(c.name) && c.selector?.trim() === '::before').flatMap((c) => c.style);
    if (!before.some((d) => /^\s*color\s*:/.test(d))) return { ...this.mark(content), fg: this.faded(content.fg, 0.62) };
    const own = decls.filter((d) => d.trim().startsWith('--'));
    const said = before.filter((d) => /^\s*(color|font-weight|font-style|text-transform)\s*:/.test(d));
    return { ...this.apply(content, '', [], said, own), scale: content.scale, raise: content.raise, underline: false, strike: false };
  }

  /** The look of a part that only feeds an attribute (a link's address). */
  aside(content: Look): Look {
    return { ...this.mark(content), bold: false, bg: null };
  }
}
