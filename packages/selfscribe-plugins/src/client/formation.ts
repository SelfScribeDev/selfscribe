/**
 * `formation`: players placed on a pitch or court, a line of players a line of text.
 *
 *   ```formation
 *   # How we line up
 *   football 4-3-3
 *   1 Okafor
 *   2 Lindqvist | 3 Marsh | 5 Adeyemi | 6 Barros
 *   8 Nakata | 4 Silva | 10 Rowe
 *   7 Ito | > 9 Hartmann | 11 Diallo
 *   ```
 *
 * The first line names the sport (`football` or `soccer`, `basketball`, `hockey` for field
 * hockey; any other is drawn on a plain ground) and, if you like, the shape (`4-3-3`). Each line
 * after is one line of players from the back to the front, the goalkeeper first, split by
 * ` | `, each `number Name` (the number may be left out). `>` before a player lights them. A
 * line `against`, with a name and shape if you like (`against Rovers 4-4-2`), starts the other
 * side, drawn in the other half facing the first. A `# Title` line first is a caption.
 *
 * The pitch is always upright, the first side's goal at the bottom: it reads like a team sheet
 * on a phone and on a page alike, and the names have the pitch's whole width to sit in.
 *
 * Without the plugin the block is its own text: the team sheet, line by line.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export type Sport = "football" | "basketball" | "hockey" | "plain";

export interface Player { number: string; name: string; lit: boolean }
/** One side: its lines of players from the back, and the line of text that started it. */
export interface FormationTeam { name: string; shape: number[]; lines: { players: Player[]; line: number }[]; line: number }
export interface Formation { title: string; sport: Sport; teams: FormationTeam[]; problems: { line: number; message: string }[] }

const SPORTS: Record<string, Sport> = { football: "football", soccer: "football", basketball: "basketball", hockey: "hockey", "field hockey": "hockey" };
const OTHER = /^(netball|volleyball|rugby|rugby union|rugby league|ice hockey|handball|futsal|lacrosse|water polo|cricket)$/i;
/** Width across and length, in metres, and how many a side has on the pitch. */
const PITCH: Record<Sport, { w: number; l: number; size: number; keeper: boolean }> = {
  football: { w: 68, l: 105, size: 11, keeper: true },
  hockey: { w: 55, l: 91.4, size: 11, keeper: true },
  basketball: { w: 15, l: 28, size: 5, keeper: false },
  plain: { w: 68, l: 105, size: 99, keeper: true },
};
const SHAPE = /(?:^|\s)(\d+(?:-\d+)+)$/;

function check(t: FormationTeam, sport: Sport, problems: Formation["problems"]): void {
  const { keeper, size } = PITCH[sport];
  const count = t.lines.reduce((n, l) => n + l.players.length, 0);
  if (count > size) problems.push({ line: t.line, message: `a ${sport} side has ${size} players on the pitch, and ${t.name || "this one"} has ${count}` });
  if (!t.shape.length || !t.lines.length) return;
  const said = t.shape.join("-");
  const n = t.shape.length;
  const skip = keeper && t.lines.length === n + 1 ? 1 : 0;
  if (t.lines.length - skip !== n) {
    problems.push({ line: t.line, message: `the shape ${said} makes ${n} lines${keeper ? " in front of the goalkeeper" : ""}, but ${t.lines.length - (keeper ? 1 : 0)} are written` });
    return;
  }
  t.shape.forEach((want, i) => {
    const l = t.lines[i + skip] as FormationTeam["lines"][number];
    if (l.players.length !== want) problems.push({ line: l.line, message: `the shape ${said} puts ${want} in this line, but it has ${l.players.length} (${l.players.map((p) => p.name).join(", ")})` });
  });
}

