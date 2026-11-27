/**
 * `heatmap` (v1.7): dated values as a calendar of weeks, one square a day, darker for more.
 * Each line is a date and an optional number (`2026-09-14 3`); a date alone counts 1, and a
 * date written twice adds up. A `# Title` (or `title:`) line names it. The grid covers the weeks
 * from the first date to the last, at most a year back from the last. Hovering a square, or
 * moving through the days with the arrow keys, shows its date and value. Nothing is written
 * back, and without the plugin the lines stay a readable log.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { errorCard, h, prepare, s, sourceOf } from "./dom.js";

export interface Heatmap {
  title: string;
  /** Value by day number (days since 1970-01-01, UTC). */
  days: Map<number, number>;
}

const DAY = 86400000;
const toDay = (y: number, m: number, d: number) => Math.round(Date.UTC(y, m - 1, d) / DAY);
const dateOf = (day: number) => new Date(day * DAY);

/** The days and values of a heatmap block. */
export function parseHeatmap(text: string): Heatmap {
  const out: Heatmap = { title: "", days: new Map() };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^[-*+]\s+/, "");
    if (!line || line.startsWith("//")) continue;
    const t = /^(?:#+\s*|title:\s*)(.*)$/i.exec(line);
    if (t) {
      out.title ||= (t[1] ?? "").trim();
      continue;
    }
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})\b[\s,:|]*(-?\d+(?:\.\d+)?)?/.exec(line);
    if (!m) continue;
    const day = toDay(Number(m[1]), Number(m[2]), Number(m[3]));
    const d = dateOf(day);
    if (d.getUTCMonth() !== Number(m[2]) - 1) continue;
    out.days.set(day, (out.days.get(day) ?? 0) + (m[4] === undefined ? 1 : Number(m[4])));
  }
  return out;
}

