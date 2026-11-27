/**
 * `flow`: a diagram that remembers what the reader clicked (`set keep=panel`). Each switch's
 * position, the state a machine is in and the step shown are kept as rows of a data block of
 * the same document:
 *
 *   ```data panel as hidden
 *   name, value
 *   kettle.power, closed
 *   kettle.state, boiling
 *   ```
 *
 * So they survive a reload, every showing of the diagram agrees, a table of the block shows
 * them, and an automation hears each change as a record event (the labels "Edit cell" and
 * "Add record" are the data view's own). A diagram with a name (`diagram kettle`) puts it in
 * front of every key, so several diagrams can keep in one block.
 *
 * The text functions are pure: each takes the document's text and gives the smallest change.
 * `Keeper` is the one live copy of a block's values for an edit host, shared by every diagram
 * drawn from that host that keeps there; `attachKeep` joins a drawn diagram to it.
 */

import type { EditHost, SourceChange } from "selfscribe/client";
import { card, h } from "./dom.js";
import { fieldSpans, fieldValue } from "./csv.js";
import { encodeField, utf8len } from "./view/edits.js";
import { isPart, type FlowDiagram } from "./flow-parse.js";
import { bodies, locateBlock } from "./flow-editor.js";

// ------------------------------------------------------------------ the data block, as text

/** One record of the block: its key and value, and where it is (UTF-16 indices of the text). */
export interface KeptRow {
  key: string;
  value: string;
  /** The record's line, without its line end. */
  from: number;
  to: number;
  /** The value field's own text (quotes and all), or where it would go. */
  valueFrom: number;
  valueTo: number;
  /** How many fields the line has. */
  fields: number;
}

/** A ```` ```data NAME ```` block of a document, found by name. */
export interface DataBlock {
  name: string;
  /** The body: from just after the opening line to the start of the closing one (UTF-16). */
  bodyFrom: number;
  bodyTo: number;
  /** The first line is `name, value` (more columns may follow). */
  header: boolean;
  /** The end of the header line (before its line end), where a first record goes. */
  headerEnd: number;
  rows: KeptRow[];
  /** The document's line end, and the separator its header uses (`, ` or `,`). */
  eol: string;
  sep: string;
}

interface Line {
  from: number;
  to: number;
  text: string;
}

function linesOf(text: string): Line[] {
  const out: Line[] = [];
  let i = 0;
  for (;;) {
    const nl = text.indexOf("\n", i);
    const j = nl < 0 ? text.length : nl;
    const to = j > i && text[j - 1] === "\r" ? j - 1 : j;
    out.push({ from: i, to, text: text.slice(i, to) });
    if (nl < 0) return out;
    i = nl + 1;
  }
}

/** A line that closes a fence opened with `fence` (the same mark, at least as many). */
function closes(line: string, fence: string): boolean {
  const t = line.replace(/[ \t]+$/, "");
  return t.length >= fence.length && [...t].every((c) => c === fence[0]);
}

/**
 * The data block called `name` in a document's text, or null. Every fenced block is stepped
 * over whole, so a block written inside another (an example in a guide) is not taken for it.
 */