export function parseFormation(source: string): Formation {
  const out: Formation = { title: "", sport: "football", teams: [], problems: [] };
  let team: FormationTeam | null = null;
  let sportSeen = false;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.title && !team && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    const [head = "", ...note] = cellsOf(t);
    const shape = SHAPE.exec(head);
    const word = head.replace(SHAPE, "").trim().toLowerCase();
    if (!sportSeen && !team && (SPORTS[word] || OTHER.test(word) || (!word && shape))) {
      sportSeen = true;
      out.sport = SPORTS[word] ?? (word ? "plain" : "football");
      if (OTHER.test(word)) out.problems.push({ line, message: `${word} is not drawn yet, so the players stand on a plain ground: write football, basketball or hockey for a marked pitch` });
      team = { name: note.join(" "), shape: shape ? (shape[1] as string).split("-").map(Number) : [], lines: [], line };
      out.teams.push(team);
      continue;
    }
    const against = /^against\b\s*(.*)$/i.exec(t);
    if (against) {
      const rest = against[1] as string;
      const sh = SHAPE.exec(rest);
      if (out.teams.length >= 2) out.problems.push({ line, message: "only two sides share a pitch, so the players after this line are left out" });
      team = { name: rest.replace(SHAPE, "").trim(), shape: sh ? (sh[1] as string).split("-").map(Number) : [], lines: [], line };
      out.teams.push(team);
      continue;
    }
    if (!team) {
      team = { name: "", shape: [], lines: [], line };
      out.teams.push(team);
    }
    if (/^\d+(?:-\d+)+$/.test(t) && team.lines.length === 0) {
      team.shape = t.split("-").map(Number);
      continue;
    }
    const players = cellsOf(t).filter(Boolean).map((cell) => {
      const lit = /^>\s+/.test(cell);
      const c = cell.replace(/^>\s+/, "");
      const m = /^#?(\d{1,3})\.?\s+(.+)$/.exec(c);
      return { number: m ? (m[1] as string) : "", name: m ? (m[2] as string).trim() : c, lit };
    });
    team.lines.push({ players, line });
  }
  out.teams = out.teams.filter((t) => t.lines.length);
  for (const t of out.teams) check(t, out.sport, out.problems);
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

const VW = 340;
const M = 10;
const DISC = 12;
const r1 = (v: number): number => Math.round(v * 10) / 10;
const cut = (text: string, n: number): string => (text.length > n ? `${text.slice(0, Math.max(1, n - 1))}…` : text);

/** A name in one line, or two when it has room below and breaks at a space. */
export function fitName(name: string, chars: number, two: boolean): string[] {
  if (name.length <= chars) return [name];
  const words = name.split(/\s+/);
  if (!two || words.length < 2) return [cut(name, chars)];
  let first = words[0] as string;
  let k = 1;
  while (k < words.length && `${first} ${words[k]}`.length <= chars) first += ` ${words[k++]}`;
  return [cut(first, chars), cut(words.slice(k).join(" "), chars)];
}

/** A player's place: `row` is which line from the back, of `rows`; `name` is the name as one or two lines. */
export interface FormationSpot { player: Player; team: number; row: number; rows: number; x: number; y: number; name: string[] }

/** Where each player stands, in the drawing's own units (VW wide). */
export function layFormation(f: Formation): { spots: FormationSpot[]; width: number; height: number; scale: number } {
  const p = PITCH[f.sport];
  const scale = (VW - 2 * M) / p.w;
  const length = p.l * scale;
  const two = f.teams.length > 1;
  const spots: FormationSpot[] = [];
  f.teams.slice(0, 2).forEach((t, ti) => {
    const n = t.lines.length;
    const [lo, hi] = two ? [p.keeper ? 0.05 : 0.1, 0.43] : [p.keeper ? 0.06 : 0.12, 0.8];
    const step = n > 1 ? (hi - lo) / (n - 1) : 0;
    t.lines.forEach((l, i) => {
      const along = lo + step * i;
      const y = M + (ti ? along : 1 - along) * length;
      const k = l.players.length;
      const room = (VW - 2 * M) / k - 6;
      l.players.forEach((pl, j) => {
        const x = M + ((j + 0.5) / k) * (VW - 2 * M);
        spots.push({ player: pl, team: ti, row: i, rows: n, x: r1(x), y: r1(y), name: fitName(pl.name, Math.floor(room / (0.56 * 11)), step * length >= 56 || n === 1) });
      });
    });
  });
  return { spots, width: VW, height: Math.ceil(length + 2 * M), scale };
}

