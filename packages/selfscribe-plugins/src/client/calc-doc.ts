/**
 * What a `calc` sum can use beyond its own block (D285): the names of the document's other
 * blocks, the document's tables (`sum(bills.amount)`), and the numbers of other documents
 * (`budget: left each month`). This part is small and has no DOM drawing, so a host can say
 * where documents come from (`provideCalcDocs`) without loading the calculator.
 */

/** A document as the calculator sees it: its sums in order, and its tables. */
export interface CalcDoc {
  /** The text of each calc block and each sum in a sentence, in the order written. */
  sums: readonly { text: string; inline: boolean }[];
  tables: ReadonlyMap<string, CalcTable>;
  /** What the document's `set currency` says, if anything. */
  currency?: string | null;
}

export interface CalcTable {
  columns: readonly { name: string; type: string; calc?: string }[];
  rows: readonly (readonly string[])[];
}

/** A number already worked out, as a file that travels alone carries it. */
export interface CalcFrozen {
  value: string;
  unit: string | null;
  pct: boolean;
}

export interface CalcHost {
  /** The document `el` is drawn in; null where the host does not know (the page is read then). */
  docOf(el: Element): CalcDoc | null;
  /**
   * The document called `name`, as a link in `from`'s document would find it: null when there is
   * none, "loading" while it is read (call `calcChanged` when it has been).
   */
  other?(name: string, from: Element): CalcDoc | "loading" | null;
  /** The page of that document, for a link on its name. */
  hrefOf?(name: string, from: Element): string | null;
  /** Resolves once every document being read has been. */
  settled?(): Promise<void>;
  /** Numbers of other documents worked out before, by `linkKey`: used where `other` has none. */
  frozen?: Readonly<Record<string, CalcFrozen>>;
}

let host: CalcHost | null = null;
const listeners = new Set<() => void>();

export function provideCalcDocs(next: CalcHost | null): void {
  host = next;
  calcChanged();
}

export function calcHost(): CalcHost | null {
  return host;
}

/** Says that a document's text or tables changed: every sum on the page is worked out again. */
export function calcChanged(): void {
  for (const f of listeners) f();
}

export function onCalcChanged(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Numbers of other documents used so far, by `linkKey`: what a file that travels alone keeps. */
const linked = new Map<string, CalcFrozen>();
export function noteLinked(key: string, value: CalcFrozen): void {
  linked.set(key, value);
}
/** Those of them that `text` uses. */
export function linkedNumbers(text: string): Record<string, CalcFrozen> {
  const t = text.toLowerCase().replace(/\s+/g, " ");
  return Object.fromEntries([...linked].filter(([k]) => t.includes(k.slice(0, k.indexOf(": "))) && t.includes(k.slice(k.indexOf(": ") + 2))));
}

/** One spelling for a number of another document: `budget: left`. */
export function linkKey(name: string, what: string): string {
  const tidy = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, " ");
  return `${tidy(name)}: ${tidy(what)}`;
}

// ------------------------------------------------------------------ naming another document

const WORDS = "[\\p{L}_][\\p{L}\\p{N}_'’]*(?:\\s+[\\p{L}\\p{N}_][\\p{L}\\p{N}_'’]*)*";
/** `budget: left`, `"2026-budget": left`, `[[2026-budget]] left`. */
const DOC = new RegExp(`^(?:\\[\\[([^\\[\\]\\n|#]+)(?:[|#][^\\]\\n]*)?\\]\\]|"([^"\\n]+)"\\s*:|(${WORDS})\\s*:)\\s*((?:sum|avg|average|count|min|max)\\([^()\\n]*\\)|${WORDS})`, "iu");

/** The document a sum names at the start of `rest`, or null. */
export function readDoc(rest: string): { name: string; what: string; length: number; nameAt: [number, number] } | null {
  // `10% of budget: left`: `of` belongs to the sum.
  if (/^of\s/i.test(rest)) return null;
  const m = DOC.exec(rest);
  if (!m) return null;
  const name = (m[1] ?? m[2] ?? m[3]) as string;
  const at = rest.indexOf(name);
  return { name: name.trim(), what: m[4] as string, length: m[0].length, nameAt: [at, at + name.length] };
}

/** The documents `text` (one line of sums) takes numbers from, with where their names are. */
export function docsIn(text: string): { name: string; from: number; to: number }[] {
  const out: { name: string; from: number; to: number }[] = [];
  if (!/[:\]]/.test(text)) return out;
  for (let i = 0; i < text.length; ) {
    // A name starts at a word, not inside one.
    const d = i === 0 || /[^\p{L}\p{N}_'’]/u.test(text[i - 1] as string) ? readDoc(text.slice(i)) : null;
    if (d) out.push({ name: d.name, from: i + d.nameAt[0], to: i + d.nameAt[1] });
    i += d ? d.length : 1;
  }
  return out;
}

