/**
 * A `flow` block's steps tied to records (D224): with `set data=tasks`, a step whose text (or
 * `record="…"`) is a record's title shows that record's state. Its colour is the status's
 * (done green, doing the accent, blocked red, as in the timeline and the records' own flow),
 * a pick in any view of the records marks it, a click on it picks the record everywhere, and
 * the strip under the diagram sets the record's status or opens it. The diagram stays the
 * writer's own drawing: only the state comes from the records, and it follows them live.
 *
 * Steps placed and made from the records (D251): `set data=tasks lane=status` puts each tied
 * step in the lane of its record's value, worked out each time it is drawn, so a step changes
 * lane when its record does; the strip's "Add records not drawn" writes a step for every record
 * that has none (with links from the records' `after` column), as one undo step; and a record
 * given a new title takes its step with it (the step's tie is rewritten, with a note).
 */

import { h } from "./dom.js";
import { addRecordSteps, followRecord, type RecordStep } from "./flow-edit.js";
import { parseFlow, type FlowDiagram, type FlowGroup } from "./flow-parse.js";
import { onLinks, picks, recordsKey, related, viewNamed, type LinkedView } from "./view/links.js";
import type { Column, Row } from "./view/model.js";
import { afterColumn, namesIn, statusColumn, titleColumn, toneColor, toneOf } from "./view/plan.js";

/** The title a step stands for: its `record=`, else the first line of its text. */
export function stepTitle(n: { text: string; record?: string }): string {
  return (n.record ?? n.text.split("\n")[0] ?? "").trim();
}

/** The records the steps stand for, by node id: titles matched without regard to case. */
export function matchSteps(nodes: readonly { id: string; text: string; record?: string }[], titles: readonly string[]): Map<string, number> {
  const byTitle = new Map<string, number>();
  titles.forEach((t, i) => {
    const k = t.trim().toLowerCase();
    if (k && !byTitle.has(k)) byTitle.set(k, i);
  });
  const out = new Map<string, number>();
  for (const n of nodes) {
    const at = byTitle.get(stepTitle(n).toLowerCase());
    if (at !== undefined) out.set(n.id, at);
  }
  return out;
}

/** The values a status can take: the column's choices, else those the records use, in order. */
export function statusChoices(choices: readonly string[] | undefined, values: readonly string[]): string[] {
  if (choices?.length) return [...choices];
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))];
}

/** The records as steps can be made from them: each one's title and the titles it comes after. */
export function recordSteps(columns: readonly Column[], rows: readonly { cells: readonly string[] }[]): RecordStep[] {
  const title = titleColumn(columns);
  const after = afterColumn(columns);
  return rows.map((r) => ({ title: r.cells[title] ?? "", after: after >= 0 ? namesIn(r.cells[after] ?? "") : [] }));
}

// ------------------------------------------------------------------ lanes (D251)

/** The lane of each step that stands for a record, by its record's value in the lane column. */
export interface LaneSet {
  /** The lanes in order: the column's choices, else the values as the records first use them. */
  order: string[];
  /** Step name → its lane. A step with no record, or whose record has no value, is in none. */
  of: Map<string, string>;
}

/** The lanes `nodes` go in, from records: the value of column `lane` of each step's record. */
export function laneSet(nodes: readonly { id: string; text: string; record?: string }[], rows: readonly { cells: readonly string[] }[], title: number, lane: number, choices?: readonly string[]): LaneSet {
  // A value spelled otherwise than its choice (`Doing` for `doing`) is that choice's lane.
  const named = (v: string) => choices?.find((c) => c.toLowerCase() === v.toLowerCase()) ?? v;
  const of = new Map<string, string>();
  for (const [id, i] of matchSteps(nodes, rows.map((r) => r.cells[title] ?? ""))) {
    const v = (rows[i]?.cells[lane] ?? "").trim();
    if (v) of.set(id, named(v));
  }
  const order = choices?.length ? [...choices] : [...new Set(rows.map((r) => named((r.cells[lane] ?? "").trim())).filter(Boolean))];
  return { order, of };
}

const laneKey = (s: LaneSet | null | undefined): string => (s && s.of.size ? JSON.stringify([s.order, [...s.of].sort((a, b) => (a[0] < b[0] ? -1 : 1))]) : "");
const slug = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

/**
 * `d` with lanes: one per value a step's record has, in the lanes' order, each holding those
 * steps (D251). A step written inside a group stays in it. Nothing is written: the lanes are a
 * way of drawing the records as they are now.
 */
