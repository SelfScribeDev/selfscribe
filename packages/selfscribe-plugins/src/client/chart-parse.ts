/**
 * The `chart` plugin's input: a few `key: value` header lines, then CSV-like rows. The first
 * row names the columns (the category column, then one column per series); every other row
 * is a category and its values. Tabs, `|` (Markdown tables) and `;` work as delimiters too.
 *
 * ```
 * type: bar
 * title: Visitors
 * Month, 2025, 2026
 * Jan, 120, 180
 * ```
 */

import { splitLine } from "./csv.js";

export type ChartKind = "bar" | "hbar" | "line" | "area" | "pie" | "donut" | "scatter";

export const CHART_TYPES: Record<string, { kind: ChartKind; stacked?: boolean }> = {
  bar: { kind: "bar" },
  column: { kind: "bar" },
  columns: { kind: "bar" },
  grouped: { kind: "bar" },
  "grouped-bar": { kind: "bar" },
  stacked: { kind: "bar", stacked: true },
  "stacked-bar": { kind: "bar", stacked: true },
  hbar: { kind: "hbar" },
  barh: { kind: "hbar" },
  horizontal: { kind: "hbar" },
  "horizontal-bar": { kind: "hbar" },
  "stacked-hbar": { kind: "hbar", stacked: true },
  "stacked-horizontal": { kind: "hbar", stacked: true },
  line: { kind: "line" },
  lines: { kind: "line" },
  area: { kind: "area" },
  "stacked-area": { kind: "area", stacked: true },
  pie: { kind: "pie" },
  donut: { kind: "donut" },
  doughnut: { kind: "donut" },
  ring: { kind: "donut" },
  scatter: { kind: "scatter" },
  points: { kind: "scatter" },
};

const KEYS = [
  "type",
  "title",
  "subtitle",
  "caption",
  "x",
  "y",
  "stacked",
  "legend",
  "values",
  "unit",
  "prefix",
  "min",
  "max",
  "palette",
  "height",
] as const;
type Key = (typeof KEYS)[number];

export interface ChartSpec {
  kind: ChartKind;
  type: string;
  title?: string;
  subtitle?: string;
  caption?: string;
  xLabel?: string;
  yLabel?: string;
  stacked: boolean;
  legend: boolean | undefined;
  values: boolean;
  unit: string;
  prefix: string;
  min?: number;
  max?: number;
  palette?: string;
  /** Plot height in viewBox units (`height: 300`). */
  height?: number;
}

export interface Series {
  name: string;
  values: (number | null)[];
}

export interface ChartData {
  /** Name of the first column (`Month`). */
  header: string;
  categories: string[];
  /** Scatter: the numeric x of each row. */
  xs: number[];
  series: Series[];
}

export interface ChartError {
  message: string;
  /** 1-based line within the block. */
  line?: number;
}

export type ParsedChart = { ok: true; spec: ChartSpec; data: ChartData } | { ok: false; error: ChartError };

const PALETTES = ["theme", "vivid", "pastel", "mono"];
const YES = /^(yes|on|true|1)$/i;
const NO = /^(no|off|false|0|none|hidden)$/i;

function fail(message: string, line?: number): ParsedChart {
  return { ok: false, error: { message, line } };
}

/** Levenshtein distance, for "did you mean". */
function distance(a: string, b: string): number {
  const d: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0] ?? 0;
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j] ?? 0;
      d[j] = Math.min((d[j] ?? 0) + 1, (d[j - 1] ?? 0) + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length] ?? 0;
}

function suggest(word: string, options: readonly string[]): string {
  let best = "";
  let score = Infinity;
  for (const o of options) {
    const s = distance(word.toLowerCase(), o);
    if (s < score) {
      score = s;
      best = o;
    }
  }
  return score <= 2 ? ` Did you mean “${best}”?` : "";
}

