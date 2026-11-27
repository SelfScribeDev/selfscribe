/**
 * The `layout` block (v1.5 X24): documents side by side, or in a grid, written as a picture
 * of the grid.
 *
 *     columns 2fr 1fr
 *     height 80vh
 *     intro.self       | tides.self
 *     notes.self#todo  | tides.self
 *
 * A line with `|` (or a lone file name) is a row; `|` separates its cells. A name repeated in
 * neighbouring cells is one cell over all of them (it must make a rectangle). `.` is an empty
 * cell. `file.self#Heading` shows only that section. Other lines are options: `columns`, `rows`,
 * `gap`, `height`, `look` (`cards`, `plain` or `split`) and `title`. `//` starts a comment.
 */

export type Look = "cards" | "plain" | "split";

export interface LayoutCell {
  /** The area name (a, b, c…) used in `grid-template-areas`. */
  area: string;
  /** The document path as written, without the fragment. */
  path: string;
  /** The section to show (`#Heading`), or "". */
  fragment: string;
  /** Rows and columns it covers (1-based, end exclusive), for reading order and checks. */
  row: number;
  col: number;
  rowEnd: number;
  colEnd: number;
}

export interface Layout {
  cells: LayoutCell[];
  rows: number;
  cols: number;
  /** `grid-template-areas`, one quoted string per row. */
  areas: string[];
  columns: string[];
  rowSizes: string[];
  gap: string;
  height: string;
  look: Look;
  title: string;
  /** Problems found (shown under the grid); the grid still renders. */
  notes: string[];
}

const OPTIONS = new Set(["columns", "cols", "rows", "gap", "height", "look", "title"]);
const SIZE = /^(\d+(\.\d+)?(fr|px|em|rem|%|vh|vw|ch)?|auto|min-content|max-content)$/;
const LENGTH = /^\d+(\.\d+)?(px|em|rem|%|vh|vw|ch)?$/;

function unit(v: string, fallback = "px"): string {
  return /^\d+(\.\d+)?$/.test(v) ? `${v}${fallback}` : v;
}

