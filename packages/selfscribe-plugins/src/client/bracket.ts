/**
 * `bracket`: a knockout tournament, a column a round, each match joined to the match its
 * winner plays next, and the champion set apart at the end.
 *
 *   ```bracket
 *   # Spring cup
 *   Quarter-finals
 *   Ravens 3 - 1 Otters
 *   Herons 0 - 2 Foxes
 *   Swifts 1 - 1 Badgers | Swifts on penalties
 *   Stoats 2 - 0 Wrens
 *   Semi-finals
 *   Ravens 1 - 2 Foxes
 *   Swifts v Stoats
 *   Final
 *   ```
 *
 * A line with no score and no `v` names a round; under it, one match a line: `Team 3 - 1 Team`
 * once played, `Team v Team` before. A round left empty (or not written at all) is filled in
 * from the winners of the round before, and a side not yet known reads "winner of …". A draw
 * needs a note after a bar naming who went through. `>` before a team's name anywhere follows
 * that team through the bracket. A `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: the rounds and their results, in order.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf } from "./tones.js";

/** `known` is false for a side still to be decided ("winner of …"). */
export interface BracketSide { name: string; score: number | null; known: boolean }

/**
 * `winner` is 0 or 1 for the side that went through, -1 while nobody has; `feeds` are the
 * matches of the round before whose winners meet here, top first; `written` is false for a
 * match filled in from the round before.
 */
export interface BracketMatch { sides: [BracketSide, BracketSide]; winner: number; note: string; feeds: number[]; written: boolean; line: number }
export interface BracketRound { name: string; matches: BracketMatch[]; line: number }
/** `lit` holds the teams being followed, lower case. */
export interface Bracket { title: string; rounds: BracketRound[]; champion: string; lit: string[]; problems: { line: number; message: string }[] }

type Problems = Bracket["problems"];
const key = (name: string): string => name.trim().toLowerCase();
const SCORE = /^(.+?)\s+(\d+)\s*[-–—:]\s*(\d+)\s+(.+)$/;
const VERSUS = /^(.+?)\s+(?:v|vs\.?|versus)\s+(.+)$/i;

/** What a round of `n` matches is usually called. */
export const roundName = (n: number): string => (n === 1 ? "Final" : n === 2 ? "Semi-finals" : n === 4 ? "Quarter-finals" : `Round of ${n * 2}`);

const winnerOf = (m: BracketMatch): string | null => {
  const w = m.winner < 0 ? undefined : m.sides[m.winner];
  return w && w.known ? w.name : null;
};

/** Who comes out of match `i` of a round: its winner, or a placeholder naming the match. */
function reach(round: BracketRound, i: number): BracketSide {
  const m = round.matches[i] as BracketMatch;
  const w = winnerOf(m);
  if (w) return { name: w, score: null, known: true };
  const [a, b] = m.sides;
  const where = /\d$/.test(round.name) ? `${round.name} match ${i + 1}` : `${round.name} ${i + 1}`;
  return { name: a.known && b.known ? `winner of ${a.name} v ${b.name}` : `winner of ${where}`, score: null, known: false };
}

/** A round's matches must halve into the next one's. */
function halves(prev: BracketRound, round: BracketRound, problems: Problems): void {
  const [n, m] = [prev.matches.length, round.matches.length];
  // A round already said to be the wrong size is not blamed twice.
  if (n % 2 && !problems.some((p) => p.line === prev.line)) problems.push({ line: prev.line, message: `"${prev.name}" has ${n} matches, so its winners cannot pair off into the next round: write an even number` });
  else if (m && n !== m * 2) problems.push({ line: round.line, message: `"${round.name}" has ${m} ${m === 1 ? "match" : "matches"}, but the ${n} winners of "${prev.name}" make ${n / 2}` });
}

function fill(prev: BracketRound, round: BracketRound, problems: Problems): void {
  const n = prev.matches.length;
  halves(prev, round, problems);
  for (let i = 0; i < n; i += 2) {
    const feeds = i + 1 < n ? [i, i + 1] : [i];
    const a = reach(prev, i);
    const b = i + 1 < n ? reach(prev, i + 1) : { name: "no opponent", score: null, known: false };
    round.matches.push({ sides: [a, b], winner: i + 1 < n || !a.known ? -1 : 0, note: "", feeds, written: false, line: round.line });
  }
}

