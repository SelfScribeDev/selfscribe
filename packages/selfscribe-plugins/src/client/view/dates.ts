/**
 * Date arithmetic (D119, D120): amounts of days, weeks, months, years and working days, the
 * filter's `today+2w`, and what people type into a date cell (`+2d`, `10wd`, `fri`). Days are
 * counted from 1970-01-01. The engine has the same functions (`selfscribe-plugins` `data/dates.rs`);
 * the two meet in `spec/conformance/data/vectors.json`.
 */
import { civilFromDays, daysFromCivil, daysInMonth, isoDate, parseDate, type DateVal } from "./model.js";

export type Unit = "d" | "w" | "m" | "y" | "wd";
export interface Amount {
  n: number;
  unit: Unit;
}

/** An amount: one to six digits, then `d` (the default), `w`, `m`, `y` or `wd`, any case. */
export function parseAmount(s: string): Amount | null {
  const m = /^(\d{1,6})(d|w|m|y|wd)?$/i.exec(s);
  if (!m) return null;
  return { n: Number(m[1]), unit: ((m[2] ?? "d").toLowerCase() as Unit) };
}

/** `today`, `today+AMOUNT`, `today-AMOUNT` (D81, D119): the sign and the amount. */
export function relative(v: string): [number, Amount] | null {
  if (v === "today") return [1, { n: 0, unit: "d" }];
  const m = /^today([+-])(.+)$/.exec(v);
  if (!m) return null;
  const a = parseAmount(m[2] as string);
  return a ? [m[1] === "-" ? -1 : 1, a] : null;
}

/**
 * A date written as a link to other dates (D225), as the engine reads it (`schedule.rs`):
 * `+4wd` / `-1w` (an offset: from the record above in the first date column, else from the
 * column before), or `&`, `&+2d`, `&-1d` (after what the record waits for ends).
 */
export interface Link {
  after: boolean;
  /** `&s`: counted from when what it waits for starts (start to start), not after it ends. */
  start?: boolean;
  sign: number;
  amount: Amount;
}

export function parseLink(v: string): Link | null {
  const t = v.replace(/\s+/g, "");
  const after = t.startsWith("&");
  const start = /^&s/i.test(t);
  const rest = start ? t.slice(2) : after ? t.slice(1) : t;
  const kind = start ? { after, start } : { after };
  if (after && rest === "") return { ...kind, sign: 1, amount: { n: 0, unit: "d" } };
  const m = /^([+-])(.+)$/.exec(rest);
  const a = m ? parseAmount(m[2] as string) : null;
  return m && a ? { ...kind, sign: m[1] === "-" ? -1 : 1, amount: a } : null;
}

const UNIT_WORDS: Record<Unit, [string, string]> = { d: ["day", "days"], w: ["week", "weeks"], m: ["month", "months"], y: ["year", "years"], wd: ["working day", "working days"] };

/** What a link says, in words: “2 working days after what it waits for ends.” */
export function linkSays(raw: string): string {
  const l = parseLink(raw);
  if (!l) return "";
  const [one, many] = UNIT_WORDS[l.amount.unit];
  const amount = `${l.amount.n} ${l.amount.n === 1 ? one : many}`;
  if (l.start) {
    if (l.amount.n === 0) return "The day what it waits for starts.";
    return `${amount[0]?.toUpperCase()}${amount.slice(1)} ${l.sign > 0 ? "after" : "before"} what it waits for starts.`;
  }
  if (l.after) {
    if (l.amount.n === 0) return "The day after what it waits for ends.";
    return l.sign > 0 ? `${amount[0]?.toUpperCase()}${amount.slice(1)} after what it waits for ends.` : `Overlaps what it waits for by ${amount}.`;
  }
  return `${amount[0]?.toUpperCase()}${amount.slice(1)} ${l.sign > 0 ? "after" : "before"} the date it counts from.`;
}

/** A link as written: `&`, `&+2wd`, `+4d`. */
export function linkText(l: Link): string {
  const amount = l.amount.n === 0 && l.after ? "" : `${l.sign < 0 ? "-" : "+"}${l.amount.n}${l.amount.unit}`;
  return `${l.start ? "&s" : l.after ? "&" : ""}${amount}`;
}

/** Working days from `a` to `b` (positive when `b` is later), skipping days off. */
export function workDaysBetween(a: number, b: number, off: readonly number[] = []): number {
  const step = b >= a ? 1 : -1;
  let n = 0;
  for (let d = a; d !== b && Math.abs(n) < 4000; ) {
    d += step;
    if (!isOff(d, off)) n += step;
  }
  return n;
}

/**
 * The link that puts a date at `day`, written in `unit` like `like` was: an offset from `from`
 * (`+N` days or working days), or a gap after `end` for an `&` link. Null when the unit cannot
 * say it exactly (weeks, months, years that do not fit), so the caller writes the date.
 */
