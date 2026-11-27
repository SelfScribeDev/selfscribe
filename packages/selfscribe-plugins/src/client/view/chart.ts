/**
 * A chart view's numbers (D134): the records a view keeps, grouped into categories (a column's
 * values, or a date column by day, week, month, quarter or year) with a total per category.
 * Pure functions, no DOM; the rules are the engine's (selfscribe-plugins `data/chart.rs`), so
 * the chart the client draws shows the numbers of the static table.
 */

import { civilFromDays, daysFromCivil, decText, groupRows, parseDate, parseDec, ratingOf, total, type Agg, type Row, type Table, type ViewOptions } from "./model.js";
import { totalHeading, totalWords } from "./numbers.js";

export type ChartType = "bar" | "hbar" | "line" | "area" | "pie" | "donut";
export type Period = "day" | "week" | "month" | "quarter" | "year";

export interface ChartSeries {
  name: string;
  /** Exact decimal text per category; `null` is a gap. */
  values: (string | null)[];
}

export interface ChartNumbers {
  /** The category column's name. */
  header: string;
  categories: string[];
  series: ChartSeries[];
  /** Records without a date, when the categories are dates. */
  undated: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Buckets filled in between the first and the last date at most; a longer range shows only the buckets with records. */
const MAX_FILLED = 400;

/** The totals a chart draws: `sum`, `avg`, `min`, `max` of number or rating columns, and `count`; `count` when there are none. */
export function measures(view: ViewOptions, table: Table): [Agg, string | null][] {
  const out = view.totals.filter(([agg, c]) => {
    if (c === null) return agg === "count";
    const col = table.columns[table.index(c)];
    return col?.type === "number" || col?.type === "rating";
  });
  return out.length > 0 ? out : [["count", null]];
}

/** Whether a view could be drawn as a chart: something to count or add up. */
export function canChart(view: ViewOptions, table: Table): boolean {
  return table.columns.length > 0 && (table.columns.some((c) => c.type === "number" || c.type === "rating") || view.totals.some(([a]) => a === "count"));
}

/**
 * The category column and the series column (-1: none), as the engine's plan picks them: `by`,
 * else `group` alone, else the first choice column, else the first date column, else the first.
 */
export function chartColumns(view: ViewOptions, table: Table): { by: number; group: number } {
  const by = view.by === null ? -1 : table.index(view.by);
  const group = view.group === null ? -1 : table.index(view.group);
  if (by >= 0) return { by, group };
  if (group >= 0) return { by: group, group: -1 };
  const choice = table.columns.findIndex((c) => c.type === "choice");
  const date = table.columns.findIndex((c) => c.type === "date");
  return { by: choice >= 0 ? choice : date >= 0 ? date : 0, group: -1 };
}

function value(rows: readonly Row[], table: Table, agg: Agg, col: string | null): string | null {
  if (agg === "count") return String(rows.length);
  const v = total(rows, table, agg, col);
  if (v === null || (agg !== "min" && agg !== "max")) return v;
  const c = table.columns[col === null ? -1 : table.index(col)];
  if (c?.type === "rating") {
    const n = ratingOf(v);
    return n === null ? null : String(n);
  }
  const d = parseDec(v);
  return d ? decText(d) : null;
}

function bucket(p: Period, ymd: readonly [number, number, number]): number {
  const [y, m, d] = ymd;
  const days = daysFromCivil(y, m, d);
  switch (p) {
    case "day":
      return days;
    case "week":
      return days - (((days + 3) % 7) + 7) % 7;
    case "month":
      return y * 12 + m - 1;
    case "quarter":
      return y * 4 + Math.floor((m - 1) / 3);
    case "year":
      return y;
  }
}

function iso(days: number): string {
  const [y, m, d] = civilFromDays(days);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function bucketLabel(p: Period, k: number): string {
  const mod = (a: number, b: number) => ((a % b) + b) % b;
  switch (p) {
    case "day":
    case "week":
      return iso(k);
    case "month":
      return `${MONTHS[mod(k, 12)]} ${Math.floor(k / 12)}`;
    case "quarter":
      return `${Math.floor(k / 4)} Q${mod(k, 4) + 1}`;
    case "year":
      return String(k);
  }
}

function categories(rows: readonly Row[], table: Table, by: number, period: Period): { cats: { label: string; rows: Row[] }[]; undated: number } {
  const col = table.columns[by];
  if (!col) return { cats: [], undated: 0 };
  if (col.type !== "date") {
    return { cats: groupRows(rows, col, by, false).map((g) => ({ label: g.value === "" ? "(none)" : g.value, rows: g.rows })), undated: 0 };
  }
  const keyed = new Map<number, Row[]>();
  let undated = 0;
  for (const r of rows) {
    const d = parseDate((r.cells[by] ?? "").trim());
    if (!d) {
      undated++;
      continue;
    }
    const k = bucket(period, d.ymd);
    const list = keyed.get(k);
    if (list) list.push(r);
    else keyed.set(k, [r]);
  }
  let keys = [...keyed.keys()].sort((a, b) => a - b);
  const step = period === "week" ? 7 : 1;
  const lo = keys[0];
  const hi = keys[keys.length - 1];
  if (lo !== undefined && hi !== undefined && (hi - lo) / step <= MAX_FILLED) {
    keys = [];
    for (let k = lo; k <= hi; k += step) keys.push(k);
  }
  return { cats: keys.map((k) => ({ label: bucketLabel(period, k), rows: keyed.get(k) ?? [] })), undated };
}

/** The chart of `rows` (already filtered, searched and sorted) as the view says. */
export function chartOf(rows: readonly Row[], table: Table, view: ViewOptions): ChartNumbers {
  const { by, group } = chartColumns(view, table);
  const header = table.columns[by]?.name ?? "";
  const { cats, undated } = categories(rows, table, by, view.period ?? "day");
  const ms = measures(view, table);
  const series: ChartSeries[] = [];
  const first = ms[0];
  const gcol = table.columns[group];
  if (gcol && first) {
    const [agg, c] = first;
    const kept = cats.flatMap((x) => x.rows);
    for (const g of groupRows(kept, gcol, group, false)) {
      series.push({
        name: g.value === "" ? "(none)" : g.value,
        values: cats.map((x) => value(x.rows.filter((r) => (r.cells[group] ?? "").trim() === g.value), table, agg, c)),
      });
    }
  } else {
    // Each series by its column, as a heading writes it (`Planned`, `Average joints`).
    for (const [agg, c] of ms) {
      const words = c === null ? null : totalWords(table.columns[table.index(c)], c);
      series.push({ name: totalHeading(agg, words), values: cats.map((x) => value(x.rows, table, agg, c)) });
    }
  }
  return { header, categories: cats.map((x) => x.label), series, undated };
}