function link(prev: BracketRound, round: BracketRound, problems: Problems): void {
  halves(prev, round, problems);
  const used = new Set<number>();
  for (const match of round.matches) {
    for (const side of match.sides) {
      const i = prev.matches.findIndex((p, j) => !used.has(j) && p.sides.some((x) => x.known && key(x.name) === key(side.name)));
      if (i < 0) continue;
      used.add(i);
      match.feeds.push(i);
      const w = winnerOf(prev.matches[i] as BracketMatch);
      if (w && key(w) !== key(side.name)) problems.push({ line: match.line, message: `${side.name} lost in "${prev.name}", so cannot play in "${round.name}"` });
    }
  }
  // A side whose name is not found takes the next match nobody has claimed.
  const free = prev.matches.map((_, j) => j).filter((j) => !used.has(j));
  for (const match of round.matches) while (match.feeds.length < 2 && free.length) match.feeds.push(free.shift() as number);
}

export function parseBracket(source: string): Bracket {
  const out: Bracket = { title: "", rounds: [], champion: "", lit: [], problems: [] };
  const lit = new Set<string>();
  const side = (raw: string, score: number | null): BracketSide => {
    const name = raw.replace(/^>\s+/, "").trim();
    if (/^>\s+/.test(raw)) lit.add(key(name));
    return { name, score, known: true };
  };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.title && out.rounds.length === 0 && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    const [body = "", ...rest] = cellsOf(t);
    const note = rest.join(" | ");
    const sc = SCORE.exec(body);
    const vs = sc ? null : VERSUS.exec(body);
    if (!sc && !vs) {
      if (/\S\s+\d+\s+\d+\s+\S/.test(body)) out.problems.push({ line, message: `put a dash between the scores, as  Ravens 3 - 1 Otters  ("${body}" has none)` });
      else out.rounds.push({ name: body.replace(/^>\s+/, ""), matches: [], line });
      continue;
    }
    const sides: [BracketSide, BracketSide] = sc
      ? [side(sc[1] as string, Number(sc[2])), side(sc[4] as string, Number(sc[3]))]
      : [side((vs as RegExpExecArray)[1] as string, null), side((vs as RegExpExecArray)[2] as string, null)];
    let winner = -1;
    const [a, b] = sides;
    if (sc && a.score !== b.score) winner = (a.score as number) > (b.score as number) ? 0 : 1;
    else if (sc) {
      // A draw: the note says who went through, by naming them (the first named, if both are).
      const at = sides.map((x) => key(note).indexOf(key(x.name)));
      if ((at[0] as number) >= 0 || (at[1] as number) >= 0) winner = (at[1] as number) < 0 || ((at[0] as number) >= 0 && (at[0] as number) < (at[1] as number)) ? 0 : 1;
      else out.problems.push({ line, message: `"${body}" is a draw: say who went through after a bar, as  | ${a.name} on penalties` });
    } else if (/^bye$/i.test(b.name)) winner = 0;
    else if (/^bye$/i.test(a.name)) winner = 1;
    if (out.rounds.length === 0) out.rounds.push({ name: "", matches: [], line });
    (out.rounds[out.rounds.length - 1] as BracketRound).matches.push({ sides, winner, note, feeds: [], written: true, line });
  }
  // Lines before the first match that name no round of their own: the first is the title.
  while (out.rounds.length && (out.rounds[0] as BracketRound).matches.length === 0) {
    const stray = out.rounds.shift() as BracketRound;
    if (!out.title) out.title = stray.name;
  }
  for (let r = 0; r < out.rounds.length; r++) {
    const round = out.rounds[r] as BracketRound;
    const prev = out.rounds[r - 1];
    if (prev) (round.matches.length ? link : fill)(prev, round, out.problems);
    if (!round.name) round.name = roundName(round.matches.length);
    if (r === out.rounds.length - 1 && round.matches.length > 1) out.rounds.push({ name: "", matches: [], line: round.line });
  }
  const last = out.rounds[out.rounds.length - 1];
  if (last && last.matches.length === 1) out.champion = winnerOf(last.matches[0] as BracketMatch) ?? "";
  out.lit = [...lit];
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

const CARD_H = 48;
const ROW = 24;
const GAP_X = 36;
const HEAD = 26;
const tw = (text: string, size: number): number => 0.56 * size * text.length;
const cut = (text: string, n: number): string => (text.length > n ? `${text.slice(0, Math.max(1, n - 1))}…` : text);
const r1 = (v: number): number => Math.round(v * 10) / 10;

