/**
 * `league`: a league or group table worked out from the results, in the line syntax of
 * `bracket`.
 *
 *   ```league
 *   # Group A
 *   Mexico 2 - 1 South Africa
 *   Korea Republic 0 - 0 Czechia
 *   Mexico - Korea Republic | 18 June
 *   top 2
 *   ```
 *
 * One match a line: `Team 2 - 1 Team` once played, `Team - Team` or `Team v Team` before (a
 * note after a bar, such as the date, shows in the list of matches to play). Each team gets a
 * row: played, won, drawn, lost, goals for and against, the difference, points and its last five
 * results. A `#` line starts a group, so one block can hold every group of a tournament (with
 * `##` groups, a `#` line first is the block's title). Lines of their own change the reckoning:
 * `points 3 1 0` (a win, a draw, a loss), `top 2` (the places that go through, marked),
 * `bottom 1` (the places that go down) and `tie-break head-to-head, goal difference, goals for`
 * (the order teams level on points are split by: by default goal difference, goals for,
 * head-to-head, then the name). `>` before a team's name anywhere lights its row.
 *
 * Without the plugin the block is its own text: the results, in order.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf } from "./tones.js";

export type LeagueResult = "W" | "D" | "L";
/** What splits teams level on points. Points come first unless the order says where. */
export type TieBreak = "points" | "difference" | "for" | "head-to-head" | "name";

export interface LeagueTeam {
  name: string;
  /** The name to match by: lower case, emoji and spaces folded, so a flag can come and go. */
  key: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  for: number;
  against: number;
  points: number;
  /** Every result in the order written; the table shows the last five. */
  form: LeagueResult[];
  lit: boolean;
}

/** A match: the scores are null while it is still to be played. */
export interface LeagueMatch { home: string; away: string; homeGoals: number | null; awayGoals: number | null; note: string; line: number }

export interface LeagueGroup {
  name: string;
  /** Ranked, first place first. */
  teams: LeagueTeam[];
  played: LeagueMatch[];
  toPlay: LeagueMatch[];
  line: number;
}

export interface League {
  title: string;
  groups: LeagueGroup[];
  /** For a win, a draw and a loss. */
  points: [number, number, number];
  top: number;
  bottom: number;
  order: TieBreak[];
  problems: { line: number; message: string }[];
}

const SCORE = /^(.+?)\s+(\d+)\s*[-–—:]\s*(\d+)\s+(.+)$/;
const VERSUS = /^(.+?)\s+(?:v|vs\.?|versus)\s+(.+)$/i;
const DASH = /^(.+?)\s+[-–—]\s+(.+)$/;
// Pictographs, flags and the joiners and selectors between them: a team is the same team with
// or without its flag.
const EMOJI = /[\p{Extended_Pictographic}\p{Regional_Indicator}‍️⃣]/gu;

/** The name a team is matched by. */
export const teamKey = (name: string): string => name.replace(EMOJI, "").replace(/\s+/g, " ").trim().toLowerCase();
const hasEmoji = (name: string): boolean => new RegExp(EMOJI.source, "u").test(name);

export const DEFAULT_ORDER: readonly TieBreak[] = ["points", "difference", "for", "head-to-head", "name"];

const TIE_WORDS: [RegExp, TieBreak][] = [
  [/^points?$/i, "points"],
  [/^(?:goal\s+difference|difference|gd|goal\s+diff)$/i, "difference"],
  [/^(?:goals\s+for|goals\s+scored|goals|for|gf|scored)$/i, "for"],
  [/^(?:head[\s-]*to[\s-]*head|h2h|between\s+them)$/i, "head-to-head"],
  [/^(?:name|names|alphabetical|alphabet)$/i, "name"],
];

/** The order written in a `tie-break` line, with points first and the name last when it leaves them out; null when a word is not one. */
export function readOrder(text: string): TieBreak[] | { bad: string } {
  const out: TieBreak[] = [];
  for (const raw of text.split(/\s*(?:,|;|\bthen\b|>)\s*/i).map((w) => w.trim()).filter(Boolean)) {
    const hit = TIE_WORDS.find(([re]) => re.test(raw))?.[1];
    if (!hit) return { bad: raw };
    if (!out.includes(hit)) out.push(hit);
  }
  if (!out.includes("points")) out.unshift("points");
  if (!out.includes("name")) out.push("name");
  return out;
}

const blank = (name: string, key: string): LeagueTeam => ({ name, key, played: 0, won: 0, drawn: 0, lost: 0, for: 0, against: 0, points: 0, form: [], lit: false });

