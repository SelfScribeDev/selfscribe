// Drawn text under a finger. A bar is dragged, a star tapped, a switch flipped: what changes is
// the text, and the font draws the new text. Nothing here touches a page; it says what the text
// becomes, for whoever holds it (the app writes it into the document, the site into its box).

/** Where a pointer is on a drawing: on the letters `holds` names. */
export interface Touch {
  /** How far across those letters, 0 to 1, and how far up. */
  x: number;
  y: number;
  /** Their width over their height. */
  ratio: number;
  /** The letter of the text under it (0 for the first). */
  at: number;
}

/** What a drawing does with a pointer: `press` changes it once, `slide` follows it, `lift` follows it up and down. */
export type Play = 'press' | 'slide' | 'lift';

const PLAYS: Record<string, Play> = {
  bar: 'slide',
  slider: 'slide',
  pie: 'slide',
  ring: 'slide',
  stars: 'slide',
  dots: 'slide',
  hours: 'slide',
  bars: 'lift',
  line: 'lift',
  heat: 'lift',
  tick: 'press',
  switch: 'press',
  track: 'press',
  tabs: 'press',
  beats: 'press',
  knit: 'press',
  dice: 'press',
  tally: 'press',
};

/** How the drawing `name` is played with, if it is. */
export const playOf = (name: string): Play | null => (Object.hasOwn(PLAYS, name) ? (PLAYS[name] as Play) : null);

