/**
 * `events`: a calendar of dated events (D92), one per line:
 *
 *   2026-09-14 10:00-11:30 Kick-off @ Room 2
 *   2026-09-18 Review
 *   2026-10-02..2026-10-04 Retreat @ Lake house
 *
 * Drawn as an agenda grouped by month (the default) or as month grids (`view: month`), with
 * past events dimmed and the next one marked, from the reader's own date. `title:` and `view:`
 * lines at the top set the heading and the view. Lines without a date are listed as notes.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { h, prepare, sourceOf } from "./dom.js";

export interface CalEvent {
  /** ISO dates (`YYYY-MM-DD`). */
  start: string;
  end: string;
  time: string;
  title: string;
  place: string;
  line: number;
}

export interface Calendar {
  title: string;
  view: "agenda" | "month" | null;
  events: CalEvent[];
  /** Lines that have no date: `[line, text]`. */
  bad: [number, string][];
}

function validDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** Reads an events block. */
export function parseEvents(text: string): Calendar {
  const out: Calendar = { title: "", view: null, events: [], bad: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim().replace(/^[-*+]\s+/, "");
    if (line === "" || line.startsWith("#") || line.startsWith("//")) return;
    const opt = /^(title|view):\s*(.*)$/i.exec(line);
    if (opt) {
      if ((opt[1] ?? "").toLowerCase() === "title") out.title = (opt[2] ?? "").trim();
      else out.view = /^month|calendar|grid/i.test(opt[2] ?? "") ? "month" : "agenda";
      return;
    }
    const m = /^(\d{4}-\d{2}-\d{2})(?:\s*(?:\.\.|–|—|to)\s*(\d{4}-\d{2}-\d{2}))?(?:[ T]+(\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?))?\s*[:|-]?\s*(.*)$/.exec(line);
    if (!m || !validDate(m[1] ?? "") || (m[2] && !validDate(m[2]))) {
      out.bad.push([i + 1, line]);
      return;
    }
    const rest = m[4] ?? "";
    const at = rest.lastIndexOf(" @ ");
    const title = (at >= 0 ? rest.slice(0, at) : rest).trim() || "(untitled)";
    const place = at >= 0 ? rest.slice(at + 3).trim() : "";
    const start = m[1] ?? "";
    const end = m[2] && m[2] > start ? m[2] : start;
    out.events.push({ start, end, time: (m[3] ?? "").replace(/\s+/g, ""), title, place, line: i + 1 });
  });
  out.events.sort((a, b) => (a.start + a.time).localeCompare(b.start + b.time));
  return out;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parts(iso: string): [number, number, number] {
  return [Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(iso.slice(8, 10))];
}

