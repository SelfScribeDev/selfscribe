/**
 * `funnel`: how many are left at each stage, and the share that went on from one to the next.
 *
 *   ```funnel
 *   # From visit to paying customer
 *   Visited the site: 12,000
 *   Signed up: 1,800
 *   > Started a trial: 950 | the week we changed the welcome email
 *   Paid: 240
 *   ```
 *
 * Each line is `Stage: how many`, from the first stage to the last. Each stage is a bar,
 * centred, as wide as its share of the largest, with its name and amount over it; between two
 * stages the narrowing band says what share went on (`15% went on`), and from the third stage
 * on each also says its share of the first (`2% overall`). A stage larger than the one before
 * is drawn as it is and said quietly. `>` before a name lights it, ` | ` adds a note, a line
 * `=> ` is a conclusion and a `# Title` line first is a caption.
 *
 * The words sit over the bar rather than in it, so a stage that is 0.1% of the first keeps a
 * readable label over a sliver of bar (never thinner than 3 px).
 *
 * Without the plugin the block is its own text: a list of stages with their numbers.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf } from "./tones.js";
import { type AmountStyle, readAmount, sayAmount, styleOf } from "./waterfall.js";

export interface FunnelStage {
  name: string;
  note: string;
  value: number;
  lit: boolean;
  line: number;
}

export interface Funnel {
  title: string;
  stages: FunnelStage[];
  style: AmountStyle;
  verdict: string;
  problems: { line: number; message: string }[];
}

export function parseFunnel(source: string): Funnel {
  const out: Funnel = { title: "", stages: [], style: styleOf([]), verdict: "", problems: [] };
  const seen: AmountStyle[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (out.stages.length === 0 && !out.title) {
      const title = titleOf(t);
      if (title !== null) {
        out.title = title;
        continue;
      }
    }
    if (/^=>(\s|$)/.test(t)) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [main = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const m = /^(.*\S)\s*:\s*(\S.*)$/.exec(main.replace(/^[-*]\s+/, ""));
    const amt = m ? readAmount(m[2] as string) : null;
    if (!m || !amt) {
      out.problems.push({ line, message: m ? `"${m[2]}" is not a number: write it as 1,800 or 12k` : `write a stage as  Stage: how many  ("${t}" has no number after a colon)` });
      continue;
    }
    if (amt.value < 0) {
      out.problems.push({ line, message: `a stage cannot hold fewer than none ("${m[2]}")` });
      continue;
    }
    seen.push(amt);
    out.stages.push({ name: m[1] as string, note: note.join(" | "), value: amt.value, lit, line });
  }
  out.style = styleOf(seen);
  return out;
}

/** A share as a reader wants it: `15%`, `2.4%`, `0.12%`. */
export function sayShare(f: number): string {
  const p = f * 100;
  if (p === 0) return "0%";
  return `${p >= 10 ? Math.round(p) : p >= 1 ? Number(p.toFixed(1)) : Number(p.toPrecision(2))}%`;
}

const pct = (n: number) => Number(n.toFixed(2));

export function drawFunnel(doc: Document, element: Element, f: Funnel): void {
  element.textContent = "";
  if (f.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, f.title));
  const n = f.stages.length;
  if (n) {
    const max = Math.max(...f.stages.map((s) => s.value));
    const width = (v: number) => (max > 0 ? pct((v / max) * 100) : 0);
    const first = f.stages[0] as FunnelStage;
    const last = f.stages[n - 1] as FunnelStage;
    const said = (v: number) => sayAmount(v, f.style);
    const label = f.title || `${n} stages, from ${first.name}, ${said(first.value)}, to ${last.name}, ${said(last.value)}`;
    const list = h(doc, "div", { class: `selfp-fn-list${f.stages.some((s) => s.lit) ? " has-lit" : ""}`, role: "list", "aria-label": label });
    f.stages.forEach((s, i) => {
      const prev = f.stages[i - 1];
      const words: string[] = [`${s.name}: ${said(s.value)}`];
      let more = false;
      if (prev) {
        // The band between two stages narrows from the one to the other.
        const a = width(prev.value);
        const b = width(s.value);
        const clip = `polygon(${pct(50 - a / 2)}% 0,${pct(50 + a / 2)}% 0,${pct(50 + b / 2)}% 100%,${pct(50 - b / 2)}% 100%)`;
        more = s.value > prev.value;
        const rate = prev.value > 0 ? sayShare(s.value / prev.value) : "";
        const says = !rate ? "none came in" : more ? `${rate}, more than the stage before` : `${rate} went on`;
        if (rate) words.push(`${rate} of ${prev.name}${more ? ", more than the stage before" : ""}`);
        const step = h(doc, "div", { class: `selfp-fn-step${more ? " is-more" : ""}`, "aria-hidden": "true" });
        step.append(h(doc, "i", { class: "selfp-fn-neck", style: `clip-path:${clip};-webkit-clip-path:${clip}` }), h(doc, "span", { class: "selfp-fn-rate" }, says));
        list.appendChild(step);
      }
      const overall = i >= 2 && first.value > 0 ? sayShare(s.value / first.value) : "";
      if (overall) words.push(`${overall} of ${first.name}`);
      if (s.note) words.push(s.note);
      // Deeper as the funnel narrows, so the end reads strongest.
      const depth = Math.round(16 + (n > 1 ? (20 * i) / (n - 1) : 0));
      const stage = h(doc, "div", { class: `selfp-fn-stage${s.lit ? " is-lit" : ""}${more ? " is-more" : ""}`, role: "listitem", style: `--fn-k:${depth}%`, "aria-label": words.join(", ") });
      stage.appendChild(h(doc, "i", { class: "selfp-fn-bar", style: `width:${width(s.value)}%`, "aria-hidden": "true" }));
      const text = h(doc, "span", { class: "selfp-fn-words", "aria-hidden": "true" });
      text.append(h(doc, "b", { class: "selfp-fn-name" }, s.name), h(doc, "span", { class: "selfp-fn-said" }, said(s.value)));
      if (overall) text.appendChild(h(doc, "span", { class: "selfp-fn-all" }, `${overall} overall`));
      if (s.note) text.appendChild(h(doc, "span", { class: "selfp-fn-note" }, s.note));
      stage.appendChild(text);
      list.appendChild(stage);
    });
    element.appendChild(list);
  }
  if (f.verdict) element.appendChild(h(doc, "p", { class: "selfp-fn-verdict" }, f.verdict));
  if (f.problems.length) {
    const p = f.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${f.problems.length > 1 ? ` (${f.problems.length - 1} more)` : ""}`));
  }
}

export function createFunnelClient(): ClientPlugin {
  return {
    name: "funnel",
    hydrate(element) {
      const f = parseFunnel(sourceOf(element));
      // No stage with a number: this is not a funnel, and the text stays as it was written.
      if (f.stages.length === 0) return;
      const doc = prepare(element, "funnel");
      element.setAttribute("contenteditable", "false");
      drawFunnel(doc, element, f);
    },
  };
}