export function findDataBlock(text: string, name: string): DataBlock | null {
  const lines = linesOf(text);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([`~]{3,})(.*)$/.exec(lines[i]?.text ?? "");
    if (!m) continue;
    const fence = m[1] ?? "```";
    let j = i + 1;
    while (j < lines.length && !closes(lines[j]?.text ?? "", fence)) j++;
    const info = /^[ \t]*data[ \t]+([^\s`~]+)/.exec(m[2] ?? "");
    if (info?.[1] === name) return blockOf(text, lines, i, j, name);
    i = j;
  }
  return null;
}

function blockOf(text: string, lines: Line[], open: number, close: number, name: string): DataBlock {
  const first = lines[open] as Line;
  const eol = text[first.to] === "\r" ? "\r\n" : "\n";
  const body = lines.slice(open + 1, close);
  const bodyFrom = body[0]?.from ?? text.length;
  const bodyTo = lines[close]?.from ?? text.length;
  const filled = body.filter((l) => l.text.trim() !== "");
  const head = filled[0];
  const names = head ? fieldSpans(head.text).map((f) => fieldValue(head.text.slice(f.start, f.end)).replace(/:.*$/s, "").trim().toLowerCase()) : [];
  const header = names[0] === "name" && names[1] === "value";
  const rows: KeptRow[] = [];
  for (const l of filled.slice(1)) {
    const f = fieldSpans(l.text);
    const k = f[0];
    const v = f[1];
    if (!k) continue;
    const end = l.from + l.text.replace(/[ \t]+$/, "").length;
    rows.push({
      key: fieldValue(l.text.slice(k.start, k.end)).trim(),
      value: v ? fieldValue(l.text.slice(v.start, v.end)).trim() : "",
      from: l.from,
      to: l.to,
      valueFrom: v ? l.from + v.start : end,
      valueTo: v ? l.from + v.end : end,
      fields: f.length,
    });
  }
  return { name, bodyFrom, bodyTo, header, headerEnd: head?.to ?? bodyFrom, rows, eol, sep: head && /,[ \t]/.test(head.text) ? ", " : "," };
}

/** The block's values by key; the first row of a key wins, as it does when one is changed. */
export function keptValues(b: DataBlock): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of b.rows) if (r.key && !out.has(r.key)) out.set(r.key, r.value);
  return out;
}

/** A proposal for the host, less the element: `within` is the block's body, in UTF-8 bytes. */
export interface KeepEdit {
  label: string;
  within: [number, number];
  changes: SourceChange[];
}

const bytesTo = (text: string) => (i: number) => utf8len(text.slice(0, i));
const change = (text: string, from: number, to: number, insert: string): SourceChange => {
  const b = bytesTo(text);
  return { from: b(from), to: b(to), insert, expect: text.slice(from, to) };
};

/**
 * The change that makes `key` say `value` in block `name`: its value cell changed ("Edit
 * cell"), or a record added after the last one ("Add record"). Null when the block is not
 * there or has no `name, value` header, or the value is already that.
 */
export function setKept(text: string, name: string, key: string, value: string): KeepEdit | null {
  const b = findDataBlock(text, name);
  if (!b?.header) return null;
  const within: [number, number] = [utf8len(text.slice(0, b.bodyFrom)), utf8len(text.slice(0, b.bodyTo))];
  const enc = encodeField(value, ",");
  const row = b.rows.find((r) => r.key === key);
  if (row) {
    if (row.value === value) return null;
    // A record with only its key gets a value field after it.
    const insert = row.fields >= 2 ? enc : `${b.sep}${enc}`;
    return { label: "Edit cell", within, changes: [change(text, row.valueFrom, row.valueTo, insert)] };
  }
  const at = b.rows.length ? (b.rows[b.rows.length - 1] as KeptRow).to : b.headerEnd;
  return { label: "Add record", within, changes: [change(text, at, at, `${b.eol}${encodeField(key, ",")}${b.sep}${enc}`)] };
}

/** The change that takes away the records whose key `which` accepts, each with its line end. */
export function forgetKept(text: string, name: string, which: (key: string) => boolean): KeepEdit | null {
  const b = findDataBlock(text, name);
  if (!b?.header) return null;
  const gone = b.rows.filter((r) => which(r.key));
  if (!gone.length) return null;
  const changes = gone.map((r) => {
    const next = text[r.to] === "\r" ? r.to + 2 : text[r.to] === "\n" ? r.to + 1 : r.to;
    // The last line of the text, with no line end: the one before it goes instead.
    const from = next === r.to && r.from > b.bodyFrom ? r.from - (text[r.from - 2] === "\r" ? 2 : 1) : r.from;
    return change(text, from, next, "");
  });
  return { label: "Delete record", within: [utf8len(text.slice(0, b.bodyFrom)), utf8len(text.slice(0, b.bodyTo))], changes };
}

/** The three lines of an empty keep block, in the document's line ends. */
export function keepBlockLines(name: string, eol = "\n"): string {
  return ["```data " + name + " as hidden", "name, value", "```"].join(eol);
}

/**
 * The change that adds an empty block `name` after the fenced block whose text ends at `after`
 * (a UTF-16 index inside it): a blank line, then the three lines. Null when no closing fence
 * follows.
 */
export function createKeepBlock(text: string, after: number, name: string): KeepEdit | null {
  const lines = linesOf(text);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const close = lines.find((l) => l.from >= after && /^[`~]{3,}[ \t]*$/.test(l.text)) ?? null;
  if (!close) return null;
  const end = text[close.to] === "\r" ? close.to + 2 : text[close.to] === "\n" ? close.to + 1 : close.to;
  const insert = end === close.to ? `${eol}${eol}${keepBlockLines(name, eol)}` : `${eol}${keepBlockLines(name, eol)}${eol}`;
  const at = utf8len(text.slice(0, end));
  return { label: "Add data block", within: [at, at], changes: [{ from: at, to: at, insert, expect: "" }] };
}

// ------------------------------------------------------------------ what a diagram keeps

/** One thing a diagram keeps: a switch, the machine's state, or the step. */
export interface Slot {
  /** The row's key: the diagram's name and a dot in front, when it has one. */
  key: string;
  kind: "switch" | "state" | "step";
  /** The switch's id (the kind, for the others). */
  id: string;
  /** The value as written, when nothing is kept or a kept value is no good. */
  written: string;
  ok(value: string): boolean;
}

/**
 * What diagram `d` keeps: each switch (push buttons spring back, so they are not kept), the
 * machine's state when it is one, and the step when it has steps. `step` is the step it shows
 * first when nothing is kept.
 */
export function slotsOf(d: FlowDiagram, o: { machine: boolean; step: number }): Slot[] {
  const pre = d.name ? `${d.name}.` : "";
  const out: Slot[] = [];
  for (const n of d.nodes) {
    if (n.shape !== "switch" && n.shape !== "switch-closed") continue;
    out.push({ key: pre + n.id, kind: "switch", id: n.id, written: n.shape === "switch-closed" ? "closed" : "open", ok: (v) => v === "open" || v === "closed" });
  }
  if (o.machine && d.start) {
    const states = new Set(d.nodes.filter((n) => !isPart(n.shape)).map((n) => n.id));
    out.push({ key: `${pre}state`, kind: "state", id: "state", written: d.start, ok: (v) => states.has(v) });
  }
  if (d.steps.length) {
    const total = d.steps.length;
    out.push({ key: `${pre}step`, kind: "step", id: "step", written: String(o.step), ok: (v) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= total });
  }
  return out;
}

/** The value each slot starts at: what `values` keeps for it when that is good, else as written. */
export function startValues(slots: readonly Slot[], values: ReadonlyMap<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const s of slots) {
    const v = values.get(s.key);
    out.set(s.key, v !== undefined && s.ok(v) ? v : s.written);
  }
  return out;
}

// ------------------------------------------------------------------ the live copy

/** How long a change waits before it is written: past a state's glide, so a redraw of the page cannot cut it. */
export const keepTiming = { writeMs: 450 };

export type KeepStatus = "unknown" | "ok" | "missing" | "no-header";

/** A drawn diagram that keeps in a block. */
export interface KeepMember {
  /** The flow block's element, which proposals are made for. */
  element(): Element | null;
  /** Still on the page (or not put there yet). */
  alive(): boolean;
  /** Writing now would be noise (the steps are playing). */
  busy(): boolean;
  /** The block's values changed elsewhere: show them. */
  apply(values: ReadonlyMap<string, string>): void;
  status(s: KeepStatus): void;
}

const statusOf = (b: DataBlock | null): KeepStatus => (!b ? "missing" : b.header ? "ok" : "no-header");

/** One data block's values for one edit host, and the diagrams that keep there. */
export class Keeper {
  values = new Map<string, string>();
  status: KeepStatus = "unknown";
  readonly members = new Set<KeepMember>();
  /** The control last used in a diagram keeping here, so a diagram drawn again can take the focus back. */
  lastUsed: { sel: string; text: string; at: number } | null = null;
  private pending = new Map<string, string>();
  private writing = new Map<string, string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private loading: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    readonly edits: EditHost,
    readonly name: string,
  ) {}

  private live(): KeepMember[] {
    for (const m of [...this.members]) if (!m.alive()) this.members.delete(m);
    return [...this.members];
  }

  /** Read once before a first drawing, so it is drawn as kept straight away. */
  ready(el: Element): Promise<void> | undefined {
    return this.status === "unknown" ? this.load(el) : undefined;
  }

  /** Reads the block from the document; every diagram shows what it says (and what is still being written). */
  load(el: Element): Promise<void> {
    if (this.loading) return this.loading;
    const run = (async () => {
      const text = await this.edits.read(el, null).catch(() => null);
      if (text === null) return;
      const b = findDataBlock(text, this.name);
      this.status = statusOf(b);
      const values = b?.header ? keptValues(b) : new Map<string, string>();
      for (const [k, v] of this.writing) values.set(k, v);
      for (const [k, v] of this.pending) values.set(k, v);
      this.values = values;
      this.tell(null);
    })();
    this.loading = run.finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private tell(from: KeepMember | null): void {
    for (const m of this.live()) {
      if (m !== from) m.apply(this.values);
      m.status(this.status);
    }
  }

  /** A diagram changed `key`: the others follow at once, and the document a moment later. */
  set(key: string, value: string, from: KeepMember | null): void {
    if (this.values.get(key) === value && !this.pending.has(key)) return;
    this.values.set(key, value);
    this.pending.set(key, value);
    for (const m of this.live()) if (m !== from) m.apply(this.values);
    this.schedule();
  }

  private schedule(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const run = this.queue.then(() => this.write());
      this.queue = run.catch(() => undefined);
    }, keepTiming.writeMs);
  }

  /** Waits for every change made so far to be written (for tests, and before Forget). */
  async settled(): Promise<void> {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.pending.size) {
      const run = this.queue.then(() => this.write());
      this.queue = run.catch(() => undefined);
    }
    await this.queue;
  }

  private target(): Element | null {
    return this.live().map((m) => m.element()).find((e): e is Element => !!e?.isConnected) ?? null;
  }

  /** Each change, read against the document as it is now, as its own small proposal. */
  private async write(): Promise<void> {
    if (!this.pending.size) return;
    const members = this.live();
    if (members.some((m) => m.busy())) return this.schedule();
    const el = this.target();
    // No diagram on the page: kept in memory, written when one is drawn and changed again.
    if (!el) return;
    const todo = [...this.pending];
    this.pending.clear();
    for (const [k, v] of todo) this.writing.set(k, v);
    try {
      for (const [key, value] of todo) {
        const text = await this.edits.read(el, null).catch(() => null);
        const b = text === null ? null : findDataBlock(text, this.name);
        const status = text === null ? this.status : statusOf(b);
        if (status !== this.status) {
          this.status = status;
          for (const m of this.live()) m.status(status);
        }
        if (text === null || status !== "ok") {
          // Kept in the view until the block is there.
          if (!this.pending.has(key)) this.pending.set(key, value);
          continue;
        }
        const e = setKept(text, this.name, key, value);
        if (e) await this.edits.propose(el, { file: null, ...e }).catch(() => false);
      }
    } finally {
      for (const [k, v] of todo) if (this.writing.get(k) === v) this.writing.delete(k);
    }
  }

  /** Takes away the records `which` accepts; the diagrams go back to how they are written. */
  async forget(el: Element, which: (key: string) => boolean): Promise<boolean> {
    for (const k of [...this.pending.keys()]) if (which(k)) this.pending.delete(k);
    await this.settled();
    for (const k of [...this.values.keys()]) if (which(k)) this.values.delete(k);
    this.tell(null);
    const text = await this.edits.read(el, null).catch(() => null);
    if (text === null) return false;
    const e = forgetKept(text, this.name, which);
    if (!e) return true;
    return this.edits.propose(el, { file: null, ...e }).catch(() => false);
  }

  /** Adds the empty block after the flow block `el`, then writes what was clicked meanwhile. */
  async create(el: Element): Promise<boolean> {
    const text = await this.edits.read(el, null).catch(() => null);
    const body = bodies.get(el) ?? "";
    if (text === null || !body.trim()) return false;
    const root = el.getRootNode() as ParentNode;
    const twins = Array.from(root.querySelectorAll?.('[data-self-plugin="flow"]') ?? []).filter((x) => x === el || bodies.get(x) === body);
    const at = locateBlock(text, body, Math.max(0, twins.indexOf(el)));
    const e = at ? createKeepBlock(text, at.to, this.name) : null;
    if (!e || !(await this.edits.propose(el, { file: null, ...e }).catch(() => false))) return false;
    // What is in memory is what the reader sees: it goes into the new block.
    for (const [k, v] of this.values) this.pending.set(k, v);
    await this.load(el);
    if (this.pending.size) await this.settled();
    return true;
  }
}

