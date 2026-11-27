/**
 * `hours`: a day as a ring, with what fills it. (Not called `clock`: the guide to writing a
 * plugin of your own uses that name for its example.)
 *
 *   ```hours
 *   # A nurse on days
 *   Sleep: 22:30 to 06:30
 *   > Shift: 07:00 to 19:30
 *   Pills: 8am, 8pm
 *   ```
 *
 * Each line is `What: 09:00 to 17:30`; times can be `7`, `7am`, `07:00`, `7.30pm`, `noon` or
 * `midnight`. A time alone is a moment, drawn as a dot, and several go with commas
 * (`Pills: 08:00, 20:00`, `Work: 9 to 12, 13 to 17`). Things whose times overlap sit on
 * separate rings. A line that says `12 hours` draws a twelve-hour face; a line that says `week`,
 * or any line that names days (`Work: Mon to Fri 09:00 to 17:30`), draws seven rows, Monday to
 * Sunday. ` | ` adds a note, `>` before a name lights it, and a `# Title` line first is a caption.
 *
 * Without the plugin the block is its own text: a list of things and their times.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, s, sourceOf } from "./dom.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const ALL = [0, 1, 2, 3, 4, 5, 6];

export interface ClockPart {
  /** Minutes from midnight; `to` is past 1440 when it runs over midnight, and equals `from` for a moment. */
  from: number;
  to: number;
  point: boolean;
  /** The days it is on, 0 for Monday. */
  days: number[];
  ring: number;
}

export interface ClockThing {
  name: string;
  note: string;
  /** Its days and times, in words. */
  said: string;
  parts: ClockPart[];
  lit: boolean;
  line: number;
}

export interface Clock {
  title: string;
  mode: "24" | "12" | "week";
  things: ClockThing[];
  rings: number;
  problems: { line: number; message: string }[];
}

/** Minutes from midnight for `7`, `7am`, `07:00`, `7.30pm`, `0730`, `noon` or `midnight`, or null. */
export function readTime(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(/\./g, (d, i: number, all: string) => (/\d/.test(all[i + 1] ?? "") ? ":" : ""));
  if (t === "noon" || t === "midday") return 720;
  if (t === "midnight") return 0;
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*(am|pm|h)?$/.exec(t);
  if (!m) return null;
  let hr = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3] === "am" || m[3] === "pm") {
    if (hr < 1 || hr > 12) return null;
    hr = (hr % 12) + (m[3] === "pm" ? 12 : 0);
  }
  return min > 59 || hr > 24 || (hr === 24 && min > 0) ? null : hr * 60 + min;
}

const dayOf = (w: string): number => (w.length < 3 ? -1 : DAYS.findIndex((d) => d.toLowerCase().startsWith(w.toLowerCase())));

/** The days of `Mon to Fri`, `Sat, Sun`, `weekdays`; a word it cannot read comes back as `bad`. */
export function readDays(text: string): { days: number[]; bad: string | null } {
  const t = text.trim().toLowerCase();
  if (/^(daily|every\s*day|all\s+week)$/.test(t)) return { days: ALL, bad: null };
  if (/^weekdays?$/.test(t)) return { days: [0, 1, 2, 3, 4], bad: null };
  if (/^weekends?$/.test(t)) return { days: [5, 6], bad: null };
  const days = new Set<number>();
  for (const piece of t.split(/\s*(?:,|&|\band\b)\s*/).filter(Boolean)) {
    const [a = "", b, extra] = piece.split(/\s+(?:to|until|through)\s+|\s*[-–]\s*/);
    const x = dayOf(a);
    const y = b === undefined ? x : dayOf(b);
    if (x < 0 || y < 0 || extra !== undefined) return { days: [], bad: x < 0 ? a : y < 0 ? (b as string) : piece };
    for (let d = x; ; d = (d + 1) % 7) {
      days.add(d);
      if (d === y) break;
    }
  }
  return { days: [...days].sort(), bad: null };
}

