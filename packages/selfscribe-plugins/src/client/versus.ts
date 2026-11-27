/**
 * `versus`: two or more choices side by side, compared point by point.
 *
 *   ```versus
 *   | A server database | *One file | Plain files
 *   Setup: - a server to run | + nothing | + nothing
 *   Many writers at once: + yes | ~ one at a time | - no
 *   Backups: a dump or a replica | copy the file | copy the folder
 *   => One file: the app has one writer, and a backup is a copy.
 *   ```
 *
 * The first line names the choices, each after a bar; `*` before one marks the one chosen.
 * Each line after is `Point: what the first does | the second | the third`. A cell that
 * starts with `+` is a strength, `-` a weakness and `~` in between; `yes` and `no` alone
 * count as `+` and `-`. A line that starts `=>` is the verdict, set under the comparison.
 * A `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text, which reads as a list of points.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { linesOf, titleOf } from "./tones.js";

export type VersusMark = "good" | "bad" | "mixed" | null;

export interface VersusCell {
  text: string;
  mark: VersusMark;
}

export interface Versus {
  title: string;
  options: string[];
  /** Which option is the one chosen, or -1. */
  chosen: number;
  rows: { point: string; cells: VersusCell[]; line: number }[];
  verdict: string;
  problems: { line: number; message: string }[];
}

const MARK_OF: Record<string, VersusMark> = { "+": "good", "-": "bad", "~": "mixed" };
const MARK_WORD: Record<string, string> = { good: "a strength", bad: "a weakness", mixed: "in between" };
const split = (text: string): string[] => text.split(/\s*\|\s*/).map((c) => c.trim());

export function parseCell(raw: string): VersusCell {
  const m = /^([+\-~])(?:\s+(.*))?$/.exec(raw);
  if (m) return { text: m[2] ?? "", mark: MARK_OF[m[1] as string] ?? null };
  return { text: raw, mark: /^yes$/i.test(raw) ? "good" : /^no$/i.test(raw) ? "bad" : null };
}

export function parseVersus(source: string): Versus {
  const out: Versus = { title: "", options: [], chosen: -1, rows: [], verdict: "", problems: [] };
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (out.options.length === 0) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
      if (t.startsWith("|")) {
        out.options = split(t.replace(/^\|\s*/, "").replace(/\s*\|$/, "")).map((o, i) => {
          if (!o.startsWith("*")) return o;
          out.chosen = i;
          return o.replace(/^\*\s*/, "");
        });
        continue;
      }
      out.problems.push({ line, message: "name the choices first, each after a bar:  | This | That" });
      continue;
    }
    if (t.startsWith("=>")) {
      out.verdict = t.replace(/^=>\s*/, "");
      continue;
    }
    const m = /^(.*?\S)\s*:\s+(.*)$/.exec(t);
    if (!m) {
      out.problems.push({ line, message: `write a point as  Point: this | that  ("${t}" has no colon)` });
      continue;
    }
    const cells = split(m[2] as string).map(parseCell);
    if (cells.length > out.options.length) out.problems.push({ line, message: `"${m[1]}" has ${cells.length} answers for ${out.options.length} choices` });
    out.rows.push({ point: m[1] as string, cells: out.options.map((_, i) => cells[i] ?? { text: "", mark: null }), line });
  }
  return out;
}

export function drawVersus(doc: Document, element: Element, v: Versus): void {
  element.textContent = "";
  if (v.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, v.title));
  if (v.options.length && v.rows.length) {
    const wrap = h(doc, "div", { class: "selfp-vs-wrap" });
    const table = h(doc, "table", { class: "selfp-vs-table" });
    const head = h(doc, "tr");
    head.appendChild(h(doc, "td", { class: "selfp-vs-corner" }));
    v.options.forEach((o, i) => {
      const th = h(doc, "th", { scope: "col", class: i === v.chosen ? "is-chosen" : undefined }, o);
      if (i === v.chosen) th.appendChild(h(doc, "span", { class: "selfp-vs-pick" }, "chosen"));
      head.appendChild(th);
    });
    table.appendChild(h(doc, "thead", undefined, head));
    const body = h(doc, "tbody");
    v.rows.forEach((r, k) => {
      const tr = h(doc, "tr");
      tr.appendChild(h(doc, "th", { scope: "row" }, r.point));
      r.cells.forEach((c, i) => {
        const cls = [c.mark ? `is-${c.mark}` : "", i === v.chosen ? "is-chosen" : "", k === v.rows.length - 1 ? "is-last" : ""].filter(Boolean).join(" ");
        const td = h(doc, "td", { class: cls || undefined });
        if (c.mark) td.appendChild(h(doc, "span", { class: "selfp-vs-mark", role: "img", "aria-label": MARK_WORD[c.mark] ?? "" }));
        td.appendChild(doc.createTextNode(c.text));
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    element.appendChild(wrap);
  }
  if (v.verdict) {
    const p = h(doc, "p", { class: "selfp-vs-verdict" });
    // `Name: why` puts the name forward.
    const m = /^([^:]{1,40}):\s+(.*)$/.exec(v.verdict);
    if (m) p.append(h(doc, "b", undefined, m[1] as string), doc.createTextNode(` ${m[2]}`));
    else p.textContent = v.verdict;
    element.appendChild(p);
  }
  if (v.problems.length) {
    const first = v.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${v.problems.length > 1 ? ` (${v.problems.length - 1} more)` : ""}`));
  }
}

export function createVersusClient(): ClientPlugin {
  return {
    name: "versus",
    hydrate(element) {
      const v = parseVersus(sourceOf(element));
      // No choices named: this is not a comparison, and the text stays as it was written.
      if (v.options.length < 2) return;
      const doc = prepare(element, "versus");
      element.setAttribute("contenteditable", "false");
      drawVersus(doc, element, v);
    },
  };
}