const keepers = new WeakMap<EditHost, Map<string, Keeper>>();

/**
 * The live copy of block `name` for `edits`, for the document `el` is drawn from: one host may
 * serve the page and the documents its layout cells show, each with blocks of its own.
 */
export function keeperFor(edits: EditHost, name: string, el?: Element | null): Keeper {
  const scope = el?.closest?.("[data-self-layout-key]")?.getAttribute("data-self-layout-key") ?? "";
  let byName = keepers.get(edits);
  if (!byName) keepers.set(edits, (byName = new Map()));
  const id = `${scope}\n${name}`;
  let k = byName.get(id);
  if (!k) byName.set(id, (k = new Keeper(edits, name)));
  return k;
}

// ------------------------------------------------------------------ a drawn diagram, joined

/** What `selfp-fl-set` carries: a kept value from elsewhere for a switch, the machine or the steps. */
export interface SetDetail {
  kind: Slot["kind"];
  id: string;
  value: string;
}

/** A selector (and text) for the control `t` that was used, to find it again in a new drawing. */
function controlKey(t: Element | null): { sel: string; text: string } | null {
  const node = t?.closest?.(".selfp-fl-node[data-id]");
  if (node) return { sel: `.selfp-fl-node[data-id="${node.getAttribute("data-id") ?? ""}"]`, text: "" };
  const b = t?.closest?.("button");
  if (!b) return null;
  const cls = Array.from(b.classList).filter((c) => !/^is-(on|done|playing)$/.test(c));
  return cls.length ? { sel: `button.${cls.join(".")}`, text: b.textContent ?? "" } : null;
}