export function relink(like: Link, from: number, day: number, off: readonly number[] = []): string | null {
  if (like.start) {
    // From the day it starts: `from` is that day.
    const wd = like.amount.unit === "wd";
    const n = wd ? workDaysBetween(from, day, off) : day - from;
    if (wd && shiftDay(from, Math.sign(n) || 1, { n: Math.abs(n), unit: "wd" }, off) !== day) return null;
    return n === 0 ? "&s" : linkText({ after: true, start: true, sign: n < 0 ? -1 : 1, amount: { n: Math.abs(n), unit: wd ? "wd" : "d" } });
  }
  if (like.after) {
    // `&` is the day after `from` (the working day after, counting working days).
    const wd = like.amount.unit === "wd";
    const next = wd ? (shiftDay(from, 1, { n: 1, unit: "wd" }, off) ?? from + 1) : from + 1;
    const gap = wd ? workDaysBetween(next, day, off) : day - next;
    if (wd && shiftDay(next, Math.sign(gap) || 1, { n: Math.abs(gap), unit: "wd" }, off) !== day) return null;
    if (gap === 0) return "&";
    return linkText({ after: true, sign: Math.sign(gap), amount: { n: Math.abs(gap), unit: wd ? "wd" : "d" } });
  }
  const unit = like.amount.unit === "wd" ? "wd" : like.amount.unit === "w" && (day - from) % 7 === 0 ? "w" : "d";
  const n = unit === "wd" ? workDaysBetween(from, day, off) : unit === "w" ? (day - from) / 7 : day - from;
  if (unit === "wd" && shiftDay(from, Math.sign(n) || 1, { n: Math.abs(n), unit: "wd" }, off) !== day) return null;
  return linkText({ after: false, sign: n < 0 ? -1 : 1, amount: { n: Math.abs(n), unit } });
}

/** Whether a day is off: a Saturday, a Sunday, or one of `off` (sorted day numbers). */
export function isOff(day: number, off: readonly number[] = []): boolean {
  // 1970-01-01 was a Thursday; 0 is Monday.
  return (((day + 3) % 7) + 7) % 7 >= 5 || hasDay(off, day);
}

function hasDay(off: readonly number[], day: number): boolean {
  let lo = 0;
  let hi = off.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const v = off[mid] as number;
    if (v === day) return true;
    if (v < day) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

/** `day` moved by `sign` times `a`; null outside the years 1 to 9999. */
export function shiftDay(day: number, sign: number, a: Amount, off: readonly number[] = []): number | null {
  const n = sign * a.n;
  let out: number | null;
  switch (a.unit) {
    case "d":
      out = day + n;
      break;
    case "w":
      out = day + 7 * n;
      break;
    case "m":
      out = addMonths(day, n);
      break;
    case "y":
      out = addMonths(day, 12 * n);
      break;
    default:
      out = workDays(day, n, off);
  }
  if (out === null) return null;
  const [y] = civilFromDays(out);
  return y >= 1 && y <= 9999 ? out : null;
}

function addMonths(day: number, n: number): number | null {
  const [y, m, d] = civilFromDays(day);
  const total = y * 12 + m - 1 + n;
  const y2 = Math.floor(total / 12);
  if (y2 < 1 || y2 > 9999) return null;
  const m2 = total - y2 * 12 + 1;
  return daysFromCivil(y2, m2, Math.min(d, daysInMonth(y2, m2)));
}

function workDays(day: number, n: number, off: readonly number[]): number {
  if (n === 0) {
    for (let i = 0; i < 4000 && isOff(day, off); i++) day += 1;
    return day;
  }
  const step = Math.sign(n);
  let left = Math.abs(n);
  let guard = left * 7 + 4000;
  while (left > 0 && guard > 0) {
    day += step;
    guard -= 1;
    if (!isOff(day, off)) left -= 1;
  }
  return day;
}

const WEEKDAYS: Readonly<Record<string, number>> = {
  mon: 0, monday: 0, tue: 1, tues: 1, tuesday: 1, wed: 2, wednesday: 2, thu: 3, thur: 3, thurs: 3, thursday: 3,
  fri: 4, friday: 4, sat: 5, saturday: 5, sun: 6, sunday: 6,
};

/**
 * What a person typed into a date cell, as the ISO date it stands for (D119), or null when it
 * is not a short form (the text is then kept as typed). `current` is the cell's text: a signed
 * amount (`+2d`, `-1w`) moves its date when it has one; its time, if any, is kept. `today` is
 * the reader's date; `off` the document's holidays.
 */
export function readDateInput(text: string, current: string | null, today: DateVal, off: readonly number[] = []): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!t || parseDate(t)) return null;
  const now = Math.floor(today.key / 86400000);
  const cur = current ? parseDate(current.trim()) : null;
  let day: number | null = null;
  if (t === "today") day = now;
  else if (t === "tomorrow") day = now + 1;
  else if (t === "yesterday") day = now - 1;
  else {
    const signed = /^([+-])\s*(\S+)$/.exec(t);
    const amount = parseAmount(signed ? (signed[2] as string) : t);
    const weekday = WEEKDAYS[t.replace(/^next /, "")];
    if (amount) {
      const base = signed && cur ? Math.floor(Date.UTC(cur.ymd[0], cur.ymd[1] - 1, cur.ymd[2]) / 86400000) : now;
      day = shiftDay(base, signed?.[1] === "-" ? -1 : 1, amount, off);
    } else if (weekday !== undefined) {
      // Always a day to come: on a Friday, `fri` is next week's (today is `today`).
      const wd = (((now + 3) % 7) + 7) % 7;
      day = now + (((weekday - wd + 6) % 7) + 1);
    }
  }
  if (day === null) return null;
  const time = cur?.hasTime && current ? current.trim().slice(10) : "";
  return isoDate(civilFromDays(day)) + time;
}
