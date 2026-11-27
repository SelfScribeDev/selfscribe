/**
 * `agenda`: a meeting's agenda, with each item's time worked out.
 *
 *   ```agenda
 *   # Board meeting, 12 March
 *   starts 09:30
 *   Welcome and apologies | Chair | 5 min
 *   Minutes of the last meeting | Chair | 10 min
 *   > Finance report | Ana Ruiz | 25 min | paper 3
 *   Break | 15 min
 *   Strategy for next year | Ben Marsh | 45 min
 *   Any other business | 10 min
 *   ```
 *
 * A line `starts 09:30` (or `start: 9.30am`, `from 2pm`) says when it begins. Each item is
 * `Title | who | how long | note`, the cells after the title in any order: a length of time
 * (`25 min`, `1 h`, `1h 30`, `45`) is the length, a clock time (`10:15`, `2pm`) pins the item's
 * start, the first other cell is who and the next a note. Each start is worked out from the
 * start and the lengths before it. A pinned time the items before it have already passed is
 * flagged, and a gap before one is shown as free time. Breaks (break, lunch, coffee, interval)
 * are drawn quieter and are not numbered. `>` before a title lights it, and a `# Title` line
 * first is a caption. With no start line the lengths and their total are shown. A line
 * `approximate` (or `times are approximate`) shows only the times written, such as
 * `10:30 | Welcome`, works out no other time, end or total, and says the times are approximate.
 * A cell like `covers: fire exits` is a note, a second line of small text; a cell in square
 * brackets, `[Training]`, is a small label saying what kind of item it is; and a line
 * `no numbers` leaves the items unnumbered.
 *
 * Without the plugin the block is its own text: an agenda, one item a line.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";
import { readTime } from "./hours.js";
import { linesOf, titleOf } from "./tones.js";

export interface AgendaItem {
  title: string;
  who: string;
  note: string;
  /** A cell in square brackets, `[Training]`: what kind of item it is, drawn as a small label. */
  tag: string;
  /** Minutes, or null when no length is given. */
  length: number | null;
  /** The time it is set for, in minutes from midnight, or null. */
  pinned: number | null;
  /** When it starts, worked out; null when that is not known. */
  start: number | null;
  /** Free minutes just before it, left by a pinned time. */
  free: number;
  /** In words, a pinned time the items before it run past; or "". */
  clash: string;
  isBreak: boolean;
  /** Its number among the items that are not breaks; 0 for a break. */
  number: number;
  lit: boolean;
  line: number;
}

export interface Agenda {
  title: string;
  start: number | null;
  /** Times are said as `9.30am` rather than `09:30`, as the start was written. */
  twelve: boolean;
  /** Only the times written are shown, and no end or total is worked out. */
  approximate: boolean;
  /** Items are numbered, unless a line `no numbers` says not. */
  numbered: boolean;
  items: AgendaItem[];
  end: number | null;
  /** Minutes in all, free time included. */
  total: number;
  problems: { line: number; message: string }[];
}

/** Minutes for `25 min`, `1 h`, `1h 30`, `1.5 hours` or a bare `45`; null when it is not a length. */
export function readLength(raw: string): number | null {
  const t = raw.trim();
  const m = /^(?:(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?))?\s*(?:(\d+(?:\.\d+)?)\s*(?:m|mins?|minutes?)?)?$/i.exec(t);
  if (!t || !m || (!m[1] && !m[2])) return null;
  const v = Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
  return v > 0 ? v : null;
}

/** Minutes from midnight for a clock time in a cell (`10:15`, `10.15`, `2pm`, `noon`), or null. A bare number is a length, not a time. */
export function readClock(raw: string): number | null {
  const m = /^(?:at\s+)?(\d{1,2}[:.]\d{2}\s*(?:am|pm)?|\d{1,2}\s*(?:am|pm)|noon|midday)$/i.exec(raw.trim());
  return m ? readTime((m[1] as string).replace(/\s+/g, "")) : null;
}

/** `09:30`, or `9.30am` when times are said on a twelve-hour clock. */
export function sayClock(min: number, twelve = false): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const hr = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  return twelve ? `${hr % 12 || 12}${m % 60 ? `.${mm}` : ""}${hr < 12 ? "am" : "pm"}` : `${String(hr).padStart(2, "0")}:${mm}`;
}