export function withLanes(d: FlowDiagram, s: LaneSet | undefined): FlowDiagram {
  if (!s || !s.of.size) return d;
  const steps = d.nodes.filter((n) => !n.parent && !n.inside && s.of.has(n.id));
  if (!steps.length) return d;
  const values = new Set(steps.map((n) => s.of.get(n.id) as string));
  const order = [...s.order.filter((v) => values.has(v)), ...[...values].filter((v) => !s.order.includes(v))];
  const used = new Set([...d.nodes.map((n) => n.id), ...d.groups.map((g) => g.id), ...d.links.map((l) => l.id)]);
  const ids = new Map<string, string>();
  for (const v of order) {
    const base = `lane-${slug(v) || "x"}`;
    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
    used.add(id);
    ids.set(v, id);
  }
  const lanes: FlowGroup[] = order.map((v) => ({ id: ids.get(v) as string, text: v, lane: true, line: 0 }));
  const into = new Set(steps);
  return { ...d, groups: [...d.groups, ...lanes], nodes: d.nodes.map((n) => (into.has(n) ? { ...n, parent: ids.get(s.of.get(n.id) as string) } : n)) };
}

/** The lanes each tied diagram is drawn with, by its element (flow.ts asks before laying it out). */
const lanesBy = new WeakMap<Element, LaneSet>();
export function lanesOf(element: Element): LaneSet | undefined {
  return lanesBy.get(element);
}

// ------------------------------------------------------------------ a record's new title (D251)

/** What a step stood for when last tied: its record's place among the records, its cells, and how many records there were. */
export interface TieSnapshot {
  index: number;
  cells: readonly string[];
  count: number;
}

/**
 * Steps whose record has a new title: tied before and not now, and their record (at the same
 * place, among as many records) differs from what it was in its title alone. A record taken
 * out or added moves the others, and a change to more than the title is another record: those
 * are left alone.
 */
export function renamedSteps(before: ReadonlyMap<string, TieSnapshot>, tiedNow: ReadonlySet<string>, rows: readonly { cells: readonly string[] }[], title: number): { id: string; from: string; to: string }[] {
  const out: { id: string; from: string; to: string }[] = [];
  for (const [id, b] of before) {
    if (tiedNow.has(id) || b.count !== rows.length) continue;
    const r = rows[b.index];
    if (!r) continue;
    let other = false;
    for (let i = 0; i < Math.max(r.cells.length, b.cells.length); i++) if (i !== title && (r.cells[i] ?? "") !== (b.cells[i] ?? "")) other = true;
    const from = (b.cells[title] ?? "").trim();
    const to = (r.cells[title] ?? "").trim();
    if (!other && from && to && from.toLowerCase() !== to.toLowerCase()) out.push({ id, from, to });
  }
  return out;
}

// ------------------------------------------------------------------ the tie

export interface TieOptions {
  /** Clicks pick, the strip sets a status (not in an export or print). */
  interactive: boolean;
  /** The diagram can be edited by hand: Enter and double-click are the editor's. */
  editable: boolean;
  /** The diagram's text as it is now (the editor's, with its writes on their way), when it can change. */
  text?: () => string;
  /** Writes the diagram's whole text as one undo step (the editor's commit); false when refused. */
  write?: (next: string, label: string) => Promise<boolean>;
  /** Draws the diagram again (its lanes changed). */
  redraw?: () => void;
  /**
   * How long after a record's new title its step is rewritten (ms): once the record's own
   * change is written, so the two writes to the document do not cross.
   */
  followAfter?: number;
}

