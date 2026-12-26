/**
 * `view`: the client half of data views (D80-D83). It reads the engine's payload and turns the
 * static table, cards, board, list, calendar or form into an interactive one: search, sort,
 * filter chips, pagination, virtualised rows, type-aware editing, board drag and a record
 * form. Every edit is proposed to the host as a text change (`ctx.edits`, D83); without a host
 * the view is read-only. Nothing is fetched and no document code runs.
 */

import type { ClientPlugin, EditHost, HydrateContext, RecordOp } from "selfscribe/client";

/** A table of a database as a data file (`shop.sqlite/clients.csv`, D151). */
const TABLE_KEY = /\.(?:sqlite3?|db3?)\/[^/]+\.csv$/i;

/** A source as a reader would say it: `shop.sqlite/clients.csv` is the table `clients`. */
function sourceLabel(source: string): string {
  return TABLE_KEY.test(source) ? (source.slice(source.lastIndexOf("/") + 1).replace(/\.csv$/i, "") || source) : source;
}
import { addRecord, deleteRecord, moveRecord, setCell, Source, type Change } from "./edits.js";
import { isOff, linkSays, parseLink, readDateInput, relink, workDaysBetween } from "./dates.js";
import { arith, calculator, formCalculator } from "./calc.js";
import { decText, evaluate, parseDec, type Dec, type Related } from "./model.js";
import { hasCalendar } from "./ics.js";
import type { PluginHost } from "../../types.js";

/** The short forms a date cell takes (D119), for its tip. */
const DATE_TIP = "A date (2026-09-14), or +2d, -1w, 2w, 10wd (working days), 1m, today, tomorrow, fri";
import {
  accepts,
  caution,
  badMessage,
  civilFromDays,
  daysFromCivil,
  daysInMonth,
  groupRows,
  isBool,
  isoDate,
  listItems,
  localToday,
  order,
  refusal,
  triggered,
  typed,
  typed as canType,
  type Chip,
  parseBool,
  parseDate,
  parseFilter,
  ratingOf,
  records,
  rowsOf,
  geoOf,
  placeOf,
  placeCells,
  tableOf,
  tokenize,
  total,
  visibleRows,
  type Column,
  type FormLine,
  type Kind,
  type Payload,
  type Row,
  type State,
  type Table,
  type Test,
} from "./model.js";
import { ensureViewStyles } from "./styles.js";
import { signatureFigure, signPad } from "../signature.js";
import { afterColumn, clashesOf, edgeColumns, flowTextOf, resolveFlow, type FlowPair, linksOf, meets, namesIn, pathsOf, progressColumn, progressOf, rangeText, settle, slackOf, titleColumn, toggledAfter, toneColor, toneOf, workload, type FlowStep, type Span } from "./plan.js";
import { timeStrip } from "./timestrip.js";
import { askMoves, byRank, edgeSpeed, limitOf, limitsText, rankBetween, rankColumn, slotAt } from "./board.js";
import { applyLook, legend, markOf, pressed, rowTone, toneColumn, toneOfValue, toneValues } from "./tones.js";
import { addRule, cellsWithLinks, lookOf, readRule, readRules, ruleTable, takeOutRule, type Look, type Rule } from "./rules.js";
import { clock, dayColumns, dayNames, minutesOf, monthWeeks, snap, weekBars, weekday, weekOf, weekStart, withDay, withTime } from "./calendar.js";

/** A record as the calendar draws it (D259): its days, its times (minutes; null: all day), its look. */
type CalItem = { r: Row; a: number; b: number; one: boolean; lane: number; start: number | null; end: number | null; label: string; color: string | null; look: Look };
/** What the calendar's parts share: its date columns, the first day of the week, today, and whether records have times. */
type CalCtx = { by: number; to: number; first: number; today: number; timed: boolean };
import { linkedTo, linksChanged, live, onLinks, picks, recordsKey, related, relatedRecords, viewNamed, windows, type LinkedView } from "./links.js";
import type { Feature } from "../map/render.js";
import type { PackName } from "../map/shapes.js";
import { consentParts } from "../map/consent.js";
import { areaColumn } from "./model.js";

/** Sent on the document when a data pack arrives or is removed (D257; `PACKS_CHANGED` in map/shapes.ts). */
const PACKS_CHANGED = "selfscribe:packs-changed";
import { canChart, chartColumns, chartOf, measures, type ChartNumbers, type ChartType } from "./chart.js";
import { chartSpec, drawChart, fitChart } from "../chart.js";
import { keepTable } from "../calc-doc.js";
import { currencyOf, heading, moneyColumns, numberLook, readCurrency, sayCount, sayNumber, totalHeading, type NumberLook } from "./numbers.js";
import { rangeEnd, sayDay } from "./glance.js";
import { readDates, sayDate, styleFor, type DateLook, type DateStyle } from "./dateshow.js";
import { ensureStyles } from "../styles.js";

/** Rows above which a table is virtualised; the row height is fixed by the stylesheet. */
const VIRTUAL_FROM = 150;
const ROW_HEIGHT = 34;
const OVERSCAN = 12;
/** Records per page for cards, lists and boards without `page`. */
const DEFAULT_PAGE = 60;

const KIND_LABEL: Record<Kind, string> = { table: "Table", cards: "Cards", board: "Board", list: "List", calendar: "Calendar", gantt: "Timeline", chart: "Chart", form: "Form", stats: "Tiles", heat: "Days", map: "Map", flow: "Diagram" };
/** What the records have, for the kinds of view a head offers. */
export interface KindsHave {
  /** `views a, b` (D154): only these, in this order. */
  offered: readonly Kind[] | null | undefined;
  /** The kind drawn now, and the one the view's line writes. */
  current: Kind;
  written: Kind;
  choice: boolean;
  date: boolean;
  place: boolean;
  after: boolean;
  chart: boolean;
  add: boolean;
}

/**
 * The kinds a view's head offers, in order. Tiles and Days are offered beside the others when
 * the view is written or drawn as one of them, so either is still there after a look at another.
 */
export function offeredKinds(o: KindsHave): Kind[] {
  const special = [o.current, o.written].some((k) => k === "stats" || k === "heat");
  const all: Kind[] = ["table", "cards", "board", "list", "calendar", "gantt", "flow", "chart", ...(special ? (["stats", "heat"] as Kind[]) : []), "map", "form"];
  const out: Kind[] = [];
  for (const k of o.offered ? [...o.offered, ...(o.offered.includes(o.current) ? [] : [o.current])] : all) {
    if (k === "board" && !o.choice) continue;
    if (k === "map" && !o.place) continue;
    if (k === "flow" && !o.after && o.current !== "flow") continue;
    if ((k === "calendar" || k === "gantt" || k === "heat") && !o.date && k !== o.current) continue;
    if (k === "chart" && o.current !== "chart" && !o.chart) continue;
    if (k === "form" && !o.add) continue;
    if (!out.includes(k)) out.push(k);
  }
  return out;
}

/**
 * Kinds with no Sort in the head: where a sort changes nothing that is seen (a calendar, a
 * chart, Days, Tiles, a map, a form), and a table, which sorts from its column headers.
 */
export const UNSORTED: ReadonlySet<Kind> = new Set<Kind>(["table", "calendar", "chart", "heat", "stats", "map", "form"]);

const DAY = 86400000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** View state kept across redraws (an edit re-renders the block), keyed by the view. */
interface Saved {
  state: State;
  focus: { row: number; col: number } | null;
  scroll: number;
  /** The focus was in the view when it last wrote to the text. */
  restore: boolean;
  /**
   * Until when (a clock time) a view drawn anew takes the focus back: a write is drawn twice,
   * at once from what the view knows and again when the page is rendered, and the second
   * drawing replaces the element that had the focus.
   */
  focusUntil?: number;
  /** A form as it was filled (D172): the record open in it (null: a new one) and its fields. */
  form?: { index: number | null; values: Record<string, string> } | null;
}
const memory = new Map<string, Saved>();
/** A key kept for the next drawing of a view (see `later`). */
const replay = new Map<string, { key: string; alt: boolean; shift: boolean; at: number }>();

/**
 * Where the focus was going in a form's lines when one of them was written (D172): the form
 * is drawn again for the new text, and the field the person moved to takes the focus back,
 * with what they had typed in it meanwhile.
 */
let lineFocus: { view: string; lines: string; row: number; col: number; group: string; from: HTMLInputElement | HTMLSelectElement | null; at: number } | null = null;
/** Who is at the keyboard, as the host says (D178): null when it does not say. */
let userName: (() => string) | null = null;

/** The names as a sentence's list: `Ana`, `Ana and Tom`, `Ana, Tom and Kit`. */
function people(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Who changes what (`editors`, D178): where the person at the keyboard is not among a view's
 * or a column's editors, the payload reads as `readonly` there, and says who the editors are.
 * A host that does not say who it is (a published page) has no editors among its readers.
 */
function lockPayload(p: Payload): void {
  const me = (userName?.() ?? "").trim().toLowerCase();
  const may = (names: readonly string[] | undefined): boolean => !names || names.length === 0 || (me !== "" && names.some((n) => n.trim().toLowerCase() === me));
  if (!may(p.view.editors)) {
    p.view.readonly = true;
    p.view.only = p.view.editors ?? [];
  }
  for (const c of p.columns) {
    if (may(c.editors)) continue;
    c.readonly = true;
    c.only = c.editors ?? [];
  }
  for (const r of [...(p.related ?? []), ...(p.starts ?? [])]) lockPayload(r.payload);
}

/** Why a column is not typed in. */
function whyReadonly(col: Column): string {
  return col.only ? `Only ${people(col.only)} ${col.only.length === 1 ? "changes" : "change"} this.` : "Read only: this column is filled by its rules";
}

/** A record a change starts in another table (D176): which view wrote, the table, and the record it names. */
interface Started {
  view: string;
  name: string;
  key: string;
  at: number;
}
let pendingStarts: Started[] = [];
/** A line typed in a record not added yet (D172): the record is added first, then the line. */
let pendingLine: { view: string; lines: string; values: Record<string, string>; at: number } | null = null;
/** Where a form in sections or steps is (D174), by view and record: it is drawn again there. */
const formAt = new Map<string, { step: number; section: number }>();
/** Groups of lines named in a form and not yet holding a line (D172), by view and table. */
const newGroups = new Map<string, string[]>();

/**
 * Views whose records are ahead of their payload, by key: an edit went into the text and the
 * view already shows it, but the engine has not drawn the new text yet (v1.7). When it has,
 * the new element takes this view's DOM if the records agree (`View.adopt`).
 */
const ahead = new Map<string, View>();
/** The host's block export, for "Add to calendar" (null: no button). */
let exportBlock: PluginHost["exportBlock"] | null = null;

/** Elements the host threw away (`dispose`): nothing is drawn into them again. */
const gone = new WeakSet<Element>();

/**
 * Views linked by their records (D220): every view of the same records on the page shows the
 * record picked in any of them, and the days a map or a timeline picked.
 */
const pickListened = new WeakSet<Element>();
const cameras = new Map<string, import("../map/geo.js").Camera>();

function keyOf(p: Payload): string {
  return `${p.source.file ?? ""}|${p.source.query ?? p.source.name ?? ""}|${JSON.stringify(p.view)}`;
}

type Attrs = Record<string, string | number | boolean | null | undefined>;

function h(doc: Document, tag: string, attrs: Attrs = {}, ...kids: (Node | string | null | false | undefined)[]): HTMLElement {
  const el = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(typeof c === "string" ? doc.createTextNode(c) : c);
  return el;
}

/** Quotes a word for view text when it would not read back as itself (D80). */
function word(v: string): string {
  return /^[^\s,()|"=<>!]+$/.test(v) && !OPTION_WORDS.has(v) && !["and", "or", "not", "contains"].includes(v) ? v : `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
const OPTION_WORDS = new Set(["as", "by", "to", "group", "sort", "columns", "page", "search", "filter", "title", "count", "sum", "avg", "min", "max", "plain", "find", "readonly", "locked", "unlocked", "views", "layout", "editors", "linked", "limit", "tone", "link", "when", "button"]);

/** A button's label as view text (D267): its words as they are when each reads back as itself, else quoted. */
function labelText(label: string): string {
  const words = label.split(/\s+/).filter(Boolean);
  return words.length && words.every((w) => w !== "runs" && word(w) === w) ? words.join(" ") : `"${label.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** A column's name as a form's label: its first letter a capital, `_` a space. */
function labelOf(name: string): string {
  const t = name.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Whether a choice's values fit side by side as buttons: a few short ones. */
function segmentable(choices: readonly string[]): boolean {
  return choices.length >= 2 && choices.length <= 5 && choices.join("").length <= 36;
}

/** A form's lines as view text (D170): `Client: name | email, notes`. */
function layoutText(lines: readonly FormLine[]): string {
  let open: string | null = null;
  return lines
    .map((l) => {
      const fields = l.records !== undefined ? word(l.records) : l.fields.map(word).join(" | ");
      if (l.group === open) return fields;
      open = l.group;
      const g = l.group ?? "";
      // A heading is a word with its colon, or quoted text and a colon; `"":` ends a group.
      return `${/^[^\s,()|"=<>!:]+$/.test(g) && !OPTION_WORDS.has(g) ? g : `"${g.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`}: ${fields}`;
    })
    .join(", ");
}
/** What a view's line says about who may change what (D154); Save view keeps these words. */
const KEPT = /\b(?:readonly|locked|unlocked|plain|find)\b|\bviews\s+[a-z]+(?:\s*,\s*[a-z]+)*/g;

/** A view: payload, state, and the DOM it draws. */
class View implements LinkedView {
  readonly doc: Document;
  readonly rows: Row[];
  readonly table: Table;
  readonly shown: number[];
  readonly key: string;
  st: State;
  sheet: { mode: "add" | "edit"; row: Row | null; values: Record<string, string> } | null = null;
  filterOpen = false;
  /** On a phone, the search box is open (it is a button until then). */
  searchOpen = false;
  status = "";
  statusError = false;
  focus: { row: number; col: number } | null = null;
  editing: { row: number; col: number } | null = null;
  /** Computes a record's calculated cells again (D120); null when there are none. */
  calc: ((cells: string[], today: number | null, off?: readonly number[]) => void) | null = null;
  body!: HTMLElement;
  scroller: HTMLElement | null = null;
  /** Watches the board's width for its edge fades (one per view, replaced on each redraw). */
  boardObserver: ResizeObserver | null = null;
  /** The map of `as map` (D219), kept between drawings so it stays where the reader moved it. */
  map: import("../map/render.js").MapView | null = null;
  mapAdding = false;

  /** Whether the focus was in the view when it last wrote to the text. */
  hadFocus = false;
  /** The table's scroll position, kept because a detached element forgets it. */
  lastScroll = 0;

  constructor(
    /** The element drawn into; a newer rendering of the same view can take over (`adopt`). */
    public el: HTMLElement,
    public p: Payload,
    readonly edits: EditHost | undefined,
    /** Drawn in the background: the focus stays where it is. */
    readonly quiet = false,
  ) {
    this.doc = el.ownerDocument;
    this.rows = rowsOf(p);
    // Calculated columns (D120): computed again here, so `today` counts even when the host gave
    // the engine no date, and after every edit.
    this.calc = calculator(p.columns);
    if (this.calc) {
      const today = this.todayDay;
      const off = this.daysOff;
      for (const r of this.rows) this.calc(r.cells, today, off);
    }
    this.table = tableOf(p.columns);
    this.shown = p.view.columns.map((n) => this.table.index(n)).filter((i) => i >= 0);
    this.key = keyOf(p);
    const saved = memory.get(this.key);
    this.st = saved?.state ?? {
      kind: p.view.kind,
      sort: [...p.view.sort],
      chips: [...p.view.filter],
      search: p.view.search ?? "",
      page: 0,
      pageSize: p.view.page ?? 0,
      month: null,
    };
    this.focus = saved?.focus ?? null;
    this.pendingScroll = saved?.scroll ?? 0;
    this.restoreFocus = !quiet && (saved?.restore ?? false);
    this.focusUntil = quiet ? 0 : (saved?.focusUntil ?? 0);
    live.add(this);
  }

  // ---------------------------------------------------------------- linked views (D220)

  /** Called when another view of the same records changes the time window. */
  windowHook: (() => void) | null = null;

  /** Picks a record here and in every view of the same records (null: none). */
  pickRecord(index: number | null): void {
    const k = recordsKey(this.p);
    if (index === (picks.get(k) ?? null)) return;
    if (index === null) picks.delete(k);
    else picks.set(k, index);
    // Other tables (D223): the records related to this one through a `choice(from …)` column.
    related.delete(k);
    const r = index === null ? null : (this.rows.find((x) => x.index === index) ?? null);
    const done = new Set<string>([k]);
    for (const o of [...live]) {
      const ok = recordsKey(o.p);
      if (done.has(ok)) continue;
      done.add(ok);
      const set = r ? relatedRecords(this, r, o) : new Set<number>();
      if (set.size) related.set(ok, set);
      else related.delete(ok);
    }
    this.showPick(false);
    for (const v of linkedTo(this)) v.showPick(true);
    for (const o of live) if (recordsKey(o.p) !== k) o.showPick(false);
    linksChanged();
  }

  /** Marks the picked record; `follow`: bring it into sight (it was picked elsewhere). */
  showPick(follow: boolean): void {
    for (const e of this.el.querySelectorAll(".is-picked, .is-related")) e.classList.remove("is-picked", "is-related");
    const rel = related.get(recordsKey(this.p));
    if (rel) {
      for (const i of rel) {
        for (const e of this.el.querySelectorAll(`[data-row="${i}"]`)) (e.tagName === "TD" ? (e.parentElement as Element) : e).classList.add("is-related");
      }
    }
    if (this.st.kind === "map") this.mapRefresh?.();
    const index = picks.get(recordsKey(this.p)) ?? null;
    if (this.map && this.st.kind === "map") this.map.reveal(index === null ? null : `r${index}`, follow);
    if (index === null) return;
    const hits = [...this.el.querySelectorAll(`[data-row="${index}"]`)].map((e) => (e.tagName === "TD" ? (e.parentElement as Element) : e));
    for (const e of hits) e.classList.add("is-picked");
    if (!follow) return;
    // Inside the view only: the page itself does not jump.
    const bar = this.el.querySelector(`.v-g-row[data-row="${index}"] .v-g-bar, .v-g-row[data-row="${index}"] .v-g-milestone`) as HTMLElement | null;
    const scroller = bar?.closest(".v-gantt-scroll") as HTMLElement | null;
    if (bar && scroller) {
      const b = bar.getBoundingClientRect();
      const s = scroller.getBoundingClientRect();
      if (b.left < s.left || b.right > s.right) scroller.scrollLeft += b.left - s.left - s.width / 3;
    }
  }

  /** The days picked for these records (a map's window or a timeline's), or null for all. */
  get timeWindow(): [number, number] | null {
    return windows.get(recordsKey(this.p)) ?? null;
  }

  setTimeWindow(w: [number, number] | null): void {
    const k = recordsKey(this.p);
    if (w) windows.set(k, w);
    else windows.delete(k);
    for (const v of linkedTo(this)) v.windowHook?.();
    linksChanged();
  }

  pendingScroll: number;

  /** No host to write through, or the view (or its source) says `readonly` (D154). */
  get readonly(): boolean {
    return !this.edits || this.p.view.readonly === true;
  }

  /** Whether the view's line may be rewritten from here: not when `locked` (D154). */
  get canSaveView(): boolean {
    return this.edits !== undefined && !this.fixed && this.p.view.locked !== true;
  }

  /** Whether the rules panel is open (D259). */
  rulesOpen = false;

  /**
   * The rules panel (D259): each rule as written, with why where it cannot be read, a × to take
   * it out; and a row to make one from a column, a test, a value and what it does. Rules are
   * written into the view's line as `when TEST -> LOOK`, one undo step each.
   */
  rulesPanel(): HTMLElement {
    const d = this.doc;
    // A person reads "Highlight": "rules" are the document's own (the `~~~ selfscribe` block).
    const box = h(d, "div", { class: "v-rules", "data-testid": "view-rules", role: "group", "aria-label": "Highlight records" }, h(d, "strong", { class: "v-rules-title" }, "Highlight records that pass a test"));
    const can = this.canSaveView;
    const bad = new Map((this.ruleSet?.problems ?? []).map((p) => [p.text, p.why]));
    for (const text of this.p.view.when ?? []) {
      const why = bad.get(text);
      const row = h(d, "div", { class: why ? "v-rule is-bad" : "v-rule" }, h(d, "code", {}, `when ${text}`), why ? h(d, "span", { class: "v-rule-why" }, why) : null);
      if (can) {
        const x = h(d, "button", { type: "button", class: "v-btn v-rule-del", "aria-label": `Take out: when ${text}` }, "×");
        x.addEventListener("click", () => void this.editRules("Take out a highlight", (line) => takeOutRule(line, text)));
        row.append(x);
      }
      box.append(row);
    }
    if (!can) return box;
    const cols = this.p.columns.map((c) => c.name);
    const col = h(d, "select", { class: "v-select", "aria-label": "Column" }, ...cols.map((n) => h(d, "option", { value: n }, n))) as HTMLSelectElement;
    const ops: [string, string][] = [["is", "is"], ["is not", "is not"], ["<", "before / under"], [">", "after / over"], ["contains", "contains"], ["is empty", "is empty"], ["is not empty", "is not empty"]];
    const op = h(d, "select", { class: "v-select", "aria-label": "Test" }, ...ops.map(([v, l]) => h(d, "option", { value: v }, l))) as HTMLSelectElement;
    const value = h(d, "input", { type: "text", class: "v-input", "aria-label": "Value", placeholder: "a value, or today" }) as HTMLInputElement;
    const looks = ["red", "orange", "amber", "green", "teal", "blue", "purple", "grey", "bold", "faded", "strike", "mark"];
    const look = h(d, "select", { class: "v-select", "aria-label": "What it does" }, ...looks.map((l) => h(d, "option", { value: l }, l))) as HTMLSelectElement;
    const cell = h(d, "input", { type: "checkbox", "aria-label": "Only that cell" }) as HTMLInputElement;
    const add = h(d, "button", { type: "button", class: "v-btn v-primary" }, "Add a highlight");
    const err = h(d, "span", { class: "v-rule-why", role: "status" });
    op.addEventListener("change", () => (value.hidden = /empty/.test(op.value)));
    add.addEventListener("click", () => {
      const name = /^[\w.-]+$/.test(col.value) ? col.value : `"${col.value}"`;
      const v = value.value.trim();
      const val = /^[\w.+-]+$/.test(v) ? v : `"${v.replace(/"/g, '\\"')}"`;
      const test = /empty/.test(op.value) ? `${name} ${op.value}` : `${name} ${op.value} ${val}`;
      const text = `${test} -> ${look.value}${cell.checked ? ` in ${name}` : ""}`;
      if (!/empty/.test(op.value) && !v) return void (err.textContent = "Give a value to compare with.");
      try {
        readRule(text, this.ruleSet?.table ?? ruleTable(this.p.columns, () => null).table);
      } catch (e) {
        err.textContent = e instanceof Error ? e.message : String(e);
        return;
      }
      err.textContent = "";
      void this.editRules("Add a highlight", (line) => addRule(line, text));
    });
    box.append(h(d, "div", { class: "v-rule-new" }, h(d, "span", {}, "When"), col, op, value, h(d, "span", {}, "→"), look, h(d, "label", { class: "v-rule-cell" }, cell, " only that cell"), add, err));
    return box;
  }

  /** Changes the view's line (its rules) as one undo step. */
  async editRules(label: string, change: (line: string) => string): Promise<void> {
    const [from, to] = this.p.source.view;
    await this.propose(
      label,
      (src) => {
        const line = src.slice(from, to);
        const next = change(line);
        return next === line ? [] : [src.change(from, to, next)];
      },
      [from, to],
      null,
    );
  }

  /** `unlocked` (D154): what is changed in the view goes into its line by itself, a moment later. */
  autoSave: ReturnType<typeof setTimeout> | undefined;
  keepView(): void {
    if (this.p.view.locked !== false || !this.canSaveView) return;
    clearTimeout(this.autoSave);
    this.autoSave = setTimeout(() => {
      if (this.el.isConnected && !this.editing && this.changedView()) void this.saveView();
    }, 700);
  }

  /** The column menu that is open (D154), by column. */
  menu: number | null = null;

  /**
   * Records drawn from elsewhere (`data-self-fixed` on an ancestor: a query block's results):
   * yes/no and choice cells still change (the host writes them where they came from), but
   * records are not added, deleted or edited as text, the view's line is not saved, and opening
   * a record shows its source.
   */
  get fixed(): boolean {
    return this.el.closest("[data-self-fixed]") !== null;
  }

  /** Whether records can be added and deleted, and the view saved. */
  get canAdd(): boolean {
    return !this.readonly && !this.fixed;
  }

  /**
   * The view's `button LABEL runs ACTION` (D267), when it draws them: not in a static copy
   * (an export), where nothing could run them.
   */
  get runs(): [string, string][] {
    const list = this.p.view.buttons ?? [];
    return list.length && !this.el.closest("[data-self-static]") ? list : [];
  }

  /**
   * A record's buttons (D267). Each carries `data-self-action`, which the host runs as any
   * action button, and `data-self-record`: the record's cells as `[column, value]` pairs
   * (calculated ones too), which the host gives the action as `{column}`. A press is the
   * button's own: it does not open, edit or drag the record it sits on.
   */
  runButtons(r: Row): HTMLElement | null {
    const list = this.runs;
    if (!list.length) return null;
    const d = this.doc;
    const record = (): string => JSON.stringify(this.p.columns.map((c, i) => [c.name, r.cells[i] ?? ""]));
    const first = this.shown[0] ?? 0;
    const name = (r.cells[first] ?? "").trim();
    const wrap = h(d, "span", { class: "v-runs" });
    for (const [label, action] of list) {
      const b = h(d, "button", { type: "button", class: "v-btn v-run", "data-self-action": action, "data-self-record": record(), "aria-label": name ? `${label}: ${name}` : label, title: name ? `${label}: ${name}` : label }, label);
      // The record as it is when pressed: a cell typed into the row since it was drawn goes
      // along (the host reads the attribute on the click that follows).
      const fresh = (): void => b.setAttribute("data-self-record", record());
      b.addEventListener("click", (e) => e.stopPropagation());
      b.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        fresh();
      });
      b.addEventListener("keydown", (e) => {
        const key = (e as KeyboardEvent).key;
        if (key === "Enter" || key === " ") {
          e.stopPropagation();
          fresh();
        }
      });
      wrap.append(b);
    }
    return wrap;
  }

  /** Shows where a record comes from (a fixed view's records). */
  revealRow(r: Row): void {
    this.edits?.reveal?.(this.el, this.p.source.file, r.start);
  }

  col(i: number): Column {
    return this.p.columns[i] as Column;
  }

  /** How each number column's figures are written (numbers.ts), from every record; forgotten when one changes. */
  numberLooks = new Map<number, NumberLook>();
  /** The document's `set currency`, read from the page, and the columns it applies to; read again on each draw. */
  docMoney: { sign: string; columns: Set<number> } | null | undefined = undefined;

  numLook(i: number): NumberLook {
    let look = this.numberLooks.get(i);
    if (!look) {
      if (this.docMoney === undefined) {
        const cur = readCurrency(this.el);
        this.docMoney = cur ? { sign: cur.sign, columns: moneyColumns(this.p.columns, cur) } : null;
      }
      const money = this.docMoney?.columns.has(i) ? this.docMoney.sign : "";
      look = numberLook(this.col(i), this.rows.map((r) => r.cells[i] ?? ""), money);
      this.numberLooks.set(i, look);
    }
    return look;
  }

  /** A total of column `c` as a reader reads it: grouped, with the column's currency. */
  sayTotal(agg: "count" | "sum" | "avg" | "min" | "max", c: string | null, v: string): string {
    const i = c === null ? -1 : this.table.index(c);
    if (agg === "count" || i < 0 || this.col(i).type !== "number") return v;
    return sayNumber(v, this.numLook(i), agg);
  }

  /** A column's name in a total's words, without the currency its figure now carries (`€ refunded` is `refunded`). */
  totalName(c: string | null): string {
    if (c === null) return "";
    const i = this.table.index(c);
    return (i >= 0 && this.col(i).type === "number" ? currencyOf(c)?.words : undefined) ?? c;
  }

  /** The document's `set dates`, read from the page; read again on each draw. */
  dateLook: DateLook | undefined = undefined;

  /** How column `i`'s dates are written (dateshow.ts): the reader's short form unless the document says. */
  dateStyle(i: number): DateStyle {
    this.dateLook ??= readDates(this.el);
    return styleFor(this.dateLook, this.col(i).name);
  }

  /** A cell's text as a list's line shows it: a number grouped, with its currency; a date as a reader writes it. */
  cellText(i: number, value: string): string {
    const v = value.trim();
    const col = this.col(i);
    if (v === "" || !accepts(col, v)) return value;
    if (col.type === "number") return sayNumber(v, this.numLook(i));
    return col.type === "date" ? sayDate(v, this.dateStyle(i)) : value;
  }

  save(): void {
    const form = this.st.kind === "form" && this.sheet ? { index: this.sheet.row?.index ?? null, values: { ...this.sheet.values } } : null;
    memory.set(this.key, { state: this.st, focus: this.focus, scroll: this.scroller?.scrollTop ?? 0, restore: this.restoreFocus, focusUntil: this.focusUntil, form });
    if (memory.size > 64) memory.delete(memory.keys().next().value as string);
  }

  // ---------------------------------------------------------------- drawing

  mount(): void {
    this.frame();
    this.render();
    // Drawn anew just after this view wrote something with the focus in it, and the focus is
    // nowhere now (its element was replaced): it goes back to the record it was on, so a second
    // Alt+arrow or a typed key is not lost.
    // (A copy drawn off the page takes no focus and leaves what is kept for the view on it.)
    if (this.el.isConnected) {
      const active = this.active();
      if (!this.restoreFocus && this.focus && this.focusUntil > Date.now() && (!active || active === this.doc.body)) this.restoreFocus = true;
      this.refocus(this.el);
      this.play();
      if (this.restoreFocus) {
        this.restoreFocus = false;
        this.save();
      }
    }
    this.runStarts();
  }

  /** The element's own classes and attributes. */
  frame(): void {
    // Which of the view's own elements has the focus is remembered, so that a drawing that
    // moves into a new element (`adopt`) can give it back to that very element.
    if (!this.watched.has(this.el)) {
      this.watched.add(this.el);
      this.el.addEventListener("focusin", (e) => {
        this.lastFocusEl = e.target as HTMLElement;
      });
      // Focus that went somewhere else on purpose is not brought back.
      this.el.addEventListener("focusout", (e) => {
        if ((e as FocusEvent).relatedTarget) this.lastFocusEl = null;
      });
      const RO = (this.doc.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver;
      if (RO) {
        let width = -1;
        const el = this.el;
        new RO(() => {
          if (el.clientWidth === width) return;
          width = el.clientWidth;
          this.fitHead();
        }).observe(el);
      }
    }
    this.el.classList.add("selfp", "selfp-view");
    this.el.setAttribute("data-self-interactive", "");
    // An island in an editable page (the editor's Write view): its own fields, not the page's text.
    // Only when it is not said already: the browser works out styles and layout on the spot when
    // this attribute changes, which a view drawn again would pay each time.
    if (this.el.getAttribute("contenteditable") !== "false") this.el.setAttribute("contenteditable", "false");
    this.el.classList.toggle("v-readonly", this.readonly);
    // Here rather than in `render`: a view that adopts the element of a newer rendering (after
    // an edit) must go on picking from it.
    if (!pickListened.has(this.el)) {
      pickListened.add(this.el);
      // A click on a record (a row, a card, a timeline bar) picks it in every linked view. On the
      // way down, before the record's own handler (which may open its form and redraw the view).
      // Also on the press: a click that opens a cell's editor replaces the cell before it lands.
      const pickAt = (e: Event) => {
        if (e.type === "pointerdown" && (e as PointerEvent).button !== 0) return;
        const el = e.currentTarget as HTMLElement & { selfpView?: View };
        const at = (e.target as Element | null)?.closest?.("[data-row]");
        const owner = el.selfpView;
        if (at && owner && owner.el === el && el.contains(at)) owner.pickRecord(Number(at.getAttribute("data-row")));
      };
      this.el.addEventListener("pointerdown", pickAt, true);
      this.el.addEventListener("click", pickAt, true);
    }
    (this.el as HTMLElement & { selfpView?: View }).selfpView = this;
  }

  /**
   * A head that does not fit one row (one side of Split, a column, many kinds of view) is laid
   * out as on a narrow screen: the name and + New, the kinds in a row, then the tools. Without
   * this the last buttons dropped to a row of their own at the left.
   */
  fitHead(): void {
    const el = this.el;
    if (!el.isConnected) return;
    const bar = el.querySelector(":scope > .v-bar");
    const first = bar?.firstElementChild;
    let last = bar?.lastElementChild;
    while (last?.classList.contains("v-actions")) last = last.lastElementChild;
    if (!first || !last || first === last) return;
    el.classList.remove("is-tight");
    const a = first.getBoundingClientRect();
    const b = last.getBoundingClientRect();
    if (a.width > 0 && b.top >= a.bottom - 2) el.classList.add("is-tight");
  }

  render(): void {
    const d = this.doc;
    // A plain view (`plain`) is part of a finished page: no bar of views, search and buttons.
    const kids: Node[] = this.p.view.plain ? (this.p.view.find ? [this.findBar()] : []) : [this.bar()];
    // A plain view's filter is part of what it is, not something to take off.
    if (this.st.chips.length > 0 && !this.p.view.plain) kids.push(this.chips());
    if (this.filterOpen) kids.push(this.filterInput());
    if (this.rulesOpen) kids.push(this.rulesPanel());
    // A form view draws its own form in the body: no second one over it.
    if (this.sheet && this.st.kind !== "form") kids.push(this.sheetPanel());
    this.body = h(d, "div", { class: "v-body" });
    kids.push(this.body, h(d, "div", { class: `v-status${this.statusError ? " is-error" : ""}`, role: "status", "aria-live": "polite" }, this.status));
    this.el.replaceChildren(...kids);
    this.fitHead();
    this.windowHook = null;
    this.drawBody();
    this.showPick(false);
    // Maps that show these records as a layer draw them again.
    linksChanged();
    // A column's open menu sits over the table, under its header (D154).
    if (this.menu !== null && this.st.kind === "table") {
      const anchor = this.el.querySelector(`th[data-col="${this.menu}"]`) as HTMLElement | null;
      if (anchor) {
        this.el.append(this.columnMenu(this.menu, anchor));
        const away = (e: Event): void => {
          if (this.menu === null || !this.el.isConnected) return void this.doc.removeEventListener("pointerdown", away, true);
          if ((e.target as Element | null)?.closest?.(".v-menu, .v-col-menu")) return;
          this.doc.removeEventListener("pointerdown", away, true);
          this.menu = null;
          this.render();
        };
        this.doc.addEventListener("pointerdown", away, true);
      } else this.menu = null;
    } else this.menu = null;
  }

  /** The filtered, searched, sorted records, computed once per state (and after an edit). */
  cache: { st: State; rows: Row[] } | null = null;

  visible(): Row[] {
    if (this.cache?.st === this.st) return this.cache.rows;
    const rows = visibleRows(this.rows, this.table, this.shown, this.st, localToday(), this.daysOff);
    this.cache = { st: this.st, rows };
    return rows;
  }

  bar(): HTMLElement {
    const d = this.doc;
    const p = this.p;
    const bar = h(d, "div", { class: "v-bar" });
    bar.append(h(d, "span", { class: "v-title", title: p.source.query ? `Some of the records of ${p.source.name ?? "another table"}` : null }, p.view.title ?? p.source.query ?? p.source.name ?? p.source.file ?? "Data"));
    bar.append(h(d, "span", { class: "v-count" }, records(this.visible().length)));
    // On a phone the name and count have their row; the tools start the next.
    bar.append(h(d, "span", { class: "v-break", "aria-hidden": "true" }));
    // A static copy (an exported page, `data-self-static` on an ancestor) has nothing to click.
    if (this.el.closest("[data-self-static]")) return bar;
    // One order in every view: name and count, the kinds, Search, Filter, Sort, More, and
    // + New last. On a phone: the name on its row, then the kind as one list, Search as
    // a button that opens the box, More (Filter, Sort and the rest), + New.
    let narrow = false;
    try {
      narrow = !!d.defaultView?.matchMedia?.("(max-width:640px)").matches;
    } catch {
      narrow = false;
    }
    const kindList = offeredKinds({
      offered: p.view.views,
      current: this.st.kind,
      written: p.view.kind,
      choice: p.columns.some((c) => c.type === "choice") || (p.view.by !== null && this.st.kind === "board"),
      date: p.columns.some((c) => c.type === "date"),
      place: geoOf(p.columns, this.rows.map((r) => r.cells)) !== null || areaColumn(p.columns) !== null,
      after: afterColumn(p.columns) >= 0,
      chart: canChart(p.view, this.table),
      add: this.canAdd,
    });
    // One kind to choose from is no choice: nothing is drawn for it.
    if (kindList.length > 1) {
      const kinds = h(d, "div", { class: "v-kinds", role: "group", "aria-label": "Show as" });
      for (const k of kindList) {
        const b = h(d, "button", { type: "button", "aria-pressed": String(this.st.kind === k) }, KIND_LABEL[k]);
        b.addEventListener("click", () => this.set({ kind: k, page: 0 }));
        kinds.append(b);
      }
      bar.append(kinds);
      // The same choice as one list, for a phone (shown there instead of the buttons).
      const pick = h(d, "select", { class: "v-select v-kind-pick", "aria-label": "Show as" }) as HTMLSelectElement;
      for (const k of kindList) pick.append(h(d, "option", { value: k }, KIND_LABEL[k]));
      pick.value = this.st.kind;
      pick.addEventListener("change", () => this.set({ kind: pick.value as Kind, page: 0 }));
      bar.append(pick);
    }
    // The controls after the kinds (display: contents: they sit in the bar's row).
    const actions = h(d, "div", { class: "v-actions" });
    // What is used now and then goes under More, so the bar holds what is used all the time.
    const extra: HTMLElement[] = [];
    if (this.st.kind !== "form") {
      // On a phone Search is a button that opens the box (open while it holds a word).
      if (narrow) {
        const open = this.searchOpen || this.st.search !== "";
        const find = h(d, "button", { class: "v-btn v-search-btn", type: "button", "aria-expanded": String(open), "aria-label": open ? "Close the search" : "Search records", title: "Search" }, h(d, "span", { "aria-hidden": "true" }, open ? "×" : "⌕"));
        find.addEventListener("click", () => {
          this.searchOpen = !open;
          if (open && this.st.search) this.set({ search: "", page: 0 });
          else this.render();
          if (this.searchOpen) (this.el.querySelector(".v-search") as HTMLInputElement | null)?.focus();
        });
        actions.append(find);
        if (open) bar.classList.add("is-searching");
      }
      const search = h(d, "input", { class: "v-search", type: "search", placeholder: "Search", "aria-label": "Search records", value: this.st.search }) as HTMLInputElement;
      let timer: ReturnType<typeof setTimeout> | undefined;
      search.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          this.st = { ...this.st, search: search.value, page: 0 };
          this.save();
          this.keepView();
          this.body.replaceChildren();
          this.drawBody();
          this.updateCount();
        }, this.rows.length > 2000 ? 120 : 40);
      });
      actions.append(search);
      const filter = h(d, "button", { class: "v-btn", type: "button", "aria-expanded": String(this.filterOpen) }, "Filter");
      filter.addEventListener("click", () => {
        this.filterOpen = !this.filterOpen;
        this.render();
        (this.el.querySelector(".v-filter input") as HTMLInputElement | null)?.focus();
      });
      if (narrow) extra.push(filter);
      else actions.append(filter);
      // Sort where it changes what is seen; on a phone, under More.
      if (!UNSORTED.has(this.st.kind)) {
        if (narrow) extra.push(this.sortSelect());
        else actions.append(this.sortSelect());
      }
      // Rules that colour and mark records (D259), set here and written into the view's line.
      if (this.canSaveView || (this.p.view.when ?? []).length) {
        const n = (this.p.view.when ?? []).length;
        const rules = h(d, "button", { class: "v-btn", type: "button", "aria-expanded": String(this.rulesOpen), title: "Colour, bold or mark records that pass a test" }, n ? `Highlight · ${n}` : "Highlight");
        rules.addEventListener("click", () => {
          this.rulesOpen = !this.rulesOpen;
          this.render();
          (this.el.querySelector(".v-rules select") as HTMLSelectElement | null)?.focus();
        });
        // In the bar once the view has rules (or while its panel is open); under More until then.
        if ((n || this.rulesOpen) && !narrow) actions.append(rules);
        else extra.push(rules);
      }
    }
    // What the view's line allows is said once, quietly (D154).
    const only = p.view.only;
    const fixedBy = [only ? `Only ${people(only)}` : p.view.readonly ? "Read only" : "", p.view.locked === true ? "Locked" : ""].filter(Boolean);
    if (fixedBy.length > 0) {
      // Who may change the records (D178), and how to be one of them when no name is set.
      const named = (userName?.() ?? "").trim() !== "";
      const who = only ? `Only ${people(only)} ${only.length === 1 ? "changes" : "change"} records here.${named ? "" : " Set your name in Settings › Editing."}` : "";
      const why = [who || (p.view.readonly ? "Records cannot be changed in this view." : ""), p.view.locked === true ? "The view's line is not rewritten from here." : ""].filter(Boolean).join(" ");
      actions.append(h(d, "span", { class: "v-tag", title: why }, fixedBy.join(" · ")));
    }
    if (this.canSaveView && p.view.locked !== false && this.changedView()) {
      const saveView = h(d, "button", { class: "v-btn", type: "button", title: "Write this sort, filter, search and view kind into the view's line" }, "Save view");
      saveView.addEventListener("click", () => void this.saveView());
      if (narrow) extra.unshift(saveView);
      else actions.append(saveView);
    }
    const save = exportBlock;
    // A file any calendar app opens (no calendar is chosen here): only for dated records, not in a form.
    if (save && hasCalendar(p) && this.st.kind !== "form") {
      const ics = h(d, "button", { class: "v-btn", type: "button", title: "One event per dated record, in a file your calendar app imports", "data-testid": "view-ics" }, "Save dates as a calendar file (.ics)");
      ics.addEventListener("click", () => save(this.el, "ics"));
      extra.push(ics);
    }
    // Export is asked of the app that shows the page, with the same event a diagram's Export
    // sends: a page with no exporter does nothing. (The app's own floating "Export…" button
    // stays off a view that has this.)
    if (this.edits) {
      const out = h(d, "button", { class: "v-btn", type: "button", title: "Save this view as a picture or a PDF", "data-testid": "view-export" }, "Export…");
      out.addEventListener("click", () => {
        const Ev = d.defaultView?.CustomEvent;
        if (Ev) this.el.dispatchEvent(new Ev("selfscribe:export-block", { bubbles: true }));
      });
      extra.push(out);
    }
    if (this.edits?.reveal) {
      const src = h(d, "button", { class: "v-btn", type: "button", title: "Show the text this view comes from" }, "Show its text");
      src.addEventListener("click", () => this.edits?.reveal?.(this.el, null, this.p.source.view[0]));
      extra.push(src);
    }
    if (extra.length) actions.append(this.moreMenu(extra));
    if (actions.childElementCount) bar.append(actions);
    // The one thing everybody does: last in the bar, on every screen.
    if (this.canAdd && this.st.kind !== "form") {
      const add = h(d, "button", { class: "v-btn v-primary v-new", type: "button" }, "+ New");
      add.addEventListener("click", () => this.openSheet("add", null, {}));
      bar.append(add);
    }
    return bar;
  }

  /** A More button with a short list under it: the bar's buttons that are used now and then. */
  moreMenu(items: HTMLElement[]): HTMLElement {
    const d = this.doc;
    const list = h(d, "div", { class: "v-more-list", role: "menu", hidden: true }, ...items);
    for (const b of items) if (b.tagName === "BUTTON") b.setAttribute("role", "menuitem");
    const btn = h(d, "button", { class: "v-btn v-more-btn", type: "button", "aria-haspopup": "menu", "aria-expanded": "false", title: "More to do with this view" }, "More");
    const wrap = h(d, "div", { class: "v-more" }, btn, list);
    const away = (e: Event): void => {
      if (!wrap.contains(e.target as Node)) close();
    };
    const close = (): void => {
      list.hidden = true;
      btn.setAttribute("aria-expanded", "false");
      d.removeEventListener("pointerdown", away, true);
    };
    btn.addEventListener("click", () => {
      if (!list.hidden) return close();
      list.hidden = false;
      btn.setAttribute("aria-expanded", "true");
      d.addEventListener("pointerdown", away, true);
      (list.querySelector("button") as HTMLElement | null)?.focus();
    });
    // A press on a button of the list does its thing and shuts the list; a list to pick from
    // (Sort) stays until something is picked.
    list.addEventListener("click", (e) => {
      if ((e.target as Element | null)?.closest?.("button")) close();
    });
    list.addEventListener("change", () => close());
    list.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      const all = Array.from(list.querySelectorAll<HTMLElement>("button"));
      const at = all.indexOf(d.activeElement as HTMLElement);
      if (k === "Escape") {
        e.stopPropagation();
        close();
        btn.focus();
      } else if (k === "ArrowDown" || k === "ArrowUp") {
        e.preventDefault();
        all[(at + (k === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
      }
    });
    return wrap;
  }

  updateCount(): void {
    const c = this.el.querySelector(".v-count");
    if (c) c.textContent = records(this.visible().length);
  }

  sortSelect(): HTMLElement {
    const d = this.doc;
    const sel = h(d, "select", { class: "v-select", "aria-label": "Sort" }) as HTMLSelectElement;
    sel.append(h(d, "option", { value: "" }, "Sort: as written"));
    for (const i of this.shown) {
      const name = this.col(i).name;
      sel.append(h(d, "option", { value: `${name}|asc` }, `${name} ↑`), h(d, "option", { value: `${name}|desc` }, `${name} ↓`));
    }
    const first = this.st.sort[0];
    sel.value = first ? `${first[0]}|${first[1]}` : "";
    sel.addEventListener("change", () => {
      const [name, dir] = sel.value.split("|");
      this.set({ sort: name ? [[name, (dir as "asc" | "desc") ?? "asc"]] : [] });
    });
    return sel;
  }

  chips(): HTMLElement {
    const d = this.doc;
    const box = h(d, "div", { class: "v-chips", role: "list", "aria-label": "Filters" });
    this.st.chips.forEach((c, i) => {
      const x = h(d, "button", { type: "button", "aria-label": `Remove filter ${c.text}` }, "×");
      x.addEventListener("click", () => this.set({ chips: this.st.chips.filter((_, j) => j !== i), page: 0 }));
      box.append(h(d, "span", { class: "v-chip", role: "listitem" }, c.text, x));
    });
    return box;
  }

  filterInput(): HTMLElement {
    const d = this.doc;
    const names = this.p.columns.map((c) => c.name).join(", ");
    const input = h(d, "input", { type: "text", placeholder: `status != done and due < 2026-10-01  (columns: ${names})`, "aria-label": "Add a filter" }) as HTMLInputElement;
    const error = h(d, "span", { class: "v-error" });
    const add = h(d, "button", { class: "v-btn", type: "button" }, "Add");
    const apply = () => {
      const parsed = parseFilter(input.value, this.table);
      if ("error" in parsed) {
        error.textContent = parsed.error;
        return;
      }
      this.filterOpen = false;
      this.set({ chips: [...this.st.chips, ...parsed.terms], page: 0 });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") apply();
      if (e.key === "Escape") {
        this.filterOpen = false;
        this.render();
      }
    });
    add.addEventListener("click", apply);
    return h(d, "div", { class: "v-filter" }, input, add, error);
  }

  set(patch: Partial<State>): void {
    this.st = { ...this.st, ...patch };
    this.save();
    this.render();
    this.keepView();
  }

  /** The rules of every view of these records (D259), read once a drawing; null when there are none. */
  ruleSet: { rules: Rule[]; problems: { text: string; why: string }[]; table: Table; extra: ReturnType<typeof ruleTable>["extra"] } | null = null;

  readRuleSet(): void {
    // Only views on the page: a rendering that was replaced (a rule taken out) must not keep its rules alive.
    const texts = [...new Set([this as LinkedView, ...linkedTo(this).filter((v) => v.el.isConnected)].flatMap((v) => v.p.view.when ?? []))];
    if (!texts.length) {
      this.ruleSet = null;
      return;
    }
    const { table, extra } = ruleTable(this.p.columns, (c) => {
      const v = c.link ? viewNamed(c.link.source, null, true) : null;
      return v ? { columns: v.p.columns, rows: v.rows } : null;
    });
    this.ruleSet = { ...readRules(texts, table), table, extra };
  }

  /** What the rules make of a record, or of its cell in column `cell` (D259). */
  looks(r: Row, cell: string | null = null): Look {
    const s = this.ruleSet;
    if (!s || !s.rules.length) return {};
    return lookOf(s.rules, cellsWithLinks(r, this.p.columns, s.extra), s.table, localToday(), cell, this.daysOff);
  }

  drawBody(): void {
    this.numberLooks.clear();
    this.docMoney = undefined;
    this.dateLook = undefined;
    this.readRuleSet();
    const rows = this.visible();
    this.scroller = null;
    this.drawKind(rows);
    // A rule that cannot be read says why, under the view; the others still apply.
    for (const p of this.ruleSet?.problems ?? []) this.body.append(h(this.doc, "div", { class: "v-foot v-hint is-warn", "data-testid": "view-rule-problem" }, `This highlight cannot be read: when ${p.text} (${p.why}).`));
  }

  drawKind(rows: Row[]): void {
    switch (this.st.kind) {
      case "table":
        this.drawTable(rows);
        break;
      case "board":
        this.drawBoard(rows);
        break;
      case "calendar":
        this.drawCalendar(rows);
        break;
      case "gantt":
        this.drawGantt(rows);
        break;
      case "chart":
        this.drawChart(rows);
        break;
      case "form":
        this.drawForm();
        break;
      case "stats":
        this.drawStats(rows);
        break;
      case "heat":
        this.drawHeat(rows);
        break;
      case "map":
        this.drawMap(rows);
        break;
      case "flow":
        this.drawFlowView(rows);
        break;
      default:
        this.drawItems(rows);
    }
  }

  /**
   * A plain view's way to find a record (`find`, D198): a box to search, and under it every
   * value of the view's tag columns with how many records hold it. A tag picked shows the
   * records that hold it; picked again, or "All", shows every record.
   */
  findBar(): HTMLElement {
    const d = this.doc;
    const box = h(d, "div", { class: "v-find" });
    const search = h(d, "input", { class: "v-search", type: "search", placeholder: "Search", "aria-label": "Search records", value: this.st.search }) as HTMLInputElement;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const apply = (text: string, redrawChips: boolean): void => {
      this.st = { ...this.st, search: text, page: 0 };
      this.save();
      this.keepView();
      if (redrawChips) return this.render();
      this.body.replaceChildren();
      this.drawBody();
    };
    search.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => apply(search.value, false), this.rows.length > 2000 ? 120 : 40);
    });
    box.append(search);
    const counts = new Map<string, number>();
    this.p.columns.forEach((c, i) => {
      if (c.type !== "list") return;
      for (const r of this.rows) for (const tag of new Set(listItems(r.cells[i] ?? ""))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    });
    if (counts.size > 0) {
      const chips = h(d, "div", { class: "v-tags", role: "group", "aria-label": "Tags" });
      const chip = (label: string, value: string, count: number | null): void => {
        const on = this.st.search.trim().toLowerCase() === value.toLowerCase();
        const b = h(d, "button", { type: "button", class: "v-tag", "aria-pressed": String(on) }, label, count === null ? null : h(d, "span", {}, String(count)));
        b.addEventListener("click", () => apply(on ? "" : value, true));
        chips.append(b);
      };
      chip("All", "", null);
      for (const [tag, n] of [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 24)) chip(tag, tag, n);
      box.append(chips);
    }
    return box;
  }

  /** The key of a row's day in a date column, or null. */
  dayOf(r: Row, by: number): string | null {
    const date = parseDate(r.cells[by] ?? "");
    return date ? `${date.ymd[0]}-${String(date.ymd[1]).padStart(2, "0")}-${String(date.ymd[2]).padStart(2, "0")}` : null;
  }

  /**
   * Tiles (D186): each of the view's totals as a large figure, each yes/no column it shows
   * as a share with a bar, and, when the records have a day and a yes/no column, how many
   * days in a row every record was yes.
   */
  drawStats(rows: Row[]): void {
    const d = this.doc;
    const tiles: HTMLElement[] = [];
    const tile = (figure: string, caption: string, share: number | null = null): void => {
      const t = h(d, "div", { class: "v-stat" }, h(d, "strong", { class: "v-stat-figure", style: `--v-n:${figure.length}` }, figure), h(d, "span", { class: "v-stat-caption" }, caption));
      if (share !== null) {
        // A ring that fills with the share: the figure at a glance, before it is read.
        const NS = "http://www.w3.org/2000/svg";
        const ring = d.createElementNS(NS, "svg");
        ring.setAttribute("class", "v-stat-ring");
        ring.setAttribute("viewBox", "0 0 44 44");
        ring.setAttribute("aria-hidden", "true");
        const round = 2 * Math.PI * 18;
        for (const part of ["track", "fill"]) {
          const c = d.createElementNS(NS, "circle");
          c.setAttribute("class", `v-stat-ring-${part}`);
          c.setAttribute("cx", "22");
          c.setAttribute("cy", "22");
          c.setAttribute("r", "18");
          if (part === "fill") {
            c.setAttribute("stroke-dasharray", `${(Math.max(0, Math.min(1, share)) * round).toFixed(2)} ${round.toFixed(2)}`);
            c.setAttribute("data-share", String(Math.round(share * 100)));
          }
          ring.append(c);
        }
        t.classList.add("has-ring");
        t.append(ring);
      }
      tiles.push(t);
    };
    const bools = this.shown.filter((i) => isBool(this.col(i)));
    const date = this.p.columns.findIndex((c) => c.type === "date");
    const first = bools[0];
    if (date >= 0 && first !== undefined) {
      // A day counts when it has records and every one of them is yes.
      const days = new Map<string, boolean>();
      const parts = new Map<string, [number, number]>();
      for (const r of rows) {
        const key = this.dayOf(r, date);
        if (key === null) continue;
        const yes = parseBool(r.cells[first] ?? "") === true;
        days.set(key, (days.get(key) ?? true) && yes);
        const p = parts.get(key) ?? [0, 0];
        parts.set(key, [p[0] + (yes ? 1 : 0), p[1] + 1]);
      }
      const today = daysFromCivil(...localToday().ymd);
      const keyAt = (n: number): string => isoDate(civilFromDays(n));
      const dayNum = (k: string): number => daysFromCivil(Number(k.slice(0, 4)), Number(k.slice(5, 7)), Number(k.slice(8, 10)));
      // The two weeks end today; when no record falls in them, on the latest record (glance.ts).
      const end = rangeEnd([...parts.keys()].map(dayNum), today, 14);
      const until = end === today ? "" : ` to ${sayDay(end)}`;
      // Today not finished yet does not break a streak: it is counted from yesterday.
      let at = end === today && days.get(keyAt(today)) !== true ? today - 1 : end;
      let streak = 0;
      while (days.get(keyAt(at)) === true) {
        streak++;
        at--;
      }
      tile(String(streak), `${streak === 1 ? "day in a row" : "days in a row"}${until}`);
      // The last two weeks as bars, today (or the latest record) at the right: how much of each day was yes.
      const NS = "http://www.w3.org/2000/svg";
      const bars = d.createElementNS(NS, "svg");
      bars.setAttribute("class", "v-stat-bars");
      bars.setAttribute("viewBox", "0 0 84 24");
      bars.setAttribute("role", "img");
      let full = 0;
      for (let i = 0; i < 14; i++) {
        const k = keyAt(end - 13 + i);
        const p = parts.get(k);
        const share = p && p[1] > 0 ? p[0] / p[1] : 0;
        if (share === 1) full++;
        const height = p ? Math.max(2, Math.round(share * 22)) : 1;
        const bar = d.createElementNS(NS, "rect");
        bar.setAttribute("class", !p ? "v-stat-bar is-none" : share === 1 ? "v-stat-bar is-full" : "v-stat-bar");
        bar.setAttribute("x", String(i * 6));
        bar.setAttribute("y", String(24 - height));
        bar.setAttribute("width", "4");
        bar.setAttribute("height", String(height));
        bar.setAttribute("rx", "1");
        bar.setAttribute("data-day", k);
        bar.setAttribute("data-share", String(Math.round(share * 100)));
        bars.append(bar);
      }
      bars.setAttribute("aria-label", `${until ? `The 14 days${until}` : "The last 14 days"}: ${full} complete`);
      tiles[tiles.length - 1]?.append(bars);
    }
    for (const i of bools) {
      const yes = rows.filter((r) => parseBool(r.cells[i] ?? "") === true).length;
      const share = rows.length === 0 ? 0 : yes / rows.length;
      tile(`${Math.round(share * 100)}%`, `${this.col(i).name}: ${sayCount(yes)} of ${sayCount(rows.length)}`, share);
    }
    for (const [agg, c] of this.p.view.totals) {
      if (agg === "count") {
        tile(sayCount(rows.length), rows.length === 1 ? "record" : "records");
        continue;
      }
      // Grouped, with the column's currency, and the currency out of the words (numbers.ts).
      const v = total(rows, this.table, agg, c);
      tile(v === null ? "–" : this.sayTotal(agg, c, v), agg === "sum" ? this.totalName(c) : `${agg} ${this.totalName(c)}`);
    }
    if (tiles.length === 0) tile(sayCount(rows.length), rows.length === 1 ? "record" : "records");
    this.body.append(h(d, "div", { class: "v-stats" }, ...tiles));
  }

  /**
   * A square per day (D186), the last weeks up to today: darker the more of that day's
   * records are yes (a yes/no column), or the larger its total, or the more records it has.
   */
  drawHeat(rows: Row[]): void {
    const d = this.doc;
    const by = this.p.view.by !== null ? this.table.index(this.p.view.by) : this.p.columns.findIndex((c) => c.type === "date");
    if (by < 0) {
      this.drawItems(rows);
      return;
    }
    const days = new Map<string, Row[]>();
    for (const r of rows) {
      const key = this.dayOf(r, by);
      if (key !== null) days.set(key, [...(days.get(key) ?? []), r]);
    }
    const bool = this.shown.find((i) => isBool(this.col(i)));
    const measured = this.p.view.totals.find(([agg, c]) => agg !== "count" && c !== null);
    const value = (rs: Row[]): { n: number; words: string } => {
      if (bool !== undefined) {
        const yes = rs.filter((r) => parseBool(r.cells[bool] ?? "") === true).length;
        return { n: yes / rs.length, words: `${yes} of ${rs.length}` };
      }
      if (measured) {
        const v = total(rs, this.table, measured[0], measured[1]);
        return { n: Number(v ?? 0) || 0, words: `${measured[0]} ${this.totalName(measured[1])} ${v === null ? "–" : this.sayTotal(measured[0], measured[1], v)}` };
      }
      return { n: rs.length, words: records(rs.length) };
    };
    const values = new Map([...days].map(([k, rs]) => [k, value(rs)] as const));
    const top = bool !== undefined ? 1 : Math.max(1, ...[...values.values()].map((v) => v.n));
    const today = daysFromCivil(...localToday().ymd);
    const monday = (n: number): number => n - (((n + 3) % 7) + 7) % 7;
    const dayNum = (k: string): number => daysFromCivil(Number(k.slice(0, 4)), Number(k.slice(5, 7)), Number(k.slice(8, 10)));
    const recorded = [...days.keys()].map(dayNum);
    // The weeks end today; when no record falls in the twelve weeks that can show, they end
    // on the latest record instead, and say so (glance.ts).
    const end = rangeEnd(recorded, today, today - monday(today) + 78);
    // From the first day with records, five weeks at least and twelve at most, Monday first.
    const firstDay = recorded.length ? Math.min(...recorded) : end;
    const weeks = Math.min(12, Math.max(5, Math.ceil((end - firstDay + 1) / 7)));
    const start = monday(end) - (weeks - 1) * 7;
    const until = end === today ? "" : ` to ${sayDay(end)}`;
    const grid = h(d, "div", { class: "v-heat", role: "img", "aria-label": `${weeks} weeks${until}, a square per day` });
    for (const name of ["M", "T", "W", "T", "F", "S", "S"]) grid.append(h(d, "span", { class: "v-heat-dow", "aria-hidden": "true" }, name));
    for (let x = start; x < start + weeks * 7; x++) {
      const ymd = civilFromDays(x);
      const key = isoDate(ymd);
      const v = values.get(key);
      const said = sayDay(x);
      const cell = h(d, "span", { class: `v-heat-day${x === today ? " is-today" : ""}${x > end ? " is-later" : ""}${v ? " has" : ""}`, title: v ? `${said}: ${v.words}` : said, "data-day": key }, String(ymd[2]));
      if (v) {
        const strength = Math.round(Math.max(0.12, Math.min(1, v.n / top)) * 100);
        cell.style.setProperty("--v-heat", String(strength));
        // On a dark square the day's number is light.
        if (strength >= 60) cell.classList.add("is-strong");
      }
      grid.append(cell);
    }
    this.body.append(grid);
    if (until) this.body.append(h(d, "div", { class: "v-foot" }, `Up to ${sayDay(end)}, the last day with records`));
    this.foot(rows, null, true);
  }

  /**
   * Records as pins on a map (D219), from latitude and longitude columns (or one `lat, lng`
   * column), coloured by `by`. Dragging a pin writes its new place into the record; Add here
   * starts a record where the map is clicked. The map itself is the `map` plugin's.
   */
  drawMap(rows: Row[]): void {
    const d = this.doc;
    const g = geoOf(this.p.columns, this.rows.map((r) => r.cells));
    const area = g ? null : areaColumn(this.p.columns);
    if (area) return this.drawAreaMap(rows, area);
    if (!g) {
      this.body.append(h(d, "p", { class: "v-empty" }, "A map needs a lat and a lng column (or one column of lat, lng named where or location), or a column of countries."));
      this.drawItems(rows);
      return;
    }
    const by = this.p.view.by !== null ? this.table.index(this.p.view.by) : -1;
    const geoIdx = "both" in g ? [g.both] : [g.lat, g.lng];
    const labelCol = this.shown.find((i) => !geoIdx.includes(i) && this.col(i).type !== "number") ?? this.shown.find((i) => !geoIdx.includes(i)) ?? 0;
    const editable = !this.readonly && !this.fixed;
    ensureStyles(d, this.el);
    const holder = h(d, "div", { class: "v-map" });
    this.body.append(holder);
    const legend = h(d, "div", { class: "v-map-legend" });
    const groups = new Map<string, string>();
    const palette = ["#0090ff", "#e5484d", "#30a46c", "#f76b15", "#8e4ec6", "#12a594", "#d6409f", "#ffb224"];
    // Pins take the colours of every view of these records (D259); a `by` that is not that
    // column (a person) still colours its group's path in turn.
    const tones = this.tones("map");
    const colorFor = (v: string) => {
      if (!groups.has(v)) groups.set(v, (tones.col === by ? toneOfValue(v, tones.order) : null) ?? palette[groups.size % palette.length]!);
      return groups.get(v)!;
    };
    // Choices keep their written order, so a colour stays with its value as records change.
    const byCol = by >= 0 ? this.col(by) : null;
    for (const c of byCol?.choices ?? []) colorFor(c);
    // Time (D220): the first date column that is not the colour, and an end date (the view's
    // `to`, else a second date column). Records then have days, and the map a time strip.
    const when = this.p.columns.findIndex((c, i) => c.type === "date" && i !== by);
    const until = when >= 0 ? this.endColumn(when, true) : -1;
    type Placed = { r: Row; at: [number, number]; group: string; color: string; a: number | null; b: number };
    const placed: Placed[] = [];
    let missing = 0;
    const byKey = new Map<string, Row>();
    for (const r of rows) {
      const at = placeOf(g, r.cells);
      if (!at) {
        missing++;
        continue;
      }
      byKey.set(`r${r.index}`, r);
      const group = by >= 0 ? (r.cells[by] ?? "").trim() : "";
      let a: number | null = null;
      let b = 0;
      const start = when >= 0 ? parseDate(r.cells[when] ?? "") : null;
      if (start) {
        a = daysFromCivil(...start.ymd);
        const end = until >= 0 ? parseDate(r.cells[until] ?? "") : null;
        b = end ? Math.max(a, daysFromCivil(...end.ymd)) : a;
      }
      placed.push({ r, at, group, color: tones.colorOf(r) ?? (by >= 0 ? colorFor(group || "—") : palette[0]!), a, b });
    }
    const paths = by >= 0 && when >= 0;
    const featuresFor = (w: [number, number] | null): Feature[] => {
      const inWindow = (x: Placed) => !w || x.a === null || meets(x.a, x.b, w[0], w[1]);
      const out: Feature[] = [];
      // Each group's way through its places, in date order, within the window.
      if (paths && this.mapPaths) {
        const ways = pathsOf(placed.filter((x) => x.a !== null && inWindow(x)).map((x) => ({ group: x.group, day: x.a!, at: x.at })));
        // A trail says what it is by its colour (its value's in the legend) and arrows for the
        // order; no word floats on it. Its card, when picked, names it.
        for (const [grp, pts] of ways) out.push({ key: `path:${grp}`, kind: "route", label: "", color: colorFor(grp), points: pts, path: true, facts: [["Path", `${grp || "(none)"}, in date order`], ["Stops", String(pts.length)]] });
      }
      for (const x of placed) {
        const facts: [string, string][] = this.shown
          .filter((i) => i !== labelCol && i !== when && i !== until && !geoIdx.includes(i) && (x.r.cells[i] ?? "").trim())
          .slice(0, 6)
          .map((i) => [this.col(i).name, x.r.cells[i] ?? ""]);
        if (x.a !== null) facts.unshift(["When", rangeText(civilFromDays(x.a), civilFromDays(x.b))]);
        const rel = related.get(recordsKey(this.p))?.has(x.r.index) ?? false;
        out.push({ key: `r${x.r.index}`, kind: "pin", label: `${this.looks(x.r).mark ? "! " : ""}${x.r.cells[labelCol] ?? ""}`, color: x.color, points: [x.at], movable: [editable], facts, dim: !inWindow(x), ring: rel });
      }
      return out;
    };
    const features = featuresFor(this.timeWindow);
    // The legend every view of these records shows (D259); else, the groups of a `by` that is not it.
    const key = this.toneLegend(tones);
    if (key) legend.append(key);
    else if (by >= 0 && groups.size) {
      for (const [v, color] of groups) legend.append(h(d, "span", { class: "v-map-key", style: `--f:${color}` }, h(d, "i", { "aria-hidden": "true" }), v));
    }
    // The time strip, under the map.
    const dated = placed.filter((x) => x.a !== null);
    if (dated.length) {
      const today = daysFromCivil(...localToday().ymd);
      const lo = Math.min(...dated.map((x) => x.a!)) - 2;
      const hi = Math.max(...dated.map((x) => x.b)) + 2;
      const strip = timeStrip(d, {
        items: dated.map((x) => ({ index: x.r.index, a: x.a!, b: x.b, color: x.color, label: x.r.cells[labelCol] ?? "" })),
        lo,
        hi,
        today,
        window: this.timeWindow,
        count: (w) => {
          const n = w ? dated.filter((x) => meets(x.a!, x.b, w[0], w[1])).length : dated.length;
          return `${n} of ${records(dated.length)}`;
        },
        onWindow: (w) => {
          this.setTimeWindow(w);
          this.map?.setFeatures(featuresFor(w), false);
          this.showPick(false);
        },
        onPick: (i) => this.pickRecord(i),
      });
      holder.after(strip.el);
    }
    // Another view (a timeline) picked other days: draw again with them.
    this.windowHook = () => this.drawBodyKeepingScroll();
    // Another table picked a record related to these: the pins redraw with their rings.
    this.mapRefresh = () => this.map?.setFeatures(featuresFor(this.timeWindow), false);
    void import("../map/render.js").then(({ MapView }) => {
      if (!holder.isConnected && !this.body.contains(holder)) return;
      if (!this.map) {
        let tiles: "streets" | "none" = "none";
        try {
          tiles = globalThis.localStorage?.getItem("selfp-map-tiles") === "yes" ? "streets" : "none";
        } catch {
          /* no storage: a plain map */
        }
        this.map = new MapView(d, {
          height: 420,
          units: "metric",
          tiles,
          tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          attribution: "© OpenStreetMap contributors",
          camera: cameras.get(this.key) ?? null,
          label: `Map of ${this.p.view.title ?? this.p.source.name ?? "records"}`,
          onCamera: (c) => cameras.set(this.key, c),
          onSelect: (key) => {
            const r = key ? this.mapRows.get(key) : null;
            if (key === null || r) this.pickRecord(r ? r.index : null);
          },
          onMove: (key, _i, at) => {
            const r = this.mapRows.get(key);
            if (r) void this.write("Move on the map", r, placeCells(g, at));
          },
          onClick: (at) => {
            if (!this.mapAdding) return;
            this.mapAdding = false;
            this.map?.setTool("look");
            const values: Record<string, string> = {};
            for (const [i, v] of placeCells(g, at)) values[this.col(i).name] = v;
            this.openSheet("add", null, values);
          },
          actions: (f) => {
            const r = this.mapRows.get(f.key);
            return r ? [{ label: "Open record", run: () => this.openSheet("edit", r, {}) }] : [];
          },
        });
        this.map.mount(holder);
        this.map.setFeatures(features, !cameras.has(this.key));
      } else {
        holder.append(this.map.root);
        this.map.setFeatures(features, false);
      }
      this.mapConsent?.(this.map.root);
      this.showPick(false);
    });
    this.mapRows = byKey;
    const tools = h(d, "div", { class: "v-map-tools" });
    if (this.canAdd) {
      const add = h(d, "button", { type: "button", class: "v-btn", "aria-pressed": String(this.mapAdding) }, "Add here");
      add.title = "Click the map where the new record is";
      add.addEventListener("click", () => {
        this.mapAdding = !this.mapAdding;
        add.setAttribute("aria-pressed", String(this.mapAdding));
        this.map?.setTool(this.mapAdding ? "pin" : "look");
        this.say(this.mapAdding ? "Click the map where the new record is." : "");
      });
      tools.append(add);
    }
    if (paths) {
      const trail = h(d, "button", { type: "button", class: "v-btn", "aria-pressed": String(this.mapPaths) }, "Paths");
      trail.title = `Join the places of each ${this.col(by).name} in date order: a line in its colour, arrows for the order`;
      trail.addEventListener("click", () => {
        this.mapPaths = !this.mapPaths;
        trail.setAttribute("aria-pressed", String(this.mapPaths));
        this.map?.setFeatures(featuresFor(this.timeWindow), false);
      });
      tools.append(trail);
    }
    let tilesOn = false;
    try {
      tilesOn = globalThis.localStorage?.getItem("selfp-map-tiles") === "yes";
    } catch {
      /* none */
    }
    // The same card as a map block's: nothing comes from the network until the reader asks.
    // A strip under the map, not a box over its pins.
    const consent = (root: HTMLElement) => {
      root.parentElement?.querySelector(":scope > .selfp-map-consent")?.remove();
      if (tilesOn) return;
      const card = h(
        d,
        "div",
        { class: "selfp-map-consent" },
        ...consentParts(d, "tile.openstreetmap.org", () => {
          try {
            globalThis.localStorage?.setItem("selfp-map-tiles", "yes");
          } catch {
            /* this page only */
          }
          tilesOn = true;
          this.map?.setTiles("streets", "https://tile.openstreetmap.org/{z}/{x}/{y}.png", "© OpenStreetMap contributors");
          card.remove();
        }),
      );
      root.after(card);
    };
    this.mapConsent = consent;
    if (missing) tools.append(h(d, "span", { class: "v-map-missing" }, `${records(missing)} with no place`));
    // One row above the map: the buttons, then the colour keys (they slide on a phone rather
    // than adding rows); the street-map pill sits on the map itself.
    if (legend.childElementCount) tools.append(legend);
    if (tools.childElementCount) holder.before(tools);
    this.foot(rows, null, true);
  }

  /**
   * Records on a map by a column of countries (or states, provinces, regions), each country
   * shaded (D257): by the sum of `by` when it is a number column (else the first number column),
   * else by how many records name it. The outlines come from a pack the reader gets once; until
   * then the map says so, with Get. A name that matches nothing is listed under the map.
   */
  drawAreaMap(rows: Row[], area: { col: number; pack: PackName }): void {
    const d = this.doc;
    ensureStyles(d, this.el);
    const named = this.p.view.by !== null ? this.table.index(this.p.view.by) : -1;
    const num = named >= 0 && this.col(named).type === "number" ? named : this.shown.find((i) => i !== area.col && this.col(i).type === "number") ?? -1;
    const totals = new Map<string, { name: string; value: number; rows: Row[] }>();
    for (const r of rows) {
      const name = (r.cells[area.col] ?? "").trim();
      if (!name) continue;
      const k = name.toLowerCase();
      const t = totals.get(k) ?? { name, value: 0, rows: [] };
      t.rows.push(r);
      t.value += num >= 0 ? Number((r.cells[num] ?? "").trim()) || 0 : 1;
      totals.set(k, t);
    }
    const holder = h(d, "div", { class: "v-map", "data-testid": "view-area-map" });
    const note = h(d, "div", { class: "v-foot v-hint", hidden: "" });
    const what = num >= 0 ? this.col(num).name : "records";
    this.body.append(holder, note);
    const draw = (): Promise<void> => {
      return Promise.all([import("../map/render.js"), import("../map/shapes.js"), import("../map/outlines.js")]).then(async ([{ MapView }, shapes, outlines]) => {
        const idx = await shapes.loadShapes(this.el, area.pack);
        if (!holder.isConnected && !this.body.contains(holder)) return;
        const byKey = new Map<string, Row>();
        const features: Feature[] = [];
        const lost: string[] = [];
        if (idx) {
          // The range is that of the countries drawn: a name that matches nothing does not pale the others.
          const found = new Map([...totals.values()].map((t) => [t, shapes.findShape(idx, t.name)] as const));
          const values = [...found].filter(([, e]) => e).map(([t]) => t.value);
          const lo = Math.min(...values);
          const hi = Math.max(...values);
          for (const t of totals.values()) {
            const e = found.get(t);
            if (!e) {
              lost.push(t.name);
              continue;
            }
            const key = `a:${t.name.toLowerCase()}`;
            byKey.set(key, t.rows[0]!);
            const share = hi > lo ? (t.value - lo) / (hi - lo) : 1;
            features.push(outlines.outlineFeature(e, key, t.name, "#0090ff", { shaded: true, share, facts: [[what, String(t.value)], ...(num >= 0 ? [["Records", String(t.rows.length)] as [string, string]] : [])] }));
          }
        }
        this.mapRows = byKey;
        const map = new MapView(d, {
          height: 420,
          units: "metric",
          tiles: "none",
          tileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
          attribution: "",
          camera: cameras.get(this.key) ?? null,
          label: `Map of ${this.p.view.title ?? this.p.source.name ?? "records"}`,
          onCamera: (c) => cameras.set(this.key, c),
          onSelect: (key) => {
            const r = key ? byKey.get(key) : null;
            if (key === null || r) this.pickRecord(r ? r.index : null);
          },
          actions: (f) => {
            const r = byKey.get(f.key);
            return r ? [{ label: "Open record", run: () => this.openSheet("edit", r, {}) }] : [];
          },
        });
        holder.replaceChildren();
        map.mount(holder);
        map.setFeatures(features, !cameras.has(this.key));
        const names = [...totals.values()].map((t) => t.name);
        if (!idx && names.length) {
          const line = outlines.packLine(d, this.el, [{ pack: area.pack, names }], !this.readonly && !this.el.closest("[data-self-static]"), () => this.drawBodyKeepingScroll());
          holder.after(line);
        }
        note.hidden = lost.length === 0;
        if (lost.length && idx) {
          const near = lost.length === 1 ? shapes.nearestShapes(idx, lost[0]!) : [];
          note.textContent = `No ${area.pack === "countries" ? "country" : "region"} is called ${lost.map((n) => `“${n}”`).join(", ")}${near.length ? `: did you mean ${near.join(", ")}?` : "."}`;
        }
        this.showPick(false);
      });
    };
    // A static copy (an export, D257) is taken once the outlines are on the map: read, set, and painted (a frame).
    const win = d.defaultView;
    this.ready = draw().then(() => new Promise<void>((r) => (win?.requestAnimationFrame ? win.requestAnimationFrame(() => r()) : r())));
    // A pack got or taken away anywhere: drawn again.
    if (!this.packWatch) {
      const on = (): void => {
        if (this.el.isConnected && this.st.kind === "map") this.drawBodyKeepingScroll();
      };
      d.addEventListener(PACKS_CHANGED, on);
      this.packWatch = () => d.removeEventListener(PACKS_CHANGED, on);
    }
    this.foot(rows, null, true);
  }

  /** Stops listening for packs (D257). */
  packWatch: (() => void) | null = null;
  /** When what the view draws later (a country map's outlines) is on the page; null when nothing waits. */
  ready: Promise<void> | null = null;

  // ---------------------------------------------------------------- flow (D222)

  /** The step picked first while joining two steps, or null. */
  flowJoin: Row | null = null;
  flowJoining = false;
  /** Stops watching a table of links shown elsewhere on the page (D250). */
  flowWatch: (() => void) | null = null;

  /**
   * Records as the steps of a diagram (D222, D250): an arrow from each step a record's link
   * column names (`link manager`, else an `after`-like column), or one per record of a table of
   * links (`link legs`: from, to and a label). Lanes by `group`, colours by `by` (else the first
   * choice column), `as flow down` or `across`. A name another table holds is a step of its own;
   * a name found nowhere is listed under the diagram. Joining two steps writes the link: into the
   * second one's link column, or as a record of the table of links. The drawing is the `flow`
   * plugin's; a tree drawn down is laid out as one (parents over their children).
   */
  drawFlowView(rows: Row[]): void {
    const d = this.doc;
    const v = this.p.view;
    const linkName = v.link ?? null;
    const lane = v.group !== null ? this.table.index(v.group) : -1;
    const named = linkName ? this.table.index(linkName) : -1;
    // A table of links: sent with the view (a data block), else a view of it on the page (a file).
    const rel = linkName && named < 0 ? this.p.related?.find((x) => x.name.toLowerCase() === linkName.toLowerCase()) : undefined;
    const found = linkName && named < 0 && !rel ? viewNamed(linkName, null, true) : null;
    const away = found === this ? null : found;
    const edges = rel ? { columns: rel.payload.columns, rows: rowsOf(rel.payload) } : away ? { columns: away.p.columns, rows: away.rows } : null;
    // A table of links shown elsewhere on the page: its edits draw the arrows again.
    if (linkName && named < 0 && !rel && !this.flowWatch) {
      let seen = JSON.stringify(away?.rows.map((r) => r.cells) ?? null);
      this.flowWatch = onLinks(() => {
        if (!this.el.isConnected || this.st.kind !== "flow") return;
        const o = viewNamed(linkName, null, true);
        const now = JSON.stringify(o && o !== this ? o.rows.map((r) => r.cells) : null);
        if (now === seen) return;
        seen = now;
        this.drawBodyKeepingScroll();
      });
    }
    const afterCol = linkName ? named : afterColumn(this.p.columns);
    // Colours by `by`, else by the first choice column that is not the lanes or the links (D222).
    // Colours by `tone`, else `by`, else the status column: the same as every view of these records (D222, D259).
    const tones = this.tones("flow", [lane, afterCol]);
    const by = tones.col;
    const progCol = progressColumn(this.p.columns);
    const when = this.p.columns.findIndex((c) => c.type === "date");
    const until = when >= 0 ? this.endColumn(when, true) : -1;
    const title = this.shown.find((i) => i !== by && i !== lane && i !== afterCol && this.col(i).type !== "date") ?? 0;
    // `columns` names what a step shows under its title: the first two after it.
    const picked = v.columns.length !== this.p.columns.length;
    const fields = picked ? this.shown.filter((i) => i !== title && i !== afterCol && i !== lane).slice(0, 2) : [];
    const steps: FlowStep[] = rows.map((r) => {
      const bits: string[] = [];
      for (const i of fields) {
        const value = (r.cells[i] ?? "").trim();
        if (value) bits.push(value);
      }
      const a = !picked && when >= 0 ? parseDate(r.cells[when] ?? "") : null;
      if (a) {
        const b = until >= 0 ? parseDate(r.cells[until] ?? "") : null;
        bits.push(rangeText(a.ymd, b && daysFromCivil(...b.ymd) >= daysFromCivil(...a.ymd) ? b.ymd : a.ymd));
      }
      const done = !picked && progCol >= 0 ? progressOf(r.cells[progCol] ?? "") : null;
      if (done !== null) bits.push(`${Math.round(done * 100)}%`);
      return {
        index: r.index,
        title: (r.cells[title] ?? "").trim(),
        after: afterCol >= 0 ? namesIn(r.cells[afterCol] ?? "") : [],
        status: by >= 0 ? (r.cells[by] ?? "").trim() : "",
        lane: lane >= 0 ? (r.cells[lane] ?? "").trim() : "",
        note: bits.join(" · "),
        ...(this.looks(r).color ? { color: this.looks(r).color } : {}),
        ...(this.looks(r).mark ? { mark: true } : {}),
      };
    });
    ensureStyles(d, this.el);
    const joins = afterCol >= 0 || edges !== null;
    const tools = h(d, "div", { class: "v-g-tools" });
    if (!this.readonly) {
      const join = h(d, "button", { type: "button", class: "v-btn", "aria-pressed": String(this.flowJoining) }, "Join");
      join.title = edges
        ? `Click a step, then the step it leads to: a record of ${linkName} joins them (again to take it out)`
        : afterCol >= 0
          ? `Click a step, then the step that follows it: its ${this.col(afterCol).name} names the first (again to take it out)`
          : "Needs an after column";
      join.addEventListener("click", () => {
        this.flowJoining = !this.flowJoining;
        this.flowJoin = null;
        join.setAttribute("aria-pressed", String(this.flowJoining));
        holder.classList.toggle("is-joining", this.flowJoining);
        this.say(this.flowJoining ? (joins ? "Click the step that comes first." : "Add a column called after to join steps.") : "");
      });
      tools.append(join);
    }
    // A key: what each colour stands for, the same control as every view's (D259).
    const order = tones.order;
    const key = this.toneLegend(tones);
    if (key) tools.append(key);
    const holder = h(d, "div", { class: `v-flow selfp selfp-flow${this.flowJoining ? " is-joining" : ""}` });
    holder.classList.add("selfp-flow-root");
    this.body.append(tools, holder);
    if (!steps.length) {
      holder.append(h(d, "p", { class: "v-empty" }, "No records"));
      return;
    }
    // The arrows, from the link column or the table of links; names another table holds are
    // steps of their own, and names of records the filter hides are left out quietly.
    const pairs: FlowPair[] = [];
    const others: string[] = [];
    if (edges) {
      const ec = edgeColumns(edges.columns.map((c) => c.name));
      for (const e of edges.rows) pairs.push({ from: e.cells[ec.from] ?? "", to: e.cells[ec.to] ?? "", ...(ec.label >= 0 && (e.cells[ec.label] ?? "").trim() ? { label: (e.cells[ec.label] ?? "").trim() } : {}) });
      for (const i of [ec.from, ec.to]) others.push(...(edges.columns[i]?.link?.at.map(([n]) => n) ?? []));
    } else if (afterCol >= 0) {
      for (const s of steps) for (const n of s.after) pairs.push({ from: n, to: s.index });
      others.push(...(this.col(afterCol).link?.at.map(([n]) => n) ?? []));
    }
    const drawn = new Set(rows.map((r) => r.index));
    const quiet = new Set(this.rows.filter((r) => !drawn.has(r.index)).map((r) => (r.cells[title] ?? "").trim().toLowerCase()));
    const graph = resolveFlow(steps, pairs, others, quiet);
    if (linkName && named < 0 && !edges) this.body.append(h(d, "div", { class: "v-foot v-hint", "data-testid": "flow-missing" }, `There is no column or table called “${linkName}” to draw the arrows from.`));
    else if (!joins) this.body.append(h(d, "div", { class: "v-foot v-hint" }, "Add a column called after (the titles a record waits for) to join the steps with arrows."));
    if (graph.missing.length) {
      const quoted = graph.missing.slice(0, 4).map((m) => `“${m}”`);
      const more = graph.missing.length - quoted.length;
      const list = more > 0 ? `${quoted.join(", ")} and ${more} more` : quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} or ${quoted[quoted.length - 1]}` : (quoted[0] ?? "");
      const says = graph.missing.length === 1 ? `No record is called ${list}, so its arrow is left out.` : `No records are called ${list}, so their arrows are left out.`;
      this.body.append(h(d, "div", { class: "v-foot v-hint", "data-testid": "flow-missing" }, says));
    }
    const text = flowTextOf(steps, order, v.direction === "down" ? "TB" : "LR", graph);
    void Promise.all([import("../flow-parse.js"), import("../flow.js")]).then(([{ parseFlow }, { drawFlow }]) => {
      if (!holder.isConnected && !this.body.contains(holder)) return;
      const { diagram } = parseFlow(text);
      const svg = drawFlow(d, diagram).svg;
      holder.replaceChildren(svg);
      // Each step is its record: picking, opening and joining go by `data-row`.
      for (const n of svg.querySelectorAll(".selfp-fl-node[data-id]")) {
        const id = n.getAttribute("data-id") ?? "";
        if (/^r\d+$/.test(id)) {
          n.setAttribute("data-row", id.slice(1));
          n.setAttribute("tabindex", "0");
        }
      }
      this.showPick(false);
    });
    holder.addEventListener("dblclick", (e) => {
      const n = (e.target as Element).closest("[data-row]");
      const r = n ? this.rows[Number(n.getAttribute("data-row"))] : undefined;
      if (r) this.openSheet("edit", r, {});
    });
    holder.addEventListener("keydown", (e) => {
      const n = (e.target as Element).closest("[data-row]");
      const r = n ? this.rows[Number(n.getAttribute("data-row"))] : undefined;
      if (r && e.key === "Enter") this.openSheet("edit", r, {});
      else if (r && e.key === " ") {
        e.preventDefault();
        this.pickRecord(r.index);
      }
    });
    holder.addEventListener("click", (e) => {
      if (!this.flowJoining || !joins) return;
      const n = (e.target as Element).closest("[data-row]");
      const r = n ? this.rows[Number(n.getAttribute("data-row"))] : undefined;
      if (!r) return;
      if (!this.flowJoin) {
        this.flowJoin = r;
        this.say(`Now the step that comes after “${r.cells[title] ?? ""}”.`);
        return;
      }
      const first = this.flowJoin;
      this.flowJoin = null;
      if (first === r) return this.say("");
      const name = (first.cells[title] ?? "").trim();
      const second = (r.cells[title] ?? "").trim();
      if (!name) return this.say("The first step has no title to name.", true);
      if (edges) return void this.joinByRecord(rel ?? null, away, name, second);
      const had = namesIn(r.cells[afterCol] ?? "").some((x) => x.toLowerCase() === name.toLowerCase());
      // A choice holds one name (a manager): it is set, or emptied when it already names the first.
      const one = this.col(afterCol).type === "choice";
      const next = one ? (had ? "" : name) : toggledAfter(this.written(r, afterCol), name);
      const linkWord = this.col(afterCol).name;
      void this.write(had ? "Take out a link" : "Join steps", r, [[afterCol, next]]).then(() =>
        this.say(
          linkName
            ? had
              ? `“${second}” no longer has “${name}” as its ${linkWord}.`
              : `“${second}” now has “${name}” as its ${linkWord}.`
            : had
              ? `“${second}” no longer follows “${name}”.`
              : `“${second}” now follows “${name}”.`,
        ),
      );
    });
  }

  /**
   * Joins two steps through a table of links (D250): a record from `from` to `to` is added to it,
   * or taken out when there is one. A table that came with the view is written here; one only
   * shown elsewhere on the page opens its own form, filled in.
   */
  async joinByRecord(rel: Related | null, away: LinkedView | null, from: string, to: string): Promise<void> {
    const same = (a: string | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.toLowerCase();
    if (rel) {
      const kid = this.kid(rel);
      const ec = edgeColumns(kid.p.columns.map((c) => c.name));
      const had = kid.rows.find((e) => same(e.cells[ec.from], from) && same(e.cells[ec.to], to));
      if (had) {
        await kid.remove(had);
        this.say(`“${from}” no longer leads to “${to}”.`);
      } else {
        await kid.add({ ...kid.defaults(), [kid.col(ec.from).name]: from, [kid.col(ec.to).name]: to });
      }
      return;
    }
    if (away) {
      const ec = edgeColumns(away.p.columns.map((c) => c.name));
      const name = (i: number) => away.p.columns[i]?.name ?? "";
      away.openSheet("add", null, { [name(ec.from)]: from, [name(ec.to)]: to });
    }
  }

  /** The records the map shows, by their pins' keys. */
  mapRows = new Map<string, Row>();
  mapConsent: ((root: HTMLElement) => void) | null = null;
  /** Whether a map joins each group's places in date order (D220). */
  mapPaths = true;
  mapRefresh: (() => void) | null = null;

  /** The page of `rows` to show and the pager under it. */
  paged(rows: Row[], size: number): { page: Row[]; pager: HTMLElement | null } {
    if (size <= 0 || rows.length <= size) return { page: rows, pager: null };
    const pages = Math.ceil(rows.length / size);
    const n = Math.min(this.st.page, pages - 1);
    const d = this.doc;
    const prev = h(d, "button", { class: "v-btn", type: "button", disabled: n === 0, "aria-label": "Previous page" }, "‹");
    const next = h(d, "button", { class: "v-btn", type: "button", disabled: n >= pages - 1, "aria-label": "Next page" }, "›");
    prev.addEventListener("click", () => this.set({ page: n - 1 }));
    next.addEventListener("click", () => this.set({ page: n + 1 }));
    const label = `${n * size + 1}–${Math.min(rows.length, (n + 1) * size)} of ${rows.length}`;
    return { page: rows.slice(n * size, (n + 1) * size), pager: h(d, "span", { class: "v-pages" }, prev, label, next) };
  }

  foot(rows: Row[], pager: HTMLElement | null, withTotals: boolean): void {
    const parts: string[] = [];
    if (withTotals) {
      for (const [agg, c] of this.p.view.totals) {
        const v = total(rows, this.table, agg, c);
        // Each by its column, as a heading writes it (`Amount £1,009.55`), as the engine's page does.
        if (v !== null) parts.push(c === null ? v : `${totalHeading(agg, this.totalName(c))} ${this.sayTotal(agg, c, v)}`);
      }
    }
    if (!pager && parts.length === 0) return;
    this.body.append(h(this.doc, "div", { class: "v-foot" }, h(this.doc, "span", {}, parts.join(" · ")), pager));
  }

  // ---------------------------------------------------------------- cells

  display(i: number, value: string): Node {
    const d = this.doc;
    const col = this.col(i);
    const v = value.trim();
    if (v === "" && col.type === "rating") return this.stars(i, "0");
    if (v === "" && col.type === "toggle") return this.display(i, this.boolWord(false));
    if (v === "") return d.createTextNode("");
    if (!accepts(col, v)) return h(d, "span", { class: "v-bad", title: badMessage(col, v) }, v);
    // Outside the limits of a `warn` column (D209): shown as it is, with a mark that says why.
    const note = caution(col, v);
    if (note !== null) return h(d, "span", { class: "v-warn", title: note }, this.shown1(i, col, v, value));
    return this.shown1(i, col, v, value);
  }

  /** A cell's value as its type shows it. */
  private shown1(i: number, col: Column, v: string, value: string): Node {
    const d = this.doc;
    switch (col.type) {
      case "bool":
      case "toggle": {
        const box = h(d, "input", { type: "checkbox", "aria-label": col.name, tabindex: -1, class: col.type === "toggle" ? "v-switch" : null, role: col.type === "toggle" ? "switch" : null }) as HTMLInputElement;
        box.checked = parseBool(v) === true;
        box.disabled = this.readonly;
        return box;
      }
      case "rating":
        return this.stars(i, v);
      case "choice": {
        const chip = h(d, "span", { class: "v-chip-v" }, v);
        // A value taken from another source (D157): a small arrow goes to that record.
        const link = col.link;
        const index = link ? link.at.findIndex(([value]) => value === v) : -1;
        const at = link?.at[index]?.[1];
        if (link === undefined || at === undefined || this.el.closest("[data-self-static]")) return chip;
        // A table of a database has no text to go to (D162): the arrow shows the record here.
        const whole = link.file !== null && TABLE_KEY.test(link.file) ? link.peek?.records[index] : undefined;
        const reveal = link.file !== null && TABLE_KEY.test(link.file) ? undefined : this.edits?.reveal;
        if (!whole && !reveal) return chip;
        const from = sourceLabel(link.source);
        const says = whole ? `Show ${v} of ${from}` : `Go to ${v} in ${from}`;
        const go = h(d, "button", { type: "button", class: "v-go", "aria-label": says, title: says, ...(whole ? { "aria-haspopup": "dialog" } : {}) }, "↗");
        go.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (whole) this.peekCard(go, v, from, link.peek?.columns ?? [], whole);
          else reveal?.(this.el, link.file, at);
        });
        go.addEventListener("pointerdown", (e) => e.stopPropagation());
        go.addEventListener("keydown", (e) => e.stopPropagation());
        return h(d, "span", { class: "v-linked" }, chip, go);
      }
      case "list": {
        const f = d.createDocumentFragment();
        for (const item of listItems(v)) f.append(h(d, "span", { class: "v-chip-v" }, item));
        return f;
      }
      case "url":
        // An address or a number reads without its scheme (v1.4 Q, D100).
        return h(d, "a", { href: v, target: "_blank", rel: "noopener noreferrer" }, v.replace(/^\s*(mailto|tel):/i, ""));
      // In the reader's short form (dateshow.ts); the element keeps the ISO date, and typing
      // still shows and takes it.
      case "date": {
        const shown = sayDate(v, this.dateStyle(i));
        return h(d, "time", { datetime: v, title: shown === v ? null : v }, shown);
      }
      // Grouped in thousands, with the column's currency (numbers.ts); typing keeps the text.
      case "number":
        return d.createTextNode(sayNumber(v, this.numLook(i)));
      // A signature (D258): drawn small, with the day it was signed.
      case "signature":
        return signatureFigure(d, v) ?? d.createTextNode(value);
      default:
        return d.createTextNode(value);
    }
  }

  /** A rating's stars (D109): a click on a star sets it, a click on the last lit one clears it. */
  stars(i: number, v: string): HTMLElement {
    const d = this.doc;
    const col = this.col(i);
    const max = col.max ?? 5;
    const n = Math.min(max, ratingOf(v) ?? 0);
    const box = h(d, "span", { class: "v-stars", role: "img", "aria-label": `${n} of ${max}`, "data-stars": n });
    for (let k = 1; k <= max; k++) box.append(h(d, "span", { class: `v-star${k <= n ? " is-on" : ""}`, "data-star": k, "aria-hidden": "true" }, k <= n ? "★" : "☆"));
    return box;
  }

  /** The suggestions of a `suggest` column (and a long `choice`): its values, then the column's own. */
  suggestions(i: number): string[] {
    const col = this.col(i);
    const seen = new Set<string>(col.choices ?? []);
    const out = [...(col.choices ?? [])];
    if (col.type === "suggest") {
      for (const r of this.rows) {
        const v = (r.cells[i] ?? "").trim();
        if (v && !seen.has(v)) {
          seen.add(v);
          out.push(v);
        }
      }
    }
    return out;
  }

  /** An input for editing column `i`, filled with `value`. */
  input(i: number, value: string): HTMLInputElement | HTMLSelectElement {
    const d = this.doc;
    const col = this.col(i);
    if (col.calc !== undefined) {
      const out = h(d, "input", { type: "text", "aria-label": col.name, readonly: "", class: "v-calc", title: `Calculated: ${col.calc}` }) as HTMLInputElement;
      out.value = value;
      return out;
    }
    // A `readonly` column (D153) is shown, not typed in: defaults and `when` rules fill it.
    if (col.readonly) {
      const out = h(d, "input", { type: "text", "aria-label": col.name, readonly: "", class: "v-calc", title: whyReadonly(col) }) as HTMLInputElement;
      out.value = value;
      return out;
    }
    // A signature (D258) is signed on a pad (`dress`); this field only holds the cell.
    if (col.type === "signature") {
      const held = h(d, "input", { type: "hidden", "aria-label": col.name }) as HTMLInputElement;
      held.value = value;
      return held;
    }
    if (col.type === "rating") {
      const max = col.max ?? 5;
      const sel = h(d, "select", { "aria-label": col.name, class: "v-stars-select" }) as HTMLSelectElement;
      for (let k = 0; k <= max; k++) sel.append(h(d, "option", { value: String(k) }, k === 0 ? "No stars" : "★".repeat(k)));
      sel.value = String(Math.min(max, ratingOf(value) ?? 0));
      return sel;
    }
    // Free text with suggestions (`suggest`), and a long list of choices to search (strict).
    if (col.type === "suggest" || (col.type === "choice" && (col.choices ?? []).length > 12)) {
      const id = `v-dl-${Math.random().toString(36).slice(2, 8)}`;
      const inp = h(d, "input", { type: "text", "aria-label": col.name, list: id, autocomplete: "off", class: col.type === "choice" ? "v-strict" : null }) as HTMLInputElement;
      const dl = h(d, "datalist", { id });
      for (const c of this.suggestions(i)) dl.append(h(d, "option", { value: c }));
      inp.value = value;
      // The list lives beside the input (a datalist must be in the document).
      queueMicrotask(() => inp.after(dl));
      return inp;
    }
    if (col.type === "choice") {
      const sel = h(d, "select", { "aria-label": col.name }) as HTMLSelectElement;
      sel.append(h(d, "option", { value: "" }, ""));
      for (const c of col.choices ?? []) sel.append(h(d, "option", { value: c }, c));
      if (value && !(col.choices ?? []).includes(value)) sel.append(h(d, "option", { value }, value));
      sel.value = value;
      return sel;
    }
    if (isBool(col)) {
      const box = h(d, "input", { type: "checkbox", "aria-label": col.name, class: col.type === "toggle" ? "v-switch" : null, role: col.type === "toggle" ? "switch" : null }) as HTMLInputElement;
      box.checked = parseBool(value) === true;
      return box;
    }
    // A date is typed (D119): an ISO date, or a short form such as +2d, 10wd or fri.
    const isDate = col.type === "date";
    // A text column whose values repeat completes from them as you type (D154).
    const known = col.type === "text" ? this.repeated(i) : [];
    const listId = known.length > 0 ? `v-dl-${Math.random().toString(36).slice(2, 8)}` : null;
    const inp = h(d, "input", {
      type: col.type === "url" ? "url" : "text",
      "aria-label": col.name,
      list: listId,
      required: col.required ? "" : null,
      inputmode: col.type === "number" ? "decimal" : null,
      class: isDate ? "v-date" : null,
      placeholder: isDate ? "2026-09-14, +2d, fri" : null,
      title: isDate ? DATE_TIP : null,
      autocomplete: isDate || listId ? "off" : null,
    }) as HTMLInputElement;
    inp.value = value;
    if (listId) {
      const dl = h(d, "datalist", { id: listId });
      for (const c of known) dl.append(h(d, "option", { value: c }));
      queueMicrotask(() => inp.after(dl));
    }
    return inp;
  }

  /** Whether a form shows a column's field for these cells (`if`, D174). */
  shownFor(col: Column, cells: readonly string[]): boolean {
    const group = this.groupIf.get(this.p.columns.indexOf(col));
    if (group && !evaluate(group, cells, this.table, localToday(), this.daysOff)) return false;
    return !col.if || evaluate(col.if.test, cells, this.table, localToday(), this.daysOff);
  }

  /** The test of the form group each column is in, for the groups that have one (D210). */
  groupIf = new Map<number, Test>();

  /** The views of the tables this form shows as lines (D172): never drawn, they read and write for them. */
  kids = new Map<string, View>();

  kid(rel: Related): View {
    let k = this.kids.get(rel.name);
    if (!k) {
      const edits = this.edits;
      // The lines write through this view's element (theirs is in no document), and the form
      // is remembered first: it is drawn again for the new text.
      const records = edits?.records?.bind(edits);
      const host: EditHost | undefined = edits && {
        read: (_e, file) => edits.read(this.el, file),
        propose: (_e, req) => {
          this.save();
          return edits.propose(this.el, req);
        },
        ...(records
          ? {
              records: ((_e, req) => {
                this.save();
                return records(this.el, req);
              }) as NonNullable<EditHost["records"]>,
            }
          : {}),
      };
      k = new View(this.doc.createElement("div"), rel.payload, host, true);
      // What a line's write says ("Not added: …") shows under the form.
      k.say = (text, error = false) => this.say(text === "Added." ? `Added to ${rel.name}.` : text, error);
      // Drawn once into its own element, so what a write redraws has somewhere to go.
      k.render();
      this.kids.set(rel.name, k);
    }
    return k;
  }

  /**
   * Another table's records as lines of this form (D172): the ones that name the record open
   * in it, each a row of fields that write as they are left, an empty row that becomes a new
   * line, and (where the table has a `group` column) the lines under their groups.
   */
  linesPanel(name: string, sheet: NonNullable<View["sheet"]>, collect: () => Record<string, string>): HTMLElement {
    const d = this.doc;
    const box = h(d, "div", { class: "v-items", "data-lines": name });
    const rel = this.p.related?.find((r) => r.name === name);
    if (!rel) return box;
    const kid = this.kid(rel);
    const via = kid.table.index(rel.via);
    const keyAt = this.table.index(rel.key);
    // A record not added yet has lines too: its first line adds the record, then itself.
    const fresh = sheet.row === null;
    const key = fresh ? "\u0000new" : (sheet.row?.cells[keyAt] ?? "").trim();
    if (key === "" || (fresh && (this.edits === undefined || this.readonly))) {
      box.append(h(d, "p", { class: "v-items-note" }, fresh ? `Add the record first. Its ${name} go here after.` : `Fill in ${labelOf(rel.key).toLowerCase()} first. The ${name} go by it.`));
      return box;
    }
    // The line waiting for its record (see `first`): the record is there now.
    if (!fresh && pendingLine && pendingLine.view === this.key && pendingLine.lines === name && Date.now() - pendingLine.at < 6000) {
      const values = { ...pendingLine.values, [rel.via]: key };
      pendingLine = null;
      void kid.add(values);
    }
    /** Adds the record the form holds, then the line: the record must be there to be named. */
    const first = (values: Record<string, string>): void => {
      const record = collect();
      const named = (record[rel.key] ?? "").trim();
      const no = named === "" ? `${rel.key} is required.` : this.refused(record);
      if (no !== null) {
        this.say(`Not added: ${no} The line waits for its record.`, true);
        return;
      }
      pendingLine = { view: this.key, lines: name, values, at: Date.now() };
      // The form comes back on the record it adds: the one after the last.
      const at = this.rows.length;
      const here = formAt.get(`${this.key}|new`);
      if (here) formAt.set(`${this.key}|${at}`, here);
      this.sheet = { mode: "edit", row: { index: at, start: 0, end: 0, cells: this.p.columns.map((c) => record[c.name] ?? "") }, values: record };
      void this.add(record);
    };
    const groupAt = kid.p.columns.findIndex((c) => c.name.toLowerCase() === "group" && c.calc === undefined);
    const shown = kid.p.columns.map((_, i) => i).filter((i) => i !== via && i !== groupAt && !kid.col(i).hidden);
    const mine = kid.rows.filter((r) => (r.cells[via] ?? "").trim() === key);
    // A column of numbers is set to the right, and added up under the lines.
    const numeric = (i: number): boolean => {
      const c = kid.col(i);
      return c.type === "number" || (c.calc !== undefined && mine.length > 0 && mine.every((r) => (r.cells[i] ?? "").trim() === "" || parseDec(r.cells[i] ?? "") !== null));
    };
    const width = (i: number): string => {
      const c = kid.col(i);
      if (isBool(c)) return "56px";
      if (c.type === "rating") return "128px";
      if (c.type === "date") return "minmax(128px,1.3fr)";
      if (c.link?.peek !== undefined) return "minmax(170px,3.4fr)";
      return numeric(i) ? "minmax(72px,1fr)" : "minmax(110px,2.4fr)";
    };
    // A grip to move a line by, the fields, then what is done to the line (copy, delete).
    box.style.setProperty("--v-cols", `16px ${shown.map(width).join(" ")} 52px`);
    const head = h(d, "div", { class: "v-items-head" }, h(d, "span", {}));
    for (const i of shown) head.append(h(d, "span", { class: numeric(i) ? "is-num" : null }, labelOf(kid.col(i).name)));
    head.append(h(d, "span", {}));
    box.append(head);
    const live = formCalculator(kid.p.columns);
    const editable = this.edits !== undefined && !kid.fixed && !this.p.view.readonly;
    // The lines as they are shown, top to bottom, and the moves among them (D180): a line
    // goes before or after another one and into its group, as one step.
    const order: Row[] = [];
    const groupOf = (r: Row): string => (groupAt < 0 ? "" : (r.cells[groupAt] ?? "").trim());
    let dragged: Row | null = null;
    const move = (r: Row, to: { before?: Row; after?: Row }, group: string): void => {
      if (!editable) return;
      const set = groupAt >= 0 && group !== groupOf(r) ? ([groupAt, group] as const) : undefined;
      const from = kid.rows.indexOf(r);
      const at = to.before ? kid.rows.indexOf(to.before) : to.after ? kid.rows.indexOf(to.after) + 1 : -1;
      // The focus follows the line to where it lands.
      if (lineFocus && lineFocus.view === this.key && lineFocus.lines === name && lineFocus.row === r.index && at >= 0) lineFocus = { ...lineFocus, row: at > from ? at - 1 : at, group, at: Date.now() };
      void kid.propose("Move line", (src) => moveRecord(src, kid.p, kid.rows, r, to, set));
    };
    const draftAt = kid.rows.length;
    const line = (r: Row | null, group: string): HTMLElement => {
      const el = h(d, "div", { class: r ? "v-item" : "v-item is-new", role: "group", "aria-label": r ? `Line ${mine.indexOf(r) + 1}` : "New line" });
      const index = r ? r.index : draftAt;
      // The grip a line is dragged by (Alt and an arrow do the same from any of its fields).
      if (r && editable) {
        const grip = h(d, "span", { class: "v-grip", draggable: "true", title: "Drag to move this line (or Alt+Up, Alt+Down)", "aria-hidden": "true" }, "⋮⋮");
        grip.addEventListener("dragstart", (e) => {
          dragged = r;
          el.classList.add("is-dragging");
          const dt = (e as DragEvent).dataTransfer;
          if (dt) {
            dt.effectAllowed = "move";
            dt.setData("text/plain", String(r.index));
            dt.setDragImage(el, 12, 16);
          }
        });
        grip.addEventListener("dragend", () => {
          dragged = null;
          el.classList.remove("is-dragging");
          for (const x of Array.from(box.querySelectorAll(".is-drop"))) x.classList.remove("is-drop");
        });
        el.append(grip);
      } else el.append(h(d, "span", {}));
      // As written: a cell that follows a value (D175) is empty.
      const cells = r ? r.cells.map((_, k) => kid.written(r, k)) : kid.p.columns.map((c) => kid.defaults()[c.name] ?? "");
      const inputs = new Map<number, HTMLInputElement | HTMLSelectElement>();
      const wraps = new Map<number, HTMLElement>();
      const read = (i: number): string => {
        const input = inputs.get(i);
        if (!input || kid.col(i).calc !== undefined) return cells[i] ?? "";
        return input instanceof HTMLInputElement && input.type === "checkbox" ? kid.boolWord(input.checked) : kid.typedDate(i, input.value, cells[i] ?? "", !!r?.linked?.has(i));
      };
      // What the line works out from what is typed: calculated cells, and for a cell that
      // follows a value, that value (shown while the cell is empty) and whether it is typed over.
      const paint = (first: boolean): void => {
        if (!live) return;
        const now = kid.p.columns.map((_, k) => read(k));
        live.run(now, kid.todayDay, kid.daysOff);
        for (const k of live.cols) {
          const out = inputs.get(k);
          // As the line is drawn, a value only the engine can work out is left as it came.
          if (out && !(first && (now[k] ?? "") === "")) out.value = now[k] ?? "";
        }
        for (const k of live.follows) {
          const input = inputs.get(k);
          const wrap = wraps.get(k);
          if (!input || !wrap) continue;
          const source = live.source(k, now, kid.todayDay, kid.daysOff);
          const over = input.value.trim() !== "";
          if (input instanceof HTMLInputElement) input.placeholder = source;
          input.title = over ? `Typed here. ${kid.col(k).follows} gives ${source === "" ? "nothing" : source}.` : `From ${kid.col(k).follows}. Type a value to use another.`;
          wrap.classList.toggle("is-over", over);
          wrap.classList.toggle("is-follow", !over);
          const reset = wrap.querySelector(".v-reset") as HTMLElement | null;
          if (reset) {
            reset.hidden = !over;
            reset.title = `Back to ${source === "" ? "nothing" : source} (${kid.col(k).follows})`;
          }
        }
      };
      // A new line is written once what it must hold is there; then each field as it is left.
      const write = (i: number): void => {
        if (!editable) return;
        if (r) {
          const v = read(i);
          if (v !== (cells[i] ?? "")) void kid.commit(r, i, v, "Edit cell");
          return;
        }
        const values: Record<string, string> = { [rel.via]: key };
        if (groupAt >= 0 && group !== "") values[kid.col(groupAt).name] = group;
        for (const k of shown) if (kid.col(k).calc === undefined) values[kid.col(k).name] = read(k);
        const typedIn = shown.some((k) => kid.col(k).calc === undefined && read(k).trim() !== (kid.defaults()[kid.col(k).name] ?? ""));
        const ready = shown.every((k) => !kid.col(k).required || kid.col(k).follows !== undefined || read(k).trim() !== "");
        if (!typedIn || !ready) return;
        if (fresh) first(values);
        else void kid.add(values);
      };
      for (const [n, i] of shown.entries()) {
        const c = kid.col(i);
        const input = kid.input(i, cells[i] ?? "");
        if (!editable && c.calc === undefined) input.setAttribute("disabled", "");
        if (input instanceof HTMLInputElement && input.type !== "checkbox") {
          if (c.placeholder) input.placeholder = c.placeholder;
          else if (!r && n === 0) input.placeholder = "Add a line…";
        }
        // The empty line says what it is for, in its first field.
        if (!r && n === 0) input.setAttribute("data-empty", "Add a line…");
        inputs.set(i, input);
        input.addEventListener("input", () => paint(false));
        input.addEventListener("change", () => write(i));
        // Enter writes the line; it does not send the record the lines belong to.
        input.addEventListener("keydown", (e) => {
          const ev = e as KeyboardEvent;
          // Alt and an arrow move the line up or down, into the next group at a group's edge.
          if (r && ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown")) {
            e.preventDefault();
            const k = order.indexOf(r);
            const other = order[ev.key === "ArrowUp" ? k - 1 : k + 1];
            if (other) move(r, ev.key === "ArrowUp" ? { before: other } : { after: other }, groupOf(other));
            return;
          }
          if (ev.key !== "Enter") return;
          e.preventDefault();
          write(i);
        });
        const cell = editable && (c.type === "date" || c.type === "rating" || (c.type === "choice" && c.link?.peek !== undefined)) ? kid.dress(i, input) : input;
        // What takes the focus: the field itself, or the button of a picker that hides it.
        const target = (input.hidden ? (cell.querySelector("button") as HTMLElement | null) : null) ?? input;
        // The field the focus goes to next gets it back after the form is drawn again.
        target.addEventListener("focus", () => {
          lineFocus = { view: this.key, lines: name, row: index, col: i, group, from: input.hidden ? null : input, at: Date.now() };
        });
        if (lineFocus && lineFocus.view === this.key && lineFocus.lines === name && lineFocus.row === index && lineFocus.col === i && (r !== null || lineFocus.group === group) && Date.now() - lineFocus.at < 4000) {
          const from = lineFocus.from;
          // What was typed in it while the text was read again comes along.
          if (from && from !== input && from.isConnected === false && c.calc === undefined && !(input instanceof HTMLInputElement && input.type === "checkbox") && from.value !== (cells[i] ?? "")) {
            input.value = from.value;
            queueMicrotask(() => input.dispatchEvent(new Event("input")));
          }
          queueMicrotask(() => {
            if (target.isConnected) target.focus();
          });
        }
        const wrap = h(d, "span", { class: `v-cell${numeric(i) ? " is-num" : ""}${n === 0 ? " is-first" : ""}`, "data-label": labelOf(c.name) }, cell);
        // A cell that follows a value (D175): typed over, a button takes it back to that value.
        if (c.follows !== undefined && editable) {
          const reset = h(d, "button", { type: "button", class: "v-reset", "aria-label": "Reset", hidden: "" }, "↺");
          reset.addEventListener("click", () => {
            input.value = "";
            paint(false);
            write(i);
          });
          wrap.append(reset);
        }
        wraps.set(i, wrap);
        el.append(wrap);
      }
      paint(true);
      if (r && editable) {
        const copy = h(d, "button", { type: "button", class: "v-item-copy", "aria-label": "Duplicate this line", title: "Duplicate this line" });
        const icon = d.createElementNS("http://www.w3.org/2000/svg", "svg");
        for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: "14", height: "14", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) icon.setAttribute(k, v);
        for (const p of ["M9 9h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z", "M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"]) {
          const path = d.createElementNS("http://www.w3.org/2000/svg", "path");
          path.setAttribute("d", p);
          icon.append(path);
        }
        copy.append(icon);
        copy.addEventListener("click", () => {
          const values: Record<string, string> = {};
          kid.p.columns.forEach((c, k) => {
            if (c.calc === undefined) values[c.name] = kid.written(r, k);
          });
          void kid.add(values);
        });
        const del = h(d, "button", { type: "button", class: "v-item-del", "aria-label": "Delete this line", title: "Delete this line" }, "×");
        del.addEventListener("click", () => void kid.remove(r));
        el.append(h(d, "span", { class: "v-item-tools" }, copy, del));
      } else el.append(h(d, "span", {}));
      // Dropped on a line, the dragged one goes before it; on a group's empty line, to the group's end.
      if (editable) {
        el.addEventListener("dragover", (e) => {
          if (!dragged || dragged === r) return;
          e.preventDefault();
          el.classList.add("is-drop");
        });
        el.addEventListener("dragleave", () => el.classList.remove("is-drop"));
        el.addEventListener("drop", (e) => {
          const what = dragged;
          dragged = null;
          el.classList.remove("is-drop");
          if (!what || what === r) return;
          e.preventDefault();
          if (r) return move(what, { before: r }, group);
          const end = [...order].reverse().find((x) => groupOf(x) === group && x !== what);
          move(what, end ? { after: end } : {}, group);
        });
      }
      return el;
    };
    // Lines under their groups (a `group` column), in the order the groups first appear;
    // lines with none come first. A group named here and still empty shows too.
    const waiting = newGroups.get(`${this.key}|${name}`) ?? [];
    const groups: string[] = groupAt < 0 ? [""] : ["", ...new Set([...mine.map((r) => (r.cells[groupAt] ?? "").trim()), ...waiting].filter((g) => g !== ""))];
    for (const g of groups) {
      const rows = groupAt < 0 ? mine : mine.filter((r) => (r.cells[groupAt] ?? "").trim() === g);
      // With groups, the lines outside any show only when there are some.
      if (g === "" && groups.length > 1 && rows.length === 0) continue;
      if (g !== "") {
        // The group's name is a button: pressed, it is a field to rename the group in.
        const count = h(d, "span", { class: "v-items-count" }, records(rows.length).replace("record", "line"));
        const title = editable ? h(d, "button", { type: "button", class: "v-items-groupname", title: "Rename this group" }, g) : h(d, "span", { class: "v-items-groupname" }, g);
        title.addEventListener("click", () => {
          if (!editable) return;
          const field = h(d, "input", { type: "text", class: "v-items-newgroup is-rename", "aria-label": `Rename the group ${g}` }) as HTMLInputElement;
          field.value = g;
          const done = (): void => void (field.isConnected && field.replaceWith(title));
          field.addEventListener("keydown", (e) => {
            const key = (e as KeyboardEvent).key;
            if (key === "Escape") {
              e.stopPropagation();
              done();
              title.focus();
            }
            if (key !== "Enter") return;
            e.preventDefault();
            const to = field.value.trim();
            if (to === "" || to === g) return done();
            if (rows.length === 0) {
              newGroups.set(`${this.key}|${name}`, waiting.map((x) => (x === g ? to : x)));
              this.render();
              return;
            }
            // Every line of the group, as one step.
            void kid.propose("Rename group", (src) => rows.flatMap((r) => setCell(src, kid.p, r, groupAt, to)));
          });
          field.addEventListener("blur", done);
          title.replaceWith(field);
          field.select();
        });
        box.append(h(d, "div", { class: "v-items-group" }, title, count));
      }
      order.push(...rows);
      for (const r of rows) box.append(line(r, g));
      if (editable) box.append(line(null, g));
    }
    // The foot: how many lines, each column of numbers added up, and a new group's name.
    // A value looked up as it is (`price = product.price`) is not a sum to show.
    const foot = h(d, "div", { class: "v-items-foot" }, h(d, "span", {}));
    for (const [n, i] of shown.entries()) {
      let sum: Dec | null = null;
      if (numeric(i) && !/^\s*[\w-]+\.[\w-]+\s*$/.test(kid.col(i).calc ?? kid.col(i).follows ?? "")) {
        sum = { m: 0n, s: 0 };
        for (const r of mine) {
          const v = parseDec(r.cells[i] ?? "");
          if (v && sum) sum = arith("+", sum, v);
        }
      }
      foot.append(h(d, "span", { class: numeric(i) ? "is-num" : null, "data-label": sum ? labelOf(kid.col(i).name) : null }, sum ? decText(sum) : n === 0 ? records(mine.length).replace("record", "line") : ""));
    }
    foot.append(h(d, "span", {}));
    box.append(foot);
    if (groupAt >= 0 && editable) {
      // A quiet button until it is wanted: then a field for the group's name.
      const start = h(d, "button", { type: "button", class: "v-items-addgroup" }, "+ New group");
      start.addEventListener("click", () => {
        const add = h(d, "input", { type: "text", class: "v-items-newgroup", "aria-label": "New group of lines", placeholder: "Name the group, then Enter" }) as HTMLInputElement;
        add.addEventListener("keydown", (e) => {
          const key = (e as KeyboardEvent).key;
          if (key === "Escape") {
            e.stopPropagation();
            add.replaceWith(start);
            start.focus();
            return;
          }
          if (key !== "Enter") return;
          e.preventDefault();
          const g = add.value.trim();
          if (g === "" || groups.includes(g)) return;
          newGroups.set(`${this.key}|${name}`, [...waiting, g]);
          this.render();
        });
        add.addEventListener("blur", () => {
          if (add.value.trim() === "" && add.isConnected) add.replaceWith(start);
        });
        start.replaceWith(add);
        add.focus();
      });
      box.append(start);
    }
    return box;
  }

  /**
   * A picker for a column that picks from another table (D173): a field that opens a list of
   * that table's records, each a row with its other fields (a colour, what is in stock, a
   * price), under their groups where the table has a `group` column, found by typing any of
   * it. `input` stays the one that holds the value.
   */
  picker(i: number, input: HTMLInputElement | HTMLSelectElement, fire: () => void): HTMLElement {
    const d = this.doc;
    const col = this.col(i);
    const link = col.link as NonNullable<Column["link"]>;
    const peek = link.peek as NonNullable<NonNullable<Column["link"]>["peek"]>;
    const keys = link.at.map(([v]) => v).slice(0, peek.records.length);
    // The column the values come from: the one that holds each record's value.
    const keyAt = Math.max(0, peek.columns.findIndex((_, c) => keys.every((v, k) => (peek.records[k]?.[c] ?? "").trim() === v)));
    const groupAt = peek.columns.findIndex((n) => n.toLowerCase() === "group");
    // Its other fields, where any record has one: at most four.
    const extra = peek.columns.map((_, c) => c).filter((c) => c !== keyAt && c !== groupAt && peek.records.some((r) => (r[c] ?? "").trim() !== "")).slice(0, 4);
    const isNum = (c: number): boolean => peek.records.every((r) => (r[c] ?? "").trim() === "" || parseDec(r[c] ?? "") !== null);
    const value = h(d, "span", { class: "v-pick-value" });
    const more = h(d, "span", { class: "v-pick-more" });
    const button = h(d, "button", { type: "button", class: "v-pick-btn", role: "combobox", "aria-label": col.name, "aria-haspopup": "listbox", "aria-expanded": "false" }, value, more, h(d, "span", { class: "v-pick-arrow", "aria-hidden": "true" }, "▾"));
    const paint = (): void => {
      const v = input.value.trim();
      const record = peek.records[keys.indexOf(v)];
      value.textContent = v === "" ? (input.getAttribute("data-empty") ?? col.placeholder ?? "Choose…") : v;
      value.classList.toggle("is-empty", v === "");
      more.textContent = record ? extra.slice(0, 2).map((c) => (record[c] ?? "").trim()).filter(Boolean).join(" · ") : "";
    };
    const set = (v: string): void => {
      if (input instanceof HTMLSelectElement && v !== "" && !Array.from(input.options).some((o) => o.value === v)) input.append(h(d, "option", { value: v }, v));
      input.value = v;
      fire();
    };
    input.addEventListener("input", paint);
    paint();
    input.hidden = true;
    input.removeAttribute("aria-label");
    input.removeAttribute("list");
    input.setAttribute("aria-hidden", "true");
    const wrap = h(d, "span", { class: "v-control v-pick" }, input, button);
    let pop: HTMLElement | null = null;
    const close = (focus: boolean): void => {
      if (!pop) return;
      pop.remove();
      pop = null;
      button.setAttribute("aria-expanded", "false");
      d.removeEventListener("mousedown", outside, true);
      if (focus) button.focus();
    };
    const outside = (e: Event): void => {
      if (!wrap.contains(e.target as Node)) close(false);
    };
    const open = (): void => {
      if (pop) return close(true);
      const search = h(d, "input", { type: "text", class: "v-pick-search", "aria-label": `Search ${sourceLabel(link.source)}`, placeholder: `Search ${sourceLabel(link.source)}…`, autocomplete: "off" }) as HTMLInputElement;
      const list = h(d, "div", { class: "v-pick-list", role: "listbox", "aria-label": col.name });
      const cols = `minmax(120px,2fr) ${extra.map((c) => (isNum(c) ? "minmax(56px,max-content)" : "minmax(70px,1fr)")).join(" ")}`;
      const head = h(d, "div", { class: "v-pick-head" }, h(d, "span", {}, labelOf(peek.columns[keyAt] ?? "")), ...extra.map((c) => h(d, "span", { class: isNum(c) ? "is-num" : null }, labelOf(peek.columns[c] ?? ""))));
      const panel = h(d, "div", { class: "v-pick-pop" }, search, extra.length ? head : null, list);
      panel.style.setProperty("--v-pcols", cols);
      let at = 0;
      let options: HTMLElement[] = [];
      const mark = (): void => {
        for (const [k, o] of options.entries()) o.classList.toggle("is-at", k === at);
        const o = options[at];
        // In view, without moving the page.
        if (o && typeof o.scrollIntoView === "function") o.scrollIntoView({ block: "nearest" });
      };
      const fill = (): void => {
        const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
        const hits = peek.records.map((r, k) => ({ r, v: keys[k] ?? "" })).filter(({ r }) => words.every((w) => r.some((cell) => cell.toLowerCase().includes(w))));
        const groups = groupAt < 0 ? [""] : [...new Set(hits.map(({ r }) => (r[groupAt] ?? "").trim()))];
        options = [];
        const out: HTMLElement[] = [];
        // A choice can be taken back, unless one is required.
        if (!col.required && words.length === 0 && input.value !== "") {
          const none = h(d, "div", { class: "v-pick-opt is-none", role: "option", "data-value": "" }, h(d, "span", {}, "None"));
          options.push(none);
          out.push(none);
        }
        for (const g of groups) {
          const rows = groupAt < 0 ? hits : hits.filter(({ r }) => (r[groupAt] ?? "").trim() === g);
          if (g !== "") out.push(h(d, "div", { class: "v-pick-group" }, g, h(d, "span", {}, String(rows.length))));
          for (const { r, v } of rows) {
            const o = h(d, "div", { class: "v-pick-opt", role: "option", "data-value": v, "aria-selected": String(v === input.value) }, h(d, "span", { class: "v-pick-key" }, v), ...extra.map((c) => h(d, "span", { class: isNum(c) ? "is-num" : null }, (r[c] ?? "").trim())));
            options.push(o);
            out.push(o);
          }
        }
        if (hits.length === 0) out.push(h(d, "div", { class: "v-pick-empty" }, "Nothing matches."));
        list.replaceChildren(...out);
        at = Math.max(0, options.findIndex((o) => o.getAttribute("aria-selected") === "true"));
        mark();
      };
      const take = (o: HTMLElement | undefined): void => {
        if (!o) return;
        close(true);
        set(o.getAttribute("data-value") ?? "");
      };
      list.addEventListener("mousedown", (e) => e.preventDefault());
      list.addEventListener("click", (e) => take(((e.target as Element).closest(".v-pick-opt") as HTMLElement | null) ?? undefined));
      search.addEventListener("input", fill);
      search.addEventListener("keydown", (e) => {
        const key = (e as KeyboardEvent).key;
        if (key === "ArrowDown" || key === "ArrowUp") {
          e.preventDefault();
          at = Math.min(options.length - 1, Math.max(0, at + (key === "ArrowDown" ? 1 : -1)));
          mark();
        } else if (key === "Enter") {
          e.preventDefault();
          take(options[at]);
        } else if (key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close(true);
        }
      });
      pop = panel;
      wrap.append(panel);
      button.setAttribute("aria-expanded", "true");
      fill();
      d.addEventListener("mousedown", outside, true);
      search.focus();
    };
    button.addEventListener("click", open);
    // Typing on the closed field opens the list with what was typed.
    button.addEventListener("keydown", (e) => {
      const key = (e as KeyboardEvent).key;
      if (pop || (key !== "ArrowDown" && key.length !== 1) || (e as KeyboardEvent).ctrlKey || (e as KeyboardEvent).metaKey || key === " ") return;
      e.preventDefault();
      open();
      const search = wrap.querySelector(".v-pick-search") as HTMLInputElement | null;
      if (search && key.length === 1) {
        search.value = key;
        search.dispatchEvent(new Event("input"));
      }
    });
    return wrap;
  }

  /**
   * The control a form shows for `input` (D171): a few choices as buttons side by side, a
   * rating as stars, a date with a calendar. The input stays the one that holds the value.
   */
  dress(i: number, input: HTMLInputElement | HTMLSelectElement): HTMLElement {
    const d = this.doc;
    const col = this.col(i);
    // As a person's own change: the form reads `input`, a line of records writes on `change`.
    const fire = (): void => {
      input.dispatchEvent(new Event("input"));
      input.dispatchEvent(new Event("change"));
    };
    const stars = col.type === "rating";
    // A signature (D258): a pad to sign on, as the sketch block's signature line.
    if (col.type === "signature") {
      const pad = signPad(d, input.value, col.name, (c) => {
        if (!("value" in c)) return;
        input.value = c.value;
        fire();
      });
      pad.append(input);
      return pad;
    }
    if (col.type === "choice" && col.link?.peek && !input.hasAttribute("readonly")) return this.picker(i, input, fire);
    if (input instanceof HTMLSelectElement && (stars || (col.type === "choice" && !col.link && segmentable(col.choices ?? [])))) {
      const values = stars ? Array.from({ length: col.max ?? 5 }, (_, k) => String(k + 1)) : (col.choices ?? []);
      const group = h(d, "span", { class: stars ? "v-rate" : "v-seg", role: "radiogroup", "aria-label": col.name });
      const buttons = values.map((v) => {
        const b = h(d, "button", { type: "button", role: "radio", "data-value": v, "aria-label": stars ? `${v} of ${values.length}` : null }, stars ? "★" : v);
        b.addEventListener("click", () => {
          // Clicked again, a choice is taken back (a rating goes to none), unless one is required.
          input.value = input.value !== v ? v : stars ? "0" : col.required ? v : "";
          fire();
        });
        return b;
      });
      const paint = (): void => {
        const n = Number(input.value);
        for (const [k, b] of buttons.entries()) {
          b.classList.toggle("is-on", stars ? k < n : values[k] === input.value);
          b.setAttribute("aria-checked", String(stars ? k + 1 === n : values[k] === input.value));
        }
      };
      input.addEventListener("input", paint);
      paint();
      input.hidden = true;
      input.removeAttribute("aria-label");
      input.setAttribute("aria-hidden", "true");
      group.append(...buttons);
      return h(d, "span", { class: "v-control" }, input, group);
    }
    if (input instanceof HTMLInputElement && col.type === "date" && !input.readOnly) {
      const open = h(d, "button", { type: "button", class: "v-cal", "aria-label": "Calendar", title: "Pick from a calendar" });
      const icon = d.createElementNS("http://www.w3.org/2000/svg", "svg");
      for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: "15", height: "15", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) icon.setAttribute(k, v);
      for (const p of ["M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z", "M3 10h18", "M8 3v4", "M16 3v4"]) {
        const path = d.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", p);
        icon.append(path);
      }
      open.append(icon);
      // The system's own calendar, made when asked for and gone when it closes.
      open.addEventListener("click", () => {
        const pick = h(d, "input", { type: "date", class: "v-cal-native", tabindex: "-1", "aria-hidden": "true" }) as HTMLInputElement;
        const iso = this.typedDate(i, input.value, "");
        if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) pick.value = iso;
        pick.addEventListener("change", () => {
          if (pick.value) {
            input.value = pick.value;
            fire();
          }
          pick.remove();
        });
        pick.addEventListener("blur", () => pick.remove());
        open.after(pick);
        try {
          pick.showPicker();
        } catch {
          pick.focus();
        }
      });
      return h(d, "span", { class: "v-control v-datebox" }, input, open);
    }
    return input;
  }

  /** The values a text column holds more than once (at most 200), most used first: what typing completes from. */
  repeated(i: number): string[] {
    const counts = new Map<string, number>();
    for (const r of this.rows) {
      const v = (r.cells[i] ?? "").trim();
      if (v !== "" && v.length <= 80) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return [...counts].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 200).map(([v]) => v);
  }

  /** The distinct values of column `i` with how many records hold each, in the column's order; `""` is an empty cell. */
  distinct(i: number): [string, number][] {
    const counts = new Map<string, number>();
    for (const r of this.rows) {
      const v = (r.cells[i] ?? "").trim();
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const col = this.col(i);
    return [...counts].sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : order(col, a[0], b[0])));
  }

  /** The values the column's menu has ticked (D154), or null when it does not filter. */
  picked(i: number): Set<string> | null {
    const name = this.col(i).name;
    const chip = this.st.chips.find((c) => c.auto === name);
    if (chip) return new Set(chip.values ?? []);
    // A filter written in the view's line as `COLUMN = a | b` ticks the same boxes.
    const written = this.st.chips.find((c) => "col" in c.test && c.test.col === name && c.test.op === "=");
    return written && "col" in written.test ? new Set(written.test.values ?? []) : null;
  }

  /** Shows only the records whose column `i` holds one of `values` (`""`: an empty cell); null clears it. */
  pick(i: number, values: ReadonlySet<string> | null): void {
    const name = this.col(i).name;
    const others = this.st.chips.filter((c) => c.auto !== name && !("col" in c.test && c.test.col === name && c.test.op === "="));
    const all = this.distinct(i);
    if (values === null || values.size === 0 || values.size === all.length) {
      this.set({ chips: others, page: 0 });
      return;
    }
    const filled = [...values].filter((v) => v !== "");
    const eq = filled.length > 0 ? `${word(name)} = ${filled.map(word).join(" | ")}` : "";
    // An empty cell is `not COLUMN`; with values beside it, either passes.
    const text = values.has("") ? (eq ? `${eq} or not ${word(name)}` : `not ${word(name)}`) : eq;
    const is: Test = { col: name, op: "=", values: filled };
    const blank: Test = { not: { col: name } };
    const test: Test = values.has("") ? (filled.length > 0 ? { or: [is, blank] } : blank) : is;
    this.set({ chips: [...others, { text, test, auto: name, values: [...values] }], page: 0 });
  }

  /** A column's menu (D154): sort, and tick the values to show. Drawn under its header. */
  /**
   * A card with the record a looked-up value names (D162), under the arrow that asked for it:
   * for a table of a database, where there is no line of text to go to. One at a time; closed
   * by Escape, by a click elsewhere, by its own button, and by anything that draws the view again.
   */
  peekCard(anchor: HTMLElement, value: string, from: string, columns: readonly string[], cells: readonly string[]): void {
    const d = this.doc;
    this.el.querySelector(".v-peek")?.remove();
    const close = (focus: boolean): void => {
      d.removeEventListener("pointerdown", away, true);
      box.remove();
      if (focus && anchor.isConnected) anchor.focus();
    };
    const away = (e: Event): void => {
      if (!box.isConnected) return void d.removeEventListener("pointerdown", away, true);
      if (!(e.target as Element | null)?.closest?.(".v-peek")) close(false);
    };
    const x = h(d, "button", { type: "button", class: "v-peek-x", "aria-label": "Close" }, "×");
    x.addEventListener("click", () => close(true));
    const list = h(d, "dl", { class: "v-peek-cells" });
    columns.forEach((name, i) => {
      const text = cells[i] ?? "";
      list.append(h(d, "dt", {}, name), h(d, "dd", { class: text === "" ? "v-menu-empty" : null }, text === "" ? "(empty)" : text));
    });
    const box = h(d, "div", { class: "v-peek", role: "dialog", "aria-label": `${value}, a record of ${from}`, tabindex: "-1" }, h(d, "div", { class: "v-peek-head" }, h(d, "strong", {}, value), h(d, "span", { class: "v-peek-from" }, from), x), list);
    box.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") close(true);
    });
    for (const type of ["click", "pointerdown"]) box.addEventListener(type, (e) => e.stopPropagation());
    this.el.append(box);
    const host = this.el.getBoundingClientRect();
    const at = anchor.getBoundingClientRect();
    box.style.left = `${Math.max(0, Math.min(at.left - host.left, host.width - 280))}px`;
    box.style.top = `${at.bottom - host.top + 4}px`;
    d.addEventListener("pointerdown", away, true);
    box.focus();
  }

  columnMenu(i: number, anchor: HTMLElement): HTMLElement {
    const d = this.doc;
    const col = this.col(i);
    const close = (): void => {
      this.menu = null;
      this.render();
    };
    const box = h(d, "div", { class: "v-menu", role: "dialog", "aria-label": `Column ${col.name}: order and values to show` });
    const sortBtn = (label: string, dir: "asc" | "desc"): HTMLElement => {
      const cur = this.st.sort.find(([n]) => n === col.name);
      const b = h(d, "button", { type: "button", class: "v-menu-item", "aria-pressed": String(cur?.[1] === dir) }, label);
      b.addEventListener("click", () => {
        this.menu = null;
        this.set({ sort: cur?.[1] === dir ? [] : [[col.name, dir]] });
      });
      return b;
    };
    const num = col.type === "number" || col.type === "rating" || col.type === "date";
    box.append(sortBtn(num ? "Sort lowest first" : "Sort A to Z", "asc"), sortBtn(num ? "Sort highest first" : "Sort Z to A", "desc"));
    const all = this.distinct(i);
    const now = this.picked(i) ?? new Set(all.map(([v]) => v));
    const list = h(d, "div", { class: "v-menu-values", role: "group", "aria-label": "Values to show" });
    const boxes: [string, HTMLInputElement, HTMLElement][] = [];
    for (const [v, n] of all.slice(0, 500)) {
      const cb = h(d, "input", { type: "checkbox" }) as HTMLInputElement;
      cb.checked = now.has(v);
      const row = h(d, "label", { class: "v-menu-value" }, cb, h(d, "span", { class: v === "" ? "v-menu-empty" : null }, v === "" ? "(empty)" : v), h(d, "span", { class: "v-count" }, String(n)));
      boxes.push([v, cb, row]);
      list.append(row);
    }
    if (all.length > 8) {
      const find = h(d, "input", { type: "search", class: "v-menu-find", placeholder: `Find in ${col.name}`, "aria-label": `Find a value of ${col.name}` }) as HTMLInputElement;
      find.addEventListener("input", () => {
        const q = find.value.trim().toLowerCase();
        for (const [v, , row] of boxes) row.hidden = q !== "" && !v.toLowerCase().includes(q);
      });
      // Enter keeps what the search found.
      find.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || find.value.trim() === "") return;
        e.preventDefault();
        for (const [, cb, row] of boxes) cb.checked = !row.hidden;
        apply.click();
      });
      box.append(find);
    }
    const allBtn = h(d, "button", { type: "button", class: "v-btn" }, "All");
    allBtn.addEventListener("click", () => boxes.forEach(([, cb, row]) => void (cb.checked = !row.hidden)));
    const noneBtn = h(d, "button", { type: "button", class: "v-btn" }, "None");
    noneBtn.addEventListener("click", () => boxes.forEach(([, cb]) => void (cb.checked = false)));
    const apply = h(d, "button", { type: "button", class: "v-btn v-primary" }, "Show");
    apply.addEventListener("click", () => {
      this.menu = null;
      this.pick(i, new Set(boxes.filter(([, cb]) => cb.checked).map(([v]) => v)));
    });
    box.append(list, h(d, "div", { class: "v-menu-actions" }, allBtn, noneBtn, h(d, "span", { class: "v-spacer" }), apply));
    if (all.length > 500) box.append(h(d, "p", { class: "v-hint" }, `The first 500 of ${all.length} values. Use Filter for the rest.`));
    box.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
        (this.el.querySelector(`th[data-col="${i}"] .v-col-menu`) as HTMLElement | null)?.focus();
      }
    });
    box.addEventListener("click", (e) => e.stopPropagation());
    // Under its header, kept inside the view.
    const host = this.el.getBoundingClientRect();
    const at = anchor.getBoundingClientRect();
    box.style.left = `${Math.max(0, Math.min(at.left - host.left, host.width - 260))}px`;
    box.style.top = `${at.bottom - host.top + 2}px`;
    return box;
  }

  /** The reader's date as a day number (D119, D120). */
  get todayDay(): number {
    return Math.floor(localToday().key / 86400000);
  }

  /** The document's days off as day numbers, sorted (D119). */
  get daysOff(): number[] {
    return (this.p.holidays ?? []).map((v) => parseDate(v)).filter((v) => v !== null).map((v) => Math.floor(v.key / 86400000)).sort((a, b) => a - b);
  }

  /** What a date cell's typed text stands for (`+2d` from its own date, `fri`), else the text. */
  typedDate(i: number, value: string, current: string, linked = false): string {
    if (this.col(i).type !== "date") return value;
    // A link (D225) is kept as written: `&+2d` always; `+4wd` where the cell was a link, or in
    // a date column with one before it to count from (an end after its start). In a first
    // date column it moves the cell's own date, as D119 had it.
    const link = parseLink(value);
    if (link && (link.after || linked || this.dateBefore(i) >= 0)) return value.trim();
    return readDateInput(value, current, localToday(), this.daysOff) ?? value;
  }

  /** The text a bool cell becomes when toggled, in the spelling the cell already uses. */
  toggled(value: string): string {
    const pairs: Record<string, string> = { yes: "no", no: "yes", true: "false", false: "true", y: "n", n: "y", x: "", "1": "0", "0": "1" };
    const v = value.trim();
    const lower = v.toLowerCase();
    if (lower in pairs) {
      const out = pairs[lower] as string;
      return v === v.toUpperCase() && v !== v.toLowerCase() ? out.toUpperCase() : v[0] === v[0]?.toUpperCase() && v.length > 1 ? out.charAt(0).toUpperCase() + out.slice(1) : out;
    }
    return v === "" ? this.boolWord(true) : "yes";
  }

  /** The yes word most cells of bool columns use. */
  boolWord(on: boolean): string {
    for (const r of this.rows) {
      for (const [i, c] of this.p.columns.entries()) {
        if (!isBool(c)) continue;
        const v = (r.cells[i] ?? "").trim().toLowerCase();
        if (v === "true" || v === "false") return on ? "true" : "false";
        if (v === "x") return on ? "x" : "";
      }
    }
    return on ? "yes" : "no";
  }

  // ---------------------------------------------------------------- table

  drawTable(rows: Row[]): void {
    const d = this.doc;
    const { page, pager } = this.paged(rows, this.st.pageSize);
    // A still copy (an exported or printed page) has every row: nothing scrolls on paper.
    const virtual = page.length > VIRTUAL_FROM && !this.el.closest("[data-self-static]");
    const scroll = h(d, "div", { class: `v-scroll${virtual ? " is-virtual" : ""}` });
    const table = h(d, "table", { class: "v-table", role: "grid", "aria-rowcount": page.length + 1, "aria-label": this.p.view.title ?? this.p.source.name ?? "Records" });
    const headRow = h(d, "tr", { role: "row" });
    for (const i of this.shown) {
      const col = this.col(i);
      const sorted = this.st.sort.find(([n]) => n === col.name);
      // The column's menu (D154): sort, and tick the values to show. Marked when it filters.
      const filtered = this.picked(i) !== null;
      const menu = h(d, "button", { type: "button", class: `v-col-menu${filtered ? " is-on" : ""}`, "aria-label": `Menu of column ${col.name}${filtered ? " (showing some of its values)" : ""}`, "aria-haspopup": "dialog", "aria-expanded": String(this.menu === i), title: filtered ? "Filtered: choose the values to show" : "Sort, and choose the values to show" }, filtered ? "▼" : "▾");
      menu.addEventListener("click", (e) => {
        e.stopPropagation();
        this.menu = this.menu === i ? null : i;
        this.render();
        (this.el.querySelector(".v-menu input, .v-menu button") as HTMLElement | null)?.focus();
      });
      menu.addEventListener("keydown", (e) => e.stopPropagation());
      const th = h(
        d,
        "th",
        { role: "columnheader", class: col.type === "number" ? "v-num" : null, tabindex: 0, "data-col": i, "aria-sort": sorted ? (sorted[1] === "asc" ? "ascending" : "descending") : "none", title: `${col.name} (${col.type}${col.required ? ", required" : ""}${col.unique ? ", unique" : ""}); click to sort` },
        col.name,
        col.required ? h(d, "span", { class: "v-req", "aria-hidden": "true", title: "Required" }, "*") : null,
        sorted ? h(d, "span", { class: "v-arrow", "aria-hidden": "true" }, sorted[1] === "asc" ? "↑" : "↓") : null,
        this.el.closest("[data-self-static]") ? null : menu,
      );
      const toggle = (e: Event) => {
        const add = (e as MouseEvent).shiftKey;
        const cur = this.st.sort.find(([n]) => n === col.name);
        const others = add ? this.st.sort.filter(([n]) => n !== col.name) : [];
        const next: [string, "asc" | "desc"][] = !cur ? [...others, [col.name, "asc"]] : cur[1] === "asc" ? [...others, [col.name, "desc"]] : others;
        this.set({ sort: next });
      };
      th.addEventListener("click", toggle);
      th.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle(e);
        }
      });
      headRow.append(th);
    }
    if (this.runs.length) headRow.append(h(d, "th", { class: "v-runs-head", "aria-label": "Buttons" }));
    if (this.canAdd) headRow.append(h(d, "th", { class: "v-act", "aria-label": "Actions" }));
    const thead = h(d, "thead", {}, headRow);
    const tbody = h(d, "tbody");
    table.append(thead, tbody);
    if (this.p.view.totals.length > 0) table.append(h(d, "tfoot", {}, this.totalsRow(rows)));
    scroll.append(table);
    this.body.append(scroll);
    if (page.length === 0) this.body.append(h(d, "div", { class: "v-empty" }, rows.length === 0 && this.rows.length > 0 ? "No records match" : "No records"));
    this.scroller = scroll;
    const group = this.p.view.group === null ? -1 : this.table.index(this.p.view.group);
    // Rows are not redrawn under an open cell editor (a scroll while typing keeps it).
    const draw = () => {
      if (!this.editing) this.drawRows(tbody, page, virtual, group);
    };
    draw();
    scroll.addEventListener("scroll", () => void (this.lastScroll = scroll.scrollTop), { passive: true });
    if (virtual) {
      let queued = false;
      scroll.addEventListener("scroll", () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
          queued = false;
          draw();
        });
      });
    }
    scroll.addEventListener("keydown", (e) => this.gridKey(e as KeyboardEvent, page, tbody, draw));
    scroll.addEventListener("focusin", (e) => {
      const td = (e.target as Element).closest?.("td[data-row]");
      if (td) this.focus = { row: Number(td.getAttribute("data-row")), col: Number(td.getAttribute("data-col")) };
    });
    if (this.pendingScroll) {
      scroll.scrollTop = this.pendingScroll;
      this.lastScroll = scroll.scrollTop;
      this.pendingScroll = 0;
      draw();
    }
    this.foot(rows, pager, false);
  }

  /** The table's totals under their columns; a count goes under the first. */
  totalsRow(rows: Row[]): HTMLElement {
    const d = this.doc;
    const totals = this.p.view.totals;
    const tr = h(d, "tr");
    this.shown.forEach((i, k) => {
      const col = this.col(i);
      const parts: string[] = [];
      if (k === 0) for (const [agg, c] of totals) if (c === null) parts.push(total(rows, this.table, agg, null) ?? "");
      for (const [agg, c] of totals) {
        if (c !== null && this.table.index(c) === i) {
          const t = total(rows, this.table, agg, c);
          const v = t === null ? null : this.sayTotal(agg, c, t);
          // A plain view's sums are bare figures, like an invoice's.
          if (v !== null) parts.push(this.p.view.plain && agg === "sum" ? v : `${agg} ${v}`);
        }
      }
      if (k === 0 && parts.length === 0 && this.p.view.plain) parts.push("Total");
      tr.append(h(d, "td", { class: col.type === "number" ? "v-num" : null }, parts.join(" · ")));
    });
    if (this.runs.length) tr.append(h(d, "td"));
    if (this.canAdd) tr.append(h(d, "td"));
    return tr;
  }

  drawRows(tbody: HTMLElement, rows: Row[], virtual: boolean, group: number): void {
    const d = this.doc;
    const cols = this.shown.length + (this.runs.length ? 1 : 0) + (this.canAdd ? 1 : 0);
    if (virtual && this.scroller) {
      this.drawWindow(tbody, rows, cols);
      this.refocus(tbody);
      return;
    }
    const out: Node[] = [];
    if (group >= 0 && !virtual) {
      // Groups follow the choice order, then first appearance (D82).
      for (const g of groupRows(rows, this.col(group), group, false)) {
        // A group is a collection of line items: its count, its subtotals, and + to add one to it.
        const sums = this.p.view.totals
          .filter(([agg, c]) => c !== null && agg !== "count")
          .map(([agg, c]) => {
            const v = total(g.rows, this.table, agg, c);
            return v === null ? "" : `${totalHeading(agg, this.totalName(c))} ${this.sayTotal(agg, c, v)}`;
          })
          .filter(Boolean);
        const th = h(d, "th", { colspan: cols }, h(d, "span", { class: "v-group-name" }, g.value ? this.cellText(group, g.value) : "(none)"), h(d, "span", { class: "v-group-meta" }, [String(g.rows.length), ...sums].join(" · ")));
        if (this.canAdd) {
          const add = h(d, "button", { type: "button", class: "v-group-add", "aria-label": `Add to ${g.value || "(none)"}`, title: `Add to ${g.value || "(none)"}` }, "+ Add");
          const name = this.col(group).name;
          add.addEventListener("click", () => this.openSheet("add", null, { [name]: g.value ?? "" }));
          th.append(add);
        }
        out.push(h(d, "tr", { class: "v-group" }, th));
        for (const r of g.rows) out.push(this.rowEl(r, rows.indexOf(r)));
      }
    } else {
      for (let k = 0; k < rows.length; k++) out.push(this.rowEl(rows[k] as Row, k));
    }
    tbody.replaceChildren(...out);
    this.refocus(tbody);
  }

  /**
   * Virtual rows (v1.5 X3): only the rows near the viewport are in the DOM, between two spacer
   * rows. Rows still in range are kept (only the ones scrolled in are built), nothing is done
   * while the range is the same, and after the first draw the columns keep their widths
   * (fixed layout), so a scroll frame lays out a few new rows instead of the whole table.
   */
  drawWindow(tbody: HTMLElement, rows: Row[], cols: number): void {
    const s = this.scroller as HTMLElement;
    const top = s.scrollTop;
    const height = s.clientHeight || 600;
    const first = Math.max(0, Math.floor(top / ROW_HEIGHT) - OVERSCAN);
    const last = Math.min(rows.length, Math.ceil((top + height) / ROW_HEIGHT) + OVERSCAN);
    const w = this.windowOf(tbody, cols);
    if (w.first === first && w.last === last && w.rows === rows) return;
    // Keep the rows that stay in range; drop the others.
    const kept = new Map<number, HTMLElement>();
    if (w.rows === rows) {
      for (const [k, tr] of w.drawn) {
        if (k >= first && k < last) kept.set(k, tr);
        else tr.remove();
      }
    } else {
      for (const tr of w.drawn.values()) tr.remove();
    }
    const drawn = new Map<number, HTMLElement>();
    let before: Node = w.bottom;
    // Build from the end so each new row goes in front of the next one in the DOM.
    for (let k = last - 1; k >= first; k--) {
      let tr = kept.get(k);
      if (!tr) {
        tr = this.rowEl(rows[k] as Row, k);
        tbody.insertBefore(tr, before);
      }
      drawn.set(k, tr);
      before = tr;
    }
    w.top.style.height = `${first * ROW_HEIGHT}px`;
    w.top.hidden = first === 0;
    w.bottom.style.height = `${(rows.length - last) * ROW_HEIGHT}px`;
    w.bottom.hidden = last >= rows.length;
    w.first = first;
    w.last = last;
    w.rows = rows;
    w.drawn = drawn;
    this.freezeColumns(tbody);
  }

  windows = new WeakMap<HTMLElement, { top: HTMLElement; bottom: HTMLElement; first: number; last: number; rows: Row[] | null; drawn: Map<number, HTMLElement> }>();

  windowOf(tbody: HTMLElement, cols: number): { top: HTMLElement; bottom: HTMLElement; first: number; last: number; rows: Row[] | null; drawn: Map<number, HTMLElement> } {
    let w = this.windows.get(tbody);
    if (!w) {
      const d = this.doc;
      const spacer = () => h(d, "tr", { "aria-hidden": "true", class: "v-spacer-row" }, h(d, "td", { colspan: cols, style: "padding:0;border:0;height:auto" }));
      w = { top: spacer(), bottom: spacer(), first: -1, last: -1, rows: null, drawn: new Map() };
      tbody.replaceChildren(w.top, w.bottom);
      this.windows.set(tbody, w);
    }
    return w;
  }

  /** Once rows are drawn, the header cells keep the widths the browser gave them. */
  freezeColumns(tbody: HTMLElement): void {
    const table = tbody.closest("table");
    if (!table || table.classList.contains("v-fixed")) return;
    const ths = Array.from(table.querySelectorAll("thead th")) as HTMLElement[];
    const widths = ths.map((th) => th.getBoundingClientRect().width);
    if (widths.some((x) => !(x > 0))) return; // not laid out yet (hidden)
    const group = this.doc.createElement("colgroup");
    for (const width of widths) {
      const col = this.doc.createElement("col");
      col.style.width = `${Math.ceil(width)}px`;
      group.append(col);
    }
    table.prepend(group);
    table.classList.add("v-fixed");
  }

  /** After a redraw caused by an edit, the cell that had the focus gets it back. */
  refocus(root: ParentNode): void {
    const f = this.focus;
    if (!f || !this.restoreFocus) return;
    // A timeline bar (`col` -1) keeps the focus too, so the arrow keys go on moving it.
    const target = root.querySelector(f.col < 0 ? `[data-bar="${f.row}"]` : `[data-row="${f.row}"][data-col="${f.col}"], .v-card[data-row="${f.row}"]`) as HTMLElement | null;
    if (!target) return;
    this.restoreFocus = false;
    target.tabIndex = 0;
    target.focus({ preventScroll: true });
  }

  restoreFocus = false;
  focusUntil = 0;
  lastFocusEl: HTMLElement | null = null;
  watched = new WeakSet<Element>();
  /** This view wrote to the text and the page has not drawn it again yet: its places in the text are behind. */
  behind = false;
  behindAt = 0;

  /**
   * A key pressed on a record while this view is behind (just after a move, before the page
   * draws the view again) is not lost and not acted on from old places: it is kept, and the
   * view drawn next plays it on the record that has the focus there. True when it was kept.
   */
  later(k: KeyboardEvent, r: Row, col: number): boolean {
    // (A drawing that never comes must not hold the keys: after a moment they act as before.)
    if (!this.behind || Date.now() - this.behindAt > 2500) return false;
    k.preventDefault();
    replay.set(this.key, { key: k.key, alt: k.altKey, shift: k.shiftKey, at: Date.now() });
    // The view drawn next gives the focus to this record: where the move under way puts it,
    // when it is the record being moved, else where it is.
    if (this.movedRow !== r || !this.focus) this.focus = { row: r.index, col };
    this.restoreFocus = true;
    this.focusUntil = Date.now() + 4000;
    this.save();
    return true;
  }
  /** The record whose line a move under way puts elsewhere in the text (its place is in `focus`). */
  movedRow: Row | null = null;

  /**
   * What is under a point of the screen, inside this view. A view in a shadow root (a page
   * shown inside another, as on Home) asks that root: the document would answer with the
   * root's host, and a dragged card would find no column to land on.
   */
  /** What has the focus, as this view's own root sees it (in a shadow root, not its host). */
  active(): Element | null {
    const root = this.el.getRootNode() as Partial<Document | ShadowRoot>;
    return root.activeElement ?? this.doc.activeElement ?? null;
  }

  hitAt(x: number, y: number): Element | null {
    const root = this.el.getRootNode() as Partial<Document | ShadowRoot>;
    return root.elementFromPoint?.(x, y) ?? this.doc.elementFromPoint?.(x, y) ?? null;
  }

  /** Plays the key kept by `later`, on the record that has the focus now. */
  play(): void {
    const kept = replay.get(this.key);
    // Only the view on the page plays it: a parked copy of an older drawing (drawn again off
    // the page) must not take the key away from it.
    if (!kept || !this.el.isConnected) return;
    replay.delete(this.key);
    if (Date.now() - kept.at > 3000) return;
    let on = this.active();
    if (!on || !this.el.contains(on)) {
      // The focus did not come back by itself: to the record the key was pressed on.
      this.restoreFocus = true;
      this.refocus(this.el);
      this.restoreFocus = false;
      on = this.active();
    }
    const Key = this.doc.defaultView?.KeyboardEvent;
    if (Key && on && this.el.contains(on)) on.dispatchEvent(new Key("keydown", { key: kept.key, altKey: kept.alt, shiftKey: kept.shift, bubbles: true, cancelable: true }));
  }

  rowEl(r: Row, k: number): HTMLElement {
    const d = this.doc;
    const tr = h(d, "tr", { role: "row", "aria-rowindex": k + 2 });
    applyLook(tr, this.looks(r));
    // Rows are drawn as they scroll in: each one checks the record picked in a linked view.
    if (picks.get(recordsKey(this.p)) === r.index) tr.classList.add("is-picked");
    if (related.get(recordsKey(this.p))?.has(r.index)) tr.classList.add("is-related");
    for (const i of this.shown) {
      const col = this.col(i);
      const td = h(d, "td", {
        role: "gridcell",
        class: [col.type === "number" ? "v-num" : "", !typed(col) ? "v-calc" : "", r.followed?.has(i) ? "v-follows" : col.follows !== undefined && (r.cells[i] ?? "") !== "" ? "v-over" : ""].filter(Boolean).join(" ") || null,
        // A cell that follows a value (D175) says where it comes from; one typed over it, how to go back.
        title: col.calc !== undefined ? `Calculated: ${col.calc}` : col.readonly ? whyReadonly(col) : r.followed?.has(i) ? `From ${col.follows}. Type a value to use another.` : col.follows !== undefined && (r.cells[i] ?? "") !== "" ? `Typed here, not from ${col.follows}. Empty the cell to follow it again.` : null,
        "aria-readonly": !typed(col) ? "true" : null,
        tabindex: this.focus && this.focus.row === r.index && this.focus.col === i ? 0 : -1,
        "data-row": r.index,
        "data-col": i,
      });
      td.append(this.display(i, r.cells[i] ?? ""));
      if (this.ruleSet?.rules.some((x) => x.cell === col.name)) applyLook(td, this.looks(r, col.name));
      // The record's mark goes before its first cell's value.
      if (i === this.shown[0] && this.looks(r).mark) td.prepend(markOf(d));
      // A date worked out from a link (D225): marked, and says from what.
      const link = r.linked?.get(i);
      if (link !== undefined) {
        td.classList.add("v-datelink");
        td.title = `${linkSays(link)} Written ${link}.`;
        td.append(h(d, "span", { class: "v-link-mark", "aria-hidden": "true" }, link));
      }
      if (!this.readonly) {
        // One click edits a text, number or date cell, as in a document's table (v1.5 X11);
        // choices and yes/no cells keep their own control.
        td.addEventListener("click", (e) => {
          if (td.classList.contains("v-editing") || (e.target as Element).closest("input, select, a")) return;
          this.focus = { row: r.index, col: i };
          if (col.type === "rating") {
            const star = (e.target as Element).closest("[data-star]");
            if (star) {
              const k = Number(star.getAttribute("data-star"));
              const now = ratingOf(r.cells[i] ?? "") ?? 0;
              void this.commit(r, i, String(k === now ? k - 1 : k), "Rate");
            }
            return;
          }
          if (!isBool(col)) this.editCell(td, r, i, undefined, false);
        });
        const box = td.querySelector("input[type=checkbox]");
        box?.addEventListener("click", (e) => {
          e.stopPropagation();
          void this.commit(r, i, this.toggled(r.cells[i] ?? ""), "Toggle");
        });
      }
      tr.append(td);
    }
    // The view's buttons (D267), in a column of their own after the records' cells.
    const runs = this.runButtons(r);
    if (runs) tr.append(h(d, "td", { class: "v-runs-cell" }, runs));
    if (this.canAdd) {
      const del = h(d, "button", { class: "v-del", type: "button", "aria-label": "Delete record", title: "Delete record" }, "×");
      del.addEventListener("click", () => void this.remove(r));
      tr.append(h(d, "td", { class: "v-act" }, del));
    }
    return tr;
  }

  gridKey(e: KeyboardEvent, rows: Row[], tbody: HTMLElement, redraw: () => void): void {
    const td = (e.target as Element).closest?.("td[data-row]") as HTMLElement | null;
    if (!td || td.classList.contains("v-editing")) return;
    const rowIndex = Number(td.getAttribute("data-row"));
    const i = Number(td.getAttribute("data-col"));
    const k = rows.findIndex((r) => r.index === rowIndex);
    const r = rows[k];
    if (!r) return;
    const move = (dk: number, dc: number) => {
      e.preventDefault();
      const nk = Math.max(0, Math.min(rows.length - 1, k + dk));
      const ci = this.shown.indexOf(i);
      const ni = this.shown[Math.max(0, Math.min(this.shown.length - 1, ci + dc))] as number;
      const target = rows[nk] as Row;
      this.focus = { row: target.index, col: ni };
      if (this.scroller && tbody.closest(".is-virtual")) {
        const top = nk * ROW_HEIGHT;
        const s = this.scroller;
        if (top < s.scrollTop + ROW_HEIGHT) s.scrollTop = Math.max(0, top - ROW_HEIGHT);
        else if (top > s.scrollTop + s.clientHeight - 2 * ROW_HEIGHT) s.scrollTop = top - s.clientHeight + 2 * ROW_HEIGHT;
        redraw();
      }
      const next = tbody.querySelector(`td[data-row="${target.index}"][data-col="${ni}"]`) as HTMLElement | null;
      if (next) {
        td.tabIndex = -1;
        next.tabIndex = 0;
        next.focus();
      }
    };
    switch (e.key) {
      case "ArrowDown":
        return move(1, 0);
      case "ArrowUp":
        return move(-1, 0);
      case "ArrowRight":
        return move(0, 1);
      case "ArrowLeft":
        return move(0, -1);
      case "PageDown":
        return move(10, 0);
      case "PageUp":
        return move(-10, 0);
      case "Home":
        return move(-rows.length, 0);
      case "End":
        return move(rows.length, 0);
      case "Enter":
      case "F2":
        if (this.readonly) return;
        e.preventDefault();
        if (isBool(this.col(i))) void this.commit(r, i, this.toggled(r.cells[i] ?? ""), "Toggle");
        else this.editCell(td, r, i);
        return;
      case " ":
        if (this.readonly || !isBool(this.col(i))) return;
        e.preventDefault();
        void this.commit(r, i, this.toggled(r.cells[i] ?? ""), "Toggle");
        return;
      case "Delete":
      case "Backspace":
        if (this.readonly || (r.cells[i] ?? "") === "") return;
        e.preventDefault();
        void this.commit(r, i, "", "Clear cell");
        return;
      default:
        // Digits rate a rating cell.
        if (!this.readonly && this.col(i).type === "rating" && /^[0-9]$/.test(e.key)) {
          e.preventDefault();
          void this.commit(r, i, String(Math.min(Number(e.key), this.col(i).max ?? 5)), "Rate");
          return;
        }
        if (!this.readonly && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !isBool(this.col(i)) && this.col(i).type !== "choice" && this.col(i).type !== "rating") {
          e.preventDefault();
          this.editCell(td, r, i, e.key);
        }
    }
  }

  /**
   * Signs a signature cell in place (D258): the pad in the cell, Done keeps it, Escape leaves
   * the cell as it was. One change, however many strokes.
   */
  private signCell(td: HTMLElement, r: Row, i: number): void {
    const d = this.doc;
    const was = r.cells[i] ?? "";
    let value = was;
    const pad = signPad(d, was, this.col(i).name, (c) => {
      if ("value" in c) value = c.value;
    });
    const done = h(d, "button", { type: "button", class: "v-sig-done" }, "Done");
    pad.querySelector(".v-sig-bar")?.append(done);
    td.classList.add("v-editing");
    td.replaceChildren(pad);
    this.editing = { row: r.index, col: i };
    let over = false;
    const finish = (keep: boolean): void => {
      if (over) return;
      over = true;
      this.editing = null;
      td.classList.remove("v-editing");
      td.replaceChildren(this.display(i, keep ? value : was));
      td.focus();
      if (keep && value !== was) void this.commit(r, i, value, "Sign");
    };
    // The table's own clicks and keys (select, edit, move) stay out of the pad.
    for (const type of ["click", "dblclick", "pointerdown", "mousedown"]) pad.addEventListener(type, (e) => e.stopPropagation());
    pad.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if ((e as KeyboardEvent).key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    });
    done.addEventListener("click", () => finish(true));
    pad.querySelector<SVGElement>(".v-sig-svg")?.focus({ preventScroll: true });
  }

  /** Edits a cell in place: `typed` starts it with a key; `select` takes the old value whole (the keyboard), else the caret goes after it (a click). */
  editCell(td: HTMLElement, r: Row, i: number, typed?: string, select = true): void {
    if (this.readonly) return;
    const col = this.col(i);
    if (this.fixed) {
      // Only yes/no and choice cells change in place; anything else opens the source.
      if (typed === undefined && !isBool(col)) this.revealRow(r);
      return;
    }
    if (isBool(col) || !canType(col)) return;
    if (col.type === "signature") return this.signCell(td, r, i);
    // A date written as a link (D225) is edited as the link.
    const input = this.input(i, typed ?? r.linked?.get(i) ?? r.cells[i] ?? "");
    td.classList.add("v-editing");
    td.replaceChildren(input);
    this.editing = { row: r.index, col: i };
    input.focus({ preventScroll: true });
    if (input instanceof HTMLInputElement && input.type === "text") {
      if (typed === undefined && select) input.select();
      else input.setSelectionRange(input.value.length, input.value.length);
    }
    let done = false;
    const finish = (commitIt: boolean, moveBy = 0) => {
      let commit = commitIt;
      if (done) return;
      done = true;
      this.editing = null;
      let value = input.value;
      // A long choice list is searched, but only its values go in.
      if (commit && input.classList.contains("v-strict") && value.trim() !== "" && !(col.choices ?? []).includes(value.trim())) {
        const want = value.trim().toLowerCase();
        const hit = (col.choices ?? []).find((c) => c.toLowerCase() === want) ?? (col.choices ?? []).find((c) => c.toLowerCase().startsWith(want));
        if (hit) value = hit;
        else commit = false;
      }
      if (commit) value = this.typedDate(i, value, r.cells[i] ?? "", r.linked?.has(i));
      const was = r.linked?.get(i) ?? r.cells[i] ?? "";
      td.classList.remove("v-editing");
      // Until the engine works a new link out, the cell shows the date it had.
      td.replaceChildren(this.display(i, commit && !parseLink(value) ? value : r.cells[i] ?? ""));
      td.focus();
      if (commit && value !== was) void this.commit(r, i, value, "Edit cell");
      if (moveBy !== 0) td.dispatchEvent(new KeyboardEvent("keydown", { key: moveBy > 0 ? "ArrowDown" : "ArrowUp", bubbles: true }));
    };
    input.addEventListener("keydown", (e) => {
      const ke = e as KeyboardEvent;
      ke.stopPropagation();
      if (ke.key === "Enter") {
        ke.preventDefault();
        finish(true, ke.shiftKey ? -1 : 0);
      } else if (ke.key === "Escape") {
        ke.preventDefault();
        finish(false);
      } else if (ke.key === "Tab") {
        finish(true);
      }
    });
    input.addEventListener("blur", () => finish(true));
    if (input instanceof HTMLSelectElement) input.addEventListener("change", () => finish(true));
  }

  // ---------------------------------------------------------------- cards, lists, board

  card(r: Row, skip: number): HTMLElement {
    const d = this.doc;
    const [first, ...rest] = this.shown;
    const title = first === undefined ? "" : r.cells[first] ?? "";
    const dl = h(d, "dl");
    for (const i of rest) {
      if (i === skip || (r.cells[i] ?? "").trim() === "") continue;
      dl.append(h(d, "dt", {}, this.col(i).name), h(d, "dd", {}, this.display(i, r.cells[i] ?? "")));
    }
    // A focusable element rather than a button: buttons are not draggable everywhere.
    const card = h(d, "div", { class: "v-card", role: "button", tabindex: 0, "data-row": r.index, "aria-label": `${title || "Untitled"}: open` }, h(d, "p", { class: "v-card-title" }, first === undefined ? "" : this.display(first, title)), dl.childNodes.length ? dl : null, this.runButtons(r));
    for (const box of Array.from(card.querySelectorAll("input"))) (box as HTMLInputElement).disabled = true;
    const lk = this.looks(r);
    applyLook(card, lk);
    if (lk.mark) card.querySelector(".v-card-title")?.prepend(markOf(d));
    card.addEventListener("click", () => this.openSheet("edit", r, {}));
    card.addEventListener("keydown", (e) => {
      const key = (e as KeyboardEvent).key;
      if (key === "Enter" || key === " ") {
        e.preventDefault();
        this.openSheet("edit", r, {});
      }
    });
    return card;
  }

  drawItems(rows: Row[]): void {
    const d = this.doc;
    const size = this.st.pageSize || DEFAULT_PAGE;
    const { page, pager } = this.paged(rows, size);
    const group = this.p.view.group === null ? -1 : this.table.index(this.p.view.group);
    const sections = group >= 0 ? groupRows(page, this.col(group), group, false) : [{ value: null as string | null, rows: page }];
    for (const s of sections) {
      if (s.value !== null) this.body.append(h(d, "p", { class: "v-col-head" }, s.value ? this.cellText(group, s.value) : "(none)", h(d, "span", {}, String(s.rows.length))));
      if (this.st.kind === "cards") {
        this.body.append(h(d, "div", { class: "v-cards" }, ...s.rows.map((r) => this.card(r, -1))));
      } else {
        // A list with a yes/no column is a list to tick (D186): the row ticks it, a small
        // button at its end opens the record.
        const tick = this.shown.find((i) => isBool(this.col(i))) ?? -1;
        const ul = h(d, "ul", { class: tick >= 0 ? "v-list v-ticks" : "v-list" });
        if (tick >= 0 && s.value !== null) {
          const done = s.rows.filter((r) => parseBool(r.cells[tick] ?? "") === true).length;
          const count = this.body.lastElementChild?.querySelector("span");
          if (count) count.textContent = `${done}/${s.rows.length}`;
          this.body.lastElementChild?.classList.toggle("is-done", done === s.rows.length);
        }
        for (const r of s.rows) {
          const [first, ...rest] = this.shown.filter((i) => i !== tick);
          const meta = rest.filter((i) => (r.cells[i] ?? "").trim() !== "").map((i) => this.cellText(i, r.cells[i] ?? "")).join(" · ");
          const words = [h(d, "strong", {}, first === undefined ? "" : this.cellText(first, r.cells[first] ?? "")), h(d, "span", { class: "v-meta" }, meta)];
          // The view's buttons (D267) at the end of the line.
          const runs = this.runButtons(r);
          if (tick < 0) {
            const b = h(d, "button", { type: "button" }, ...words);
            b.addEventListener("click", () => this.openSheet("edit", r, {}));
            ul.append(h(d, "li", { class: runs ? "has-runs" : null }, b, runs));
            continue;
          }
          const on = parseBool(r.cells[tick] ?? "") === true;
          const name = first === undefined ? "" : r.cells[first] ?? "";
          const b = h(d, "button", { type: "button", class: "v-tick", role: "checkbox", "aria-checked": on ? "true" : "false", "aria-label": `${name}: ${this.col(tick).name}` }, h(d, "span", { class: "v-tick-box", "aria-hidden": "true" }), h(d, "span", { class: "v-tick-words" }, ...words));
          if (this.readonly) (b as HTMLButtonElement).disabled = true;
          else b.addEventListener("click", () => void this.commit(r, tick, this.toggled(r.cells[tick] ?? ""), "Toggle"));
          const more = h(d, "button", { type: "button", class: "v-tick-more", "aria-label": `${name}: open` }, "›");
          more.addEventListener("click", () => this.openSheet("edit", r, {}));
          ul.append(h(d, "li", { class: [on ? "is-on" : "", runs ? "has-runs" : ""].filter(Boolean).join(" ") || null }, b, runs, more));
        }
        this.body.append(ul);
      }
    }
    if (page.length === 0) this.body.append(h(d, "div", { class: "v-empty" }, "No records"));
    this.foot(rows, pager, true);
  }

  /** The last chart drawn and the numbers it shows: a redraw with the same numbers keeps it. */
  chartDrawn: { key: string; node: HTMLElement } | null = null;

  /**
   * A chart of every record the view keeps (D134): no pages, totals under it. An edit that
   * changes a number draws the chart again; one that leaves the numbers alone keeps it.
   */
  drawChart(rows: Row[]): void {
    const d = this.doc;
    const nums = chartOf(rows, this.table, this.p.view);
    const type = this.p.view.chart ?? "bar";
    if (nums.categories.length === 0) {
      const empty = rows.length > 0 ? "No dated records" : this.rows.length > 0 ? "No records match" : "No records";
      this.body.append(h(d, "div", { class: "v-empty" }, empty));
    } else {
      const key = JSON.stringify([type, nums.header, nums.categories, nums.series]);
      if (this.chartDrawn?.key !== key) this.chartDrawn = { key, node: this.chartFigure(nums, type) };
      this.body.append(this.chartDrawn.node);
    }
    if (nums.undated > 0) this.body.append(h(d, "div", { class: "v-foot" }, `${records(nums.undated)} without a date`));
    // The totals words are the chart's series. A plain chart is part of a finished page and
    // shows them as marks only; with the bar, the totals stay under it, as in the table it was.
    if (!this.p.view.plain) this.foot(rows, null, true);
  }

  /**
   * What a chart's axes say: where the categories are numbers (a `number` column, so both axes
   * are numbers), the category column's name under them and the measured column's name beside
   * them; and the measured columns' currency on the values when they share one.
   */
  chartAxes(type: ChartType): { xLabel?: string; yLabel?: string; prefix: string } {
    const { by, group } = chartColumns(this.p.view, this.table);
    // With a series per group, only the first total is drawn; a pie draws only the first.
    const ms = measures(this.p.view, this.table).slice(0, group >= 0 || type === "pie" || type === "donut" ? 1 : undefined);
    const cols = ms.map(([, c]) => (c === null ? -1 : this.table.index(c)));
    const signs = new Set(cols.map((i) => (i >= 0 && this.col(i).type === "number" ? this.numLook(i).sign : "")));
    const sign = signs.size === 1 ? ([...signs][0] as string) : "";
    const prefix = /^[A-Z]{3}$/.test(sign) ? `${sign} ` : sign;
    const cat = this.p.columns[by];
    if (type === "pie" || type === "donut" || cat?.type !== "number") return { prefix };
    // One column measured (or records counted): its name, without its currency, as a heading.
    const names = new Set(ms.map(([, c]) => heading(c === null ? "records" : this.totalName(c))));
    const measured = names.size === 1 ? [...names][0] : undefined;
    const across = heading(cat.name);
    // Across, the values run along the bottom and the categories name their own bars.
    if (type === "hbar") return measured === undefined ? { prefix } : { xLabel: measured, prefix };
    return measured === undefined ? { xLabel: across, prefix } : { xLabel: across, yLabel: measured, prefix };
  }

  /** The chart plugin's figure for `nums`; every mark takes the focus and shows its value. */
  chartFigure(nums: ChartNumbers, type: ChartType): HTMLElement {
    const d = this.doc;
    ensureStyles(d, this.el);
    // Days and weeks of a date column read as the view's dates do; months and years already read.
    const by = chartColumns(this.p.view, this.table).by;
    const dated = this.p.columns[by]?.type === "date";
    const data = {
      header: nums.header,
      categories: dated ? nums.categories.map((c) => sayDate(c, this.dateStyle(by))) : nums.categories,
      xs: [],
      series: nums.series.map((s) => ({ name: s.name, values: s.values.map((v) => (v === null ? null : Number(v))) })),
    };
    const figure = drawChart(d, chartSpec(type, this.chartAxes(type)), data);
    // The value under the pointer or the focus, for readers who cannot wait for a tooltip.
    const readout = h(d, "div", { class: "v-chart-value", "aria-hidden": "true" });
    const box = h(d, "div", { class: "selfp-chart v-chart", "data-testid": "view-chart" }, figure, readout);
    const MARKS = ".selfp-bar, .selfp-dot, .selfp-slice";
    const reach = (): void => {
      for (const mark of Array.from(figure.querySelectorAll(`svg ${MARKS.replace(/, /g, ", svg ")}`))) {
        mark.setAttribute("tabindex", "0");
        mark.setAttribute("aria-label", mark.querySelector("title")?.textContent ?? "");
      }
    };
    reach();
    // Not on the page yet: a copy to keep is told apart by the view's own element.
    if (!this.el.closest("[data-self-static]")) fitChart(figure, reach);
    const show = (e: Event): void => {
      const mark = (e.target as Element | null)?.closest?.(MARKS);
      readout.textContent = mark ? (mark.getAttribute("aria-label") ?? "") : "";
    };
    box.addEventListener("mouseover", show);
    box.addEventListener("focusin", show);
    box.addEventListener("mouseleave", () => (readout.textContent = ""));
    box.addEventListener("focusout", () => (readout.textContent = ""));
    return box;
  }

  boardColumn(): number {
    const by = this.p.view.by === null ? -1 : this.table.index(this.p.view.by);
    if (by >= 0) return by;
    return this.p.columns.findIndex((c) => c.type === "choice");
  }

  /**
   * The column that colours these records in this kind of view, its values in order, and a
   * record's colour (D259): one choice, the same colour for a value in every view.
   */
  tones(kind: Kind, exclude: readonly number[] = []): { col: number; order: string[]; colorOf: (r: Row) => string | null } {
    const col = toneColumn(this.p.columns, this.p.view, kind, exclude.filter((i) => i >= 0));
    const order = col >= 0 ? toneValues(this.col(col), this.rows, col) : [];
    return { col, order, colorOf: (r) => this.looks(r).color ?? rowTone(r, col, order) };
  }

  /** A record's colour for another view of these records (a map block's layer, D259). */
  toneOf(r: Row): string | null {
    if (this.ruleSet === null && (this.p.view.when ?? []).length) this.readRuleSet();
    return this.tones("map").colorOf(r);
  }

  /** The legend of a tone column, pressed to show only some values (D259); null when nothing colours. */
  toneLegend(t: { col: number; order: string[] }): HTMLElement | null {
    if (t.col < 0) return null;
    const counts = new Map<string, number>();
    for (const r of this.rows) {
      const v = (r.cells[t.col] ?? "").trim();
      if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const items = t.order.filter((v) => counts.has(v)).map((value) => ({ value, color: toneOfValue(value, t.order) ?? "var(--v-accent)", count: counts.get(value) ?? 0 }));
    if (!items.length) return null;
    const still = !!this.el.closest("[data-self-static]");
    const press = still ? null : (value: string) => this.pick(t.col, pressed(this.picked(t.col), value, items.map((i) => i.value)));
    return legend(this.doc, this.col(t.col).name, items, this.picked(t.col), press);
  }

  /** A board's lanes (D249): the view's `group` column, when it is not the board's own column. */
  laneColumn(by: number): number {
    const g = this.p.view.group === null ? -1 : this.table.index(this.p.view.group);
    return g === by ? -1 : g;
  }

  /** The cards of each column of each lane as last drawn, top to bottom: `lane \0 value`. */
  boardCards = new Map<string, Row[]>();
  /** When a card's drag last ended: the click that follows it does not open the card. */
  dragEnded = 0;
  /** When a finger last pressed a card. */
  touchAt = 0;

  /**
   * Cards in columns by `by` (D80), in lanes by `group`, with a limit per column, columns that
   * fold shut and cards coloured by `tone` (D249). A card is dragged with a mouse or a finger
   * (a short press first) or moved with Alt+arrows; a drop between two cards keeps that order.
   */
  drawBoard(rows: Row[]): void {
    const d = this.doc;
    const by = this.boardColumn();
    if (by < 0) {
      this.drawItems(rows);
      return;
    }
    const lane = this.laneColumn(by);
    const rank = rankColumn(this.p.columns);
    // Cards with a rank keep its order, unless the reader sorted the view by something else.
    const sorted = rank >= 0 && this.st.sort.length === 0 ? byRank(rows, rank) : rows;
    const groups = groupRows(sorted, this.col(by), by, true);
    const lanes = lane >= 0 ? groupRows(sorted, this.col(lane), lane, false) : [{ value: "", rows: sorted }];
    const folded = new Set(this.st.folded ?? []);
    // One colour scheme for these records (D259): `tone`, else the status column.
    const tones = this.tones("board", [lane]);
    const board = h(d, "div", { class: lane >= 0 ? "v-board has-lanes" : "v-board", "data-testid": "view-board" });
    this.boardCards.clear();
    const name = (v: string) => v || "(none)";
    const head = (g: { value: string; rows: Row[] }): HTMLElement => {
      const shut = folded.has(g.value.toLowerCase());
      const n = g.rows.length;
      const most = limitOf(this.p.view.limits, g.value);
      const over = most !== null && n > most;
      // "2/1" said in words: how many cards, the limit, and by how many it is over.
      const said = most === null ? null : `${n} ${n === 1 ? "card" : "cards"}, limit ${most}${over ? `: ${n - most} over` : ""}`;
      const count = h(d, "span", { class: over ? "v-count is-over" : "v-count", title: said, "aria-label": said, role: said ? "img" : null }, most === null ? String(n) : `${n}/${most}`);
      const fold = h(d, "button", { type: "button", class: "v-col-fold", "aria-expanded": String(!shut), "aria-label": `${shut ? "Open" : "Fold"} ${name(g.value)}`, title: shut ? "Open the column" : "Fold the column" }, shut ? "›" : "‹");
      fold.addEventListener("click", (e) => {
        e.stopPropagation();
        const next = new Set(this.st.folded ?? []);
        if (next.has(g.value.toLowerCase())) next.delete(g.value.toLowerCase());
        else next.add(g.value.toLowerCase());
        this.st = { ...this.st, folded: [...next] };
        this.save();
        this.drawBodyKeepingScroll();
      });
      return h(d, "div", { class: over ? "v-col-head is-over" : "v-col-head", title: shut ? `${name(g.value)}: ${n}` : null }, h(d, "span", { class: "v-col-name" }, name(g.value)), count, fold);
    };
    const column = (g: { value: string; rows: Row[] }, gi: number, laneValue: string | null, cards: Row[], withHead: boolean): HTMLElement => {
      const shut = folded.has(g.value.toLowerCase());
      const col = h(d, "section", { class: shut ? "v-col is-folded" : "v-col", "data-value": g.value, "data-lane": laneValue, "aria-label": `${laneValue === null ? "" : `${name(laneValue)}, `}${name(g.value)}: ${cards.length}` });
      if (withHead) col.append(head(g));
      this.boardCards.set(`${laneValue ?? ""}\u0000${g.value}`, cards);
      if (shut) {
        // A folded column still takes a drop: the card goes to its end.
        if (!withHead) col.append(h(d, "span", { class: "v-col-shut" }, String(cards.length)));
        return col;
      }
      for (const r of cards) {
        const card = this.card(r, by);
        const t = rowTone(r, tones.col, tones.order);
        if (t) {
          card.classList.add("has-tone");
          card.style.setProperty("--v-tone", t);
        }
        if (!this.readonly) this.cardMoves(card, r, board, gi, laneValue, groups);
        col.append(card);
      }
      if (!this.readonly && this.canAdd) {
        const add = h(d, "button", { class: "v-add", type: "button" }, "+ Add");
        const preset: Record<string, string> = { [this.col(by).name]: g.value };
        if (lane >= 0 && laneValue !== null) preset[this.col(lane).name] = laneValue;
        add.addEventListener("click", () => this.openSheet("add", null, preset));
        col.append(add);
      }
      return col;
    };
    if (lane < 0) {
      groups.forEach((g, gi) => board.append(column(g, gi, null, g.rows, true)));
    } else {
      // The heads once, above the lanes, so each column's count and limit is the board's.
      const heads = h(d, "div", { class: "v-lane-cols v-board-heads" }, h(d, "div", { class: "v-lane-gap", "aria-hidden": "true" }));
      groups.forEach((g) => heads.append(h(d, "div", { class: folded.has(g.value.toLowerCase()) ? "v-col v-col-top is-folded" : "v-col v-col-top", "data-value": g.value }, head(g))));
      board.append(heads);
      for (const l of lanes) {
        const cols = h(d, "div", { class: "v-lane-cols" }, h(d, "div", { class: "v-lane-head", title: name(l.value) }, h(d, "span", {}, name(l.value)), h(d, "span", { class: "v-count" }, String(l.rows.length))));
        groups.forEach((g, gi) => cols.append(column(g, gi, l.value, g.rows.filter((r) => l.rows.includes(r)), false)));
        board.append(h(d, "section", { class: "v-lane", "data-lane": l.value, "aria-label": name(l.value) }, cols));
      }
    }
    // The click that ends a drag does not open the card.
    board.addEventListener(
      "click",
      (e) => {
        if (Date.now() - this.dragEnded < 400) {
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true,
    );
    this.body.append(board);
    // The legend, when the colour is not the board's own columns (those say it already).
    const key = tones.col !== by ? this.toneLegend(tones) : null;
    if (key) this.body.append(key);
    // A board wider than the page fades at the side that has more columns (v1.4 Q).
    const fades = (): void => {
      const more = board.scrollWidth - board.clientWidth > 2;
      board.classList.toggle("v-fade-l", more && board.scrollLeft > 2);
      board.classList.toggle("v-fade-r", more && board.scrollLeft + board.clientWidth < board.scrollWidth - 2);
    };
    board.addEventListener("scroll", fades, { passive: true });
    const RO = (d.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver;
    // One observer per view: the board's previous one goes when it is drawn again.
    this.boardObserver?.disconnect();
    this.boardObserver = RO ? new RO(fades) : null;
    this.boardObserver?.observe(board);
    fades();
    this.foot(rows, null, true);
  }

  /** The values a card may not go to, with why (D249): asked of the host, which knows the flows. */
  refusedMoves(r: Row, values: readonly string[]): Promise<Map<string, string>> {
    const by = this.boardColumn();
    const record: Record<string, string> = {};
    this.p.columns.forEach((c, i) => (record[c.name] = r.cells[i] ?? ""));
    return askMoves(this.el, { name: this.p.source.name, file: this.p.source.file, column: this.col(by).name, was: (r.cells[by] ?? "").trim(), values: [...values], record });
  }

  /** A card's moves on a board (D249): the pointer (mouse or finger) and Alt+arrows. */
  cardMoves(card: HTMLElement, r: Row, board: HTMLElement, gi: number, laneValue: string | null, groups: readonly { value: string }[]): void {
    const by = this.boardColumn();
    card.addEventListener("pointerdown", (e) => this.pressCard(e as PointerEvent, card, r, board));
    // No browser drag of the card's text or picture: the pointer does it. A finger held on a
    // card starts a drag, not the browser's menu.
    card.addEventListener("dragstart", (e) => e.preventDefault());
    card.addEventListener("contextmenu", (e) => {
      if (Date.now() - this.touchAt < 2000) e.preventDefault();
    });
    card.addEventListener("keydown", (e) => {
      const ke = e as KeyboardEvent;
      if (!ke.altKey || !/^Arrow(Left|Right|Up|Down)$/.test(ke.key)) return;
      if (this.later(ke, r, by)) return;
      ke.preventDefault();
      const key = (v: string) => `${laneValue ?? ""}\u0000${v}`;
      if (ke.key === "ArrowLeft" || ke.key === "ArrowRight") {
        const target = groups[gi + (ke.key === "ArrowLeft" ? -1 : 1)];
        if (target) void this.moveCard(r, { value: target.value, lane: laneValue, above: null, below: null });
        return;
      }
      const here = groups[gi]?.value ?? "";
      const list = this.boardCards.get(key(here)) ?? [];
      const k = list.indexOf(r);
      if (k < 0) return;
      const up = ke.key === "ArrowUp";
      if (up ? k === 0 : k === list.length - 1) return;
      const others = list.filter((x) => x !== r);
      const at = up ? k - 1 : k + 1;
      void this.moveCard(r, { value: here, lane: laneValue, above: others[at - 1] ?? null, below: others[at] ?? null });
    });
    card.title = "Drag to move, or Alt+arrow keys";
    // The card's own Alt+arrows, not the host's (back / forward, v1.4 R).
    card.setAttribute("data-local-keys", "Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown");
    card.setAttribute("aria-description", `${this.col(by).name}: Alt+Left or Alt+Right moves the card, Alt+Up or Alt+Down changes its place`);
  }

  /**
   * A press on a card: a mouse drags it once it has moved a few pixels; a finger once it has
   * rested a moment (a quick swipe still scrolls the page).
   */
  pressCard(e: PointerEvent, card: HTMLElement, r: Row, board: HTMLElement): void {
    if (e.button !== 0 || this.readonly) return;
    const win = this.doc.defaultView;
    if (!win) return;
    const touch = e.pointerType === "touch" || e.pointerType === "pen";
    if (touch) this.touchAt = Date.now();
    const x0 = e.clientX;
    const y0 = e.clientY;
    let x = x0;
    let y = y0;
    let timer = 0;
    const stop = (): void => {
      win.clearTimeout(timer);
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", stop);
      win.removeEventListener("pointercancel", stop);
    };
    const begin = (): void => {
      stop();
      this.dragCard(card, r, board, x, y, x0 - card.getBoundingClientRect().left, y0 - card.getBoundingClientRect().top);
    };
    const move = (ev: PointerEvent): void => {
      x = ev.clientX;
      y = ev.clientY;
      const far = Math.hypot(x - x0, y - y0);
      if (touch && far > 8) stop();
      else if (!touch && far > 5) begin();
    };
    if (touch) timer = win.setTimeout(begin, 300);
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", stop);
    win.addEventListener("pointercancel", stop);
  }

  /**
   * Drags a card: a copy follows the pointer, a line shows where it will land, the board scrolls
   * when the pointer nears its side, and columns a flow does not allow are dimmed with why.
   */
  dragCard(card: HTMLElement, r: Row, board: HTMLElement, x: number, y: number, dx: number, dy: number): void {
    const d = this.doc;
    const win = d.defaultView;
    if (!win) return;
    const by = this.boardColumn();
    const box = card.getBoundingClientRect();
    const ghost = card.cloneNode(true) as HTMLElement;
    ghost.classList.add("v-ghost");
    ghost.removeAttribute("data-row");
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.width = `${box.width}px`;
    this.el.append(ghost);
    const mark = h(d, "div", { class: "v-drop-line", "aria-hidden": "true" });
    card.classList.add("is-dragging");
    board.classList.add("is-dragging");
    let refused = new Map<string, string>();
    let over: { col: HTMLElement; value: string; lane: string | null; slot: number } | null = null;
    const values = [...new Set(Array.from(board.querySelectorAll<HTMLElement>(".v-col[data-value]")).map((c) => c.getAttribute("data-value") ?? ""))];
    void this.refusedMoves(r, values).then((m) => {
      refused = m;
      for (const c of board.querySelectorAll<HTMLElement>(".v-col[data-value]")) {
        const why = m.get((c.getAttribute("data-value") ?? "").toLowerCase());
        c.classList.toggle("is-refused", why !== undefined);
        if (why !== undefined) c.setAttribute("data-why", why);
      }
    });
    const place = (): void => {
      ghost.style.transform = `translate(${x - dx}px, ${y - dy}px)`;
      const hit = this.hitAt(x, y);
      const col = (hit?.closest?.(".v-col[data-value]") as HTMLElement | null) ?? null;
      for (const c of board.querySelectorAll(".v-col.is-over")) if (c !== col) c.classList.remove("is-over");
      if (!col || !board.contains(col) || col.classList.contains("v-col-top")) {
        over = null;
        mark.remove();
        this.say("");
        return;
      }
      col.classList.add("is-over");
      const value = col.getAttribute("data-value") ?? "";
      const why = refused.get(value.toLowerCase());
      if (why !== undefined) {
        over = { col, value, lane: col.getAttribute("data-lane"), slot: 0 };
        mark.remove();
        this.say(`${value || "(none)"}: ${why}.`, true);
        return;
      }
      if (this.statusError) this.say("");
      const cards = Array.from(col.querySelectorAll<HTMLElement>(".v-card")).filter((c) => c !== card);
      const slot = slotAt(
        cards.map((c) => {
          const b = c.getBoundingClientRect();
          return { top: b.top, height: b.height };
        }),
        y,
      );
      over = { col, value, lane: col.getAttribute("data-lane"), slot };
      const next = cards[slot];
      if (next) col.insertBefore(mark, next);
      else col.insertBefore(mark, col.querySelector(".v-add"));
    };
    // Near a side of the board it scrolls that way; near the top or bottom of the window, the page does.
    let frame = 0;
    const scroll = (): void => {
      const b = board.getBoundingClientRect();
      const sx = edgeSpeed(x, b.left, b.right);
      const sy = edgeSpeed(y, 0, win.innerHeight);
      if (sx) board.scrollLeft += sx;
      if (sy) win.scrollBy?.(0, sy);
      if (sx || sy) place();
      frame = win.requestAnimationFrame?.(scroll) ?? 0;
    };
    const move = (ev: PointerEvent): void => {
      x = ev.clientX;
      y = ev.clientY;
      place();
    };
    // A finger's drag must not scroll the page under it.
    const still = (ev: Event): void => ev.preventDefault();
    const end = (drop: boolean): void => {
      win.cancelAnimationFrame?.(frame);
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", up);
      win.removeEventListener("pointercancel", cancel);
      win.removeEventListener("keydown", key, true);
      win.removeEventListener("touchmove", still);
      ghost.remove();
      mark.remove();
      card.classList.remove("is-dragging");
      board.classList.remove("is-dragging");
      for (const c of board.querySelectorAll(".is-over, .is-refused")) {
        c.classList.remove("is-over", "is-refused");
        c.removeAttribute("data-why");
      }
      // Only the click this release makes is not a click: it comes before the next task.
      this.dragEnded = Date.now();
      win.setTimeout(() => (this.dragEnded = 0), 0);
      const o = over as { col: HTMLElement; value: string; lane: string | null; slot: number } | null;
      if (!drop || !o) return;
      const why = refused.get(o.value.toLowerCase());
      if (why !== undefined) {
        this.say(`${(r.cells[this.titleIndex()] ?? "").trim() || "The card"} stays ${(r.cells[by] ?? "").trim() || "(none)"}: ${why}.`, true);
        return;
      }
      const list = (this.boardCards.get(`${o.lane ?? ""}\u0000${o.value}`) ?? []).filter((c) => c !== r);
      const folded = o.col.classList.contains("is-folded");
      const slot = folded ? list.length : o.slot;
      void this.moveCard(r, { value: o.value, lane: o.lane, above: list[slot - 1] ?? null, below: list[slot] ?? null, asked: true });
    };
    const up = (): void => end(true);
    const cancel = (): void => end(false);
    const key = (ev: KeyboardEvent): void => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      end(false);
    };
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", up);
    win.addEventListener("pointercancel", cancel);
    win.addEventListener("keydown", key, true);
    win.addEventListener("touchmove", still, { passive: false });
    place();
    frame = win.requestAnimationFrame?.(scroll) ?? 0;
  }

  /** The column a card is known by: the first one shown. */
  titleIndex(): number {
    return this.shown[0] ?? 0;
  }

  /**
   * Moves a card to column `value` (and lane `lane`) between the cards `above` and `below`
   * (D249), as one undo step. The order is kept in a rank column when the table has one, else
   * by moving the record in its text; a view sorted by something else keeps no order. A move a
   * flow does not allow is refused with why, before anything is written.
   */
  async moveCard(r: Row, to: { value: string; lane: string | null; above: Row | null; below: Row | null; asked?: boolean }): Promise<void> {
    const by = this.boardColumn();
    if (by < 0) return;
    const lane = this.laneColumn(by);
    const rank = rankColumn(this.p.columns);
    const was = (r.cells[by] ?? "").trim();
    const title = (r.cells[this.titleIndex()] ?? "").trim() || "The card";
    const changed: [number, string][] = [];
    if (was !== to.value) changed.push([by, to.value]);
    if (lane >= 0 && to.lane !== null && typed(this.col(lane)) && (r.cells[lane] ?? "").trim() !== to.lane) changed.push([lane, to.lane]);
    if (was !== to.value && !to.asked) {
      const why = (await this.refusedMoves(r, [to.value])).get(to.value.toLowerCase());
      if (why !== undefined) {
        this.say(`${title} stays ${was || "(none)"}: ${why}.`, true);
        return;
      }
    }
    const placed = to.above !== null || to.below !== null;
    const ordered = placed && this.st.sort.length === 0;
    if (placed && this.st.sort.length > 0 && rank < 0 && changed.length === 0) {
      this.say("The view is sorted: clear the sort to order cards by hand.");
      return;
    }
    // Where it is already, between the same two cards: nothing to do.
    const list = this.boardCards.get(`${to.lane ?? ""}\u0000${to.value}`) ?? [];
    const k = list.indexOf(r);
    if (changed.length === 0 && k >= 0 && (list[k - 1] ?? null) === to.above && (list[k + 1] ?? null) === to.below) return;
    this.focus = { row: r.index, col: by };
    this.restoreFocus = true;
    if (rank >= 0 && (ordered || (placed && this.st.sort[0]?.[0] === this.col(rank).name))) {
      const n = rankBetween(to.above?.cells[rank] ?? null, to.below?.cells[rank] ?? null);
      if (n !== null && n !== (r.cells[rank] ?? "").trim()) changed.push([rank, n]);
      else if (n === null && changed.length === 0) this.say(`Two cards share the ${this.col(rank).name} ${to.above?.cells[rank] ?? ""}: give them different numbers to order them.`);
      if (changed.length) await this.write("Move card", r, changed);
      return;
    }
    const format = this.p.source.format;
    if (!ordered || this.isTable() || (format !== "csv" && format !== "tsv" && format !== "jsonl")) {
      if (changed.length) await this.write("Move card", r, changed);
      return;
    }
    // The order of the text: the record's line moves, with its cells set, as one change.
    const before = [...r.cells];
    const after = [...before];
    for (const [i, v] of changed) after[i] = v;
    const set = triggered(this.p.columns, this.table, before, after, new Set(changed.map(([i]) => i)), localToday(), this.daysOff, this.ruleValue);
    for (const [i, v] of set) after[i] = v;
    const all = [...changed, ...set];
    const no = refusal(this.p.columns, after, this.rows, r, new Set(all.map(([i]) => i)), (c) => this.shownFor(c, after));
    if (no !== null) {
      this.say(no, true);
      return;
    }
    const target = to.below ? { before: to.below } : { after: to.above as Row };
    // The card keeps the focus where it lands: its place among the records changes.
    const j = to.below ? to.below.index : (to.above as Row).index + 1;
    this.focus = { row: j > r.index ? j - 1 : j, col: by };
    // Kept for the view the page draws next: this move is not drawn here first.
    if (this.el.contains(this.active())) {
      this.restoreFocus = true;
      this.focusUntil = Date.now() + 4000;
    } else this.restoreFocus = false;
    this.save();
    this.behind = true;
    this.behindAt = Date.now();
    this.movedRow = r;
    const ok = await this.propose("Move card", (src) => moveRecord(src, this.p, this.rows, r, target, all));
    if (!ok) {
      this.behind = false;
      this.movedRow = null;
    }
    if (ok && this.statusError) this.say("");
  }

  // ---------------------------------------------------------------- calendar

  /**
   * Records on a calendar (D82, D104, D259): a month, a week, a day, or an agenda list (where a
   * phone starts). A record over several days is one bar a week; a record with a time sits in
   * the day's hours. Drag a record to move it, its end to change how long it is; click an
   * empty day or hour to add a record there. Each change is one undo step. The week starts on
   * the reader's first day of the week.
   */
  drawCalendar(rows: Row[]): void {
    const d = this.doc;
    const by = this.p.view.by !== null ? this.table.index(this.p.view.by) : this.p.columns.findIndex((c) => c.type === "date");
    if (by < 0) {
      this.drawItems(rows);
      return;
    }
    const dated = rows.map((r) => ({ r, date: parseDate(r.cells[by] ?? "") })).filter((x) => x.date !== null) as { r: Row; date: NonNullable<ReturnType<typeof parseDate>> }[];
    // Ranges (D104): each record's first and last day.
    const to = this.endColumn(by);
    const spans = this.spans(dated, to);
    const tones = this.tones("calendar", [by, to]);
    const title = this.shown.find((i) => i !== by && i !== to) ?? by;
    const items: CalItem[] = spans.map((x) => {
      const start = minutesOf(x.r.cells[by] ?? "");
      const endAt = to >= 0 ? minutesOf(x.r.cells[to] ?? "") : null;
      const end = start === null ? null : endAt !== null && x.b === x.a ? Math.max(endAt, start + 15) : start + 60;
      return { ...x, start, end, label: (x.r.cells[title] ?? "").trim() || "(untitled)", color: tones.colorOf(x.r), look: this.looks(x.r) };
    });
    const today = daysFromCivil(...localToday().ymd);
    const first = weekStart();
    const narrow = (this.el.clientWidth || 800) < 560;
    const mode = this.st.calMode ?? (narrow ? "agenda" : "month");
    // The day the calendar is at: the one chosen, else today when a record is this month, else the first record's.
    const anchor = this.st.calDay ?? (this.st.month ? daysFromCivil(this.st.month[0], this.st.month[1], 1) : (() => {
      const [ty, tm] = civilFromDays(today);
      const near = items.find((x) => { const [y, m] = civilFromDays(x.a); return y === ty && m === tm; }) ?? items[0];
      return near && !items.some((x) => x.a <= today + 31 && x.b >= today - 31) ? near.a : today;
    })());
    this.body.append(this.calHead(mode, anchor, today, first));
    const ctx: CalCtx = { by, to, first, today, timed: items.some((x) => x.start !== null) || /time|at$/i.test(this.col(by).name) };
    if (mode === "month") this.calMonth(items, anchor, ctx);
    else if (mode === "agenda") this.calAgenda(items, anchor, ctx);
    else this.calHours(items, mode === "week" ? weekOf(anchor, first) : anchor, mode === "week" ? 7 : 1, ctx);
    const key = this.toneLegend(tones);
    if (key) this.body.append(key);
    const undated = rows.length - dated.length;
    this.foot(rows, null, true);
    if (undated > 0) this.body.append(h(d, "div", { class: "v-foot" }, `${records(undated)} without a date`));
  }

  /** The calendar's head: back, where it is, on, Today, a date to jump to, and month, week, day or agenda. */
  calHead(mode: NonNullable<State["calMode"]>, anchor: number, today: number, first: number): HTMLElement {
    const d = this.doc;
    const [y, m, dd] = civilFromDays(anchor);
    const go = (day: number, next = mode): void => {
      const [gy, gm] = civilFromDays(day);
      this.set({ calDay: day, calMode: next, month: [gy, gm] });
    };
    const step = (n: number): void => {
      if (mode === "month") {
        const t = y * 12 + (m - 1) + n;
        go(daysFromCivil(Math.floor(t / 12), (t % 12) + 1, 1));
      } else go(anchor + n * (mode === "week" ? 7 : mode === "day" ? 1 : 28));
    };
    const unit = mode === "agenda" ? "four weeks" : mode;
    const prev = h(d, "button", { class: "v-btn", type: "button", "aria-label": `Previous ${unit}` }, "‹");
    const next = h(d, "button", { class: "v-btn", type: "button", "aria-label": `Next ${unit}` }, "›");
    const now = h(d, "button", { class: "v-btn", type: "button" }, "Today");
    prev.addEventListener("click", () => step(-1));
    next.addEventListener("click", () => step(1));
    now.addEventListener("click", () => go(today));
    const week = weekOf(anchor, first);
    const words =
      mode === "month"
        ? `${MONTHS[m - 1]} ${y}`
        : mode === "week"
          ? rangeText(civilFromDays(week), civilFromDays(week + 6))
          : mode === "day"
            ? `${dayNames(0)[weekday(anchor)]} ${dd} ${MONTHS[m - 1]!.slice(0, 3)} ${y}`
            : rangeText(civilFromDays(anchor), civilFromDays(anchor + 27));
    const jump = h(d, "input", { type: "date", class: "v-cal-jump", value: isoDate([y, m, dd]), "aria-label": "Go to a date" }) as HTMLInputElement;
    jump.addEventListener("change", () => {
      const p = parseDate(jump.value);
      if (p) go(daysFromCivil(...p.ymd));
    });
    const modes = h(d, "div", { class: "v-cal-modes", role: "group", "aria-label": "Show" });
    for (const [k, label] of [["month", "Month"], ["week", "Week"], ["day", "Day"], ["agenda", "Agenda"]] as const) {
      const b = h(d, "button", { type: "button", "aria-pressed": String(mode === k) }, label);
      b.addEventListener("click", () => go(anchor, k));
      modes.append(b);
    }
    return h(d, "div", { class: "v-cal-head" }, prev, h(d, "strong", { "aria-live": "polite" }, words), next, now, jump, modes);
  }

  /** A record on the calendar: a button with its colour, a rule's look, its time; click opens it. */
  calEvent(x: CalItem, cls: string, words: string): HTMLButtonElement {
    const d = this.doc;
    const ev = h(d, "button", { class: `v-event ${cls}`.trim(), type: "button", title: `${x.label}${x.a === x.b ? "" : `: ${rangeText(civilFromDays(x.a), civilFromDays(x.b))}`}`, "data-row": x.r.index }, words) as HTMLButtonElement;
    if (x.color) ev.style.setProperty("--v-tone", x.color);
    applyLook(ev, x.look);
    if (x.look.mark) ev.prepend(markOf(d));
    if (picks.get(recordsKey(this.p)) === x.r.index) ev.classList.add("is-picked");
    ev.addEventListener("click", (e) => {
      e.stopPropagation();
      if (Date.now() - this.dragEnded < 400) return;
      this.openSheet("edit", x.r, {});
    });
    return ev;
  }

  /** A month: a row a week, each record over several days one bar in it. */
  calMonth(items: CalItem[], anchor: number, c: CalCtx): void {
    const d = this.doc;
    const [y, m] = civilFromDays(anchor);
    const grid = h(d, "div", { class: "v-cal v-cal-month", role: "grid", "aria-label": `${MONTHS[m - 1]} ${y}` });
    grid.append(h(d, "div", { class: "v-cal-dows", role: "row" }, ...dayNames(c.first).map((w) => h(d, "div", { class: "v-dow", role: "columnheader" }, w))));
    for (const week of monthWeeks(y, m, c.first, daysInMonth)) {
      const bars = weekBars(items, week);
      const lanes = bars.reduce((n, b) => Math.max(n, b.lane + 1), 0);
      const row = h(d, "div", { class: "v-cal-week", role: "row", style: `--v-lanes:${lanes}` });
      for (let i = 0; i < 7; i++) {
        const day = week + i;
        const ymd = civilFromDays(day);
        const cell = h(d, "div", { class: `v-cal-day${ymd[1] === m ? "" : " v-out"}${day === c.today ? " v-today" : ""}`, role: "gridcell", "aria-label": isoDate(ymd), "data-day": day, style: `grid-column:${i + 1}` }, h(d, "span", { class: "v-daynum" }, String(ymd[2])));
        this.calAddOn(cell, day, null, c);
        row.append(cell);
      }
      for (const b of bars) {
        const x = b.item;
        const time = x.start !== null && x.a === x.b ? `${clock(x.start)} ` : "";
        const ev = this.calEvent(x, `${b.starts ? "" : "is-open-l"} ${b.ends ? "" : "is-open-r"} ${x.a === x.b ? "" : "is-span"}`, `${time}${x.label}`);
        ev.style.gridColumn = `${b.from + 1} / ${b.to + 2}`;
        ev.style.gridRow = String(b.lane + 2);
        this.calDrag(ev, x, c, "days");
        if (b.ends && !this.readonly && c.to >= 0) ev.append(this.calHandle(ev, x, c, "days"));
        row.append(ev);
      }
      grid.append(row);
    }
    this.body.append(grid);
  }

  /** A week or a day: records over whole days in a row on top, records with a time in the hours. */
  calHours(items: CalItem[], from: number, n: number, c: CalCtx): void {
    const d = this.doc;
    const grid = h(d, "div", { class: `v-cal v-cal-hours-view${n === 1 ? " is-day" : ""}`, role: "grid", style: `--v-days:${n}` });
    const head = h(d, "div", { class: "v-cal-dows", role: "row" }, h(d, "div", { class: "v-cal-gutter" }));
    for (let i = 0; i < n; i++) {
      const day = from + i;
      const ymd = civilFromDays(day);
      head.append(h(d, "div", { class: `v-dow${day === c.today ? " v-today" : ""}`, role: "columnheader" }, `${dayNames(0)[weekday(day)]} ${ymd[2]}`));
    }
    grid.append(head);
    // Records over whole days (no time, or more than one day): one bar each, in a row of their own.
    const allDay = items.filter((x) => x.start === null || x.a !== x.b);
    const bars = weekBars(allDay, from).filter((b) => b.from < n);
    const top = h(d, "div", { class: "v-cal-week v-cal-allday", role: "row", style: `--v-lanes:${bars.reduce((k, b) => Math.max(k, b.lane + 1), 0)}` }, h(d, "div", { class: "v-cal-gutter", style: "grid-column:1" }, "All day"));
    for (let i = 0; i < n; i++) {
      const cell = h(d, "div", { class: "v-cal-day", "data-day": from + i, role: "gridcell", "aria-label": isoDate(civilFromDays(from + i)), style: `grid-column:${i + 2}` });
      this.calAddOn(cell, from + i, null, c);
      top.append(cell);
    }
    for (const b of bars) {
      const ev = this.calEvent(b.item, `${b.starts ? "" : "is-open-l"} ${b.ends ? "" : "is-open-r"}`, b.item.label);
      ev.style.gridColumn = `${b.from + 2} / ${Math.min(b.to, n - 1) + 3}`;
      ev.style.gridRow = String(b.lane + 2);
      this.calDrag(ev, b.item, c, "days");
      top.append(ev);
    }
    grid.append(top);
    // The hours: a column a day, records placed by their time; side by side where they meet.
    const hours = h(d, "div", { class: "v-cal-hours", role: "presentation" });
    const gutter = h(d, "div", { class: "v-cal-gutter v-cal-times", "aria-hidden": "true" });
    for (let hr = 0; hr < 24; hr++) gutter.append(h(d, "span", { style: `--v-at:${hr}` }, `${hr}:00`));
    hours.append(gutter);
    for (let i = 0; i < n; i++) {
      const day = from + i;
      const col = h(d, "div", { class: `v-cal-col${day === c.today ? " v-today" : ""}`, "data-day": day, role: "gridcell", "aria-label": isoDate(civilFromDays(day)) });
      this.calAddOn(col, day, "hours", c);
      const timed = items.filter((x) => x.start !== null && x.a === x.b && x.a === day) as (CalItem & { start: number; end: number })[];
      for (const p of dayColumns(timed.map((x) => ({ item: x, from: x.start, to: x.end })))) {
        const x = p.item.item;
        const ev = this.calEvent(x, "is-timed", `${clock(x.start)} ${x.label}`);
        // Where and how long, in hours: the stylesheet turns them into pixels (`--v-hour`).
        ev.style.setProperty("--v-at", String(x.start / 60));
        ev.style.setProperty("--v-len", String((x.end - x.start) / 60));
        ev.style.left = `${(p.col * 100) / p.cols}%`;
        ev.style.width = `${100 / p.cols}%`;
        this.calDrag(ev, x, c, "minutes");
        if (!this.readonly) ev.append(this.calHandle(ev, x, c, "minutes"));
        col.append(ev);
      }
      if (day === c.today) {
        const now = new Date();
        col.append(h(d, "span", { class: "v-cal-now", "aria-hidden": "true", style: `--v-at:${(now.getHours() * 60 + now.getMinutes()) / 60}` }));
      }
      hours.append(col);
    }
    const scroll = h(d, "div", { class: "v-cal-scroll" }, hours);
    grid.append(scroll);
    this.body.append(grid);
    // Opens at the morning, or at the first record of the days shown.
    const firstAt = Math.min(8 * 60, ...items.filter((x) => x.start !== null && x.a >= from && x.a < from + n).map((x) => x.start as number));
    d.defaultView?.requestAnimationFrame(() => {
      const hour = parseFloat(d.defaultView?.getComputedStyle(hours).getPropertyValue("--v-hour") ?? "") || 44;
      scroll.scrollTop = Math.max(0, (firstAt / 60 - 0.5) * hour);
    });
  }

  /** An agenda: the days of four weeks that have records, each record a line; a phone's calendar. */
  calAgenda(items: CalItem[], anchor: number, c: CalCtx): void {
    const d = this.doc;
    const list = h(d, "div", { class: "v-cal v-cal-agenda", role: "list" });
    const end = anchor + 27;
    let any = false;
    for (let day = anchor; day <= end; day++) {
      // A record over several days shows on its first day, and on the agenda's first day while it lasts.
      const here = items.filter((x) => x.a === day || (day === anchor && x.a < anchor && x.b >= anchor)).sort((p, q) => (p.start ?? -1) - (q.start ?? -1));
      if (!here.length) continue;
      any = true;
      const ymd = civilFromDays(day);
      const add = !this.readonly && this.canAdd ? h(d, "button", { type: "button", class: "v-cal-add", "aria-label": `Add on ${isoDate(ymd)}` }, "+") : null;
      add?.addEventListener("click", () => this.openSheet("add", null, { [this.col(c.by).name]: isoDate(ymd) }));
      list.append(h(d, "div", { class: `v-cal-agenda-day${day === c.today ? " v-today" : ""}`, role: "heading", "aria-level": "4" }, `${dayNames(0)[weekday(day)]} ${ymd[2]} ${MONTHS[ymd[1] - 1]!.slice(0, 3)}`, day === c.today ? h(d, "span", { class: "v-cal-tag" }, "Today") : null, add));
      for (const x of here) {
        const when = x.a !== x.b ? rangeText(civilFromDays(x.a), civilFromDays(x.b)) : x.start !== null ? `${clock(x.start)}–${clock(x.end ?? x.start + 60)}` : "All day";
        const ev = this.calEvent(x, "v-cal-line", "");
        ev.setAttribute("role", "listitem");
        ev.append(h(d, "span", { class: "v-cal-when" }, when), h(d, "span", { class: "v-cal-what" }, x.label));
        list.append(ev);
      }
    }
    if (!any) list.append(h(d, "p", { class: "v-empty" }, "Nothing in these four weeks."));
    this.body.append(list);
  }

  /** A click on an empty day (or an hour of it) adds a record there, when records can be added. */
  calAddOn(el: HTMLElement, day: number, hours: "hours" | null, c: CalCtx): void {
    if (this.readonly || !this.canAdd) return;
    el.classList.add("is-addable");
    el.title = "Click to add a record here";
    el.addEventListener("click", (e) => {
      if ((e.target as Element).closest(".v-event") || Date.now() - this.dragEnded < 400) return;
      let value = isoDate(civilFromDays(day));
      if (hours) {
        const box = el.getBoundingClientRect();
        const hour = parseFloat(getComputedStyle(el).getPropertyValue("--v-hour")) || 44;
        value = withTime(value, day, snap(((e as MouseEvent).clientY - box.top) / hour * 60, 30));
      } else if (c.timed) value = withTime(value, day, 9 * 60);
      this.openSheet("add", null, { [this.col(c.by).name]: value });
    });
  }

  /**
   * Dragging a record on the calendar: to another day (`days`), or another time and day
   * (`minutes`). Written when dropped, as one change; Escape puts it back.
   */
  calDrag(ev: HTMLElement, x: CalItem, c: CalCtx, unit: "days" | "minutes", end = false): void {
    if (this.readonly) return;
    const d = this.doc;
    ev.addEventListener("pointerdown", (e) => {
      const pe = e as PointerEvent;
      if (pe.button !== 0) return;
      if (!end && (pe.target as Element).closest(".v-cal-handle")) return;
      pe.stopPropagation();
      const win = d.defaultView;
      if (!win) return;
      const dayAt = (px: number, py: number): number | null => {
        const hit = this.hitAt(px, py)?.closest?.("[data-day]");
        return hit && this.el.contains(hit) ? Number(hit.getAttribute("data-day")) : null;
      };
      const startDay = dayAt(pe.clientX, pe.clientY) ?? x.a;
      const y0 = pe.clientY;
      const hour = parseFloat(getComputedStyle(ev).getPropertyValue("--v-hour")) || 44;
      let moved = false;
      let dDays = 0;
      let dMins = 0;
      const show = (): void => {
        ev.classList.add("is-dragging");
        if (unit === "minutes") {
          if (end) ev.style.setProperty("--v-len", String(Math.max(15, (x.end ?? 0) - (x.start ?? 0) + dMins) / 60));
          else ev.style.setProperty("--v-shift", String(dMins / 60));
        }
        for (const cell of this.el.querySelectorAll<HTMLElement>("[data-day]")) {
          const day = Number(cell.getAttribute("data-day"));
          const a = end ? x.a : x.a + dDays;
          const b = Math.max(a, x.b + dDays);
          cell.classList.toggle("is-target", day >= a && day <= b && (unit === "days" || cell.classList.contains("v-cal-col")));
        }
      };
      const move = (m: PointerEvent): void => {
        if (!moved && Math.hypot(m.clientY - y0, m.clientX - pe.clientX) < 4) return;
        moved = true;
        const day = dayAt(m.clientX, m.clientY);
        if (day !== null) dDays = day - startDay;
        if (unit === "minutes") dMins = snap(((m.clientY - y0) / hour) * 60);
        show();
      };
      const stop = (drop: boolean): void => {
        win.removeEventListener("pointermove", move);
        win.removeEventListener("pointerup", up);
        win.removeEventListener("pointercancel", cancel);
        win.removeEventListener("keydown", key, true);
        ev.classList.remove("is-dragging");
        ev.style.removeProperty("--v-shift");
        for (const cell of this.el.querySelectorAll(".is-target")) cell.classList.remove("is-target");
        if (!moved) return;
        // Only the click this release makes is not a click: it comes before the next task.
        this.dragEnded = Date.now();
        win.setTimeout(() => (this.dragEnded = 0), 0);
        if (!drop || (dDays === 0 && dMins === 0)) {
          this.drawBodyKeepingScroll();
          return;
        }
        if (unit === "days") void this.calMove(x, c, end ? 0 : dDays, dDays, null);
        else void this.calMove(x, c, end ? 0 : dDays, end ? 0 : dDays, end ? { from: x.start ?? 0, to: Math.max((x.start ?? 0) + 15, (x.end ?? 0) + dMins) } : { from: (x.start ?? 0) + dMins, to: (x.end ?? 0) + dMins });
      };
      const up = (): void => stop(true);
      const cancel = (): void => stop(false);
      const key = (k: KeyboardEvent): void => {
        if (k.key !== "Escape") return;
        k.preventDefault();
        stop(false);
      };
      win.addEventListener("pointermove", move);
      win.addEventListener("pointerup", up);
      win.addEventListener("pointercancel", cancel);
      win.addEventListener("keydown", key, true);
    });
    // Alt+arrows: a day either way, a week (or, in the hours, 15 minutes) up and down.
    ev.setAttribute("data-local-keys", "Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown");
    ev.addEventListener("keydown", (e) => {
      const k = e as KeyboardEvent;
      if (!k.altKey || !/^Arrow/.test(k.key) || end) return;
      if (this.later(k, x.r, c.by)) return;
      k.preventDefault();
      const side = k.key === "ArrowLeft" ? -1 : k.key === "ArrowRight" ? 1 : 0;
      const upDown = k.key === "ArrowUp" ? -1 : k.key === "ArrowDown" ? 1 : 0;
      this.focus = { row: x.r.index, col: c.by };
      this.restoreFocus = true;
      if (unit === "minutes" && upDown) void this.calMove(x, c, 0, 0, { from: (x.start ?? 0) + upDown * 15, to: (x.end ?? 0) + upDown * 15 });
      else {
        const n = side + upDown * 7;
        void this.calMove(x, c, n, n, null);
      }
    });
  }

  /** The grip at a record's end: dragged, it changes how long the record is. */
  calHandle(ev: HTMLElement, x: CalItem, c: CalCtx, unit: "days" | "minutes"): HTMLElement {
    const grip = h(this.doc, "span", { class: `v-cal-handle is-${unit}`, "aria-hidden": "true", title: "Drag to change how long it is" });
    this.calDrag(grip, x, c, unit, true);
    void ev;
    return grip;
  }

  /**
   * Moves a calendar record: its start by `da` days and its end by `db` (dates written as links
   * keep being links, D225), or to the times of day `mins` (a date with a time keeps the way it
   * is written). One change, one undo step.
   */
  async calMove(x: CalItem, c: CalCtx, da: number, db: number, mins: { from: number; to: number } | null): Promise<void> {
    const r = x.r;
    if (mins === null && x.start === null) {
      // A one-day record given an end for the first time.
      if (x.one && c.to >= 0 && db !== da) {
        const changed: [number, string][] = [];
        if (da) changed.push([c.by, this.dateText(r, c.by, x.a + da, x.a + da)]);
        changed.push([c.to, isoDate(civilFromDays(Math.max(x.a + da, x.b + db)))]);
        return this.write("Move dates", r, changed);
      }
      // An end never goes before the start.
      return this.moveSpan(x, c.by, c.to, da, Math.max(db, x.a + da - x.b));
    }
    const changed: [number, string][] = [];
    const startText = this.written(r, c.by) || (r.cells[c.by] ?? "");
    const a = x.a + da;
    const from = mins ? Math.max(0, mins.from) : x.start;
    const nextStart = from === null ? withDay(startText, a) : withTime(startText, a, from);
    if (nextStart !== startText) changed.push([c.by, nextStart]);
    if (c.to >= 0 && (r.cells[c.to] ?? "").trim() !== "") {
      const endText = this.written(r, c.to) || (r.cells[c.to] ?? "");
      const b = Math.max(a, x.b + db);
      const endMins = mins ? Math.min(24 * 60 - 1, mins.to) : minutesOf(endText);
      const nextEnd = endMins === null ? withDay(endText, b) : withTime(endText, b, endMins);
      if (nextEnd !== endText) changed.push([c.to, nextEnd]);
    } else if (c.to >= 0 && mins && x.end !== null && mins.to - mins.from !== x.end - (x.start ?? 0)) {
      // A length given for the first time.
      changed.push([c.to, withTime(startText, a, Math.min(24 * 60 - 1, mins.to))]);
    }
    if (changed.length) await this.write(changed.length > 1 ? "Move dates" : "Change date", r, changed);
  }

  /** The column ending a range: the view's `to`, else (for a timeline) another date column. */
  endColumn(by: number, guess = false): number {
    const named = this.p.view.to ? this.table.index(this.p.view.to) : -1;
    if (named >= 0) return named;
    return guess ? this.p.columns.findIndex((c, i) => i !== by && c.type === "date") : -1;
  }

  /** Records' day spans (start to end, or the one day) and their lanes. */
  spans(dated: { r: Row; date: NonNullable<ReturnType<typeof parseDate>> }[], to: number): { r: Row; a: number; b: number; lane: number; one: boolean }[] {
    const out = dated.map((x) => {
      const a = daysFromCivil(...x.date.ymd);
      const end = to >= 0 ? parseDate(x.r.cells[to] ?? "") : null;
      const b = end ? Math.min(Math.max(a, daysFromCivil(...end.ymd)), a + 3660) : a;
      return { r: x.r, a, b, lane: 0, one: !end };
    });
    const order = [...out].sort((x, y) => x.a - y.a || y.b - x.b);
    const ends: number[] = [];
    for (const x of order) {
      let k = ends.findIndex((e) => e < x.a);
      if (k < 0) k = ends.length;
      ends[k] = x.b;
      x.lane = k;
    }
    return out;
  }

  // ---------------------------------------------------------------- timeline (gantt, D104)

  /** How many days a pixel is worth while a bar is dragged. */
  ganttScale = { lo: 0, days: 1 };

  drawGantt(rows: Row[]): void {
    const d = this.doc;
    const by = this.p.view.by !== null ? this.table.index(this.p.view.by) : this.p.columns.findIndex((c) => c.type === "date");
    if (by < 0) {
      this.drawItems(rows);
      return;
    }
    const to = this.endColumn(by, true);
    const group = this.p.view.group !== null ? this.table.index(this.p.view.group) : -1;
    const title = this.shown.find((i) => i !== by && i !== to && i !== group) ?? this.shown[0] ?? 0;
    const dated = rows.map((r) => ({ r, date: parseDate(r.cells[by] ?? "") })).filter((x) => x.date !== null) as { r: Row; date: NonNullable<ReturnType<typeof parseDate>> }[];
    const spans = this.spans(dated, to);
    // A plan (D220): what a record follows, how far along it is, its colour, and who clashes.
    const afterCol = afterColumn(this.p.columns);
    const progCol = progressColumn(this.p.columns);
    // The same colours as every view of these records: done green, doing the accent, blocked red… (D222, D259)
    const tones = this.tones("gantt", [group, title, afterCol]);
    const colourOf = (r: Row): string | null => tones.colorOf(r);
    const plan: Span[] = spans.map((x) => ({
      index: x.r.index,
      a: x.a,
      b: x.b,
      title: (x.r.cells[title] ?? "").trim(),
      group: group >= 0 ? (x.r.cells[group] ?? "").trim() : "",
      after: afterCol >= 0 ? namesIn(x.r.cells[afterCol] ?? "") : [],
    }));
    const found = linksOf(plan);
    // An `after` of another table's records (D228) names nothing here, and that is right.
    const unknown = afterCol >= 0 && this.col(afterCol).link ? [] : found.unknown;
    this.timelineStart = by;
    // A start written `&-2d` (D225) overlaps on purpose: it is not late.
    const overlapping = (i: number) => !!this.rows[i]?.linked?.get(by)?.startsWith("&");
    const links = found.links.map((l) => (l.late && overlapping(l.to) ? { ...l, late: false } : l));
    // A start written `&` with nothing in `after` waits for the record above (D225): an arrow too.
    const shownAt = new Set(spans.map((s) => s.r.index));
    for (const s of spans) {
      const waitsAbove = s.r.linked?.get(by)?.startsWith("&") && (afterCol < 0 || namesIn(s.r.cells[afterCol] ?? "").length === 0);
      if (waitsAbove && shownAt.has(s.r.index - 1)) links.push({ from: s.r.index - 1, to: s.r.index, late: false, by: 0 });
    }
    // The critical path (D226): what has no slack; the rest show how far they could slip.
    const off = this.daysOff;
    const slack = this.ganttCritical && links.length ? slackOf(plan, links.map((l) => ({ ...l, tied: !!this.rows[l.to]?.linked?.get(by)?.startsWith("&") })), (day) => isOff(day, off)) : null;
    const critical = new Set(slack ? [...slack].filter(([, n]) => n === 0).map(([i]) => i) : []);
    const clashes = group >= 0 ? clashesOf(plan) : [];
    const lateTo = new Set(links.filter((l) => l.late).map((l) => l.to));
    const clashing = new Set(clashes.flatMap((c) => [c.a, c.b]));
    const today = daysFromCivil(...localToday().ymd);
    // What the tasks wait for in another table (D228): its records as rows at the top, with
    // arrows into the tasks (bars numbered -1, -2 … so the arrows find them).
    const phases: { id: number; title: string; a: number; b: number; open: () => void }[] = [];
    const awaySource = afterCol >= 0 ? this.col(afterCol).link?.source : undefined;
    const awayView = awaySource ? viewNamed(awaySource, null, true) : null;
    if (awayView) {
      const odates = awayView.p.columns.map((c, i) => (c.type === "date" ? i : -1)).filter((i) => i >= 0);
      const otitle = titleColumn(awayView.p.columns);
      const wanted = new Set(spans.flatMap((s) => namesIn(s.r.cells[afterCol] ?? "").map((n) => n.toLowerCase())));
      for (const o of awayView.rows) {
        const name = (o.cells[otitle] ?? "").trim();
        if (!wanted.has(name.toLowerCase())) continue;
        const days = odates.map((c) => this.dayAt(o, c)).filter((x): x is number => x !== null);
        if (!days.length) continue;
        const v = awayView;
        phases.push({ id: -(phases.length + 1), title: name, a: Math.min(...days), b: Math.max(...days), open: () => v.openSheet("edit", o, {}) });
      }
      for (const s of spans) {
        for (const n of namesIn(s.r.cells[afterCol] ?? "")) {
          const ph = phases.find((p) => p.title.toLowerCase() === n.toLowerCase());
          if (ph) links.push({ from: ph.id, to: s.r.index, late: !this.rows[s.r.index]?.linked?.get(by)?.startsWith("&") && s.a <= ph.b, by: 0 });
        }
      }
    }
    const lo0 = [...spans, ...phases].reduce((m, x) => Math.min(m, x.a), Infinity);
    const hi0 = [...spans, ...phases].reduce((m, x) => Math.max(m, x.b), -Infinity);
    const lo = Number.isFinite(lo0) ? lo0 - 2 : today - 7;
    const hi = Number.isFinite(hi0) ? hi0 + 3 : today + 30;
    const days = hi - lo + 1;
    this.ganttScale = { lo, days };
    const pct = (day: number): string => `${(((day - lo) * 100) / days).toFixed(3)}%`;
    const chart = h(d, "div", { class: "v-gantt", role: "table", "aria-label": "Timeline" });
    // The axis: months, and weeks when the range is short.
    const axis = h(d, "div", { class: "v-g-row v-g-axis", role: "row" }, h(d, "span", { class: "v-g-label", role: "columnheader" }, this.col(title).name));
    const track = h(d, "span", { class: "v-g-track", role: "columnheader" });
    let [y, m] = civilFromDays(lo);
    // A label every 1, 2, 3, 6 or 12 months, so that each has room ("Sep 2027" needs about 64
    // pixels): the width a month gets is the zoom's, or the view's width when it all fits.
    const perDayPx = { fit: 0, weeks: 14, days: 44 }[this.ganttZoom] || Math.max(240, (this.el.clientWidth || 760) * 0.72) / days;
    const step = [1, 2, 3, 6, 12].find((n) => perDayPx * 30.4 * n >= 64) ?? 12;
    let lastYear: number | null = null;
    for (let guard = 0; guard < 400; guard++) {
      const first = daysFromCivil(y, m, 1);
      if (first > hi) break;
      if ((m - 1) % step === 0) {
        const at = Math.max(first, lo);
        // The first, partial month is named only when the next label does not begin close by.
        const nm = m + step;
        const next = daysFromCivil(nm > 12 ? y + 1 : y, nm > 12 ? nm - 12 : nm, 1);
        const cramped = at === lo && first < lo && (next - lo) * perDayPx < 64;
        if (!cramped) {
          // The year with the first label and wherever it changes.
          track.append(h(d, "span", { class: "v-g-month", style: `left:${pct(at)}` }, `${MONTHS[m - 1]?.slice(0, 3) ?? ""}${y !== lastYear ? ` ${y}` : ""}`));
          lastYear = y;
        }
      }
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    if (days <= 120) {
      for (let day = lo; day <= hi; day++) {
        if ((((day + 3) % 7) + 7) % 7 === 0) track.append(h(d, "span", { class: "v-g-week", style: `left:${pct(day)}`, "aria-hidden": "true" }));
      }
    }
    // A scale to read dates from, as fine as the width allows: each day's number (weekends
    // quieter) when a day has room for it, zoomed to days or fitted; else the day each week
    // starts on.
    const dayScale = days <= 800 && (this.ganttZoom === "days" || perDayPx >= 18);
    if (dayScale) {
      chart.classList.add("v-g-zoom-days");
      for (let day = lo; day <= hi; day++) {
        const weekend = (((day + 3) % 7) + 7) % 7 >= 5;
        track.append(h(d, "span", { class: `v-g-day${weekend ? " is-weekend" : ""}`, style: `left:${pct(day)};width:${(100 / days).toFixed(4)}%`, "aria-hidden": "true" }, String(civilFromDays(day)[2])));
      }
    } else if (days <= 400 && perDayPx * 7 >= 26) {
      chart.classList.add("v-g-zoom-days");
      for (let day = lo; day <= hi; day++) {
        if ((((day + 3) % 7) + 7) % 7 === 0) track.append(h(d, "span", { class: "v-g-wk", style: `left:${pct(day)}`, "aria-hidden": "true" }, String(civilFromDays(day)[2])));
      }
    }
    axis.append(track);
    chart.append(axis);
    if (today >= lo && today <= hi) chart.style.setProperty("--v-g-today", pct(today + 0.5));
    chart.classList.toggle("v-g-has-today", today >= lo && today <= hi);
    const rowFor = (x: (typeof spans)[number]): HTMLElement => {
      const label = x.r.cells[title] ?? "";
      const open = h(d, "button", { class: "v-g-label", type: "button", role: "rowheader", title: label }, label || "(untitled)");
      const lk = this.looks(x.r);
      applyLook(open, { ...lk, color: undefined });
      if (lk.mark) open.prepend(markOf(d));
      open.addEventListener("click", () => this.openSheet("edit", x.r, {}));
      const lane = h(d, "span", { class: "v-g-track", role: "cell" });
      const range = x.one ? `${isoDate(civilFromDays(x.a))}` : `${isoDate(civilFromDays(x.a))} to ${isoDate(civilFromDays(x.b))}`;
      const bar = h(d, "span", {
        class: x.one ? "v-g-milestone" : "v-g-bar",
        style: x.one ? `left:${pct(x.a + 0.5)}` : `left:${pct(x.a)};width:${(((x.b - x.a + 1) * 100) / days).toFixed(3)}%`,
        title: `${label}: ${range}`,
        role: "img",
        "aria-label": `${label}: ${range}`,
        tabindex: 0,
      });
      bar.setAttribute("data-bar", String(x.r.index));
      const colour = colourOf(x.r);
      if (colour) bar.style.setProperty("--v-g-c", colour);
      if (lateTo.has(x.r.index)) bar.classList.add("is-late");
      if (clashing.has(x.r.index)) bar.classList.add("is-clash");
      const free = slack?.get(x.r.index);
      if (slack && free === 0) bar.classList.add("is-critical");
      if (free) {
        // The days it could slip, as a faint tail: `free` working days after its end.
        let until = x.b;
        for (let n = 0; n < free && until - x.b < 4000; ) if (!isOff(++until, off)) n++;
        lane.append(h(d, "span", { class: "v-g-slack", style: `left:${pct(x.b + 1)};width:${(((until - x.b) * 100) / days).toFixed(3)}%`, title: `${free} working ${free === 1 ? "day" : "days"} of slack`, "aria-hidden": "true" }));
      }
      const done = progCol >= 0 ? progressOf(x.r.cells[progCol] ?? "") : null;
      const notes: string[] = [];
      if (done !== null) notes.push(`${Math.round(done * 100)}% done`);
      if (lateTo.has(x.r.index)) notes.push("starts before what it follows ends");
      if (clashing.has(x.r.index)) notes.push(`overlaps another of ${x.r.cells[group] ?? ""}`);
      if (slack && free === 0) notes.push("on the critical path");
      else if (free) notes.push(`${free} working ${free === 1 ? "day" : "days"} of slack`);
      if (notes.length) {
        bar.title += ` (${notes.join("; ")})`;
        bar.setAttribute("aria-label", bar.title);
      }
      if (!x.one) {
        if (done !== null) bar.append(h(d, "span", { class: "v-g-progress", style: `width:${(done * 100).toFixed(1)}%`, "aria-hidden": "true" }));
        bar.append(h(d, "span", { class: "v-g-text" }, label));
        if (!this.readonly) bar.append(h(d, "span", { class: "v-g-grip v-g-grip-a", "aria-hidden": "true" }), h(d, "span", { class: "v-g-grip v-g-grip-b", "aria-hidden": "true" }));
      }
      if (!this.readonly) this.dragBar(bar, lane, x, by, to);
      // A dot at its end: dragged onto another bar, that one waits for this one (D229).
      if (!this.readonly && afterCol >= 0 && !this.col(afterCol).link) {
        const dot = h(d, "span", { class: "v-g-connect", title: "Drag onto the task that waits for this one", "aria-hidden": "true" });
        bar.append(dot);
        this.connectFrom(dot, chart, x, by, to, afterCol);
      }
      // Its dates written as links (D225): the bar says so.
      const startLink = x.r.linked?.get(by);
      const endLink = to >= 0 ? x.r.linked?.get(to) : undefined;
      if (startLink?.startsWith("&")) bar.classList.add("is-chained");
      if (startLink || endLink) {
        // What it waits for in another table (D228) has no arrow here: the bar names it.
        const away = afterCol >= 0 ? this.col(afterCol).link?.source : undefined;
        const waits = away && startLink?.startsWith("&") && (x.r.cells[afterCol] ?? "").trim() ? `Waits for: ${(x.r.cells[afterCol] ?? "").trim()} (${away})` : "";
        bar.title += `\n${[startLink ? `Starts: ${linkSays(startLink)}` : "", endLink ? `Ends: ${linkSays(endLink)}` : "", waits].filter(Boolean).join("\n")}`;
        bar.setAttribute("aria-label", bar.title.replace(/\n/g, ". "));
      }
      bar.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        const me = e as MouseEvent;
        this.barMenu({ x: me.clientX, y: me.clientY }, bar, x, by, to, group);
      });
      bar.addEventListener("keydown", (e) => {
        const k = (e as KeyboardEvent).key;
        if (k === "ContextMenu" || (k === "F10" && (e as KeyboardEvent).shiftKey)) {
          e.preventDefault();
          const rb = bar.getBoundingClientRect();
          this.barMenu({ x: rb.left + 8, y: rb.bottom + 2 }, bar, x, by, to, group);
          return;
        }
        if (k === "Enter") this.openSheet("edit", x.r, {});
        if (this.readonly || (k !== "ArrowLeft" && k !== "ArrowRight")) return;
        e.preventDefault();
        const n = k === "ArrowLeft" ? -1 : 1;
        const shift = (e as KeyboardEvent).shiftKey && !x.one ? "end" : "move";
        void this.moveSpan(x, by, to, shift === "move" ? n : 0, n);
      });
      lane.append(bar);
      if (!this.readonly) {
        lane.addEventListener("dblclick", (e) => {
          if ((e.target as Element).closest(".v-g-bar, .v-g-milestone")) return;
          const r = lane.getBoundingClientRect();
          const day = lo + Math.floor((((e as MouseEvent).clientX - r.left) / r.width) * days);
          const preset: Record<string, string> = { [this.col(by).name]: isoDate(civilFromDays(day)) };
          if (to >= 0) preset[this.col(to).name] = isoDate(civilFromDays(day + 6));
          if (group >= 0) preset[this.col(group).name] = x.r.cells[group] ?? "";
          this.openSheet("add", null, preset);
        });
      }
      // On a narrow screen a record is two lines: its name and its days, then its bar, and
      // what it waits for in words under that (the arrows are not drawn there).
      const day = (n: number): string => {
        const [, mo, dd] = civilFromDays(n);
        return `${dd} ${MONTHS[mo - 1]?.slice(0, 3) ?? ""}`;
      };
      const sameMonth = civilFromDays(x.a)[1] === civilFromDays(x.b)[1];
      const when = h(d, "span", { class: "v-g-when", "aria-hidden": "true" }, x.one || x.a === x.b ? day(x.a) : sameMonth ? `${civilFromDays(x.a)[2]}–${day(x.b)}` : `${day(x.a)} – ${day(x.b)}`);
      const follows = plan.find((p) => p.index === x.r.index)?.after ?? [];
      const waits = follows.length ? h(d, "span", { class: `v-g-waits${lateTo.has(x.r.index) ? " is-late" : ""}`, "aria-hidden": "true" }, `after ${follows.join(", ")}${lateTo.has(x.r.index) ? " (starts before it ends)" : ""}`) : null;
      return h(d, "div", { class: "v-g-row", role: "row", "data-row": x.r.index }, open, when, lane, waits);
    };
    if (phases.length) {
      chart.append(h(d, "div", { class: "v-g-group", role: "row" }, h(d, "span", { role: "rowheader" }, `From ${awaySource}`)));
      for (const ph of phases) {
        const open = h(d, "button", { class: "v-g-label", type: "button", role: "rowheader", title: ph.title }, ph.title);
        open.addEventListener("click", ph.open);
        const range = `${isoDate(civilFromDays(ph.a))} to ${isoDate(civilFromDays(ph.b))}`;
        const pbar = h(d, "span", { class: "v-g-bar is-phase", style: `left:${pct(ph.a)};width:${(((ph.b - ph.a + 1) * 100) / days).toFixed(3)}%`, title: `${ph.title} (${awaySource}): ${range}`, role: "img", "aria-label": `${ph.title}, ${awaySource}: ${range}`, "data-bar": String(ph.id) }, h(d, "span", { class: "v-g-text" }, ph.title));
        pbar.addEventListener("dblclick", ph.open);
        chart.append(h(d, "div", { class: "v-g-row v-g-phase-row", role: "row" }, open, h(d, "span", { class: "v-g-track", role: "cell" }, pbar)));
      }
    }
    if (group >= 0) {
      for (const g of groupRows(spans.map((x) => x.r), this.col(group), group, false)) {
        // Workload: how many of the group's records each day holds, as one thin line of runs.
        const mine = spans.filter((s) => g.rows.includes(s.r));
        const load = workload(mine.map((s) => [s.a, s.b] as const));
        const busy = load.reduce((n, run) => n + (run.b - run.a + 1), 0);
        const double = load.filter((run) => run.n > 1).reduce((n, run) => n + (run.b - run.a + 1), 0);
        const summary = [`${g.rows.length} ${g.rows.length === 1 ? "record" : "records"}`, `${busy} ${busy === 1 ? "day" : "days"} busy`];
        if (double) summary.push(`${double} ${double === 1 ? "day" : "days"} double-booked`);
        chart.append(h(d, "div", { class: "v-g-group", role: "row" }, h(d, "span", { role: "rowheader" }, g.value || "(none)"), h(d, "span", { class: `v-g-load-sum${double ? " is-over" : ""}` }, summary.join(" · "))));
        // The line under a name shows only the days with more than one thing at once: a line
        // for every busy day repeats the bars under it.
        if (g.value && double) {
          const track = h(d, "span", { class: "v-g-track v-g-load-track", role: "cell", "aria-label": `Load of ${g.value}: ${summary.join(", ")}` });
          for (const run of load.filter((x) => x.n > 1)) {
            track.append(h(d, "span", { class: `v-g-load${run.n > 1 ? " is-over" : ""}`, style: `left:${pct(run.a)};width:${(((run.b - run.a + 1) * 100) / days).toFixed(3)}%`, title: `${isoDate(civilFromDays(run.a))}${run.b > run.a ? ` to ${isoDate(civilFromDays(run.b))}` : ""}: ${run.n} at once` }));
          }
          chart.append(h(d, "div", { class: "v-g-row v-g-load-row", role: "row" }, h(d, "span", { class: "v-g-label v-g-load-label", role: "rowheader", "aria-label": "Load" }), track));
        }
        for (const r of g.rows) {
          const x = spans.find((s) => s.r === r);
          if (x) chart.append(rowFor(x));
        }
      }
    } else {
      for (const x of spans) chart.append(rowFor(x));
    }
    if (spans.length === 0) chart.append(h(d, "p", { class: "v-empty" }, "No dated records"));
    // Zoom: the whole plan in the width, or a width per week or per day to scroll through.
    const perDay = { fit: 0, weeks: 14, days: 44 }[this.ganttZoom];
    // Zoomed in, the names keep a width of their own and stay at the left while the bars scroll.
    if (perDay) {
      chart.classList.add("is-zoomed");
      chart.style.minWidth = `calc(${days * perDay}px + 11em + 30px)`;
    }
    const scroll = h(d, "div", { class: "v-gantt-scroll" }, chart);
    const zooms = h(d, "div", { class: "v-seg", role: "group", "aria-label": "Zoom" });
    for (const [z, label] of [["fit", "Fit"], ["weeks", "Weeks"], ["days", "Days"]] as const) {
      const b = h(d, "button", { type: "button", "aria-pressed": String(this.ganttZoom === z) }, label);
      b.addEventListener("click", () => {
        this.ganttZoom = z;
        this.drawBodyKeepingScroll();
        if (z !== "fit") this.scrollGanttTo(today);
      });
      zooms.append(b);
    }
    const toToday = h(d, "button", { type: "button", class: "v-btn" }, "Today");
    toToday.addEventListener("click", () => {
      if (this.ganttZoom === "fit") {
        this.ganttZoom = "weeks";
        this.drawBodyKeepingScroll();
      }
      this.scrollGanttTo(today);
    });
    const bar = h(d, "div", { class: "v-g-tools" }, zooms, toToday);
    if (links.length) {
      const crit = h(d, "button", { type: "button", class: "v-btn", "aria-pressed": String(this.ganttCritical), title: "Mark what has no slack, and how far the rest could slip" }, "Critical path");
      crit.addEventListener("click", () => {
        this.ganttCritical = !this.ganttCritical;
        this.drawBodyKeepingScroll();
      });
      bar.append(crit);
    }
    if (links.length) bar.append(h(d, "span", { class: "v-g-legend-item" }, h(d, "i", { class: "v-g-key-arrow", "aria-hidden": "true" }), `${links.length} ${links.length === 1 ? "link" : "links"}${afterCol >= 0 ? ` from ${this.col(afterCol).name}` : ""}`));
    const key = this.toneLegend(tones);
    if (key) bar.append(key);
    this.body.append(bar, scroll);
    // The days picked on a map of the same records (or along the dates here) are shaded.
    const paintWindow = (): void => {
      const w = this.timeWindow;
      chart.classList.toggle("v-g-has-window", !!w);
      if (w) {
        chart.style.setProperty("--v-g-wa", pct(Math.max(lo, w[0])));
        chart.style.setProperty("--v-g-ww", `${(((Math.min(hi, w[1]) - Math.max(lo, w[0]) + 1) * 100) / days).toFixed(3)}%`);
      }
    };
    paintWindow();
    this.windowHook = paintWindow;
    this.brushAxis(track, lo, days, (w) => {
      this.setTimeWindow(w);
      paintWindow();
    });
    // What a record follows: an arrow from the end of one to the start of the other.
    // (Drawn with no links too: the same pass puts the names beside the short bars.)
    this.drawLinks(chart, links.map((l) => ({ ...l, critical: critical.has(l.from) && critical.has(l.to), ss: /^&s/i.test(this.rows[l.to]?.linked?.get(by) ?? "") })));
    const notes = h(d, "div", { class: "v-g-notes" });
    const late = links.filter((l) => l.late);
    if (late.length && !this.readonly) {
      const fix = h(d, "button", { type: "button", class: "v-btn" }, late.length === 1 ? "Move it after" : "Move them after");
      fix.addEventListener("click", () => void this.settlePlan(plan, spans, by, to));
      notes.append(h(d, "p", { class: "v-g-note is-warn" }, `${records(late.length)} ${late.length === 1 ? "starts" : "start"} before what ${late.length === 1 ? "it follows" : "they follow"} ends.`, " ", fix));
    } else if (late.length) notes.append(h(d, "p", { class: "v-g-note is-warn" }, `${records(late.length)} start before what they follow ends.`));
    if (clashes.length) {
      const nameOf = (i: number) => this.rows[i]?.cells[title] || "(untitled)";
      const list = clashes.slice(0, 4).map((c) => `${c.group}: ${nameOf(c.a)} and ${nameOf(c.b)}, ${c.days} ${c.days === 1 ? "day" : "days"}`);
      notes.append(h(d, "p", { class: "v-g-note is-warn" }, `Overlapping for the same ${this.col(group).name}: ${list.join("; ")}${clashes.length > 4 ? `, and ${clashes.length - 4} more` : ""}.`));
    }
    if (unknown.length) notes.append(h(d, "p", { class: "v-g-note" }, `${this.col(afterCol).name} names ${[...new Set(unknown)].slice(0, 3).map((n) => `“${n}”`).join(", ")}, which ${unknown.length === 1 ? "is" : "are"} not a record here.`));
    if (notes.childElementCount) this.body.append(notes);
    const undated = rows.length - dated.length;
    this.foot(rows, null, true);
    if (undated > 0) this.body.append(h(d, "div", { class: "v-foot" }, `${records(undated)} without a date`));
    if (!this.readonly) this.body.append(this.ganttHelp());
  }

  /** The timeline's moves, said once behind a "?" button (open while it is read). */
  ganttHelp(): HTMLElement {
    const d = this.doc;
    const map = linkedTo(this).some((v) => v instanceof View && v.st.kind === "map");
    const text = `Drag a bar to move it, its ends to change its dates; double-click an empty line to add.${map ? " Drag along the dates at the top to pick days for the map." : ""} Arrow keys move a focused bar a day (Shift: its end). Right-click a bar to add after it, chain it or keep its length.`;
    const hint = h(d, "p", { class: "v-g-help-text v-hint", hidden: this.ganttHelpOpen ? null : "" }, text);
    const btn = h(d, "button", { type: "button", class: "v-btn v-g-help", "aria-expanded": String(this.ganttHelpOpen), "aria-label": "How to change the timeline", title: "How to change the timeline" }, "?");
    btn.addEventListener("click", () => {
      this.ganttHelpOpen = !this.ganttHelpOpen;
      hint.hidden = !this.ganttHelpOpen;
      btn.setAttribute("aria-expanded", String(this.ganttHelpOpen));
    });
    return h(d, "div", { class: "v-foot v-g-help-row" }, btn, hint);
  }

  ganttHelpOpen = false;

  ganttZoom: "fit" | "weeks" | "days" = "fit";
  /** Whether the timeline marks its critical path and slack (D226). */
  ganttCritical = false;
  ganttObserver: ResizeObserver | null = null;

  scrollGanttTo(day: number): void {
    const sc = this.body.querySelector(".v-gantt-scroll") as HTMLElement | null;
    const chart = sc?.firstElementChild as HTMLElement | null;
    if (!sc || !chart) return;
    const track = chart.querySelector(".v-g-axis .v-g-track") as HTMLElement | null;
    if (!track) return;
    const share = (day - this.ganttScale.lo) / this.ganttScale.days;
    sc.scrollLeft = Math.max(0, track.offsetLeft + share * track.offsetWidth - sc.clientWidth / 3);
  }

  /** Dragging along the timeline's dates picks days (shared with maps); a click takes them away. */
  brushAxis(track: HTMLElement, lo: number, days: number, set: (w: [number, number] | null) => void): void {
    track.classList.add("v-g-brush");
    track.title = "Drag to pick days; the map of these records shows them";
    // The one pointer dragging: a second finger pressing meanwhile adds no second drag.
    let active: number | null = null;
    track.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || active !== null) return;
      active = e.pointerId;
      const r = track.getBoundingClientRect();
      const dayAt = (x: number) => lo + Math.max(0, Math.min(days - 1, Math.floor(((x - r.left) / Math.max(1, r.width)) * days)));
      const d0 = dayAt(e.clientX);
      let moved = false;
      track.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => {
        if (ev.pointerId !== active) return;
        if (!moved && Math.abs(ev.clientX - e.clientX) < 4) return;
        moved = true;
        const d1 = dayAt(ev.clientX);
        set([Math.min(d0, d1), Math.max(d0, d1)]);
      };
      const end = (ev: PointerEvent) => {
        if (ev.pointerId !== active) return false;
        active = null;
        track.removeEventListener("pointermove", move);
        track.removeEventListener("pointerup", up);
        track.removeEventListener("pointercancel", end);
        return true;
      };
      const up = (ev: PointerEvent) => {
        if (end(ev) && !moved) set(null);
      };
      track.addEventListener("pointermove", move);
      track.addEventListener("pointerup", up);
      // A press the system took away (a scroll, a call) ends the drag and picks nothing new.
      track.addEventListener("pointercancel", end);
    });
  }

  /**
   * A bar holds its name only when all of it fits: a name cut to three letters says nothing,
   * and the record's line already names it. On a narrow screen, where each name is on a line
   * above its bar, every bar is colour only.
   */
  placeBarLabels(chart: HTMLElement): void {
    for (const bar of Array.from(chart.querySelectorAll<HTMLElement>(".v-g-bar"))) {
      const text = bar.querySelector<HTMLElement>(".v-g-text");
      const track = bar.parentElement;
      if (!text || !track) continue;
      const t = track.getBoundingClientRect();
      // Not laid out (a test, a hidden tab): the names stay in their bars.
      if (!t.width) continue;
      const nr = track.parentElement?.querySelector<HTMLElement>(".v-g-label")?.getBoundingClientRect();
      const stacked = !!nr && nr.width >= 8 && nr.bottom <= t.top + 2;
      bar.classList.remove("is-bare");
      bar.classList.toggle("is-bare", stacked || text.scrollWidth > text.clientWidth + 1);
    }
  }

  /** Arrows between bars, drawn over the chart once it is laid out, again when it resizes. */
  drawLinks(chart: HTMLElement, links: readonly { from: number; to: number; late: boolean; critical?: boolean; ss?: boolean }[]): void {
    const d = this.doc;
    const NS = "http://www.w3.org/2000/svg";
    const svg = d.createElementNS(NS, "svg");
    svg.setAttribute("class", "v-g-links");
    svg.setAttribute("aria-hidden", "true");
    chart.append(svg);
    const draw = (): void => {
      if (!chart.isConnected) return;
      this.placeBarLabels(chart);
      const c = chart.getBoundingClientRect();
      svg.setAttribute("width", String(chart.scrollWidth));
      svg.setAttribute("height", String(chart.scrollHeight));
      const parts: string[] = [];
      // Same-looking heads in every timeline of the page, so a repeated id does no harm.
      const defs = `<defs><marker id="v-g-head" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" class="v-g-head"/></marker><marker id="v-g-head-late" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" class="v-g-head is-late"/></marker></defs>`;
      for (const l of links) {
        const a = chart.querySelector(`[data-bar="${l.from}"]`) as HTMLElement | null;
        const b = chart.querySelector(`[data-bar="${l.to}"]`) as HTMLElement | null;
        if (!a || !b) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const x1 = ra.right - c.left;
        const y1 = ra.top + ra.height / 2 - c.top;
        const x2 = rb.left - c.left;
        const y2 = rb.top + rb.height / 2 - c.top;
        let path: string;
        if (l.ss) {
          // Start to start (`&s`): out of the left of the first, round into the second.
          const sx = ra.left - c.left;
          const out = Math.min(sx, x2) - 8;
          path = `M${sx} ${y1}H${out}V${y2}H${x2 - 1}`;
        } else if (x2 - x1 >= 18) {
          // Out of the end of the first bar, across, and into the start of the second, with
          // the corners rounded.
          const mx = x1 + 9;
          const r = Math.min(5, Math.abs(y2 - y1) / 2);
          const s = y2 > y1 ? 1 : -1;
          path = r < 1 ? `M${x1} ${y1}H${x2 - 1}` : `M${x1} ${y1}H${mx - r}Q${mx} ${y1} ${mx} ${y1 + s * r}V${y2 - s * r}Q${mx} ${y2} ${mx + r} ${y2}H${x2 - 1}`;
        } else {
          // The second starts too close to the first's end (or before it): out of the end,
          // round between the rows, and into the second's start.
          const s = y2 > y1 ? 1 : -1;
          const mid = s > 0 ? ra.bottom - c.top + 5 : ra.top - c.top - 5;
          const ox = x1 + 9;
          const ix = x2 - 11;
          const r = 4;
          path = `M${x1} ${y1}H${ox - r}Q${ox} ${y1} ${ox} ${y1 + s * r}V${mid - s * r}Q${ox} ${mid} ${ox - r} ${mid}H${ix + r}Q${ix} ${mid} ${ix} ${mid + s * r}V${y2 - s * r}Q${ix} ${y2} ${ix + r} ${y2}H${x2 - 1}`;
        }
        parts.push(`<path class="v-g-link${l.late ? " is-late" : ""}${l.critical ? " is-critical" : ""}" data-from="${l.from}" data-to="${l.to}" d="${path}" marker-end="url(#v-g-head${l.late ? "-late" : ""})"/>`);
      }
      svg.innerHTML = defs + parts.join("");
    };
    this.ganttObserver?.disconnect();
    const win = d.defaultView;
    if (win && "ResizeObserver" in win) {
      this.ganttObserver = new win.ResizeObserver(() => draw());
      this.ganttObserver.observe(chart);
    }
    win?.requestAnimationFrame(draw);
    // Pointing at a bar lights up its arrows.
    chart.addEventListener("pointerover", (e) => {
      const bar = (e.target as Element).closest?.("[data-bar]");
      const i = bar?.getAttribute("data-bar") ?? null;
      for (const p of svg.querySelectorAll(".v-g-link")) p.classList.toggle("is-hot", i !== null && (p.getAttribute("data-from") === i || p.getAttribute("data-to") === i));
    });
  }

  /** Moves every late record, and those after it, to start the day after what it follows ends. */
  async settlePlan(plan: Span[], spans: { r: Row; a: number; b: number; one: boolean }[], by: number, to: number): Promise<void> {
    const moves = settle(plan);
    let n = 0;
    for (const [index, daysBy] of moves) {
      const x = spans.find((s) => s.r.index === index);
      if (!x) continue;
      await this.moveSpan(x, by, to, daysBy, daysBy);
      n++;
    }
    this.say(n ? `Moved ${records(n)} to start after what ${n === 1 ? "it follows" : "they follow"}.` : "Nothing to move.");
  }

  /** Drag a bar: its body moves both dates, an end moves one; one undo step when it lands. */
  dragBar(bar: HTMLElement, lane: HTMLElement, x: { r: Row; a: number; b: number; one: boolean }, by: number, to: number): void {
    bar.addEventListener("pointerdown", (e) => {
      const pe = e as PointerEvent;
      if (pe.button !== 0) return;
      pe.preventDefault();
      pe.stopPropagation();
      const grip = (pe.target as Element).closest(".v-g-grip");
      const mode = grip?.classList.contains("v-g-grip-a") ? "start" : grip ? "end" : "move";
      const width = lane.getBoundingClientRect().width || 1;
      const perDay = width / this.ganttScale.days;
      const startX = pe.clientX;
      const left0 = bar.style.left;
      const width0 = bar.style.width;
      let da = 0;
      let db = 0;
      bar.setPointerCapture(pe.pointerId);
      bar.classList.add("is-dragging");
      const move = (ev: PointerEvent): void => {
        const n = Math.round((ev.clientX - startX) / perDay);
        da = mode === "end" ? 0 : n;
        db = mode === "start" ? 0 : n;
        if (x.a + da > x.b + db) {
          if (mode === "start") da = x.b - x.a;
          else db = x.a - x.b;
        }
        const { lo, days } = this.ganttScale;
        const a = x.a + da;
        const b = x.b + db;
        bar.style.left = `${((((x.one ? a + 0.5 : a) - lo) * 100) / days).toFixed(3)}%`;
        if (!x.one) bar.style.width = `${(((b - a + 1) * 100) / days).toFixed(3)}%`;
        bar.title = x.one ? isoDate(civilFromDays(a)) : `${isoDate(civilFromDays(a))} to ${isoDate(civilFromDays(b))}`;
      };
      const up = (): void => {
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        bar.removeEventListener("pointercancel", cancel);
        bar.classList.remove("is-dragging");
        if (da === 0 && db === 0) {
          this.openSheet("edit", x.r, {});
          return;
        }
        void this.moveSpan(x, by, to, da, db);
      };
      const cancel = (): void => {
        bar.removeEventListener("pointermove", move);
        bar.removeEventListener("pointerup", up);
        bar.removeEventListener("pointercancel", cancel);
        bar.classList.remove("is-dragging");
        bar.style.left = left0;
        bar.style.width = width0;
      };
      bar.addEventListener("pointermove", move);
      bar.addEventListener("pointerup", up);
      bar.addEventListener("pointercancel", cancel);
    });
  }

  /**
   * Moves a record's start by `da` days and its end by `db` days, written back as one change.
   * Dates written as links (D225) stay links: a start after what it waits for gets a new gap,
   * an end counted from the start moves with it and is written only when the length changes.
   */
  async moveSpan(x: { r: Row; a: number; b: number; one: boolean }, by: number, to: number, da: number, db: number): Promise<void> {
    const changed: [number, string][] = [];
    const a = x.a + da;
    const b = x.b + db;
    if (da !== 0) changed.push([by, this.dateText(x.r, by, a, a)]);
    if (to >= 0 && !x.one) {
      if (this.endFollowsStart(x.r, to)) {
        if (da !== db) changed.push([to, this.dateText(x.r, to, b, a)]);
      } else if (db !== 0) changed.push([to, this.dateText(x.r, to, b, a)]);
    }
    if (changed.length === 0) return;
    // The days it moves to, so a link's bar is there at once: a second press before the engine
    // answers counts from the new day, not the old one.
    const days = new Map<number, number>([[by, a]]);
    if (to >= 0 && !x.one) days.set(to, b);
    await this.write(changed.length > 1 ? "Move dates" : "Change date", x.r, changed, days);
  }

  /**
   * Links two tasks by dragging (D229): from the dot at the end of one bar onto another. The
   * other then waits for it: its `after` names this one, and a start that was a date becomes
   * `&` (its length kept as an amount), so it moves when this one does. Dropped on a task that
   * already waits for it, the link is taken out.
   */
  connectFrom(dot: HTMLElement, chart: HTMLElement, x: { r: Row; a: number; b: number; one: boolean }, by: number, to: number, afterCol: number): void {
    dot.addEventListener("pointerdown", (e) => {
      const pe = e as PointerEvent;
      if (pe.button !== 0) return;
      pe.preventDefault();
      pe.stopPropagation();
      const d = this.doc;
      const NS = "http://www.w3.org/2000/svg";
      const box = chart.getBoundingClientRect();
      const dr = dot.getBoundingClientRect();
      const x0 = dr.left + dr.width / 2 - box.left;
      const y0 = dr.top + dr.height / 2 - box.top;
      const svg = d.createElementNS(NS, "svg");
      svg.setAttribute("class", "v-g-connecting");
      svg.setAttribute("width", String(chart.scrollWidth));
      svg.setAttribute("height", String(chart.scrollHeight));
      const line = d.createElementNS(NS, "path");
      svg.append(line);
      chart.append(svg);
      chart.classList.add("is-connecting");
      dot.setPointerCapture(pe.pointerId);
      let target: HTMLElement | null = null;
      const move = (ev: PointerEvent): void => {
        const b = chart.getBoundingClientRect();
        const x1 = ev.clientX - b.left;
        const y1 = ev.clientY - b.top;
        line.setAttribute("d", `M${x0} ${y0}C${x0 + 40} ${y0} ${x1 - 40} ${y1} ${x1} ${y1}`);
        const under = this.hitAt(ev.clientX, ev.clientY)?.closest?.("[data-bar]") as HTMLElement | null;
        const ok = under && under.getAttribute("data-bar") !== String(x.r.index) ? under : null;
        if (ok !== target) {
          target?.classList.remove("is-drop");
          target = ok;
          target?.classList.add("is-drop");
        }
      };
      const end = (): void => {
        dot.removeEventListener("pointermove", move);
        dot.removeEventListener("pointerup", up);
        dot.removeEventListener("pointercancel", end);
        svg.remove();
        chart.classList.remove("is-connecting");
        target?.classList.remove("is-drop");
      };
      const up = (): void => {
        const t = target;
        end();
        if (!t) return;
        const other = this.rows[Number(t.getAttribute("data-bar"))];
        const name = (x.r.cells[titleColumn(this.p.columns)] ?? "").trim();
        if (!other || !name) return;
        const had = namesIn(this.written(other, afterCol)).some((n) => n.toLowerCase() === name.toLowerCase());
        const changed: [number, string][] = [[afterCol, toggledAfter(this.written(other, afterCol), name)]];
        if (!had && !other.linked?.has(by)) {
          changed.push([by, "&"]);
          // Its length stays: an end that was a date is counted from the start.
          const a = this.dayAt(other, by);
          const b = to >= 0 ? this.dayAt(other, to) : null;
          if (to >= 0 && a !== null && b !== null && !other.linked?.has(to)) {
            const off = this.daysOff;
            changed.push([to, !isOff(a, off) && !isOff(b, off) ? `+${workDaysBetween(a, b, off)}wd` : `+${b - a}d`]);
          }
        }
        void this.write(had ? "Take out a link" : "Link tasks", other, changed).then(() => this.say(had ? `${other.cells[titleColumn(this.p.columns)] ?? ""} no longer waits for ${name}.` : `${other.cells[titleColumn(this.p.columns)] ?? ""} now waits for ${name}.`));
      };
      dot.addEventListener("pointermove", move);
      dot.addEventListener("pointerup", up);
      dot.addEventListener("pointercancel", end);
    });
  }

  /** The date column before `c` (the one a `+4wd` in `c` counts from), or -1. */
  dateBefore(c: number): number {
    for (let i = c - 1; i >= 0; i--) if (this.col(i).type === "date") return i;
    return -1;
  }

  /** Whether `r`'s end is written as an amount after its own start (`+4wd`, D225). */
  endFollowsStart(r: Row, to: number): boolean {
    const raw = r.linked?.get(to);
    const l = raw ? parseLink(raw) : null;
    return !!l && !l.after && this.dateBefore(to) >= 0;
  }

  /** A cell's date as a day number, or null. */
  dayAt(r: Row | undefined, c: number): number | null {
    const v = c >= 0 ? parseDate(r?.cells[c] ?? "") : null;
    return v ? daysFromCivil(...v.ymd) : null;
  }

  /**
   * When what `r` waits for ends (D225), as the engine reads it: the latest last date of the
   * records its `after` names, else of the record above. Null when there is none.
   */
  waitEnd(r: Row, from: "end" | "start" = "end"): number | null {
    const dates = this.p.columns.map((c, i) => (c.type === "date" ? i : -1)).filter((i) => i >= 0);
    if (from === "start") dates.reverse();
    const lastOf = (o: Row): number | null => {
      for (let k = dates.length - 1; k >= 0; k--) {
        const day = this.dayAt(o, dates[k] as number);
        if (day !== null) return day;
      }
      return null;
    };
    const afterCol = afterColumn(this.p.columns);
    const names = afterCol >= 0 ? namesIn(r.cells[afterCol] ?? "").map((n) => n.toLowerCase()) : [];
    // An `after` that is a `choice(from phases.name)` (D228): those records, in their own view.
    const source = afterCol >= 0 ? this.col(afterCol).link?.source : undefined;
    if (source && names.length) {
      const other = viewNamed(source, null, true);
      if (!other) return null;
      const odates = other.p.columns.map((c, i) => (c.type === "date" ? i : -1)).filter((i) => i >= 0);
      if (from === "start") odates.reverse();
      let day: number | null = null;
      for (const name of names) {
        const o = other.rows.find((x) => x.cells.some((c) => c.trim().toLowerCase() === name));
        if (!o) return null;
        let last: number | null = null;
        for (let k = odates.length - 1; k >= 0 && last === null; k--) last = this.dayAt(o, odates[k] as number);
        if (last === null) return null;
        day = day === null ? last : Math.max(day, last);
      }
      return day;
    }
    const title = titleColumn(this.p.columns);
    const before = names.length ? this.rows.filter((o) => o !== r && names.includes((o.cells[title] ?? "").trim().toLowerCase())) : r.index > 0 ? [this.rows[r.index - 1]] : [];
    let end: number | null = null;
    for (const o of before) {
      const day = o ? lastOf(o) : null;
      if (day === null) return null;
      end = end === null ? day : Math.max(end, day);
    }
    return end;
  }

  /**
   * What to write in date cell `c` of `r` to put it on `day`: the date, or, when the cell is
   * written as a link (D225), the same kind of link with a new amount. `start` is the record's
   * start as it will be (an end counted from it).
   */
  dateText(r: Row, c: number, day: number, start: number): string {
    const iso = isoDate(civilFromDays(day));
    const raw = r.linked?.get(c);
    const l = raw ? parseLink(raw) : null;
    if (!l) return iso;
    const first = this.p.columns.findIndex((col) => col.type === "date");
    const before = this.dateBefore(c);
    const from = l.start ? this.waitEnd(r, "start") : l.after ? this.waitEnd(r) : c === first ? this.dayAt(this.rows[r.index - 1], c) : before >= 0 ? (before === this.timelineStart ? start : this.dayAt(r, before)) : null;
    if (from === null) return iso;
    const off = this.daysOff;
    // Working days that land on a day off are said in days instead.
    return relink(l, from, day, off) ?? relink({ ...l, amount: { n: 0, unit: "d" } }, from, day, off) ?? iso;
  }

  /** The column the timeline starts its bars at (its `by`), while one is drawn. */
  timelineStart = -1;

  /** The menu of a bar (right-click, the menu key, Shift-F10): add, chain, keep, move, delete. */
  barMenu(at: { x: number; y: number }, bar: HTMLElement, x: { r: Row; a: number; b: number; one: boolean }, by: number, to: number, group: number): void {
    const d = this.doc;
    this.el.querySelector(".v-bar-menu")?.remove();
    const r = x.r;
    const afterCol = afterColumn(this.p.columns);
    const title = (r.cells[titleColumn(this.p.columns)] ?? "").trim();
    const startLink = r.linked?.get(by);
    const chained = !!startLink && !!parseLink(startLink)?.after;
    const keeps = to >= 0 && !x.one && this.endFollowsStart(r, to);
    const len = x.b - x.a;
    const off = this.daysOff;
    const workingLength = !isOff(x.a, off) && !isOff(x.b, off);
    const lengthLink = workingLength ? `+${workDaysBetween(x.a, x.b, off)}wd` : `+${len}d`;
    type Item = { label: string; hint?: string; run: () => void } | "-";
    const items: Item[] = [{ label: "Open record", hint: "Enter", run: () => this.openSheet("edit", r, {}) }];
    if (!this.readonly) {
      items.push("-");
      const preset: Record<string, string> = {};
      if (afterCol >= 0 && title) {
        preset[this.col(afterCol).name] = title;
        preset[this.col(by).name] = "&";
      } else preset[this.col(by).name] = isoDate(civilFromDays(x.b + 1));
      if (to >= 0 && !x.one) preset[this.col(to).name] = lengthLink;
      if (group >= 0) preset[this.col(group).name] = r.cells[group] ?? "";
      items.push({ label: "Add a task after this", hint: afterCol >= 0 ? "&" : undefined, run: () => this.openSheet("add", null, preset) });
      if (!chained && (afterCol >= 0 || r.index > 0)) {
        items.push({
          label: "Start after what it waits for",
          hint: "&",
          run: () => {
            const changed: [number, string][] = [[by, "&"]];
            // Its length stays: an end that was a date is counted from the start.
            if (to >= 0 && !x.one && !keeps) changed.push([to, lengthLink]);
            void this.write("Start after what it waits for", r, changed);
          },
        });
      }
      if (to >= 0 && !x.one && !keeps) items.push({ label: "Keep its length when moved", hint: lengthLink, run: () => void this.write("Keep its length", r, [[to, lengthLink]]) });
      if (r.linked?.size) {
        items.push({
          label: "Fix its dates",
          hint: "no links",
          run: () => {
            const changed: [number, string][] = [...r.linked!.keys()].map((c) => [c, r.cells[c] ?? ""]);
            void this.write("Fix the dates", r, changed);
          },
        });
      }
      items.push("-");
      const today = daysFromCivil(...localToday().ymd);
      items.push({ label: "Move a week earlier", run: () => void this.moveSpan(x, by, to, -7, -7) });
      items.push({ label: "Move a week later", run: () => void this.moveSpan(x, by, to, 7, 7) });
      if (today !== x.a) items.push({ label: "Start today", run: () => void this.moveSpan(x, by, to, today - x.a, today - x.a) });
      items.push("-");
      items.push({ label: "Delete", run: () => void this.remove(r) });
    }
    const box = h(d, "div", { class: "v-menu v-bar-menu", role: "menu", "aria-label": title || "Record" });
    const buttons: HTMLElement[] = [];
    const close = (focus: boolean): void => {
      d.removeEventListener("pointerdown", away, true);
      box.remove();
      if (focus && bar.isConnected) bar.focus();
    };
    const away = (e: Event): void => {
      if (!box.isConnected) return void d.removeEventListener("pointerdown", away, true);
      if (!(e.target as Element | null)?.closest?.(".v-bar-menu")) close(false);
    };
    for (const it of items) {
      if (it === "-") {
        box.append(h(d, "div", { class: "v-menu-sep", role: "separator" }));
        continue;
      }
      const b = h(d, "button", { type: "button", class: "v-menu-item", role: "menuitem", tabindex: "-1" }, h(d, "span", {}, it.label), it.hint ? h(d, "span", { class: "v-menu-hint" }, it.hint) : "");
      b.addEventListener("click", () => {
        close(true);
        it.run();
      });
      buttons.push(b);
      box.append(b);
    }
    box.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      e.stopPropagation();
      const i = buttons.indexOf(d.activeElement as HTMLElement);
      if (k === "Escape") close(true);
      else if (k === "ArrowDown" || k === "ArrowUp") {
        e.preventDefault();
        buttons[(i + (k === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
      } else if (k === "Home" || k === "End") {
        e.preventDefault();
        buttons[k === "Home" ? 0 : buttons.length - 1]?.focus();
      }
    });
    for (const type of ["click", "pointerdown", "contextmenu"]) box.addEventListener(type, (e) => e.stopPropagation());
    this.el.append(box);
    const host = this.el.getBoundingClientRect();
    const w = box.offsetWidth || 240;
    const hgt = box.offsetHeight || 300;
    box.style.left = `${Math.max(4, Math.min(at.x - host.left, host.width - w - 4))}px`;
    box.style.top = `${Math.max(4, at.y - host.top)}px`;
    // Above the pointer when there is no room under it in the window.
    const win = d.defaultView;
    if (win && at.y + hgt > win.innerHeight) box.style.top = `${Math.max(4, at.y - host.top - hgt)}px`;
    d.addEventListener("pointerdown", away, true);
    buttons[0]?.focus();
  }

  // ---------------------------------------------------------------- the record form

  drawForm(): void {
    // A form drawn again (the text changed: a line of it was edited, say) comes back as it
    // was filled; calculated fields take the record's new values.
    const was = this.sheet ? null : memory.get(this.key)?.form;
    if (was) {
      const row = was.index === null ? null : (this.rows[was.index] ?? null);
      const values = { ...was.values };
      if (row) for (const [i, c] of this.p.columns.entries()) if (c.calc !== undefined) values[c.name] = row.cells[i] ?? "";
      if (was.index === null || row) this.sheet = { mode: row ? "edit" : "add", row, values };
    }
    if (!this.sheet) this.sheet = this.blank();
    this.body.append(this.sheetPanel(true));
    this.save();
  }

  openSheet(mode: "add" | "edit", row: Row | null, preset: Record<string, string>): void {
    // Fixed records (a query's results) are not edited here: a record opens where it comes from.
    if (this.fixed) {
      if (mode === "edit" && row) this.revealRow(row);
      return;
    }
    const values: Record<string, string> = mode === "add" ? { ...this.defaults(), ...preset } : { ...preset };
    if (row) for (const [i, c] of this.p.columns.entries()) values[c.name] = this.written(row, i);
    this.sheet = { mode, row, values };
    this.render();
    (this.el.querySelector(".v-sheet input, .v-sheet select") as HTMLElement | null)?.focus();
  }

  sheetPanel(inline = false): HTMLElement {
    const d = this.doc;
    const sheet = this.sheet as NonNullable<View["sheet"]>;
    const form = h(d, "form", { class: "v-sheet", "aria-label": sheet.mode === "add" ? "New record" : "Edit record" });
    const where = this.p.source.name ?? this.p.source.file ?? "the data";
    // A form view's heading names the table, and the picker beside it the record; a record
    // opened over another view says what is being done to it.
    const head = h(
      d,
      "div",
      { class: "v-sheet-head" },
      // A table's name reads as a heading ("Jobs"); a file's path stays as it is written.
      inline ? h(d, "h4", {}, this.p.view.title ?? (this.p.source.name ? labelOf(this.p.source.name) : where)) : h(d, "h4", {}, sheet.mode === "add" ? "New record" : "Edit record", sheet.mode === "add" ? h(d, "span", { class: "v-sheet-in" }, ` in ${where}`) : null),
    );
    form.append(head);
    if (inline && this.rows.length > 0) {
      const pick = h(d, "select", { class: "v-select", "aria-label": "Record to edit" }) as HTMLSelectElement;
      pick.append(h(d, "option", { value: "" }, "A new record"));
      const first = this.shown[0] ?? 0;
      for (const r of this.rows) pick.append(h(d, "option", { value: String(r.index) }, r.cells[first] || `Record ${r.index + 1}`));
      pick.value = sheet.row ? String(sheet.row.index) : "";
      pick.addEventListener("change", () => {
        const r = this.rows[Number(pick.value)];
        if (pick.value === "" || !r) this.openSheet("add", null, {});
        else this.openSheet("edit", r, {});
      });
      head.append(pick);
    }
    // Calculated fields follow what is typed (D171), lookups included where the linked
    // records came along.
    const live = formCalculator(this.p.columns);
    // What a field that follows a value says about it (D175), by column.
    const sources = new Map<number, (source: string) => void>();
    const recalc = (first = false): void => {
      if (!live) return;
      const cells = this.p.columns.map((c, k) => {
        const v = sheet.values[c.name] ?? "";
        return c.type === "date" && c.calc === undefined ? this.typedDate(k, v, sheet.row?.cells[k] ?? "", sheet.row?.linked?.has(k)) : v;
      });
      live.run(cells, this.todayDay, this.daysOff);
      for (const k of live.cols) {
        // As the form opens, a value only the engine can work out is left as it came.
        if (first && (cells[k] ?? "") === "") continue;
        const out = inputs.get(k);
        sheet.values[this.col(k).name] = cells[k] ?? "";
        if (out) out.value = cells[k] ?? "";
      }
      for (const k of live.follows) sources.get(k)?.(live.source(k, cells, this.todayDay, this.daysOff));
    };
    const inputs = new Map<number, HTMLInputElement | HTMLSelectElement>();
    const cols = inline ? this.shown : this.p.columns.map((_, i) => i);
    // A layout (D170): lines of fields side by side, under their group's heading. A record
    // opened from another view shows every column, so the ones the layout leaves out follow.
    const lines: { group: string | null; cols: number[]; records?: string; test?: Test }[] = [];
    this.groupIf.clear();
    for (const l of this.p.view.layout ?? []) {
      const at = l.fields.map((n) => this.table.index(n)).filter((i) => i >= 0);
      const test = l.if ? { test: l.if.test } : {};
      // A group shown on a test (D210): each of its fields is shown on it too.
      if (l.if) for (const i of at) this.groupIf.set(i, l.if.test);
      if (l.records !== undefined) lines.push({ group: l.group, cols: [], records: l.records, ...test });
      else if (at.length) lines.push({ group: l.group, cols: at, ...test });
    }
    if (lines.length && !inline) {
      const used = new Set(lines.flatMap((l) => l.cols));
      for (const i of cols) if (!used.has(i)) lines.push({ group: null, cols: [i] });
    }
    const laid = lines.length > 0;
    const fields = h(d, "div", { class: laid ? "v-fields is-laid" : "v-fields" });
    const checks = new Map<number, (show: boolean) => boolean>();
    const els = new Map<number, HTMLElement>();
    let conditions = (): void => undefined;
    let refresh = (): void => undefined;
    // After the conditions: which step and section show (set once the steps are known).
    let reshow = (): void => undefined;
    const make = (i: number): HTMLElement => {
      const col = this.col(i);
      const input = this.input(i, sheet.values[col.name] ?? "");
      if (col.placeholder && input instanceof HTMLInputElement && input.type !== "checkbox") input.placeholder = col.placeholder;
      // Whether the field holds what its column takes; with `show`, it says what is wrong.
      const judge = (show: boolean): boolean => {
        if (field.hidden || col.calc !== undefined) return true;
        const v = (sheet.values[col.name] ?? "").trim();
        // A date's short form shows the date it stands for.
        const current = sheet.row?.cells[i] ?? "";
        const read = col.type === "date" && v !== "" ? this.typedDate(i, v, current, sheet.row?.linked?.has(i)) : v;
        const missing = v === "" && col.required === true;
        const bad = missing || (v !== "" && !accepts(col, read));
        if (show) {
          field.classList.toggle("is-bad", bad);
          const note = bad ? null : caution(col, read);
          field.classList.toggle("is-warn", note !== null);
          err.textContent = missing ? "Required" : bad ? badMessage(col, v) : (note ?? (read !== v ? `→ ${read}` : ""));
        }
        return !bad;
      };
      input.addEventListener("input", () => {
        sheet.values[col.name] = input instanceof HTMLInputElement && input.type === "checkbox" ? (input.checked ? this.boolWord(true) : this.boolWord(false)) : input.value;
        judge(true);
        linked();
        recalc();
        conditions();
        reshow();
        this.save();
      });
      input.addEventListener("change", () => input.dispatchEvent(new Event("input")));
      const err = h(d, "span", { class: "v-error", "aria-live": "polite" });
      // The record a linked value names (D171): a few of its other fields, under the field.
      const peek = col.link?.peek;
      // `linked card` shows all of it, as a small card; `linked none` shows nothing (D213).
      const how = this.p.view.linked ?? "line";
      const about = peek && how !== "none" ? h(d, "span", { class: how === "card" ? "v-linked v-linked-card" : "v-linked" }) : null;
      const linked = (): void => {
        if (!about || !peek || !col.link) return;
        const key = (sheet.values[col.name] ?? "").trim();
        const record = peek.records[col.link.at.findIndex(([v]) => v === key)];
        const parts = (record ?? []).map((cell, k) => [peek.columns[k] ?? "", cell.trim()] as const).filter(([name, cell]) => cell !== "" && cell !== key && name !== "");
        about.replaceChildren(...parts.slice(0, how === "card" ? 12 : 3).map(([name, cell]) => h(d, "span", {}, h(d, "em", {}, labelOf(name)), ` ${cell}`)));
      };
      linked();
      // A field that follows a value (D175): empty, it shows that value; typed over, it says
      // what the value would be, with a way back.
      const origin = col.follows !== undefined ? h(d, "span", { class: "v-source" }) : null;
      if (origin && col.follows !== undefined) {
        const from = col.follows;
        sources.set(i, (source) => {
          const typedOver = input.value.trim() !== "";
          if (input instanceof HTMLInputElement && input.type !== "checkbox") input.placeholder = source;
          field.classList.toggle("is-over", typedOver);
          if (!typedOver) {
            origin.replaceChildren(`From ${from}`);
            return;
          }
          const reset = h(d, "button", { type: "button", class: "v-reset" }, "Reset");
          reset.addEventListener("click", () => {
            input.value = "";
            input.dispatchEvent(new Event("input"));
            input.focus();
          });
          origin.replaceChildren(`Typed here. ${from} gives ${source === "" ? "nothing" : source}. `, reset);
        });
      }
      const check = input instanceof HTMLInputElement && input.type === "checkbox";
      const name = h(d, "span", { class: "v-label" }, `${labelOf(col.name)}${col.required ? " " : ""}`, col.required ? h(d, "span", { class: "v-req", title: "Required" }, "*") : null);
      const help = col.help ? h(d, "span", { class: "v-help" }, col.help) : null;
      const control = check ? input : this.dress(i, input);
      // A switch sits before its name, on one line.
      // Buttons side by side and stars name themselves: a label would name the hidden input.
      // A pad to sign on is no label either: a click on it would press its Clear.
      const own = control.querySelector('[role="radiogroup"]') !== null || control.classList.contains("v-sig");
      const field = check ? h(d, "label", { class: "v-field is-check" }, h(d, "span", { class: "v-check" }, control, name), help, err) : h(d, own || origin ? "div" : "label", { class: col.calc !== undefined ? "v-field is-calc" : "v-field" }, name, control, about, origin, help, err);
      inputs.set(i, input);
      checks.set(i, judge);
      els.set(i, field);
      return field;
    };
    // The record as the form holds it: dates read, and nothing in a field its test hides.
    const collect = (): Record<string, string> => {
      const values = { ...sheet.values };
      for (const [i, input] of inputs) {
        const col = this.col(i);
        values[col.name] = input instanceof HTMLInputElement && input.type === "checkbox" ? (input.checked ? this.boolWord(true) : this.boolWord(false)) : this.typedDate(i, input.value, sheet.row?.cells[i] ?? "", sheet.row?.linked?.has(i));
        if (els.get(i)?.hidden && col.calc === undefined) values[col.name] = "";
      }
      return values;
    };
    if (!laid) for (const i of cols) fields.append(make(i));
    type FormSet = { name: string; box: HTMLElement; legend: HTMLElement; cols: number[]; test?: Test };
    const sets: FormSet[] = [];
    let box: HTMLElement = fields;
    let open: string | null = null;
    for (const l of lines) {
      if (l.group !== open) {
        open = l.group;
        if (l.group === null) box = fields;
        else {
          const legend = h(d, "legend", {}, l.group);
          box = h(d, "fieldset", { class: "v-set" }, legend);
          fields.append(box);
          sets.push({ name: l.group, box, legend, cols: [], ...(l.test ? { test: l.test } : {}) });
        }
      }
      if (box !== fields) sets[sets.length - 1]?.cols.push(...l.cols);
      if (l.records !== undefined) {
        box.append(this.linesPanel(l.records, sheet, collect));
        continue;
      }
      const line = h(d, "div", { class: "v-line" });
      for (const i of l.cols) line.append(make(i));
      box.append(line);
    }
    // Fields shown only on a test (`if`, D174) follow what is typed; a line with none is gone.
    conditions = (): void => {
      const cells = this.p.columns.map((c) => sheet.values[c.name] ?? "");
      for (const [i, el] of els) el.hidden = !this.shownFor(this.col(i), cells);
      for (const line of Array.from(fields.querySelectorAll(".v-line"))) (line as HTMLElement).hidden = Array.from(line.children).every((c) => (c as HTMLElement).hidden);
      // A group none of whose fields apply is gone too, heading and all (D174).
      for (const s of sets) {
        // So is a group whose own test does not hold (D210), lines of records and all.
        const off = s.test !== undefined && !evaluate(s.test, cells, this.table, localToday(), this.daysOff);
        const none = off || (s.cols.length > 0 && s.cols.every((i) => els.get(i)?.hidden === true));
        if (none) empty.add(s);
        else empty.delete(s);
        s.box.hidden = none;
      }
    };
    const empty = new Set<FormSet>();
    conditions();
    recalc(true);
    // How the groups are gone through (D174): `sections` folds all but the one worked in;
    // `steps` shows one step at a time, the next one open once this one holds what it must.
    // A group named `Step > Section` is a section of a step.
    const flow = laid && sets.length > 1 ? this.p.view.flow : undefined;
    const steps: { name: string; sets: FormSet[] }[] = [];
    for (const s of sets) {
      const name = flow === "steps" ? (s.name.split(" > ")[0] ?? s.name) : "";
      const last = steps[steps.length - 1];
      if (last && last.name === name) last.sets.push(s);
      else steps.push({ name, sets: [s] });
    }
    const spot = `${this.key}|${sheet.row?.index ?? "new"}`;
    const at = formAt.get(spot) ?? { step: 0, section: 0 };
    const holds = (s: FormSet, show: boolean): boolean => s.cols.map((i) => checks.get(i)?.(show) ?? true).every(Boolean);
    const stepHolds = (k: number, show: boolean): boolean => (steps[k]?.sets ?? []).map((s) => holds(s, show)).every(Boolean);
    const folds = new Map<FormSet, { button: HTMLElement; summary: HTMLElement; state: HTMLElement }>();
    const bar = flow === "steps" ? h(d, "div", { class: "v-steps", role: "tablist", "aria-label": "Steps" }) : null;
    const tabs: HTMLButtonElement[] = [];
    const save = h(d, "button", { class: "v-btn v-primary", type: "submit" }, sheet.mode === "add" ? "Add record" : "Save");
    const back = h(d, "button", { class: "v-btn", type: "button" }, "Back");
    const next = h(d, "button", { class: "v-btn", type: "button" }, "Next");
    // A step none of whose groups apply is passed over.
    const gone = (k: number): boolean => (steps[k]?.sets ?? []).every((s) => empty.has(s));
    const stepAfter = (k: number, by: 1 | -1): number => {
      let to = k + by;
      while (to >= 0 && to < steps.length && gone(to)) to += by;
      return to;
    };
    const last = (): boolean => stepAfter(at.step, 1) >= steps.length;
    const show = (focus: boolean): void => {
      if (!flow) return;
      at.step = Math.max(0, Math.min(at.step, steps.length - 1));
      at.section = Math.max(0, Math.min(at.section, (steps[at.step]?.sets.length ?? 1) - 1));
      for (const [k, step] of steps.entries()) {
        for (const [j, s] of step.sets.entries()) {
          s.box.hidden = empty.has(s) || (flow === "steps" && k !== at.step);
          const f = folds.get(s);
          if (!f) continue;
          const shut = k !== at.step || j !== at.section;
          s.box.classList.toggle("is-shut", shut);
          f.button.setAttribute("aria-expanded", String(!shut));
        }
      }
      formAt.set(spot, at);
      refresh();
      if (focus) {
        const set = steps[at.step]?.sets[at.section];
        const first = set ? (Array.from(set.box.querySelectorAll("input, select, button")) as HTMLElement[]).find((x) => !x.hidden && !x.closest("legend") && !(x as HTMLInputElement).disabled && x.getAttribute("readonly") === null) : undefined;
        first?.focus();
      }
    };
    reshow = (): void => show(false);
    refresh = (): void => {
      if (!flow) return;
      for (const [s, f] of folds) {
        const said = s.cols.filter((i) => !els.get(i)?.hidden).map((i) => (sheet.values[this.col(i).name] ?? "").trim()).filter(Boolean);
        f.summary.textContent = said.slice(0, 3).join(" · ");
        const missing = s.cols.filter((i) => !(checks.get(i)?.(false) ?? true)).length;
        f.state.textContent = missing ? `${missing} to fill` : "✓";
        f.state.classList.toggle("is-ok", missing === 0);
      }
      // A step is open once every step before it holds what it must.
      let reach = true;
      for (const [k, tab] of tabs.entries()) {
        const done = stepHolds(k, false);
        tab.hidden = gone(k);
        tab.disabled = !reach && k !== at.step;
        tab.setAttribute("aria-selected", String(k === at.step));
        tab.classList.toggle("is-done", done && k < at.step);
        const n = tab.querySelector(".v-step-n");
        if (n) n.textContent = done && k < at.step ? "✓" : String(k + 1);
        reach = reach && done;
      }
      if (bar) {
        back.hidden = stepAfter(at.step, -1) < 0;
        next.hidden = last();
        // A new record is added on the last step; a saved one can be saved from any.
        save.hidden = sheet.mode === "add" && !last();
        next.classList.toggle("v-primary", save.hidden);
      }
    };
    // Goes to the first group that does not hold what it must, and says what; true when all do.
    const allHold = (from: number, to: number): boolean => {
      for (let k = from; k <= to; k++) {
        const j = (steps[k]?.sets ?? []).findIndex((s) => !holds(s, true));
        if (j < 0) continue;
        at.step = k;
        at.section = j;
        show(false);
        (steps[k]?.sets[j]?.box.querySelector(".is-bad input, .is-bad select, .is-bad button") as HTMLElement | null)?.focus();
        return false;
      }
      return true;
    };
    if (flow) {
      for (const [k, step] of steps.entries()) {
        if (bar) {
          // Named in full: on a narrow screen only the step being worked in shows its name.
          const tab = h(d, "button", { type: "button", class: "v-step", role: "tab", "aria-label": `Step ${k + 1}: ${step.name}`, title: step.name }, h(d, "span", { class: "v-step-n" }, String(k + 1)), h(d, "span", { class: "v-step-name" }, step.name)) as HTMLButtonElement;
          tab.addEventListener("click", () => {
            at.step = k;
            at.section = 0;
            show(true);
          });
          tabs.push(tab);
          bar.append(tab);
        }
        for (const [j, s] of step.sets.entries()) {
          const title = flow === "steps" ? s.name.split(" > ").slice(1).join(" > ") : s.name;
          // A step of one group is named by its step: the group has no heading of its own.
          if (flow === "steps" && step.sets.length === 1) {
            s.legend.hidden = true;
            continue;
          }
          const summary = h(d, "span", { class: "v-fold-summary" });
          const state = h(d, "span", { class: "v-fold-state" });
          const button = h(d, "button", { type: "button", class: "v-fold", "aria-expanded": "false" }, h(d, "span", { class: "v-fold-mark", "aria-hidden": "true" }, "▸"), h(d, "span", { class: "v-fold-name" }, title || s.name), summary, state);
          button.addEventListener("click", () => {
            at.section = j;
            show(true);
          });
          s.legend.replaceChildren(button);
          s.box.classList.add("is-fold");
          folds.set(s, { button, summary, state });
          // Tab from a section's last field opens the next one (Shift+Tab, the one before).
          s.box.addEventListener("keydown", (e) => {
            const ev = e as KeyboardEvent;
            if (ev.key !== "Tab") return;
            const stops = (Array.from(s.box.querySelectorAll("input, select, button")) as HTMLElement[]).filter((x) => !x.hidden && !x.closest("legend") && !x.closest("[hidden]") && !(x as HTMLInputElement).disabled);
            const to = ev.shiftKey ? j - 1 : j + 1;
            if (ev.target !== (ev.shiftKey ? stops[0] : stops[stops.length - 1]) || to < 0 || to >= step.sets.length) return;
            e.preventDefault();
            at.section = to;
            show(true);
          });
        }
      }
      back.addEventListener("click", () => {
        at.step = Math.max(0, stepAfter(at.step, -1));
        at.section = 0;
        show(true);
      });
      next.addEventListener("click", () => {
        if (!allHold(at.step, at.step)) return;
        at.step = Math.min(steps.length - 1, stepAfter(at.step, 1));
        at.section = 0;
        show(true);
      });
      if (bar) form.append(bar);
      show(false);
    }
    form.append(fields);
    // The foot (D171, reworked): what leaves or removes the record is quiet and to the left;
    // the way on is to the right, the one filled button last. In a form view a saved record
    // is left through the record picker in the heading, so no button repeats it.
    const actions = h(d, "div", { class: "v-sheet-actions" });
    if (!(inline && sheet.mode === "edit")) {
      const cancel = h(d, "button", { class: "v-btn v-quiet", type: "button" }, inline ? "Clear" : "Cancel");
      cancel.addEventListener("click", () => {
        formAt.delete(spot);
        this.sheet = inline ? this.blank() : null;
        this.render();
      });
      actions.append(cancel);
    }
    if (sheet.mode === "edit" && sheet.row) {
      const row = sheet.row;
      const del = h(d, "button", { class: "v-btn v-quiet v-danger", type: "button" }, "Delete");
      del.addEventListener("click", () => {
        this.sheet = inline ? this.blank() : null;
        void this.remove(row);
      });
      actions.append(del);
    }
    actions.append(h(d, "span", { class: "v-spacer" }), bar ? back : "", bar ? next : "", save);
    form.append(actions);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (flow) {
        // Enter on a step that is not the last goes on; nothing is sent while a group lacks something.
        if (bar && sheet.mode === "add" && !last()) {
          next.click();
          return;
        }
        if (!allHold(0, steps.length - 1)) return;
        formAt.delete(spot);
      }
      // A pad to sign on (D258) holds its cell in a hidden field, which the browser's own
      // `required` never checks: its field is judged here, and says what is missing.
      const pads = [...checks].filter(([i]) => this.col(i).type === "signature").map(([, judge]) => judge(true));
      if (pads.includes(false)) {
        form.querySelector<SVGElement>(".v-field.is-bad .v-sig-svg")?.focus();
        return;
      }
      const values = collect();
      if (sheet.mode === "add") void this.add(values);
      else if (sheet.row) void this.update(sheet.row, values);
      this.sheet = inline ? this.blank() : null;
    });
    form.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key === "Escape" && !inline) {
        this.sheet = null;
        this.render();
      }
    });
    return form;
  }

  // ---------------------------------------------------------------- write-back (D83)

  say(text: string, error = false): void {
    this.status = text;
    this.statusError = error;
    const s = this.el.querySelector(".v-status");
    if (s) {
      s.textContent = text;
      s.classList.toggle("is-error", error);
    }
  }

  async propose(label: string, make: (src: Source) => Change[], within: [number, number] = this.p.source.body, file = this.p.source.file): Promise<boolean> {
    const edits = this.edits;
    if (!edits) return false;
    const text = await edits.read(this.el, file);
    if (text === null) {
      this.say("The data cannot be read.", true);
      return false;
    }
    const changes = make(new Source(text));
    if (changes.length === 0) return false;
    this.focus = this.focus ?? null;
    this.save();
    const ok = await edits.propose(this.el, { file, within, changes, label });
    if (!ok) this.say("The text changed since this view was drawn; try again.", true);
    return ok;
  }

  async commit(r: Row, i: number, value: string, label: string): Promise<void> {
    const old = r.linked?.get(i) ?? r.cells[i] ?? "";
    // A cell that follows a value (D175) is empty in the text: emptying it changes nothing.
    if (old === value || !typed(this.col(i)) || (value === "" && r.followed?.has(i))) return;
    await this.write(label, r, [[i, value]]);
  }

  /** What a record's cell is written as: empty where it holds what its column follows (D175). */
  written(r: Row, i: number): string {
    return r.followed?.has(i) ? "" : (r.linked?.get(i) ?? r.cells[i] ?? "");
  }

  async update(r: Row, values: Record<string, string>): Promise<void> {
    const changed = this.p.columns.map((c, i) => [i, values[c.name] ?? ""] as const).filter(([i, v]) => v !== this.written(r, i) && typed(this.col(i)));
    if (changed.length > 0) await this.write("Edit record", r, changed);
    this.render();
  }

  /** A rule's value as the cell's text: a date's `today` or `2w` is the date it stands for. */
  ruleValue = (i: number, value: string, current: string): string => this.typedDate(i, value, current);

  /** What a new record starts with (D153): each column's `default`, read now. */
  defaults(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [i, c] of this.p.columns.entries()) if (c.default !== undefined && c.calc === undefined) out[c.name] = this.ruleValue(i, c.default, "");
    return out;
  }

  /** An empty form for a new record, with the defaults in it. */
  blank(): NonNullable<View["sheet"]> {
    return { mode: "add", row: null, values: this.defaults() };
  }

  /**
   * Changes cells of `r`: shown at once, then written to the text as one undo step; put back
   * when the host refuses. Until the engine draws the new text the view is `ahead` of it.
   */
  async write(label: string, r: Row, changed: readonly (readonly [number, string])[], days?: ReadonlyMap<number, number>): Promise<void> {
    const before = [...r.cells];
    // The columns' rules (D153): what a `when` sets joins the change, as one step; a required
    // cell left empty or a value a unique column already has is refused, with the reason.
    const after = [...before];
    for (const [i, v] of changed) after[i] = v;
    const set = triggered(this.p.columns, this.table, before, after, new Set(changed.map(([i]) => i)), localToday(), this.daysOff, this.ruleValue);
    for (const [i, v] of set) after[i] = v;
    // Only what this change touches is judged: a problem the record already had elsewhere
    // does not stop an edit to another cell.
    const no = refusal(this.p.columns, after, this.rows, r, new Set([...changed, ...set].map(([i]) => i)), (c) => this.shownFor(c, after));
    if (no !== null) {
      this.say(no, true);
      this.drawBodyKeepingScroll();
      return;
    }
    changed = [...changed, ...set];
    this.hadFocus = this.el.contains(this.active());
    this.restoreFocus = this.hadFocus;
    this.focusUntil = this.hadFocus ? Date.now() + 4000 : 0;
    const focusedBar = (this.active() as Element | null)?.closest?.("[data-bar]");
    if (focusedBar && this.el.contains(focusedBar)) this.focus = { row: Number(focusedBar.getAttribute("data-bar")), col: -1 };
    this.setLocal(r, changed, days);
    const starts = this.queueStarts(before, after);
    // From here until the page draws this view again, what it knows of the text is behind.
    this.behind = !this.isTable();
    this.behindAt = Date.now();
    const ok = this.isTable()
      ? await this.records(label, { kind: "set", index: r.index, expect: before, cells: changed.map(([i, v]): [number, string] => [i, v]) })
      : await this.propose(label, (src) => changed.flatMap(([i, v]) => setCell(src, this.p, r, i, v)));
    if (ok) {
      // A refusal said earlier no longer holds.
      if (this.statusError) this.say("");
      ahead.delete(this.key);
      ahead.set(this.key, this);
      if (ahead.size > 16) ahead.delete(ahead.keys().next().value as string);
    } else {
      this.behind = false;
      this.dropStarts(starts);
      r.cells.splice(0, r.cells.length, ...before);
      this.cache = null;
      this.drawBodyKeepingScroll();
    }
  }

  /**
   * Puts `changed` into `r` (and its calculated cells) and shows it. When the change cannot
   * move or hide a record, the sorted records are kept and a table patches only that row's
   * cells and its totals; otherwise the body is drawn again. `days`: the day a date cell
   * written as a link lands on, when the caller knows it (a bar moved by a day).
   */
  setLocal(r: Row, changed: readonly (readonly [number, string])[], days?: ReadonlyMap<number, number>): void {
    this.numberLooks.clear();
    const cols = new Set<number>();
    for (const [i, v] of changed) {
      // A date written as a link (D225) keeps the day it had until the engine works it out.
      if (this.col(i).type === "date" && parseLink(v)) (r.linked ??= new Map()).set(i, v.trim());
      else {
        r.cells[i] = v;
        r.linked?.delete(i);
      }
      cols.add(i);
    }
    // Unless its new day is known: then it is there at once.
    if (days) {
      for (const [i, day] of days) {
        if (!r.linked?.has(i)) continue;
        r.cells[i] = isoDate(civilFromDays(day));
        cols.add(i);
      }
    }
    if (this.calc) {
      this.calc(r.cells, this.todayDay, this.daysOff);
      this.p.columns.forEach((c, i) => {
        if (c.calc !== undefined) cols.add(i);
      });
    }
    const moves = this.moves(cols);
    if (moves) this.cache = null;
    // Views of these records elsewhere (a flow's steps, a map's layer) show the change too.
    linksChanged();
    if (!moves && this.st.kind === "table" && this.p.view.group === null && this.patchRow(r, cols)) {
      this.restoreFocus = false;
      return;
    }
    this.drawBodyKeepingScroll();
  }

  /** Whether a change to columns `cols` can move, hide or regroup a record. */
  moves(cols: ReadonlySet<number>): boolean {
    // Rules (D259) may change how any record looks after an edit: drawn again.
    if (this.ruleSet?.rules.length) return true;
    const v = this.p.view;
    const names = [...this.st.sort.map(([n]) => n), v.group, v.by, v.to ?? null];
    if (names.some((n) => n !== null && cols.has(this.table.index(n)))) return true;
    if (this.st.search.trim() !== "" && this.shown.some((i) => cols.has(i))) return true;
    const used = (t: Test): boolean => ("and" in t ? t.and.some(used) : "or" in t ? t.or.some(used) : "not" in t ? used(t.not) : cols.has(this.table.index(t.col)));
    return this.st.chips.some((c) => used(c.test));
  }

  /**
   * Draws the cells `cols` of `r`'s table row again (when it is drawn) and the totals. The
   * cells stay where they can, so the focus and a pending key stay with them. False when the
   * table is not drawn.
   */
  patchRow(r: Row, cols: ReadonlySet<number>): boolean {
    const tbody = this.scroller?.querySelector("tbody");
    if (!tbody) return false;
    const tr = tbody.querySelector(`td[data-row="${r.index}"]`)?.parentElement;
    if (tr) {
      const fresh = this.rowEl(r, Number(tr.getAttribute("aria-rowindex")) - 2);
      for (const i of cols) {
        const old = tr.querySelector(`td[data-col="${i}"]`) as HTMLElement | null;
        const td = fresh.querySelector(`td[data-col="${i}"]`) as HTMLElement | null;
        if (!old || !td) continue;
        // A yes/no cell's box has its own listener: the new cell replaces the old one.
        if (isBool(this.col(i))) {
          const focused = this.active() === old;
          td.tabIndex = old.tabIndex;
          old.replaceWith(td);
          if (focused) td.focus({ preventScroll: true });
        } else {
          old.replaceChildren(...Array.from(td.childNodes));
        }
      }
    }
    const foot = tbody.parentElement?.querySelector("tfoot");
    const names = new Set(this.p.view.totals.map(([, c]) => (c === null ? -1 : this.table.index(c))));
    if (foot && [...cols].some((i) => names.has(i))) foot.replaceChildren(this.totalsRow(this.visible()));
    return true;
  }

  /**
   * Takes over `el`, the same view drawn again by the engine from the text this view wrote
   * (v1.7). When the payload holds the records this view already shows, the drawn DOM moves
   * into `el` (no parse of the rows, no sort, no layout) and the records take the new text
   * positions. False when they differ: `el` is drawn afresh.
   */
  adopt(el: HTMLElement, p: Payload): boolean {
    if (el === this.el || el.ownerDocument !== this.doc || this.editing) return false;
    // A form is drawn afresh: its lines are other tables' records, which came anew too (D172).
    if (this.st.kind === "form") return false;
    const q = this.p;
    if (p.records.length !== this.rows.length || p.source.format !== q.source.format) return false;
    if (JSON.stringify(p.columns) !== JSON.stringify(q.columns) || JSON.stringify(p.holidays ?? []) !== JSON.stringify(q.holidays ?? [])) return false;
    // Calculated cells are compared too: the view works out dates and sums itself, but a lookup
    // (`client.rate`) comes from the engine, so a cell that used one may be out of date here.
    for (let k = 0; k < p.records.length; k++) {
      const rec = p.records[k] as (number | string)[];
      const cells = (this.rows[k] as Row).cells;
      for (let i = 0; i < q.columns.length; i++) if (String(rec[i + 2] ?? "") !== (cells[i] ?? "")) return false;
    }
    for (let k = 0; k < p.records.length; k++) {
      const rec = p.records[k] as (number | string)[];
      const r = this.rows[k] as Row;
      r.start = rec[0] as number;
      r.end = rec[1] as number;
    }
    const old = this.el;
    this.p = p;
    this.el = el;
    el.replaceChildren(...Array.from(old.childNodes));
    this.frame();
    // A detached scroller forgets its position; the focus left with the old element.
    const settle = (): void => {
      const s = this.scroller;
      if (s && this.el.contains(s) && s.scrollTop !== this.lastScroll) {
        s.scrollTop = this.lastScroll;
        s.dispatchEvent(new Event("scroll"));
      }
      const a = this.active();
      const nowhere = !a || a === this.doc.body;
      const f = this.lastFocusEl;
      if (nowhere && f && this.el.contains(f)) {
        // The element that had the focus moved here with the rest: it has it again, whatever
        // record the last write was about.
        f.focus({ preventScroll: true });
        this.restoreFocus = false;
      } else if (this.hadFocus && nowhere) {
        this.restoreFocus = true;
        this.refocus(this.el);
        this.restoreFocus = false;
      }
      this.hadFocus = false;
      // The view has the text's places again: a key kept meanwhile is played.
      this.behind = false;
      this.movedRow = null;
      this.play();
    };
    if (el.isConnected) settle();
    else setTimeout(() => el.isConnected && settle(), 0);
    redrawLater(old, q, this.edits);
    // The other tables came anew with the payload: what this view started in them goes there.
    this.kids.clear();
    this.runStarts();
    return true;
  }

  /** A newer rendering was drawn afresh: the old element, parked, shows its own payload again. */
  retire(): void {
    if (this.el.isConnected) return;
    this.el.replaceChildren();
    redrawLater(this.el, this.p, this.edits);
  }

  /**
   * The records a change starts in other tables (`on TEST add TABLE`, D176): for each column
   * whose test the change made true, one record of that table naming this one. They are added
   * once the text was read again (the table's place in it moved with this write).
   */
  queueStarts(before: readonly string[] | null, after: readonly string[]): Started[] {
    const out: Started[] = [];
    const today = localToday();
    for (const col of this.p.columns) {
      const on = col.on;
      if (!on) continue;
      const was = before !== null && evaluate(on.test, before, this.table, today, this.daysOff);
      if (was || !evaluate(on.test, after, this.table, today, this.daysOff)) continue;
      const target = this.p.starts?.find((s) => s.name === on.add);
      const key = target ? (after[this.table.index(target.key)] ?? "").trim() : "";
      if (target && key !== "") out.push({ view: this.key, name: target.name, key, at: Date.now() });
    }
    pendingStarts.push(...out);
    return out;
  }

  /** The write did not go through: nothing is started. */
  dropStarts(starts: readonly Started[]): void {
    pendingStarts = pendingStarts.filter((s) => !starts.includes(s));
  }

  /** Adds the first record waiting to be started from this view (one write at a time). */
  runStarts(): void {
    pendingStarts = pendingStarts.filter((s) => Date.now() - s.at < 6000);
    const next = pendingStarts.find((s) => s.view === this.key);
    const target = next ? this.p.starts?.find((s) => s.name === next.name) : undefined;
    if (!next || !target || this.edits === undefined) return;
    pendingStarts = pendingStarts.filter((s) => s !== next);
    const kid = this.kid(target);
    void kid.add({ ...kid.defaults(), [target.via]: next.key });
  }

  /** Why a new record with these values would not be added (D153), or null. */
  refused(given: Record<string, string>): string | null {
    const values = { ...given };
    const cellsOf = (): string[] => this.p.columns.map((c) => values[c.name] ?? "");
    for (const [i, v] of triggered(this.p.columns, this.table, null, cellsOf(), new Set(), localToday(), this.daysOff, this.ruleValue)) {
      if ((values[this.col(i).name] ?? "").trim() === "") values[this.col(i).name] = v;
    }
    return refusal(this.p.columns, cellsOf(), this.rows, null, undefined, (c) => this.shownFor(c, cellsOf()));
  }

  async add(given: Record<string, string>): Promise<void> {
    // The columns' rules (D153), as for an edit: `when` rules that the new record already
    // meets set their cells, and a record that breaks `required` or `unique` is not added.
    const values = { ...given };
    const cellsOf = (): string[] => this.p.columns.map((c) => values[c.name] ?? "");
    for (const [i, v] of triggered(this.p.columns, this.table, null, cellsOf(), new Set(), localToday(), this.daysOff, this.ruleValue)) {
      if ((values[this.col(i).name] ?? "").trim() === "") values[this.col(i).name] = v;
    }
    const no = refusal(this.p.columns, cellsOf(), this.rows, null, undefined, (c) => this.shownFor(c, cellsOf()));
    if (no !== null) {
      this.say(`Not added: ${no}`, true);
      // The form comes back as it was filled, to put right.
      this.sheet = { mode: "add", row: null, values };
      this.render();
      return;
    }
    // What the new record starts in other tables (D176) waits for the text to be read again.
    const starts = this.queueStarts(null, cellsOf());
    if (this.isTable()) {
      const cells = this.p.columns.map((c, i): [number, string] => [i, values[c.name] ?? ""]).filter(([i, v]) => v.trim() !== "" && this.col(i).calc === undefined);
      if (await this.records("Add record", { kind: "add", values: cells })) this.say("Added.");
      else this.dropStarts(starts);
      this.render();
      return;
    }
    if (!(await this.propose("Add record", (src) => addRecord(src, this.p, this.rows, values)))) {
      this.dropStarts(starts);
      this.render();
      return;
    }
    this.say("Added.");
    this.render();
  }

  async remove(r: Row): Promise<void> {
    if (this.isTable()) {
      await this.records("Delete record", { kind: "delete", index: r.index, expect: [...r.cells] });
      return;
    }
    await this.propose("Delete record", (src) => deleteRecord(src, this.p, this.rows, r));
  }

  /** The records are a table of a database (D151): edits are sent as records, not as text. */
  isTable(): boolean {
    const file = this.p.source.file;
    return file !== null && TABLE_KEY.test(file) && this.edits?.records !== undefined;
  }

  /** Sends a change of records to the host; false when it was refused (the host says why). */
  async records(label: string, op: RecordOp): Promise<boolean> {
    const file = this.p.source.file;
    if (!this.edits?.records || file === null) return false;
    this.focus = this.focus ?? null;
    this.save();
    return this.edits.records(this.el, { file, op, label });
  }

  drawBodyKeepingScroll(): void {
    const top = this.scroller?.scrollTop ?? 0;
    const left = (this.body.querySelector(".v-gantt-scroll") as HTMLElement | null)?.scrollLeft ?? 0;
    this.body.replaceChildren();
    this.windowHook = null;
    this.drawBody();
    this.showPick(false);
    const gs = this.body.querySelector(".v-gantt-scroll") as HTMLElement | null;
    if (gs) gs.scrollLeft = left;
    if (this.scroller) {
      this.scroller.scrollTop = top;
      this.scroller.dispatchEvent(new Event("scroll"));
    }
  }

  // ---------------------------------------------------------------- save view (text behind the GUI)

  changedView(): boolean {
    const v = this.p.view;
    return (
      this.st.kind !== v.kind ||
      JSON.stringify(this.st.sort) !== JSON.stringify(v.sort) ||
      this.st.chips.map((c) => c.text).join("\n") !== v.filter.map((c) => c.text).join("\n") ||
      this.st.search !== (v.search ?? "")
    );
  }

  /** The view's options as text (D80), from the state and the payload. */
  optionsText(): string {
    const v = this.p.view;
    const parts: string[] = [];
    if (this.st.kind === "chart") {
      // A chart (D134): its type, the categories with a date column's period, and the series.
      parts.push(v.chart && v.chart !== "bar" ? `as chart ${v.chart}` : "as chart");
      const by = v.by ?? v.group;
      if (by) parts.push(`by ${word(by)}${v.period ? ` ${v.period}` : ""}`);
      if (v.by && v.group) parts.push(`group ${word(v.group)}`);
    } else {
      if (this.st.kind !== "table") parts.push(this.st.kind === "form" && v.flow ? `as form ${v.flow}` : this.st.kind === "flow" && v.direction ? `as flow ${v.direction}` : `as ${this.st.kind}`);
      if (v.by && (this.st.kind === "board" || this.st.kind === "calendar" || this.st.kind === "gantt")) parts.push(`by ${word(v.by)}`);
      if (v.to && (this.st.kind === "calendar" || this.st.kind === "gantt")) parts.push(`to ${word(v.to)}`);
      if (v.group) parts.push(`group ${word(v.group)}`);
    }
    // A board's limits and tone (D249), a flow's link (D250): written whatever the kind shown,
    // so switching kinds and saving does not lose them.
    if (v.limits?.length) parts.push(limitsText(v.limits, word));
    if (v.tone) parts.push(`tone ${word(v.tone)}`);
    if (v.link) parts.push(`link ${word(v.link)}`);
    // Rules (D259) as written.
    // A comma before each further rule, so a reader sees where one ends.
    if (v.when?.length) parts.push(v.when.map((w) => `when ${w}`).join(", "));
    // Buttons (D267), as many as written, a comma between them.
    if (v.buttons?.length) parts.push(v.buttons.map(([label, action]) => `button ${labelText(label)} runs ${word(action)}`).join(", "));
    // A layout (D170) names the fields itself: `columns` is written only where it says more.
    const laid = v.layout?.flatMap((l) => l.fields);
    const asLaid = laid !== undefined && laid.length === v.columns.length && laid.every((n, k) => n === v.columns[k]);
    if (v.columns.length !== this.p.columns.length && !asLaid) parts.push(`columns ${v.columns.map(word).join(", ")}`);
    if (v.layout?.length) parts.push(`layout ${layoutText(v.layout)}`);
    if (v.editors?.length) parts.push(`editors ${v.editors.map(word).join(", ")}`);
    if (this.st.sort.length) parts.push(`sort ${this.st.sort.map(([n, dir]) => (dir === "desc" ? `${word(n)} desc` : word(n))).join(", ")}`);
    if (v.page) parts.push(`page ${v.page}`);
    if (this.st.search) parts.push(`search ${word(this.st.search)}`);
    if (v.title) parts.push(`title ${word(v.title)}`);
    const byAgg = new Map<string, string[]>();
    for (const [agg, c] of v.totals) {
      if (c === null) continue;
      byAgg.set(agg, [...(byAgg.get(agg) ?? []), word(c)]);
    }
    for (const [agg, cols] of byAgg) parts.push(`${agg} ${cols.join(", ")}`);
    if (v.totals.some(([agg]) => agg === "count")) parts.push("count");
    if (this.st.chips.length) {
      const texts = this.st.chips.map((c) => (this.st.chips.length > 1 && /\bor\b/.test(c.text) ? `(${c.text})` : c.text));
      parts.push(`filter ${texts.join(" and ")}`);
    }
    return parts.join(" ");
  }

  async saveView(): Promise<void> {
    const [from, to] = this.p.source.view;
    const opts = this.optionsText();
    await this.propose(
      "Save view",
      (src) => {
        const line = src.slice(from, to);
        const toks = tokenize(line);
        const names = new Set(this.p.columns.map((c) => c.name));
        // Options start at the first option word that is not a column name (D80).
        const first = toks.find((t, k) => k > 0 && t.kind === "word" && OPTION_WORDS.has(t.text) && !names.has(t.text));
        const cut = first ? first.start : line.replace(/\s+$/, "").length;
        const head = line.slice(0, cut).replace(/\s+$/, "");
        // Who may change what (`readonly`, `unlocked`, `views …`) and `plain` stay as written.
        const kept = (line.slice(cut).replace(/"(?:[^"\\]|\\.)*"/g, "").match(KEPT) ?? []).join(" ");
        const next = [head, opts, kept].filter(Boolean).join(" ");
        return next === line ? [] : [src.change(from, to, next)];
      },
      [from, to],
      null,
    );
  }
}

/**
 * The records a view shows now and its columns, as text: its search, filters and sort as the
 * reader left them in this page (else as written), calculated cells computed, every record
 * (not one page of them). For a CSV export of the view.
 */
export function shownTable(p: Payload): { columns: string[]; rows: string[][] } {
  const rows = rowsOf(p);
  const off = (p.holidays ?? []).map((v) => parseDate(v)).filter((v) => v !== null).map((v) => Math.floor(v.key / 86400000)).sort((a, b) => a - b);
  const calc = calculator(p.columns);
  if (calc) {
    const today = Math.floor(localToday().key / 86400000);
    for (const r of rows) calc(r.cells, today, off);
  }
  const table = tableOf(p.columns);
  const shown = p.view.columns.map((n) => table.index(n)).filter((i) => i >= 0);
  const st: State = memory.get(keyOf(p))?.state ?? { kind: p.view.kind, sort: [...p.view.sort], chips: [...p.view.filter], search: p.view.search ?? "", page: 0, pageSize: 0, month: null };
  const cols = shown.length ? shown : p.columns.map((_, i) => i);
  const visible = visibleRows(rows, table, cols, st, localToday(), off);
  return { columns: cols.map((i) => p.columns[i]?.name ?? ""), rows: visible.map((r) => cols.map((i) => r.cells[i] ?? "")) };
}

/** The payload inside a view element, or `null` (a static view from an older engine). */
export function payloadOf(el: Element): Payload | null {
  const script = Array.from(el.children).find((c) => c.tagName === "SCRIPT" && c.classList.contains("self-view-data"));
  if (!script) return null;
  try {
    return JSON.parse(script.textContent ?? "") as Payload;
  } catch {
    return null;
  }
}

/**
 * Draws `el` from `p` when the page is idle: an element whose DOM went to a newer rendering
 * stays parked by the host (an undo brings its text back) and must show its own records then.
 */
function redrawLater(el: HTMLElement, p: Payload, edits: EditHost | undefined): void {
  const run = (): void => {
    if (!gone.has(el) && el.childNodes.length === 0) new View(el, p, edits, true).mount();
  };
  const win = el.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  if (typeof win?.requestIdleCallback === "function") win.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 200);
}

/** Builds the client half; `host.exportBlock` gives views with dates an "Add to calendar" button. */
export function createViewClient(host: Pick<PluginHost, "exportBlock" | "user"> = {}): ClientPlugin {
  exportBlock = host.exportBlock ?? null;
  userName = host.user ?? null;
  return {
    name: "view",
    hydrate(element: Element, ctx: HydrateContext) {
      const p = payloadOf(element);
      if (!p) return;
      // The calculator's `sum(bills.amount)` reads the records this drawing replaces.
      keepTable(element, p);
      lockPayload(p);
      ensureViewStyles(element);
      const el = element as HTMLElement;
      gone.delete(el);
      // The engine's rendering of an edit this view made: its DOM moves over when it agrees.
      const key = keyOf(p);
      const prev = ahead.get(key);
      let made: View | null = null;
      if (prev && ctx.edits && prev.el !== el) {
        ahead.delete(key);
        if (!prev.adopt(el, p)) {
          prev.retire();
          made = new View(el, p, ctx.edits);
          made.mount();
        }
      } else {
        made = new View(el, p, ctx.edits);
        made.mount();
      }
      const stop = (): void => void gone.add(el);
      // A static copy (an export) waits for what the view draws later, as the map block does (D257).
      const ready = made?.ready;
      if (ready && el.closest("[data-self-static]")) return ready.then(() => stop, () => stop);
      return stop;
    },
  };
}
