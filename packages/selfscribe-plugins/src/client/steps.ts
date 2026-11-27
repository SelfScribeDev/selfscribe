/**
 * `steps`: a process in a few numbered stages, drawn across the page: a disc for each stage
 * joined by a line, its name under the disc and what happens under that.
 *
 *   ```steps
 *   # How we work with you
 *   [x] Brief | we agree what is wanted and what it costs | 1 week
 *   [x] Design | two directions, one round of changes | 2 weeks
 *   > Build | weekly previews | 6 weeks
 *   Launch | we stay for a month after
 *   ```
 *
 * One stage a line, `Name | what happens`, or `Name: what happens`; a third cell is a time or
 * a length (`2 weeks`, `March`), set small above the disc, and so is a second cell that is
 * only a length (`Survey | 2 weeks`). `[x]` before a stage marks it done
 * (the disc is filled with a tick and the line up to it is solid), `>` or `[>]` marks the one
 * under way (ringed), and once any stage is marked the rest are to come (quiet). With no
 * marks every stage is drawn alike. A number written before a stage (`1.`) is dropped. A
 * `# Title` line first is a caption.
 *
 * With more than five stages, or on a phone, the stages run down the page instead, the discs
 * down the left; the stylesheet does this, from a class set by the count and a media rule.
 * This is the presentational cousin of `trail`, and its marks are trail's. Without the plugin
 * the block is its own text: a numbered list of stages.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

/** `plain` when no stage in the block is marked: a process described, not progress. */
export type StepState = "done" | "now" | "todo" | "plain";
export interface Step { name: string; what: string; when: string; state: StepState; line: number }
export interface Steps {
  title: string;
  steps: Step[];
  problems: { line: number; message: string }[];
}

const SAY: Record<StepState, string> = { done: "done", now: "under way", todo: "to come", plain: "" };
const LENGTH = /^(?:about |up to |~)?\d+(?:[.,]\d+)?(?:\s*(?:-|to)\s*\d+)?\s*(?:mins?|minutes?|hrs?|hours?|h|days?|d|wks?|weeks?|w|months?|years?|yrs?)$/i;
const MARKS: Record<string, StepState> ={ x: "done", X: "done", ">": "now", " ": "todo", "": "todo" };

export function parseSteps(source: string): Steps {
  const out: Steps = { title: "", steps: [], problems: [] };
  let marked = false;
  for (const { text, line } of linesOf(source)) {
    let t = text.trim();
    const title = titleOf(t);
    if (title !== null && !out.title && !out.steps.length) {
      out.title = title;
      continue;
    }
    // `1. [x] Brief`, `[x] 1. Brief`, `> Build` and `[>] Build` all read.
    let state: StepState | null = null;
    const m = /^(?:\d{1,2}[.)]\s+)?(?:(>)\s+)?(?:\[([xX> ]?)\]\s*)?(?:(>)\s+)?(?:\d{1,2}[.)]\s+)?/.exec(t) as RegExpExecArray;
    if (m[2] !== undefined) state = MARKS[m[2]] ?? "todo";
    else if (m[1] || m[3]) state = "now";
    t = t.slice(m[0].length);
    let cells = t.split(/\s*\|\s*/);
    const said = /^([^:]{1,60}?)\s*:\s+(\S.*)$/.exec(t);
    if (cells.length === 1 && said) cells = [said[1] as string, said[2] as string];
    // `Survey | 2 weeks`: a second cell that is only a length is the time.
    if (cells.length === 2 && LENGTH.test(cells[1] as string)) cells = [cells[0] as string, "", cells[1] as string];
    const [name = "", what = "", when = "", ...extra] = cells;
    if (!name) {
      out.problems.push({ line, message: `a stage needs a name before its bar, as  Design | two directions  ("${text.trim()}" has none)` });
      continue;
    }
    if (extra.length) out.problems.push({ line, message: `"${name}" has ${cells.length} cells: write  Name | what happens | when  (the rest is added to what happens)` });
    out.steps.push({ name, what: [what, ...extra].filter(Boolean).join(", "), when, state: state ?? "todo", line });
    if (state !== null) marked = true;
  }
  // No stage marked at all: a process described, every stage alike.
  if (!marked) for (const s of out.steps) s.state = "plain";
  return out;
}

const on = (s: Step | undefined) => s !== undefined && (s.state === "done" || s.state === "now");

export function drawSteps(doc: Document, element: Element, st: Steps): void {
  element.textContent = "";
  if (st.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, st.title));
  const n = st.steps.length;
  const done = st.steps.filter((s) => s.state === "done").length;
  const timed = st.steps.some((s) => s.when);
  const tracked = st.steps.some((s) => s.state !== "plain");
  const list = h(doc, "ol", {
    class: `selfp-stp-list${n > 5 ? " is-down" : ""}${timed ? " has-time" : ""}`,
    style: `--stp-n:${n}`,
    "aria-label": `${st.title || "A process"}: ${n} stages${tracked ? `, ${done} done` : ""}`,
  });
  st.steps.forEach((s, i) => {
    const cls = ["selfp-stp-stage", `is-${s.state}`, on(s) ? "in-on" : "", on(st.steps[i + 1]) ? "out-on" : "", i === 0 ? "is-first" : "", i === n - 1 ? "is-last" : ""].filter(Boolean).join(" ");
    const words = `Stage ${i + 1} of ${n}, ${s.name}${s.what ? `: ${s.what}` : ""}.${s.when ? ` ${s.when}.` : ""}${SAY[s.state] ? ` ${SAY[s.state].charAt(0).toUpperCase()}${SAY[s.state].slice(1)}.` : ""}`;
    const li = h(doc, "li", { class: cls, "aria-label": words });
    if (timed) li.appendChild(h(doc, "span", { class: "selfp-stp-time", "aria-hidden": "true" }, s.when));
    li.appendChild(h(doc, "span", { class: "selfp-stp-rail", "aria-hidden": "true" }, h(doc, "span", { class: "selfp-stp-disc" }, h(doc, "span", { class: "selfp-stp-n" }, String(i + 1)))));
    li.appendChild(h(doc, "b", { class: "selfp-stp-name", "aria-hidden": "true" }, s.name));
    if (s.what) li.appendChild(h(doc, "span", { class: "selfp-stp-what", "aria-hidden": "true" }, s.what));
    list.appendChild(li);
  });
  element.appendChild(list);
  if (st.problems.length) {
    const first = st.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${st.problems.length > 1 ? ` (${st.problems.length - 1} more)` : ""}`));
  }
}

export function createStepsClient(): ClientPlugin {
  return {
    name: "steps",
    hydrate(element) {
      const st = parseSteps(sourceOf(element));
      // One stage or none is not a process: the text stays as it was written.
      if (st.steps.length < 2) return;
      const doc = prepare(element, "steps");
      element.setAttribute("contenteditable", "false");
      drawSteps(doc, element, st);
    },
  };
}
