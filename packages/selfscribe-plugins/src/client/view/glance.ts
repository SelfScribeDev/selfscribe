/**
 * The days a view at a glance shows (D186): tiles' last two weeks and days in a row, a square
 * per day, a habit's row of days. They count back from today, so a record from last month
 * still shows. When none of the records falls in the days that end today, the days end on the
 * latest record instead and the view says so: records kept from the past, or an example
 * opened months later, never show as an empty grid. Pure functions; days count from
 * 1970-01-01.
 */

import { sayDate } from "./dateshow.js";

/**
 * The last day of `span` days a view shows: `today`, unless no day of `days` (the days with
 * records) falls in the `span` days up to today and some record has a day; then the latest
 * of them.
 */
export function rangeEnd(days: Iterable<number>, today: number, span: number): number {
  let latest: number | null = null;
  for (const d of days) {
    if (d <= today && d > today - span) return today;
    latest = latest === null ? d : Math.max(latest, d);
  }
  return latest ?? today;
}

/** A day as a reader says it, as a view writes its dates: `25 Nov 2026` (or `locale`'s form). */
export function sayDay(day: number, locale?: string): string {
  return sayDate(new Date(day * 86400000).toISOString().slice(0, 10), "short", locale);
}