/**
 * Joins a drawn diagram to `keeper`, its block's live copy. A change the reader makes (the components say
 * so with `selfp-fl-switch`, `selfp-fl-machine` and `selfp-fl-step`) goes to the keeper when it
 * differs from what is known; a change from elsewhere comes back as `selfp-fl-set`, after
 * `known` already says it, so it is never written back (no loop). `drawn` holds the values the
 * diagram was drawn with. A card under `figure` says when the block is missing.
 */
export function attachKeep(doc: Document, svg: SVGElement, figure: HTMLElement, d: FlowDiagram, keeper: Keeper, slots: readonly Slot[], drawn: ReadonlyMap<string, string>): Keeper {
  const known = new Map(drawn);
  const block = () => svg.closest('[data-self-plugin="flow"]');
  let seen = false;
  let shown: HTMLElement | null = null;
  const CE = doc.defaultView?.CustomEvent ?? CustomEvent;
  const member: KeepMember = {
    element: block,
    alive: () => {
      if (svg.isConnected) seen = true;
      return svg.isConnected || !seen;
    },
    busy: () => !!figure.querySelector(".selfp-fl-steps.is-playing"),
    apply: (values) => {
      for (const s of slots) {
        const v = values.get(s.key);
        const want = v !== undefined && s.ok(v) ? v : s.written;
        if (known.get(s.key) === want) continue;
        known.set(s.key, want);
        svg.dispatchEvent(new CE("selfp-fl-set", { detail: { kind: s.kind, id: s.id, value: want } satisfies SetDetail }));
      }
    },
    status: (st) => {
      const bad = st === "missing" || st === "no-header";
      if (!bad) {
        shown?.remove();
        shown = null;
        return;
      }
      if (shown?.getAttribute("data-status") === st) return;
      shown?.remove();
      shown = missingCard(doc, d, st, () => {
        const el = block();
        return el ? keeper.create(el) : Promise.resolve(false);
      });
      shown.setAttribute("data-status", st);
      figure.after(shown);
    },
  };
  keeper.members.add(member);
  const out = (kind: Slot["kind"], id: string, value: string): void => {
    const s = slots.find((x) => x.kind === kind && x.id === id);
    if (!s || known.get(s.key) === value) return;
    known.set(s.key, value);
    keeper.set(s.key, value, member);
  };
  svg.addEventListener("selfp-fl-switch", (e) => {
    const { id, closed } = (e as CustomEvent<{ id: string; closed: boolean }>).detail;
    out("switch", id, closed ? "closed" : "open");
  });
  svg.addEventListener("selfp-fl-machine", (e) => out("state", "state", String((e as CustomEvent).detail)));
  svg.addEventListener("selfp-fl-step", (e) => out("step", "step", String((e as CustomEvent).detail)));
  // A table of the block may have changed it: read it again when the reader comes back.
  let looked = Date.now();
  const look = (): void => {
    if (Date.now() - looked < 1000) return;
    looked = Date.now();
    const el = block();
    if (el) void keeper.load(el);
  };
  figure.addEventListener("pointerenter", look);
  // A running flow (D234) wrote the block: read it again at once. The host says which block.
  const view = doc.defaultView;
  const kept = (e: Event): void => {
    if (!figure.isConnected) {
      view?.removeEventListener("selfscribe:kept", kept);
      return;
    }
    if ((e as CustomEvent<{ name?: string }>).detail?.name !== keeper.name) return;
    const el = block();
    if (el) void keeper.load(el);
  };
  view?.addEventListener("selfscribe:kept", kept);
  figure.addEventListener("focusin", (e) => {
    const k = controlKey(e.target as Element | null);
    if (k) keeper.lastUsed = { ...k, at: Date.now() };
    look();
  });
  // Drawn again by the page just after a click here: the focus goes back where it was.
  const last = keeper.lastUsed;
  const lost = !doc.activeElement || doc.activeElement === doc.body || !doc.activeElement.isConnected;
  if (last && Date.now() - last.at < 2000 && lost) {
    const el = Array.from(figure.querySelectorAll<HTMLElement>(last.sel)).find((x) => !last.text || x.textContent === last.text);
    el?.focus?.({ preventScroll: true });
  }
  if (keeper.status !== "unknown") member.status(keeper.status);
  // The first drawing may have come from memory: check it against the document.
  queueMicrotask(() => {
    const el = block();
    if (el) void keeper.load(el);
  });
  return keeper;
}

/** The card under a diagram whose block is missing: what to add, and Create it. */
function missingCard(doc: Document, d: FlowDiagram, st: KeepStatus, create: () => Promise<boolean>): HTMLElement {
  const name = d.keep ?? "";
  const line = d.keepLine ? `Line ${d.keepLine}: ` : "";
  if (st === "no-header") {
    return card(doc, { tone: "error", title: "Flow diagram", message: `${line}the data block "${name}" needs name, value as its first line. Until then, what is clicked here is not kept.`, source: "name, value" });
  }
  const btn = h(doc, "button", { type: "button", class: "selfp-fl-keep-create", "data-testid": "flow-keep-create", title: `Add a data block called ${name} after this diagram` }, "Create it");
  btn.addEventListener("click", () => {
    (btn as HTMLButtonElement).disabled = true;
    // Refused (the document changed under it, or is read-only): it can be tried again.
    void create().then((ok) => {
      if (!ok) (btn as HTMLButtonElement).disabled = false;
    });
  });
  return card(doc, {
    tone: "error",
    title: "Flow diagram",
    message: `${line}there is no data block called "${name}" in this document, so what is clicked here is not kept. Add these three lines to the document.`,
    source: keepBlockLines(name),
    actions: [btn],
  });
}
