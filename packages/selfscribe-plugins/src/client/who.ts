/**
 * `who`: tasks against people, with each person's part in each task. A responsibility grid.
 *
 *   ```who
 *   # Launching the spring menu
 *   | Ana | Ben | Chloe | Dev
 *   Write the dishes: does | signs off | asked | told
 *   Price the menu: Ana asked | Ben does, signs off | - | told
 *   Print the cards: R | A | | I
 *   ```
 *
 * The first line names the people, each after a bar. Each line after is `Task: part | part`,
 * one cell a person in the same order. A part is a letter, R, A, C or I, or the plain words
 * does (or owns), signs off (or approves), asked (or consulted) and told (or informed); `-` or
 * an empty cell is no part. A cell that starts with a person's name goes to that person
 * wherever it stands, and one person can have two parts (`does, signs off` or `R/A`). `>`
 * before a task lights it. A `# Title` line first is a caption.
 *
 * Each part is a small coloured badge with its letter, and a legend under the grid says what
 * the letters mean. A task that no one does, or that more than one person signs off, is
 * flagged under its name. Without the plugin the block is its own text: who does what.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf, tone } from "./tones.js";

export type WhoPart = "R" | "A" | "C" | "I";
export interface WhoRow {
  task: string;
  /** Each person's parts, in the order of the people. */
  parts: WhoPart[][];
  /** What is wrong with the task, in words: no one does it, two sign it off. */
  flags: string[];
  lit: boolean;
  line: number;
}
export interface Who {
  title: string;
  people: string[];
  rows: WhoRow[];
  problems: { line: number; message: string }[];
}

const ORDER: WhoPart[] = ["R", "A", "C", "I"];
/** What each letter says, and the tone it is drawn in. */
export const PART_WORDS: Record<WhoPart, [string, number]> = { R: ["does the work", 1], A: ["signs it off", 3], C: ["asked before", 2], I: ["told after", 4] };
const WORDS: [RegExp, WhoPart][] = [
  [/^(signs?\s+(?:it\s+)?off|sign-?off|approves?|approver|accountable)\b/, "A"],
  [/^(does|do|doer|responsible|owns?|owner)\b/, "R"],
  [/^(asked|ask|consulted|consults?|consult)\b/, "C"],
  [/^(told|tell|informed|informs?)\b/, "I"],
];
const bars = (t: string): string[] => t.split(/\s*\|\s*/).map((c) => c.trim());

/** The parts a cell gives, or the words it could not read. */
export function readParts(cell: string): { parts: WhoPart[]; unread: string } {
  const parts: WhoPart[] = [];
  const said = cell.trim();
  let rest = said.toLowerCase();
  if (/^[-–—]?$/.test(rest)) return { parts, unread: "" };
  while (rest) {
    rest = rest.replace(/^(?:[,/+&;]|and\b|\s)+/, "");
    if (!rest) break;
    const letter = /^([raci])(?=$|[\s,/+&;])/.exec(rest);
    const word = letter ? null : WORDS.find(([re]) => re.test(rest));
    if (!letter && !word) return { parts, unread: said.slice(said.length - rest.length) };
    const part = letter ? ((letter[1] as string).toUpperCase() as WhoPart) : (word as [RegExp, WhoPart])[1];
    if (!parts.includes(part)) parts.push(part);
    rest = rest.slice(letter ? 1 : ((word as [RegExp, WhoPart])[0].exec(rest) as RegExpExecArray)[0].length);
  }
  return { parts: parts.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)), unread: "" };
}

