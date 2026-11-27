/**
 * `score`: a weighted decision matrix, options scored against criteria that matter differently.
 *
 *   ```score
 *   # Which supplier
 *   | Northgate | Harrow & Co | *Bexley
 *   Price (weight 3): 4 | 3 | 5
 *   Quality (weight 5): 5 | 4 | 3
 *   Delivery time (weight 2): 3 | 5 | 4
 *   Support: 4 | 4 | 2
 *   => Bexley: the cheapest, and quality can be written into the contract.
 *   ```
 *
 * The first line names the options, each after a bar; `*` before one marks the one chosen.
 * Each line after is `Criterion: score | score | score`, one score an option, with a weight
 * written `(weight 3)`, `x3` or `[3]` after the name (no weight counts as 1). Scores are on the
 * writer's own scale: the largest score seen, or a bare line `out of 5`. `>` before a criterion
 * lights its row, a `# Title` line first is a caption and `=> ` a conclusion.
 *
 * Each score has a faint bar behind it; the total row gives each option's weighted sum and its
 * share of the most it could score, and the top option's column is tinted. A chosen option
 * that is not the top one is said so. Without the plugin the block is its own text: a table.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export interface ScoreRow {
  name: string;
  weight: number;
  /** One score an option, null where none was written or it is not a number. */
  scores: (number | null)[];
  lit: boolean;
  line: number;
}
export interface Score {
  title: string;
  options: string[];
  /** Which option is the one chosen, or -1. */
  chosen: number;
  /** The top of the scale: the one stated, or the largest score seen. */
  scale: number;
  rows: ScoreRow[];
  verdict: string;
  problems: { line: number; message: string }[];
}

const N = String.raw`(\d+(?:\.\d+)?)`;
const WEIGHT = new RegExp(String.raw`^(.*?\S)(?:\s*\(\s*(?:weight|w|x|×)?\s*:?\s*${N}\s*%?\s*\)|\s*\[\s*(?:weight\s*)?${N}\s*%?\s*\]|\s+[x×]\s*${N}|\s*,?\s+weight\s+${N})$`, "i");
const SCALE = new RegExp(String.raw`^(?:scored\s+|scores?\s+)?(?:out\s+of|scale(?:\s+of)?|(?:from\s+)?[01]\s+to)\s+${N}$`, "i");

/** A criterion's name and weight: `Price (weight 3)`, `Price x3`, `Price [3]`, or `Price` at 1. */
export function readCriterion(text: string): { name: string; weight: number } {
  const m = WEIGHT.exec(text.trim());
  if (!m) return { name: text.trim(), weight: 1 };
  return { name: m[1] as string, weight: Number(m[2] ?? m[3] ?? m[4] ?? m[5]) };
}

export function parseScore(source: string): Score {
  const out: Score = { title: "", options: [], chosen: -1, scale: 0, rows: [], verdict: "", problems: [] };
  let stated = 0;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const scale = SCALE.exec(t);
    if (scale) {
      stated = Number(scale[1]);
      continue;
    }
    if (!out.options.length) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
      if (t.startsWith("|")) {
        out.options = t.replace(/^\|\s*/, "").replace(/\s*\|$/, "").split(/\s*\|\s*/).map((o, i) => {
          if (!o.startsWith("*")) return o;
          out.chosen = i;
          return o.replace(/^\*\s*/, "");
        });
        continue;
      }
      out.problems.push({ line, message: "name the options first, each after a bar:  | Northgate | Harrow & Co | Bexley" });
      continue;
    }
    if (/^=>(\s|$)/.test(t)) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*\S)\s*:\s*(.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    if (!m) {
      out.problems.push({ line, message: `write a criterion as  Price (weight 3): 4 | 3 | 5  ("${t}" has no colon)` });
      continue;
    }
    const { name, weight } = readCriterion(m[1] as string);
    const cells = (m[2] as string).split(/\s*\|\s*/);
    if (cells.length > out.options.length) out.problems.push({ line, message: `"${name}" has ${cells.length} scores for ${out.options.length} options` });
    const scores = out.options.map((o, i) => {
      const c = (cells[i] ?? "").trim();
      const n = /^(\d+(?:\.\d+)?)(?:\s*\/\s*\d+(?:\.\d+)?)?$/.exec(c);
      if (n) return Number(n[1]);
      out.problems.push({ line, message: /^[-–—?]?$/.test(c) ? `"${name}" has no score for ${o}: write a number in each cell` : `"${c}" is not a score for ${o} under "${name}": write a number` });
      return null;
    });
    out.rows.push({ name, weight, scores, lit, line });
  }
  const seen = out.rows.flatMap((r) => r.scores.filter((v): v is number => v !== null));
  out.scale = stated || Math.max(1, ...seen);
  if (stated) {
    for (const r of out.rows) {
      r.scores.forEach((v, i) => {
        if (v !== null && v > stated) out.problems.push({ line: r.line, message: `"${r.name}" scores ${v} for ${out.options[i]}, above the top of the scale, ${stated}` });
      });
    }
    out.problems.sort((a, b) => a.line - b.line);
  }
  return out;
}

const num = (v: number): string => String(Number(v.toFixed(2)));