/** Each team's row from the matches played, for the given points. */
function tally(teams: readonly LeagueTeam[], matches: readonly LeagueMatch[], points: [number, number, number]): Map<string, LeagueTeam> {
  const rows = new Map(teams.map((t) => [t.key, { ...blank(t.name, t.key), lit: t.lit }]));
  for (const m of matches) {
    const a = rows.get(m.home);
    const b = rows.get(m.away);
    if (!a || !b || m.homeGoals === null || m.awayGoals === null) continue;
    const add = (t: LeagueTeam, gf: number, ga: number): void => {
      t.played++;
      t.for += gf;
      t.against += ga;
      const r: LeagueResult = gf > ga ? "W" : gf === ga ? "D" : "L";
      if (r === "W") t.won++;
      else if (r === "D") t.drawn++;
      else t.lost++;
      t.points += points[r === "W" ? 0 : r === "D" ? 1 : 2];
      t.form.push(r);
    };
    add(a, m.homeGoals, m.awayGoals);
    add(b, m.awayGoals, m.homeGoals);
  }
  return rows;
}

const byValues = (a: readonly number[], b: readonly number[]): number => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (b[i] ?? 0) - (a[i] ?? 0);
    if (d) return d;
  }
  return 0;
};

/**
 * Teams in order: sorted by the first criterion, and each run of teams level on it split by the
 * rest. Head-to-head is a small table of the matches between the teams still level (its points,
 * then its goal difference, then its goals for).
 */
export function rankTeams(teams: readonly LeagueTeam[], matches: readonly LeagueMatch[], order: readonly TieBreak[], points: [number, number, number]): LeagueTeam[] {
  const go = (list: LeagueTeam[], crit: readonly TieBreak[]): LeagueTeam[] => {
    if (list.length <= 1 || crit.length === 0) return list;
    const [c, ...rest] = crit;
    if (c === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.key.localeCompare(b.key));
    let values: Map<string, number[]>;
    if (c === "head-to-head") {
      const keys = new Set(list.map((t) => t.key));
      const mini = tally(list, matches.filter((m) => keys.has(m.home) && keys.has(m.away)), points);
      values = new Map(list.map((t) => {
        const r = mini.get(t.key) as LeagueTeam;
        return [t.key, [r.points, r.for - r.against, r.for]];
      }));
    } else {
      values = new Map(list.map((t) => [t.key, [c === "points" ? t.points : c === "difference" ? t.for - t.against : t.for]]));
    }
    const sorted = [...list].sort((a, b) => byValues(values.get(a.key) ?? [], values.get(b.key) ?? []));
    const out: LeagueTeam[] = [];
    for (let i = 0; i < sorted.length; ) {
      let j = i + 1;
      while (j < sorted.length && byValues(values.get((sorted[i] as LeagueTeam).key) ?? [], values.get((sorted[j] as LeagueTeam).key) ?? []) === 0) j++;
      out.push(...go(sorted.slice(i, j), rest));
      i = j;
    }
    return out;
  };
  return go([...teams], order);
}

interface Draft { name: string; line: number; matches: LeagueMatch[]; order: string[]; names: Map<string, string> }

/** Reads `points 3 1 0`, `top 2`, `bottom 1` or `tie-break …` into `out`; false when the line is none of them. */
function option(out: League, t: string, line: number): boolean {
  const opt = /^([a-z][a-z -]*?)\s*:?\s+(\S.*)$/i.exec(t);
  if (!opt) return false;
  const word = (opt[1] as string).toLowerCase().replace(/\s+/g, " ");
  const value = (opt[2] as string).trim();
  if (word === "points") {
    const n = value.split(/[\s,/]+/).filter(Boolean).map(Number);
    if (n.length === 3 && n.every((x) => Number.isFinite(x))) out.points = n as [number, number, number];
    else out.problems.push({ line, message: "points needs three numbers, for a win, a draw and a loss, as  points 3 1 0" });
    return true;
  }
  if (word === "top" || word === "bottom") {
    const n = /^(\d+)\b/.exec(value);
    if (n) out[word] = Number(n[1]);
    else out.problems.push({ line, message: `${word} needs a number of places, as  ${word} 2` });
    return true;
  }
  if (/^(?:tie-?breaks?|tie breaks?|order)$/.test(word)) {
    const o = readOrder(value);
    if (Array.isArray(o)) out.order = o;
    else out.problems.push({ line, message: `"${o.bad}" is not a tie-break: write points, goal difference, goals for, head-to-head or name, in the order they count` });
    return true;
  }
  return false;
}