/** 0 for nothing, else 1-4 by the share of the largest value. */
export function level(v: number, max: number): number {
  if (!(v > 0) || !(max > 0)) return 0;
  return Math.min(4, Math.max(1, Math.ceil((v / max) * 4)));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const iso = (day: number) => dateOf(day).toISOString().slice(0, 10);
const fmt = (n: number) => String(Math.round(n * 100) / 100);
const CELL = 11;
const GAP = 3;
const LEFT = 28;
const TOP = 16;

export function createHeatmapClient(settings: PluginSettings = {}): ClientPlugin {
  return {
    name: "heatmap",
    hydrate(element) {
      const doc = prepare(element, "heatmap");
      const src = sourceOf(element);
      const map = parseHeatmap(src);
      if (map.days.size === 0) {
        element.replaceChildren(errorCard(doc, "Heatmap", "Write one date per line, with a number after it if a day counts more than once: 2026-09-14 3.", src));
        return;
      }
      const sunday = settings["weekstart"] === "sun";
      const keys = [...map.days.keys()];
      const last = Math.max(...keys);
      const first = Math.max(Math.min(...keys), last - 370);
      // Weekday of a day number, 0 = the first day of the week.
      const wd = (day: number) => (((day + 4) % 7) + 7 + (sunday ? 0 : -1)) % 7;
      const start = first - wd(first);
      const end = last + (6 - wd(last));
      const weeks = Math.round((end - start + 1) / 7);
      const max = Math.max(0, ...[...map.days].filter(([d]) => d >= first).map(([, v]) => v));
      const total = [...map.days].filter(([d]) => d >= first).reduce((n, [, v]) => n + (v > 0 ? v : 0), 0);

      const w = LEFT + weeks * (CELL + GAP);
      const hgt = TOP + 7 * (CELL + GAP);
      const svg = s(doc, "svg", { class: "selfp-hm-svg", viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, role: "group", tabindex: 0, "aria-label": `${map.title || "Heatmap"}: ${fmt(total)} from ${iso(first)} to ${iso(last)}. Use the arrow keys to read the days.` });
      const labels = s(doc, "g", { class: "selfp-hm-labels", "aria-hidden": "true" });
      for (const r of sunday ? [1, 3, 5] : [0, 2, 4]) {
        labels.appendChild(s(doc, "text", { x: 0, y: TOP + r * (CELL + GAP) + CELL - 2 }, WEEKDAYS[(r + (sunday ? 0 : 1)) % 7] ?? ""));
      }
      // A month's name over the first week that ends in it, when there is room for it.
      let lastMonth = -1;
      let lastCol = -9;
      for (let c = 0; c < weeks; c++) {
        const m = dateOf(start + c * 7 + 6).getUTCMonth();
        if (m !== lastMonth && c - lastCol >= 3 && c < weeks - 1) {
          labels.appendChild(s(doc, "text", { x: LEFT + c * (CELL + GAP), y: 10 }, MONTHS[m] ?? ""));
          lastCol = c;
        }
        lastMonth = m;
      }
      const cells = s(doc, "g", { class: "selfp-hm-cells" });
      for (let day = start; day <= end; day++) {
        const c = Math.floor((day - start) / 7);
        const r = (day - start) % 7;
        const v = map.days.get(day);
        const out = day < first || day > last;
        const rect = s(doc, "rect", {
          class: `selfp-hm-cell selfp-hm-l${level(v ?? 0, max)}${out ? " is-out" : ""}`,
          x: LEFT + c * (CELL + GAP),
          y: TOP + r * (CELL + GAP),
          width: CELL,
          height: CELL,
          rx: 2.5,
          "data-day": day,
        });
        rect.appendChild(s(doc, "title", {}, `${iso(day)}: ${fmt(v ?? 0)}`));
        cells.appendChild(rect);
      }
      svg.append(labels, cells);

      const read = h(doc, "span", { class: "selfp-hm-read", "aria-live": "polite" });
      const legend = h(doc, "span", { class: "selfp-hm-legend", "aria-hidden": "true" }, "Less", ...[0, 1, 2, 3, 4].map((l) => h(doc, "i", { class: `selfp-hm-l${l}` })), "More");
      const summary = `${fmt(total)} in ${weeks} ${weeks === 1 ? "week" : "weeks"}`;
      read.textContent = summary;
      const foot = h(doc, "div", { class: "selfp-hm-foot" }, read, legend);
      const fig = h(doc, "figure", { class: "selfp-hm" });
      if (map.title) fig.appendChild(h(doc, "figcaption", { class: "selfp-hm-title" }, map.title));
      fig.append(h(doc, "div", { class: "selfp-hm-scroll" }, svg), foot);

      let at = last;
      const show = (day: number, focus: boolean): void => {
        at = Math.max(start, Math.min(end, day));
        const d = dateOf(at);
        read.textContent = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}: ${fmt(map.days.get(at) ?? 0)}`;
        for (const r of Array.from(cells.querySelectorAll(".is-at"))) r.classList.remove("is-at");
        if (focus) cells.querySelector(`[data-day="${at}"]`)?.classList.add("is-at");
      };
      svg.addEventListener("pointerover", (e) => {
        const day = (e.target as Element | null)?.getAttribute?.("data-day");
        if (day) show(Number(day), false);
      });
      svg.addEventListener("pointerleave", () => {
        if (doc.activeElement !== svg) read.textContent = summary;
      });
      svg.addEventListener("focus", () => show(at, true));
      svg.addEventListener("blur", () => {
        for (const r of Array.from(cells.querySelectorAll(".is-at"))) r.classList.remove("is-at");
        read.textContent = summary;
      });
      svg.addEventListener("keydown", (e) => {
        const k = (e as KeyboardEvent).key;
        const step: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1, Home: first - at, End: last - at };
        const by = step[k];
        if (by === undefined) return;
        e.preventDefault();
        show(at + by, true);
      });
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      element.replaceChildren(fig);
    },
  };
}
