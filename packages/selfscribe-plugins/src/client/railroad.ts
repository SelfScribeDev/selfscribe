/**
 * `railroad`: a grammar, or a command's syntax, drawn as a track with branches and loops.
 *
 *   ```railroad
 *   git commit [-a] [-m <message>] [<file>...]
 *   ```
 *
 *   ```railroad
 *   number = [ "-" ] digit { digit } [ "." digit { digit } ]
 *   digit = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9"
 *   ```
 *
 * One rule a line: `name = what it is` (or `::=`), or a command line with no name. Words, in
 * quotes or not, are written as they stand (rounded boxes); `<name>`, or a bare word that is
 * another rule's name, stands for that thing (square boxes). `[ … ]` may be left out, `{ … }`
 * or a trailing `*` may come any number of times, a trailing `...` or `+` once or more, and
 * `?` makes the thing before it optional. `a | b` is a choice and `( … )` groups. `>` before a
 * rule lights it. A `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: the syntax, as a manual would print it.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export type RailNode =
  | { kind: "term"; text: string; ref: boolean }
  | { kind: "seq"; items: RailNode[] }
  | { kind: "choice"; items: RailNode[] }
  | { kind: "opt"; item: RailNode }
  /** Once or more: a loop back under it. */
  | { kind: "many"; item: RailNode };

export interface RailRule { name: string; tree: RailNode; lit: boolean; line: number }
export interface Railroad { title: string; rules: RailRule[]; problems: { line: number; message: string }[] }
interface Tok { kind: "word" | "quoted" | "ref" | "open" | "close" | "bar" | "post"; text: string; at: number }

const RULE = /^(>\s+)?<?([A-Za-z_][\w-]*)>?\s*(?:::=|:=|=)\s*(.*?)\s*;?$/;
const PAIR: Record<string, string> = { "[": "]", "{": "}", "(": ")" };
const opt = (item: RailNode): RailNode => (item.kind === "opt" ? item : { kind: "opt", item });
const many = (item: RailNode): RailNode => ({ kind: "many", item });