/** Each round's column (left edge and width), the top of each match's card by round, and the champion's place. */
export interface BracketLayout { cols: { x: number; w: number }[]; tops: number[][]; width: number; height: number; champ: { x: number; y: number; w: number } }

/** Where everything goes: leaves stacked in the order the final reaches them, each match centred on the two it comes from. */
export function layBracket(b: Bracket): BracketLayout {
  const notes = b.rounds.some((r) => r.matches.some((m) => m.note));
  const slot = CARD_H + (notes ? 30 : 16);
  const cols: { x: number; w: number }[] = [];
  let x = 1;
  for (const r of b.rounds) {
    const names = r.matches.flatMap((m) => m.sides.map((sd) => tw(cut(sd.name, sd.known ? 26 : 34), sd.known ? 13 : 12)));
    const w = Math.ceil(Math.max(126, ...names.map((n) => n + 54)));
    cols.push({ x, w });
    x += w + GAP_X;
  }
  const tops = b.rounds.map((r) => r.matches.map(() => NaN));
  let next = 0;
  const place = (r: number, i: number): number => {
    const row = tops[r] as number[];
    if (!Number.isNaN(row[i])) return row[i] as number;
    const m = (b.rounds[r] as BracketRound).matches[i] as BracketMatch;
    const kids = r > 0 ? m.feeds.map((f) => place(r - 1, f)) : [];
    const y = kids.length ? (Math.min(...kids) + Math.max(...kids)) / 2 : HEAD + next++ * slot;
    row[i] = y;
    return y;
  };
  for (let r = b.rounds.length - 1; r >= 0; r--) (b.rounds[r] as BracketRound).matches.forEach((_, i) => place(r, i));
  const bottom = Math.max(HEAD, ...tops.flat()) + CARD_H + (notes ? 20 : 4);
  const lastTops = tops[tops.length - 1] ?? [];
  // The champion is drawn only when the last round is one match.
  const champW = lastTops.length === 1 ? Math.ceil(Math.max(tw("CHAMPION", 10.5) + 8, tw(cut(b.champion || "to be decided", 26), 14)) + 30) : 0;
  const champ = { x, y: lastTops.length === 1 ? (lastTops[0] as number) : HEAD, w: champW };
  return { cols, tops, width: Math.ceil((champW ? x + champW : x - GAP_X) + 2), height: Math.ceil(bottom), champ };
}

function elbow(x1: number, y1: number, x2: number, y2: number): string {
  const xm = r1((x1 + x2) / 2);
  const dy = y2 - y1;
  if (Math.abs(dy) < 0.5) return `M${r1(x1)} ${r1(y1)}H${r1(x2)}`;
  const r = Math.min(7, Math.abs(dy) / 2);
  const sy = Math.sign(dy);
  return `M${r1(x1)} ${r1(y1)}H${r1(xm - r)}Q${xm} ${r1(y1)} ${xm} ${r1(y1 + sy * r)}V${r1(y2 - sy * r)}Q${xm} ${r1(y2)} ${r1(xm + r)} ${r1(y2)}H${r1(x2)}`;
}

function say(round: BracketRound, m: BracketMatch): string {
  const [a, b] = m.sides;
  const w = winnerOf(m);
  const what = a.score !== null && b.score !== null ? `${a.name} ${a.score}, ${b.name} ${b.score}` : `${a.name} against ${b.name}, not yet played`;
  return `${round.name}: ${what}${w ? `; ${w} went through` : ""}${m.note ? ` (${m.note})` : ""}`;
}

