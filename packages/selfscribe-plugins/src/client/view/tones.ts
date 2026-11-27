/**
 * One colour for a value everywhere (D259): the same status gives a card on a board, an event on
 * a calendar, a bar on a timeline, a step of a flow and a pin on a map the same colour, by what
 * it says (done is green, blocked red, D222) or else in the order of the column's choices. The
 * column is chosen once: the view's `tone`, else its `by` where `by` colours (a map, a flow),
 * else the records' status column. The legend under each view is the same control, and a value
 * pressed in it shows only those records.
 */

import { h } from "../dom.js";
import type { Column, Kind, Row, ViewOptions } from "./model.js";
import { statusColumn, toneColor, toneOf } from "./plan.js";
import type { Look } from "./rules.js";

/**
 * The column whose value colours the records of a view, or -1. `exclude` are columns the view
 * already shows another way (a board's own column is fine: its cards then carry its colour).
 */
export function toneColumn(columns: readonly Column[], view: Pick<ViewOptions, "tone" | "by">, kind: Kind, exclude: readonly number[] = []): number {
  const at = (name: string | null | undefined) => (name ? columns.findIndex((c) => c.name.toLowerCase() === name.toLowerCase()) : -1);
  const tone = at(view.tone);
  if (tone >= 0) return tone;
  if (kind === "map" || kind === "flow") {
    const by = at(view.by);
    if (by >= 0 && !exclude.includes(by) && !columns[by]?.link) return by;
  }
  const status = statusColumn(columns);
  if (status >= 0 && !exclude.includes(status)) return status;
  return columns.findIndex((c, i) => c.type === "choice" && !c.link && !exclude.includes(i));
}

/** The values a tone column takes, in order: its choices, then any other value its records hold. */
export function toneValues(col: Column, rows: readonly Row[], i: number): string[] {
  const out = [...(col.choices ?? [])];
  for (const r of rows) {
    const v = (r.cells[i] ?? "").trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** The colour of a value of a tone column (a CSS colour), or null for an empty cell. */
export function toneOfValue(value: string, order: readonly string[]): string | null {
  const t = toneOf(value, order);
  return t ? toneColor(t) : null;
}

/** A row's colour by the tone column `i`, or null. */
export function rowTone(r: Row, i: number, order: readonly string[]): string | null {
  return i < 0 ? null : toneOfValue((r.cells[i] ?? "").trim(), order);
}

/**
 * The legend: a swatch and a count per value, pressed to show only those records (again to show
 * all). `picked` is what the view shows now (null: everything).
 */
export function legend(doc: Document, name: string, items: readonly { value: string; color: string; count: number }[], picked: ReadonlySet<string> | null, press: ((value: string) => void) | null): HTMLElement {
  const box = h(doc, "div", { class: "v-legend", role: "group", "aria-label": `Colours by ${name}`, "data-testid": "view-legend" });
  for (const it of items) {
    const on = picked === null || picked.has(it.value);
    const b = h(
      doc,
      "button",
      { type: "button", class: on ? "v-legend-item" : "v-legend-item is-off", "aria-pressed": picked === null ? "false" : String(picked.has(it.value)), style: `--v-tone:${it.color}`, title: press ? `Show only ${it.value}` : null, "data-value": it.value },
      h(doc, "i", { "aria-hidden": "true" }),
      it.value,
      h(doc, "span", {}, String(it.count)),
    ) as HTMLButtonElement;
    if (press) b.addEventListener("click", () => press(it.value));
    else b.disabled = true;
    box.append(b);
  }
  return box;
}

/** Gives an element what a rule says (D259): a colour (`--v-look`), bold, faded, struck through. */
export function applyLook(el: HTMLElement, lk: Look): void {
  if (lk.color) {
    el.classList.add("has-look");
    el.style.setProperty("--v-look", lk.color);
  }
  if (lk.bold) el.classList.add("is-bold");
  if (lk.faded) el.classList.add("is-faded");
  if (lk.strike) el.classList.add("is-strike");
}

/** The small mark a rule puts before a record's title. */
export function markOf(doc: Document): HTMLElement {
  return h(doc, "span", { class: "v-mark", role: "img", "aria-label": "Marked by a highlight", title: "Marked by a highlight" }, "!");
}

/** The set a press on `value` leaves: alone at first, then added or taken out; null is all again. */
export function pressed(picked: ReadonlySet<string> | null, value: string, all: readonly string[]): Set<string> | null {
  if (picked === null) return new Set([value]);
  const next = new Set(picked);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next.size === 0 || all.every((v) => next.has(v)) ? null : next;
}
