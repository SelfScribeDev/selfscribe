/**
 * `status`: a status report, each workstream red, amber or green, with what is going on and who has it.
 *
 *   ```status
 *   # Programme status, week 12
 *   Payments: green | on track for the March release | Ana
 *   Mobile app: amber, slipping | two weeks behind after the design change | Ben
 *   Data migration: red | blocked on the supplier's export | Chloe
 *   Training: green, improving | first sessions done
 *   Website: done
 *   ```
 *
 * Each line is `Workstream: state | what is going on | owner`. A state is green, amber or red
 * (also on track, at risk, off track, ok, warning, blocked, or g, a, r), done, not started or
 * paused. After a comma it can take a trend: improving (or up), slipping (or down) or steady.
 * With two cells after the state the last is the owner. `>` before a name lights its row, a
 * bare line `worst first` sorts the rows red first, a `# Title` line first is a caption and a
 * line `=> ` is a conclusion.
 *
 * A bar above the rows shows how many are at each state. Without the plugin the block is its
 * own text: a list of workstreams and how each is doing.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export type StatusState = "red" | "amber" | "green" | "done" | "paused" | "todo";
export type StatusTrend = "up" | "down" | "steady";
export interface StatusRow {
  name: string;
  /** The state read, or null when it could not be read. */
  state: StatusState | null;
  /** The state as the writer put it (a lone letter said in full). */
  said: string;
  trend: StatusTrend | null;
  note: string;
  owner: string;
  lit: boolean;
  line: number;
}
export interface Status {
  title: string;
  rows: StatusRow[];
  worstFirst: boolean;
  verdict: string;
  problems: { line: number; message: string }[];
}

/** The states in the order they are counted and, with `worst first`, sorted; each with its usual word. */
export const STATE_ORDER: StatusState[] = ["red", "amber", "paused", "todo", "green", "done"];
const WORD: Record<StatusState, string> = { red: "red", amber: "amber", green: "green", done: "done", paused: "paused", todo: "not started" };
const STATES: [RegExp, StatusState][] = [
  [/^(?:green|g|on[\s-]track|ok|okay|good|fine)$/i, "green"],
  [/^(?:amber|a|yellow|at[\s-]risk|warning|watch)$/i, "amber"],
  [/^(?:red|r|off[\s-]track|blocked|critical|late)$/i, "red"],
  [/^(?:done|complete|completed|finished|delivered|closed)$/i, "done"],
  [/^(?:not\s+(?:yet\s+)?started|to\s?do|planned)$/i, "todo"],
  [/^(?:paused|on\s+hold|held|parked)$/i, "paused"],
];
const TRENDS: [RegExp, StatusTrend][] = [
  [/^(?:improving|up|better|rising|recovering|↑|↗)$/i, "up"],
  [/^(?:slipping|down|worse|worsening|falling|declining|↓|↘)$/i, "down"],
  [/^(?:steady|flat|stable|same|unchanged|holding|→)$/i, "steady"],
];
const TREND_WORD: Record<StatusTrend, string> = { up: "improving", down: "slipping", steady: "steady" };
const STATE_HELP = "write green, amber or red (or on track, at risk, off track), done, not started or paused";

const find = <T>(table: [RegExp, T][], text: string): T | null => table.find(([re]) => re.test(text.trim()))?.[1] ?? null;

/** A state and its trend, from `amber, slipping`, `amber slipping` or `amber`. */
export function readState(cell: string): { state: StatusState | null; trend: StatusTrend | null; said: string; badTrend: string } {
  const t = cell.trim();
  const comma = /^(.*?)\s*,\s*(.*)$/.exec(t);
  const space = /^(.*\S)\s+(\S+)$/.exec(t);
  const [head, tail] = comma ? [comma[1] as string, comma[2] as string] : find(STATES, t) === null && space && find(TRENDS, space[2] as string) ? [space[1] as string, space[2] as string] : [t, ""];
  const state = find(STATES, head);
  const trend = tail ? find(TRENDS, tail) : null;
  return { state, trend, said: state && head.length === 1 ? WORD[state] : head.toLowerCase(), badTrend: tail && !trend ? tail : "" };
}

export function parseStatus(source: string): Status {
  const out: Status = { title: "", rows: [], worstFirst: false, verdict: "", problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = !out.rows.length && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    if (/^worst[\s-]first$/i.test(t)) {
      out.worstFirst = true;
      continue;
    }
    if (/^=>(\s|$)/.test(t)) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [main = "", ...rest] = (lit ? t.replace(/^>\s+/, "") : t).split(/\s*\|\s*/);
    const m = /^(.*\S)\s*:\s*(\S.*)$/.exec(main);
    if (!m) {
      out.problems.push({ line, message: `write a workstream as  Payments: green | what is going on | owner  ("${t}" has no state after a colon)` });
      continue;
    }
    const st = readState(m[2] as string);
    if (!st.state) out.problems.push({ line, message: `"${st.said}" is not a state: ${STATE_HELP}` });
    if (st.badTrend) out.problems.push({ line, message: `"${st.badTrend}" is not a trend: write improving, slipping or steady after the comma` });
    const owner = rest.length >= 2 ? (rest.pop() as string) : "";
    out.rows.push({ name: m[1] as string, state: st.state, said: st.said, trend: st.trend, note: rest.filter(Boolean).join(" | "), owner, lit, line });
  }
  if (out.worstFirst) {
    const rank = (r: StatusRow) => (r.state ? STATE_ORDER.indexOf(r.state) : STATE_ORDER.length);
    out.rows = out.rows.map((r, i) => [r, i] as const).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([r]) => r);
  }
  return out;
}