/** Looks like a document (`notes.self`, `a/b.md#x`) rather than an option line. */
function isDocument(cell: string): boolean {
  return /\.(self|md|markdown)(#.*)?$/i.test(cell) || cell === ".";
}

export function parseLayout(source: string): Layout {
  const notes: string[] = [];
  const grid: string[][] = [];
  const out: Layout = { cells: [], rows: 0, cols: 0, areas: [], columns: [], rowSizes: [], gap: "16px", height: "", look: "cards", title: "", notes };
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)\/\/.*$/, "").trim();
    if (!line) continue;
    const word = /^(\w+)\s*:?\s*(.*)$/.exec(line);
    const key = word?.[1]?.toLowerCase() ?? "";
    if (!line.includes("|") && OPTIONS.has(key) && !isDocument(line)) {
      const value = (word?.[2] ?? "").trim();
      const parts = value.split(/\s+/).filter(Boolean);
      if (key === "columns" || key === "cols") {
        // `columns 3` is three equal columns.
        if (parts.length === 1 && /^\d+$/.test(parts[0] ?? "") && Number(parts[0]) <= 12) out.columns = Array.from({ length: Number(parts[0]) }, () => "1fr");
        else if (parts.every((p) => SIZE.test(p))) out.columns = parts.map((p) => unit(p, "fr"));
        else notes.push(`columns: sizes like 1fr 2fr, 300px or auto (not “${value}”)`);
      } else if (key === "rows") {
        if (parts.every((p) => SIZE.test(p))) out.rowSizes = parts.map((p) => unit(p, "fr"));
        else notes.push(`rows: sizes like auto 1fr or 400px (not “${value}”)`);
      } else if (key === "gap") {
        const g = value === "none" ? "0" : value === "wide" ? "32px" : value === "narrow" ? "8px" : value;
        if (LENGTH.test(g)) out.gap = unit(g);
        else notes.push(`gap: a length like 16 or 2em, or narrow, wide or none (not “${value}”)`);
      } else if (key === "height") {
        if (value === "auto" || value === "") out.height = "";
        else if (value === "screen" || value === "full") out.height = "85vh";
        else if (LENGTH.test(value)) out.height = unit(value);
        else notes.push(`height: a length like 600, 70vh, or screen (not “${value}”)`);
      } else if (key === "look") {
        if (value === "cards" || value === "plain" || value === "split") out.look = value;
        else notes.push(`look: cards, plain or split (not “${value}”)`);
      } else if (key === "title") out.title = value;
      continue;
    }
    grid.push(line.split("|").map((c) => c.trim()));
  }
  if (grid.length === 0) {
    notes.push("No documents yet: write file names separated by |, one row per line.");
    return out;
  }
  const cols = Math.max(...grid.map((r) => r.length));
  for (const r of grid) while (r.length < cols) r.push(r[r.length - 1] ?? ".");
  // Area names: the same text in neighbouring cells is one area when it makes a rectangle.
  const names = new Map<string, string>();
  const boxes = new Map<string, { r0: number; c0: number; r1: number; c1: number; count: number }>();
  grid.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell === "." || cell === "") return;
      const b = boxes.get(cell);
      if (b) {
        b.r0 = Math.min(b.r0, r);
        b.c0 = Math.min(b.c0, c);
        b.r1 = Math.max(b.r1, r);
        b.c1 = Math.max(b.c1, c);
        b.count++;
      } else boxes.set(cell, { r0: r, c0: c, r1: r, c1: c, count: 1 });
    }),
  );
  const areaName = (i: number): string => `c${i + 1}`;
  const areas: string[][] = grid.map((row) => row.map(() => "."));
  let n = 0;
  const cells: LayoutCell[] = [];
  const add = (text: string, r0: number, c0: number, r1: number, c1: number): string => {
    const hash = text.indexOf("#");
    const area = areaName(n++);
    cells.push({ area, path: hash >= 0 ? text.slice(0, hash) : text, fragment: hash >= 0 ? text.slice(hash + 1).trim() : "", row: r0 + 1, col: c0 + 1, rowEnd: r1 + 2, colEnd: c1 + 2 });
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) (areas[r] as string[])[c] = area;
    return area;
  };
  for (const [text, b] of boxes) {
    const rect = (b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1);
    let filled = true;
    for (let r = b.r0; r <= b.r1 && filled; r++) for (let c = b.c0; c <= b.c1 && filled; c++) if (grid[r]?.[c] !== text) filled = false;
    if (rect === b.count && filled) {
      names.set(text, add(text, b.r0, b.c0, b.r1, b.c1));
      continue;
    }
    // Not a rectangle: each place is its own cell.
    notes.push(`“${text}” is in cells that do not make a rectangle; each is shown on its own.`);
    grid.forEach((row, r) => row.forEach((cell, c) => cell === text && add(text, r, c, r, c)));
  }
  cells.sort((a, b) => a.row - b.row || a.col - b.col);
  out.cells = cells;
  out.rows = grid.length;
  out.cols = cols;
  out.areas = areas.map((row) => row.join(" "));
  if (out.columns.length > 0 && out.columns.length !== cols) {
    notes.push(`columns gives ${out.columns.length} sizes for ${cols} columns; the rest share the space.`);
    while (out.columns.length < cols) out.columns.push("1fr");
    out.columns = out.columns.slice(0, cols);
  }
  if (out.columns.length === 0) out.columns = Array.from({ length: cols }, () => "minmax(0, 1fr)");
  else out.columns = out.columns.map((c) => (c.endsWith("fr") ? `minmax(0, ${c})` : c));
  if (out.rowSizes.length > grid.length) out.rowSizes = out.rowSizes.slice(0, grid.length);
  return out;
}

/** The part of a rendered document from the heading named `fragment` to the next heading of
 * the same or a higher level (headings match by id or by their text, case-insensitively). */
export function sectionOf(root: Element, fragment: string): Element[] | null {
  const want = fragment.trim().toLowerCase();
  const slug = (t: string): string => t.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  const kids = Array.from(root.children);
  const level = (el: Element): number => {
    const m = /^h([1-6])$/i.exec(el.tagName);
    if (m) return Number(m[1]);
    const inner = el.querySelector(":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6");
    return inner && el.children.length === 1 ? Number(inner.tagName[1]) : 0;
  };
  const heading = (el: Element): Element | null => (/^h[1-6]$/i.test(el.tagName) ? el : el.children.length === 1 ? el.querySelector(":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6") : null);
  const start = kids.findIndex((el) => {
    const hd = heading(el);
    if (!hd) return false;
    const text = hd.textContent ?? "";
    return hd.id.toLowerCase() === want || el.id.toLowerCase() === want || text.trim().toLowerCase() === want || slug(text) === slug(want);
  });
  if (start < 0) return null;
  const top = level(kids[start] as Element);
  const out: Element[] = [kids[start] as Element];
  for (let i = start + 1; i < kids.length; i++) {
    const l = level(kids[i] as Element);
    if (l > 0 && l <= top) break;
    out.push(kids[i] as Element);
  }
  return out;
}