function weekday(iso: string): number {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function agenda(doc: Document, cal: Calendar, today: string): HTMLElement {
  const wrap = h(doc, "div", { class: "selfp-ev-agenda" });
  let month = "";
  let list: HTMLElement | null = null;
  const next = cal.events.find((e) => e.end >= today);
  for (const e of cal.events) {
    const key = e.start.slice(0, 7);
    if (key !== month || !list) {
      month = key;
      const [y, m] = parts(e.start);
      wrap.appendChild(h(doc, "h4", { class: "selfp-ev-month" }, `${MONTHS[m - 1] ?? ""} ${y}`));
      list = h(doc, "ol", { class: "selfp-ev-list" });
      wrap.appendChild(list);
    }
    const past = e.end < today;
    const isToday = e.start <= today && e.end >= today;
    const li = h(doc, "li", { class: `selfp-ev${past ? " selfp-ev-past" : ""}${isToday ? " selfp-ev-today" : ""}${e === next && !isToday ? " selfp-ev-next" : ""}` });
    const [, , d] = parts(e.start);
    li.appendChild(
      h(doc, "time", { class: "selfp-ev-day", datetime: e.start }, h(doc, "span", { class: "selfp-ev-dow" }, DAYS[weekday(e.start)] ?? ""), h(doc, "span", { class: "selfp-ev-num" }, String(d))),
    );
    const body = h(doc, "div", { class: "selfp-ev-body" }, h(doc, "div", { class: "selfp-ev-title" }, e.title));
    const meta: string[] = [];
    if (e.end !== e.start) {
      const [ey, em, ed] = parts(e.end);
      meta.push(`until ${ed} ${MONTHS[em - 1] ?? ""}${ey !== parts(e.start)[0] ? ` ${ey}` : ""}`);
    }
    if (e.time) meta.push(e.time.replace("-", "–"));
    if (e.place) meta.push(e.place);
    if (meta.length) body.appendChild(h(doc, "div", { class: "selfp-ev-meta" }, meta.join(" · ")));
    if (isToday) body.appendChild(h(doc, "span", { class: "selfp-ev-tag" }, "Today"));
    else if (e === next) body.appendChild(h(doc, "span", { class: "selfp-ev-tag" }, "Next"));
    li.appendChild(body);
    list.appendChild(li);
  }
  return wrap;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = parts(iso);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

function monthGrids(doc: Document, cal: Calendar, today: string, mondayFirst: boolean): HTMLElement {
  const wrap = h(doc, "div", { class: "selfp-ev-months" });
  const months = new Set<string>();
  for (const e of cal.events) {
    for (let d = e.start; d <= e.end; d = addDays(d, 1)) {
      months.add(d.slice(0, 7));
      if (months.size > 36) break;
    }
  }
  for (const key of [...months].sort()) {
    const y = Number(key.slice(0, 4));
    const m = Number(key.slice(5, 7));
    const table = h(doc, "table", { class: "selfp-ev-grid" });
    table.appendChild(h(doc, "caption", {}, `${MONTHS[m - 1] ?? ""} ${y}`));
    const order = mondayFirst ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
    const head = h(doc, "tr", {});
    for (const i of order) head.appendChild(h(doc, "th", { scope: "col" }, DAYS[i] ?? ""));
    table.appendChild(h(doc, "thead", {}, head));
    const body = h(doc, "tbody", {});
    const first = `${key}-01`;
    const lead = (weekday(first) - order[0]! + 7) % 7;
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let row = h(doc, "tr", {});
    for (let i = 0; i < lead; i++) row.appendChild(h(doc, "td", { class: "selfp-ev-out" }));
    for (let day = 1; day <= days; day++) {
      const iso = `${key}-${String(day).padStart(2, "0")}`;
      const td = h(doc, "td", { class: iso === today ? "selfp-ev-is-today" : undefined }, h(doc, "span", { class: "selfp-ev-n" }, String(day)));
      for (const e of cal.events) {
        if (e.start <= iso && e.end >= iso) {
          td.appendChild(h(doc, "span", { class: `selfp-ev-chip${e.end < today ? " selfp-ev-past" : ""}`, title: [e.time, e.title, e.place].filter(Boolean).join(" · ") }, e.title));
        }
      }
      row.appendChild(td);
      if (row.children.length === 7) {
        body.appendChild(row);
        row = h(doc, "tr", {});
      }
    }
    if (row.children.length > 0) {
      while (row.children.length < 7) row.appendChild(h(doc, "td", { class: "selfp-ev-out" }));
      body.appendChild(row);
    }
    table.appendChild(body);
    wrap.appendChild(table);
  }
  return wrap;
}

export function createEventsClient(settings: PluginSettings = {}, now: () => string = todayIso): ClientPlugin {
  return {
    name: "events",
    hydrate(element) {
      const doc = prepare(element, "events");
      const cal = parseEvents(sourceOf(element));
      const view = cal.view ?? (settings["view"] === "month" ? "month" : "agenda");
      const today = now();
      const fig = h(doc, "figure", { class: `selfp-ev-figure selfp-ev-${view}` });
      if (cal.title) fig.appendChild(h(doc, "figcaption", { class: "selfp-ev-caption" }, cal.title));
      if (cal.events.length === 0) fig.appendChild(h(doc, "p", { class: "selfp-ev-empty" }, "No events yet: write one per line, like 2026-09-14 10:00 Kick-off @ Room 2."));
      else fig.appendChild(view === "month" ? monthGrids(doc, cal, today, settings["weekstart"] !== "sun") : agenda(doc, cal, today));
      if (cal.bad.length > 0) {
        fig.appendChild(
          h(doc, "p", { class: "selfp-ev-note" }, `Not dated (write YYYY-MM-DD first): ${cal.bad.map(([n, t]) => `line ${n} “${t}”`).join(", ")}`),
        );
      }
      element.replaceChildren(fig);
    },
  };
}