/** The pitch's lines, in metres from the near goal, as one path; each end drawn twice, once mirrored. */
function markings(sport: Sport, scale: number): { d: string; spots: [number, number][] } {
  const { w, l } = PITCH[sport];
  const P = (x: number, d: number) => `${r1(M + x * scale)} ${r1(M + (l - d) * scale)}`;
  const parts: string[] = [`M${P(0, 0)}L${P(w, 0)}L${P(w, l)}L${P(0, l)}Z`, `M${P(0, l / 2)}L${P(w, l / 2)}`];
  const spots: [number, number][] = [];
  const arc = (cx: number, cd: number, r: number, a0: number, a1: number, far: boolean, join = false) => {
    const steps = Math.max(6, Math.round(Math.abs(a1 - a0) / 7.5));
    let d = "";
    for (let i = 0; i <= steps; i++) {
      const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
      const dd = cd + r * Math.sin(a);
      d += `${i === 0 && !join ? "M" : "L"}${P(cx + r * Math.cos(a), far ? l - dd : dd)}`;
    }
    return d;
  };
  const path = (pts: [number, number][], far: boolean) => pts.map(([x, d], i) => `${i ? "L" : "M"}${P(x, far ? l - d : d)}`).join("");
  const spot = (x: number, d: number, far: boolean) => spots.push([r1(M + x * scale), r1(M + (l - (far ? l - d : d)) * scale)]);
  const c = w / 2;
  if (sport !== "plain") spot(c, l / 2, false);
  for (const far of [false, true]) {
    if (sport === "football") {
      parts.push(path([[c - 20.16, 0], [c - 20.16, 16.5], [c + 20.16, 16.5], [c + 20.16, 0]], far), path([[c - 9.16, 0], [c - 9.16, 5.5], [c + 9.16, 5.5], [c + 9.16, 0]], far));
      parts.push(path([[c - 3.66, 0], [c - 3.66, -1.6], [c + 3.66, -1.6], [c + 3.66, 0]], far), arc(c, 11, 9.15, 36.9, 143.1, far));
      parts.push(arc(0, 0, 1, 0, 90, far), arc(w, 0, 1, 90, 180, far));
      spot(c, 11, far);
    } else if (sport === "hockey") {
      parts.push(path([[0, 22.9], [w, 22.9]], far), path([[c - 1.83, 0], [c - 1.83, -1.2], [c + 1.83, -1.2], [c + 1.83, 0]], far));
      parts.push(arc(c - 1.83, 0, 14.63, 180, 90, far) + arc(c + 1.83, 0, 14.63, 90, 0, far, true));
      spot(c, 6.475, far);
    } else if (sport === "basketball") {
      parts.push(path([[c - 2.45, 0], [c - 2.45, 5.8], [c + 2.45, 5.8], [c + 2.45, 0]], far), arc(c, 5.8, 1.8, 0, 360, far));
      parts.push(path([[0.9, 0], [0.9, 2.99]], far) + arc(c, 1.575, 6.75, 167.9, 12.1, far, true) + `L${P(14.1, far ? l : 0)}`);
      parts.push(path([[c - 0.9, 1.2], [c + 0.9, 1.2]], far), arc(c, 1.575, 0.45, 0, 360, far), arc(c, 1.575, 1.25, 0, 180, far));
    }
  }
  if (sport === "football") parts.push(arc(c, l / 2, 9.15, 0, 360, false));
  if (sport === "basketball") parts.push(arc(c, l / 2, 1.8, 0, 360, false));
  return { d: parts.join(""), spots };
}

const WHERE = (row: number, rows: number, keeper: boolean): string =>
  keeper && row === 0 ? "in goal" : rows - (keeper ? 1 : 0) < 2 ? "" : row === rows - 1 ? "up front" : row === (keeper ? 1 : 0) ? "at the back" : "in the middle";