function tokens(src: string, problem: (m: string) => void): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const last = () => out[out.length - 1];
  const afterTerm = () => !!last() && !["open", "bar"].includes((last() as Tok).kind);
  while (i < src.length) {
    const c = src[i] as string;
    if (/\s/.test(c)) i++;
    else if ("[{(".includes(c)) out.push({ kind: "open", text: c, at: i++ });
    else if ("]})".includes(c)) out.push({ kind: "close", text: c, at: i++ });
    else if (c === "|") out.push({ kind: "bar", text: c, at: i++ });
    else if (c === '"' || c === "'") {
      const end = src.indexOf(c, i + 1);
      if (end < 0) problem(`the quote before "${src.slice(i + 1, i + 13)}" is never closed`);
      out.push({ kind: "quoted", text: src.slice(i + 1, end < 0 ? src.length : end), at: i });
      i = end < 0 ? src.length : end + 1;
    } else if (c === "<" && /^<[^<>\s][^<>]*>/.test(src.slice(i))) {
      const end = src.indexOf(">", i);
      out.push({ kind: "ref", text: src.slice(i + 1, end).trim(), at: i });
      i = end + 1;
    } else {
      const m = /^[^\s[\]{}()|<]+|^</.exec(src.slice(i)) as RegExpExecArray;
      let word = m[0];
      const at = i;
      i += word.length;
      // A trailing `...`, or one `*`, `+` or `?` after a letter, is a mark on what comes before.
      const mark = /^(.+?)(\.\.\.)$/.exec(word) ?? /^(.*[\w>"'\])])([*+?])$/.exec(word);
      if (mark) word = mark[1] as string;
      if (word === ",") continue;
      if (/^(\.\.\.|[*+?])$/.test(word) && afterTerm()) out.push({ kind: "post", text: word, at });
      else out.push({ kind: "word", text: word, at });
      if (mark) out.push({ kind: "post", text: mark[2] as string, at: at + word.length });
    }
  }
  return out;
}

/** Reads one rule's body to a tree. Never fails: a bracket left open is closed at the end, and one with nothing to close is passed over. */
export function parseRail(src: string, rules: Set<string>, problem: (m: string) => void): RailNode {
  const toks = tokens(src, problem);
  let pos = 0;
  const where = (t: Tok) => (t.at === 0 ? "at the start" : `after "${src.slice(Math.max(0, t.at - 18), t.at).trim()}"`);
  const seqOf = (items: RailNode[]): RailNode => (items.length === 1 ? (items[0] as RailNode) : { kind: "seq", items });
  const choice = (): RailNode => {
    const alts = [seq()];
    while (toks[pos]?.kind === "bar") {
      pos++;
      alts.push(seq());
    }
    return alts.length === 1 ? (alts[0] as RailNode) : { kind: "choice", items: alts };
  };
  const seq = (): RailNode => {
    const items: RailNode[] = [];
    while (pos < toks.length && !["bar", "close"].includes((toks[pos] as Tok).kind)) {
      let n = atom();
      while (toks[pos]?.kind === "post") {
        const p = (toks[pos++] as Tok).text;
        n = p === "?" ? opt(n) : p === "*" ? opt(many(n)) : many(n);
      }
      items.push(n);
    }
    return seqOf(items);
  };
  const atom = (): RailNode => {
    const t = toks[pos++] as Tok;
    if (t.kind !== "open") return { kind: "term", text: t.text, ref: t.kind === "ref" || (t.kind === "word" && rules.has(t.text)) };
    const inner = choice();
    const want = PAIR[t.text] as string;
    const close = toks[pos];
    if (close?.kind === "close") {
      pos++;
      if (close.text !== want) problem(`the "${t.text}" ${where(t)} is closed by "${close.text}": close it with "${want}"`);
    } else problem(`the "${t.text}" ${where(t)} is never closed: add "${want}"`);
    return t.text === "[" ? opt(inner) : t.text === "{" ? opt(many(inner)) : inner;
  };
  const parts = [choice()];
  while (pos < toks.length) {
    const t = toks[pos++] as Tok;
    problem(`the "${t.text}" ${where(t)} has nothing to close`);
    parts.push(choice());
  }
  return seqOf(parts);
}

export function parseRailroad(source: string): Railroad {
  const out: Railroad = { title: "", rules: [], problems: [] };
  const lines = linesOf(source);
  const names = new Set(lines.map((l) => RULE.exec(l.text.trim())?.[2]).filter((n): n is string => !!n));
  for (const { text, line } of lines) {
    const t = text.trim();
    if (!out.title && out.rules.length === 0 && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    const m = RULE.exec(t);
    const lit = /^>\s+/.test(t);
    const body = m ? (m[3] as string) : t.replace(/^>\s+/, "");
    const tree = parseRail(body.replace(/\s+\.$/, ""), names, (message) => out.problems.push({ line, message }));
    out.rules.push({ name: m ? (m[2] as string) : "", tree, lit, line });
  }
  return out;
}

const R = 10;
const TH = 13;
const GAP = 12;
const V = 9;

/** A piece's width, and its room above and below the track. */
export interface RailBox { w: number; up: number; down: number }

const termW = (n: { text: string; ref: boolean }): number => Math.ceil(Math.max(30, (n.ref ? 0.56 : 0.62) * 13 * n.text.length + 22));

/** How much room a piece needs, and where its track runs. */
export function measureRail(n: RailNode): RailBox {
  switch (n.kind) {
    case "term":
      return { w: termW(n), up: TH, down: TH };
    case "seq": {
      const bs = n.items.map(measureRail);
      if (!bs.length) return { w: 20, up: 0, down: 0 };
      return { w: bs.reduce((sum, b) => sum + b.w, 0) + GAP * (bs.length - 1), up: Math.max(...bs.map((b) => b.up)), down: Math.max(...bs.map((b) => b.down)) };
    }
    case "choice": {
      const bs = n.items.map(measureRail);
      return { w: Math.max(...bs.map((b) => b.w)) + 4 * R, up: (bs[0] as RailBox).up, down: offsets(bs).pop() as number };
    }
    case "opt": {
      const b = measureRail(n.item);
      return { w: b.w + 4 * R, up: Math.max(2 * R, b.up + V), down: b.down };
    }
    case "many": {
      const b = measureRail(n.item);
      return { w: b.w + 4 * R, up: b.up, down: Math.max(2 * R, b.down + V) };
    }
  }
}

/** Where each branch of a choice runs below the first, and (last) the room the whole needs below. */
function offsets(bs: RailBox[]): number[] {
  const out = [0];
  let at = 0;
  bs.forEach((b, i) => {
    if (i === 0) return;
    at = Math.max(at + 2 * R, at + (bs[i - 1] as RailBox).down + V + b.up);
    out.push(at);
  });
  out.push(at + (bs[bs.length - 1] as RailBox).down);
  return out;
}

const arc = (sweep: number, x: number, y: number) => `A${R} ${R} 0 0 ${sweep} ${x} ${y}`;

function render(doc: Document, n: RailNode, x: number, y: number, track: string[], into: SVGElement): void {
  const b = measureRail(n);
  if (n.kind === "term") {
    into.appendChild(s(doc, "rect", { class: n.ref ? "selfp-rr-ref" : "selfp-rr-lit", x, y: y - TH, width: b.w, height: 2 * TH, rx: n.ref ? 3 : TH }));
    into.appendChild(s(doc, "text", { class: n.ref ? "selfp-rr-ref-text" : "selfp-rr-lit-text", x: x + b.w / 2, y: y + 4.5, "text-anchor": "middle" }, n.text.trim() ? n.text : "␣"));
  } else if (n.kind === "seq") {
    if (!n.items.length) track.push(`M${x} ${y}H${x + b.w}`);
    let cx = x;
    n.items.forEach((item, i) => {
      render(doc, item, cx, y, track, into);
      cx += measureRail(item).w;
      if (i < n.items.length - 1) track.push(`M${cx} ${y}H${cx + GAP}`);
      cx += GAP;
    });
  } else if (n.kind === "choice") {
    const bs = n.items.map(measureRail);
    const offs = offsets(bs);
    n.items.forEach((item, i) => {
      const oy = y + (offs[i] as number);
      const iw = (bs[i] as RailBox).w;
      if (i === 0) track.push(`M${x} ${y}H${x + 2 * R}M${x + 2 * R + iw} ${y}H${x + b.w}`);
      else track.push(`M${x} ${y}${arc(1, x + R, y + R)}V${oy - R}${arc(0, x + 2 * R, oy)}M${x + 2 * R + iw} ${oy}H${x + b.w - 2 * R}${arc(0, x + b.w - R, oy - R)}V${y + R}${arc(1, x + b.w, y)}`);
      render(doc, item, x + 2 * R, oy, track, into);
    });
  } else {
    const iw = b.w - 4 * R;
    track.push(`M${x} ${y}H${x + 2 * R}M${x + 2 * R + iw} ${y}H${x + b.w}`);
    if (n.kind === "opt") {
      const yb = y - b.up;
      track.push(`M${x} ${y}${arc(0, x + R, y - R)}V${yb + R}${arc(1, x + 2 * R, yb)}H${x + b.w - 2 * R}${arc(1, x + b.w - R, yb + R)}V${y - R}${arc(0, x + b.w, y)}`);
    } else {
      const yl = y + b.down;
      const e = x + 2 * R + iw;
      track.push(`M${e} ${y}${arc(1, e + R, y + R)}V${yl - R}${arc(1, e, yl)}H${x + 2 * R}${arc(1, x + R, yl - R)}V${y + R}${arc(1, x + 2 * R, y)}`);
    }
    render(doc, n.item, x + 2 * R, y, track, into);
  }
}

/** The rule in words, for a reader who cannot see the track. */
export function sayRail(n: RailNode, inner = false): string {
  switch (n.kind) {
    case "term":
      return n.ref ? n.text : n.text.trim() ? `"${n.text}"` : "a space";
    case "seq": {
      const said = n.items.map((i) => sayRail(i, true)).join(", ") || "nothing";
      return inner && n.items.length > 1 ? `(${said})` : said;
    }
    case "choice": {
      const alts = n.items.map((i) => sayRail(i, true));
      return `one of ${alts.slice(0, -1).join(", ")} or ${alts[alts.length - 1]}`;
    }
    case "opt":
      return n.item.kind === "many" ? `any number of ${sayRail(n.item.item, true)}` : `optionally ${sayRail(n.item, true)}`;
    case "many":
      return `${sayRail(n.item, true)}, once or more`;
  }
}

export function drawRailroad(doc: Document, element: Element, rr: Railroad): void {
  element.textContent = "";
  if (rr.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, rr.title));
  for (const rule of rr.rules) {
    const b = measureRail(rule.tree);
    const [w, ht, y] = [b.w + 40, b.up + b.down + 12, b.up + 6];
    const svg = s(doc, "svg", { class: "selfp-rr-svg", width: w, height: ht, viewBox: `0 0 ${w} ${ht}`, "aria-hidden": "true", focusable: "false" });
    const boxes = s(doc, "g");
    const track = [`M6 ${y}H20`, `M${20 + b.w} ${y}H${w - 6}`];
    render(doc, rule.tree, 20, y, track, boxes);
    svg.appendChild(s(doc, "path", { class: "selfp-rr-track", d: track.join("") }));
    svg.appendChild(s(doc, "circle", { class: "selfp-rr-end", cx: 6, cy: y, r: 3.5 }));
    svg.appendChild(s(doc, "circle", { class: "selfp-rr-end", cx: w - 6, cy: y, r: 3.5 }));
    svg.appendChild(boxes);
    const fig = h(doc, "div", { class: `selfp-rr-rule${rule.lit ? " is-lit" : ""}` });
    if (rule.name) fig.appendChild(h(doc, "div", { class: "selfp-rr-name", "aria-hidden": "true" }, rule.name));
    fig.appendChild(h(doc, "div", { class: "selfp-rr-wrap", role: "img", tabindex: "0", "aria-label": `${rule.name ? `${rule.name}: ` : ""}${sayRail(rule.tree)}` }, svg));
    element.appendChild(fig);
  }
  if (rr.problems.length) {
    const first = rr.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${rr.problems.length > 1 ? ` (${rr.problems.length - 1} more)` : ""}`));
  }
}

export function createRailroadClient(): ClientPlugin {
  return {
    name: "railroad",
    hydrate(element) {
      const rr = parseRailroad(sourceOf(element));
      // Nothing written but a title: the text stays as it was.
      if (rr.rules.length === 0) return;
      const doc = prepare(element, "railroad");
      element.setAttribute("contenteditable", "false");
      drawRailroad(doc, element, rr);
    },
  };
}