/** Ties the drawn steps in `element` to the records `d.data` names; returns the clean-up. */
export function tieRecords(doc: Document, element: Element, d0: FlowDiagram, o: TieOptions): () => void {
  const name = d0.data;
  if (!name) return () => undefined;
  let d = d0;
  let readText: string | null = null;
  let view: LinkedView | null = null;
  let tied = new Map<string, Row>();
  let status = -1;
  let order: string[] = [];
  let shown: string | null = null;
  /** A sentence about what was just done here (steps added, a step that followed its record). */
  let note = "";
  /** What is wrong with `lane=` (a column the records do not have). */
  let laneNote = "";
  /** The lanes the drawing has now. */
  let drawnLanes = laneKey(lanesBy.get(element));
  /** What each step stood for at the last look, to see a record's new title. */
  let before = new Map<string, TieSnapshot>();
  /** New titles waiting to be written into their steps, and the timer that writes them. */
  const waiting = new Map<string, { id: string; from: string; to: string }>();
  let followTimer: ReturnType<typeof setTimeout> | undefined;
  const strip = h(doc, "div", { class: "selfp-fl-record", role: "group", "aria-label": "Record of the step", hidden: "" });

  const nodeEls = () => Array.from(element.querySelectorAll<SVGGElement>(".selfp-fl-node[data-id]"));
  const nodeOf = (t: EventTarget | null) => ((t as Element | null)?.closest?.(".selfp-fl-node[data-id]") as SVGGElement | null) ?? null;

  /** The diagram as it is now: the editor's text when it has one (a step may just have been added). */
  const current = (): FlowDiagram => {
    if (!o.text) return d0;
    const t = o.text();
    if (t !== readText) {
      readText = t;
      d = parseFlow(t).diagram;
    }
    return d;
  };

  const apply = (): void => {
    d = current();
    view = viewNamed(name, null, true);
    tied = new Map();
    if (view) {
      const v = view;
      const title = titleColumn(v.p.columns);
      status = statusColumn(v.p.columns);
      const rows = v.rows;
      const snap = new Map<string, TieSnapshot>();
      for (const [id, i] of matchSteps(d.nodes, rows.map((r) => r.cells[title] ?? ""))) {
        const r = rows[i];
        if (!r) continue;
        tied.set(id, r);
        snap.set(id, { index: i, cells: [...r.cells], count: rows.length });
      }
      follow(renamedSteps(before, new Set(tied.keys()), rows, title));
      before = snap;
      // (Records not on the page for a moment, their block drawn again: the lanes stay.)
      place(lanesFor(v, title));
    }
    order = view && status >= 0 ? statusChoices(view.p.columns[status]?.choices, view.rows.map((r) => r.cells[status] ?? "")) : [];
    const key = view ? recordsKey(view.p) : "";
    const picked = view ? picks.get(key) : undefined;
    const near = view ? related.get(key) : undefined;
    element.classList.toggle("has-records", tied.size > 0);
    for (const el of nodeEls()) {
      const id = el.getAttribute("data-id") ?? "";
      const r = tied.get(id);
      if (!r) {
        if (el.hasAttribute("data-record")) {
          el.removeAttribute("data-record");
          el.removeAttribute("data-status");
          el.style.removeProperty("--selfp-fl");
          el.classList.remove("is-record", "is-picked", "is-related");
          if (el.getAttribute("data-record-tint") === "1") el.classList.remove("is-tinted");
          el.removeAttribute("data-record-tint");
        }
        continue;
      }
      const st = status >= 0 ? (r.cells[status] ?? "").trim() : "";
      const tone = st ? toneOf(st, order) : null;
      el.setAttribute("data-record", String(r.index));
      el.classList.add("is-record");
      if (st) el.setAttribute("data-status", st);
      else el.removeAttribute("data-status");
      if (tone) {
        if (!el.classList.contains("is-tinted")) el.setAttribute("data-record-tint", "1");
        el.classList.add("is-tinted");
        el.style.setProperty("--selfp-fl", toneColor(tone));
      }
      el.classList.toggle("is-picked", picked === r.index);
      el.classList.toggle("is-related", !!near?.has(r.index));
      const label = el.getAttribute("aria-label")?.replace(/ \(.*\)$/, "") ?? "";
      el.setAttribute("aria-label", st ? `${label} (${st})` : label);
    }
    drawStrip();
  };

  /** The lanes of `lane=` from the records, or null (none asked for, or no such column: said in the strip). */
  const lanesFor = (v: LinkedView, title: number): LaneSet | null => {
    const want = d.laneColumn;
    laneNote = "";
    if (!want) return null;
    const cols = v.p.columns;
    const at = cols.findIndex((c) => c.name.trim().toLowerCase() === want.trim().toLowerCase());
    if (at < 0) {
      laneNote = `${name} has no column called “${want}”, so the steps are not put in lanes. Its columns are ${cols.map((c) => c.name).join(", ")}.`;
      return null;
    }
    return laneSet(d.nodes, v.rows, title, at, cols[at]?.choices);
  };

  /** The diagram is drawn again when its lanes are not the ones drawn. */
  const place = (lanes: LaneSet | null): void => {
    const key = laneKey(lanes);
    if (key === drawnLanes) return;
    drawnLanes = key;
    if (lanes && key) lanesBy.set(element, lanes);
    else lanesBy.delete(element);
    o.redraw?.();
    if (o.interactive && !strip.isConnected) element.appendChild(strip);
  };

  /**
   * Steps whose record has a new title follow it: their tie is rewritten (one undo step of
   * the diagram), a moment later, once the record's own change has been written.
   */
  const follow = (renames: { id: string; from: string; to: string }[]): void => {
    if (!renames.length) return;
    for (const r of renames) waiting.set(r.id, r);
    const what = renames.length === 1 ? `“${renames[0]?.from}” is now “${renames[0]?.to}”` : `${renames.length} records have new titles`;
    if (!o.write || !o.text) {
      note = `${what}: ${renames.length === 1 ? "its step no longer stands for it" : "their steps no longer stand for them"}; this diagram cannot be changed here.`;
      waiting.clear();
      return;
    }
    note = `${what}: ${renames.length === 1 ? "its step follows it" : "their steps follow them"}.`;
    if (followTimer !== undefined) clearTimeout(followTimer);
    followTimer = setTimeout(writeFollow, o.followAfter ?? 500);
  };

  const writeFollow = (): void => {
    followTimer = undefined;
    const list = [...waiting.values()];
    waiting.clear();
    if (!list.length || !o.write || !o.text) return;
    // Still so: the record has its new title and no step stands for it yet.
    const v = viewNamed(name, null, true);
    const titles = v ? new Set(v.rows.map((r) => (r.cells[titleColumn(v.p.columns)] ?? "").trim().toLowerCase())) : null;
    const now = current();
    const todo = list.filter((r) => (!titles || titles.has(r.to.toLowerCase())) && !now.nodes.some((n) => stepTitle(n).toLowerCase() === r.to.toLowerCase()));
    const was = o.text();
    const next = todo.reduce((t, r) => followRecord(t, r.id, r.from, r.to), was);
    if (next === was) return;
    const one = todo[0];
    void o.write(next, todo.length === 1 && one ? `Step follows “${one.to}”` : "Steps follow their records").then((ok) => {
      if (ok) return;
      note = `${todo.length === 1 && one ? `“${one.from}” is now “${one.to}”` : "Records have new titles"}, and the diagram could not be changed: write the new title in the step to tie it again.`;
      drawStrip();
    });
  };

  /** Writes a step for every record that has none (D251). */
  const addMissing = async (): Promise<void> => {
    const v = view;
    if (!v || !o.write || !o.text) return;
    const r = addRecordSteps(o.text(), recordSteps(v.p.columns, v.rows));
    const n = r.added.length;
    if (!n) {
      note = `Every record of ${name} has a step already: nothing to add.`;
      drawStrip();
      return;
    }
    note = `Added ${n} ${n === 1 ? "step" : "steps"} for the records not drawn${r.links ? `, and ${r.links} ${r.links === 1 ? "link" : "links"} from their after column` : ""}.`;
    const ok = await o.write(r.text, n === 1 ? "Add a record as a step" : `Add ${n} records as steps`);
    if (!ok) note = "Not added: the diagram's text could not be changed. Try again.";
    drawStrip();
  };

  /** The sentences the strip says: what was just done, and what is wrong with the lanes. */
  const notes = (): HTMLElement[] => [note, laneNote].filter(Boolean).map((t) => h(doc, "span", { class: "selfp-fl-record-note", role: "status" }, t));

  /** The strip under the diagram: the shown step's record, its status to set, and Open; else the records drawn and what is not. */
  const drawStrip = (): void => {
    const r = shown ? tied.get(shown) : undefined;
    // A step that stands for no record yet: the strip offers to make it one (D224).
    const loose = shown && !r ? d.nodes.find((n) => n.id === shown) : undefined;
    if (o.interactive && view && loose && !view.readonly) {
      const v = view;
      const name = stepTitle(loose);
      const add = h(doc, "button", { type: "button", class: "selfp-fl-record-open" }, "Add as a record");
      add.addEventListener("click", () => {
        const titleCol = v.p.columns[titleColumn(v.p.columns)];
        v.openSheet("add", null, titleCol ? { [titleCol.name]: name } : {});
        v.el.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
      });
      strip.replaceChildren(h(doc, "span", { class: "selfp-fl-record-title" }, name), h(doc, "span", { class: "selfp-fl-record-none" }, "No record of this step yet."), add, ...notes());
      strip.hidden = false;
      return;
    }
    if (o.interactive && view && r) {
      const v = view;
      const title = (r.cells[titleColumn(v.p.columns)] ?? "").trim();
      const parts: HTMLElement[] = [h(doc, "span", { class: "selfp-fl-record-title" }, title)];
      if (status >= 0) {
        const col = v.p.columns[status];
        const now = (r.cells[status] ?? "").trim();
        const seg = h(doc, "div", { class: "selfp-fl-record-seg", role: "group", "aria-label": col?.name ?? "Status" });
        for (const value of order) {
          const tone = toneOf(value, order);
          const b = h(doc, "button", { type: "button", class: "selfp-fl-record-btn", "aria-pressed": String(value.toLowerCase() === now.toLowerCase()), "data-value": value });
          if (tone) b.style.setProperty("--tone", toneColor(tone));
          b.append(h(doc, "i", { "aria-hidden": "true" }), value);
          if (v.readonly) b.setAttribute("disabled", "");
          b.addEventListener("click", () => {
            if (value.toLowerCase() === now.toLowerCase()) return;
            void v.write(`Set ${col?.name ?? "status"} to ${value}`, r, [[status, value]]);
          });
          seg.append(b);
        }
        parts.push(seg);
      }
      if (!v.readonly) {
        const open = h(doc, "button", { type: "button", class: "selfp-fl-record-open" }, "Open record");
        open.addEventListener("click", () => {
          v.openSheet("edit", r, {});
          v.el.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
        });
        parts.push(open);
      }
      strip.replaceChildren(...parts, ...notes());
      strip.hidden = false;
      return;
    }
    // Nothing picked, in a diagram that can be changed: how many records are drawn, and a way to draw the rest.
    if (o.interactive && view && o.write && o.text) {
      const titles = new Set(recordSteps(view.p.columns, view.rows).map((x) => x.title.trim().toLowerCase()).filter(Boolean));
      const drawn = new Set([...tied.values()].map((x) => (x.cells[titleColumn(view?.p.columns ?? [])] ?? "").trim().toLowerCase()));
      const add = h(doc, "button", { type: "button", class: "selfp-fl-record-open", "data-testid": "flow-records-add" }, "Add records not drawn");
      add.addEventListener("click", () => void addMissing());
      strip.replaceChildren(
        h(doc, "span", { class: "selfp-fl-record-title" }, name),
        h(doc, "span", { class: "selfp-fl-record-count" }, `${[...titles].filter((t) => drawn.has(t)).length} of ${titles.size} ${titles.size === 1 ? "record" : "records"} drawn`),
        add,
        ...notes(),
      );
      strip.hidden = false;
      return;
    }
    const said = o.interactive ? notes() : [];
    strip.replaceChildren(...said);
    strip.hidden = said.length === 0;
  };

  const pick = (el: SVGGElement): void => {
    const id = el.getAttribute("data-id") ?? "";
    const r = tied.get(id);
    if (!view) return;
    note = "";
    if (!r) {
      // No record: shown in the strip, with a way to add one.
      shown = shown === id ? null : id;
      apply();
      return;
    }
    shown = id;
    const key = recordsKey(view.p);
    view.pickRecord(picks.get(key) === r.index ? null : r.index);
    apply();
  };

  const offs: (() => void)[] = [onLinks(apply)];
  if (o.interactive) {
    const click = (e: Event) => {
      const el = nodeOf(e.target);
      if (el && (el.hasAttribute("data-record") || tied.size > 0)) pick(el);
    };
    const key = (e: Event) => {
      const k = e as KeyboardEvent;
      if (o.editable || (k.key !== "Enter" && k.key !== " ")) return;
      const el = nodeOf(k.target);
      if (!el?.hasAttribute("data-record")) return;
      k.preventDefault();
      pick(el);
    };
    element.addEventListener("click", click, true);
    element.addEventListener("keydown", key, true);
    offs.push(() => element.removeEventListener("click", click, true), () => element.removeEventListener("keydown", key, true));
  }
  // The diagram is drawn again when it changes (a state, a step, an edit by hand, its lanes):
  // its new boxes are tied again, and the strip is put back under it.
  let queued = false;
  const MO = doc.defaultView?.MutationObserver;
  if (MO) {
    const mo = new MO((list) => {
      if (list.every((m) => strip.contains(m.target))) return;
      if (queued) return;
      queued = true;
      (doc.defaultView?.requestAnimationFrame ?? ((f: () => void) => setTimeout(f, 16)))(() => {
        queued = false;
        if (o.interactive && !strip.isConnected) element.appendChild(strip);
        apply();
      });
    });
    mo.observe(element, { childList: true, subtree: true });
    offs.push(() => mo.disconnect());
  }
  if (o.interactive) element.appendChild(strip);
  apply();
  return () => {
    for (const off of offs) off();
    if (followTimer !== undefined) clearTimeout(followTimer);
    strip.remove();
  };
}