/** `25 min`, `1 h`, `1 h 30 min`; in full words for a screen reader. */
export function sayLength(min: number, full = false): string {
  const hr = Math.floor(min / 60);
  const rest = min % 60;
  if (full) return [hr ? `${hr} hour${hr > 1 ? "s" : ""}` : "", rest ? `${rest} minute${rest > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ");
  return hr ? `${hr} h${rest ? ` ${rest} min` : ""}` : `${rest} min`;
}

const BREAK = /^(?:(?:short|comfort|coffee|tea|lunch)\s+)?(?:break|lunch|coffee|tea|interval|recess)(?:\s+break)?$/i;
const START = /^(?:starts?|starting|begins?|from)(?:\s+at)?\s*:?\s+(\S.*)$|^(?:starts?|begins?):\s*(\S.*)$/i;
const APPROX = /^(?:(?:all\s+)?times\s+are\s+)?approx(?:imate|\.)?(?:\s+times)?\.?$/i;

export function parseAgenda(source: string): Agenda {
  const out: Agenda = { title: "", start: null, twelve: false, approximate: false, numbered: true, items: [], end: null, total: 0, problems: [] };
  let said = "";
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    const title = !out.title && !out.items.length && out.start === null ? titleOf(t) : null;
    if (title !== null) {
      out.title = title;
      continue;
    }
    if (APPROX.test(t) || /^(?:no|without) numbers$|^not numbered$/i.test(t)) {
      if (APPROX.test(t)) out.approximate = true;
      else out.numbered = false;
      continue;
    }
    const st = t.includes("|") ? null : START.exec(t);
    if (st) {
      const at = (st[1] ?? st[2] ?? "").trim();
      const v = readTime(at);
      if (v !== null) {
        out.start = v;
        said = at;
        continue;
      }
      if (/\d/.test(at)) {
        out.problems.push({ line, message: `"${at}" is not a time: write  starts 09:30  or  starts 2pm` });
        continue;
      }
    }
    const lit = /^>\s+/.test(t);
    const parts = (lit ? t.replace(/^>\s+/, "") : t).split(/\s*\|\s*/).map((c) => c.trim());
    // `10:30 | Welcome`: a time first is the item's time, and the title comes after it.
    if (parts.length > 1 && readClock(parts[0] as string) !== null) parts.push(parts.shift() as string);
    const [name = "", ...cells] = parts;
    if (!name) {
      out.problems.push({ line, message: `give the item a title before the first bar ("${t}")` });
      continue;
    }
    const item: AgendaItem = { title: name, who: "", note: "", tag: "", length: null, pinned: null, start: null, free: 0, clash: "", isBreak: BREAK.test(name.replace(/[.!:]+$/, "")), number: 0, lit, line };
    const words: string[] = [];
    const notes: string[] = [];
    for (const c of cells.filter(Boolean)) {
      const len = readLength(c);
      const at = len === null ? readClock(c) : null;
      if (len !== null) {
        if (item.length === null) item.length = len;
        else out.problems.push({ line, message: `"${name}" has two lengths, ${sayLength(item.length)} and "${c}": keep one` });
      } else if (at !== null) {
        if (item.pinned === null) item.pinned = at;
        else out.problems.push({ line, message: `"${name}" has two times, ${sayClock(item.pinned)} and "${c}": keep one` });
        if (!said) said = c;
      } else if (/^\[[^\]]+\]$/.test(c)) item.tag = c.slice(1, -1).trim();
      else if (/^[a-z][a-z ]{0,20}:\s/i.test(c)) notes.push(c);
      else words.push(c);
    }
    item.who = words[0] ?? "";
    item.note = [...words.slice(1), ...notes].join(", ");
    out.items.push(item);
  }
  out.twelve = /[ap]m$/i.test(said);
  let n = 0;
  let clock = out.start;
  out.items.forEach((it, i) => {
    if (!it.isBreak && out.numbered) it.number = ++n;
    if (out.approximate) {
      it.start = it.pinned ?? (i === 0 ? out.start : null);
      return;
    }
    if (it.pinned !== null) {
      if (clock !== null && it.pinned < clock) it.clash = `${it.title} is set for ${sayClock(it.pinned, out.twelve)}, but the items before it run to ${sayClock(clock, out.twelve)}`;
      else if (clock !== null) it.free = it.pinned - clock;
      clock = clock !== null && it.pinned < clock ? clock : it.pinned;
    }
    it.start = clock;
    const next = out.items[i + 1];
    if (it.length === null && next && next.pinned === null) out.problems.push({ line: it.line, message: `"${it.title}" has no length: add one, like  ${it.title} | 15 min` });
    clock = clock !== null && it.length !== null ? clock + it.length : null;
    out.total += (it.length ?? 0) + it.free;
  });
  out.end = out.approximate ? null : (clock ?? out.items[out.items.length - 1]?.start ?? null);
  out.problems.sort((a, b) => a.line - b.line);
  return out;
}

export function drawAgenda(doc: Document, element: Element, a: Agenda): void {
  element.textContent = "";
  if (a.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, a.title));
  if (a.items.length) {
    const timed = a.items.some((it) => it.start !== null);
    const longest = Math.max(1, ...a.items.map((it) => it.length ?? 0));
    const list = h(doc, "div", { class: `selfp-ag-list${timed ? " is-timed" : ""}${a.numbered ? "" : " is-plain"}`, role: "list", "aria-label": a.title || `Agenda of ${a.items.length} items` });
    const row = (cls: string, label: string, time: string, num: string, main: HTMLElement, len: number | null, bar: boolean): void => {
      const r = h(doc, "div", { class: `selfp-ag-row${cls}`, role: "listitem", "aria-label": label });
      if (timed) r.appendChild(h(doc, "span", { class: "selfp-ag-time", "aria-hidden": "true" }, time));
      const lenCell = h(doc, "span", { class: "selfp-ag-len", "aria-hidden": "true" }, len === null ? "" : sayLength(len));
      if (bar && len !== null) lenCell.appendChild(h(doc, "i", { class: "selfp-ag-bar", style: `width:${Math.max(6, Math.round((len / longest) * 100))}%` }));
      r.append(h(doc, "span", { class: "selfp-ag-num", "aria-hidden": "true" }, num), main, lenCell);
      list.appendChild(r);
    };
    for (const it of a.items) {
      if (it.free > 0 && it.start !== null) {
        const at = sayClock(it.start - it.free, a.twelve);
        row(" is-free", `${at}, free time, ${sayLength(it.free, true)}`, at, "", h(doc, "div", { class: "selfp-ag-main", "aria-hidden": "true" }, h(doc, "span", { class: "selfp-ag-title" }, "Free time")), it.free, false);
      }
      const at = it.start === null ? "" : sayClock(it.start, a.twelve);
      const main = h(doc, "div", { class: "selfp-ag-main", "aria-hidden": "true" }, h(doc, "span", { class: "selfp-ag-title" }, it.title));
      if (it.tag) main.appendChild(h(doc, "span", { class: "selfp-ag-tag" }, it.tag));
      if (it.who) main.appendChild(h(doc, "span", { class: "selfp-ag-who" }, it.who));
      if (it.note) main.appendChild(h(doc, "span", { class: "selfp-ag-note" }, it.note));
      if (it.clash) main.appendChild(h(doc, "span", { class: "selfp-ag-clash" }, it.clash));
      const label = [at, it.number ? `item ${it.number}` : "", it.title, it.tag, it.who, it.length === null ? "" : sayLength(it.length, true)].filter(Boolean).join(", ") + (it.note ? `. ${it.note}` : "") + (it.clash ? `. ${it.clash}` : "");
      const cls = `${it.isBreak ? " is-break" : ""}${it.lit ? " is-lit" : ""}${it.clash ? " is-clash" : ""}`;
      row(cls, label, at, it.number ? String(it.number) : "", main, it.length, !a.approximate);
    }
    element.appendChild(list);
    if (a.approximate) element.appendChild(h(doc, "p", { class: "selfp-ag-foot is-approx" }, "Times are approximate."));
    const foot = h(doc, "p", { class: "selfp-ag-foot" });
    const free = a.items.reduce((sum, it) => sum + it.free, 0);
    if (timed && a.end !== null) foot.append("Ends at ", h(doc, "b", undefined, sayClock(a.end, a.twelve)), ", ");
    foot.append(h(doc, "b", undefined, sayLength(a.total)), " in all");
    if (free) foot.append(`, ${sayLength(free)} of it free`);
    if (a.total) element.appendChild(foot);
  }
  if (a.problems.length) {
    const first = a.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `Line ${first.line}: ${first.message}.${a.problems.length > 1 ? ` (${a.problems.length - 1} more)` : ""}`));
  }
}

export function createAgendaClient(): ClientPlugin {
  return {
    name: "agenda",
    hydrate(element) {
      const a = parseAgenda(sourceOf(element));
      // No items: this is not an agenda, and the text stays as it was written.
      if (a.items.length === 0) return;
      const doc = prepare(element, "agenda");
      element.setAttribute("contenteditable", "false");
      drawAgenda(doc, element, a);
    },
  };
}
