/**
 * What links views of the same records (D220, D221): the views on the page, the record picked
 * and the days picked for each set of records, and a signal when any of it changes, so a map
 * block that shows a table's records as a layer can follow too. Small on purpose: the map
 * block imports it without the whole data view.
 */

import type { Payload, Row } from "./model.js";

/** What a data view offers the views and maps linked to it. */
export interface LinkedView {
  readonly p: Payload;
  readonly rows: Row[];
  readonly el: HTMLElement;
  readonly readonly: boolean;
  pickRecord(index: number | null): void;
  showPick(follow: boolean): void;
  windowHook: (() => void) | null;
  write(label: string, r: Row, changed: readonly (readonly [number, string])[]): Promise<void>;
  openSheet(mode: "add" | "edit", row: Row | null, preset: Record<string, string>): void;
  /** A record's colour in every view of these records (D259): its status's, or a rule's; null for none. */
  toneOf?(r: Row): string | null;
}

export const live = new Set<LinkedView>();
export const picks = new Map<string, number>();
export const windows = new Map<string, [number, number]>();
/** Records related to the picked one through a `choice(from …)` column (D223), per records key. */
export const related = new Map<string, Set<number>>();

/** The names a view's records go by: a data block's name, a file, `db/table`, without `.csv`. */
export function namesOf(p: Payload): string[] {
  const s = p.source;
  const out = [s.name, s.file, s.file && s.name ? `${s.file}/${s.name}` : null, s.query].filter((x): x is string => !!x);
  return [...new Set(out.flatMap((n) => [n.toLowerCase(), n.toLowerCase().replace(/\.csv$/, "")]))];
}

/** The column of `rows` whose values are the ones a link names (the key it points at). */
function keyColumn(columns: number, rows: readonly Row[], values: ReadonlySet<string>): number {
  let best = 0;
  let bestHits = -1;
  for (let i = 0; i < columns; i++) {
    let hits = 0;
    for (const r of rows) if (values.has((r.cells[i] ?? "").trim())) hits++;
    if (hits > bestHits) [best, bestHits] = [i, hits];
  }
  return best;
}

/**
 * The records of `to` related to record `r` of `from`: the one `r` points at through a
 * `choice(from …)` column (a job's client), and those that point at `r` (a client's jobs).
 */
export function relatedRecords(from: LinkedView, r: Row, to: LinkedView): Set<number> {
  const out = new Set<number>();
  const toNames = namesOf(to.p);
  const fromNames = namesOf(from.p);
  const named = (source: string, names: string[]) => {
    const s = source.toLowerCase();
    return names.includes(s) || names.includes(s.replace(/\.csv$/, "")) || names.some((n) => s.endsWith(`/${n}`));
  };
  // `r` points at records of `to`.
  from.p.columns.forEach((c, i) => {
    if (!c.link || !named(c.link.source, toNames)) return;
    const values = new Set(c.link.at.map(([v]) => v.trim()));
    const key = keyColumn(to.p.columns.length, to.rows, values);
    const v = (r.cells[i] ?? "").trim();
    if (v) for (const o of to.rows) if ((o.cells[key] ?? "").trim() === v) out.add(o.index);
  });
  // Records of `to` point at `r`.
  to.p.columns.forEach((c, i) => {
    if (!c.link || !named(c.link.source, fromNames)) return;
    const values = new Set(c.link.at.map(([v]) => v.trim()));
    const key = keyColumn(from.p.columns.length, from.rows, values);
    const v = (r.cells[key] ?? "").trim();
    if (v) for (const o of to.rows) if ((o.cells[i] ?? "").trim() === v) out.add(o.index);
  });
  return out;
}

/** Which records a view shows: views with the same key are linked. */
export function recordsKey(p: Payload): string {
  return `${p.source.file ?? ""}|${p.source.query ?? p.source.name ?? ""}`;
}

/**
 * The other views of the same records. A view out of the page (a block put away while out of
 * sight) stays linked and is kept up to date, so it is right when it comes back; the oldest
 * of those are let go once there are many.
 */
export function linkedTo(v: LinkedView): LinkedView[] {
  const k = recordsKey(v.p);
  if (live.size > 240) {
    for (const o of live) {
      if (live.size <= 160) break;
      if (!o.el.isConnected) live.delete(o);
    }
  }
  return [...live].filter((o) => o !== v && recordsKey(o.p) === k);
}

/**
 * The view on the page that shows the records a name stands for: the data block's name
 * (`visits`), a file (`places.csv`), or a database's table (`shop.sqlite/clients`). The newest
 * one in the page wins.
 */
export function viewNamed(name: string, root: ParentNode | null = null, parked = false): LinkedView | null {
  const want = name.trim().toLowerCase().replace(/\.csv$/, "");
  let found: LinkedView | null = null;
  let away: LinkedView | null = null;
  for (const v of live) {
    if (root && v.el.isConnected && !(root as Node).contains(v.el)) continue;
    const s = v.p.source;
    const names = [s.name, s.file, s.file && s.name ? `${s.file}/${s.name}` : null].filter((x): x is string => !!x).map((x) => x.toLowerCase().replace(/\.csv$/, ""));
    if (!names.includes(want)) continue;
    if (v.el.isConnected) found = v;
    else away = v;
  }
  // A view put away while out of sight still has the records, when nothing on the page does.
  return found ?? (parked ? away : null);
}

const listeners = new Set<() => void>();
let queued = false;

/** Calls `fn` (once a frame at most) when views are drawn, or a pick or a window changes. */
export function onLinks(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function linksChanged(): void {
  if (queued) return;
  queued = true;
  const run = () => {
    queued = false;
    for (const fn of [...listeners]) {
      try {
        fn();
      } catch {
        // one listener must not stop the others
      }
    }
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
  else setTimeout(run, 16);
}