/** Each option's weighted sum, the most any option could score, and the options at the top. */
export function totalsOf(sc: Score): { totals: number[]; max: number; top: number[] } {
  const totals = sc.options.map((_, i) => sc.rows.reduce((sum, r) => sum + r.weight * (r.scores[i] ?? 0), 0));
  const max = sc.rows.reduce((sum, r) => sum + r.weight * sc.scale, 0);
  const best = Math.max(...totals);
  return { totals, max, top: totals.flatMap((t, i) => (Math.abs(t - best) < 1e-9 ? [i] : [])) };
}

const and = (names: string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export function drawScore(doc: Document, element: Element, sc: Score): void {
  element.textContent = "";
  if (sc.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, sc.title));
  const n = sc.options.length;
  const { totals, max, top } = totalsOf(sc);
  const share = (v: number) => (max > 0 ? `${Math.round((v / max) * 100)}%` : "–");
  const tied = top.length > 1;
  const weighted = sc.rows.some((r) => r.weight !== 1);
  if (n && sc.rows.length) {
    const wrap = h(doc, "div", { class: "selfp-scr-wrap", role: "region", tabindex: "0", "aria-label": sc.title || `${n} options scored against ${sc.rows.length} criteria` });
    const table = h(doc, "table", { class: "selfp-scr-table", style: `--scr-n:${n}` });
    const col = (i: number, extra = "") => [top.includes(i) && max > 0 ? "is-top" : "", i === sc.chosen ? "is-chosen" : "", extra].filter(Boolean).join(" ") || undefined;
    const head = h(doc, "tr", undefined, h(doc, "td", { class: "selfp-scr-corner" }, `scored out of ${num(sc.scale)}`));
    sc.options.forEach((o, i) => {
      const th = h(doc, "th", { scope: "col", class: col(i), style: `width:${Number((62 / n).toFixed(2))}%` }, h(doc, "span", { class: "selfp-scr-opt" }, o));
      if (top.includes(i) && max > 0) th.appendChild(h(doc, "span", { class: "selfp-scr-tag is-top" }, tied ? "tied top" : "top score"));
      if (i === sc.chosen) th.appendChild(h(doc, "span", { class: "selfp-scr-tag is-chosen" }, "chosen"));
      head.appendChild(th);
    });
    table.appendChild(h(doc, "thead", undefined, head));
    const body = h(doc, "tbody");
    for (const r of sc.rows) {
      const th = h(doc, "th", { scope: "row" }, h(doc, "span", undefined, r.name));
      if (weighted) th.appendChild(h(doc, "span", { class: "selfp-scr-w", role: "img", "aria-label": `weight ${num(r.weight)}` }, `×${num(r.weight)}`));
      const tr = h(doc, "tr", { class: r.lit ? "is-lit" : undefined }, th);
      r.scores.forEach((v, i) => {
        const f = v === null ? 0 : Math.min(1, v / sc.scale);
        tr.appendChild(h(doc, "td", { class: col(i, v === null ? "is-missing" : ""), style: `--scr-f:${Number(f.toFixed(4))}` }, v === null ? "–" : num(v)));
      });
      body.appendChild(tr);
    }
    table.appendChild(body);
    const foot = h(doc, "tr", undefined, h(doc, "th", { scope: "row" }, h(doc, "span", undefined, weighted ? "Weighted total" : "Total"), h(doc, "span", { class: "selfp-scr-of" }, `of ${num(max)}`)));
    totals.forEach((t, i) => foot.appendChild(h(doc, "td", { class: col(i) }, h(doc, "b", undefined, num(t)), h(doc, "span", { class: "selfp-scr-share" }, share(t)))));
    table.appendChild(h(doc, "tfoot", undefined, foot));
    wrap.appendChild(table);
    element.appendChild(wrap);
    if (max > 0) {
      const names = top.map((i) => sc.options[i] as string);
      const best = totals[top[0] as number] as number;
      const said = tied ? `A tie at the top: ${and(names)}, ${num(best)} of ${num(max)} (${share(best)}) each.` : `${names[0]} scores highest: ${num(best)} of ${num(max)} (${share(best)}).`;
      const sum = h(doc, "p", { class: "selfp-scr-sum" }, h(doc, "span", undefined, said));
      if (sc.chosen >= 0 && !top.includes(sc.chosen)) {
        sum.appendChild(h(doc, "span", { class: "selfp-scr-though" }, `${sc.options[sc.chosen]} is chosen, though ${and(names)} score${names.length === 1 ? "s" : ""} higher.`));
      }
      element.appendChild(sum);
    }
  }
  if (sc.verdict) {
    const p = h(doc, "p", { class: "selfp-scr-verdict" });
    // `Name: why` puts the name forward.
    const m = /^([^:]{1,40}):\s+(.*)$/.exec(sc.verdict);
    if (m) p.append(h(doc, "b", undefined, `${m[1]}:`), ` ${m[2]}`);
    else p.textContent = sc.verdict;
    element.appendChild(p);
  }
  if (sc.problems.length) {
    const p = sc.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${p.line}: ${p.message}.${sc.problems.length > 1 ? ` (${sc.problems.length - 1} more)` : ""}`));
  }
}

export function createScoreClient(): ClientPlugin {
  return {
    name: "score",
    hydrate(element) {
      const sc = parseScore(sourceOf(element));
      // No options named, or nothing scored: this is not a matrix, and the text stays as it was.
      if (sc.options.length < 2 || sc.rows.length === 0) return;
      const doc = prepare(element, "score");
      element.setAttribute("contenteditable", "false");
      drawScore(doc, element, sc);
    },
  };
}
