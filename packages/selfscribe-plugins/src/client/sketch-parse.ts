/**
 * The text of a `sketch` block (D248): a drawing by hand, one thing per line, so the document
 * stays the record and a change reads as a change of lines.
 *
 *   size 640x360
 *   pen blue 4: 40,60 52,58 70,49
 *   line 40,200 300,200
 *   arrow 300,120 420,160 red
 *   box 40,40 160x80 "Draft" yellow
 *   oval 300,40 120x70 green
 *   note 440,40 "Call the yard" yellow
 *   text 40,300 "Deck plan"
 *
 * A signature is the same block with `set mode=signature`: strokes only, on a line to sign
 * on, with `name "Ada Lovelace"` under it and `signed 2026-11-21 14:05` once it is signed.
 *
 * Places are whole numbers from the top left corner. A colour is one of `TONES` (the page's
 * own ink when left out); a bare number after it is the stroke's width.
 */

export const TONES = ["ink", "red", "orange", "yellow", "green", "blue", "purple", "grey"] as const;
export type Tone = (typeof TONES)[number];
export const WIDTHS = [2, 4, 8] as const;
export const DEFAULT_SIZE = { w: 640, h: 360 } as const;
export const SIGN_SIZE = { w: 420, h: 150 } as const;
export const NOTE_W = 150;

export interface Pt {
  x: number;
  y: number;
}

export type SketchItem =
  | { kind: "pen"; pts: Pt[]; tone: Tone; width: number }
  | { kind: "line"; a: Pt; b: Pt; tone: Tone; width: number }
  | { kind: "arrow"; a: Pt; b: Pt; tone: Tone; width: number }
  | { kind: "box"; at: Pt; w: number; h: number; text: string; tone: Tone; width: number }
  | { kind: "oval"; at: Pt; w: number; h: number; text: string; tone: Tone; width: number }
  | { kind: "note"; at: Pt; text: string; tone: Tone }
  | { kind: "text"; at: Pt; text: string; tone: Tone };

export interface Sketch {
  w: number;
  h: number;
  /** True when the text says its size (`size 640x360`). */
  sized: boolean;
  mode: "sketch" | "signature";
  /** The name under a signature's line. */
  name: string;
  /** When it was signed, as written (`2026-11-21 14:05`). */
  signed: string;
  items: SketchItem[];
  /** Lines kept as written when the sketch is written again: comments, and lines with a problem. */
  keep: string[];
}

export interface SketchError {
  /** 1-based line of the block. */
  line: number;
  message: string;
}

const isTone = (w: string): w is Tone => (TONES as readonly string[]).includes(w);
const PT = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/;
const SIZE = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/;

/** The words of a line: quoted text is one word (kept with its quotes), `#` starts a comment. */
function words(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i] as string;
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    if (c === "#" && (i === 0 || /\s/.test(line[i - 1] as string))) break;
    if (c === '"') {
      let j = i + 1;
      while (j < line.length && line[j] !== '"') j += line[j] === "\\" ? 2 : 1;
      out.push(line.slice(i, Math.min(line.length, j + 1)));
      i = j + 1;
      continue;
    }
    let j = i;
    while (j < line.length && !/\s/.test(line[j] as string)) j++;
    out.push(line.slice(i, j));
    i = j;
  }
  return out;
}

/** The text between a word's quotes, with `\n` and `\"` read. */
export function unquote(w: string): string {
  const inner = w.replace(/^"/, "").replace(/"$/, "");
  return inner.replace(/\\(.)/g, (_, c: string) => (c === "n" ? "\n" : c));
}

/** `text` as one quoted word. */
export function quote(text: string): string {
  return `"${text.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, "\\n")}"`;
}

const pt = (w: string | undefined): Pt | null => {
  const m = w ? PT.exec(w) : null;
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};

