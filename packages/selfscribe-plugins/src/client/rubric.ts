/**
 * `rubric`: criteria against levels, with the level that applies lit in each row. A marking
 * scheme, a maturity model, a skill ladder.
 *
 *   ```rubric
 *   # Year 9 essay: Sam
 *   | Starting | Getting there | Secure | Beyond
 *   Argument: no clear point | a point, stated once | * a point carried through | answers the other side
 *   Evidence: none | one example | * quotes that fit | quotes weighed against each other
 *   Writing: hard to follow | * clear in places | clear throughout | a voice of its own
 *   ```
 *
 * The first line names the levels, each after a bar. Each line after is `Criterion: what level
 * one looks like | level two | level three`, and `*` before a cell marks the level that applies
 * (one a row). Give each level a number (`| Starting 1 | Secure 3`) and the line under the grid
 * adds up a score; without numbers it counts how many criteria sit at each level. `>` before a
 * criterion lights its row. A `# Title` line first is a caption.
 *
 * The grid keeps its columns wide enough to read and scrolls sideways on a narrow page.
 * Without the plugin the block is its own text: a list of criteria, the chosen level starred.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export interface RubricLevel { name: string; points: number | null }
export interface RubricRow {
  name: string;
  /** One text a level; "" where none was written. */
  cells: string[];
  /** The level that applies, or -1. */
  at: number;
  lit: boolean;
  line: number;
}
export interface Rubric {
  title: string;
  levels: RubricLevel[];
  /** Every level carries a number, so the marks add up to a score. */
  scored: boolean;
  rows: RubricRow[];
  problems: { line: number; message: string }[];
}

const bars = (t: string): string[] => t.split(/\s*\|\s*/).map((c) => c.trim());
const say = (n: number): string => String(Number(n.toFixed(2)));

/** `| Starting 1 | Getting there 2`: the names, and their numbers when every one has one. */
export function readLevels(text: string): { levels: RubricLevel[]; scored: boolean } {
  const raw = bars(text.replace(/^\|\s*/, "").replace(/\s*\|$/, "")).filter(Boolean);
  const read = raw.map((r) => {
    const m = /^(.*?)[\s:(]*(-?\d+(?:\.\d+)?)\)?(?:\s*(?:pts?|points?|marks?))?$/i.exec(r);
    return m ? { name: (m[1] as string).trim(), points: Number(m[2]) } : { name: r, points: null };
  });
  const scored = read.length > 0 && read.every((l) => l.points !== null);
  // `Level 1 | Level 2`: without their numbers the names would be the same, so they keep them.
  const bare = read.map((l) => l.name);
  const keep = !scored || bare.some((n, i) => !n || bare.indexOf(n) !== i);
  return { levels: read.map((l, i) => ({ name: keep ? (raw[i] as string) : l.name, points: scored ? l.points : null })), scored };
}

export function parseRubric(source: string): Rubric {
  const out: Rubric = { title: "", levels: [], scored: false, rows: [], problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.levels.length) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
      if (t.startsWith("|")) {
        Object.assign(out, readLevels(t));
        continue;
      }
      out.problems.push({ line, message: "name the levels first, each after a bar:  | Starting | Getting there | Secure" });
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s*(.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    if (!m) {
      out.problems.push({ line, message: `write a criterion as  Criterion: level one | level two  ("${t}" has no colon)` });
      continue;
    }
    const name = m[1] as string;
    const cells = bars(m[2] as string);
    let at = -1;
    const texts = cells.map((c, i) => {
      if (!c.startsWith("*")) return c;
      if (at < 0) at = i;
      else if (at !== i) out.problems.push({ line, message: `"${name}" has more than one level starred: star the one that applies` });
      return c.replace(/^\*\s*/, "");
    });
    const n = out.levels.length;
    if (cells.length > n) out.problems.push({ line, message: `"${name}" has ${cells.length} cells for ${n} levels` });
    if (at >= n) at = -1;
    out.rows.push({ name, cells: out.levels.map((_, i) => texts[i] ?? ""), at, lit, line });
  }
  return out;
}

