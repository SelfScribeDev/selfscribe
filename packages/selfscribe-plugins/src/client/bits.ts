/**
 * `bits`: the layout of a packet header, a file format, a register or a record. Named fields
 * with their widths, drawn as a ruled strip with the bit numbers above, wrapping into rows.
 *
 *   ```bits
 *   # IPv4 header, first two rows
 *   Version: 4
 *   IHL: 4 | header length in words
 *   Type of service: 8
 *   > Total length: 16
 *   Identification: 16
 *   Reserved: 1
 *   Don't fragment: 1
 *   More fragments: 1
 *   Fragment offset: 13
 *   ```
 *
 * Each line is `Name: width`, in bits; `2 bytes` and `4 bits` say which. A line that says
 * `bytes` counts the whole block in bytes. `row 16` puts 16 in a row (32 bits or 16 bytes when
 * nothing says). A field longer than what is left of its row carries on in the next, drawn
 * open at the break; many whole rows of one field are drawn as one row that says how many.
 * A width of `variable` fills the rest of its row with an open end. ` | note` is a small note
 * under the name. `>` before a name lights it. A `# Title` line first is a caption.
 *
 * The numbers above the strip count from the start of the whole, at each place a field
 * begins. A field too narrow for its name gets a letter, named in a key under the strip.
 * Without the plugin the block is its own text: a list of fields and their widths.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export interface BitsField {
  name: string;
  note: string;
  /** In the block's unit (bits or bytes); null for a field of no set width. */
  width: number | null;
  lit: boolean;
  line: number;
}

export interface BitsSeg {
  field: number;
  /** Where it starts in its row, and how many it covers, in units. */
  start: number;
  span: number;
  first: boolean;
  /** Open at the left (carried on from the row before) or the right (carries on). */
  openLeft: boolean;
  openRight: boolean;
}

export interface BitsRow {
  /** The offset of the row's start from the start of the whole; null once a field of no set width came before. */
  offset: number | null;
  segs: BitsSeg[];
  /** More than 0: one row standing for this many whole rows of one field. */
  skip: number;
}

export interface Bits {
  title: string;
  unit: "bit" | "byte";
  row: number;
  fields: BitsField[];
  rows: BitsRow[];
  /** Where the last field ends, or what comes before the first field of no set width. */
  total: number;
  open: boolean;
  problems: { line: number; message: string }[];
}

