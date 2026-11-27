/**
 * `timeline`: dated milestones as a vertical timeline (D92). One milestone per line:
 *
 *   [x] 2025-06 | v1.0 | The engine and the editor
 *   [>] 2026-09 | v1.3 | Search, styles, data and code      (current)
 *   [ ] 2027    | v2.0                                      (planned)
 *
 * `DATE: Title` and `DATE - Title` work too; `title:` and `layout: alternate` lines at the top
 * set the heading and the layout. Every label is a text node: nothing in the text becomes
 * markup.
 */

import type { ClientPlugin } from "selfscribe/client";
import type { PluginSettings } from "../types.js";
import { h, prepare, sourceOf } from "./dom.js";

export type MilestoneState = "done" | "current" | "planned" | "none";

export interface Milestone {
  date: string;
  title: string;
  details: string;
  state: MilestoneState;
  line: number;
}

export interface Timeline {
  title: string;
  layout: "vertical" | "alternate" | null;
  items: Milestone[];
}

const STATE: Record<string, MilestoneState> = { x: "done", X: "done", ">": "current", " ": "planned", "": "planned" };

/** Reads a timeline block. */
export function parseTimeline(text: string): Timeline {
  const out: Timeline = { title: "", layout: null, items: [] };
  const lines = text.split(/\r?\n/);
  let head = true;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (line === "" || line.startsWith("#") || line.startsWith("//")) return;
    const opt = /^(title|layout):\s*(.*)$/i.exec(line);
    if (head && opt) {
      const key = (opt[1] ?? "").toLowerCase();
      const value = (opt[2] ?? "").trim();
      if (key === "title") out.title = value;
      else out.layout = /^alt/i.test(value) ? "alternate" : "vertical";
      return;
    }
    head = false;
    let rest = line.replace(/^[-*+]\s+/, "");
    let state: MilestoneState = "none";
    const box = /^\[([ xX>]?)\]\s*/.exec(rest);
    if (box) {
      state = STATE[box[1] ?? ""] ?? "planned";
      rest = rest.slice(box[0].length);
    }
    let date = "";
    let title = "";
    let details = "";
    if (rest.includes("|")) {
      const parts = rest.split("|").map((p) => p.trim());
      date = parts[0] ?? "";
      title = parts[1] ?? "";
      details = parts.slice(2).join(" | ");
    } else {
      const m = /^([^:|]+?):\s+(.*)$/.exec(rest) ?? /^(\S+(?:\s\S+)?)\s+[-–—]\s+(.*)$/.exec(rest);
      if (m) {
        date = m[1] ?? "";
        const t = m[2] ?? "";
        const split = /^(.*?)\s[-–—]\s(.*)$/.exec(t);
        title = split ? (split[1] ?? "") : t;
        details = split ? (split[2] ?? "") : "";
      } else title = rest;
    }
    out.items.push({ date, title, details, state, line: i + 1 });
  });
  return out;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** `2026-09-14` → `14 September 2026`, `2026-09` → `September 2026`; other text as written. */
export function prettyDate(date: string): string {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(date);
  if (!m) return date;
  const month = MONTHS[Number(m[2]) - 1];
  if (!month) return date;
  return m[3] ? `${Number(m[3])} ${month} ${m[1]}` : `${month} ${m[1]}`;
}

export function createTimelineClient(settings: PluginSettings = {}): ClientPlugin {
  return {
    name: "timeline",
    hydrate(element) {
      const doc = prepare(element, "timeline");
      const t = parseTimeline(sourceOf(element));
      const layout = t.layout ?? (settings["layout"] === "alternate" ? "alternate" : "vertical");
      const fig = h(doc, "figure", { class: `selfp-tl selfp-tl-${layout}` });
      if (t.title) fig.appendChild(h(doc, "figcaption", { class: "selfp-tl-title" }, t.title));
      const list = h(doc, "ol", { class: "selfp-tl-list" });
      for (const it of t.items) {
        const li = h(doc, "li", { class: `selfp-tl-item selfp-tl-${it.state}`, "aria-current": it.state === "current" ? "step" : undefined });
        li.appendChild(h(doc, "span", { class: "selfp-tl-dot", "aria-hidden": "true" }));
        const card = h(doc, "div", { class: "selfp-tl-card" });
        if (it.date) card.appendChild(h(doc, "time", { class: "selfp-tl-date", datetime: /^\d{4}(-\d{2}){0,2}$/.test(it.date) ? it.date : undefined }, prettyDate(it.date)));
        if (it.title) card.appendChild(h(doc, "div", { class: "selfp-tl-head" }, it.title));
        if (it.details) card.appendChild(h(doc, "div", { class: "selfp-tl-details" }, it.details));
        if (it.state === "current") card.appendChild(h(doc, "span", { class: "selfp-tl-badge" }, "Now"));
        li.appendChild(card);
        list.appendChild(li);
      }
      fig.appendChild(list);
      element.replaceChildren(fig);
    },
  };
}