/** What is drawn in a sentence (`Rent 7/10 paid`): the rest of the text is only text. */
const SHARE = /\d+(?:\.\d+)?\s*%|\d+(?:\.\d+)?(?:\s*\/\s*|\s+of\s+)\d+|\[?(?:[#=█■▓*★✦]+>?[-._░□▒·☆]*|[-._░□▒·☆]{2,})\]?/g;
const COUNT = /\d+(?:\.\d+)?\s*\/\s*\d+|[*★✦]+[-.☆·]*|[-.☆·]{2,}|\d+/g;
const TIMES = /\d{1,2}(?::\d\d)?(?:\s*[ap]m)?\s*(?:-|–|to)\s*\d{1,2}(?::\d\d)?(?:\s*[ap]m)?/gi;
const FLIP = /\[[ xX]\]|[✓✗]|(?<![\p{L}\p{N}])(?:on|off|yes|no|true|false|done|todo)(?![\p{L}\p{N}])/giu;
const TOKENS: Record<string, RegExp> = { bar: SHARE, slider: SHARE, pie: SHARE, ring: SHARE, stars: COUNT, dots: COUNT, hours: TIMES, switch: FLIP };

/** Drawings that follow the last letter of a number, inside that letter's width. */
const AFTER = new Set(['bar', 'slider', 'pie', 'ring', 'hours']);

function near(all: Iterable<RegExpMatchArray>, at: number): RegExpMatchArray | null {
  const off = (m: RegExpMatchArray): number => (at < (m.index as number) ? (m.index as number) - at : Math.max(0, at - (m.index as number) - m[0].length + 1));
  let best: RegExpMatchArray | null = null;
  for (const m of all) if (best === null || off(m) < off(best)) best = m;
  return best;
}

const partOf = (name: string, text: string, at: number): RegExpMatchArray | null => (TOKENS[name] ? near(text.matchAll(TOKENS[name] as RegExp), at) : null);

/** The letters of `text`, from and to, whose width is the drawing under the letter `at`. */
export function holds(name: string, text: string, at: number): [number, number] {
  const m = partOf(name, text, at);
  if (!m) return [0, text.length];
  const [from, to] = [m.index as number, (m.index as number) + m[0].length];
  return AFTER.has(name) && /\d/.test(m[0]) ? [to - 1, to] : [from, to];
}

/** Whether the letter `at` is part of the drawing: the words around one are only words. */
export function onDrawing(name: string, text: string, at: number): boolean {
  if (!TOKENS[name]) return true;
  const m = partOf(name, text, at);
  return m !== null && at >= (m.index as number) && at < (m.index as number) + m[0].length;
}

/** The height of a line of the letters the drawings are made with, in letter sizes. */
const LINE = 1.21;
/** Where the scale of a drawing starts and ends, counted back from the end of its letter (`draw.ts`). */
const SCALES: Record<string, readonly [number, number]> = { bar: [2.78, 0.08], slider: [2.5, 0.34], hours: [3.248, 0.08] };

/** How far along its scale a pointer is, 0 to 1. */
function along(name: string, p: Touch): number {
  const [a, b] = SCALES[name] as readonly [number, number];
  return (a - (1 - p.x) * p.ratio * LINE) / (a - b);
}

/** How far round a pie the pointer is: from the top, clockwise, 0 to 1. */
function turnOf(p: Touch): number {
  const a = Math.atan2(0.47 - (1 - p.x) * p.ratio * LINE, (p.y - 0.5) * LINE) / (2 * Math.PI);
  return a < 0 ? a + 1 : a;
}

/** The share a number says: `40%`, `7/10`. */
function saidBy(text: string): number {
  const [a = 0, b = 100] = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  return b > 0 ? a / b : 0;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** A share of a whole, written the way `text` writes it: `40%`, `7/10`, `#####---`. */
function share(text: string, part: number, up: boolean): string | null {
  const round = up ? Math.ceil : Math.round;
  let m = /^(\s*)\d+(?:\.\d+)?(\s*%\s*)$/.exec(text);
  if (m) return `${m[1]}${Math.round(clamp(part, 0, 1) * 100)}${m[2]}`;
  m = /^(\s*)\d+(?:\.\d+)?(\s*\/\s*|\s+of\s+)(\d+)(\s*)$/.exec(text);
  if (m && Number(m[3]) > 0) return `${m[1]}${clamp(round(part * Number(m[3]) - (up ? 0.05 : 0)), 0, Number(m[3]))}${m[2]}${m[3]}${m[4]}`;
  m = /^(\s*\[?)([#=█■▓*★✦]*)(>?)([-._ ░□▒·☆]*)(\]?\s*)$/.exec(text);
  if (m) {
    const [done, tip, rest] = [m[2], m[3], m[4]] as [string, string, string];
    const n = done.length + tip.length + rest.length;
    if (n < 2) return null;
    const empty = rest[0] ?? (/[*★✦]/.test(done) ? '.' : '-');
    const full = done[0] ?? (up ? '*' : '#');
    const k = clamp(round(part * n - (up ? 0.05 : 0)), 0, n);
    return `${m[1]}${k && tip ? full.repeat(k - 1) + tip : full.repeat(k)}${empty.repeat(n - k)}${m[5]}`;
  }
  return null;
}

const FLIPS: readonly (readonly [string, string])[] = [['on', 'off'], ['yes', 'no'], ['true', 'false'], ['done', 'todo'], ['✓', '✗']];

function flip(text: string): string | null {
  const word = text.trim();
  const put = (to: string): string => text.replace(word, () => to);
  if (/^\[[xX]\]$/.test(word)) return put('[ ]');
  if (word === '[ ]') return put('[x]');
  for (const [a, b] of FLIPS) {
    const to = word.toLowerCase() === a ? b : word.toLowerCase() === b ? a : null;
    if (to === null) continue;
    if (word === word.toUpperCase()) return put(to.toUpperCase());
    return put(word[0] === word[0]?.toUpperCase() ? (to[0] as string).toUpperCase() + to.slice(1) : to);
  }
  return null;
}

/** Ticks the box at `at`, or picks the round one there and lets go of the others. */
function ticked(text: string, at: number): string | null {
  const all = [...text.matchAll(/\[[ xX]\]|\([ oOxX]\)/g)];
  const hit = all.reduce<RegExpExecArray | null>((best, m) => (best === null || Math.abs(m.index + 1 - at) < Math.abs(best.index + 1 - at) ? m : best), null);
  if (!hit) return null;
  const put = (s: string, i: number, to: string): string => s.slice(0, i) + to + s.slice(i + 3);
  if (hit[0].startsWith('[')) return put(text, hit.index, hit[0] === '[ ]' ? '[x]' : '[ ]');
  let out = text;
  for (const m of all) if (m[0].startsWith('(')) out = put(out, m.index, m === hit ? '(o)' : '( )');
  return out;
}

/** Moves the brackets to the item at `at`. */
function picked(text: string, at: number, between: RegExp): string | null {
  const parts: { from: number; to: number; name: string }[] = [];
  let from = 0;
  for (const m of [...text.matchAll(between), null]) {
    const to = m ? m.index : text.length;
    const name = text.slice(from, to).trim().replace(/^\[(.*)\]$/, '$1');
    if (name) parts.push({ from, to, name });
    if (m) from = m.index + m[0].length;
  }
  const hit = parts.reduce<(typeof parts)[number] | null>((best, p) => {
    const off = (q: { from: number; to: number }): number => (at < q.from ? q.from - at : at >= q.to ? at - q.to + 1 : 0);
    return best === null || off(p) < off(best) ? p : best;
  }, null);
  if (!hit || parts.length < 2) return null;
  let out = '';
  let end = 0;
  for (const p of parts) {
    const own = text.slice(p.from, p.to);
    const lead = /^\s*/.exec(own)?.[0] ?? '';
    const tail = /\s*$/.exec(own)?.[0] ?? '';
    out += text.slice(end, p.from) + lead + (p === hit ? `[${p.name}]` : p.name) + tail;
    end = p.to;
  }
  return out + text.slice(end);
}

function cycled(text: string, at: number, order: string): string | null {
  const i = clamp(at, 0, text.length - 1);
  const k = order.indexOf(text[i] as string);
  return k < 0 ? null : text.slice(0, i) + (order[(k + 1) % order.length] as string) + text.slice(i + 1);
}

/** A time as `like` writes its own: `8:30`, `8:30am`, `8 pm`. */
function clockOf(minutes: number, like: string): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60];
  const half = /(\s*)([ap])(m)/i.exec(like);
  if (!half) return `${h}:${String(m).padStart(2, '0')}`;
  const sign = h % 24 < 12 ? 'a' : 'p';
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${half[1]}${half[2] === half[2]?.toUpperCase() ? sign.toUpperCase() : sign}${half[3]}`;
}

function minutesOf(time: string): number {
  const [h = 0, m = 0] = (time.match(/\d+/g) ?? []).map(Number);
  const half = /[ap](?=m)/i.exec(time)?.[0].toLowerCase();
  return (half ? (h % 12) + (half === 'p' ? 12 : 0) : h) * 60 + m;
}

/** Moves the nearer end of `9:00-17:30` along the day; a drag of the figures moves the one held. */
function hours(text: string, at: number, from: Touch, to: Touch): string | null {
  const m = /^(.*?\d(?::\d\d)?(?:\s*[ap]m)?)(\s*(?:-|–|to)\s*)(.+)$/i.exec(text);
  if (!m) return null;
  const [one, dash, two] = [m[1], m[2], m[3]] as [string, string, string];
  const [a, b] = [minutesOf(one), minutesOf(two)];
  const day = along('hours', from);
  const left = day < 0 ? at < one.length : Math.abs(day * 1440 - a) <= Math.abs(day * 1440 - b);
  const moved = Math.round(((along('hours', to) - day) * 1440) / 15) * 15;
  if (!moved) return text;
  return left ? clockOf(clamp(a + moved, 0, b - 15), one) + dash + two : one + dash + clockOf(clamp(b + moved, a + 15, 1440), two);
}

/** Lifts the number under the first touch by as much as the pointer went up. */
function lifted(start: string, from: Touch, to: Touch): string | null {
  const all = [...start.matchAll(/\d+(?:\.\d+)?/g)];
  const hit = all.reduce<RegExpExecArray | null>((best, m) => {
    const off = (q: RegExpExecArray): number => (from.at < q.index ? q.index - from.at : Math.max(0, from.at - q.index - q[0].length + 1));
    return best === null || off(m) < off(best) ? m : best;
  }, null);
  if (!hit) return null;
  const most = Math.max(1, ...all.map((m) => Number(m[0])));
  const places = (hit[0].split('.')[1] ?? '').length;
  const now = clamp(Number(hit[0]) + (to.y - from.y) * most, 0, 999);
  return start.slice(0, hit.index) + now.toFixed(places) + start.slice(hit.index + hit[0].length);
}

/** What the drawn part of a text becomes. */
function drawn(name: string, text: string, at: number, from: Touch, to: Touch): string | null {
  const number = /\d/.test(text);
  switch (name) {
    case 'bar':
    case 'slider': {
      if (!number) return share(text, to.x, false);
      // Taken by its figures, the share goes as far as the pointer goes.
      const start = along(name, from);
      return share(text, start < -0.12 ? saidBy(text) + along(name, to) - start : along(name, to), false);
    }
    case 'pie':
    case 'ring':
      return number ? share(text, turnOf(to), false) : share(text, to.x, false);
    case 'stars':
      return /^\d+$/.test(text) ? null : share(text, to.x, true);
    case 'dots':
      return /^\d+$/.test(text) ? String(clamp(Math.ceil(to.x * Number(text) - 0.05), 0, 20)) : share(text, to.x, true);
    case 'switch':
      return flip(text);
    default:
      return hours(text, at, from, to);
  }
}

/**
 * What the text of the drawing `name` becomes when a pointer that went down at `from`, on the
 * text `start`, is at `to`. Null when nothing there can be changed.
 */
export function play(name: string, start: string, from: Touch, to: Touch = from, random: () => number = Math.random): string | null {
  // Of a sentence, only the part that is drawn.
  const m = partOf(name, start, from.at);
  if (TOKENS[name]) {
    if (!m || !onDrawing(name, start, from.at)) return null;
    const own = drawn(name, m[0], from.at - (m.index as number), from, to);
    return own === null ? null : start.slice(0, m.index) + own + start.slice((m.index as number) + m[0].length);
  }
  switch (name) {
    case 'tick':
      return ticked(start, from.at);
    case 'track':
      return picked(start, from.at, /->|→|>/g);
    case 'tabs':
      return picked(start, from.at, /\s*\|\s*|(?<=\])\s+|\s+(?=\[)|(?<!\[[^\]]*)\s+(?![^[]*\])/g);
    case 'beats':
      return cycled(start, from.at, `${/[-.]/.exec(start)?.[0] ?? '-'}${/o/i.test(start) && !/x/i.test(start) ? 'oO' : 'xX'}`);
    case 'knit':
      return cycled(start, from.at, 'kpo-');
    case 'dice':
      return start.replace(/[1-6]/g, () => String(1 + Math.floor(random() * 6)));
    case 'tally':
      return /^\s*\|+\s*$/.test(start) ? start.replace(/\|(?=\s*$)/, '||') : start.replace(/\d+/, (n) => String(Number(n) + 1));
    case 'bars':
    case 'line':
    case 'heat':
      return lifted(start, from, to);
    default:
      return null;
  }
}