/** Reads a sketch. A line that cannot be read is a problem on that line; the rest is drawn. */
export function parseSketch(text: string): { sketch: Sketch; errors: SketchError[] } {
  const sketch: Sketch = { w: DEFAULT_SIZE.w, h: DEFAULT_SIZE.h, sized: false, mode: "sketch", name: "", signed: "", items: [], keep: [] };
  const errors: SketchError[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const ws = words(raw);
    const word = ws[0];
    if (!word) {
      if (raw.trim()) sketch.keep.push(raw);
      return;
    }
    const bad = (message: string): void => {
      errors.push({ line: i + 1, message });
      sketch.keep.push(raw);
    };
    // What follows the places: a colour, a width, some words, in any order.
    const rest = (from: number): { tone: Tone; width: number; text: string; left: string[] } => {
      const o = { tone: "ink" as Tone, width: WIDTHS[0] as number, text: "", left: [] as string[] };
      for (const w of ws.slice(from)) {
        if (w.startsWith('"')) o.text = unquote(w);
        else if (isTone(w)) o.tone = w;
        else if (/^\d+(\.\d+)?$/.test(w)) o.width = Math.min(40, Math.max(1, Number(w)));
        else o.left.push(w);
      }
      return o;
    };
    const unknown = (left: string[]): boolean => {
      if (!left.length) return false;
      bad(`"${left[0]}" is not a colour or a width: the colours are ${TONES.join(", ")}`);
      return true;
    };
    if (word === "size") {
      const m = SIZE.exec(ws[1] ?? "");
      if (!m) return bad("size is a width and a height, like size 640x360");
      sketch.w = Math.min(4000, Math.max(40, Math.round(Number(m[1]))));
      sketch.h = Math.min(4000, Math.max(40, Math.round(Number(m[2]))));
      sketch.sized = true;
      return;
    }
    if (word === "set") {
      const m = /^(\w+)=(.*)$/.exec(ws[1] ?? "");
      if (m?.[1] === "mode" && (m[2] === "signature" || m[2] === "sketch")) {
        sketch.mode = m[2];
        return;
      }
      return bad("the one setting is the mode: set mode=signature");
    }
    if (word === "name") {
      sketch.name = ws[1]?.startsWith('"') ? unquote(ws[1]) : ws.slice(1).join(" ");
      return;
    }
    if (word === "signed") {
      sketch.signed = ws.slice(1).join(" ");
      return;
    }
    if (word === "pen" || word === "pen:") {
      // `pen blue 4: 40,60 52,58`: the colon ends the colour and width.
      const colon = ws.findIndex((w) => w.endsWith(":"));
      const head = colon < 0 ? [] : [...ws.slice(1, colon), (ws[colon] as string).slice(0, -1)].filter((w) => w && w !== "pen");
      const pts = ws.slice(colon < 0 ? 1 : colon + 1).map(pt);
      if (colon < 0 || !pts.length || pts.some((p) => !p)) return bad("a pen line is places after a colon, like pen blue 4: 40,60 52,58");
      const o = { tone: "ink" as Tone, width: WIDTHS[0] as number };
      for (const w of head) {
        if (isTone(w)) o.tone = w;
        else if (/^\d+(\.\d+)?$/.test(w)) o.width = Math.min(40, Math.max(1, Number(w)));
        else return bad(`"${w}" is not a colour or a width: the colours are ${TONES.join(", ")}`);
      }
      sketch.items.push({ kind: "pen", pts: pts as Pt[], ...o });
      return;
    }
    if (word === "line" || word === "arrow") {
      const a = pt(ws[1]);
      const b = pt(ws[2]);
      if (!a || !b) return bad(`${word === "line" ? "a line" : "an arrow"} goes from one place to another, like ${word} 40,200 300,200`);
      const o = rest(3);
      if (unknown(o.left)) return;
      sketch.items.push({ kind: word, a, b, tone: o.tone, width: o.width });
      return;
    }
    if (word === "box" || word === "oval") {
      const at = pt(ws[1]);
      const m = SIZE.exec(ws[2] ?? "");
      if (!at || !m) return bad(`${word === "box" ? "a box" : "an oval"} has a place and a size, like ${word} 40,40 160x80`);
      const o = rest(3);
      if (unknown(o.left)) return;
      sketch.items.push({ kind: word, at, w: Number(m[1]), h: Number(m[2]), text: o.text, tone: o.tone, width: o.width });
      return;
    }
    if (word === "note" || word === "text") {
      const at = pt(ws[1]);
      if (!at) return bad(`${word === "note" ? "a note" : "words"} have a place, like ${word} 40,40 "Words"`);
      const o = rest(2);
      if (unknown(o.left)) return;
      sketch.items.push({ kind: word, at, text: o.text, tone: word === "note" && o.tone === "ink" ? "yellow" : o.tone });
      return;
    }
    bad(`"${word}" is not something a sketch draws: write pen, line, arrow, box, oval, note or text`);
  });
  if (sketch.mode === "signature" && !sketch.sized) {
    sketch.w = SIGN_SIZE.w;
    sketch.h = SIGN_SIZE.h;
  }
  return { sketch, errors };
}

const n = (v: number): string => String(Math.round(v));
const at = (p: Pt): string => `${n(p.x)},${n(p.y)}`;
const tail = (tone: Tone, width?: number): string => `${tone === "ink" ? "" : ` ${tone}`}${width !== undefined && width !== WIDTHS[0] ? ` ${n(width)}` : ""}`;

/** One thing as its line. */
export function itemLine(it: SketchItem): string {
  switch (it.kind) {
    case "pen":
      return `pen${tail(it.tone, it.width)}: ${it.pts.map(at).join(" ")}`;
    case "line":
    case "arrow":
      return `${it.kind} ${at(it.a)} ${at(it.b)}${tail(it.tone, it.width)}`;
    case "box":
    case "oval":
      return `${it.kind} ${at(it.at)} ${n(it.w)}x${n(it.h)}${it.text ? ` ${quote(it.text)}` : ""}${tail(it.tone, it.width)}`;
    case "note":
      return `note ${at(it.at)} ${quote(it.text)}${it.tone === "yellow" ? "" : ` ${it.tone}`}`;
    case "text":
      return `text ${at(it.at)} ${quote(it.text)}${tail(it.tone)}`;
  }
}