/** Splits one row on `delim`, honouring `"quoted, fields"` (`""` is a quote). */
export function splitRow(line: string, delim: string): string[] {
  if (delim === "|") {
    const t = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return t.split("|").map((c) => c.trim());
  }
  return splitLine(line, delim);
}

function detectDelimiter(line: string): string {
  if (line.includes("\t")) return "\t";
  if (/^\s*\|/.test(line) || (line.includes("|") && !line.includes(","))) return "|";
  if (line.includes(";") && !line.includes(",")) return ";";
  return ",";
}

/** A number as people write it: `1200`, `-3.5`, `1_000`, `$12`, `45%`, `1 200`. `null` for blank. */
export function parseNumber(cell: string, decimalComma = false): number | null | undefined {
  let t = cell.trim();
  // With `;` between fields, `1,5` is one and a half (a decimal comma).
  if (decimalComma && /^-?[^,]*\d,\d+%?$/.test(t)) t = t.replace(",", ".");
  if (t === "" || t === "-" || t === "—" || t === "–" || /^n\/?a$/i.test(t)) return null;
  const cleaned = t
    .replace(/^[+]/, "")
    .replace(/^(-?)\s*[$€£¥₹]\s*/, "$1")
    .replace(/\s*%$/, "")
    .replace(/[_\s   ]/g, "")
    .replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

const isSeparator = (cells: string[]): boolean => cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));

