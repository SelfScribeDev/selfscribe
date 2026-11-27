/**
 * `okr`: objectives, the key results that measure them, and how far along each one is.
 *
 *   ```okr
 *   # Goals for the spring quarter
 *   Make sign-up effortless
 *     Time to sign up: from 3 min to 1 min, now 1.4 min
 *     Completion rate: 61% of 75%
 *     Support tickets about sign-up: from 40 to 10, now 12
 *   Grow in Germany
 *     Paying customers: 140 of 300
 *     German help pages: 22/30
 *     Local payment methods: not started | waiting on the bank
 *   ```
 *
 * A line with no indent is an objective; the indented lines under it (or lines that start
 * `- `) are its key results, each `Name: progress`. Progress is `now of target` (`140 of 300`,
 * `£40k of £100k`), `7/10`, `65%`, a grade such as `0.7`, `done` or `not started`; a result that
 * counts down, or starts above nought, is `from 40 to 10, now 12`. ` | ` adds a note, `>`
 * lights an objective or a result, a `# Title` line first is a caption and `=> ` a conclusion.
 *
 * Each result has a thin bar and its share; one at or past its target is done, one under 30%
 * is flagged at risk. Each objective shows the average of its results with a ring, and a line
 * under the block gives the whole. Without the plugin the block is its own text: an indented list.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";
import { readAmount } from "./waterfall.js";

export type OkrState = "done" | "risk" | "idle" | "going";
export interface OkrResult {
  name: string;
  /** How far along, 1 at the target; may pass 1 or fall below 0. */
  share: number;
  /** The figures as written, `140 of 300`, or "" when the share says it all. */
  figures: string;
  state: OkrState;
  note: string;
  lit: boolean;
  line: number;
}
export interface OkrObjective {
  name: string;
  note: string;
  lit: boolean;
  line: number;
  results: OkrResult[];
}
export interface Okr {
  title: string;
  objectives: OkrObjective[];
  verdict: string;
  problems: { line: number; message: string }[];
}

const HOW = "write 140 of 300, 7/10, 65%, done, or from 40 to 10, now 12";

/** How far along a result is, from its progress as written, or why it cannot be read. */
export function readProgress(text: string): { share: number; figures: string; idle?: boolean } | { error: string } {
  const t = text.trim();
  if (/^(done|complete|completed|achieved|met|finished)$/i.test(t)) return { share: 1, figures: "" };
  if (/^(not started|not yet started|none yet|to do)$/i.test(t)) return { share: 0, figures: "", idle: true };
  const ft = /^(?:from\s+)?(.+?)\s+to\s+(.+?)\s*[,;]?\s+(?:now|currently|at)\s+(.+)$/i.exec(t);
  if (ft) {
    const [a, b, c] = [ft[1], ft[2], ft[3]].map((x) => readAmount(x as string));
    if (!a || !b || !c) return { error: `"${t}" has a part that is not a number: write it as  from 40 to 10, now 12` };
    if (a.value === b.value) return { error: `"${t}" starts and ends at the same number` };
    return { share: (c.value - a.value) / (b.value - a.value), figures: `now ${ft[3]}, from ${ft[1]} to ${ft[2]}` };
  }
  const of = /^(.+?)\s*(?:\s(?:out\s+of|of)\s|\/)\s*(.+)$/i.exec(t);
  if (of) {
    const [a, b] = [readAmount(of[1] as string), readAmount(of[2] as string)];
    if (!a || !b) return { error: `"${t}" is not progress: ${HOW}` };
    if (b.value === 0) return { error: `"${t}" has a target of nought: write it as  from 40 to 0, now 12` };
    return { share: a.value / b.value, figures: `${of[1]} of ${of[2]}` };
  }
  const a = readAmount(t);
  if (a && a.post === "%") return { share: a.value / 100, figures: "" };
  if (a && !a.post && !a.pre && a.value >= 0 && a.value <= 1) return { share: a.value, figures: "" };
  if (a) return { error: `"${t}" has no target: write it as  ${t} of 300` };
  return { error: `"${t}" is not progress: ${HOW}` };
}