/** The whole sketch as text (`\n` line ends, none at the end). */
export function sketchText(s: Sketch): string {
  const out: string[] = [];
  if (s.mode === "signature") out.push("set mode=signature");
  if (s.sized) out.push(`size ${n(s.w)}x${n(s.h)}`);
  if (s.name) out.push(`name ${quote(s.name)}`);
  out.push(...s.keep);
  for (const it of s.items) out.push(itemLine(it));
  if (s.signed) out.push(`signed ${s.signed}`);
  return out.join("\n");
}

/**
 * A drawn line with the points it does not need taken out (Ramer, Douglas and Peucker):
 * what is left is within `eps` of what was drawn. Places are rounded to whole numbers.
 */
export function simplify(pts: readonly Pt[], eps = 1.2): Pt[] {
  const r = pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })).filter((p, i, a) => i === 0 || p.x !== (a[i - 1] as Pt).x || p.y !== (a[i - 1] as Pt).y);
  if (r.length < 3) return r;
  const keep = new Array<boolean>(r.length).fill(false);
  keep[0] = keep[r.length - 1] = true;
  const stack: [number, number][] = [[0, r.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop() as [number, number];
    const a = r[i] as Pt;
    const b = r[j] as Pt;
    let far = -1;
    let most = eps;
    for (let k = i + 1; k < j; k++) {
      const d = toSegment(r[k] as Pt, a, b);
      if (d > most) {
        most = d;
        far = k;
      }
    }
    if (far > 0) {
      keep[far] = true;
      stack.push([i, far], [far, j]);
    }
  }
  return r.filter((_, i) => keep[i]);
}

/** How far `p` is from the line between `a` and `b`. */
export function toSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** A note's or some words' lines as drawn: the written lines, long ones broken at spaces. */
export function wrap(text: string, chars: number): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    let line = "";
    for (const w of raw.split(/\s+/)) {
      if (line && line.length + 1 + w.length > chars) {
        out.push(line);
        line = w;
      } else line = line ? `${line} ${w}` : w;
    }
    out.push(line);
  }
  return out;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box round a thing, as drawn. */
export function boxOf(it: SketchItem): Box {
  if (it.kind === "pen") {
    const xs = it.pts.map((p) => p.x);
    const ys = it.pts.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  if (it.kind === "line" || it.kind === "arrow") return { x: Math.min(it.a.x, it.b.x), y: Math.min(it.a.y, it.b.y), w: Math.abs(it.b.x - it.a.x), h: Math.abs(it.b.y - it.a.y) };
  if (it.kind === "box" || it.kind === "oval") return { x: it.at.x, y: it.at.y, w: it.w, h: it.h };
  if (it.kind === "note") return { x: it.at.x, y: it.at.y, w: NOTE_W, h: Math.max(64, wrap(it.text, 19).length * 19 + 22) };
  const lines = it.text.split("\n");
  return { x: it.at.x, y: it.at.y - 18, w: Math.max(20, Math.max(...lines.map((l) => l.length)) * 10), h: lines.length * 24 };
}

/** Whether `p` is on a thing (within `near` of a stroke; inside a box, a note or words). */
export function hits(it: SketchItem, p: Pt, near = 8): boolean {
  if (it.kind === "pen") {
    if (it.pts.length === 1) return Math.hypot(p.x - (it.pts[0] as Pt).x, p.y - (it.pts[0] as Pt).y) <= near + it.width / 2;
    for (let i = 1; i < it.pts.length; i++) if (toSegment(p, it.pts[i - 1] as Pt, it.pts[i] as Pt) <= near + it.width / 2) return true;
    return false;
  }
  if (it.kind === "line" || it.kind === "arrow") return toSegment(p, it.a, it.b) <= near + it.width / 2;
  const b = boxOf(it);
  const inside = p.x >= b.x - near && p.x <= b.x + b.w + near && p.y >= b.y - near && p.y <= b.y + b.h + near;
  // An empty box or oval is its edge: what is inside it can still be picked.
  if ((it.kind === "box" || it.kind === "oval") && !it.text) {
    const deep = p.x > b.x + near && p.x < b.x + b.w - near && p.y > b.y + near && p.y < b.y + b.h - near;
    return inside && !deep;
  }
  return inside;
}

/** A thing moved by `dx`, `dy`. */
export function moved(it: SketchItem, dx: number, dy: number): SketchItem {
  const m = (p: Pt): Pt => ({ x: Math.round(p.x + dx), y: Math.round(p.y + dy) });
  if (it.kind === "pen") return { ...it, pts: it.pts.map(m) };
  if (it.kind === "line" || it.kind === "arrow") return { ...it, a: m(it.a), b: m(it.b) };
  return { ...it, at: m(it.at) };
}