/** Parses a chart block. Never throws. */
export function parseChart(text: string, defaultType = "bar"): ParsedChart {
  const lines = text.split(/\r?\n/);
  const head: Partial<Record<Key, string>> = {};
  const rows: { cells: string[]; line: number }[] = [];
  let delim: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const line = raw.trim();
    const n = i + 1;
    if (line === "" || line.startsWith("//") || /^#(\s|$)/.test(line)) continue;
    if (delim === null) {
      const m = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
      if (m) {
        const key = (m[1] ?? "").toLowerCase();
        if ((KEYS as readonly string[]).includes(key)) {
          head[key as Key] = (m[2] ?? "").trim();
          continue;
        }
        if (!/[,\t|;]/.test(line)) {
          return fail(`Unknown setting “${m[1]}”.${suggest(key, KEYS)} Settings are ${KEYS.join(", ")}.`, n);
        }
      }
      delim = detectDelimiter(line);
    }
    const cells = splitRow(raw, delim);
    if (delim === "|" && isSeparator(cells)) continue;
    rows.push({ cells, line: n });
  }

  const typeWord = (head.type ?? defaultType).toLowerCase().trim();
  const type = CHART_TYPES[typeWord];
  if (!type) {
    const line = lines.findIndex((l) => /^\s*type\s*:/i.test(l)) + 1 || undefined;
    return fail(
      `Unknown chart type “${head.type}”.${suggest(typeWord, Object.keys(CHART_TYPES))} Try bar, stacked, hbar, line, area, pie, donut or scatter.`,
      line,
    );
  }
  const keyLine = (k: string) => lines.findIndex((l) => new RegExp(`^\\s*${k}\\s*:`, "i").test(l)) + 1 || undefined;

  const flag = (k: Key): boolean | undefined => {
    const v = head[k];
    if (v === undefined) return undefined;
    if (YES.test(v)) return true;
    if (NO.test(v)) return false;
    return undefined;
  };
  for (const k of ["stacked", "legend", "values"] as const) {
    if (head[k] !== undefined && flag(k) === undefined) return fail(`“${k}” takes yes or no, not “${head[k]}”.`, keyLine(k));
  }
  const num = (k: "min" | "max" | "height"): number | undefined | false => {
    const v = head[k];
    if (v === undefined || v === "") return undefined;
    const n = parseNumber(v);
    return typeof n === "number" ? n : false;
  };
  const min = num("min");
  const max = num("max");
  const height = num("height");
  if (min === false) return fail(`“min” must be a number, not “${head.min}”.`, keyLine("min"));
  if (max === false) return fail(`“max” must be a number, not “${head.max}”.`, keyLine("max"));
  if (height === false || (height !== undefined && (height < 120 || height > 1200))) {
    return fail(`“height” must be a number between 120 and 1200.`, keyLine("height"));
  }
  if (min !== undefined && max !== undefined && min >= max) return fail("“min” must be less than “max”.", keyLine("max"));
  const palette = head.palette?.toLowerCase();
  if (palette !== undefined && !PALETTES.includes(palette)) {
    return fail(`Unknown palette “${head.palette}”. Palettes are ${PALETTES.join(", ")}.`, keyLine("palette"));
  }

  const spec: ChartSpec = {
    kind: type.kind,
    type: typeWord,
    title: head.title || undefined,
    subtitle: head.subtitle || undefined,
    caption: head.caption || undefined,
    xLabel: head.x || undefined,
    yLabel: head.y || undefined,
    stacked: type.stacked ?? flag("stacked") ?? false,
    legend: flag("legend"),
    values: flag("values") ?? false,
    unit: head.unit ?? "",
    prefix: head.prefix ?? "",
    min,
    max,
    palette,
    height,
  };

  if (rows.length === 0) return fail("No data yet. Add a header row (for example “Month, Sales”) and one row per category.");

  // Header row: skipped when its value columns are all numbers (then series are numbered).
  const first = rows[0];
  if (!first) return fail("No data rows.");
  // Value columns named by years (`Month, 2025, 2026`) are still a header.
  const values = first.cells.slice(1);
  const yearLike = values.every((c) => /^(1[5-9]|2\d)\d\d$/.test(c.trim())) && typeof parseNumber(first.cells[0] ?? "") !== "number";
  const firstIsData = first.cells.length > 1 && !yearLike && values.every((c) => typeof parseNumber(c) === "number");
  const columns = firstIsData
    ? ["", ...first.cells.slice(1).map((_, i) => (first.cells.length > 2 ? `Series ${i + 1}` : spec.yLabel ?? "Value"))]
    : first.cells;
  const dataRows = firstIsData ? rows : rows.slice(1);
  if (columns.length < 2) {
    return fail("Each row needs a label and at least one value, separated by commas (“Jan, 120”).", first.line);
  }
  if (dataRows.length === 0) return fail("The header is there; now add rows of data below it.", first.line);

  const series: Series[] = columns.slice(1).map((name, i) => ({ name: name || `Series ${i + 1}`, values: [] }));
  const data: ChartData = { header: columns[0] ?? "", categories: [], xs: [], series };

  for (const row of dataRows) {
    if (row.cells.length > columns.length) {
      return fail(
        `This row has ${row.cells.length - 1} values but the header names ${columns.length - 1} series.`,
        row.line,
      );
    }
    const label = row.cells[0] ?? "";
    if (spec.kind === "scatter") {
      const x = parseNumber(label);
      if (typeof x !== "number") return fail(`Scatter rows start with a number (x), not “${label}”.`, row.line);
      data.xs.push(x);
    }
    data.categories.push(label);
    for (let j = 0; j < series.length; j++) {
      const cell = row.cells[j + 1] ?? "";
      const v = parseNumber(cell, delim === ";");
      if (v === undefined) {
        return fail(`“${cell.trim()}” is not a number (column “${series[j]?.name ?? j + 1}”).`, row.line);
      }
      series[j]?.values.push(v);
    }
  }

  if (spec.kind === "pie" || spec.kind === "donut") {
    const vals = series[0]?.values ?? [];
    const bad = vals.findIndex((v) => v !== null && v < 0);
    if (bad >= 0) return fail("Pie and donut slices cannot be negative.", dataRows[bad]?.line);
    if (!vals.some((v) => v !== null && v > 0)) return fail("A pie needs at least one value above zero.", first.line);
  }
  if (!series.some((s) => s.values.some((v) => v !== null))) return fail("Every value is blank.", first.line);
  return { ok: true, spec, data };
}