const capped = (v: number): number => Math.min(1, Math.max(0, v));
const mean = (vs: number[]): number | null => (vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null);
export const averageOf = (o: OkrObjective): number | null => mean(o.results.map((r) => capped(r.share)));
export const overallOf = (okr: Okr): number | null => mean(okr.objectives.map(averageOf).filter((v): v is number => v !== null));

export function parseOkr(source: string): Okr {
  const out: Okr = { title: "", objectives: [], verdict: "", problems: [] };
  const lines = linesOf(source);
  const indentOf = (text: string) => text.length - text.trimStart().length;
  // Objectives sit at the smallest indent of the block, whatever it is.
  const base = Math.min(...lines.filter((l) => !/^\s*(#\s|=>)/.test(l.text)).map((l) => indentOf(l.text)));
  let bulleted = false;
  const empty = (o: OkrObjective | undefined) => {
    if (o && !o.results.length) out.problems.push({ line: o.line, message: `"${o.name}" has no key results: indent them under it, as  Paying customers: 140 of 300` });
  };
  for (const { text, line } of lines) {
    let t = text.trim();
    const title = !out.objectives.length && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    if (/^=>(\s|$)/.test(t)) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    const indent = indentOf(text);
    const lit = /^>\s+/.test(t);
    if (lit) t = t.replace(/^>\s+/, "");
    const bullet = /^[-*•]\s+/.test(t);
    t = t.replace(/^[-*•]\s+/, "");
    const [main = "", ...notes] = t.split(/\s*\|\s*/);
    const last = out.objectives[out.objectives.length - 1];
    if (!(indent > base || (bullet && last && !bulleted))) {
      empty(last);
      bulleted = bullet;
      out.objectives.push({ name: main.replace(/\s*:$/, ""), note: notes.join(" | "), lit, line, results: [] });
      continue;
    }
    if (!last) {
      out.problems.push({ line, message: `"${t}" is a key result with no objective above it: write the objective first, with no indent` });
      continue;
    }
    const m = /^(.*\S)\s*:\s+(.*\S)$/.exec(main);
    const p = m ? readProgress(m[2] as string) : { error: `write a key result as  Paying customers: 140 of 300  ("${t}" has no colon)` };
    if ("error" in p) {
      out.problems.push({ line, message: p.error });
      continue;
    }
    const state: OkrState = p.share >= 1 - 1e-9 ? "done" : p.idle ? "idle" : p.share < 0.3 ? "risk" : "going";
    last.results.push({ name: (m as RegExpExecArray)[1] as string, share: p.share, figures: p.figures, state, note: notes.join(" | "), lit, line });
  }
  empty(out.objectives[out.objectives.length - 1]);
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

const pc = (v: number): string => `${Math.round(v * 100)}%`;
const STATE_WORD: Record<OkrState, string> = { done: "done", risk: "at risk", idle: "not started", going: "" };
const stateOf = (v: number): OkrState => (v >= 1 - 1e-9 ? "done" : v < 0.3 ? "risk" : "going");

function ring(doc: Document, v: number): SVGElement {
  const circle = (cls: string, extra: Record<string, string>) => s(doc, "circle", { class: cls, cx: "18", cy: "18", r: "15", pathLength: "100", ...extra });
  return s(
    doc,
    "svg",
    { class: `selfp-okr-ring is-${stateOf(v)}`, viewBox: "0 0 36 36", "aria-hidden": "true", focusable: "false" },
    circle("selfp-okr-track", {}),
    v > 0 ? circle("selfp-okr-arc", { "stroke-dasharray": `${Number((v * 100).toFixed(2))} 100`, transform: "rotate(-90 18 18)" }) : null,
  );
}

export function drawOkr(doc: Document, element: Element, okr: Okr): void {
  element.textContent = "";
  if (okr.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, okr.title));
  const all = okr.objectives.flatMap((o) => o.results);
  const overall = overallOf(okr);
  if (all.length) {
    const list = h(doc, "div", { class: "selfp-okr-list", role: "list", "aria-label": okr.title || "Objectives and key results" });
    for (const o of okr.objectives) {
      const avg = averageOf(o);
      const said = avg === null ? "no key results" : `${pc(avg)} on average over ${o.results.length} key result${o.results.length === 1 ? "" : "s"}`;
      const obj = h(doc, "div", { class: `selfp-okr-obj${o.lit ? " is-lit" : ""}`, role: "listitem", "aria-label": `Objective: ${o.name}, ${said}${o.note ? `. ${o.note}` : ""}` });
      const head = h(doc, "div", { class: "selfp-okr-head", "aria-hidden": "true" }, ring(doc, avg ?? 0));
      const name = h(doc, "span", { class: "selfp-okr-oname" }, h(doc, "b", undefined, o.name));
      if (o.note) name.appendChild(h(doc, "span", { class: "selfp-okr-note" }, o.note));
      head.append(name, h(doc, "span", { class: "selfp-okr-avg" }, avg === null ? "–" : pc(avg)));
      obj.appendChild(head);
      const krs = h(doc, "ul", { class: "selfp-okr-krs", role: "list" });
      for (const r of o.results) {
        const word = STATE_WORD[r.state];
        const meta = [r.figures, word, r.note].filter(Boolean);
        const li = h(doc, "li", { class: `selfp-okr-kr is-${r.state}${r.lit ? " is-lit" : ""}`, "aria-label": `${r.name}: ${[r.figures, pc(r.share), word].filter(Boolean).join(", ")}${r.note ? `. ${r.note}` : ""}` });
        const kname = h(doc, "span", { class: "selfp-okr-kname", "aria-hidden": "true" }, h(doc, "span", undefined, r.name));
        if (meta.length) {
          const m = h(doc, "span", { class: "selfp-okr-meta" });
          meta.forEach((x, i) => m.appendChild(h(doc, "span", { class: x === word ? "selfp-okr-word" : undefined }, `${i ? " · " : ""}${x}`)));
          kname.appendChild(m);
        }
        const bar = h(doc, "span", { class: "selfp-okr-bar", "aria-hidden": "true" }, h(doc, "i", { style: `width:${Number((capped(r.share) * 100).toFixed(2))}%` }));
        li.append(kname, bar, h(doc, "span", { class: "selfp-okr-pct", "aria-hidden": "true" }, pc(r.share)));
        krs.appendChild(li);
      }
      if (o.results.length) obj.appendChild(krs);
      list.appendChild(obj);
    }
    element.appendChild(list);
    if (overall !== null) {
      const done = all.filter((r) => r.state === "done").length;
      const risk = all.filter((r) => r.state === "risk").length;
      const n = okr.objectives.filter((o) => o.results.length).length;
      const foot = h(doc, "p", { class: "selfp-okr-total" }, h(doc, "span", undefined, "Overall ", h(doc, "b", undefined, pc(overall)), ` across ${n} objective${n === 1 ? "" : "s"} and ${all.length} key result${all.length === 1 ? "" : "s"}`));
      if (done) foot.appendChild(h(doc, "span", { class: "selfp-okr-tally is-done" }, `${done} done`));
      if (risk) foot.appendChild(h(doc, "span", { class: "selfp-okr-tally is-risk" }, `${risk} at risk`));
      element.appendChild(foot);
    }
  }
  if (okr.verdict) element.appendChild(h(doc, "p", { class: "selfp-okr-verdict" }, okr.verdict));
  if (okr.problems.length) {
    const p = okr.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${okr.problems.length > 1 ? ` (${okr.problems.length - 1} more)` : ""}`));
  }
}

export function createOkrClient(): ClientPlugin {
  return {
    name: "okr",
    hydrate(element) {
      const okr = parseOkr(sourceOf(element));
      // Not one key result read: these are not objectives, and the text stays as it was written.
      if (!okr.objectives.some((o) => o.results.length)) return;
      const doc = prepare(element, "okr");
      element.setAttribute("contenteditable", "false");
      drawOkr(doc, element, okr);
    },
  };
}