/** How many criteria sit at each level, how many are not marked, and the score when there is one. */
export function tallyRubric(r: Rubric): { counts: number[]; unmarked: number; score: number; max: number } {
  const counts = r.levels.map((_, i) => r.rows.filter((row) => row.at === i).length);
  const top = Math.max(0, ...r.levels.map((l) => l.points ?? 0));
  const score = r.rows.reduce((sum, row) => sum + (row.at >= 0 ? r.levels[row.at]?.points ?? 0 : 0), 0);
  return { counts, unmarked: r.rows.filter((row) => row.at < 0).length, score, max: top * r.rows.length };
}

export function drawRubric(doc: Document, element: Element, r: Rubric): void {
  element.textContent = "";
  if (r.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, r.title));
  const n = r.levels.length;
  if (n && r.rows.length) {
    const wrap = h(doc, "div", { class: "selfp-rb-wrap", role: "region", tabindex: "0", "aria-label": r.title || `${r.rows.length} criteria against ${n} levels` });
    const table = h(doc, "table", { class: "selfp-rb-table", style: `--rb-n:${n}` });
    const head = h(doc, "tr");
    head.appendChild(h(doc, "td", { class: "selfp-rb-corner" }));
    r.levels.forEach((l) => {
      const th = h(doc, "th", { scope: "col" }, l.name);
      if (l.points !== null) th.appendChild(h(doc, "span", { class: "selfp-rb-pts" }, say(l.points)));
      head.appendChild(th);
    });
    table.appendChild(h(doc, "thead", undefined, head));
    const body = h(doc, "tbody");
    for (const row of r.rows) {
      const tr = h(doc, "tr", { class: [row.at >= 0 ? "is-marked" : "", row.lit ? "is-lit" : ""].filter(Boolean).join(" ") || undefined });
      tr.appendChild(h(doc, "th", { scope: "row" }, row.name));
      row.cells.forEach((c, i) => {
        // The further along the lit level, the deeper its tint.
        const on = i === row.at;
        const td = h(doc, "td", on ? { class: "is-at", style: `--rb-k:${n > 1 ? Math.round(12 + (14 * i) / (n - 1)) : 18}%` } : undefined);
        if (on) td.appendChild(h(doc, "span", { class: "selfp-rb-tick", role: "img", "aria-label": `where it stands: ${r.levels[i]?.name ?? ""}.` }));
        td.appendChild(doc.createTextNode(c));
        tr.appendChild(td);
      });
      body.appendChild(tr);
    }
    table.appendChild(body);
    wrap.appendChild(table);
    element.appendChild(wrap);
    const t = tallyRubric(r);
    if (t.unmarked < r.rows.length) {
      const foot = h(doc, "p", { class: "selfp-rb-foot" });
      if (r.scored) foot.appendChild(h(doc, "span", { class: "selfp-rb-score" }, `Score ${say(t.score)} of ${say(t.max)}`));
      r.levels.forEach((l, i) => {
        const k = t.counts[i] ?? 0;
        if (k) foot.appendChild(h(doc, "span", { class: "selfp-rb-count" }, h(doc, "b", undefined, String(k)), ` at ${l.name}`));
      });
      if (t.unmarked) foot.appendChild(h(doc, "span", { class: "selfp-rb-count" }, h(doc, "b", undefined, String(t.unmarked)), " not marked"));
      element.appendChild(foot);
    }
  }
  if (r.problems.length) {
    const first = r.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${r.problems.length > 1 ? ` (${r.problems.length - 1} more)` : ""}`));
  }
}

export function createRubricClient(): ClientPlugin {
  return {
    name: "rubric",
    hydrate(element) {
      const r = parseRubric(sourceOf(element));
      // No levels named, or no criteria: this is not a rubric, and the text stays as it was.
      if (r.levels.length < 2 || r.rows.length === 0) return;
      const doc = prepare(element, "rubric");
      element.setAttribute("contenteditable", "false");
      drawRubric(doc, element, r);
    },
  };
}