/** How many rows are at each state, in the order of the summary bar, leaving out states no row has. */
export function countStates(st: Status): [StatusState, number][] {
  return (["red", "amber", "green", "done", "paused", "todo"] as StatusState[]).map((k) => [k, st.rows.filter((r) => r.state === k).length] as [StatusState, number]).filter(([, n]) => n > 0);
}

const ARROWS: Record<StatusTrend, string> = { up: "M2.5 9.5 9.5 2.5M4.5 2.5h5v5", down: "M2.5 2.5l7 7M9.5 4.5v5h-5", steady: "M1.5 6h9M7.5 3l3 3-3 3" };

export function drawStatus(doc: Document, element: Element, st: Status): void {
  element.textContent = "";
  if (st.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, st.title));
  // The legend says each state in the writer's own first word for it.
  const wordOf = (k: StatusState) => st.rows.find((r) => r.state === k && r.said.length > 1)?.said ?? WORD[k];
  const counts = countStates(st);
  if (counts.length) {
    const said = counts.map(([k, n]) => `${n} ${wordOf(k)}`).join(", ");
    const known = counts.reduce((a, [, n]) => a + n, 0);
    const sum = h(doc, "div", { class: "selfp-rag-sum", role: "img", "aria-label": `${known} workstream${known === 1 ? "" : "s"}: ${said}` });
    const bar = h(doc, "div", { class: "selfp-rag-bar", "aria-hidden": "true" });
    const legend = h(doc, "div", { class: "selfp-rag-legend", "aria-hidden": "true" });
    for (const [k, n] of counts) {
      bar.appendChild(h(doc, "i", { class: `selfp-rag-seg is-${k}`, style: `flex:${n} 1 0px` }));
      legend.appendChild(h(doc, "span", { class: `selfp-rag-key is-${k}` }, h(doc, "i", { class: "selfp-rag-dot" }), h(doc, "b", undefined, String(n)), ` ${wordOf(k)}`));
    }
    sum.append(bar, legend);
    element.appendChild(sum);
  }
  if (st.rows.length) {
    // The pill column is as wide as the longest word, so the arrows and names line up.
    const longest = Math.max(...st.rows.map((r) => r.said.length));
    const list = h(doc, "div", { class: "selfp-rag-list", role: "list", "aria-label": st.title || "Status of each workstream", style: `--rag-w:${Number(((6.44 * longest + 30) / 13.5).toFixed(2))}em` });
    for (const r of st.rows) {
      const label = `${r.name}: ${r.state ? r.said : `${r.said} (not a state)`}${r.trend ? `, ${TREND_WORD[r.trend]}` : ""}${r.note ? `. ${r.note}` : ""}${r.owner ? `. Owner: ${r.owner}` : ""}`;
      const row = h(doc, "div", { class: `selfp-rag-row is-${r.state ?? "unread"}${r.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": label });
      row.appendChild(h(doc, "span", { class: "selfp-rag-pill", "aria-hidden": "true" }, h(doc, "i", { class: "selfp-rag-dot" }), r.said));
      const trend = h(doc, "span", { class: `selfp-rag-trend${r.trend ? ` is-${r.trend}` : ""}`, "aria-hidden": "true" });
      if (r.trend) trend.appendChild(s(doc, "svg", { viewBox: "0 0 12 12", focusable: "false" }, s(doc, "path", { d: ARROWS[r.trend] })));
      row.append(trend, h(doc, "span", { class: "selfp-rag-name", "aria-hidden": "true" }, r.name));
      if (r.note) row.appendChild(h(doc, "span", { class: "selfp-rag-note", "aria-hidden": "true" }, r.note));
      if (r.owner) row.appendChild(h(doc, "span", { class: "selfp-rag-owner", "aria-hidden": "true" }, r.owner));
      list.appendChild(row);
    }
    element.appendChild(list);
  }
  if (st.verdict) element.appendChild(h(doc, "p", { class: "selfp-rag-verdict" }, st.verdict));
  if (st.problems.length) {
    const p = st.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${st.problems.length > 1 ? ` (${st.problems.length - 1} more)` : ""}`));
  }
}

export function createStatusClient(): ClientPlugin {
  return {
    name: "status",
    hydrate(element) {
      const st = parseStatus(sourceOf(element));
      // Not one state read: this is not a status report, and the text stays as it was written.
      if (!st.rows.some((r) => r.state)) return;
      const doc = prepare(element, "status");
      element.setAttribute("contenteditable", "false");
      drawStatus(doc, element, st);
    },
  };
}