const two = (n: number) => String(n).padStart(2, "0");
export const sayTime = (m: number): string => `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}`;
/** `8 h 30 min`, `45 min`. */
export const sayLength = (m: number): string => [m >= 60 ? `${Math.floor(m / 60)} h` : "", m % 60 ? `${m % 60} min` : ""].filter(Boolean).join(" ") || "0 min";

/** How long a thing lasts in a day, or how many times it happens when it has only moments. */
export function lastsFor(t: ClockThing): string {
  const spans = t.parts.filter((p) => !p.point);
  if (!spans.length) return t.parts.length === 1 ? "once" : t.parts.length === 2 ? "twice" : `${t.parts.length} times`;
  return sayLength(spans.reduce((sum, p) => sum + p.to - p.from, 0));
}

type Piece = [number, number, number];
/** A part as day, start and end pieces that do not wrap, on a face of `cycle` minutes. */
function piecesOf(p: ClockPart, cycle: number, week: boolean): Piece[] {
  const len = p.to - p.from;
  const out: Piece[] = [];
  for (const d of week ? p.days : [0]) {
    const a = p.from % cycle;
    if (len >= cycle) out.push([d, 0, cycle]);
    else if (a + len <= cycle) out.push([d, a, a + len]);
    else out.push([d, a, cycle], [week ? (d + 1) % 7 : d, 0, a + len - cycle]);
  }
  return out;
}