export function drawFormation(doc: Document, element: Element, f: Formation): void {
  element.textContent = "";
  if (f.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, f.title));
  const lay = layFormation(f);
  const keeper = PITCH[f.sport].keeper;
  const names = f.teams.map((t, i) => t.name || (f.teams.length > 1 ? (i ? "Away" : "Home") : ""));
  const home = f.teams[0];
  const shape = home && home.shape.length ? `, ${home.shape.join("-")}` : "";
  const ground = f.sport === "basketball" ? "is-court" : f.sport === "plain" ? "is-plain" : "is-grass";
  const sport = f.sport === "plain" ? "Players" : `${f.sport[0]?.toUpperCase()}${f.sport.slice(1)} ${f.sport === "basketball" ? "court" : "pitch"}`;
  const svg = s(doc, "svg", { class: `selfp-fn-svg ${ground}`, width: lay.width, height: lay.height, viewBox: `0 0 ${lay.width} ${lay.height}`, role: "list", "aria-label": `${sport}${shape}` });
  const field = s(doc, "g", { "aria-hidden": "true" });
  field.appendChild(s(doc, "rect", { class: "selfp-fn-ground", width: lay.width, height: lay.height, rx: 10 }));
  const marks = markings(f.sport, lay.scale);
  field.appendChild(s(doc, "path", { class: "selfp-fn-line", d: marks.d }));
  for (const [x, y] of marks.spots) field.appendChild(s(doc, "circle", { class: "selfp-fn-spot", cx: x, cy: y, r: 1.8 }));
  svg.appendChild(field);
  for (const sp of lay.spots) {
    const pl = sp.player;
    const label = [pl.number, pl.name].filter(Boolean).join(" ");
    const g = s(doc, "g", {
      class: `selfp-fn-player${sp.team ? " is-away" : ""}${pl.lit ? " is-lit" : ""}`,
      transform: `translate(${sp.x} ${sp.y})`,
      style: `--fn-c:${tone(sp.team ? 2 : 0)}`,
      role: "listitem",
      tabindex: "0",
      "aria-label": [label, WHERE(sp.row, sp.rows, keeper), names[sp.team]].filter(Boolean).join(", "),
    });
    if (pl.lit) g.appendChild(s(doc, "circle", { class: "selfp-fn-halo", r: DISC + 4.5 }));
    g.appendChild(s(doc, "circle", { class: "selfp-fn-disc", r: DISC }));
    const mark = pl.number || pl.name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
    g.appendChild(s(doc, "text", { class: "selfp-fn-num", y: 4, "text-anchor": "middle" }, mark));
    sp.name.forEach((line, i) => g.appendChild(s(doc, "text", { class: "selfp-fn-name", y: DISC + 13 + i * 12, "text-anchor": "middle" }, line)));
    svg.appendChild(g);
  }
  element.appendChild(h(doc, "div", { class: "selfp-fn-wrap" }, svg));
  if (f.teams.length > 1) {
    const key = h(doc, "div", { class: "selfp-fn-key", "aria-hidden": "true" });
    names.slice(0, 2).forEach((n, i) => key.appendChild(h(doc, "span", { style: `--fn-c:${tone(i ? 2 : 0)}` }, h(doc, "i"), n)));
    element.appendChild(key);
  }
  if (f.problems.length) {
    const first = f.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${f.problems.length > 1 ? ` (${f.problems.length - 1} more)` : ""}`));
  }
}

export function createFormationClient(): ClientPlugin {
  return {
    name: "formation",
    hydrate(element) {
      const f = parseFormation(sourceOf(element));
      // Fewer than two players is not a line-up: the text stays as it was written.
      if (f.teams.reduce((n, t) => n + t.lines.reduce((m, l) => m + l.players.length, 0), 0) < 2) return;
      const doc = prepare(element, "formation");
      element.setAttribute("contenteditable", "false");
      drawFormation(doc, element, f);
    },
  };
}
