/**
 * `anatomy`: one line (a command, an address, a formula, a sentence) taken apart, each part
 * underlined in its own colour and named on a line of its own below it, joined by a leader.
 *
 *   ```anatomy
 *   https://shop.example.com:8443/orders/42?expand=items
 *   https: scheme | how to talk to it
 *   shop.example.com: host | which machine
 *   8443: port
 *   /orders/42: path | which thing on it
 *   expand=items: query | how you want it
 *   ```
 *
 * The first line is the thing itself. Every line after it is `part: name | note`: the part is
 * found in the first line as written (the next place it occurs after the part before, so a
 * part that occurs twice is named in order). Put a part in `backticks` when it holds a colon
 * and a space. A `# Title` line first is a caption.
 *
 * Several lines, such as a short piece of code, are taken apart together when a line of three
 * dashes (`---`) ends them: every line above it is the thing, kept as indented, and the parts
 * below it are found through those lines in the same way, in order. Each line's labels sit
 * under that line, so the lines below move down to make room.
 *
 * The labels step down from right to left, so no leader crosses another. Without the plugin
 * the block is its own text: the line, then what each part of it is.
 */

import type { ClientPlugin } from "selfscribe/client";
import { ensureBlockStyle } from "./block-style.js";
import { CSS } from "./anatomy.css.js";
import { h, prepare, sourceOf } from "./dom.js";
import { tone } from "./tones.js";

export interface AnatomyPart {
  text: string;
  name: string;
  note: string;
  /** Where it starts in the subject, in characters, and how many it covers. */
  start: number;
  length: number;
  line: number;
  /** Which line of the subject it is on (0 for the first), and where in that line it starts. */
  row: number;
  column: number;
}

export interface Anatomy {
  title: string;
  /** The thing taken apart; its lines joined by a line break when there are several. */
  subject: string;
  /** The subject's lines. */
  lines: string[];
  /** In the order they stand in the subject. */
  parts: AnatomyPart[];
  problems: { line: number; message: string }[];
}

const CUT = /^\s*-{3,}\s*$/;