export function parseWho(source: string): Who {
  const out: Who = { title: "", people: [], rows: [], problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.people.length) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
      if (t.startsWith("|")) {
        out.people = bars(t.replace(/^\|\s*/, "").replace(/\s*\|$/, "")).filter(Boolean);
        continue;
      }
      out.problems.push({ line, message: "name the people first, each after a bar:  | Ana | Ben | Chloe" });
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s*(.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    if (!m) {
      out.problems.push({ line, message: `write a task as  Task: does | signs off | told  ("${t}" has no colon)` });
      continue;
    }
    const task = m[1] as string;
    const cells = (m[2] as string) ? bars(m[2] as string) : [];
    if (cells.length > out.people.length) out.problems.push({ line, message: `"${task}" has ${cells.length} cells for ${out.people.length} people` });
    const parts: WhoPart[][] = out.people.map(() => []);
    // Longest names first, so "Ann" is not found at the start of "Anna".
    const byLength = out.people.map((p, i) => [p.toLowerCase(), i] as const).sort((a, b) => b[0].length - a[0].length);
    cells.forEach((cell, i) => {
      const low = cell.toLowerCase();
      const named = byLength.find(([p]) => low === p || low.startsWith(`${p} `) || low.startsWith(`${p}:`));
      const who = named ? named[1] : i;
      if (who >= out.people.length) return;
      const read = readParts(named ? cell.slice(named[0].length).replace(/^:/, "") : cell);
      if (read.unread) out.problems.push({ line, message: `"${read.unread}" is not a part: write R, A, C or I, or does, signs off, asked or told` });
      for (const p of read.parts) if (!parts[who]?.includes(p)) parts[who]?.push(p);
    });
    for (const p of parts) p.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    const doers = parts.filter((p) => p.includes("R")).length;
    const signers = parts.filter((p) => p.includes("A")).length;
    const flags = [doers === 0 ? "no one does it" : "", signers > 1 ? `${signers} people sign it off` : ""].filter(Boolean);
    out.rows.push({ task, parts, flags, lit, line });
  }
  return out;
}

function badge(doc: Document, p: WhoPart, hidden = false): HTMLElement {
  const [words, k] = PART_WORDS[p];
  return h(doc, "span", { class: "selfp-wh-badge", style: `--wh-c:${tone(k)}`, role: hidden ? undefined : "img", "aria-label": hidden ? undefined : words, "aria-hidden": hidden ? "true" : undefined }, p);
}

export function drawWho(doc: Document, element: Element, w: Who): void {
  element.textContent = "";
  if (w.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, w.title));
  if (w.people.length && w.rows.length) {
    const wrap = h(doc, "div", { class: "selfp-wh-wrap", role: "region", tabindex: "0", "aria-label": w.title || `Who does what: ${w.rows.length} tasks, ${w.people.length} people` });
    const table = h(doc, "table", { class: "selfp-wh-table" });
    const head = h(doc, "tr");
    head.appendChild(h(doc, "td", { class: "selfp-wh-corner" }));
    for (const p of w.people) head.appendChild(h(doc, "th", { scope: "col" }, p));
    table.appendChild(h(doc, "thead", undefined, head));
    const body = h(doc, "tbody");
    for (const r of w.rows) {
      const tr = h(doc, "tr", { class: [r.flags.length ? "is-flagged" : "", r.lit ? "is-lit" : ""].filter(Boolean).join(" ") || undefined });
      const th = h(doc, "th", { scope: "row" }, h(doc, "span", { class: "selfp-wh-task" }, r.task));
      for (const f of r.flags) th.appendChild(h(doc, "span", { class: "selfp-wh-flag" }, f));
      tr.appendChild(th);
      for (const parts of r.parts) {
        const td = h(doc, "td");
        for (const p of parts) td.appendChild(badge(doc, p));
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    table.appendChild(body);
    wrap.appendChild(table);
    element.appendChild(wrap);
    const used = ORDER.filter((p) => w.rows.some((r) => r.parts.some((ps) => ps.includes(p))));
    if (used.length) {
      const legend = h(doc, "ul", { class: "selfp-wh-legend", "aria-label": "What the letters mean" });
      for (const p of used) legend.appendChild(h(doc, "li", undefined, badge(doc, p, true), ` ${PART_WORDS[p][0]}`));
      element.appendChild(legend);
    }
  }
  if (w.problems.length) {
    const first = w.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${w.problems.length > 1 ? ` (${w.problems.length - 1} more)` : ""}`));
  }
}

export function createWhoClient(): ClientPlugin {
  return {
    name: "who",
    hydrate(element) {
      const w = parseWho(sourceOf(element));
      // No people named, or no tasks: this is not a grid, and the text stays as it was written.
      if (w.people.length === 0 || w.rows.length === 0) return;
      const doc = prepare(element, "who");
      element.setAttribute("contenteditable", "false");
      drawWho(doc, element, w);
    },
  };
}