export function parseLeague(source: string): League {
  const out: League = { title: "", groups: [], points: [3, 1, 0], top: 0, bottom: 0, order: [...DEFAULT_ORDER], problems: [] };
  const lines = linesOf(source).filter((l) => !/^\s*\/\//.test(l.text));
  // With "##" groups a "#" line is the title; with only "#" lines each is a group.
  const deep = lines.some((l) => /^##\s+\S/.test(l.text.trim()));
  const drafts: Draft[] = [];
  const lit = new Set<string>();
  const current = (line: number): Draft => {
    if (!drafts.length) drafts.push({ name: "", line, matches: [], order: [], names: new Map() });
    return drafts[drafts.length - 1] as Draft;
  };
  const team = (d: Draft, raw: string): string => {
    const name = raw.replace(/^>\s+/, "").trim();
    const key = teamKey(name) || name.toLowerCase();
    if (/^>\s+/.test(raw)) lit.add(key);
    if (!d.order.includes(key)) d.order.push(key);
    // The name shown is the first one written with its flag, else the first one written.
    const had = d.names.get(key);
    if (had === undefined || (!hasEmoji(had) && hasEmoji(name))) d.names.set(key, name);
    return key;
  };
  for (const { text, line } of lines) {
    const t = text.trim();
    const heading = /^(#{1,2})\s+(\S.*)$/.exec(t);
    if (heading) {
      const name = (heading[2] as string).trim();
      if (deep && heading[1] === "#") {
        if (!out.title) out.title = name;
        continue;
      }
      const last = drafts[drafts.length - 1];
      if (last && !last.name && !last.matches.length) last.name = name;
      else drafts.push({ name, line, matches: [], order: [], names: new Map() });
      continue;
    }
    const [body = "", ...rest] = cellsOf(t);
    const note = rest.filter(Boolean).join(" | ");
    const sc = SCORE.exec(body);
    const vs = sc ? null : VERSUS.exec(body) ?? DASH.exec(body);
    // A line that is not a match may be a setting (a match is tried first, so a team called
    // Top Rank or Points Ahead is still a team).
    if (!sc && !vs && option(out, t, line)) continue;
    if (!sc && !vs) {
      out.problems.push({
        line,
        message: /\S\s+\d+\s+\d+\s+\S/.test(body)
          ? `put a dash between the scores, as  Ravens 3 - 1 Otters  ("${body}" has none)`
          : `write a result as  Ravens 3 - 1 Otters, or a match still to play as  Ravens - Otters  ("${body}" is neither)`,
      });
      continue;
    }
    const d = current(line);
    const [a, b] = sc ? [sc[1] as string, sc[4] as string] : [(vs as RegExpExecArray)[1] as string, (vs as RegExpExecArray)[2] as string];
    const bare = (raw: string): string => raw.replace(/^>\s+/, "").trim();
    if (teamKey(bare(a)) === teamKey(bare(b))) {
      out.problems.push({ line, message: `${bare(a)} cannot play itself` });
      continue;
    }
    const home = team(d, a);
    const away = team(d, b);
    d.matches.push({ home, away, homeGoals: sc ? Number(sc[2]) : null, awayGoals: sc ? Number(sc[3]) : null, note, line });
  }
  for (const d of drafts) {
    if (!d.matches.length) continue;
    const teams = d.order.map((k) => ({ ...blank(d.names.get(k) ?? k, k), lit: lit.has(k) }));
    const played = d.matches.filter((m) => m.homeGoals !== null);
    const rows = tally(teams, played, out.points);
    const ranked = rankTeams([...rows.values()], played, out.order, out.points);
    // Matches name teams by key; the group keeps the names to show.
    const named = (m: LeagueMatch): LeagueMatch => ({ ...m, home: d.names.get(m.home) ?? m.home, away: d.names.get(m.away) ?? m.away });
    out.groups.push({ name: d.name, teams: ranked, played: played.map(named), toPlay: d.matches.filter((m) => m.homeGoals === null).map(named), line: d.line });
  }
  out.problems.sort((x, y) => x.line - y.line);
  return out;
}

const MINUS = "−";
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `${MINUS}${-n}` : "0");
const WORD: Record<LeagueResult, string> = { W: "won", D: "drawn", L: "lost" };

function head(doc: Document): HTMLElement {
  const th = (text: string, title: string, cls = ""): HTMLElement =>
    h(doc, "th", { scope: "col", class: cls || undefined }, title ? h(doc, "abbr", { title }, text) : text);
  return h(
    doc,
    "thead",
    undefined,
    h(doc, "tr", undefined,
      th("#", "Position", "selfp-lg-pos"),
      th("Team", "", "selfp-lg-team"),
      th("P", "Played"),
      th("W", "Won"),
      th("D", "Drawn"),
      th("L", "Lost"),
      th("GF", "Goals for", "selfp-lg-goals"),
      th("GA", "Goals against", "selfp-lg-goals"),
      th("GD", "Goal difference"),
      th("Pts", "Points", "selfp-lg-pts"),
      th("Last 5", "", "selfp-lg-form"),
    ),
  );
}

function formCell(doc: Document, form: readonly LeagueResult[]): HTMLElement {
  const last = form.slice(-5);
  const td = h(doc, "td", { class: "selfp-lg-form" });
  const marks = h(doc, "span", { class: "selfp-lg-marks", "aria-hidden": "true" });
  for (const r of last) marks.appendChild(h(doc, "span", { class: `selfp-lg-mark is-${r.toLowerCase()}` }, r));
  td.appendChild(marks);
  td.appendChild(h(doc, "span", { class: "selfp-sr-only" }, last.length ? `Last ${last.length === 1 ? "result" : `${last.length} results`}, oldest first: ${last.map((r) => WORD[r]).join(", ")}` : "No results yet"));
  return td;
}

function drawGroup(doc: Document, g: LeagueGroup, lg: League, caption: string): HTMLElement {
  const wrap = h(doc, "section", { class: "selfp-lg-group" });
  const table = h(doc, "table", { class: "selfp-lg-table" });
  if (caption) table.appendChild(h(doc, "caption", { class: "selfp-lg-cap" }, caption));
  table.appendChild(head(doc));
  const body = h(doc, "tbody");
  const n = g.teams.length;
  const up = Math.min(lg.top, n);
  const down = Math.min(lg.bottom, Math.max(0, n - up));
  g.teams.forEach((t, i) => {
    const place = i + 1;
    const cls = ["selfp-lg-row"];
    if (place <= up) cls.push("is-up");
    if (place > n - down) cls.push("is-down");
    if (place === up && up < n) cls.push("is-cut");
    if (place === n - down && down > 0 && place > 0) cls.push("is-cut-down");
    if (t.lit) cls.push("is-lit");
    const tr = h(doc, "tr", { class: cls.join(" ") });
    tr.append(
      h(doc, "td", { class: "selfp-lg-pos" }, String(place)),
      h(doc, "th", { scope: "row", class: "selfp-lg-team" }, t.name),
      h(doc, "td", undefined, String(t.played)),
      h(doc, "td", undefined, String(t.won)),
      h(doc, "td", undefined, String(t.drawn)),
      h(doc, "td", undefined, String(t.lost)),
      h(doc, "td", { class: "selfp-lg-goals" }, String(t.for)),
      h(doc, "td", { class: "selfp-lg-goals" }, String(t.against)),
      h(doc, "td", { class: "selfp-lg-gd" }, signed(t.for - t.against)),
      h(doc, "td", { class: "selfp-lg-pts" }, String(t.points)),
      formCell(doc, t.form),
    );
    body.appendChild(tr);
  });
  table.appendChild(body);
  wrap.appendChild(h(doc, "div", { class: "selfp-lg-wrap" }, table));
  if (up || down) {
    const key = h(doc, "p", { class: "selfp-lg-key" });
    if (up) key.appendChild(h(doc, "span", { class: "selfp-lg-key-up" }, up === 1 ? "The top team goes through." : `The top ${up} go through.`));
    if (up && down) key.append(" ");
    if (down) key.appendChild(h(doc, "span", { class: "selfp-lg-key-down" }, down === 1 ? "The bottom team goes down." : `The bottom ${down} go down.`));
    wrap.appendChild(key);
  }
  if (g.toPlay.length) {
    const list = h(doc, "ul", { class: "selfp-lg-fixtures", "aria-label": `${caption ? `${caption}: m` : "M"}atches still to play` });
    for (const m of g.toPlay) {
      list.appendChild(h(doc, "li", undefined, h(doc, "span", { class: "selfp-lg-fix" }, m.home, h(doc, "span", { class: "selfp-lg-v" }, " v "), m.away), ...(m.note ? [h(doc, "span", { class: "selfp-lg-note" }, m.note)] : [])));
    }
    wrap.append(h(doc, "p", { class: "selfp-lg-to-play", "aria-hidden": "true" }, "Still to play"), list);
  }
  return wrap;
}

export function drawLeague(doc: Document, element: Element, lg: League): void {
  element.textContent = "";
  if (lg.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, lg.title));
  const groups = h(doc, "div", { class: `selfp-lg-groups${lg.groups.length > 1 ? " is-many" : ""}` });
  for (const g of lg.groups) groups.appendChild(drawGroup(doc, g, lg, g.name));
  element.appendChild(groups);
  if (lg.problems.length) {
    const first = lg.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${lg.problems.length > 1 ? ` (${lg.problems.length - 1} more)` : ""}`));
  }
}

export function createLeagueClient(): ClientPlugin {
  return {
    name: "league",
    hydrate(element) {
      const lg = parseLeague(sourceOf(element));
      // No match written: this is not a league, and the text stays as it was written.
      if (!lg.groups.length) return;
      const doc = prepare(element, "league");
      element.setAttribute("contenteditable", "false");
      drawLeague(doc, element, lg);
    },
  };
}