/** Reads an anatomy. Never fails: a part it cannot find is a problem, and the rest is drawn. */
export function parseAnatomy(source: string): Anatomy {
  const out: Anatomy = { title: "", subject: "", lines: [], parts: [], problems: [] };
  const raw = source.split(/\r?\n/).map((l) => l.replace(/\t/g, "  ").replace(/\s+$/, ""));
  const said = (from: number) => raw.findIndex((l, i) => i >= from && l.trim() !== "");
  let first = said(0);
  if (first >= 0 && /^#\s+\S/.test(raw[first] as string)) {
    out.title = (raw[first] as string).replace(/^#\s+/, "");
    first = said(first + 1);
  }
  // Nothing, or a --- with nothing above it: nothing to take apart.
  if (first < 0 || CUT.test(raw[first] as string)) return out;
  const cut = raw.findIndex((l, i) => i > first && CUT.test(l));
  let labels = first + 1;
  if (cut > first) {
    // Several lines: all of them down to the `---`, the indent they share taken off.
    const block = raw.slice(first, cut);
    while (block.length && !(block[block.length - 1] as string).trim()) block.pop();
    const indent = Math.min(...block.filter((l) => l.trim()).map((l) => (/^ */.exec(l)?.[0] ?? "").length));
    out.lines = block.map((l) => l.slice(indent));
    labels = cut + 1;
  } else out.lines = [(raw[first] as string).replace(/^\s+/, "")];
  out.subject = out.lines.join("\n");
  const where = out.lines.length > 1 ? "the lines above the ---" : "the first line";
  let cursor = 0;
  raw.forEach((line, i) => {
    const ln = i + 1;
    if (i < labels || !line.trim()) return;
    // `part: name | note`, the part in backticks when it holds ": " itself.
    const m = /^\s*`([^`]+)`\s*:\s*(.*)$/.exec(line) ?? /^\s*(.+?):(?:\s+(.*))?$/.exec(line);
    if (!m) return void out.problems.push({ line: ln, message: `write a part as  part: what it is  (and "${line.trim()}" has no colon)` });
    const text = m[1] as string;
    const [name = "", ...rest] = (m[2] ?? "").split(" | ");
    let start = out.subject.indexOf(text, cursor);
    if (start < 0) start = out.subject.indexOf(text);
    if (start < 0) return void out.problems.push({ line: ln, message: `"${text}" is not in ${where}` });
    const clash = out.parts.find((p) => start < p.start + p.length && p.start < start + text.length);
    if (clash) return void out.problems.push({ line: ln, message: `"${text}" overlaps "${clash.text}": name parts that do not share letters` });
    const before = out.subject.slice(0, start);
    const row = before.split("\n").length - 1;
    out.parts.push({ text, name: name.trim(), note: rest.join(" | ").trim(), start, length: text.length, line: ln, row, column: start - (before.lastIndexOf("\n") + 1) });
    cursor = Math.max(cursor, start + text.length);
  });
  out.parts.sort((a, b) => a.start - b.start);
  return out;
}

const ROW = 28;

export function drawAnatomy(doc: Document, element: Element, a: Anatomy): void {
  element.textContent = "";
  const several = a.lines.length > 1;
  const box = h(doc, "div", { class: "selfp-an-box", role: "figure", "aria-label": a.title || (several ? `${a.lines.length} lines, in ${a.parts.length} parts` : `${a.subject}, in ${a.parts.length} parts`) });
  if (a.title) box.appendChild(h(doc, "div", { class: "selfp-an-title" }, a.title));
  const inner = h(doc, "div", { class: `selfp-an-inner${several ? " is-lines" : ""}` });
  const linked: HTMLElement[][] = a.parts.map(() => []);
  a.lines.forEach((text, row) => {
    // This line, its parts marked in it.
    const subject = h(doc, "div", { class: "selfp-an-subject" });
    const mine = [...a.parts.keys()].filter((i) => (a.parts[i] as AnatomyPart).row === row);
    let at = 0;
    for (const i of mine) {
      const p = a.parts[i] as AnatomyPart;
      if (p.column > at) subject.appendChild(doc.createTextNode(text.slice(at, p.column)));
      const span = h(doc, "span", { class: "selfp-an-part", style: `--an-c:${tone(i)}`, tabindex: "0", "aria-label": `${p.text}: ${p.name}${p.note ? `. ${p.note}` : ""}` }, p.text);
      subject.appendChild(span);
      linked[i]?.push(span);
      at = p.column + p.length;
    }
    if (at < text.length) subject.appendChild(doc.createTextNode(text.slice(at)));
    inner.appendChild(subject);
    if (several && mine.length === 0) return;

    // Its labels: the last part's first, so each leader runs down to the left of the labels above it.
    const rows = h(doc, "div", { class: "selfp-an-rows", style: `height:${mine.length * ROW + 6}px`, "aria-hidden": "true" });
    [...mine].reverse().forEach((i, k) => {
      const p = a.parts[i] as AnatomyPart;
      const mid = p.column + p.length / 2;
      const lead = h(doc, "div", { class: "selfp-an-lead", style: `--an-c:${tone(i)};left:${mid}ch;height:${k * ROW + ROW / 2 + 6}px` });
      const label = h(doc, "div", { class: "selfp-an-label", style: `--an-c:${tone(i)};left:${mid}ch;top:${k * ROW + 6}px` });
      const words = h(doc, "span", { class: "selfp-an-words" });
      words.appendChild(h(doc, "b", { class: "selfp-an-name" }, p.name || p.text));
      if (p.note) words.appendChild(h(doc, "span", { class: "selfp-an-note" }, p.note));
      label.appendChild(words);
      rows.append(lead, label);
      linked[i]?.push(lead, label);
    });
    inner.appendChild(rows);
  });
  box.appendChild(inner);
  element.appendChild(box);

  // Pointing at a part or its label lights the pair and quiets the rest.
  linked.forEach((group) => {
    const on = (yes: boolean) => () => {
      inner.classList.toggle("has-on", yes);
      for (const el of group) el.classList.toggle("is-on", yes);
    };
    for (const el of group) {
      el.addEventListener("mouseenter", on(true));
      el.addEventListener("mouseleave", on(false));
      el.addEventListener("focus", on(true));
      el.addEventListener("blur", on(false));
    }
  });

  if (a.problems.length) {
    const first = a.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-an-problem", role: "note" }, `Line ${first.line}: ${first.message}.${a.problems.length > 1 ? ` (${a.problems.length - 1} more)` : ""}`));
  }
}

export function createAnatomyClient(): ClientPlugin {
  return {
    name: "anatomy",
    hydrate(element) {
      const a = parseAnatomy(sourceOf(element));
      // Nothing to take apart: the text stays as it was written.
      if (!a.subject || (a.parts.length === 0 && a.problems.length === 0)) return;
      const doc = prepare(element, "anatomy");
      ensureBlockStyle(element, "anatomy", CSS);
      element.setAttribute("contenteditable", "false");
      drawAnatomy(doc, element, a);
    },
  };
}