export function parseClock(source: string): Clock {
  const out: Clock = { title: "", mode: "24", things: [], rings: 0, problems: [] };
  let week = false;
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (!out.title && !out.things.length && titleOf(t) !== null) {
      out.title = titleOf(t) as string;
      continue;
    }
    if (/^12[\s-]*(hours?|h|hour\s+face)$/i.test(t)) out.mode = "12";
    if (/^week$/i.test(t)) week = true;
    if (/^((12|24)[\s-]*(hours?|h|hour\s+face)|week)$/i.test(t)) continue;
    const lit = /^>\s+/.test(t);
    const [main = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    const m = /^(.*\S)\s*:\s+(\S.*)$/.exec(main);
    // Days first, when the line names them: `Mon to Fri 09:00 to 17:30`.
    const when = (m?.[2] ?? "").replace(/^from\s+/i, "");
    const dm = /^(?!noon|midday|midnight)([a-z][a-z\s,&–-]*?)\s+(?=\d|noon|midday|midnight)(.*)$/i.exec(when);
    const dayText = dm ? (dm[1] as string).trim() : "";
    const { days, bad: badDay } = dayText ? readDays(dayText) : { days: ALL, bad: null };
    let problem = !m ? `write each line as  What: 09:00 to 17:30  ("${t}" has no times after a colon)` : badDay !== null ? `"${badDay}" is not a day: write Mon to Fri, Sat, Sun, or weekdays` : "";
    const parts: ClockPart[] = [];
    for (const piece of problem ? [] : (dm ? (dm[2] as string) : when).split(/\s*,\s*|\s+and\s+/)) {
      const ends = piece.split(/\s+(?:to|until|till)\s+|\s*[-–]\s*/i);
      const a = readTime(ends[0] ?? "");
      const b = ends.length > 1 ? readTime(ends[1] ?? "") : a;
      if (a === null || b === null || ends.length > 2) problem = `"${a === null ? ends[0] : ends.length > 2 ? piece : ends[1]}" is not a time: write 07:00, 7am or 7.30pm`;
      else if (ends.length > 1 && a === b) problem = `"${m?.[1]}" starts and ends at ${sayTime(a)}: write two different times`;
      if (problem || a === null || b === null) break;
      // `0 to 24` is the whole day; otherwise an end before the start is the next morning.
      const len = ends.length > 1 ? ((b - a) % 1440 + 1440) % 1440 || 1440 : 0;
      parts.push({ from: a % 1440, to: (a % 1440) + len, point: ends.length === 1, days, ring: 0 });
    }
    if (problem || !m) {
      out.problems.push({ line, message: problem });
      continue;
    }
    if (dayText) week = true;
    const times = parts.map((p) => (p.point ? sayTime(p.from) : `${sayTime(p.from)} to ${sayTime(p.to)}`)).join(", ");
    out.things.push({ name: m[1] as string, note: note.join(" | "), said: dayText ? `${dayText} ${times}` : times, parts, lit, line });
  }
  if (week) out.mode = "week";
  // Each span takes the first ring (or lane) where it meets nothing already placed.
  const cycle = out.mode === "12" ? 720 : 1440;
  const rings: Piece[][] = [];
  for (const p of out.things.flatMap((th) => th.parts.filter((q) => !q.point))) {
    const mine = piecesOf(p, cycle, out.mode === "week");
    let r = rings.findIndex((ring) => !ring.some(([d, a, b]) => mine.some(([e, c, f]) => d === e && a < f && c < b)));
    if (r < 0) r = rings.push([]) - 1;
    rings[r]?.push(...mine);
    p.ring = r;
  }
  out.rings = rings.length;
  return out;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const at = (m: number, cycle: number, r: number): [number, number] => [r2(r * Math.sin((2 * Math.PI * m) / cycle)), r2(-r * Math.cos((2 * Math.PI * m) / cycle))];

function drawDial(doc: Document, c: Clock): SVGElement {
  const cycle = c.mode === "12" ? 720 : 1440;
  const svg = s(doc, "svg", { class: "selfp-ck-dial", viewBox: "-132 -132 264 264", role: "img", "aria-label": `A ${c.mode}-hour clock face, midnight at the top` });
  svg.appendChild(s(doc, "circle", { class: "selfp-ck-face", r: 104 }));
  const hours = cycle / 60;
  for (let i = 0; i < hours; i++) {
    const major = i % (hours / 4) === 0;
    const [x1, y1] = at(i * 60, cycle, 104);
    const [x2, y2] = at(i * 60, cycle, major ? 93 : 98);
    svg.appendChild(s(doc, "line", { class: `selfp-ck-tick${major ? " is-major" : ""}`, x1, y1, x2, y2 }));
    if (major) {
      const [x, y] = at(i * 60, cycle, 117);
      svg.appendChild(s(doc, "text", { class: "selfp-ck-hour", x, y: r2(y + 4), "text-anchor": "middle" }, String(c.mode === "12" && i === 0 ? 12 : i)));
    }
  }
  // Rings from just inside the dots inwards, narrower when there are many.
  const w = Math.min(12, 50 / Math.max(1, c.rings) - 3);
  c.things.forEach((th, i) => {
    const g = s(doc, "g", { class: `selfp-ck-thing${th.lit ? " is-lit" : ""}`, style: `--ck-c:${tone(i)}` });
    for (const p of th.parts) {
      if (p.point) {
        const [x, y] = at(p.from, cycle, 86);
        g.appendChild(s(doc, "circle", { class: "selfp-ck-dot", cx: x, cy: y, r: 4.5 }));
        continue;
      }
      const r = r2(76 - w / 2 - p.ring * (w + 3));
      const len = p.to - p.from;
      if (len >= cycle) {
        g.appendChild(s(doc, "circle", { class: "selfp-ck-arc", r, "stroke-width": r2(w) }));
        continue;
      }
      const [x1, y1] = at(p.from, cycle, r);
      const [x2, y2] = at(p.to, cycle, r);
      g.appendChild(s(doc, "path", { class: "selfp-ck-arc", d: `M${x1} ${y1}A${r} ${r} 0 ${len > cycle / 2 ? 1 : 0} 1 ${x2} ${y2}`, "stroke-width": r2(w) }));
    }
    svg.appendChild(g);
  });
  return svg;
}

function drawWeek(doc: Document, c: Clock): HTMLElement {
  const grid = h(doc, "div", { class: "selfp-ck-week", style: `--ck-lanes:${Math.max(1, c.rings)}`, "aria-hidden": "true" });
  const axis = h(doc, "div", { class: "selfp-ck-axis" });
  for (const hr of [0, 6, 12, 18, 24]) axis.appendChild(h(doc, "span", { class: `selfp-ck-at${hr === 0 ? " is-start" : hr === 24 ? " is-end" : ""}`, style: `left:${(hr / 24) * 100}%` }, `${two(hr)}:00`));
  grid.append(h(doc, "span"), axis);
  DAYS.forEach((day, d) => {
    const track = h(doc, "div", { class: "selfp-ck-track" });
    for (const hr of [6, 12, 18]) track.appendChild(h(doc, "i", { class: "selfp-ck-line", style: `left:${(hr / 24) * 100}%` }));
    c.things.forEach((th, i) => {
      for (const p of th.parts) {
        const style = (a: number, b: number) => `--ck-c:${tone(i)};left:${r2((a / 1440) * 100)}%;width:${r2(((b - a) / 1440) * 100)}%;top:${p.ring * 10 + 4}px`;
        if (p.point) {
          if (p.days.includes(d)) track.appendChild(h(doc, "i", { class: `selfp-ck-pip${th.lit ? " is-lit" : ""}`, style: `--ck-c:${tone(i)};left:${r2((p.from / 1440) * 100)}%` }));
          continue;
        }
        for (const [e, a, b] of piecesOf(p, 1440, true)) if (e === d) track.appendChild(h(doc, "i", { class: `selfp-ck-seg${th.lit ? " is-lit" : ""}`, style: style(a, b) }));
      }
    });
    grid.append(h(doc, "span", { class: "selfp-ck-day" }, day.slice(0, 3)), track);
  });
  return grid;
}

export function drawClock(doc: Document, element: Element, c: Clock): void {
  element.textContent = "";
  if (c.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, c.title));
  if (c.things.length) {
    const box = h(doc, "div", { class: `selfp-ck-box${c.mode === "week" ? " is-week" : ""}${c.things.some((t) => t.lit) ? " has-lit" : ""}` });
    box.appendChild(c.mode === "week" ? drawWeek(doc, c) : drawDial(doc, c));
    const legend = h(doc, "ul", { class: "selfp-ck-legend", role: "list", "aria-label": c.title || "What fills the day" });
    c.things.forEach((th, i) => {
      const li = h(doc, "li", { class: th.lit ? "is-lit" : undefined, style: `--ck-c:${tone(i)}`, "aria-label": `${th.name}: ${th.said}, ${lastsFor(th)}${th.note ? `. ${th.note}` : ""}` });
      li.append(h(doc, "i", { class: `selfp-ck-key${th.parts.every((p) => p.point) ? " is-dot" : ""}`, "aria-hidden": "true" }), h(doc, "b", { "aria-hidden": "true" }, th.name), h(doc, "span", { class: "selfp-ck-long", "aria-hidden": "true" }, lastsFor(th)), h(doc, "span", { class: "selfp-ck-said", "aria-hidden": "true" }, th.said));
      if (th.note) li.appendChild(h(doc, "span", { class: "selfp-ck-note", "aria-hidden": "true" }, th.note));
      legend.appendChild(li);
    });
    box.appendChild(legend);
    element.appendChild(box);
  }
  if (c.problems.length) {
    const first = c.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${c.problems.length > 1 ? ` (${c.problems.length - 1} more)` : ""}`));
  }
}

export function createClockClient(): ClientPlugin {
  return {
    name: "hours",
    hydrate(element) {
      const c = parseClock(sourceOf(element));
      // No line with a time: this is not a day, and the text stays as it was written.
      if (c.things.length === 0) return;
      const doc = prepare(element, "hours");
      element.setAttribute("contenteditable", "false");
      drawClock(doc, element, c);
    },
  };
}
