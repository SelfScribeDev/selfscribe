/**
 * The calendar's arithmetic (D259), with no page: which days a month's weeks hold from the
 * reader's first day of the week, where a record that spans days lies as one bar in each week,
 * where a timed record sits in a day's hours (side by side when they overlap), and how a date
 * cell is rewritten when it moves: its day, its time, the way it was written.
 */

import { civilFromDays, daysFromCivil, isoDate } from "./model.js";

/** Day numbers are days since 1970-01-01; that day was a Thursday. */
export function weekday(day: number): number {
  return (((day + 4) % 7) + 7) % 7; // 0 Sunday … 6 Saturday
}

/**
 * The first day of the week where the reader is: 1 Monday, 0 Sunday, 6 Saturday. From the
 * browser's locale where it says (`Intl.Locale#weekInfo`), else Monday.
 */
export function weekStart(locale?: string): number {
  try {
    const tag = locale ?? (typeof navigator !== "undefined" ? navigator.language : "en-GB");
    const L = new Intl.Locale(tag) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } };
    const info = L.getWeekInfo?.() ?? L.weekInfo;
    if (info && typeof info.firstDay === "number") return info.firstDay % 7;
  } catch {
    // An old browser: Monday.
  }
  return 1;
}

/** The first day of the week holding `day`. */
export function weekOf(day: number, start: number): number {
  return day - ((weekday(day) - start + 7) % 7);
}

/** The weeks a month's grid shows, each its first day: from the week of the 1st to the week of the last. */
export function monthWeeks(y: number, m: number, start: number, days: (y: number, m: number) => number): number[] {
  const first = weekOf(daysFromCivil(y, m, 1), start);
  const last = daysFromCivil(y, m, days(y, m));
  const out: number[] = [];
  for (let w = first; w <= last; w += 7) out.push(w);
  return out;
}

/** The short names of the days of a week from `start`. */
export function dayNames(start: number): string[] {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return Array.from({ length: 7 }, (_, i) => names[(start + i) % 7]!);
}

export interface Spanned {
  /** First and last day. */
  a: number;
  b: number;
}

/**
 * The pieces of records that span days within one week from `week`: each a run of columns
 * (0–6) in a lane, so that no two pieces in a lane overlap, and whether the record starts or
 * ends inside this week (a piece cut by the week's edge is drawn open there).
 */
export function weekBars<T extends Spanned>(items: readonly T[], week: number): { item: T; from: number; to: number; lane: number; starts: boolean; ends: boolean }[] {
  const end = week + 6;
  const here = items.filter((x) => x.a <= end && x.b >= week).sort((p, q) => p.a - q.a || q.b - p.b);
  const lanes: number[] = [];
  return here.map((item) => {
    const from = Math.max(item.a, week) - week;
    const to = Math.min(item.b, end) - week;
    let lane = lanes.findIndex((free) => free <= from);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = to + 1;
    return { item, from, to, lane, starts: item.a >= week, ends: item.b <= end };
  });
}

/** A record at a time of day: minutes from midnight, start and end. */
export interface Timed {
  from: number;
  to: number;
}

/** Timed records of one day side by side where they overlap: each a column and how many share its time. */
export function dayColumns<T extends Timed>(items: readonly T[]): { item: T; col: number; cols: number }[] {
  const sorted = [...items].sort((p, q) => p.from - q.from || q.to - p.to);
  const out: { item: T; col: number; cols: number }[] = [];
  let group: { item: T; col: number; cols: number }[] = [];
  let groupEnd = -1;
  const close = () => {
    const n = group.reduce((m, g) => Math.max(m, g.col + 1), 0);
    for (const g of group) g.cols = n;
    out.push(...group);
    group = [];
  };
  for (const item of sorted) {
    if (group.length && item.from >= groupEnd) close();
    const ends: number[] = [];
    for (const g of group) ends[g.col] = Math.max(ends[g.col] ?? -1, g.item.to);
    let col = ends.findIndex((e) => e <= item.from);
    if (col < 0) col = ends.length;
    group.push({ item, col, cols: 1 });
    groupEnd = Math.max(groupEnd, item.to);
  }
  if (group.length) close();
  return out;
}

const DATE_PART = /^(\s*)(\d{4}-\d{2}-\d{2})(.*)$/;
/** `T10:30`, ` 10:30`, with seconds and a zone or not. */
const TIME_PART = /^([T ])(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(Z|[+-]\d{2}:\d{2})?$/;

/** The time of day a date cell says, in minutes, as written (not moved to another zone); null for a date alone. */
export function minutesOf(text: string): number | null {
  const m = DATE_PART.exec(text.trim());
  const t = m ? TIME_PART.exec(m[3]!.trimEnd()) : null;
  return t ? Number(t[2]) * 60 + Number(t[3]) : null;
}

/** A date cell moved to another day: the day changes, the time and zone stay as written. */
export function withDay(text: string, day: number): string {
  const iso = isoDate(civilFromDays(day));
  const m = DATE_PART.exec(text.trim());
  return m ? `${iso}${m[3]}` : iso;
}

/** A date cell at a day and a time of day (minutes): `2026-09-14T10:30`, keeping a zone it had. */
export function withTime(text: string, day: number, minutes: number): string {
  const iso = isoDate(civilFromDays(day));
  const m = DATE_PART.exec(text.trim());
  const t = m ? TIME_PART.exec(m[3]!.trimEnd()) : null;
  // The way it was written: `T` or a space between date and time, and any zone.
  const sep = t?.[1] ?? "T";
  const zone = t?.[4] ?? "";
  const mins = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  const hh = String(Math.floor(mins / 60)).padStart(2, "0");
  const mm = String(mins % 60).padStart(2, "0");
  return `${iso}${sep}${hh}:${mm}${zone}`;
}

/** "10:30", "9:00". */
export function clock(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, "0")}`;
}

/** Rounds minutes to a step (15 by default). */
export function snap(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step;
}
