/**
 * `meter` (v1.7): a small bar inside a sentence. `[= 72 / 100 =]` fills 72% of it and reads
 * "72 / 100"; `[= 45% =]` and `[= 3 of 8 =]` work too. Without the plugin the numbers stay as
 * text, which already says the same thing.
 */

import type { ClientPlugin } from "selfscribe/client";
import { h, prepare, sourceOf } from "./dom.js";

export interface Meter {
  value: number;
  max: number;
  /** What the bar says next to it: the text as written, tidied. */
  label: string;
}

/** `72 / 100`, `3 of 8`, `45%`; `null` for anything else. */
export function parseMeter(text: string): Meter | null {
  const t = text.trim();
  const pct = /^(-?\d+(?:\.\d+)?)\s*%$/.exec(t);
  if (pct) return { value: Number(pct[1]), max: 100, label: `${pct[1]}%` };
  const m = /^(-?\d+(?:\.\d+)?)\s*(?:\/|of|out of)\s*(\d+(?:\.\d+)?)$/i.exec(t);
  if (!m || !(Number(m[2]) > 0)) return null;
  return { value: Number(m[1]), max: Number(m[2]), label: `${m[1]} / ${m[2]}` };
}

export function createMeterClient(): ClientPlugin {
  return {
    name: "meter",
    hydrate(element) {
      const m = parseMeter(sourceOf(element));
      if (!m) return;
      const doc = prepare(element, "meter");
      const share = Math.max(0, Math.min(1, m.value / m.max));
      const el = element as HTMLElement;
      el.setAttribute("contenteditable", "false");
      el.setAttribute("role", "meter");
      el.setAttribute("aria-valuemin", "0");
      el.setAttribute("aria-valuemax", String(m.max));
      el.setAttribute("aria-valuenow", String(Math.max(0, Math.min(m.max, m.value))));
      el.setAttribute("aria-valuetext", m.label);
      el.setAttribute("title", `${m.label} (${Math.round(share * 100)}%)`);
      el.toggleAttribute("data-full", share >= 1);
      const track = h(doc, "span", { class: "selfp-meter-track", "aria-hidden": "true" }, h(doc, "span", { class: "selfp-meter-fill", style: `width:${(share * 100).toFixed(1)}%` }));
      el.replaceChildren(track, h(doc, "span", { class: "selfp-meter-text" }, m.label));
    },
  };
}
