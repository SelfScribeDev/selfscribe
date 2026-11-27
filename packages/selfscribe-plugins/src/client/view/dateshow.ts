/**
 * How a view writes a date cell: in the reader's own short form (`14 Jul 2026`, or `Jul 14,
 * 2026`), always with the year, and a time as written after it. The text, editing, sorting and
 * filters keep the ISO date (`2026-07-14`); the element is a `<time datetime>` with it.
 *
 * A document can choose otherwise once, `set dates`: `set dates weekday` adds the day of the
 * week (`Tue 14 Jul 2026`), `set dates iso` keeps the dates as written, and `for due, start`
 * after either limits it to those columns. As with `set currency`, the engine keeps the value
 * unread; the host puts it on the page as the custom property `--self-dates` (`datesVars`), and
 * a view reads it there (`readDates`).
 */

import { parseDate } from "./model.js";

export type DateStyle = "short" | "weekday" | "iso";

/** `set dates weekday for due`: the style, and the columns it is for (lower case; none: every one). */
export interface DateLook {
  style: DateStyle;
  only: string[];
}

/** The custom property a host sets on the page from `set dates` (its value as a CSS string). */
export const DATES_VAR = "--self-dates";

const PLAIN: DateLook = { style: "short", only: [] };

/** A `set dates` value read, or null when it does not start with `short`, `weekday` or `iso`. */
export function parseDates(value: string | null | undefined): DateLook | null {
  const m = /^\s*(short|weekday|iso)\b(?:\s+for\s+(.+))?\s*$/i.exec(value ?? "");
  if (!m) return null;
  const only = (m[2] ?? "").split(",").map((n) => n.trim().replace(/^"(.*)"$/, "$1").toLowerCase()).filter(Boolean);
  return { style: (m[1] as string).toLowerCase() as DateStyle, only };
}

/** The page's custom property for a `set dates` value, as a CSS string; nothing for another value. */
export function datesVars(value: string | null | undefined): Record<string, string> {
  if (!parseDates(value)) return {};
  const text = (value ?? "").trim().replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[\\"]/g, "\\$&");
  return { [DATES_VAR]: `"${text}"` };
}

/** A custom property's value where `el` is drawn: its computed style, else the nearest inline one. */
export function pageValue(el: Element, name: string): string {
  let raw = "";
  try {
    raw = el.ownerDocument.defaultView?.getComputedStyle(el).getPropertyValue(name).trim() ?? "";
    for (let at: Element | null = el; !raw && at; at = at.parentElement) raw = ((at as HTMLElement).style?.getPropertyValue(name) ?? "").trim();
  } catch {
    return "";
  }
  const quoted = /^(["'])((?:\\.|(?!\1)[^\\])*)\1$/.exec(raw);
  return quoted ? (quoted[2] as string).replace(/\\(.)/g, "$1") : raw;
}

/** The document's `set dates` where `el` is drawn; the reader's short form when it has none. */
export function readDates(el: Element): DateLook {
  return parseDates(pageValue(el, DATES_VAR)) ?? PLAIN;
}

/** The style for a column named `name`. */
export function styleFor(look: DateLook, name: string): DateStyle {
  return look.only.length > 0 && !look.only.includes(name.trim().toLowerCase()) ? "short" : look.style;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function format(style: "short" | "weekday", locale: string | undefined): Intl.DateTimeFormat {
  const key = `${style}|${locale ?? ""}`;
  let f = formats.get(key);
  if (!f) {
    // The date as written: a UTC midnight shown in UTC, so no time zone moves it a day.
    f = new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric", ...(style === "weekday" ? { weekday: "short" } : {}) });
    formats.set(key, f);
  }
  return f;
}

/**
 * A date cell as a reader reads it: `2026-07-14` as `14 Jul 2026` (in the reader's locale, or
 * `locale`), `2026-07-14 09:30` as `14 Jul 2026, 09:30`. Text that is not a date, and every
 * date in the `iso` style, is given back as it is.
 */
export function sayDate(text: string, style: DateStyle = "short", locale?: string): string {
  const v = text.trim();
  const d = style === "iso" ? null : parseDate(v);
  if (!d) return text;
  const [y, m, day] = d.ymd;
  const date = format(style === "weekday" ? "weekday" : "short", locale).format(new Date(Date.UTC(y, m - 1, day)));
  // A time is shown as written: it is the writer's clock, not one to convert.
  const time = d.hasTime ? /[T ](\d{2}:\d{2})/.exec(v)?.[1] : undefined;
  return time ? `${date}, ${time}` : date;
}