// ------------------------------------------------------------------ reading a rendered document

interface TablePayload {
  source?: { name?: string | null; query?: string };
  columns?: { name: string; type: string; calc?: string }[];
  records?: (string | number)[][];
}

const isTable = (p: TablePayload | null): p is TablePayload & { source: { name: string }; columns: { name: string; type: string; calc?: string }[]; records: (string | number)[][] } =>
  typeof p?.source?.name === "string" && !p.source.query && Array.isArray(p.columns) && Array.isArray(p.records);

/** A data view's records as a table; null when they have no name or are a query's. */
export function tableOfPayload(p: unknown): { name: string; table: CalcTable } | null {
  const t = p as TablePayload | null;
  if (!isTable(t)) return null;
  return {
    name: t.source.name.toLowerCase(),
    table: { columns: t.columns.map((c) => ({ name: c.name, type: c.type, ...(c.calc === undefined ? {} : { calc: c.calc }) })), rows: t.records.map((r) => r.slice(2).map(String)) },
  };
}

interface Piece {
  sums: { text: string; inline: boolean }[];
  tables: { name: string; table: CalcTable }[];
}

/** What a data view said it holds, once it has drawn over its records (`keepTable`). */
const drawnTables = new WeakMap<Element, { name: string; table: CalcTable }>();
/** The words a sum was drawn from, once it has drawn over them (`keepSum`). */
const drawnSums = new WeakMap<Element, string>();

export function keepTable(el: Element, payload: unknown): void {
  const t = tableOfPayload(payload);
  if (t) drawnTables.set(el, t);
  else drawnTables.delete(el);
}
export function keepSum(el: Element, text: string): void {
  drawnSums.set(el, text);
}
export function sumOf(el: Element): string | undefined {
  return drawnSums.get(el);
}

export const isInlineSum = (el: Element, text: string): boolean => el.getAttribute("kind") === "inline" || (!text.includes("\n") && el.tagName.toLowerCase() === "span");

function pieceOf(root: ParentNode): Piece {
  const out: Piece = { sums: [], tables: [] };
  for (const el of Array.from(root.querySelectorAll('[data-self-plugin="calc"], [data-self-plugin="view"]'))) {
    if (el.getAttribute("data-self-plugin") === "calc") {
      const text = drawnSums.get(el) ?? el.textContent ?? "";
      out.sums.push({ text, inline: isInlineSum(el, text) });
      continue;
    }
    let t = drawnTables.get(el) ?? null;
    if (!t) {
      const script = Array.from(el.children).find((c) => c.classList.contains("self-view-data"));
      try {
        if (script) t = tableOfPayload(JSON.parse(script.textContent ?? ""));
      } catch {
        // A payload that does not parse is no table.
      }
    }
    if (t) out.tables.push(t);
  }
  return out;
}

function join(pieces: readonly Piece[], currency?: string | null): CalcDoc {
  const tables = new Map<string, CalcTable>();
  for (const p of pieces) for (const t of p.tables) if (!tables.has(t.name)) tables.set(t.name, t.table);
  return { sums: pieces.flatMap((p) => p.sums), tables, currency: currency ?? null };
}

/** The document drawn inside `root`. */
export function calcDocIn(root: ParentNode, currency?: string | null): CalcDoc {
  return join([pieceOf(root)], currency);
}

const NOTHING: Piece = { sums: [], tables: [] };

/**
 * Reads documents from the blocks a parse gives. A block's HTML that was read before is not read
 * again, so a keystroke in a long document costs only the block it changed.
 */
export function calcReader(doc: Document): (blocks: readonly { html: string }[], currency?: string | null) => CalcDoc {
  let known = new Map<string, Piece>();
  return (blocks, currency) => {
    const next = new Map<string, Piece>();
    const pieces = blocks.map(({ html }) => {
      if (!html.includes('data-self-plugin="calc"') && !html.includes("self-view-data")) return NOTHING;
      let piece = next.get(html) ?? known.get(html);
      if (!piece) {
        const t = doc.createElement("template");
        t.innerHTML = html;
        piece = pieceOf(t.content);
      }
      next.set(html, piece);
      return piece;
    });
    known = next;
    return join(pieces, currency);
  };
}
