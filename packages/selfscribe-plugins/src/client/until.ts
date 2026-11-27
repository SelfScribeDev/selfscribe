/**
 * `until` (v1.7): how far away a date is, inside a sentence. `(( 2026-12-24 Christmas ))`
 * reads "Christmas in 91 days", then "tomorrow", "today", "3 days ago". With a time
 * (`2026-12-24 18:00`) the last day counts in hours and minutes. It keeps counting while the
 * page is open, and hovering shows the full date. Without the plugin the date stays as text.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";

export interface Until {
  /** Local time of the moment (midnight when no time is given). */
  at: Date;
  hasTime: boolean;
  label: string;
}

/** The date, optional time and label of `2026-12-24 18:00 Christmas`; `null` when no date. */
export function parseUntil(text: string): Until | null {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2}))?\s*(.*)$/.exec(text);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const hasTime = m[4] !== undefined;
  const at = new Date(y, mo - 1, d, hasTime ? Number(m[4]) : 0, hasTime ? Number(m[5]) : 0);
  if (at.getFullYear() !== y || at.getMonth() !== mo - 1 || at.getDate() !== d) return null;
  return { at, hasTime, label: (m[6] ?? "").trim().replace(/^[-–—:|]\s*/, "") };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const dayOf = (d: Date) => Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 86400000);

/** "in 91 days", "tomorrow", "today", "in 3 hours", "5 minutes ago", "3 days ago". */
export function relative(u: Pick<Until, "at" | "hasTime">, now: Date): { text: string; when: "future" | "today" | "past" } {
  const days = dayOf(u.at) - dayOf(now);
  if (u.hasTime) {
    const mins = Math.round((u.at.getTime() - now.getTime()) / 60000);
    const abs = Math.abs(mins);
    if (abs < 1) return { text: "now", when: "today" };
    if (abs < 60) return { text: mins > 0 ? `in ${plural(abs, "minute")}` : `${plural(abs, "minute")} ago`, when: mins > 0 ? "today" : "past" };
    if (abs < 24 * 60) {
      const hours = Math.round(abs / 60);
      return { text: mins > 0 ? `in ${plural(hours, "hour")}` : `${plural(hours, "hour")} ago`, when: mins > 0 ? "today" : "past" };
    }
  }
  if (days === 0) return { text: "today", when: "today" };
  if (days === 1) return { text: "tomorrow", when: "future" };
  if (days === -1) return { text: "yesterday", when: "past" };
  return days > 0 ? { text: `in ${plural(days, "day")}`, when: "future" } : { text: `${plural(-days, "day")} ago`, when: "past" };
}

/** The full date (and time) in the reader's language. */
export function fullDate(u: Pick<Until, "at" | "hasTime">): string {
  try {
    return u.at.toLocaleString(undefined, u.hasTime ? { dateStyle: "full", timeStyle: "short" } : { dateStyle: "full" });
  } catch {
    return u.at.toDateString();
  }
}

const pad = (n: number) => String(n).padStart(2, "0");

export function createUntilClient(): ClientPlugin {
  return {
    name: "until",
    hydrate(element) {
      const u = parseUntil(sourceOf(element));
      if (!u) return;
      const doc = prepare(element, "until");
      const el = element as HTMLElement;
      const iso = `${u.at.getFullYear()}-${pad(u.at.getMonth() + 1)}-${pad(u.at.getDate())}${u.hasTime ? `T${pad(u.at.getHours())}:${pad(u.at.getMinutes())}` : ""}`;
      const time = h(doc, "time", { class: "selfp-until-when", datetime: iso });
      el.setAttribute("contenteditable", "false");
      el.setAttribute("title", fullDate(u));
      const draw = (): void => {
        const r = relative(u, new Date());
        time.textContent = r.text;
        el.setAttribute("data-when", r.when);
      };
      draw();
      el.replaceChildren(...(u.label ? [h(doc, "span", { class: "selfp-until-label" }, u.label), " "] : []), time);
      // Minutes matter only near a time; otherwise the text changes at midnight.
      // A host that drops the element without `dispose` still stops the clock.
      // Off the page it only waits: a preview parks blocks it scrolled past and puts them back,
      // and a countdown put back must show the right time. Gone for two hours, it stops (hosts
      // dispose blocks they remove, which stops it at once).
      const every = u.hasTime ? 30_000 : 60_000;
      let away = 0;
      const tick = setInterval(() => {
        if (el.isConnected) {
          away = 0;
          draw();
        } else if ((away += every) >= 7_200_000) clearInterval(tick);
      }, every);
      return () => clearInterval(tick);
    },
  };
}