const plural = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? "" : "s"}`;

export function parseBits(source: string): Bits {
  const out: Bits = { title: "", unit: "bit", row: 0, fields: [], rows: [], total: 0, open: false, problems: [] };
  // Widths as read: a number and the unit it was given in, if any.
  const raw: { n: number | null; unit: "bit" | "byte" | ""; line: number }[] = [];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = out.fields.length === 0 && !out.title ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    if (/^(?:in\s+)?(bits|bytes)$/i.test(t)) {
      out.unit = /bytes/i.test(t) ? "byte" : "bit";
      continue;
    }
    const rw = /^(?:row|rows of)\s+(\d+)(?:\s+(?:bits?|bytes?))?$/i.exec(t);
    if (rw) {
      const n = Number(rw[1]);
      if (n >= 1 && n <= 128) out.row = n;
      else out.problems.push({ line, message: `a row can hold 1 to 128, not ${n}` });
      continue;
    }
    const lit = /^>\s+/.test(t);
    const m = /^(.*?\S)\s*:\s+(\S.*)$/.exec(lit ? t.replace(/^>\s+/, "") : t);
    const [width = "", ...note] = m ? cellsOf(m[2] as string) : [];
    const w = /^(\d+)\s*(bits?|b|bytes?|B|octets?)?$/.exec(width);
    const variable = /^(variable|any|\?|\.\.\.|…)$/i.test(width);
    if (!m || (!w && !variable) || (w && Number(w[1]) === 0)) {
      out.problems.push({ line, message: m ? `"${width}" is not a width: write a number, as  ${m[1]}: 8  or  ${m[1]}: 2 bytes` : `write each field as  Name: width  ("${t}" has no width after a colon)` });
      continue;
    }
    raw.push({ n: w ? Number(w[1]) : null, unit: !w || !w[2] ? "" : /^(bytes?|B|octets?)$/.test(w[2]) ? "byte" : "bit", line });
    out.fields.push({ name: m[1] as string, note: note.join(" | "), width: null, lit, line });
  }
  const per = out.unit === "byte" ? 8 : 1;
  out.row ||= out.unit === "byte" ? 16 : 32;
  out.fields.forEach((f, i) => {
    const r = raw[i] as (typeof raw)[number];
    if (r.n === null) return;
    const bits = r.n * ((r.unit || out.unit) === "byte" ? 8 : 1);
    if (bits % per) out.problems.push({ line: r.line, message: `"${f.name}" is not a whole number of bytes: in a block counted in bytes, write whole bytes` });
    f.width = Math.max(1, Math.round(bits / per));
  });
  layoutBits(out);
  return out;
}

/** Lays the fields into rows. */
function layoutBits(out: Bits): void {
  const R = out.row;
  let cur: BitsRow | null = null;
  let pos = 0;
  let offset: number | null = 0;
  const here = (): BitsRow => {
    if (cur && pos < R) return cur;
    cur = { offset, segs: [], skip: 0 };
    out.rows.push(cur);
    pos = 0;
    return cur;
  };
  out.fields.forEach((f, i) => {
    if (f.width === null) {
      here().segs.push({ field: i, start: pos, span: R - pos, first: true, openLeft: false, openRight: true });
      if (offset !== null) out.total = offset;
      out.open = true;
      offset = null;
      pos = R;
      return;
    }
    let left = f.width;
    let first = true;
    while (left > 0) {
      const row = here();
      if (pos === 0 && !first && left > 2 * R) {
        // Many whole rows of one field: one row says how many.
        const k = Math.floor((left - 1) / R);
        row.skip = k;
        row.segs.push({ field: i, start: 0, span: R, first: false, openLeft: true, openRight: true });
        left -= k * R;
        if (offset !== null) offset += k * R;
        pos = R;
        continue;
      }
      const take = Math.min(left, R - pos);
      row.segs.push({ field: i, start: pos, span: take, first, openLeft: !first, openRight: take < left });
      first = false;
      left -= take;
      pos += take;
      if (offset !== null) offset += take;
    }
  });
  if (!out.open) out.total = offset ?? 0;
}

// What fits is judged for a strip about 720 px wide on a page and 320 px on a phone.
const WIDE = 720;
const NARROW = 320;
const longest = (text: string): number => Math.max(...text.split(/\s+/).map((w) => w.length));
const nameFits = (name: string, cell: number): boolean => longest(name) * 7.3 + 10 <= cell;
const noteFits = (note: string, cell: number): boolean => !note || (longest(note) * 6.4 + 10 <= cell && note.length * 6.4 <= 2 * (cell - 10));
const letterOf = (i: number): string => String.fromCharCode(97 + (i % 26)) + (i >= 26 ? String(Math.floor(i / 26) + 1) : "");
const pct = (f: number): string => `${Number((f * 100).toFixed(3))}%`;

export function drawBits(doc: Document, element: Element, b: Bits): void {
  element.textContent = "";
  if (b.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, b.title));
  const R = b.row;
  const word = b.unit;
  const wrap = h(doc, "div", { class: "selfp-bt-wrap", role: "list", "aria-label": `${b.title || "Fields"}: ${plural(b.fields.length, "field")}, ${b.open ? "at least " : ""}${plural(b.total, word)}` });
  const key = h(doc, "div", { class: "selfp-bt-key", "aria-hidden": "true" });
  let keyOnWide = false;
  // Each field's name and note go in its widest piece.
  const widest = new Map<number, BitsSeg>();
  for (const row of b.rows) for (const sg of row.segs) if (!row.skip && sg.span > (widest.get(sg.field)?.span ?? 0)) widest.set(sg.field, sg);
  // Letters go first to the fields that have them on every page, so a page reads a, b, c.
  const letterFor = new Map<number, string>();
  const short = (px: number) => [...widest].filter(([i, sg]) => !letterFor.has(i) && !nameFits((b.fields[i] as BitsField).name, (sg.span * px) / R));
  for (const px of [WIDE, NARROW]) for (const [i] of short(px)) letterFor.set(i, letterOf(letterFor.size));
  b.rows.forEach((row, ri) => {
    const line = h(doc, "div", { class: `selfp-bt-row${row.skip ? " is-skip" : ""}`, role: "presentation", style: `--bt-n:${R}` });
    const nums = h(doc, "div", { class: "selfp-bt-nums", "aria-hidden": "true" });
    if (row.offset !== null && !row.skip) {
      const at = row.segs.map((sg) => sg.start);
      const end = row.segs[row.segs.length - 1];
      if (ri === b.rows.length - 1 && end && !end.openRight) at.push(end.start + end.span);
      // A number is left out where it would touch the one before; on a phone more are.
      const extent = (p: number, w: number, px: number): [number, number] => {
        const x = (p * px) / R;
        return p === 0 ? [x, x + w] : p === R ? [x - w, x] : [x - w / 2, x + w / 2];
      };
      let wideEnd = -Infinity;
      let narrowEnd = -Infinity;
      for (const p of at) {
        const said = String(row.offset + p);
        const w = said.length * 6.3 + 2;
        const [a, z] = extent(p, w, WIDE);
        if (a < wideEnd + 5 || a < 0 || z > WIDE) continue;
        wideEnd = z;
        const [c, d] = extent(p, w, NARROW);
        const crowd = c < narrowEnd + 5 || c < 0 || d > NARROW;
        if (!crowd) narrowEnd = d;
        nums.appendChild(h(doc, "span", { class: `selfp-bt-num${p === 0 ? " is-first" : p === R ? " is-last" : ""}${crowd ? " is-crowd" : ""}`, style: `left:${pct(p / R)}` }, said));
      }
    }
    const strip = h(doc, "div", { class: "selfp-bt-strip", role: "presentation" });
    for (const sg of row.segs) {
      const f = b.fields[sg.field] as BitsField;
      const wide = (sg.span * WIDE) / R;
      const narrow = (sg.span * NARROW) / R;
      const best = widest.get(sg.field) === sg;
      const fitN = nameFits(f.name, narrow);
      const fitW = nameFits(f.name, wide);
      const letter = best ? (letterFor.get(sg.field) ?? "") : "";
      if (best) {
        const noteN = noteFits(f.note, narrow);
        const noteW = noteFits(f.note, wide);
        if (!fitN || !noteN) {
          // The key names what the strip has no room for: on a phone only, when a page has room.
          const onWide = !fitW || !noteW;
          keyOnWide ||= onWide;
          const item = h(doc, "span", { class: `selfp-bt-keyitem${onWide ? "" : " is-phone"}`, style: `--bt-c:${tone(sg.field)}` });
          if (letter) item.appendChild(h(doc, "b", { class: "selfp-bt-keyletter" }, letter));
          item.appendChild(h(doc, "span", { class: "selfp-bt-keyname" }, f.name));
          if (f.note) item.appendChild(h(doc, "span", { class: "selfp-bt-keynote" }, f.note));
          key.appendChild(item);
        }
      }
      const cls = ["selfp-bt-field", f.lit ? "is-lit" : "", sg.start === 0 ? "is-start" : "", sg.start + sg.span === R ? "is-end" : "", sg.openLeft ? "is-open-left" : "", sg.openRight ? "is-open-right" : "", f.width === null ? "is-variable" : "", fitN ? "" : fitW ? "is-squeeze" : "is-tagged"];
      const start = row.offset === null ? null : row.offset + sg.start;
      const range = start === null || f.width === null ? "" : f.width === 1 ? `, ${word} ${start}` : `, ${word}s ${start} to ${start + f.width - 1}`;
      const said = `${f.name}: ${f.width === null ? "no set length" : plural(f.width, word)}${range}${f.note ? `. ${f.note}` : ""}`;
      const cell = h(doc, "div", {
        class: cls.filter(Boolean).join(" "),
        style: `grid-column:${sg.start + 1} / span ${sg.span};--bt-c:${tone(sg.field)}`,
        ...(sg.first ? { role: "listitem", tabindex: "0", "aria-label": said, title: said } : { "aria-hidden": "true" }),
      });
      cell.appendChild(h(doc, "span", { class: "selfp-bt-name" }, f.name));
      if (letter) cell.appendChild(h(doc, "span", { class: "selfp-bt-tag" }, letter));
      if (row.skip) cell.appendChild(h(doc, "span", { class: "selfp-bt-note" }, `${plural(row.skip * R, word)} more`));
      else if (best && f.note && noteFits(f.note, wide)) cell.appendChild(h(doc, "span", { class: `selfp-bt-note${noteFits(f.note, narrow) ? "" : " is-wide"}` }, f.note));
      strip.appendChild(cell);
    }
    line.append(nums, strip);
    wrap.appendChild(line);
  });
  element.appendChild(wrap);
  if (key.childNodes.length) {
    if (!keyOnWide) key.classList.add("is-phone");
    element.appendChild(key);
  }
  const bytes = b.unit === "bit" && b.total && b.total % 8 === 0 ? `, ${plural(b.total / 8, "byte")}` : "";
  element.appendChild(h(doc, "div", { class: "selfp-bt-foot" }, b.open ? `${plural(b.total, word)}${bytes} before the part of no set length.` : `${plural(b.total, word)}${bytes} in all.`));
  if (b.problems.length) {
    const first = b.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${b.problems.length > 1 ? ` (${b.problems.length - 1} more)` : ""}`));
  }
}

export function createBitsClient(): ClientPlugin {
  return {
    name: "bits",
    hydrate(element) {
      const b = parseBits(sourceOf(element));
      // No field with a width: this is not a layout, and the text stays as it was written.
      if (b.fields.length === 0) return;
      const doc = prepare(element, "bits");
      element.setAttribute("contenteditable", "false");
      drawBits(doc, element, b);
    },
  };
}