export function drawBracket(doc: Document, element: Element, b: Bracket): void {
  element.textContent = "";
  if (b.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, b.title));
  const lay = layBracket(b);
  const lit = new Set(b.lit);
  const isLit = (sd: BracketSide) => sd.known && lit.has(key(sd.name));
  const svg = s(doc, "svg", { class: "selfp-bk-svg", width: lay.width, height: lay.height, viewBox: `0 0 ${lay.width} ${lay.height}`, role: "list", "aria-label": b.title || "A knockout bracket" });
  const lines = s(doc, "g", { "aria-hidden": "true" });
  svg.appendChild(lines);
  b.rounds.forEach((round, r) => {
    const col = lay.cols[r] as { x: number; w: number };
    lines.appendChild(s(doc, "text", { class: "selfp-bk-round", x: col.x + 2, y: 14 }, cut(round.name, Math.floor(col.w / (0.56 * 11.5)))));
    round.matches.forEach((m, i) => {
      const top = (lay.tops[r] as number[])[i] as number;
      const prevCol = lay.cols[r - 1];
      if (prevCol) {
        for (const f of m.feeds) {
          const from = (lay.tops[r - 1] as number[])[f] as number;
          const w = winnerOf((b.rounds[r - 1] as BracketRound).matches[f] as BracketMatch);
          lines.appendChild(s(doc, "path", { class: `selfp-bk-link${w && lit.has(key(w)) ? " is-lit" : ""}`, d: elbow(prevCol.x + prevCol.w, from + CARD_H / 2, col.x, top + CARD_H / 2) }));
        }
      }
      const g = s(doc, "g", { class: `selfp-bk-match${m.sides.some(isLit) ? " is-lit" : ""}${m.written ? "" : " is-filled"}`, transform: `translate(${col.x} ${r1(top)})`, role: "listitem", tabindex: "0", "aria-label": say(round, m) });
      g.appendChild(s(doc, "rect", { class: "selfp-bk-card", width: col.w, height: CARD_H, rx: 8 }));
      g.appendChild(s(doc, "line", { class: "selfp-bk-rule", x1: 0, y1: ROW, x2: col.w, y2: ROW }));
      m.sides.forEach((sd, k) => {
        const state = !sd.known ? " is-tbd" : m.winner < 0 ? "" : m.winner === k ? " is-win" : " is-lose";
        if (isLit(sd)) g.appendChild(s(doc, "rect", { class: "selfp-bk-mark", x: 0, y: k * ROW + 5, width: 3, height: ROW - 10, rx: 1.5 }));
        g.appendChild(s(doc, "text", { class: `selfp-bk-team${state}${isLit(sd) ? " is-lit" : ""}`, x: 11, y: k * ROW + 16.5 }, cut(sd.name, sd.known ? 26 : 34)));
        if (sd.score !== null) g.appendChild(s(doc, "text", { class: `selfp-bk-score${state}`, x: col.w - 11, y: k * ROW + 16.5, "text-anchor": "end" }, String(sd.score)));
      });
      if (m.note) g.appendChild(s(doc, "text", { class: "selfp-bk-note", x: 2, y: CARD_H + 14 }, cut(m.note, Math.floor((col.w + 8) / (0.56 * 11)))));
      svg.appendChild(g);
    });
  });
  const last = lay.cols[lay.cols.length - 1];
  const final = lay.tops[lay.tops.length - 1] ?? [];
  if (last && final.length === 1) {
    const { x, y, w } = lay.champ;
    lines.appendChild(s(doc, "path", { class: `selfp-bk-link${lit.has(key(b.champion)) ? " is-lit" : ""}`, d: elbow(last.x + last.w, y + CARD_H / 2, x, y + CARD_H / 2) }));
    const g = s(doc, "g", { class: `selfp-bk-champ${b.champion ? "" : " is-tbd"}${lit.has(key(b.champion)) ? " is-lit" : ""}`, transform: `translate(${x} ${r1(y)})`, role: "listitem", tabindex: "0", "aria-label": `Champion: ${b.champion || "still to be decided"}` });
    g.appendChild(s(doc, "rect", { width: w, height: CARD_H, rx: 10 }));
    g.appendChild(s(doc, "text", { class: "selfp-bk-champ-label", x: 14, y: 18 }, "Champion"));
    g.appendChild(s(doc, "text", { class: "selfp-bk-champ-name", x: 14, y: 37 }, cut(b.champion || "to be decided", 26)));
    svg.appendChild(g);
  }
  element.appendChild(h(doc, "div", { class: "selfp-bk-wrap" }, svg));
  if (b.problems.length) {
    const first = b.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${b.problems.length > 1 ? ` (${b.problems.length - 1} more)` : ""}`));
  }
}

export function createBracketClient(): ClientPlugin {
  return {
    name: "bracket",
    hydrate(element) {
      const b = parseBracket(sourceOf(element));
      // No match written: this is not a bracket, and the text stays as it was written.
      if (!b.rounds.some((r) => r.matches.some((m) => m.written))) return;
      const doc = prepare(element, "bracket");
      element.setAttribute("contenteditable", "false");
      drawBracket(doc, element, b);
    },
  };
}
