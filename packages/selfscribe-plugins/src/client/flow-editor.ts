/**
 * `flow`: editing a diagram by hand, where it sits in the page. A drawn diagram that the host
 * lets plugins change gets a quiet "Edit" button; editing turns it into a canvas with a slim
 * toolbar over it, and every gesture is a small change to the block's text (flow-edit.ts),
 * written through the host as one undo step. The text stays the only truth: the canvas draws
 * the change at once, ahead of the engine, and when the engine draws the new text the editor
 * moves into the new element as it is (selection, zoom, undo and all), so nothing flickers.
 *
 * Gestures: click to select (Shift adds), drag on empty canvas for a box of selection, drag a
 * node to move it (`at X,Y`, on a 10 unit grid unless Alt is held), drag from a side handle to
 * another node to join them (or to empty canvas for a new node), double-click or Enter to
 * rename, Delete to take away, the arrow keys to nudge (Shift: by 1), Escape to let go and
 * then to leave. Space or the middle button drags the view (a finger on the empty canvas does
 * on a touch screen); Ctrl and the wheel zoom it.
 */

import type { EditHost, HydrateContext } from "selfscribe/client";
import { h, s } from "./dom.js";
import { drawFlow, drawReading, type Drawn } from "./flow.js";
import { ARROWS, PARTS, TONES, isPart, parseFlow, type FlowBlock, type FlowDiagram, type FlowKeep, type FlowNode, type FlowRepeat, type ParseOptions } from "./flow-parse.js";
import { PART_NAMES } from "./flow-circuit.js";
import { SHAPE_DEFS, layoutFlow, measure, nodeSize, type Box, type Pt } from "./flow-layout.js";
import { applyState, boxesOf, glide } from "./flow-state.js";
import { PART_SIZE, labelSide, partPaths } from "./flow-circuit.js";
import { isMachine } from "./flow-interact.js";
import { keeperFor, slotsOf } from "./flow-keep.js";
import { MIN_GAP, guidePath, keepWords, tiedTo } from "./flow-constrain.js";
import { REPEAT_MAX, copyAt } from "./flow-repeat.js";

const measureText = (t: string) => measure(t, 12);
import * as E from "./flow-edit.js";

/** Every drawn flow block's own text, kept after the drawing replaces it. */
export const bodies = new WeakMap<Element, string>();
/** The editor behind each drawn block that can be edited. */
const editorOf = new WeakMap<Element, FlowEditor>();

/** Opens the editor of the block `el` (a showing's "Open" for a diagram on the same page). */
export function editBlock(el: Element): boolean {
  const ed = editorOf.get(el);
  if (!ed) return false;
  ed.enter();
  ed.focusCanvas();
  return true;
}
/** The editor behind the drawn block `el`, when it can be edited (the records strip writes through it, D251). */
export function editorFor(el: Element): FlowEditor | undefined {
  return editorOf.get(el);
}
/** Editors that wrote a text the engine has not drawn yet, by that text. */
const ahead = new Map<string, FlowEditor>();
/** Editors in edit mode, to carry over when their block is drawn again for another reason. */
const open = new Set<FlowEditor>();

const utf8 = (t: string) => new TextEncoder().encode(t).length;
const GRID = 10;
/** The full editor's library and outline start open from this width of its area; under it they start shut. */
const PANELS_OPEN_FROM = 960;
/** The map of the whole drawing in the canvas's corner: its largest size on screen. */
const MAP = { w: 132, h: 96, pad: 12 } as const;

/** Where the block whose text is `body` is in `text` (its `nth` copy); `\r\n` line ends too. */
export function locateBlock(text: string, body: string, nth = 0): { from: number; to: number } | null {
  for (const b of [body, body.replace(/\r?\n/g, "\r\n")]) {
    let at = -1;
    for (let i = 0; i <= nth; i++) {
      at = text.indexOf(b, at + 1);
      if (at < 0) break;
    }
    if (at >= 0 && b) return { from: at, to: at + b.length };
  }
  return null;
}

/** The inside of the `nth` flow fence with nothing in it (```` ```flow ```` straight followed by its close). */
export function emptyFence(text: string, nth: number): { from: number; to: number } | null {
  const re = /^([`~]{3,})[ \t]*flow[ \t]*\r?\n([ \t]*\r?\n)*?(?=\1[ \t]*(\r?\n|$))/gm;
  let k = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (k++ === nth) {
      const open = text.indexOf("\n", m.index) + 1;
      return { from: open, to: m.index + m[0].length };
    }
  }
  return null;
}

/**
 * The change that makes a whole file `file` say `next` (the diagram's text, with `\n` line
 * ends): in the file's own line ends, ending with a line end only if the file did, as the
 * smallest span that differs, in UTF-8 bytes. Null when nothing changes.
 */
export function fileChange(file: string, next: string): { from: number; to: number; insert: string; expect: string } | null {
  const eol = file.includes("\r\n") ? "\r\n" : "\n";
  const ends = /\n$/.test(file);
  let want = next.replace(/\r?\n/g, "\n").replace(/\n+$/, "").replace(/\n/g, eol);
  if (ends && want) want += eol;
  if (want === file) return null;
  const c = E.diff(file, want);
  return { from: utf8(file.slice(0, c.from)), to: utf8(file.slice(0, c.to)), insert: c.insert, expect: file.slice(c.from, c.to) };
}

/** The nearest ancestor of `el` that scrolls (the page area of a document view), or null. */
export function scrollerOf(el: Element): HTMLElement | null {
  const doc = el.ownerDocument;
  const win = doc.defaultView;
  for (let p = el.parentElement; p && p !== doc.body && p !== doc.documentElement; p = p.parentElement) {
    let st: CSSStyleDeclaration | null = null;
    try {
      st = win?.getComputedStyle(p) ?? null;
    } catch {
      st = null;
    }
    if (st && /(auto|scroll|overlay)/.test(`${st.overflowY} ${st.overflow}`)) return p;
  }
  return null;
}

/**
 * Where the full editor goes over the page: the visible part of the page area `r` (the
 * scrolling element's box, cut to the window), or null for the whole window when there is no
 * such area or it is too small to work in.
 */
export function overArea(r: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null, win: { w: number; h: number }): { left: number; top: number; width: number; height: number } | null {
  if (!r || !r.width || !r.height) return null;
  const left = Math.max(0, r.left);
  const top = Math.max(0, r.top);
  const right = win.w ? Math.min(win.w, r.right) : r.right;
  const bottom = win.h ? Math.min(win.h, r.bottom) : r.bottom;
  if (right - left < 240 || bottom - top < 200) return null;
  return { left: Math.round(left), top: Math.round(top), width: Math.round(right - left), height: Math.round(bottom - top) };
}

const flowBlocks = (root: ParentNode) => Array.from(root.querySelectorAll('[data-self-plugin="flow"]'));

/** Draws `element` with an editor behind it, or hands it to the editor that wrote its text. */
export function hydrateEditable(doc: Document, element: Element, src: string, ctx: HydrateContext, lib: ParseOptions = {}): void {
  const edits = ctx.edits as EditHost;
  const root = ctx.root ?? doc;
  const index = Math.max(0, flowBlocks(root).indexOf(element));
  const mine = ahead.get(src);
  if (mine && mine.element !== element) {
    mine.lib = lib;
    return mine.adopt(element, src, index);
  }
  // The same block drawn again after some other change (the host's own undo, a typed edit):
  // an editor open on it a moment ago stays open. It must be the same diagram, near enough:
  // the same place among the blocks, and a node it knew still there.
  for (const ed of open) {
    if (ed.element === element || ed.element.isConnected || ed.index !== index || ed.root !== root || Date.now() - ed.touched > 15000) continue;
    const known = new Set(parseFlow(ed.text).diagram.nodes.map((n) => n.id));
    const now = parseFlow(src).diagram.nodes;
    if (known.size && !now.some((n) => known.has(n.id))) continue;
    ed.lib = lib;
    return ed.adopt(element, src, index);
  }
  for (const ed of [...open])
    if (!ed.element.isConnected && Date.now() - ed.touched > 15000) {
      open.delete(ed);
      ed.detach();
    }
  // A `.flow` file's tab is one block holding the whole file: it opens in the full editor.
  const file = !!element.closest("[data-self-flow-file]");
  const ed = new FlowEditor(doc, element, src, edits, root, index, file, lib);
  if (file) ed.enter();
  else ed.show();
}

/** Forgets every editor (for tests, and for a host closing its documents). */
export function forgetEditors(): void {
  for (const ed of open) ed.detach();
  open.clear();
  ahead.clear();
  clip = null;
}

type Sel = `n:${string}` | `l:${string}` | `g:${string}` | `v:${string}`;

/** Small stroked icons (24-unit box). */
const ICON: Record<string, string[]> = {
  undo: ["M9 14 4 9l5-5", "M4 9h11a5 5 0 0 1 0 10h-3"],
  redo: ["m15 14 5-5-5-5", "M20 9H9a5 5 0 0 0 0 10h3"],
  "zoom-in": ["M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14Z", "m20 20-4-4", "M11 8v6M8 11h6"],
  "zoom-out": ["M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14Z", "m20 20-4-4", "M8 11h6"],
  fit: ["M4 9V4h5", "M15 4h5v5", "M20 15v5h-5", "M9 20H4v-5"],
  tidy: ["M4 6h16", "M4 12h10", "M4 18h13"],
  lr: ["M4 12h15", "m15 8 4 4-4 4"],
  tb: ["M12 4v15", "m8 15 4 4 4-4"],
  step: ["M5 6h14", "M5 12h9", "M5 18h5"],
  edit: ["M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"],
  rect: ["M4 7h16v10H4Z"],
  round: ["M8 7h8a4 4 0 0 1 4 4v2a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-2a4 4 0 0 1 4-4Z"],
  decision: ["M12 3.5 20.5 12 12 20.5 3.5 12Z"],
  database: ["M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3v12c0 1.7-3.1 3-7 3s-7-1.3-7-3Z", "M5 6c0 1.7 3.1 3 7 3s7-1.3 7-3"],
  person: ["M12 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6Z", "M12 9v7M7 12h10M12 16l-4 5M12 16l4 5"],
  document: ["M5 4h14v13c-3-2-5 2-7 1s-4-2-7 0Z"],
  cloud: ["M7 18a4 4 0 0 1-.6-8 6 6 0 0 1 11.4 1.5A3.5 3.5 0 0 1 17.5 18Z"],
  note: ["M5 4h10l4 4v12H5Z", "M15 4v4h4"],
  circuit: ["M3 12h7M14 12h7", "M10 6v12", "M14 9v6"],
  back: ["m10 6-6 6 6 6", "M4 12h16"],
  expand: ["M14 4h6v6", "M20 4l-7 7", "M10 20H4v-6", "M4 20l7-7"],
  export: ["M12 4v11", "m7.5 10.5 4.5 4.5 4.5-4.5", "M5 19h14"],
  help: ["M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z", "M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6", "M12 17h.01"],
  view: ["M3 7V4h3", "M18 4h3v3", "M21 17v3h-3", "M6 20H3v-3", "M8 9h8v6H8Z"],
  state: ["M12 4l8 4-8 4-8-4Z", "M4 12l8 4 8-4", "M4 16l8 4 8-4"],
  library: ["M4 4h6v6H4Z", "M14 4h6v6h-6Z", "M4 14h6v6H4Z", "M14 17h6", "M17 14v6"],
  outline: ["M4 6h16", "M8 12h12", "M8 18h12", "M4 12h.01", "M4 18h.01"],
  group: ["M3 5h18v14H3Z", "M7 9h4v4H7Z", "M13 11h4v4h-4Z"],
  ungroup: ["M3 5h18v14H3Z", "M7 9h4v4H7Z", "M13 11h4v4h-4Z", "M3 5l18 14"],
  "align-left": ["M4 3v18", "M8 7h10v3H8Z", "M8 14h6v3H8Z"],
  "align-center": ["M12 3v18", "M7 7h10v3H7Z", "M9 14h6v3H9Z"],
  "align-right": ["M20 3v18", "M6 7h10v3H6Z", "M10 14h6v3h-6Z"],
  "align-top": ["M3 4h18", "M7 8h3v10H7Z", "M14 8h3v6h-3Z"],
  "align-middle": ["M3 12h18", "M7 7h3v10H7Z", "M14 9h3v6h-3Z"],
  "align-bottom": ["M3 20h18", "M7 6h3v10H7Z", "M14 10h3v6h-3Z"],
  "align-across": ["M3 4v16", "M21 4v16", "M7 9h3v6H7Z", "M14 9h3v6h-3Z"],
  "align-down": ["M4 3h16", "M4 21h16", "M9 7h6v3H9Z", "M9 14h6v3H9Z"],
};

/** What the full editor's panels remember for the session: folded or open (null: not chosen yet). */
const WORK: { rail: boolean | null; panel: boolean | null; open: Record<"outline" | "views" | "states" | "steps", boolean> } = { rail: null, panel: null, open: { outline: true, views: true, states: true, steps: true } };

/** Copied nodes (as text), for Paste in any diagram on the page. */
let clip: string | null = null;
function icon(doc: Document, name: string): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-fle-icon", viewBox: "0 0 24 24", width: 16, height: 16, "aria-hidden": "true" });
  for (const d of ICON[name] ?? []) svg.appendChild(s(doc, "path", { d }));
  return svg;
}

/** A 20 px drawing of the shape or circuit part `word` stands for, from the code that draws them. */
export function shapeIcon(doc: Document, word: string): SVGElement {
  const shape = parseFlow(`node x :${word}`).diagram.nodes[0]?.shape ?? "rect";
  const svg = s(doc, "svg", { class: "selfp-fle-icon is-shape", width: 20, height: 20, "aria-hidden": "true" });
  if (isPart(shape)) {
    const [w, h] = PART_SIZE[shape];
    svg.setAttribute("viewBox", `-2 -2 ${w + 4} ${h + 4}`);
    for (const p of partPaths(shape)) if (p.cls !== "glow") svg.appendChild(s(doc, "path", { d: p.d, class: p.cls === "solid" ? "is-solid" : p.cls === "thick" ? "is-thick" : undefined }));
    return svg;
  }
  if (shape === "text") {
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.appendChild(s(doc, "text", { x: 12, y: 17, "text-anchor": "middle", class: "is-letter" }, "Aa"));
    return svg;
  }
  const [w, h] = shape === "actor" ? [40, 56] : shape === "table" ? [40, 40] : [40, 26];
  const def = SHAPE_DEFS[shape];
  svg.setAttribute("viewBox", `-2 -2 ${w + 4} ${h + 4}`);
  const d = def.path(w, h);
  if (d) svg.appendChild(s(doc, "path", { d }));
  if (def.extra) svg.appendChild(s(doc, "path", { d: def.extra(w, h) }));
  if (shape === "table") svg.appendChild(s(doc, "path", { d: `M0,12H${w}M0,26H${w}` }));
  return svg;
}

/** The shapes on the strip: the word written, what the button says, its icon. */
const STRIP: [string, string, string][] = [
  ["rect", "Box", "rect"],
  ["round", "Rounded box", "round"],
  ["decision", "Decision", "decision"],
  ["database", "Database", "database"],
  ["person", "Person", "person"],
  ["document", "Document", "document"],
  ["cloud", "Cloud", "cloud"],
  ["note", "Note", "note"],
];
const SHAPE_CHOICES: [string, string][] = [
  ["rect", "Box"],
  ["round", "Rounded box"],
  ["pill", "Start or end"],
  ["decision", "Decision"],
  ["database", "Database"],
  ["person", "Person"],
  ["document", "Document"],
  ["cloud", "Cloud"],
  ["note", "Note"],
  ["hexagon", "Hexagon"],
  ["parallelogram", "Input or output"],
  ["ellipse", "Ellipse"],
  ["text", "Text only"],
  ...PARTS.map((p): [string, string] => [p, PART_NAMES[p].replace(/^./, (c) => c.toUpperCase())]),
];

/** The word a node's shape is written with, for the shape list. */
/** A keep rule as it is written after `keep`: `a b in-a-row`, `b below a`, `a inside g` (D256). */
function keepPhrase(k: FlowKeep): string {
  if (k.rule === "inside") return `${k.ids[1]} inside ${k.ids[0]}`;
  if (k.as === "right-of" || k.as === "below") return `${k.ids[1]} ${k.as} ${k.ids[0]}`;
  if (k.as === "beside") return `${k.ids[0]} beside ${k.ids[1]}`;
  if (k.rule === "left-of" || k.rule === "above" || k.rule === "centred-on") return `${k.ids[0]} ${k.rule} ${k.ids[1]}`;
  return `${k.ids.join(" ")} ${k.rule}`;
}

function shapeWord(n: FlowNode): string {
  if (isPart(n.shape)) return n.shape;
  const k = n.kind ?? n.shape;
  const known = SHAPE_CHOICES.find(([w]) => w === k);
  if (known) return known[0];
  return { diamond: "decision", cylinder: "database", actor: "person", start: "pill", end: "pill" }[k] ?? n.shape;
}

/**
 * A change shown at once and waiting for the host: its text, and the undo/redo stacks before it.
 * `drawn`: the engine drew this text (or a later one) before the host answered.
 */
type Commit = { next: string; stacks: { undo: string[]; redo: string[] }; drawn?: boolean };

type Drag =
  | { kind: "move"; ids: string[]; start: Map<string, Pt>; from: Pt; primary: string; moved: boolean; text: string }
  | { kind: "connect"; from: string; side: string; at: Pt; to: Pt; target: string | null }
  | { kind: "marquee"; from: Pt; to: Pt; base: Set<Sel> }
  | { kind: "pan"; from: { x: number; y: number }; pan: { x: number; y: number } }
  | { kind: "shape"; shape: string; over: boolean }
  /** A corner of a box or of a view frame, or a whole view frame (`corner` "move"). */
  | { kind: "resize"; target: Sel; corner: string; start: Box; from: Pt; moved: boolean; text: string }
  /** The handle at the end of a repeat's row (`x`) or column (`y`): copies added or taken away (D256). */
  | { kind: "repeat"; line: number; axis: "x" | "y"; from: Pt; start: number; other: number; step: number; count: number; text: string };

export class FlowEditor {
  editing = false;
  sel = new Set<Sel>();
  zoom = 1;
  pan = { x: 0, y: 0 };
  undoStack: string[] = [];
  redoStack: string[] = [];
  /** When this editor was last used: an old one is not carried over to a block drawn again. */
  touched = Date.now();
  /** Texts written and not yet drawn by the engine, oldest first. */
  private pending: string[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  /**
   * The write lifecycle. `text` is what is shown: `accepted` plus every commit in `inflight`,
   * applied in order (with none in flight, the two are the same). A commit leaves `inflight`
   * when the host answers, in order: accepted, it moves `accepted` forward; refused (or its
   * promise rejected), the text goes back to `accepted` and every commit queued behind it is
   * dropped unwritten, since each was made on top of it. A text changed from elsewhere becomes
   * `accepted` and drops what is in flight; answers to dropped commits are not listened to.
   */
  private accepted: string;
  private inflight: Commit[] = [];
  private drawn: Drawn | null = null;
  private d: FlowDiagram;
  /** Where the at-space of `at X,Y` sits in the picture: the layout's shift less the view's corner. */
  private frame: Pt | null = null;
  private hover: string | null = null;
  private drag: Drag | null = null;
  private space = false;
  private merge: { key: string; time: number } | null = null;
  private wrap: HTMLElement | null = null;
  private bar: HTMLElement | null = null;
  private stepsRow: HTMLElement | null = null;
  private canvas: HTMLElement | null = null;
  private stage: HTMLElement | null = null;
  private status: HTMLElement | null = null;
  private inspector: HTMLElement | null = null;
  private input: HTMLInputElement | null = null;
  private popover: HTMLElement | null = null;

  constructor(
    readonly doc: Document,
    public element: Element,
    public text: string,
    readonly edits: EditHost,
    readonly root: ParentNode,
    public index: number,
    /** The block is a whole `.flow` file in its own tab: always the full editor, no Done. */
    readonly file = false,
    /** Blocks from the files this diagram imports. */
    public lib: ParseOptions = {},
  ) {
    this.d = this.parseSrc(text);
    this.accepted = text;
    this.full = file;
    editorOf.set(element, this);
  }

  focusCanvas(): void {
    this.canvas?.focus({ preventScroll: true });
  }
  /** The editor fills the page area with its workspace (a file's tab, or "Full editor"). */
  full = false;

  // ---------------------------------------------------------------- reading and switching

  /** Draws the diagram as it reads, or the editor when it is open. */
  show(): void {
    if (this.editing) this.build();
    else this.read();
  }

  private read(): void {
    const { doc } = this;
    const figure = drawReading(doc, this.element, this.text, false, { lib: this.lib, ...(this.file ? {} : { keep: { edits: this.edits, at: this.element } }) });
    const btn = h(doc, "button", { type: "button", class: "selfp-fle-enter", "data-testid": "flow-edit", "aria-label": "Edit this diagram", title: "Edit the diagram here (or double-click it)" }, icon(doc, "edit"), "Edit");
    btn.addEventListener("click", () => this.enter());
    if (figure) {
      figure.classList.add("selfp-fle-host");
      figure.appendChild(btn);
      // A double-click on the empty canvas opens it too; one on a part or a link does not.
      figure.querySelector(".selfp-fl-canvas")?.addEventListener("dblclick", (e) => {
        const t = e.target as Element | null;
        if (!t?.closest?.(".selfp-fl-node, .selfp-fl-link, .selfp-fl-link-label, button")) this.enter();
      });
    } else if (this.d.hidden) {
      // Drawn only through its views: a quiet line, in the editor's own previews only.
      const name = this.d.name ? `Diagram ${this.d.name}` : "This diagram";
      this.element.replaceChildren(h(doc, "div", { class: "selfp-fle-entry is-hidden" }, h(doc, "span", {}, `${name}: shown through its views.`), btn));
    } else this.element.appendChild(h(doc, "div", { class: "selfp-fle-entry" }, btn));
  }

  /** Opens the editor. The text does not change. */
  enter(): void {
    if (this.editing) return;
    this.editing = true;
    this.touched = Date.now();
    open.add(this);
    this.sel.clear();
    // A phone has no room to edit in the page: Edit opens the editor over the whole screen,
    // and Done there goes back to the page.
    this.direct = !this.file && this.small();
    if (this.direct) {
      this.full = true;
      this.areaWidth = this.doc.defaultView?.innerWidth || 0;
    }
    this.build();
    // First shown at its own size or smaller; a phone's whole screen may show it larger.
    this.fit(!this.direct);
    this.canvas?.focus();
  }

  /** The editor was opened straight over the whole screen (a phone): there is no editor in the page to go back to. */
  private direct = false;
  /** A phone-sized window, upright or on its side. The styles use the same sizes (`styles-more.ts`). */
  private small(): boolean {
    try {
      return !!this.doc.defaultView?.matchMedia?.("(max-width:620px),(max-height:500px) and (max-width:960px)").matches;
    } catch {
      return false;
    }
  }

  /** Closes the editor and draws the diagram as it reads. */
  leave(): void {
    if (!this.editing) return;
    this.editing = false;
    this.full = this.file;
    this.direct = false;
    this.pinching = false;
    open.delete(this);
    this.unplace();
    this.detach();
    this.drag = null;
    this.wrap = this.canvas = this.stage = this.bar = this.stepsRow = this.status = this.inspector = this.input = this.popover = null;
    this.drawn = null;
    this.frame = null;
    this.stripFor = "";
    this.manualView = false;
    this.read();
    (this.element.querySelector(".selfp-fle-enter") as HTMLElement | null)?.focus();
  }

  /**
   * Takes over `el`, the engine's drawing of `src`. A text this editor wrote is already on
   * screen: the editor's own DOM moves in as it is. Any other text is drawn afresh.
   */
  adopt(el: Element, src: string, index: number): void {
    const old = this.element;
    const focused = this.doc.activeElement;
    const hadFocus = !!focused && old.contains(focused);
    el.replaceChildren(...Array.from(old.childNodes));
    this.element = el;
    editorOf.set(el, this);
    this.touched = Date.now();
    this.index = index;
    bodies.set(el, src);
    const k = this.pending.indexOf(src);
    if (k >= 0) {
      // The engine has caught up to this write; later ones are still on their way.
      for (const t of this.pending.splice(0, k + 1)) if (ahead.get(t) === this) ahead.delete(t);
    } else if (src === this.accepted || this.inflight.some((c) => c.next === src)) {
      // The accepted text drawn again (after a change elsewhere in the document), or one of this
      // editor's own writes drawn before its answer came: nothing changed from elsewhere, and
      // the text shown, with the writes still on their way, stays. A write drawn already (and
      // those before it) is not waited for again when its answer comes.
      const drawn = this.inflight.findIndex((c) => c.next === src);
      for (const c of this.inflight.slice(0, drawn + 1)) c.drawn = true;
    } else if (src !== this.text) {
      // Changed from elsewhere: the text wins, and what this editor had in flight is dropped.
      // Answers still to come for it are not listened to; writes not yet made are not made.
      for (const t of this.pending) if (ahead.get(t) === this) ahead.delete(t);
      this.pending = [];
      this.dropInflight();
      this.text = src;
      this.accepted = src;
      if (this.focus && E.blockBody(src, this.focus) === null) this.focus = null;
      this.d = this.parseSrc(this.src);
      if (this.editing) {
        this.prune();
        this.paint();
      } else this.read();
    }
    if (hadFocus && focused && focused.isConnected) (focused as HTMLElement).focus?.();
  }

  // ---------------------------------------------------------------- writing

  /**
   * Makes `next` the text: drawn at once, then written through the host as one undo step. When
   * the host refuses, the drawing goes back and the toolbar says why.
   */
  commit(change: string, label: string, history: "push" | "undo" | "redo" = "push", mergeKey = "", whole = false): Promise<boolean> {
    const before = this.text;
    this.touched = Date.now();
    // Editing a block, a change is to its lines; in a state, it goes into the state's lines;
    // undo and redo (and `whole` changes) hold whole texts.
    const next = history !== "push" || whole ? change : this.focus ? E.setBlockBody(before, this.focus, change) : this.stateMode ? E.intoState(before, change, this.stateMode) : change;
    const stacks = { undo: [...this.undoStack], redo: [...this.redoStack] };
    // An undo or a redo takes its step (`change`, the top of its stack) off here, after the copy:
    // a refusal puts it back.
    if (history === "undo") this.undoStack.pop();
    else if (history === "redo") this.redoStack.pop();
    if (next === before) return Promise.resolve(true);
    if (history === "push") {
      const now = Date.now();
      // Nudges in a row are one step of this editor's own undo.
      if (!(mergeKey && this.merge?.key === mergeKey && now - this.merge.time < 1500)) this.undoStack.push(before);
      this.merge = mergeKey ? { key: mergeKey, time: now } : null;
      this.redoStack = [];
    } else {
      // An undo or a redo ends a run of nudges: the next nudge is a step of its own.
      this.merge = null;
      (history === "undo" ? this.redoStack : this.undoStack).push(before);
    }
    this.text = next;
    this.d = this.parseSrc(this.src);
    this.prune();
    this.settle = true;
    if (this.editing) this.paint();
    const c: Commit = { next, stacks };
    this.inflight.push(c);
    // A commit dropped by a refusal ahead of it is not written at all.
    const run = this.queue.then(() => (this.inflight.includes(c) ? this.write(c, before, label) : false));
    this.queue = run.catch(() => false);
    return run.then(
      (ok) => this.answered(c, ok),
      () => this.answered(c, false),
    );
  }

  /**
   * Makes `next` the whole text from outside the editor (the records strip: steps added for
   * records, a step following its record's new title, D251), as one undo step. Drawn at once,
   * open or not; a refusal draws the text before it again.
   */
  commitWhole(next: string, label: string): Promise<boolean> {
    const done = this.commit(next, label, "push", "", true);
    if (!this.editing && editorOf.get(this.element) === this) this.read();
    return done;
  }

  /** The host's answer to commit `c`: a rejected write is a refusal. */
  private answered(c: Commit, ok: boolean): boolean {
    const at = this.inflight.indexOf(c);
    // Dropped behind an earlier refusal: that one already put the text back.
    if (at < 0) return false;
    if (ok) {
      // Writes run one at a time, in order: everything before `c` has been answered.
      this.inflight.splice(0, at + 1);
      this.accepted = c.next;
      // Drawn already: the block shows it (or a later write), and no drawing of it is to come.
      if (!c.drawn) {
        bodies.set(this.element, c.next);
        this.pending.push(c.next);
        ahead.set(c.next, this);
        if (ahead.size > 32) ahead.delete(ahead.keys().next().value as string);
      }
      if (this.status?.classList.contains("is-error")) this.say("");
      return true;
    }
    // Back to the last accepted text: `c` and every commit queued behind it are dropped.
    this.dropInflight();
    this.text = this.accepted;
    if (this.focus && E.blockBody(this.text, this.focus) === null) this.focus = null;
    this.d = this.parseSrc(this.src);
    this.prune();
    // A drag begun on the text going away measured its places there: it ends, unwritten.
    if (this.drag && this.drag.kind !== "pan" && this.drag.kind !== "shape") this.drag = null;
    this.settle = true;
    if (this.editing) this.paint();
    // Closed (Done) while the write was on its way: the reading is drawn again, if still its.
    else if (editorOf.get(this.element) === this) this.read();
    this.say("Not changed: this diagram's text could not be found or has changed. Try again.", true);
    return false;
  }

  /**
   * Forgets every commit still waiting for the host. `inflight[0]` was made on the accepted
   * text: the undo and redo stacks go back to what they were then, so the steps of the dropped
   * commits go too (they led back to texts that were never written), and a refused undo or redo
   * gets its step back. A run of nudges ends.
   */
  private dropInflight(): void {
    const first = this.inflight[0];
    if (first) {
      this.undoStack = first.stacks.undo;
      this.redoStack = first.stacks.redo;
    }
    this.inflight = [];
    this.merge = null;
  }

  private async write(commit: Commit, before: string, label: string): Promise<boolean> {
    const { next } = commit;
    const file = await this.edits.read(this.element, null);
    // Dropped while the file was read (the text changed from elsewhere): `before` is gone, and
    // a change made on it must not land on the text that replaced it.
    if (file === null || !this.inflight.includes(commit)) return false;
    // A `.flow` file's tab: the diagram's text is the whole file, always. Only its own line
    // ends, and whether it ends with one, are kept from the file.
    if (this.file) {
      const change = fileChange(file, next);
      if (!change) return true;
      return this.edits.propose(this.element, { file: null, within: [0, utf8(file)], changes: [change], label });
    }
    // Which block with this very text it is, counting from the top.
    const twins = flowBlocks(this.root).filter((e) => e === this.element || bodies.get(e) === before);
    const nth = Math.max(0, twins.indexOf(this.element));
    // An empty block has no text to find: a file's tab is the whole file, a block in a page is
    // the inside of the nth empty flow fence.
    const block = before.trim() ? locateBlock(file, before, nth) : this.file ? { from: 0, to: file.length } : emptyFence(file, nth);
    if (!block) return false;
    const was = file.slice(block.from, block.to);
    const crlf = was !== before && was.replace(/\r\n/g, "\n") === before;
    let want = crlf || (!before.trim() && file.includes("\r\n")) ? next.replace(/\r?\n/g, "\r\n") : next;
    // Text written into an empty fence needs its own line end before the closing fence.
    if (!before.trim() && !this.file && want && !/\n$/.test(want)) want += file.includes("\r\n") ? "\r\n" : "\n";
    const c = E.diff(was, want);
    const at = (i: number) => utf8(file.slice(0, block.from + i));
    return this.edits.propose(this.element, {
      file: null,
      within: [utf8(file.slice(0, block.from)), utf8(file.slice(0, block.to))],
      changes: [{ from: at(c.from), to: at(c.to), insert: c.insert, expect: was.slice(c.from, c.to) }],
      label,
    });
  }

  /**
   * Takes this diagram's rows out of the data block it keeps in (`set keep=`): a named diagram's
   * rows all start with its name; an unnamed one's are its switches, `state` and `step`.
   */
  async forgetKept(): Promise<boolean> {
    const d = parseFlow(this.text, this.lib).diagram;
    if (!d.keep || this.file) return false;
    const own = new Set(slotsOf(d, { machine: isMachine(d), step: 1 }).map((s) => s.key));
    const which = d.name ? (k: string) => k.startsWith(`${d.name}.`) : (k: string) => own.has(k);
    const ok = await keeperFor(this.edits, d.keep, this.element).forget(this.element, which);
    this.say(ok ? `Forgot what was clicked: ${d.name ?? "this diagram"} starts as written.` : `Not changed: the data block ${d.keep} could not be changed.`, !ok);
    return ok;
  }

  /** Goes one step back; `commit` takes the step off the stack (and puts it back if refused). */
  undo(): void {
    const prev = this.undoStack[this.undoStack.length - 1];
    if (prev !== undefined) void this.commit(prev, "Undo diagram edit", "undo");
  }
  redo(): void {
    const next = this.redoStack[this.redoStack.length - 1];
    if (next !== undefined) void this.commit(next, "Redo diagram edit", "redo");
  }

  /** Forgets selected things the text no longer has. */
  private prune(): void {
    const ids = new Set([...this.d.nodes.map((n) => `n:${n.id}`), ...this.d.links.map((l) => `l:${l.id}`), ...this.d.groups.map((g) => `g:${g.id}`), ...this.d.views.map((v) => `v:${v.name}`)]);
    for (const k of [...this.sel]) if (!ids.has(k)) this.sel.delete(k);
  }

  /**
   * A line under the toolbar: an error stays until the next change that works; a plain note
   * fades after four seconds. Long words end in an ellipsis, with the whole of them as a tooltip.
   */
  private say(msg: string, error = false): void {
    const st = this.status;
    if (!st) return;
    clearTimeout(this.sayTimer);
    st.textContent = msg;
    st.title = msg;
    st.hidden = !msg;
    st.classList.remove("is-going");
    st.classList.toggle("is-error", error);
    if (!msg || error) return;
    const win = this.doc.defaultView;
    this.sayTimer = win?.setTimeout(() => {
      st.classList.add("is-going");
      this.sayTimer = win.setTimeout(() => {
        if (st.textContent === msg) {
          st.hidden = true;
          st.textContent = "";
        }
      }, 300);
    }, 4000);
  }
  private sayTimer: number | undefined;

  // ---------------------------------------------------------------- the editor's frame

  private build(): void {
    const { doc } = this;
    const tool = (name: string, label: string, tip: string, iconName: string | null, text?: string): HTMLButtonElement => {
      const b = h(doc, "button", { type: "button", class: `selfp-fle-tool is-${name}`, "data-testid": `flow-tool-${name}`, "aria-label": label, title: tip }) as HTMLButtonElement;
      if (iconName) b.appendChild(icon(doc, iconName));
      if (text) b.appendChild(h(doc, "span", { class: "selfp-fle-tool-text" }, text));
      return b;
    };
    // A file's tab has no page to go back to; the full editor goes back to the page; inline is Done.
    const done = h(doc, "button", { type: "button", class: "selfp-fle-tool is-done", "data-testid": "flow-done", title: "Stop editing (Escape)" }, "Done") as HTMLButtonElement;
    done.addEventListener("click", () => this.leave());
    const back = tool("back", "Back to the page", "Back to the diagram in the page (Escape)", "back", "Back to the page");
    back.classList.add("is-done");
    back.addEventListener("click", () => this.setFull(false));
    const grow = tool("full", "Full editor", "Open this diagram in the full editor, over the page", "expand", "Full editor");
    grow.addEventListener("click", () => this.setFull(true));
    const help = tool("help", "Keys and gestures", "Show the keys and gestures (?)", "help");
    help.addEventListener("click", () => this.toggleHelp());
    const undo = tool("undo", "Undo", "Undo the last change to this diagram", "undo");
    const redo = tool("redo", "Redo", "Redo the change undone", "redo");
    undo.addEventListener("click", () => this.undo());
    redo.addEventListener("click", () => this.redo());
    const strip = h(doc, "div", { class: "selfp-fle-strip", role: "group", "aria-label": "Add a shape" });
    for (const [word, label, ic] of STRIP) strip.appendChild(this.shapeButton(word, label, ic));
    const circuit = tool("circuit", "Circuit parts", "Add a circuit part", "circuit", "Circuit");
    circuit.setAttribute("aria-haspopup", "true");
    circuit.setAttribute("aria-expanded", "false");
    circuit.addEventListener("click", () => this.togglePopover(circuit));
    strip.appendChild(circuit);
    // The diagram's blocks, in the page's editor too (the full editor has them in its library).
    const blocksTool = tool("blocks", "Blocks", "Place one of this diagram's blocks", "library", "Blocks");
    blocksTool.setAttribute("aria-haspopup", "true");
    blocksTool.setAttribute("aria-expanded", "false");
    blocksTool.hidden = true;
    blocksTool.addEventListener("click", () => this.togglePopover(blocksTool, "blocks"));
    strip.appendChild(blocksTool);
    const addStep = tool("add-step", "Add a step", "Add a step showing what is selected", "step", "Add step");
    addStep.addEventListener("click", () => this.addStep());
    const tidy = tool("tidy", "Tidy", "Let the layout place everything again", "tidy", "Tidy");
    tidy.addEventListener("click", () => void this.commit(E.tidy(this.src), "Tidy diagram"));
    const dir = tool("direction", "Direction", "Run the diagram the other way", "lr");
    dir.addEventListener("click", () => void this.commit(E.setDirection(this.src, this.d.direction === "LR" || this.d.direction === "RL" ? "TB" : "LR"), "Change direction"));
    // Its own slim line under the toolbar, only while there is something to say.
    this.status = h(doc, "div", { class: "selfp-fle-status", role: "status", "aria-live": "polite", hidden: true });
    const group = (...kids: Node[]) => h(doc, "div", { class: "selfp-fle-group" }, ...kids);
    const addView = tool("add-view", "Add view", "Save what the canvas shows now as a named view", "view", "Add view");
    addView.addEventListener("click", () => this.addView());
    const first = this.file ? [] : [group(this.full && !this.direct ? back : done)];
    if (this.focus) {
      // Editing a block: say so, with the way back to the whole diagram first.
      const out = tool("block-back", "Back to the diagram", "Back to the whole diagram (Escape)", "back", "Back");
      out.addEventListener("click", () => this.leaveBlock());
      first.push(h(doc, "div", { class: "selfp-fle-group is-block", role: "group", "aria-label": `Editing block ${this.focus}` }, h(doc, "span", { class: "selfp-fle-crumb", "data-testid": "flow-block-editing" }, "Editing block ", h(doc, "strong", {}, this.focus)), out) as HTMLElement);
    }
    if (this.stateMode) {
      // Editing a state: a clear badge, the way back, and a preview of the move into it.
      const st = parseFlow(this.text).diagram.states.find((s) => s.name === this.stateMode);
      const out = tool("state-back", "Back to the base", "Back to the diagram as written (Escape)", "back", "Back to the base");
      out.setAttribute("data-testid", "flow-state-back");
      out.addEventListener("click", () => this.leaveState());
      const play = tool("state-preview", "Preview", "Play the move from the diagram as written into this state", "lr", "Preview");
      play.setAttribute("data-testid", "flow-state-preview");
      play.addEventListener("click", () => this.previewState());
      first.push(h(doc, "div", { class: "selfp-fle-group is-block is-state", role: "group", "aria-label": `Editing state ${this.stateMode}` }, h(doc, "span", { class: "selfp-fle-crumb", "data-testid": "flow-state-editing" }, "Editing state: ", h(doc, "strong", {}, st?.title || this.stateMode)), out, play) as HTMLElement);
    }
    const addState = tool("add-state", "Add state", "Add a state: the same drawing with some things changed", "state", "Add state");
    addState.addEventListener("click", () => {
      // The states are listed in the full editor's panel.
      if (!this.full) this.setFull(true);
      this.addState();
    });
    // Export is a tool of this bar, at its far end. The app that shows the page does the
    // exporting: it is asked with an event, and a page with no exporter does nothing.
    const exportTool = tool("export", "Export", "Save this diagram as SVG, PDF or PNG", "export", "Export");
    exportTool.addEventListener("click", () => {
      const Ev = doc.defaultView?.CustomEvent;
      if (Ev) this.element.dispatchEvent(new Ev("selfscribe:export-block", { bubbles: true }));
    });
    const end = h(doc, "div", { class: "selfp-fle-group is-end" }, exportTool);
    const last = this.full ? [group(help), end] : [group(grow, help), end];
    // A diagram that keeps what is clicked (`set keep=`) can let go of it from here.
    const whole = parseFlow(this.text, this.lib).diagram;
    const keeps: HTMLElement[] = [];
    if (whole.keep && !this.file) {
      const forget = tool("keep-forget", "Forget", `Take this diagram's rows out of the data block ${whole.keep}, so it starts as written`, null, "Forget");
      forget.setAttribute("data-testid", "flow-keep-forget");
      forget.addEventListener("click", () => void this.forgetKept());
      keeps.push(forget);
    }
    // The tools that draw. On a wide screen they sit in the bar like the rest; on a phone
    // they are one row of their own that slides sideways, so the bar stays two rows.
    const reel = h(doc, "div", { class: "selfp-fle-reel" }, strip, group(addStep, addView, addState, tidy, dir, ...keeps));
    this.bar = h(doc, "div", { class: "selfp-fle-bar", role: "toolbar", "aria-label": "Diagram editor" }, ...first, group(undo, redo), reel, ...last);
    // A diagram file has no document to keep in: say so, with the line.
    const note = whole.keep && this.file ? h(doc, "div", { class: "selfp-fle-note", role: "note", "data-testid": "flow-keep-note" }, `Line ${whole.keepLine ?? 1}: kept only in a document. In a diagram file, set keep= does nothing, so the switches, the steps and the machine start as written.`) : null;
    this.stepsRow = h(doc, "div", { class: "selfp-fle-steps", role: "group", "aria-label": "Steps" });
    this.stage = h(doc, "div", { class: "selfp-fle-stage" });
    this.canvas = h(doc, "div", { class: "selfp-fle-canvas", "data-testid": "flow-canvas", tabindex: 0, role: "application", "aria-label": "Diagram canvas. Click to select, drag to move, Delete to remove, Escape to finish. Press ? for keys." }, this.stage);
    this.stripFor = "";
    this.inspector = null;
    this.popover = null;
    this.level = null;
    this.map = null;
    // The view's own controls sit in the canvas's lower corners, in the page and at full size.
    this.canvas.append(this.buildViewBar(), this.buildMap());
    if (this.full) {
      this.rail = this.buildRail();
      this.panel = this.buildPanel();
      const body = h(doc, "div", { class: "selfp-fle-body" }, this.rail, this.canvas, this.panel);
      this.wrap = h(doc, "div", { class: `selfp-fle is-full${this.file ? " is-file" : " is-over"}${this.direct ? " is-screen" : ""}`, role: "region", "aria-label": "Full diagram editor" }, this.bar, note, this.status, body);
    } else {
      this.rail = this.panel = null;
      this.wrap = h(doc, "div", { class: "selfp-fle" }, this.bar, this.status, this.stepsRow, this.canvas);
    }
    this.listen();
    this.element.replaceChildren(this.wrap);
    this.placeFull();
    this.paint();
  }

  // ---------------------------------------------------------------- the full editor

  private rail: HTMLElement | null = null;
  private panel: HTMLElement | null = null;
  /** How wide the full editor is (the page area's width), to fold its panels when it is narrow. */
  private areaWidth = 0;
  private narrow(): boolean {
    // Both panels open take 470 pixels: under this the canvas between them is a slit (a tablet).
    return ((this.full && !this.file ? this.areaWidth : this.element.clientWidth) || 1000) < PANELS_OPEN_FROM;
  }
  private resizing: (() => void) | null = null;

  /** Grows the editor to fill the page area (or back to the page), keeping its state. */
  setFull(on: boolean): void {
    if (this.file || on === this.full || !this.editing) return;
    this.endText?.(true);
    this.closeMenu();
    this.full = on;
    // The panels fold on a narrow page area, not a narrow text column.
    const area = scrollerOf(this.element)?.getBoundingClientRect();
    this.areaWidth = area?.width || this.doc.defaultView?.innerWidth || 0;
    this.build();
    this.fit(false);
    (on ? (this.canvas as HTMLElement | null) : (this.bar?.querySelector('[data-testid="flow-tool-full"]') as HTMLElement | null))?.focus();
  }

  /**
   * Sizes the full editor: over the page area of the document view (`.ed-preview`, else the
   * window) when grown from the page; the height of its container in a file's tab.
   */
  private placeFull(): void {
    const wrap = this.wrap;
    const win = this.doc.defaultView;
    this.unplace();
    if (!wrap || !this.full) return;
    // A file's tab is its own area, and does not scroll (so it is not found as a scroller).
    const scroller = (this.file ? (this.element.closest("[data-self-flow-file]") as HTMLElement | null) : null) ?? scrollerOf(this.element);
    const fit = (): void => {
      if (!wrap.isConnected) return;
      if (this.file) {
        // The tab does not scroll: a focus that nudged it would hide the toolbar's top edge
        // and make this measure too tall.
        if (scroller && scroller.scrollTop) scroller.scrollTop = 0;
        const r = scroller?.getBoundingClientRect();
        const top = wrap.getBoundingClientRect().top;
        const bottom = r && r.height ? r.bottom : (win?.innerHeight ?? 0);
        // (A phone on its side has less than that: there the tab is as tall as there is room.)
        wrap.style.height = `${Math.max(this.small() ? 200 : 420, Math.round(bottom - top - 12))}px`;
        return;
      }
      const box = overArea(scroller?.getBoundingClientRect() ?? null, { w: win?.innerWidth ?? 0, h: win?.innerHeight ?? 0 });
      if (!box) return void wrap.classList.add("is-window");
      wrap.classList.remove("is-window");
      wrap.style.left = `${box.left}px`;
      wrap.style.top = `${box.top}px`;
      wrap.style.width = `${box.width}px`;
      wrap.style.height = `${box.height}px`;
    };
    // Over the page, the page behind holds still, and is where it was on the way back.
    if (!this.file && scroller) {
      const keep = { el: scroller, top: scroller.scrollTop, overflow: scroller.style.overflow };
      scroller.style.overflow = "hidden";
      this.release = () => {
        keep.el.style.overflow = keep.overflow;
        keep.el.scrollTop = keep.top;
      };
    }
    fit();
    win?.addEventListener("resize", fit);
    const RO = (win as (Window & { ResizeObserver?: typeof ResizeObserver }) | null)?.ResizeObserver;
    const ro = RO && scroller ? new RO(() => fit()) : null;
    if (ro && scroller) ro.observe(scroller);
    const still = this.file && scroller ? scroller : null;
    still?.addEventListener("scroll", fit);
    // A canvas that changes width (a phone turned, a window dragged) shows all of the drawing
    // again, unless the view was moved by hand: then only the map follows. A change of height
    // alone (the selected thing's controls coming and going) leaves the drawing where it is.
    const c = this.canvas;
    let was = { w: c?.clientWidth ?? 0, h: c?.clientHeight ?? 0 };
    const sized = RO && c
      ? new RO(() => {
          const now = { w: c.clientWidth, h: c.clientHeight };
          if (now.w === was.w && now.h === was.h) return;
          const wider = now.w !== was.w;
          was = now;
          if (this.drag || this.pinching) return;
          if (wider && (!this.manualView || this.openAt === this.viewKey())) this.fit(false);
          else this.place();
        })
      : null;
    if (sized && c) sized.observe(c);
    this.resizing = () => {
      still?.removeEventListener("scroll", fit);
      win?.removeEventListener("resize", fit);
      ro?.disconnect();
      sized?.disconnect();
    };
  }

  /**
   * Takes this editor's listeners off the window and the page, and lets go of a held Space.
   * The page's scroll is left as it is: only `leave` (through `unplace`) puts it back.
   */
  detach(): void {
    this.resizing?.();
    this.resizing = null;
    this.unblur?.();
    this.unblur = null;
    this.space = false;
  }

  /** Undoes `placeFull`: listeners off, the page free to scroll again where it was. */
  private unplace(): void {
    this.resizing?.();
    this.resizing = null;
    this.release?.();
    this.release = null;
  }
  private release: (() => void) | null = null;

  /** The Library: every shape and part, searchable; click to add one, or drag it in. */
  private buildRail(): HTMLElement {
    const { doc } = this;
    const narrow = this.narrow();
    const shut = WORK.rail ?? narrow;
    const rail = h(doc, "aside", { class: `selfp-fle-rail${shut ? " is-shut" : ""}`, "data-testid": "flow-library", "aria-label": "Library" });
    const toggle = h(doc, "button", { type: "button", class: "selfp-fle-fold", "aria-expanded": String(!shut), "aria-label": shut ? "Show the library" : "Hide the library", title: shut ? "Show the library" : "Hide the library" }, icon(doc, "library"), h(doc, "span", {}, "Library")) as HTMLButtonElement;
    toggle.addEventListener("click", () => {
      WORK.rail = !rail.classList.contains("is-shut");
      rail.classList.toggle("is-shut", WORK.rail);
      toggle.setAttribute("aria-expanded", String(!WORK.rail));
      toggle.setAttribute("aria-label", WORK.rail ? "Show the library" : "Hide the library");
      toggle.title = toggle.getAttribute("aria-label") ?? "";
    });
    const search = h(doc, "input", { type: "search", class: "selfp-fle-search", "data-testid": "flow-lib-search", placeholder: "Search shapes and parts", "aria-label": "Search the library" }) as HTMLInputElement;
    const list = h(doc, "div", { class: "selfp-fle-lib" });
    const section = (title: string, items: [string, string, string | null][]) => {
      const box = h(doc, "div", { class: "selfp-fle-lib-group", role: "group", "aria-label": title }, h(doc, "div", { class: "selfp-fle-lib-title" }, title));
      for (const [word, label, ic] of items) box.appendChild(this.shapeButton(word, label, ic, `flow-lib-${word}`, true));
      return box;
    };
    list.append(
      h(doc, "div", { class: "selfp-fle-lib-group selfp-fle-lib-blocks", role: "group", "aria-label": "Blocks", hidden: true }),
      section(
        "Shapes",
        SHAPE_CHOICES.filter(([w]) => !(PARTS as readonly string[]).includes(w)).map(([w, l]): [string, string, string | null] => [w, l, ICON[w] ? w : null]),
      ),
      section(
        "Circuit parts",
        PARTS.map((p): [string, string, string | null] => [p, PART_NAMES[p].replace(/^./, (c) => c.toUpperCase()), null]),
      ),
    );
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      for (const b of Array.from(list.querySelectorAll<HTMLElement>(".selfp-fle-libitem"))) b.hidden = !!q && !(b.textContent ?? "").toLowerCase().includes(q) && !(b.getAttribute("data-word") ?? "").includes(q);
      for (const g of Array.from(list.querySelectorAll<HTMLElement>(".selfp-fle-lib-group"))) g.hidden = !g.querySelector(".selfp-fle-libitem:not([hidden])");
    });
    search.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key === "Enter") (list.querySelector(".selfp-fle-libitem:not([hidden])") as HTMLButtonElement | null)?.click();
    });
    rail.append(toggle, h(doc, "div", { class: "selfp-fle-rail-body" }, search, list));
    return rail;
  }

  /** The panel: the outline of everything drawn, the views, and the steps; each folds. */
  private buildPanel(): HTMLElement {
    const { doc } = this;
    const narrow = this.narrow();
    const shut = WORK.panel ?? narrow;
    const panel = h(doc, "aside", { class: `selfp-fle-panel${shut ? " is-shut" : ""}`, "aria-label": "Outline, views and steps" });
    const toggle = h(doc, "button", { type: "button", class: "selfp-fle-fold", "aria-expanded": String(!shut), "aria-label": shut ? "Show the outline" : "Hide the outline", title: shut ? "Show the outline, views and steps" : "Hide the outline, views and steps" }, icon(doc, "outline"), h(doc, "span", {}, "Outline")) as HTMLButtonElement;
    toggle.addEventListener("click", () => {
      WORK.panel = !panel.classList.contains("is-shut");
      panel.classList.toggle("is-shut", WORK.panel);
      toggle.setAttribute("aria-expanded", String(!WORK.panel));
    });
    const section = (key: "outline" | "views" | "states" | "steps", title: string, testid: string) => {
      const body = h(doc, "div", { class: "selfp-fle-sec-body", "data-testid": testid });
      const head = h(doc, "button", { type: "button", class: "selfp-fle-sec-head", "aria-expanded": String(WORK.open[key]), title: `Show or hide ${title.toLowerCase()}` }, title) as HTMLButtonElement;
      const sec = h(doc, "section", { class: `selfp-fle-sec${WORK.open[key] ? "" : " is-folded"}`, "aria-label": title }, head, body);
      head.addEventListener("click", () => {
        WORK.open[key] = !WORK.open[key];
        sec.classList.toggle("is-folded", !WORK.open[key]);
        head.setAttribute("aria-expanded", String(WORK.open[key]));
      });
      return sec;
    };
    panel.append(toggle, h(doc, "div", { class: "selfp-fle-panel-body" }, section("outline", "Outline", "flow-outline"), section("views", "Views", "flow-views"), section("states", "States", "flow-states"), section("steps", "Steps", "flow-steps")));
    return panel;
  }

  /** Every group, node and link as a tree, in the order they are written. */
  private paintOutline(d: FlowDiagram): void {
    const box = this.panel?.querySelector('[data-testid="flow-outline"]');
    if (!box) return;
    const { doc } = this;
    const item = (key: Sel, label: string, depth: number, kind: string) => {
      const b = h(doc, "button", { type: "button", class: `selfp-fle-oitem is-${kind}`, "data-testid": `flow-outline-${key.slice(2)}`, "data-key": key, title: "Click to select, double-click to rename" }, label) as HTMLButtonElement;
      b.style.paddingLeft = `${8 + depth * 14}px`;
      b.addEventListener("click", (e) => {
        if ((e as MouseEvent).shiftKey) {
          if (this.sel.has(key)) this.sel.delete(key);
          else this.sel.add(key);
        } else this.sel = new Set([key]);
        this.paintSelection();
      });
      b.addEventListener("dblclick", () => {
        this.sel = new Set([key]);
        this.paintSelection();
        this.editText(key);
      });
      return b;
    };
    const out: HTMLElement[] = [];
    const depthOf = (parent: string | undefined): number => (parent ? 1 + depthOf(d.groups.find((g) => g.id === parent)?.parent) : 0);
    const walk = (parent: string | undefined): void => {
      for (const g of d.groups.filter((x) => x.parent === parent)) {
        out.push(item(`g:${g.id}`, g.text || g.id, depthOf(parent), "group"));
        walk(g.id);
      }
      for (const n of d.nodes.filter((x) => x.parent === parent)) out.push(item(`n:${n.id}`, n.text || n.id, depthOf(parent), "node"));
    };
    walk(undefined);
    const name = (id: string) => d.nodes.find((n) => n.id === id)?.text || id;
    for (const L of d.links) out.push(item(`l:${L.id}`, `${name(L.from)} → ${name(L.to)}${L.text ? ` · ${L.text}` : ""}`, 0, "link"));
    box.replaceChildren(...(out.length ? out : [h(doc, "p", { class: "selfp-fle-quiet" }, "Nothing drawn yet.")]));
  }

  private shapeButton(word: string, label: string, ic: string | null, testid = `flow-shape-${word}`, named = false): HTMLButtonElement {
    const { doc } = this;
    const b = h(doc, "button", { type: "button", class: named ? "selfp-fle-libitem" : "selfp-fle-shape", "data-testid": testid, "data-word": word, "aria-label": `Add ${/^[aeiou]/i.test(label) ? "an" : "a"} ${label.toLowerCase()}`, title: `${label}: click to add, or drag onto the diagram` }) as HTMLButtonElement;
    // A drawn icon where there is one, else a small drawing of the shape or part itself.
    b.appendChild(ic ? icon(doc, ic) : shapeIcon(doc, word));
    if (!ic || named) b.appendChild(h(doc, "span", {}, label));
    b.addEventListener("click", () => {
      this.closePopover();
      this.addShape(word, null);
    });
    b.addEventListener("pointerdown", (e) => {
      if ((e as PointerEvent).button !== 0) return;
      this.drag = { kind: "shape", shape: word, over: false };
      this.follow();
    });
    return b;
  }

  private togglePopover(anchor: HTMLButtonElement, what: "circuit" | "blocks" = "circuit"): void {
    if (this.popover) {
      const same = this.popover.getAttribute("data-what") === what;
      this.closePopover();
      if (same) return;
    }
    const { doc } = this;
    const list = h(doc, "div", { class: `selfp-fle-popover is-${what}`, role: "group", "aria-label": what === "blocks" ? "Blocks" : "Circuit parts", "data-what": what });
    if (what === "blocks") for (const b of this.blocks()) list.appendChild(this.blockItem(b));
    else for (const p of PARTS) list.appendChild(this.shapeButton(p, PART_NAMES[p].replace(/^./, (c) => c.toUpperCase()), null));
    list.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key === "Escape") {
        e.stopPropagation();
        this.closePopover();
        anchor.focus();
      }
    });
    anchor.setAttribute("aria-expanded", "true");
    // On a phone the tools slide in a row that cuts off what hangs out of it: the list is
    // the editor's own child there, over the row.
    if (this.full && this.small() && this.wrap) this.wrap.appendChild(list);
    else anchor.after(list);
    this.popover = list;
    (list.querySelector("button") as HTMLButtonElement | null)?.focus();
  }
  private closePopover(): void {
    this.popover?.remove();
    this.popover = null;
    for (const t of ["circuit", "blocks"]) this.bar?.querySelector(`[data-testid="flow-tool-${t}"]`)?.setAttribute("aria-expanded", "false");
  }

  // ---------------------------------------------------------------- drawing

  /** Draws `text` (the editor's own, or a move under way) on the canvas. */
  private paint(text = this.src): void {
    if (!this.stage) return;
    const d = text === this.src ? this.d : this.parseSrc(text);
    const focusKey = (this.doc.activeElement as Element | null)?.getAttribute?.("data-testid");
    const drawn = drawFlow(this.doc, d);
    // Keep what does not move still on screen: the layout shifts everything to its margin and
    // the picture's box follows the links, so the view makes up for both.
    const pinned = d.nodes.find((n) => n.x !== undefined && n.y !== undefined);
    const box = pinned ? drawn.lay.nodes.get(pinned.id) : undefined;
    const off = box && pinned ? { x: box.x - (pinned.x ?? 0), y: box.y - (pinned.y ?? 0) } : { x: 0, y: 0 };
    const frame = { x: off.x - drawn.view.x, y: off.y - drawn.view.y };
    if (this.frame) {
      this.pan.x += (this.frame.x - frame.x) * this.zoom;
      this.pan.y += (this.frame.y - frame.y) * this.zoom;
    }
    this.frame = frame;
    this.offset = off;
    this.drawn = drawn;
    this.shown = d;
    this.decorate(drawn, d);
    this.stage.replaceChildren(drawn.svg);
    this.place();
    this.paintSelection();
    this.paintSteps(d);
    const blocksTool = this.bar?.querySelector('[data-testid="flow-tool-blocks"]') as HTMLElement | null;
    if (blocksTool) blocksTool.hidden = this.full || !this.blocks().length;
    if (this.full) {
      this.paintLibraryBlocks();
      this.paintOutline(d);
      this.paintViews(d);
      this.paintStates();
      this.paintStepList(d);
      // The lists are new: show the selection on them too.
      this.paintSelection();
    }
    this.paintEmpty(d);
    const undo = this.bar?.querySelector('[data-testid="flow-tool-undo"]') as HTMLButtonElement | null;
    const redo = this.bar?.querySelector('[data-testid="flow-tool-redo"]') as HTMLButtonElement | null;
    if (undo) undo.disabled = !this.undoStack.length;
    if (redo) redo.disabled = !this.redoStack.length;
    const dir = this.bar?.querySelector('[data-testid="flow-tool-direction"]');
    if (dir) {
      const across = d.direction === "LR" || d.direction === "RL";
      dir.replaceChildren(icon(this.doc, across ? "lr" : "tb"), h(this.doc, "span", { class: "selfp-fle-tool-text" }, across ? "Across" : "Down"));
      dir.setAttribute("aria-label", across ? "Direction: across. Make it run down" : "Direction: down. Make it run across");
    }
    if (focusKey && !this.drag) (this.wrap?.querySelector(`[data-testid="${focusKey}"]`) as HTMLElement | null)?.focus?.();
    if (this.settle && !this.drag) {
      this.settle = false;
      this.autoView();
    }
  }
  private offset: Pt = { x: 0, y: 0 };
  /** The diagram now on the canvas: the text's, or a move under way. */
  private shown: FlowDiagram = parseFlow("").diagram;
  /** A view's frame in the drawing's units. */
  private viewBox(name: string): Box | undefined {
    const v = this.shown.views.find((x) => x.name === name);
    return v ? { x: v.x + this.offset.x, y: v.y + this.offset.y, w: v.w, h: v.h } : undefined;
  }
  /** A write was just drawn: the view is checked once the drawing is in place. */
  private settle = false;
  /** The person zoomed or panned by hand in this session: the view is theirs. */
  manualView = false;

  /** After a write: the canvas shows the whole drawing (see `viewFor`), or by hand, the node just placed. */
  private autoView(): void {
    const c = this.canvas;
    const drawn = this.drawn;
    if (!c || !drawn) return;
    const cw = c.clientWidth;
    const focusBox = this.focusNode ? drawn.lay.nodes.get(this.focusNode) : undefined;
    this.focusNode = null;
    // Not laid out (a test, a hidden tab): nothing to fit to.
    if (!cw) return;
    const v = drawn.view;
    const ch = this.full ? c.clientHeight : parseFloat(c.style.height) || c.clientHeight;
    const ext = this.extent();
    const r = viewFor({ cw, ch, w: ext.w, h: ext.h, x0: ext.x, y0: ext.y, zoom: this.zoom, pan: this.pan, manual: this.manualView, focus: focusBox ? { x: focusBox.x - v.x, y: focusBox.y - v.y, w: focusBox.w, h: focusBox.h } : null, ...(this.full ? { height: ch } : {}) });
    if (!this.full && r.height !== ch) c.style.height = `${r.height}px`;
    this.zoom = r.zoom;
    this.pan = r.pan;
    this.place();
  }

  /** Names, tab stops and hit areas on the drawing, for editing. */
  private decorate(drawn: Drawn, d: FlowDiagram): void {
    const { svg } = drawn;
    svg.classList.add("is-editing");
    const name = (id: string) => d.nodes.find((n) => n.id === id)?.text || id;
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-node"))) {
      const id = el.getAttribute("data-id") ?? "";
      el.setAttribute("data-testid", `flow-node-${id}`);
      el.setAttribute("tabindex", "0");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", `${name(id)}. Enter to rename, Delete to remove, arrow keys to move`);
      for (const t of Array.from(el.querySelectorAll(":scope > title"))) t.remove();
      // A circuit part is a few thin lines, and its label sits outside its box: a click in the
      // middle of it (where a pointer, or a test, aims) went through to the group behind (D256,
      // a lamp in a repeated cell). An unseen box over the part takes the pointer, as a switch's does.
      const n = d.nodes.find((x) => x.id === id);
      const b = drawn.lay.nodes.get(id);
      if (n && b && isPart(n.shape) && !Array.from(el.children).some((c) => c.classList.contains("selfp-fl-hit"))) {
        el.insertBefore(s(this.doc, "rect", { class: "selfp-fl-hit", x: -5, y: -5, width: Math.round(b.w + 10), height: Math.round(b.h + 10), rx: 6, fill: "transparent" }), el.firstChild);
      }
    }
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-link"))) {
      const id = el.getAttribute("data-link") ?? "";
      const L = d.links.find((x) => x.id === id);
      el.setAttribute("data-testid", `flow-link-${id}`);
      el.setAttribute("tabindex", "0");
      el.setAttribute("role", "button");
      el.setAttribute("aria-label", `Link from ${name(L?.from ?? "")} to ${name(L?.to ?? "")}${L?.text ? `, ${L.text}` : ""}`);
      // A wide, unseen line to aim at.
      const line = el.querySelector(".selfp-fl-line");
      if (line) el.insertBefore(s(this.doc, "path", { class: "selfp-fle-hitline", d: line.getAttribute("d") ?? "" }), el.firstChild);
    }
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-group"))) el.setAttribute("data-testid", `flow-group-${el.getAttribute("data-id") ?? ""}`);
    svg.appendChild(s(this.doc, "g", { class: "selfp-fle-overlay" }));
  }

  /** Shows the selection, the handles, a box being drawn or a link being dragged out. */
  private paintSelection(): void {
    const drawn = this.drawn;
    if (!drawn) return;
    const { svg, lay } = drawn;
    for (const el of Array.from(svg.querySelectorAll("[data-testid^='flow-node-'], [data-testid^='flow-link-'], [data-testid^='flow-group-']"))) {
      const t = el.getAttribute("data-testid") ?? "";
      const key = (t.startsWith("flow-node-") ? `n:${t.slice(10)}` : t.startsWith("flow-link-") ? `l:${t.slice(10)}` : `g:${t.slice(11)}`) as Sel;
      const on = this.sel.has(key);
      el.classList.toggle("is-selected", on);
      if (!t.startsWith("flow-group-")) el.setAttribute("aria-pressed", String(on));
    }
    for (const el of Array.from(svg.querySelectorAll(".selfp-fl-link-label"))) el.classList.toggle("is-selected", this.sel.has(`l:${el.getAttribute("data-link") ?? ""}`));
    for (const el of Array.from(this.panel?.querySelectorAll(".selfp-fle-oitem, .selfp-fle-vitem") ?? [])) {
      const on = this.sel.has(el.getAttribute("data-key") as Sel);
      el.classList.toggle("is-selected", on);
      el.setAttribute("aria-pressed", String(on));
    }
    const over = svg.querySelector(".selfp-fle-overlay");
    if (!over) return;
    over.replaceChildren();
    const { doc } = this;
    // Each view as a thin frame with its name, for the editor only.
    for (const v of this.shown.views) {
      const b = { x: v.x + this.offset.x, y: v.y + this.offset.y, w: v.w, h: v.h };
      const on = this.sel.has(`v:${v.name}`);
      const g = s(doc, "g", { class: `selfp-fle-view${on ? " is-selected" : ""}`, "data-testid": `flow-viewframe-${v.name}`, "data-view": v.name });
      g.append(
        s(doc, "rect", { class: "selfp-fle-view-frame", x: b.x, y: b.y, width: b.w, height: b.h, rx: 4 }),
        s(doc, "rect", { class: "selfp-fle-view-tab", x: b.x, y: b.y - 20, width: Math.max(40, measureText(v.title || v.name) + 16), height: 20, rx: 4 }),
        s(doc, "text", { class: "selfp-fle-view-name", x: b.x + 8, y: b.y - 6 }, v.title || v.name),
      );
      over.appendChild(g);
    }
    // Corners to resize a single selected box or view by.
    const one = this.sel.size === 1 ? ([...this.sel][0] as Sel) : null;
    // A repeat's copy picked: a handle at the end of its row (and of its column) adds copies or
    // takes them away as it is dragged (D256).
    const ofCopy = one?.startsWith("g:") ? E.repeatOf(this.d, one.slice(2)) : null;
    // While its handle is dragged, the drawing is the count being dragged to: the handle follows its end.
    const dragging = this.drag?.kind === "repeat" && ofCopy && this.drag.line === ofCopy.line ? this.drag : null;
    const rep = ofCopy && dragging ? { ...ofCopy, ...(dragging.axis === "x" ? { cols: dragging.count } : { rows: dragging.count }) } : ofCopy;
    if (rep && this.drag?.kind !== "move") {
      for (const [axis, id] of [["x", copyAt(rep, 1, rep.cols)], ["y", copyAt(rep, rep.rows, 1)]] as const) {
        if (dragging && dragging.axis !== axis) continue;
        // A row grows across, a column down; a grid (or a single copy) either way.
        if ((axis === "y" && rep.rows === 1 && rep.cols > 1) || (axis === "x" && rep.cols === 1 && rep.rows > 1)) continue;
        const b = id ? lay.groups.get(id) : undefined;
        if (!b) continue;
        const at = axis === "x" ? { x: b.x + b.w + 16, y: b.y + b.h / 2 } : { x: b.x + b.w / 2, y: b.y + b.h + 16 };
        const g = s(doc, "g", { class: `selfp-fle-repeat is-${axis}`, "data-testid": `flow-repeat-${axis}`, "data-line": rep.line, "data-axis": axis, transform: `translate(${at.x} ${at.y})` });
        const tip = s(doc, "title", {}, axis === "x" ? "Drag to add copies across, or back to take them away" : "Drag to add copies down, or back to take them away");
        g.append(tip, s(doc, "rect", { class: "selfp-fle-repeat-hit", x: -14, y: -14, width: 28, height: 28 }), s(doc, "rect", { class: "selfp-fle-repeat-dot", x: -7, y: -7, width: 14, height: 14, rx: 4 }), s(doc, "path", { class: "selfp-fle-repeat-plus", d: "M-3.5,0H3.5M0,-3.5V3.5" }));
        // Dragged: how many there will be, beside the handle.
        // (Above a row's handle, ending at it, and beside a column's: the row's end may be the canvas's edge.)
        if (dragging) g.append(s(doc, "text", { class: "selfp-fle-repeat-count", x: axis === "x" ? 8 : 16, y: axis === "x" ? -16 : 4, "text-anchor": axis === "x" ? "end" : "start" }, `${dragging.count} ${axis === "x" ? "across" : "down"}`));
        over.appendChild(g);
      }
    }
    const rb = one?.startsWith("n:") ? lay.nodes.get(one.slice(2)) : one?.startsWith("v:") ? this.viewBox(one.slice(2)) : undefined;
    if (one && rb && this.drag?.kind !== "move") {
      for (const [corner, p] of [["nw", { x: rb.x, y: rb.y }], ["ne", { x: rb.x + rb.w, y: rb.y }], ["sw", { x: rb.x, y: rb.y + rb.h }], ["se", { x: rb.x + rb.w, y: rb.y + rb.h }]] as const) {
        const g = s(doc, "g", { class: `selfp-fle-corner is-${corner}`, "data-testid": `flow-resize-${one.slice(2)}-${corner}`, "data-target": one, "data-corner": corner, transform: `translate(${p.x} ${p.y})` });
        g.append(s(doc, "rect", { class: "selfp-fle-corner-hit", x: -14, y: -14, width: 28, height: 28 }), s(doc, "rect", { class: "selfp-fle-corner-dot", x: -4, y: -4, width: 8, height: 8, rx: 2 }));
        over.appendChild(g);
      }
    }
    for (const k of this.sel) {
      const b = k.startsWith("n:") ? lay.nodes.get(k.slice(2)) : k.startsWith("g:") ? lay.groups.get(k.slice(2)) : undefined;
      if (b) over.appendChild(s(doc, "rect", { class: "selfp-fle-sel", x: b.x - 5, y: b.y - 5, width: b.w + 10, height: b.h + 10, rx: 9 }));
    }
    // A thin guide for each `keep` rule that holds something selected.
    const picked = new Set([...this.sel].map((k) => k.slice(2)));
    this.shown.keeps.forEach((k, i) => {
      if (!k.ids.some((id) => picked.has(id))) return;
      const d = guidePath(k, (id) => lay.nodes.get(id) ?? lay.groups.get(id));
      if (d) over.appendChild(s(doc, "path", { class: `selfp-fle-guide is-${k.rule}`, "data-testid": `flow-guide-${i + 1}`, d, "aria-hidden": "true" }));
    });
    const nodes = [...this.sel].filter((k) => k.startsWith("n:")).map((k) => k.slice(2));
    const handles = new Set(this.drag?.kind === "move" ? [] : nodes.length <= 4 ? nodes : []);
    if (this.hover && this.drag?.kind !== "move") handles.add(this.hover);
    if (this.drag?.kind === "connect") handles.add(this.drag.from);
    for (const id of handles) {
      const b = lay.nodes.get(id);
      if (!b) continue;
      // A part's label sits outside its box: no handle there, so a click on the label picks the part.
      const n = this.d.nodes.find((x) => x.id === id);
      const labelled = n && isPart(n.shape) && n.text ? labelSide(n.shape, lay.turn.get(id) ?? 0) : null;
      for (const [side, p] of sides(b)) {
        if (side === labelled) continue;
        const g = s(doc, "g", { class: "selfp-fle-handle", "data-testid": `flow-handle-${id}-${side}`, "data-node": id, "data-side": side, transform: `translate(${p.x} ${p.y})` });
        // The handle is caught outside the box (and a little way in, to grab its dot): the box
        // itself, however small, still takes a click to pick it.
        g.append(s(doc, "path", { class: "selfp-fle-handle-hit", d: HANDLE_HIT[side as keyof typeof HANDLE_HIT] }), s(doc, "circle", { class: "selfp-fle-handle-dot", r: 5 }));
        over.appendChild(g);
      }
    }
    const dr = this.drag;
    if (dr?.kind === "marquee") {
      const r = rectOf(dr.from, dr.to);
      over.appendChild(s(doc, "rect", { class: "selfp-fle-marquee", x: r.x, y: r.y, width: r.w, height: r.h }));
    }
    if (dr?.kind === "connect") {
      over.appendChild(s(doc, "path", { class: "selfp-fle-preview", d: `M${dr.at.x},${dr.at.y}L${dr.to.x},${dr.to.y}` }));
      const t = dr.target ? lay.nodes.get(dr.target) : undefined;
      if (t) over.appendChild(s(doc, "rect", { class: "selfp-fle-target", x: t.x - 5, y: t.y - 5, width: t.w + 10, height: t.h + 10, rx: 9 }));
    }
    this.paintInspector();
  }

  /** Puts the drawing where the zoom and the pan say. */
  private place(): void {
    if (!this.stage) return;
    this.stage.style.transform = `translate(${Math.round(this.pan.x * 10) / 10}px, ${Math.round(this.pan.y * 10) / 10}px) scale(${this.zoom})`;
    this.paintMap();
  }

  // ---------------------------------------------------------------- the view's controls

  /** The zoom, as a percentage between its buttons (the full editor). */
  private level: HTMLElement | null = null;
  private map: { box: HTMLElement; svg: SVGSVGElement; nodes: SVGGElement; frame: SVGRectElement; of: unknown; at: Box } | null = null;

  /** Zoom out, the zoom (press it for actual size), zoom in, and all of the drawing: in the canvas's corner. */
  private buildViewBar(): HTMLElement {
    const { doc } = this;
    const b = (name: string, label: string, kid: Node | string, fn: () => void): HTMLElement => {
      const el = h(doc, "button", { type: "button", class: `selfp-fle-vb is-${name}`, "data-testid": `flow-zoombar-${name}`, "aria-label": label, title: label }, kid);
      el.addEventListener("click", fn);
      return el;
    };
    this.level = b("level", "Actual size (1)", "100%", () => this.zoomBy(1 / this.zoom));
    const bar = h(doc, "div", { class: "selfp-fle-viewbar", role: "group", "aria-label": "Zoom" }, b("out", "Zoom out (-)", icon(doc, "zoom-out"), () => this.zoomBy(1 / 1.25)), this.level, b("in", "Zoom in (+)", icon(doc, "zoom-in"), () => this.zoomBy(1.25)), b("fit", "Show all of it (0)", icon(doc, "fit"), () => this.fit(false, true)));
    // Its presses are not the canvas's.
    for (const type of ["pointerdown", "dblclick", "contextmenu"]) bar.addEventListener(type, (e) => e.stopPropagation());
    return bar;
  }

  /**
   * A small map of the whole drawing with the part in view framed, in the canvas's other
   * corner. It is there only while some of the drawing is out of view. A press or a drag on
   * it puts the view there.
   */
  private buildMap(): HTMLElement {
    const { doc } = this;
    const NS = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(NS, "svg") as SVGSVGElement;
    const nodes = doc.createElementNS(NS, "g") as SVGGElement;
    const frame = doc.createElementNS(NS, "rect") as SVGRectElement;
    frame.setAttribute("class", "selfp-fle-map-frame");
    svg.setAttribute("aria-hidden", "true");
    svg.append(nodes, frame);
    const box = h(doc, "div", { class: "selfp-fle-map", "data-testid": "flow-map", role: "img", "aria-label": "The whole drawing, with the part in view framed. Drag on it to move the view.", hidden: true }, svg);
    this.map = { box, svg, nodes, frame, of: null, at: { x: 0, y: 0, w: 1, h: 1 } };
    let held = false;
    const go = (e: PointerEvent): void => {
      const m = this.map;
      const c = this.canvas;
      const r = svg.getBoundingClientRect();
      if (!m || !c || !r.width || !r.height) return;
      const p = { x: m.at.x + ((e.clientX - r.left) / r.width) * m.at.w, y: m.at.y + ((e.clientY - r.top) / r.height) * m.at.h };
      this.manualView = true;
      this.pan = { x: c.clientWidth / 2 - p.x * this.zoom, y: c.clientHeight / 2 - p.y * this.zoom };
      this.place();
    };
    box.addEventListener("pointerdown", (e) => {
      const p = e as PointerEvent;
      e.stopPropagation();
      e.preventDefault();
      held = true;
      try {
        box.setPointerCapture?.(p.pointerId);
      } catch {
        // A pointer that is already gone: the press still moved the view.
      }
      go(p);
    });
    box.addEventListener("pointermove", (e) => {
      if (held) go(e as PointerEvent);
    });
    for (const type of ["pointerup", "pointercancel"]) box.addEventListener(type, () => (held = false));
    for (const type of ["dblclick", "contextmenu"]) box.addEventListener(type, (e) => e.stopPropagation());
    return box;
  }

  /** The zoom's number, and the map: drawn again when the drawing is, moved when the view is. */
  private paintMap(): void {
    if (this.level) this.level.textContent = `${Math.round(this.zoom * 100)}%`;
    const m = this.map;
    const c = this.canvas;
    const drawn = this.drawn;
    if (!m || !c || !drawn) return;
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    const ext = this.extent();
    const see = { x: -this.pan.x / this.zoom, y: -this.pan.y / this.zoom, w: cw / this.zoom, h: ch / this.zoom };
    const allIn = see.x <= ext.x + 1 && see.y <= ext.y + 1 && see.x + see.w >= ext.x + ext.w - 1 && see.y + see.h >= ext.y + ext.h - 1;
    m.box.hidden = allIn || !cw || !ch || !this.shown.nodes.length;
    if (m.box.hidden) return;
    const at = { x: ext.x - MAP.pad, y: ext.y - MAP.pad, w: ext.w + 2 * MAP.pad, h: ext.h + 2 * MAP.pad };
    m.at = at;
    const scale = Math.min(MAP.w / at.w, MAP.h / at.h);
    m.svg.setAttribute("viewBox", `${at.x} ${at.y} ${at.w} ${at.h}`);
    m.svg.setAttribute("width", String(Math.round(at.w * scale)));
    m.svg.setAttribute("height", String(Math.round(at.h * scale)));
    if (m.of !== drawn) {
      m.of = drawn;
      const NS = "http://www.w3.org/2000/svg";
      const rects: SVGElement[] = [];
      for (const b of drawn.lay.nodes.values()) {
        const r = this.doc.createElementNS(NS, "rect");
        for (const [k, v] of [["x", b.x - drawn.view.x], ["y", b.y - drawn.view.y], ["width", b.w], ["height", b.h], ["rx", 4]] as const) r.setAttribute(k, String(v));
        r.setAttribute("class", "selfp-fle-map-node");
        rects.push(r);
      }
      m.nodes.replaceChildren(...rects);
    }
    // The part in view, kept inside the map's edges.
    const x0 = Math.max(see.x, at.x);
    const y0 = Math.max(see.y, at.y);
    const x1 = Math.min(see.x + see.w, at.x + at.w);
    const y1 = Math.min(see.y + see.h, at.y + at.h);
    for (const [k, v] of [["x", x0], ["y", y0], ["width", Math.max(0, x1 - x0)], ["height", Math.max(0, y1 - y0)]] as const) m.frame.setAttribute(k, String(v));
  }

  /**
   * What the view must show while editing: the drawing and every view frame (with its name
   * tab), as a box in the drawing's units measured from the picture's corner.
   */
  extent(): Box {
    const v = this.drawn?.view ?? { x: 0, y: 0, w: 0, h: 0 };
    let [x0, y0, x1, y1] = [v.x, v.y, v.x + v.w, v.y + v.h];
    for (const f of this.shown.views) {
      const b = this.viewBox(f.name);
      if (b) [x0, y0, x1, y1] = [Math.min(x0, b.x - 2), Math.min(y0, b.y - 24), Math.max(x1, b.x + b.w + 2), Math.max(y1, b.y + b.h + 2)];
    }
    return { x: x0 - v.x, y: y0 - v.y, w: x1 - x0, h: y1 - y0 };
  }

  /**
   * Shows the whole drawing (`first`: only shrinks it, and the page's editor sets its canvas's
   * height). `all` (the Fit button) always does; without it, a diagram that says where it
   * opens (`set open=front`) is shown there.
   */
  fit(first: boolean, all = false): void {
    const view = this.drawn?.view;
    const c = this.canvas;
    if (!view || !c) return;
    // Fit hands the view back: from now on it follows the drawing again.
    this.manualView = false;
    const cw = c.clientWidth;
    if (!cw) {
      // Not laid out (a test, a hidden tab): one to one, from the corner.
      this.zoom = 1;
      this.pan = { x: 0, y: 0 };
    } else {
      // The drawing and the view frames round it, in the drawing's units from its corner.
      const ext = this.extent();
      // The page's editor sizes its canvas to the drawing; the full editor's fills its space.
      // Its height is the drawing's at the size it will be shown, so a wide drawing made
      // small to fit does not sit in an empty box.
      const across = Math.min(1, (cw - 32) / ext.w);
      const ch = first && !this.full ? Math.min(Math.max(ext.h * across + 48, VIEW.min), VIEW.max) : c.clientHeight || 400;
      if (first && !this.full) c.style.height = `${ch}px`;
      // An empty canvas is at actual size: there is nothing to fit.
      this.zoom = (this.shown.nodes.length || this.shown.views.length) && ext.w > 0 && ext.h > 0 ? Math.min(first ? 1 : 2, (cw - 32) / ext.w, (ch - 32) / ext.h) : 1;
      this.pan = { x: (cw - ext.w * this.zoom) / 2 - ext.x * this.zoom, y: (ch - ext.h * this.zoom) / 2 - ext.y * this.zoom };
      // `set open=front`: the editor opens on that view. Fit still shows all of it.
      if (!all && this.d.open && this.viewBox(this.d.open)) {
        this.place();
        this.paintInspector();
        this.goToView(this.d.open);
        this.openAt = this.viewKey();
        return;
      }
    }
    this.place();
    this.paintInspector();
  }

  /** The view as it was left on the diagram's opening view (`set open=`): still there, a new width shows that view again. */
  private openAt = "";
  private viewKey(): string {
    return `${this.zoom}|${this.pan.x}|${this.pan.y}`;
  }

  private zoomBy(f: number, about?: { x: number; y: number }): void {
    const c = this.canvas;
    const r = c?.getBoundingClientRect();
    const at = about ?? { x: (r?.width ?? 0) / 2, y: (r?.height ?? 0) / 2 };
    const z = Math.min(4, Math.max(0.2, this.zoom * f));
    this.manualView = true;
    // The point under `at` stays put.
    this.pan.x = at.x - ((at.x - this.pan.x) * z) / this.zoom;
    this.pan.y = at.y - ((at.y - this.pan.y) * z) / this.zoom;
    this.zoom = z;
    this.place();
    this.paintInspector();
  }

  // ---------------------------------------------------------------- places

  /** A pointer's place in the drawing's units. */
  private point(e: { clientX: number; clientY: number }): Pt {
    const r = this.canvas?.getBoundingClientRect();
    const v = this.drawn?.view ?? { x: 0, y: 0 };
    return { x: v.x + (e.clientX - (r?.left ?? 0) - this.pan.x) / this.zoom, y: v.y + (e.clientY - (r?.top ?? 0) - this.pan.y) / this.zoom };
  }
  /** A place in the drawing as a place on the canvas, in pixels from its corner. */
  private screen(p: Pt): Pt {
    const v = this.drawn?.view ?? { x: 0, y: 0 };
    return { x: (p.x - v.x) * this.zoom + this.pan.x, y: (p.y - v.y) * this.zoom + this.pan.y };
  }
  /** A part of a placement is chosen as the whole placement: it has no line of its own. */
  private lift(key: Sel | null): Sel | null {
    if (!key) return null;
    const id = key.slice(2);
    const inside = key.startsWith("n:") ? this.d.nodes.find((n) => n.id === id)?.inside : key.startsWith("g:") ? this.d.groups.find((g) => g.id === id)?.inside : key.startsWith("l:") ? this.d.links.find((l) => l.id === id)?.inside : undefined;
    return inside ? (`g:${inside}` as Sel) : key;
  }

  // ---------------------------------------------------------------- editing a block

  /** The block being edited on its own (its lines are what the canvas shows), or null. */
  focus: string | null = null;

  /** The text the canvas edits: the whole diagram, or the lines of the block being edited. */
  get src(): string {
    return this.focus ? (E.blockBody(this.text, this.focus) ?? "") : this.text;
  }

  /** Reads `t` (as `src` is) with every block it may use: imported ones and the diagram's own. */
  parseSrc(t: string): FlowDiagram {
    // In a state, the canvas shows the diagram as it is there.
    if (!this.focus) return applyState(parseFlow(t, this.lib).diagram, this.stateMode);
    const library = new Map<string, FlowBlock>(this.lib.library ?? []);
    for (const b of parseFlow(this.text, this.lib).diagram.blocks) library.set(b.name, b);
    return parseFlow(t, { library, stack: [this.focus] }).diagram;
  }

  // ---------------------------------------------------------------- editing a state

  /** The state being edited: what is changed is written into its lines, not the diagram's. */
  stateMode: string | null = null;

  /** Edits state `name`: the canvas shows it, and changes go into it. The diagram is placed first. */
  async enterState(name: string): Promise<void> {
    this.endText?.(true);
    this.focus = null;
    // A state says where things are as differences: the diagram itself needs places first.
    if (parseFlow(this.text, this.lib).diagram.nodes.some((n) => !n.inside && n.x === undefined)) {
      const ok = await this.commit(E.moveNodes(this.text, this.pins()), "Place the diagram");
      if (!ok) return;
    }
    this.stateMode = name;
    this.sel.clear();
    this.frame = null;
    this.d = this.parseSrc(this.src);
    this.build();
    this.fit(false);
  }

  leaveState(): void {
    if (!this.stateMode) return;
    this.stateMode = null;
    this.sel.clear();
    this.frame = null;
    this.d = this.parseSrc(this.src);
    this.build();
    this.fit(false);
  }

  /** Plays the move from the diagram as written into the state being edited. */
  previewState(): void {
    const name = this.stateMode;
    if (!name || !this.drawn) return;
    this.stateMode = null;
    this.paint();
    const before = boxesOf(this.drawn.svg);
    this.stateMode = name;
    this.d = this.parseSrc(this.src);
    this.paint();
    if (this.drawn) glide(this.drawn.svg, before, false);
  }

  /** Adds a state (it says nothing yet) and names it in place in the list. */
  addState(): void {
    const r = E.addState(this.text, `State ${parseFlow(this.text).diagram.states.length + 1}`);
    void this.commit(r.text, "Add state", "push", "", true).then((ok) => {
      if (!ok) return;
      const item = this.panel?.querySelector(`[data-testid="flow-state-${r.name}"] .selfp-fle-state-name`);
      if (item) this.renameStateAt(item, r.name);
    });
  }

  /** A state's new name, typed in place of `anchor`. */
  renameStateAt(anchor: Element, name: string): void {
    const input = h(this.doc, "input", { type: "text", class: "selfp-fle-value is-rename", "data-testid": "flow-text", "aria-label": `New name for state ${name}` }) as HTMLInputElement;
    input.value = name;
    anchor.replaceWith(input);
    let done = false;
    const close = (save: boolean): void => {
      if (done) return;
      done = true;
      const to = input.value.trim().toLowerCase().replace(/[^\p{L}\p{N}_-]+/gu, "-");
      input.replaceWith(anchor);
      if (!save || !to || to === name) return;
      const next = E.renameState(this.text, name, to);
      if (next === this.text) return this.say(`There is already a state called ${to}.`, true);
      if (this.stateMode === name) this.stateMode = to;
      void this.commit(next, "Rename state", "push", "", true);
    };
    input.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      e.stopPropagation();
      if (k === "Enter") {
        e.preventDefault();
        close(true);
      } else if (k === "Escape") {
        e.preventDefault();
        close(false);
      }
    });
    input.addEventListener("blur", () => close(true));
    input.focus();
    input.select();
  }

  /** The States section: each state to edit, rename, preview or delete, and "Add state". */
  private paintStates(): void {
    const box = this.panel?.querySelector('[data-testid="flow-states"]');
    if (!box) return;
    const { doc } = this;
    const states = parseFlow(this.text, this.lib).diagram.states;
    const rows = states.map((st) => {
      const name = h(doc, "span", { class: "selfp-fle-state-name" }, st.title || st.name);
      const go = h(doc, "button", { type: "button", class: `selfp-fle-vitem${this.stateMode === st.name ? " is-selected" : ""}`, "data-testid": `flow-state-${st.name}`, "aria-pressed": String(this.stateMode === st.name), title: "Edit this state; double-click to rename" }, name, h(doc, "small", {}, `${st.items.length} ${st.items.length === 1 ? "change" : "changes"}`));
      go.addEventListener("click", () => void (this.stateMode === st.name ? this.leaveState() : this.enterState(st.name)));
      go.addEventListener("dblclick", () => this.renameStateAt(name, st.name));
      const del = h(doc, "button", { type: "button", class: "selfp-fle-mini", "data-testid": `flow-state-${st.name}-remove`, "aria-label": `Delete state ${st.name}`, title: "Delete this state" }, "×");
      del.addEventListener("click", () => {
        if (this.stateMode === st.name) this.stateMode = null;
        void this.commit(E.removeState(this.text, st.name), "Delete state", "push", "", true);
      });
      return h(doc, "div", { class: "selfp-fle-row" }, go, del);
    });
    const add = h(doc, "button", { type: "button", class: "selfp-fle-action", "data-testid": "flow-states-add", title: "Add a state: a named set of changes, like before and after" }, "Add state");
    add.addEventListener("click", () => this.addState());
    box.replaceChildren(...rows, ...(rows.length ? [] : [h(doc, "p", { class: "selfp-fle-quiet" }, "A state is the same drawing with some things moved, hidden or coloured: before and after, day and night.")]), add);
  }

  /** Shows block `name` on its own, to change it for every placement. */
  editBlockOf(name: string): void {
    if (E.blockBody(this.text, name) === null) return this.say(`Block ${name} comes from another file: open that file to change it.`);
    this.endText?.(true);
    this.focus = name;
    this.sel.clear();
    this.frame = null;
    this.d = this.parseSrc(this.src);
    this.build();
    this.fit(false);
  }

  /** Back from a block to the whole diagram. */
  leaveBlock(): void {
    if (!this.focus) return;
    const name = this.focus;
    this.focus = null;
    this.frame = null;
    this.d = this.parseSrc(this.src);
    const use = this.d.uses.find((u) => u.block === name);
    this.sel = new Set(use ? [`g:${use.id}` as Sel] : []);
    this.build();
    this.fit(false);
  }

  /** A place in the drawing in the units of `at X,Y`. */
  private atSpace(p: Pt): Pt {
    return { x: p.x - this.offset.x, y: p.y - this.offset.y };
  }
  /** Where every node is now, in the units of `at X,Y`. */
  private pins(): Map<string, Pt> {
    const out = new Map<string, Pt>();
    for (const [id, b] of this.drawn?.lay.nodes ?? []) out.set(id, { x: Math.round(b.x - this.offset.x), y: Math.round(b.y - this.offset.y) });
    return out;
  }
  private nodeAt(p: Pt): string | null {
    const nodes = [...(this.drawn?.lay.nodes ?? [])].reverse();
    return nodes.find(([, b]) => p.x >= b.x - 4 && p.x <= b.x + b.w + 4 && p.y >= b.y - 4 && p.y <= b.y + b.h + 4)?.[0] ?? null;
  }
  private pinned(): boolean {
    return this.d.nodes.some((n) => n.x !== undefined);
  }

  // ---------------------------------------------------------------- pointer and keys

  private listen(): void {
    const c = this.canvas as HTMLElement;
    const wrap = this.wrap as HTMLElement;
    let press: ReturnType<typeof setTimeout> | undefined;
    // A new canvas has no fingers on it.
    this.pinching = false;
    // Two fingers pinch to zoom, and move together to move the view. They are heard first,
    // so the second finger starts no drag and ends the first finger's.
    const fingers = new Map<number, Pt>();
    let span = 1;
    let mid: Pt = { x: 0, y: 0 };
    const where = (p: PointerEvent): Pt => {
      const r = c.getBoundingClientRect();
      return { x: p.clientX - r.left, y: p.clientY - r.top };
    };
    const measure = (): void => {
      const [a, b] = [...fingers.values()];
      if (!a || !b) return;
      span = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    c.addEventListener(
      "pointerdown",
      (e) => {
        const p = e as PointerEvent;
        // A mouse or a pen is never part of a pinch, and ends one that was left unfinished.
        if (p.pointerType !== "touch") {
          fingers.clear();
          this.pinching = false;
          return;
        }
        // A first finger means no other is down, whatever was heard of the last ones.
        if (p.isPrimary) {
          fingers.clear();
          this.pinching = false;
        }
        fingers.set(p.pointerId, where(p));
        if (fingers.size < 2) return;
        // A second finger starts the pinch; a third is nothing (no drag, no long press).
        e.stopImmediatePropagation();
        clearTimeout(press);
        if (fingers.size > 2) return;
        if (this.drag) this.up(p, true);
        this.pinching = true;
        measure();
      },
      true,
    );
    c.addEventListener(
      "pointermove",
      (e) => {
        const p = e as PointerEvent;
        if (!fingers.has(p.pointerId)) return;
        fingers.set(p.pointerId, where(p));
        if (!this.pinching || fingers.size < 2) return;
        e.stopImmediatePropagation();
        const was = { span, mid };
        measure();
        this.pan.x += mid.x - was.mid.x;
        this.pan.y += mid.y - was.mid.y;
        this.zoomBy(span / was.span, mid);
      },
      true,
    );
    const lift = (e: Event): void => {
      fingers.delete((e as PointerEvent).pointerId);
      // The finger left on the screen after a pinch does nothing until it is lifted too.
      if (!fingers.size) this.pinching = false;
    };
    c.addEventListener("pointerup", lift, true);
    c.addEventListener("pointercancel", lift, true);
    c.addEventListener("pointerdown", (e) => this.down(e as PointerEvent));
    c.addEventListener("pointermove", (e) => {
      if (this.drag) return;
      const id = this.nodeAt(this.point(e as PointerEvent));
      if (id !== this.hover) {
        this.hover = id;
        this.paintSelection();
      }
    });
    c.addEventListener("pointerleave", () => {
      if (this.drag || this.hover === null) return;
      this.hover = null;
      this.paintSelection();
    });
    c.addEventListener("dblclick", (e) => this.double(e as MouseEvent));
    c.addEventListener("contextmenu", (e) => {
      const m = e as MouseEvent;
      if ((m.target as Element | null)?.closest?.(".selfp-fle-text, .selfp-fle-menu")) return;
      m.preventDefault();
      this.menuAt(m);
    });
    // A long press on a touch screen opens the same menu.
    c.addEventListener("pointerdown", (e) => {
      const p = e as PointerEvent;
      clearTimeout(press);
      if (p.pointerType !== "touch") return;
      press = setTimeout(() => {
        this.drag = null;
        this.menuAt(p);
      }, 550);
    });
    const stopPress = (): void => clearTimeout(press);
    c.addEventListener("pointerup", stopPress);
    c.addEventListener("pointercancel", stopPress);
    // A finger that moves is dragging, not pressing.
    c.addEventListener("pointermove", () => {
      if ((this.drag?.kind === "move" && this.drag.moved) || this.drag?.kind === "marquee" || this.drag?.kind === "pan" || this.drag?.kind === "connect") stopPress();
    });
    c.addEventListener("wheel", (e) => {
      const w = e as WheelEvent;
      if (!w.ctrlKey && !w.metaKey) {
        // In a block of a page the wheel is the page's. The full editor is all canvas: there
        // the wheel moves the view (Shift for sideways), and the page behind stays put.
        if (!this.full) return;
        w.preventDefault();
        const unit = w.deltaMode === 1 ? 16 : w.deltaMode === 2 ? c.clientHeight : 1;
        const dx = (w.shiftKey && !w.deltaX ? w.deltaY : w.deltaX) * unit;
        const dy = (w.shiftKey && !w.deltaX ? 0 : w.deltaY) * unit;
        this.manualView = true;
        this.pan = { x: this.pan.x - dx, y: this.pan.y - dy };
        this.place();
        return;
      }
      w.preventDefault();
      const r = c.getBoundingClientRect();
      this.zoomBy(w.deltaY < 0 ? 1.1 : 1 / 1.1, { x: w.clientX - r.left, y: w.clientY - r.top });
    });
    c.addEventListener("focusin", (e) => {
      // Tabbing onto a node or a link selects it.
      const key = this.lift(selOf(e.target as Element));
      if (key && !this.drag && !(this.sel.size === 1 && this.sel.has(key)) && !this.sel.has(key)) {
        this.sel = new Set([key]);
        this.paintSelection();
      }
    });
    wrap.addEventListener("keydown", (e) => this.key(e as KeyboardEvent));
    wrap.addEventListener("keyup", (e) => {
      if ((e as KeyboardEvent).key === " ") this.space = false;
    });
    // The keyup of a Space held while focus goes elsewhere never comes here: let go of it then.
    wrap.addEventListener("focusout", (e) => {
      const to = (e as FocusEvent).relatedTarget as Node | null;
      if (!to || !wrap.contains(to)) this.space = false;
    });
    this.unblur?.();
    const win = this.doc.defaultView;
    const blur = (): void => {
      this.space = false;
    };
    win?.addEventListener("blur", blur);
    this.unblur = () => win?.removeEventListener("blur", blur);
  }
  /** Takes the window's blur listener off again (on leaving, or when the editor is built anew). */
  private unblur: (() => void) | null = null;

  /** Follows a drag through the whole page until the button comes up. */
  private follow(): void {
    const { doc } = this;
    const move = (e: Event): void => this.moveTo(e as PointerEvent);
    const up = (e: Event): void => {
      doc.removeEventListener("pointermove", move);
      doc.removeEventListener("pointerup", up);
      doc.removeEventListener("pointercancel", up);
      this.up(e as PointerEvent, e.type === "pointercancel");
    };
    doc.addEventListener("pointermove", move);
    doc.addEventListener("pointerup", up);
    doc.addEventListener("pointercancel", up);
  }

  private pinching = false;

  private down(e: PointerEvent): void {
    // A press on the canvas puts away a list of parts or blocks left open.
    if (this.popover) this.closePopover();
    if (this.input || !this.drawn || this.pinching) return;
    const t = e.target as Element | null;
    if (t?.closest?.(".selfp-fle-inspector, .selfp-fle-text, .selfp-fle-menu, .selfp-fle-help, .selfp-fle-empty, .selfp-fle-viewbar, .selfp-fle-map")) return;
    this.closeMenu();
    const p = this.point(e);
    if (e.button === 1 || (e.button === 0 && this.space)) {
      e.preventDefault();
      this.manualView = true;
      this.drag = { kind: "pan", from: { x: e.clientX, y: e.clientY }, pan: { ...this.pan } };
      this.follow();
      return;
    }
    if (e.button !== 0) return;
    this.canvas?.focus({ preventScroll: true });
    // The handle at the end of a repeat's row or column: drag it to add copies or take them away.
    const more = t?.closest?.(".selfp-fle-repeat");
    if (more) {
      const r = (this.d.repeats ?? []).find((x) => String(x.line) === more.getAttribute("data-line"));
      const first = r ? this.drawn.lay.groups.get(`${r.prefix}1`) : undefined;
      if (!r || !first) return;
      const axis = more.getAttribute("data-axis") === "y" ? "y" : "x";
      const start = axis === "x" ? r.cols : r.rows;
      this.drag = { kind: "repeat", line: r.line, axis, from: this.atSpace(p), start, other: axis === "x" ? r.rows : r.cols, step: Math.max(20, axis === "x" ? first.w + r.gapX : first.h + r.gapY), count: start, text: this.src };
      this.follow();
      return;
    }
    // A corner of a box or a view resizes it; a view's frame or tab moves the view.
    const corner = t?.closest?.(".selfp-fle-corner");
    const frame = t?.closest?.(".selfp-fle-view");
    if (corner || frame) {
      const target = (corner ? corner.getAttribute("data-target") : `v:${frame?.getAttribute("data-view") ?? ""}`) as Sel;
      const b = target.startsWith("n:") ? this.drawn.lay.nodes.get(target.slice(2)) : this.viewBox(target.slice(2));
      if (!b) return;
      if (!corner) {
        this.sel = new Set([target]);
        this.paintSelection();
      }
      this.drag = { kind: "resize", target, corner: corner?.getAttribute("data-corner") ?? "move", start: { x: b.x - this.offset.x, y: b.y - this.offset.y, w: b.w, h: b.h }, from: this.atSpace(p), moved: false, text: this.src };
      this.follow();
      return;
    }
    const handle = t?.closest?.(".selfp-fle-handle");
    if (handle) {
      const from = handle.getAttribute("data-node") ?? "";
      const b = this.drawn.lay.nodes.get(from);
      const side = handle.getAttribute("data-side") ?? "e";
      const at = b ? (sides(b).find(([sd]) => sd === side)?.[1] ?? p) : p;
      this.drag = { kind: "connect", from, side, at, to: p, target: null };
      this.follow();
      this.paintSelection();
      return;
    }
    const key = this.lift(selOf(t) ?? (this.nodeAt(p) ? (`n:${this.nodeAt(p)}` as Sel) : null));
    if (key) {
      if (e.shiftKey) {
        if (this.sel.has(key)) this.sel.delete(key);
        else this.sel.add(key);
        this.paintSelection();
        return;
      }
      if (!this.sel.has(key)) this.sel = new Set([key]);
      this.paintSelection();
      const ids = this.moving();
      if (ids.length) {
        const start = this.pins();
        const primary = key.startsWith("n:") ? key.slice(2) : (ids[0] as string);
        // Measured in the units of `at X,Y`, which stay put while the drawing shifts under a move.
        this.drag = { kind: "move", ids, start, from: this.atSpace(p), primary, moved: false, text: this.src };
        this.follow();
      }
      return;
    }
    if (e.pointerType === "touch") {
      // A finger on the empty canvas moves the view: a touch screen has no Space key and no
      // middle button to do it with. A tap there still clears the selection.
      this.drag = { kind: "pan", from: { x: e.clientX, y: e.clientY }, pan: { ...this.pan } };
      this.sel.clear();
      this.follow();
      this.paintSelection();
      return;
    }
    this.drag = { kind: "marquee", from: p, to: p, base: e.shiftKey ? new Set(this.sel) : new Set() };
    if (!e.shiftKey) this.sel.clear();
    this.follow();
    this.paintSelection();
  }

  /** The nodes a drag moves: those selected, and those inside a selected group. */
  private moving(): string[] {
    const ids = new Set<string>();
    const inside = (n: FlowNode, g: string): boolean => {
      for (let p = n.parent, guard = 0; p && guard < 50; p = this.d.groups.find((x) => x.id === p)?.parent, guard++) if (p === g) return true;
      return false;
    };
    for (const k of this.sel) {
      if (k.startsWith("n:")) ids.add(k.slice(2));
      if (k.startsWith("g:")) for (const n of this.d.nodes) if (inside(n, k.slice(2))) ids.add(n.id);
    }
    // Things a `keep` rule ties to what moves go with it, so the rule still holds as it moves.
    for (const id of tiedTo(this.d, [...ids])) ids.add(id);
    return [...ids];
  }

  private moveTo(e: PointerEvent, fromEdge = false): void {
    const dr = this.drag;
    if (!dr) return;
    if (!fromEdge && (dr.kind === "move" || dr.kind === "connect" || dr.kind === "marquee")) {
      this.lastMove = e;
      const v = edgeSpeed(this.canvas?.getBoundingClientRect(), e);
      if (v.x || v.y) this.edgeScroll();
    }
    if (dr.kind === "pan") {
      // Moved by hand: the view is theirs from here (a finger's pan starts without saying so).
      this.manualView = true;
      this.pan = { x: dr.pan.x + e.clientX - dr.from.x, y: dr.pan.y + e.clientY - dr.from.y };
      this.place();
      this.paintInspector();
      return;
    }
    if (dr.kind === "shape") {
      const over = !!this.canvas && this.canvas.contains(e.target as Node);
      if (over !== dr.over) {
        dr.over = over;
        this.canvas?.classList.toggle("is-drop", over);
      }
      return;
    }
    const p = this.point(e);
    if (dr.kind === "repeat") {
      // A copy more for each step (a copy and its gap) dragged out, one less for each dragged in.
      const a = this.atSpace(p);
      const along = dr.axis === "x" ? a.x - dr.from.x : a.y - dr.from.y;
      const most = Math.max(1, Math.floor(REPEAT_MAX / Math.max(1, dr.other)));
      const count = Math.min(most, Math.max(1, dr.start + Math.round(along / dr.step)));
      if (count === dr.count) return;
      dr.count = count;
      dr.text = E.setRepeat(this.src, dr.line, dr.axis === "x" ? { cols: count } : { rows: count });
      // (The count shows beside the handle: a line said now would move the canvas under the pointer.)
      this.paint(dr.text);
      return;
    }
    if (dr.kind === "resize") {
      const a = this.atSpace(p);
      const dx = a.x - dr.from.x;
      const dy = a.y - dr.from.y;
      if (!dr.moved && Math.abs(dx) * this.zoom < 3 && Math.abs(dy) * this.zoom < 3) return;
      dr.moved = true;
      dr.text = this.resized(dr, dx, dy, e.altKey);
      this.paint(dr.text);
      return;
    }
    if (dr.kind === "marquee") {
      dr.to = p;
      const r = rectOf(dr.from, dr.to);
      this.sel = new Set(dr.base);
      for (const [id, b] of this.drawn?.lay.nodes ?? []) if (b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y) this.sel.add(`n:${id}`);
      this.paintSelection();
      return;
    }
    if (dr.kind === "connect") {
      dr.to = p;
      const t = this.nodeAt(p);
      dr.target = t && t !== dr.from ? t : null;
      this.paintSelection();
      return;
    }
    // A move: the node under the pointer lands on the grid, the others keep their places to it.
    const a = this.atSpace(p);
    const dx = a.x - dr.from.x;
    const dy = a.y - dr.from.y;
    if (!dr.moved && Math.abs(dx) * this.zoom < 3 && Math.abs(dy) * this.zoom < 3) return;
    dr.moved = true;
    dr.text = E.moveNodes(this.src, this.target(dr, dx, dy, e.altKey));
    this.paint(dr.text);
  }

  private lastMove: PointerEvent | null = null;
  private edgeFrame = 0;

  /**
   * While a drag rests near the canvas's edge, the view creeps that way, a frame at a time, so
   * a node can be taken past what is in view. Stops when the pointer leaves the edge or lets go.
   */
  private edgeScroll(): void {
    const win = this.doc.defaultView;
    if (this.edgeFrame || !win?.requestAnimationFrame) return;
    const tick = (): void => {
      this.edgeFrame = 0;
      const e = this.lastMove;
      const dr = this.drag;
      if (!e || !dr || !(dr.kind === "move" || dr.kind === "connect" || dr.kind === "marquee")) return;
      const v = edgeSpeed(this.canvas?.getBoundingClientRect(), e);
      if (!v.x && !v.y) return;
      this.pan.x -= v.x;
      this.pan.y -= v.y;
      this.place();
      this.moveTo(e, true);
      this.edgeFrame = win.requestAnimationFrame(tick);
    };
    this.edgeFrame = win.requestAnimationFrame(tick);
  }

  /**
   * The text with a box or a view resized by dragging corner `dr.corner` by `dx`, `dy` (or moved,
   * for a view's frame); edges land on the grid unless `free`. A box pins the others too.
   */
  private resized(dr: Extract<Drag, { kind: "resize" }>, dx: number, dy: number, free: boolean): string {
    const snap = (v: number) => (free ? Math.round(v) : Math.round(v / GRID) * GRID);
    const s0 = dr.start;
    const view = dr.target.startsWith("v:");
    const [minW, minH] = view ? [60, 40] : [40, 24];
    let { x, y } = s0;
    let x2 = s0.x + s0.w;
    let y2 = s0.y + s0.h;
    if (dr.corner === "move") {
      x = snap(s0.x + dx);
      y = snap(s0.y + dy);
      x2 = x + s0.w;
      y2 = y + s0.h;
    } else {
      if (dr.corner.includes("w")) x = Math.min(snap(s0.x + dx), x2 - minW);
      if (dr.corner.includes("e")) x2 = Math.max(snap(x2 + dx), x + minW);
      if (dr.corner.includes("n")) y = Math.min(snap(s0.y + dy), y2 - minH);
      if (dr.corner.includes("s")) y2 = Math.max(snap(y2 + dy), y + minH);
    }
    const b = { x, y, w: x2 - x, h: y2 - y };
    const id = dr.target.slice(2);
    if (view) return E.setView(this.src, id, b);
    const pins = this.pins();
    pins.set(id, { x: b.x, y: b.y });
    return E.setSize(E.moveNodes(this.src, pins), id, b.w, b.h);
  }

  /** Where every node goes when the moving ones go `dx`, `dy` (snapped unless `free`). */
  private target(dr: Extract<Drag, { kind: "move" }>, dx: number, dy: number, free: boolean): Map<string, Pt> {
    // A placement lands on the grid by its corner (what its `use` line says), not by a part.
    const inside = this.d.nodes.find((n) => n.id === dr.primary)?.inside;
    const parts = inside ? dr.ids.filter((id) => this.d.nodes.find((n) => n.id === id)?.inside === inside).map((id) => dr.start.get(id)).filter((p): p is Pt => !!p) : [];
    const start = parts.length ? { x: Math.min(...parts.map((p) => p.x)), y: Math.min(...parts.map((p) => p.y)) } : (dr.start.get(dr.primary) ?? { x: 0, y: 0 });
    const snap = (v: number) => (free ? Math.round(v) : Math.round(v / GRID) * GRID);
    const ex = snap(start.x + dx) - start.x;
    const ey = snap(start.y + dy) - start.y;
    const out = new Map(dr.start);
    for (const id of dr.ids) {
      const s0 = dr.start.get(id);
      if (s0) out.set(id, { x: s0.x + ex, y: s0.y + ey });
    }
    return out;
  }

  private up(e: PointerEvent, cancelled: boolean): void {
    const dr = this.drag;
    this.drag = null;
    if (!dr) return;
    if (dr.kind === "shape") {
      this.canvas?.classList.remove("is-drop");
      const r = this.canvas?.getBoundingClientRect();
      const inside = !!this.canvas && (this.canvas.contains(e.target as Node) || (!!r && r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom));
      if (!cancelled && inside) this.addShape(dr.shape, this.point(e));
      return;
    }
    if (dr.kind === "pan" || dr.kind === "marquee") {
      this.paintSelection();
      return;
    }
    if (dr.kind === "repeat") {
      if (cancelled || dr.count === dr.start) {
        if (dr.count !== dr.start) this.paint();
        else this.paintSelection();
        return;
      }
      void this.commit(dr.text, dr.count > dr.start ? "Add copies" : "Take away copies");
      const most = Math.max(1, Math.floor(REPEAT_MAX / Math.max(1, dr.other)));
      this.say(`${dr.count} ${dr.axis === "x" ? "across" : "down"}, from one repeat line${dr.count === most ? `: one line makes at most ${REPEAT_MAX} copies` : ""}.`);
      return;
    }
    if (dr.kind === "resize") {
      if (cancelled || !dr.moved) {
        if (dr.moved) this.paint();
        else this.paintSelection();
        return;
      }
      const a = this.atSpace(this.point(e));
      const next = this.resized(dr, a.x - dr.from.x, a.y - dr.from.y, e.altKey);
      if (dr.target.startsWith("n:")) this.focusNode = dr.target.slice(2);
      void this.commit(next, dr.target.startsWith("v:") ? (dr.corner === "move" ? "Move view" : "Resize view") : "Resize");
      return;
    }
    if (dr.kind === "connect") {
      this.paintSelection();
      if (cancelled) return;
      const p = this.point(e);
      const to = this.nodeAt(p);
      if (to && to !== dr.from) {
        void this.commit(E.addLink(this.src, dr.from, to), "Add link");
        return;
      }
      if (to) return;
      // Dropped on empty canvas: a new node there (or the nearest free place), joined to the first.
      const pins = this.pins();
      const id = E.newId(this.d, "");
      const at = this.freePlace(this.atSpace(p), { id, label: "", shape: "rect" });
      const added = E.addNode(E.moveNodes(this.src, pins), { id, at });
      this.focusNode = added.id;
      void this.commit(E.addLink(added.text, dr.from, added.id), "Add node and link").then((ok) => {
        if (ok) {
          this.sel = new Set([`n:${added.id}` as Sel]);
          this.paintSelection();
          this.editText(`n:${added.id}`);
        }
      });
      return;
    }
    // A move.
    if (cancelled || !dr.moved) {
      if (dr.moved) this.paint();
      return;
    }
    const p = this.atSpace(this.point(e));
    const next = E.moveNodes(this.src, this.target(dr, p.x - dr.from.x, p.y - dr.from.y, e.altKey));
    this.focusNode = dr.primary;
    void this.commit(next, dr.ids.length > 1 ? "Move nodes" : "Move node");
    // A repeat's copies move together, by its line's `at`: no single copy can go elsewhere (D256).
    const rep = dr.ids.map((id) => this.d.nodes.find((n) => n.id === id)?.inside).map((u) => (u ? E.repeatOf(this.d, u) : null)).find((r) => r);
    if (rep) this.say(`${rep.prefix}1 to ${rep.prefix}${rep.cols * rep.rows} come from one repeat line, so they move as one: change the gap or how many under Repeat, or drag the handle at the end of the row.`);
  }

  private double(e: MouseEvent): void {
    if (this.input) return;
    const t = e.target as Element | null;
    if (t?.closest?.(".selfp-fle-inspector, .selfp-fle-text, .selfp-fle-handle")) return;
    const key = this.lift(selOf(t) ?? (this.nodeAt(this.point(e)) ? (`n:${this.nodeAt(this.point(e))}` as Sel) : null));
    // A placement opens its block, to change it for every placement.
    const use = key?.startsWith("g:") ? this.d.uses.find((u) => u.id === key.slice(2)) : undefined;
    if (use) return this.editBlockOf(use.block);
    if (key) {
      this.sel = new Set([key]);
      this.paintSelection();
      this.editText(key);
      return;
    }
    // On empty canvas: a new box there.
    this.addShape("rect", this.point(e));
  }

  private key(e: KeyboardEvent): void {
    const t = e.target as Element | null;
    const inField = !!t?.closest?.("input, select, textarea, .selfp-fle-inspector, .selfp-fle-bar, .selfp-fle-popover, .selfp-fle-steps");
    if (e.key === "Escape") {
      if (this.input) return;
      e.preventDefault();
      e.stopPropagation();
      if (this.menu) {
        this.closeMenu();
        return void this.canvas?.focus();
      }
      if (this.helpBox) return this.toggleHelp();
      if (this.popover) return this.closePopover();
      if (t?.closest?.(".selfp-fle-inspector")) return void this.canvas?.focus();
      if (this.drag) {
        const dr = this.drag;
        this.drag = null;
        if (dr.kind === "move" && dr.moved) this.paint();
        else this.paintSelection();
        return;
      }
      if (this.sel.size) {
        this.sel.clear();
        this.paintSelection();
        return;
      }
      if (this.focus) return this.leaveBlock();
      if (this.stateMode) return this.leaveState();
      if (this.file) return;
      if (this.full && !this.direct) return this.setFull(false);
      return this.leave();
    }
    if (inField) return;
    // The zoom's buttons and the map are in the canvas but are not the drawing: Tab, Enter,
    // the arrows and Delete are theirs there. Only the view's own keys go on.
    if (t?.closest?.(".selfp-fle-viewbar, .selfp-fle-map") && !["+", "=", "-", "_", "0", "1", "?"].includes(e.key)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.stopPropagation();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      e.stopPropagation();
      return this.redo();
    }
    if (mod && !e.shiftKey && ["c", "v", "d"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      e.stopPropagation();
      const k = e.key.toLowerCase();
      if (k === "c") this.copy();
      else if (k === "v") this.pasteClip();
      else this.duplicate();
      return;
    }
    if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
      e.preventDefault();
      return this.toggleHelp();
    }
    if (e.key === "Tab" && !e.altKey && !mod && t?.closest?.(".selfp-fle-canvas")) {
      if (this.tabTo(e.shiftKey)) e.preventDefault();
      return;
    }
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      const b = this.selectionBox();
      const p = b ? this.screen({ x: b.x + b.w, y: b.y }) : { x: 16, y: 16 };
      return this.openMenu(p.x, p.y, null);
    }
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      this.sel = new Set(this.d.nodes.map((n) => `n:${n.id}` as Sel));
      return this.paintSelection();
    }
    // The view: + and - zoom, 0 shows all of it, 1 is actual size.
    if (!mod && !e.altKey && ["+", "=", "-", "_", "0", "1"].includes(e.key)) {
      e.preventDefault();
      if (e.key === "0") return this.fit(false, true);
      if (e.key === "1") return this.zoomBy(1 / this.zoom);
      return this.zoomBy(e.key === "+" || e.key === "=" ? 1.25 : 1 / 1.25);
    }
    if (e.key === " ") {
      this.space = true;
      if (t === this.canvas) e.preventDefault();
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      return void this.remove();
    }
    if (e.key === "Enter" && this.sel.size === 1) {
      e.preventDefault();
      return this.editText([...this.sel][0] as Sel);
    }
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (dir && this.moving().length) {
      e.preventDefault();
      const step = e.shiftKey ? 1 : GRID;
      const pins = this.pins();
      for (const id of this.moving()) {
        const p0 = pins.get(id);
        if (p0) pins.set(id, { x: p0.x + (dir[0] ?? 0) * step, y: p0.y + (dir[1] ?? 0) * step });
      }
      void this.commit(E.moveNodes(this.src, pins), "Move node", "push", `nudge:${this.moving().join(",")}`);
    }
  }

  // ---------------------------------------------------------------- actions

  /**
   * Adds a shape (or a part): near `at` when it was dropped there, else near the middle of what
   * is in view, in the first free place; then selects it and opens its name for typing.
   */
  addShape(shape: string, at: Pt | null): void {
    // A name being typed is kept first, so the new node is added to that text.
    this.endText?.(true);
    if (shape.startsWith("block:")) return this.placeBlock(shape.slice(6), at);
    const part = (PARTS as readonly string[]).includes(shape);
    const label = part || shape === "rect" ? "" : (STRIP.find(([w]) => w === shape)?.[1] ?? "");
    const id = E.newId(this.d, part ? shape : label);
    let text = this.src;
    let where: Pt | undefined;
    // On an automatic layout a click lets the layout place the new node; a drop pins it there.
    if (at || this.pinned()) {
      const mid = at ?? this.middle();
      text = E.moveNodes(text, this.pins());
      where = this.freePlace(this.atSpace(mid), { id, label, shape });
    }
    const added = E.addNode(text, { id, label, shape, ...(where ? { at: where } : {}) });
    this.focusNode = added.id;
    void this.commit(added.text, part ? `Add ${PART_NAMES[shape as keyof typeof PART_NAMES]}` : "Add node").then((ok) => {
      if (!ok) return;
      this.sel = new Set([`n:${added.id}` as Sel]);
      this.paintSelection();
      this.editText(`n:${added.id}`);
    });
  }

  /** Places block `name` once more: near `at`, or the middle of the view, in a free place. */
  private placeBlock(name: string, at: Pt | null): void {
    const b = this.blocks().find((x) => x.name === name);
    if (!b) return;
    let text = this.src;
    let where: Pt | undefined;
    if (at || this.pinned()) {
      // The block's own size, as it is laid out alone, to find room for it.
      const library = new Map<string, FlowBlock>(this.blocks().map((x) => [x.name, x]));
      const lay = layoutFlow(parseFlow(`use ${name} as probe`, { library }).diagram);
      const size = { w: Math.max(60, lay.width - 24), h: Math.max(40, lay.height - 24) };
      const mid = this.atSpace(at ?? this.middle());
      const taken: Box[] = [...(this.drawn?.lay.nodes.values() ?? [])].map((x) => ({ x: x.x - this.offset.x, y: x.y - this.offset.y, w: x.w, h: x.h }));
      where = freeSpot({ x: mid.x - size.w / 2, y: mid.y - size.h / 2 }, size, taken);
      text = E.moveNodes(text, this.pins());
    }
    const r = E.addUse(text, name, where);
    void this.commit(r.text, `Place ${name}`).then((ok) => {
      if (!ok) return;
      this.sel = new Set([`g:${r.id}` as Sel]);
      this.paintSelection();
    });
  }

  /** The middle of what the canvas shows, in the drawing's units. */
  private middle(): Pt {
    const c = this.canvas?.getBoundingClientRect();
    const v = this.drawn?.view ?? { x: 0, y: 0, w: 0, h: 0 };
    return c && c.width ? this.point({ clientX: c.left + c.width / 2, clientY: c.top + c.height / 2 }) : { x: v.x + v.w / 2, y: v.y + v.h / 2 };
  }

  /**
   * Where a new node centred on `mid` (units of `at X,Y`) can go without covering a node or a
   * link's words: there if it is free, else the nearest free place on the grid, looking right
   * first, then down.
   */
  private freePlace(mid: Pt, o: { id: string; label: string; shape: string }): Pt {
    const probe = parseFlow(`node ${o.id}${o.label ? ` ${E.quote(o.label)}` : ""}${o.shape && o.shape !== "rect" ? ` :${o.shape}` : ""}`).diagram.nodes[0];
    const size = probe ? nodeSize(probe) : { w: 96, h: 42 };
    const taken: Box[] = [];
    for (const b of this.drawn?.lay.nodes.values() ?? []) taken.push({ x: b.x - this.offset.x, y: b.y - this.offset.y, w: b.w, h: b.h });
    for (const g of this.drawn?.geoms ?? []) if (g.label) taken.push({ x: g.label.x - this.offset.x, y: g.label.y - this.offset.y, w: g.label.w, h: g.label.h });
    return freeSpot({ x: mid.x - size.w / 2, y: mid.y - size.h / 2 }, size, taken);
  }
  /** The node just added or moved, to bring into view once it is drawn. */
  private focusNode: string | null = null;

  /** Takes the selected nodes and links away, as one change. */
  remove(): Promise<boolean> {
    let text = this.src;
    // Links from the bottom up (a line's number holds while lines below it change), then nodes.
    const links = [...this.sel].filter((k) => k.startsWith("l:")).map((k) => k.slice(2));
    const refs = links.map((id) => ({ id, ref: E.linkRef(this.d, id) })).filter((x) => x.ref) as { id: string; ref: E.LinkRef }[];
    refs.sort((a, b) => b.ref.line - a.ref.line || b.ref.k - a.ref.k);
    for (const { id } of refs) text = E.removeLink(text, id);
    // In a state, Delete hides things there; the diagram keeps them.
    if (this.stateMode) {
      let t = this.text;
      for (const k of this.sel) if (k.startsWith("n:") || k.startsWith("g:")) t = E.setStateValue(t, this.stateMode, k.slice(2), { hidden: true });
      this.sel.clear();
      return this.commit(t, "Hide in state", "push", "", true);
    }
    for (const k of this.sel) if (k.startsWith("g:") && this.d.uses.some((u) => u.id === k.slice(2))) text = E.removeUse(text, k.slice(2));
    // A repeat's copy has no line to take away: how many there are is said on the repeat line (D256).
    const copy = [...this.sel].map((k) => (k.startsWith("g:") ? E.repeatOf(this.d, k.slice(2)) : null)).find((r) => r);
    if (copy) this.say(`The copies of repeat ${copy.prefix} come and go with how many it makes: change it under Repeat, or drag the handle at the end of the row. To take them all away, delete the repeat line in the text.`);
    for (const k of this.sel) if (k.startsWith("n:")) text = E.removeNode(text, k.slice(2));
    for (const k of this.sel) if (k.startsWith("v:")) text = E.removeView(text, k.slice(2));
    if (text === this.src) return Promise.resolve(false);
    this.sel.clear();
    return this.commit(text, "Delete");
  }

  /** Opens a text box over a node, a link or a group to change its words in place. */
  editText(key: Sel): void {
    this.endText?.(true);
    const drawn = this.drawn;
    if (!drawn || !this.canvas) return;
    const id = key.slice(2);
    let box: Box | undefined;
    let value = "";
    if (key.startsWith("n:")) {
      const n = this.d.nodes.find((x) => x.id === id);
      box = drawn.lay.nodes.get(id);
      value = n?.text ?? "";
    } else if (key.startsWith("l:")) {
      const g = drawn.geoms.find((x) => x.link.id === id);
      value = g?.link.text ?? "";
      const mid = g ? (g.label ?? { ...midOf(g.poly), w: 0, h: 0 }) : undefined;
      box = mid && "w" in mid ? { x: mid.x, y: mid.y, w: Math.max(mid.w, 80), h: Math.max(mid.h, 24) } : undefined;
      if (box && !g?.label) box = { x: box.x - 40, y: box.y - 12, w: 80, h: 24 };
    } else if (key.startsWith("v:")) {
      const v = this.d.views.find((x) => x.name === id);
      const b = this.viewBox(id);
      value = v?.title || v?.name || "";
      box = b ? { x: b.x, y: b.y - 24, w: Math.min(Math.max(b.w, 140), 260), h: 28 } : undefined;
    } else {
      const g = this.d.groups.find((x) => x.id === id);
      const b = drawn.lay.groups.get(id);
      value = g?.text ?? "";
      box = b ? { x: b.x, y: b.y, w: Math.min(b.w, 220), h: 28 } : undefined;
    }
    if (!box) return;
    const a = this.screen({ x: box.x, y: box.y });
    // Kept inside the canvas, whatever the zoom and the pan.
    const cw = this.canvas.clientWidth;
    const ch = this.canvas.clientHeight;
    const width = Math.max(120, Math.round(box.w * this.zoom));
    let left = Math.max(0, Math.round(a.x));
    let top = Math.max(0, Math.round(a.y + (box.h * this.zoom) / 2 - 16));
    if (cw) {
      left = Math.min(Math.max(4, left), Math.max(4, cw - Math.min(width, cw - 8) - 4));
      top = Math.min(Math.max(4, top), Math.max(4, ch - 36));
    }
    const input = h(this.doc, "input", {
      class: "selfp-fle-text",
      type: "text",
      "data-testid": "flow-text",
      value,
      "aria-label": key.startsWith("l:") ? "Words on the link" : "Words of the box",
      spellcheck: "true",
    }) as HTMLInputElement;
    input.value = value;
    input.style.left = `${left}px`;
    input.style.top = `${top}px`;
    input.style.width = `${width}px`;
    this.input = input;
    let closed = false;
    const close = (save: boolean): void => {
      if (closed) return;
      closed = true;
      if (this.input === input) this.input = null;
      if (this.endText === close) this.endText = null;
      input.remove();
      this.canvas?.focus({ preventScroll: true });
      if (!save || input.value === value) return;
      const v = input.value;
      const next = key.startsWith("l:") ? E.setLinkText(this.src, id, v) : key.startsWith("v:") ? E.renameView(this.src, id, v) : E.setText(this.src, id, v);
      void this.commit(next, key.startsWith("l:") ? "Label link" : key.startsWith("v:") ? "Rename view" : "Rename");
    };
    input.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      if (k === "Enter") {
        e.preventDefault();
        close(true);
      } else if (k === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close(false);
      }
      e.stopPropagation();
    });
    input.addEventListener("blur", () => close(true));
    this.endText = close;
    this.canvas.appendChild(input);
    input.focus();
    input.select();
  }
  /** Closes the text box that is open (keeping what was typed), before another opens. */
  private endText: ((save: boolean) => void) | null = null;

  /** A new step showing what is selected, named in place. */
  addStep(): void {
    const ids = [...this.sel].filter((k) => k.startsWith("n:") || k.startsWith("l:") || k.startsWith("g:")).map((k) => k.slice(2));
    if (!ids.length) return this.say("Select what the step shows first.");
    const n = this.d.steps.length;
    void this.commit(E.addStep(this.src, `Step ${n + 1}`, ids), "Add step").then((ok) => {
      if (ok) this.renameStep(n);
    });
  }

  private renameStep(i: number): void {
    const chip = this.wrap?.querySelector(`[data-testid="flow-step-${i}"]`);
    const st = this.d.steps[i];
    if (!chip || !st) return;
    const input = h(this.doc, "input", { class: "selfp-fle-chip-input", type: "text", "data-testid": "flow-text", "aria-label": `Caption of step ${i + 1}` }) as HTMLInputElement;
    input.value = st.text;
    const name = chip.querySelector(".selfp-fle-chip-name");
    name?.replaceWith(input);
    let done = false;
    const close = (save: boolean): void => {
      if (done) return;
      done = true;
      if (save && input.value !== st.text) void this.commit(E.renameStep(this.src, i, input.value), "Rename step");
      else this.paintSteps(this.d);
    };
    input.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      e.stopPropagation();
      if (k === "Enter") {
        e.preventDefault();
        close(true);
      } else if (k === "Escape") {
        e.preventDefault();
        close(false);
      }
    });
    input.addEventListener("blur", () => close(true));
    input.focus();
    input.select();
  }

  /** The steps as chips: rename, earlier, later, remove. */
  private paintSteps(d: FlowDiagram): void {
    const row = this.stepsRow;
    if (!row) return;
    const { doc } = this;
    row.hidden = d.steps.length === 0;
    row.replaceChildren(
      ...d.steps.map((st, i) => {
        const btn = (cls: string, label: string, text: string, fn: () => void, off = false) => {
          const b = h(doc, "button", { type: "button", class: `selfp-fle-chip-btn ${cls}`, "aria-label": label, title: label, "data-testid": `flow-step-${i}-${cls.replace("is-", "")}` }, text) as HTMLButtonElement;
          b.disabled = off;
          b.addEventListener("click", fn);
          return b;
        };
        const name = h(doc, "button", { type: "button", class: "selfp-fle-chip-name", title: "Rename this step", "data-testid": `flow-step-${i}-rename` }, `${i + 1}. ${st.text || "Step"}`);
        name.addEventListener("click", () => this.renameStep(i));
        return h(
          doc,
          "span",
          { class: "selfp-fle-chip", "data-testid": `flow-step-${i}` },
          name,
          btn("is-earlier", `Move step ${i + 1} earlier`, "‹", () => void this.commit(E.moveStep(this.src, i, i - 1), "Move step"), i === 0),
          btn("is-later", `Move step ${i + 1} later`, "›", () => void this.commit(E.moveStep(this.src, i, i + 1), "Move step"), i === d.steps.length - 1),
          btn("is-remove", `Remove step ${i + 1}`, "×", () => void this.commit(E.removeStep(this.src, i), "Remove step")),
        );
      }),
    );
  }

  // ---------------------------------------------------------------- views, steps, starters

  /** Saves what the canvas shows now as a view, and opens its name for typing. */
  addView(): void {
    const c = this.canvas;
    const r = c?.getBoundingClientRect();
    const v = this.drawn?.view ?? { x: 0, y: 0, w: 400, h: 300 };
    let a: Pt;
    let b: Pt;
    if (c && r && r.width) {
      a = this.atSpace(this.point({ clientX: r.left + 8, clientY: r.top + 8 }));
      b = this.atSpace(this.point({ clientX: r.right - 8, clientY: r.bottom - 8 }));
    } else {
      a = this.atSpace({ x: v.x, y: v.y });
      b = this.atSpace({ x: v.x + v.w, y: v.y + v.h });
    }
    const added = E.addView(this.src, `View ${this.d.views.length + 1}`, { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y });
    void this.commit(added.text, "Add view").then((ok) => {
      if (!ok) return;
      this.sel = new Set([`v:${added.name}` as Sel]);
      this.paintSelection();
      this.editText(`v:${added.name}`);
    });
  }

  /** Brings view `name` into the canvas. */
  private goToView(name: string): void {
    const b = this.viewBox(name);
    const c = this.canvas;
    const v = this.drawn?.view;
    if (!b || !c || !v) return;
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    this.manualView = true;
    if (cw && ch) {
      this.zoom = Math.min(4, Math.max(0.2, Math.min((cw - 32) / b.w, (ch - 32) / b.h)));
      this.pan = { x: (cw - b.w * this.zoom) / 2 - (b.x - v.x) * this.zoom, y: (ch - b.h * this.zoom) / 2 - (b.y - v.y) * this.zoom };
    } else this.pan = { x: -(b.x - v.x) * this.zoom, y: -(b.y - v.y) * this.zoom };
    this.place();
  }

  /** The Views section: each view (go there, rename, delete) and "Add view". */
  private paintViews(d: FlowDiagram): void {
    const box = this.panel?.querySelector('[data-testid="flow-views"]');
    if (!box) return;
    const { doc } = this;
    const rows = d.views.map((v) => {
      const key = `v:${v.name}` as Sel;
      const go = h(doc, "button", { type: "button", class: "selfp-fle-vitem", "data-testid": `flow-view-${v.name}`, "data-key": key, title: "Go to this view; double-click to rename" }, icon(doc, "view"), h(doc, "span", {}, v.title || v.name), h(doc, "small", {}, v.name));
      go.addEventListener("click", () => {
        this.sel = new Set([key]);
        this.goToView(v.name);
        this.paintSelection();
      });
      go.addEventListener("dblclick", () => this.editText(key));
      const del = h(doc, "button", { type: "button", class: "selfp-fle-mini", "data-testid": `flow-view-${v.name}-remove`, "aria-label": `Delete view ${v.title || v.name}`, title: "Delete this view" }, "×");
      del.addEventListener("click", () => void this.commit(E.removeView(this.src, v.name), "Delete view"));
      return h(doc, "div", { class: "selfp-fle-row" }, go, del);
    });
    const add = h(doc, "button", { type: "button", class: "selfp-fle-action", "data-testid": "flow-views-add", title: "Save what the canvas shows now as a view" }, "Add view");
    add.addEventListener("click", () => this.addView());
    box.replaceChildren(...rows, ...(rows.length ? [] : [h(doc, "p", { class: "selfp-fle-quiet" }, "A view is a named window onto this diagram, to show it in other places.")]), add);
  }

  /** The Steps section: the steps as a list to rename, reorder and remove. */
  private paintStepList(d: FlowDiagram): void {
    const box = this.panel?.querySelector('[data-testid="flow-steps"]');
    if (!box || !this.stepsRow) return;
    // The same chips as the page's editor, one a row.
    this.paintSteps(d);
    box.replaceChildren(...Array.from(this.stepsRow.childNodes));
    box.classList.add("selfp-fle-steps", "is-list");
    if (!d.steps.length) box.appendChild(h(this.doc, "p", { class: "selfp-fle-quiet" }, "Select something and press Add step to show the diagram in stages."));
  }

  /** An empty diagram: a calm start with four ready-made beginnings. */
  private paintEmpty(d: FlowDiagram): void {
    const c = this.canvas;
    if (!c) return;
    c.querySelector(".selfp-fle-empty")?.remove();
    if (d.nodes.length || d.source) return;
    const { doc } = this;
    const pick = (k: keyof typeof E.DIAGRAM_STARTERS) => {
      const b = h(doc, "button", { type: "button", class: "selfp-fle-starter", "data-testid": `flow-starter-${k}`, title: `Start with ${E.DIAGRAM_STARTERS[k].title.toLowerCase()}` }, E.DIAGRAM_STARTERS[k].title);
      b.addEventListener("click", () => {
        const start = E.DIAGRAM_STARTERS[k].text;
        const cur = this.src;
        const next = cur.trim() ? `${cur.replace(/\s+$/, "")}${cur.includes("\r\n") ? "\r\n" : "\n"}${start}` : start;
        void this.commit(next, "Start diagram");
      });
      return b;
    };
    c.appendChild(
      h(
        doc,
        "div",
        { class: "selfp-fle-empty", role: "group", "aria-label": "Start a diagram" },
        h(doc, "h3", {}, "Start a diagram"),
        h(doc, "p", {}, "A diagram is boxes joined by arrows, written as short lines of text. Pick a beginning and change it as you like."),
        h(doc, "div", { class: "selfp-fle-starters" }, pick("flowchart"), pick("machine"), pick("circuit"), pick("blank")),
      ),
    );
  }

  // ---------------------------------------------------------------- copy, line up, group

  private selectedNodes(): string[] {
    return [...this.sel].filter((k) => k.startsWith("n:")).map((k) => k.slice(2));
  }

  copy(): void {
    const ids = this.selectedNodes();
    if (!ids.length) return;
    clip = E.snippet(this.src, ids);
    this.say(`Copied ${ids.length === 1 ? "1 node" : `${ids.length} nodes`}.`);
  }

  /** Pastes what was copied beside where it was (or `snip`, for Duplicate), selected. */
  pasteClip(snip = clip, label = "Paste"): void {
    if (!snip) return;
    // On a diagram placed by hand the copies are pinned beside the originals; the rest stay put.
    const base = this.pinned() ? E.moveNodes(this.src, this.pins()) : this.text;
    const r = E.paste(base, snip, 30, 30);
    void this.commit(r.text, label).then((ok) => {
      if (!ok) return;
      this.sel = new Set(r.ids.map((id) => `n:${id}` as Sel));
      this.paintSelection();
    });
  }

  duplicate(): void {
    const ids = this.selectedNodes();
    if (!ids.length) return;
    const pinned = this.pinned() ? E.moveNodes(this.src, this.pins()) : this.text;
    this.pasteClip(E.snippet(pinned, ids), "Duplicate");
  }

  /** Lines the selected boxes up, or spreads them out; every box is pinned where it is. */
  align(how: E.Arrange): void {
    const ids = this.selectedNodes();
    if (ids.length < 2) return;
    const pins = this.pins();
    const boxes = new Map<string, Box>();
    for (const id of ids) {
      const b = this.drawn?.lay.nodes.get(id);
      const p = pins.get(id);
      if (b && p) boxes.set(id, { x: p.x, y: p.y, w: b.w, h: b.h });
    }
    for (const [id, p] of E.arrange(boxes, how)) pins.set(id, p);
    const moved = E.moveNodes(this.src, pins);
    // "…and keep it": a keep line holds them that way as they are edited.
    // A state holds differences, not rules: there it lines them up only.
    const keeping = this.keepIt && !this.stateMode;
    const rule = keeping ? E.keepOfArrange(boxes, how) : null;
    if (keeping && !rule) this.say("Only the middles and the spreads can be kept. The edges are lined up this once.");
    if (rule) return void this.commit(E.addKeep(moved, rule.ids, rule.rule, rule.gap), how === "across" || how === "down" ? "Keep spread out" : "Keep lined up");
    void this.commit(moved, how === "across" || how === "down" ? "Spread out" : "Line up");
  }
  /** Align and Spread also write a keep rule (the strip's "…and keep it"). */
  keepIt = false;

  /**
   * The selected boxes take the first one's width, height or size (D256): written as `size` on
   * their lines, and with "…and keep it" a rule that keeps it so. The parts of a placement are
   * sized in their block, so they are left out.
   */
  sameSize(which: "width" | "height" | "size"): void {
    const ids = this.selectedNodes().filter((id) => !this.d.nodes.find((n) => n.id === id)?.inside);
    const first = ids[0] ? this.drawn?.lay.nodes.get(ids[0]) : undefined;
    if (ids.length < 2 || !first) return void this.say("Same size works on two or more boxes drawn here; a placement's parts are sized in its block.");
    let text = this.src;
    for (const id of ids.slice(1)) {
      const b = this.drawn?.lay.nodes.get(id);
      if (b) text = E.setSize(text, id, which === "height" ? b.w : first.w, which === "width" ? b.h : first.h);
    }
    const rule = which === "width" ? "same-width" : which === "height" ? "same-height" : "same-size";
    if (this.keepIt && !this.stateMode) return void this.commit(E.addKeep(text, ids, rule), `Keep the same ${which}`);
    void this.commit(text, `Same ${which}`);
  }

  /**
   * Two picked things (boxes, groups or placements): the one on the right goes beside the other,
   * or the lower one below it, as far as it is now (at least MIN_GAP), moving with everything in
   * it; with "…and keep it" a `left-of` or `above` rule keeps it there (D256).
   */
  pairUp(how: "beside" | "below"): void {
    const keys = [...this.sel].filter((k) => k.startsWith("n:") || k.startsWith("g:"));
    const boxOf = (k: Sel): Box | null => {
      const b = k.startsWith("n:") ? this.drawn?.lay.nodes.get(k.slice(2)) : this.drawn?.lay.groups.get(k.slice(2));
      return b ? { x: b.x - this.offset.x, y: b.y - this.offset.y, w: b.w, h: b.h } : null;
    };
    const both = keys.map((k) => ({ k, b: boxOf(k) })).filter((x): x is { k: Sel; b: Box } => !!x.b);
    if (keys.length !== 2 || both.length !== 2) return;
    const across = how === "beside";
    const [p, q] = both as [{ k: Sel; b: Box }, { k: Sel; b: Box }];
    const [a, b] = (across ? p.b.x <= q.b.x : p.b.y <= q.b.y) ? [p, q] : [q, p];
    const space = across ? b.b.x - (a.b.x + a.b.w) : b.b.y - (a.b.y + a.b.h);
    const gap = space > 0 ? Math.round(space) : MIN_GAP;
    // Beside: at the same height, middle to middle; below: under its middle.
    const dx = across ? a.b.x + a.b.w + gap - b.b.x : a.b.x + a.b.w / 2 - b.b.w / 2 - b.b.x;
    const dy = across ? a.b.y + a.b.h / 2 - b.b.h / 2 - b.b.y : a.b.y + a.b.h + gap - b.b.y;
    const within = (n: FlowNode, g: string): boolean => {
      for (let up = n.parent, guard = 0; up && guard < 50; up = this.d.groups.find((x) => x.id === up)?.parent, guard++) if (up === g) return true;
      return false;
    };
    const moving = b.k.startsWith("n:") ? [b.k.slice(2)] : this.d.nodes.filter((n) => within(n, b.k.slice(2))).map((n) => n.id);
    const pins = this.pins();
    for (const id of moving) {
      const at = pins.get(id);
      if (at) pins.set(id, { x: Math.round(at.x + dx), y: Math.round(at.y + dy) });
    }
    const moved = E.moveNodes(this.src, pins);
    const ids = [a.k.slice(2), b.k.slice(2)];
    if (this.keepIt && !this.stateMode) return void this.commit(E.addKeep(moved, ids, across ? "left-of" : "above", gap, across ? "right-of" : "below"), across ? "Keep beside" : "Keep below");
    void this.commit(moved, across ? "Put beside" : "Put below");
  }

  /**
   * Repeat, for a placement (D256): how many across and down, and the gaps. On a placement of
   * its own it turns its `use` line into a repeat line; on one of a repeat's copies it changes
   * that line, for every copy.
   */
  private repeatControl(id: string, rep: FlowRepeat | null): HTMLElement {
    const { doc } = this;
    const num = (name: string, label: string, value: number, min: number, max: number): HTMLInputElement =>
      h(doc, "input", { type: "number", class: "selfp-fle-value is-number", "data-testid": `flow-repeat-${name}`, "aria-label": label, min, max, step: 1, value: String(value) }) as HTMLInputElement;
    const field = (label: string, input: HTMLInputElement) => h(doc, "label", { class: "selfp-fle-field" }, h(doc, "span", {}, label), input);
    const across = num("across", "Copies across", rep?.cols ?? 3, 1, REPEAT_MAX);
    const down = num("down", "Copies down", rep?.rows ?? 1, 1, REPEAT_MAX);
    const gapX = num("gap-x", "Gap across", rep?.gapX ?? 20, 0, 2000);
    const gapY = num("gap-y", "Gap down", rep?.gapY ?? 20, 0, 2000);
    const read = () => ({
      cols: Math.max(1, Math.round(Number(across.value) || 1)),
      rows: Math.max(1, Math.round(Number(down.value) || 1)),
      gapX: Math.max(0, Math.round(Number(gapX.value) || 0)),
      gapY: Math.max(0, Math.round(Number(gapY.value) || 0)),
    });
    const tooMany = (v: { cols: number; rows: number }): boolean => {
      if (v.cols * v.rows <= REPEAT_MAX) return false;
      this.say(`That would make ${v.cols * v.rows} copies, and one line makes at most ${REPEAT_MAX}.`);
      return true;
    };
    const box = h(doc, "div", { class: "selfp-fle-group is-repeat", role: "group", "aria-label": "Repeat" }, h(doc, "span", { class: "selfp-fle-quiet" }, "Repeat"), field("Across", across), field("Down", down), field("Gap across", gapX), field("Gap down", gapY));
    if (rep) {
      for (const input of [across, down, gapX, gapY]) {
        input.addEventListener("change", () => {
          const v = read();
          if (!tooMany(v)) void this.commit(E.setRepeat(this.src, rep.line, v), "Change repeat");
        });
      }
      return box;
    }
    const go = h(doc, "button", { type: "button", class: "selfp-fle-action is-repeat", "data-testid": "flow-repeat-make", title: "Place this block as a row, a column or a grid of copies: one line in the text" }, "Repeat") as HTMLButtonElement;
    go.addEventListener("click", () => {
      const v = read();
      if (tooMany(v)) return;
      if (v.cols * v.rows < 2) return void this.say("Say how many across and down: two copies or more.");
      const r = E.repeatUse(this.src, id, v.cols, v.rows, v.gapX, v.gapY);
      void this.commit(r.text, "Repeat").then((ok) => {
        if (!ok) return;
        this.sel = new Set([`g:${r.first}` as Sel]);
        this.paintSelection();
        this.say(`${v.cols * v.rows} copies from one repeat line: drag the handle at the end of the row to add more.`);
      });
    });
    box.append(go);
    return box;
  }

  group(): void {
    const ids = this.selectedNodes();
    if (!ids.length) return;
    const g = E.groupNodes(this.src, ids, "Group");
    void this.commit(g.text, "Group").then((ok) => {
      if (!ok) return;
      this.sel = new Set([`g:${g.id}` as Sel]);
      this.paintSelection();
      this.editText(`g:${g.id}`);
    });
  }

  /** Turns the selected nodes into a block, placed once where they were, as one change. */
  makeBlock(): void {
    const ids = this.selectedNodes();
    if (!ids.length) return;
    const base = this.pinned() ? E.moveNodes(this.src, this.pins()) : this.src;
    const r = E.makeBlock(base, ids, "part");
    void this.commit(r.text, "Make a block").then((ok) => {
      if (!ok) return;
      this.sel = new Set([`g:${r.id}` as Sel]);
      this.paintSelection();
      this.say(`Made block ${r.block}. Double-click it to change every placement.`);
    });
  }

  /**
   * Gives block `name` a new name, typed in place of `anchor`: the block line and every `use`
   * line change together, as one undo step. A block from another file is renamed there.
   */
  renameBlockAt(anchor: Element, name: string): void {
    if (E.blockBody(this.text, name) === null) return this.say(`Block ${name} comes from another file: rename it there.`);
    const input = h(this.doc, "input", { type: "text", class: "selfp-fle-value is-rename", "data-testid": "flow-text", "aria-label": `New name for block ${name}` }) as HTMLInputElement;
    input.value = name;
    anchor.replaceWith(input);
    let done = false;
    const close = (save: boolean): void => {
      if (done) return;
      done = true;
      const to = input.value.trim();
      input.replaceWith(anchor);
      if (!save || to === name) return;
      if (!/^[\p{L}\p{N}_-]+$/u.test(to)) return this.say(`"${to}" is not a name: use letters, digits, - and _.`, true);
      const next = E.renameBlock(this.text, name, to);
      if (next === this.text) return this.say(`There is already a block called ${to}.`, true);
      // Editing that very block, the editor follows it to its new name.
      const inside = this.focus === name;
      if (inside) this.focus = to;
      void this.commit(next, "Rename block", "push", "", true).then((ok) => {
        if (!inside) return;
        if (!ok) this.focus = name;
        this.build();
      });
    };
    input.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      e.stopPropagation();
      if (k === "Enter") {
        e.preventDefault();
        close(true);
      } else if (k === "Escape") {
        e.preventDefault();
        close(false);
      }
    });
    input.addEventListener("blur", () => close(true));
    input.focus();
    input.select();
  }

  /** Every block this diagram can place: its own, then imported ones. */
  private blocks(): FlowBlock[] {
    const all = new Map<string, FlowBlock>();
    for (const b of parseFlow(this.text, this.lib).diagram.blocks) all.set(b.name, b);
    for (const [k, b] of this.lib.library ?? []) if (!all.has(k)) all.set(k, b);
    return [...all.values()];
  }

  /** A small drawing of block `b` as it would be placed with its defaults. */
  private thumb(b: FlowBlock): SVGElement {
    const fill = (s: string) => s.replace(/\{([\p{L}\p{N}_-]+)\}/gu, (m, k: string) => b.params[k.toLowerCase()] ?? m);
    const library = new Map<string, FlowBlock>(this.blocks().map((x) => [x.name, x]));
    const svg = drawFlow(this.doc, parseFlow(fill(b.body), { library, stack: [b.name] }).diagram).svg;
    svg.setAttribute("width", "40");
    svg.setAttribute("height", "28");
    svg.setAttribute("aria-hidden", "true");
    svg.removeAttribute("role");
    svg.classList.add("selfp-fle-thumb");
    return svg;
  }

  /** The Library's Blocks: each block drawn small; click or drag to place, double-click to edit. */
  private paintLibraryBlocks(): void {
    const box = this.rail?.querySelector(".selfp-fle-lib-blocks");
    if (!box) return;
    const { doc } = this;
    const blocks = this.blocks();
    const sig = blocks.map((b) => `${b.name}:${b.body}:${JSON.stringify(b.params)}`).join("|");
    if (box.getAttribute("data-sig") === sig) return;
    box.setAttribute("data-sig", sig);
    (box as HTMLElement).hidden = !blocks.length;
    box.replaceChildren(h(doc, "div", { class: "selfp-fle-lib-title" }, "Blocks"), ...blocks.map((b) => this.blockItem(b)));
  }

  /**
   * A block in the Library or the Blocks popover: click or drag to place it, double-click its
   * name to rename it. A click waits a moment, so a double-click does not place it twice.
   */
  private blockItem(b: FlowBlock): HTMLElement {
    const { doc } = this;
    const btn = h(doc, "button", { type: "button", class: "selfp-fle-libitem is-block", "data-testid": `flow-block-${b.name}`, "data-word": b.name, "aria-label": `Place block ${b.name}`, title: `${b.title || b.name}${b.file ? ` (from ${b.file})` : ""}: click or drag to place it; double-click to rename it` }) as HTMLButtonElement;
    const label = h(doc, "span", { class: "selfp-fle-block-name" }, b.name);
    btn.append(this.thumb(b), label);
    let wait: ReturnType<typeof setTimeout> | undefined;
    btn.addEventListener("click", (e) => {
      clearTimeout(wait);
      // From the keyboard (no pointer), at once.
      if ((e as MouseEvent).detail === 0) return this.addShape(`block:${b.name}`, null);
      wait = setTimeout(() => {
        this.closePopover();
        this.addShape(`block:${b.name}`, null);
      }, 250);
    });
    btn.addEventListener("dblclick", (e) => {
      clearTimeout(wait);
      e.preventDefault();
      this.renameBlockAt(label, b.name);
    });
    btn.addEventListener("pointerdown", (e) => {
      if ((e as PointerEvent).button !== 0) return;
      this.drag = { kind: "shape", shape: `block:${b.name}`, over: false };
      this.follow();
    });
    return btn;
  }

  ungroup(): void {
    const groups = [...this.sel].filter((k) => k.startsWith("g:")).map((k) => k.slice(2));
    if (!groups.length) return;
    let text = this.src;
    for (const g of groups) text = E.ungroup(text, g);
    this.sel.clear();
    void this.commit(text, "Ungroup");
  }

  // ---------------------------------------------------------------- the menu and the help

  private menu: HTMLElement | null = null;

  /** The actions that fit what is selected: the same as the strip's. */
  private actions(at: Pt | null): [string, string, () => void][] {
    const nodes = this.selectedNodes();
    const one = this.sel.size === 1 ? ([...this.sel][0] as Sel) : null;
    const out: [string, string, () => void][] = [];
    if (one) out.push(["rename", "Rename", () => this.editText(one)]);
    if (nodes.length) out.push(["copy", "Copy", () => this.copy()], ["duplicate", "Duplicate", () => this.duplicate()]);
    if (clip) out.push(["paste", "Paste", () => this.pasteClip()]);
    if (nodes.length) out.push(["group", "Group", () => this.group()], ["make-block", "Make a block", () => this.makeBlock()]);
    const use = one?.startsWith("g:") ? this.d.uses.find((u) => u.id === one.slice(2)) : undefined;
    if (use) out.push(["edit-block", `Edit block ${use.block}`, () => this.editBlockOf(use.block)]);
    if ([...this.sel].some((k) => k.startsWith("g:"))) out.push(["ungroup", "Ungroup", () => this.ungroup()]);
    if (nodes.length >= 2) out.push(["align-left", "Line up left", () => this.align("left")], ["align-top", "Line up top", () => this.align("top")]);
    if (!this.sel.size && at) out.push(["add", "Add a box here", () => this.addShape("rect", at)]);
    if (this.sel.size) out.push(["delete", "Delete", () => void this.remove()]);
    return out;
  }

  /** Opens the menu at a place on the canvas (pixels from its corner). */
  openMenu(x: number, y: number, at: Pt | null): void {
    this.closeMenu();
    const c = this.canvas;
    if (!c) return;
    const { doc } = this;
    const items = this.actions(at);
    if (!items.length) return;
    const menu = h(doc, "div", { class: "selfp-fle-menu", role: "menu", "data-testid": "flow-menu", "aria-label": "Actions" });
    for (const [key, label, run] of items) {
      const b = h(doc, "button", { type: "button", role: "menuitem", class: `selfp-fle-menuitem${key === "delete" ? " is-delete" : ""}`, "data-testid": `flow-menu-${key}`, tabindex: -1 }, label);
      b.addEventListener("click", () => {
        this.closeMenu();
        run();
      });
      menu.appendChild(b);
    }
    menu.addEventListener("keydown", (e) => {
      const k = (e as KeyboardEvent).key;
      const list = Array.from(menu.querySelectorAll<HTMLButtonElement>("button"));
      const i = list.indexOf(doc.activeElement as HTMLButtonElement);
      if (k === "ArrowDown" || k === "ArrowUp") {
        e.preventDefault();
        list[(i + (k === "ArrowDown" ? 1 : list.length - 1)) % list.length]?.focus();
      } else if (k === "Escape" || k === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        this.closeMenu();
        c.focus();
      }
      e.stopPropagation();
    });
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    menu.style.left = `${Math.round(cw ? Math.min(Math.max(4, x), cw - 190) : Math.max(0, x))}px`;
    menu.style.top = `${Math.round(ch ? Math.min(Math.max(4, y), Math.max(4, ch - items.length * 32 - 12)) : Math.max(0, y))}px`;
    c.appendChild(menu);
    this.menu = menu;
    (menu.querySelector("button") as HTMLButtonElement | null)?.focus();
  }

  private closeMenu(): void {
    this.menu?.remove();
    this.menu = null;
  }

  private helpBox: HTMLElement | null = null;

  /** A small sheet of the gestures and keys, over the canvas. */
  toggleHelp(): void {
    if (this.helpBox) {
      this.helpBox.remove();
      this.helpBox = null;
      return;
    }
    const c = this.canvas;
    if (!c) return;
    const { doc } = this;
    // A phone has no keys: its sheet is the gestures.
    const touch: [string, string][] = [
      ["Tap", "Select a box, a link or a view"],
      ["Drag a box", "Move it"],
      ["Drag a side dot", "Join to another box, or make a new one"],
      ["Drag a corner", "Resize the box or view"],
      ["Double tap", "Change the words"],
      ["Long press", "More: copy, duplicate, group, delete"],
      ["One finger on empty canvas", "Move the view"],
      ["Two fingers", "Zoom, and move the view"],
      ["The map in the corner", "Go to another part"],
      ["The row at the bottom", "Slide it sideways for more tools"],
    ];
    const rows: [string, string][] = this.small() ? touch : [
      ["Click, Shift+click", "Select, add to the selection"],
      ["Drag on empty canvas", "Select everything in a box"],
      ["Drag a box", "Move it (Alt: off the grid)"],
      ["Drag a side dot", "Join to another box, or make a new one"],
      ["Drag a corner", "Resize the box or view"],
      ["Double-click, Enter", "Change the words"],
      ["Delete", "Take away what is selected"],
      ["Arrow keys", "Move by 10 (Shift: by 1)"],
      ["Tab", "Go from box to box"],
      ["Ctrl+C, Ctrl+V, Ctrl+D", "Copy, paste, duplicate"],
      ["Ctrl+Z, Ctrl+Shift+Z", "Undo, redo"],
      ["Right-click, long press", "More actions"],
      ["Space+drag, a finger on empty canvas", "Move the view"],
      ["Ctrl+wheel, + and -, two fingers", "Zoom the view"],
      ["0, 1", "Show all of it, actual size"],
      ["The map in the corner", "Go to another part"],
      ["Escape", "Let go, then finish"],
    ];
    const close = h(doc, "button", { type: "button", class: "selfp-fle-mini", "aria-label": "Close the keys", title: "Close (Escape)" }, "×");
    close.addEventListener("click", () => this.toggleHelp());
    const box = h(
      doc,
      "div",
      { class: "selfp-fle-help", role: "dialog", "aria-label": "Keys and gestures", "data-testid": "flow-help" },
      h(doc, "div", { class: "selfp-fle-help-head" }, h(doc, "strong", {}, this.small() ? "Gestures" : "Keys and gestures"), close),
      h(doc, "dl", {}, ...rows.flatMap(([k, v]) => [h(doc, "dt", {}, k), h(doc, "dd", {}, v)])),
    );
    box.addEventListener("keydown", (e) => {
      if ((e as KeyboardEvent).key === "Escape") {
        e.stopPropagation();
        this.toggleHelp();
        c.focus();
      }
    });
    c.appendChild(box);
    this.helpBox = box;
    close.focus();
  }

  /** Opens the menu for what is under the pointer (selecting it first, if it was not). */
  private menuAt(e: { clientX: number; clientY: number; target: EventTarget | null }): void {
    const p = this.point(e);
    const key = this.lift(selOf(e.target as Element | null) ?? (this.nodeAt(p) ? (`n:${this.nodeAt(p)}` as Sel) : null));
    if (key && !this.sel.has(key)) {
      this.sel = new Set([key]);
      this.paintSelection();
    }
    if (!key) {
      this.sel.clear();
      this.paintSelection();
    }
    const r = this.canvas?.getBoundingClientRect();
    this.openMenu(e.clientX - (r?.left ?? 0), e.clientY - (r?.top ?? 0), key ? null : p);
  }

  /** The box round what is selected, in the drawing's units. */
  private selectionBox(): Box | null {
    const boxes = [...this.sel].map((k) => (k.startsWith("n:") ? this.drawn?.lay.nodes.get(k.slice(2)) : k.startsWith("g:") ? this.drawn?.lay.groups.get(k.slice(2)) : k.startsWith("v:") ? this.viewBox(k.slice(2)) : undefined)).filter((b): b is Box => !!b);
    if (!boxes.length) return null;
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
  }

  /** Tab and Shift+Tab go through the boxes, then the links, in the order they are written. */
  private tabTo(back: boolean): boolean {
    const svg = this.drawn?.svg;
    if (!svg) return false;
    const order = [...this.d.nodes.map((n) => `flow-node-${n.id}`), ...this.d.links.map((l) => `flow-link-${l.id}`)];
    const now = (this.doc.activeElement as Element | null)?.getAttribute?.("data-testid") ?? "";
    const i = order.indexOf(now);
    const next = i < 0 ? (back ? order[order.length - 1] : order[0]) : order[i + (back ? -1 : 1)];
    if (!next) return false;
    const el = svg.querySelector(`[data-testid="${next}"]`) as HTMLElement | null;
    if (!el) return false;
    el.focus();
    return true;
  }

  // ---------------------------------------------------------------- the inspector

  /** What the strip was last drawn for, so it is not drawn again (losing the focus) for nothing. */
  private stripFor = "";

  /**
   * The strip for what is selected: the last row of the toolbar, never over the diagram. One
   * node or link gets its own controls; several get colour and Delete; nothing, no strip.
   */
  private paintInspector(): void {
    const bar = this.bar;
    if (!bar || !this.drawn) return;
    // Several things: nodes and links only; one thing: also a group or a view.
    const all = [...this.sel];
    const keys = all.length === 1 ? all : all.filter((k) => k.startsWith("n:") || k.startsWith("l:"));
    const sig = keys.length ? `${keys.join(",")}|${this.text}` : "";
    if (sig === this.stripFor && (sig === "") === !this.inspector) return;
    this.stripFor = sig;
    if (!keys.length) return this.closeStrip();
    const { doc } = this;
    let strip = this.inspector;
    if (!strip || strip.classList.contains("is-closing")) {
      strip?.remove();
      strip = h(doc, "div", { class: "selfp-fle-inspector", "data-testid": "flow-inspector", role: "group", "aria-label": "Selected" });
      bar.appendChild(strip);
      this.inspector = strip;
    }
    const focused = (doc.activeElement as Element | null)?.getAttribute?.("data-testid") ?? null;
    const select = (name: string, label: string, options: [string, string][], value: string, fn: (v: string) => void): HTMLElement => {
      const sel = h(doc, "select", { "data-testid": `flow-prop-${name}`, "aria-label": label, title: label }, ...options.map(([v, t]) => h(doc, "option", { value: v }, t))) as HTMLSelectElement;
      sel.value = value;
      sel.addEventListener("change", () => fn(sel.value));
      return h(doc, "label", { class: "selfp-fle-field" }, h(doc, "span", {}, label), sel);
    };
    const toggle = (name: string, label: string, on: boolean, fn: (v: boolean) => void): HTMLButtonElement => {
      const b = h(doc, "button", { type: "button", class: "selfp-fle-action is-toggle", "data-testid": `flow-prop-${name}`, "aria-pressed": String(on), title: label }, label) as HTMLButtonElement;
      b.addEventListener("click", () => fn(!on));
      return b;
    };
    const action = (name: string, label: string, fn: () => void): HTMLButtonElement => {
      const b = h(doc, "button", { type: "button", class: `selfp-fle-action is-${name}`, "data-testid": `flow-prop-${name}`, title: label }, label) as HTMLButtonElement;
      b.addEventListener("click", fn);
      return b;
    };
    const swatches = (current: string | undefined, fn: (tone: string | null) => void): HTMLElement => {
      const row = h(doc, "div", { class: "selfp-fle-swatches", role: "group", "aria-label": "Colour", "data-testid": "flow-prop-color" });
      for (const tone of ["none", ...TONES]) {
        const on = tone === "none" ? !current || current.startsWith("#") : current === tone;
        const name = tone === "none" ? "No colour" : `Colour: ${tone}`;
        const b = h(doc, "button", { type: "button", class: `selfp-fle-swatch${tone === "none" ? " is-none" : ` selfp-fl-${tone}`}`, "data-testid": `flow-color-${tone}`, "aria-label": name, "aria-pressed": String(on), title: name }) as HTMLButtonElement;
        b.addEventListener("click", () => fn(tone === "none" ? null : tone));
        row.appendChild(b);
      }
      return row;
    };
    const kids: Node[] = [];
    const tool = (name: string, label: string, ic: string, fn: () => void, text?: string): HTMLButtonElement => {
      const b = h(doc, "button", { type: "button", class: "selfp-fle-tool", "data-testid": `flow-tool-${name}`, "aria-label": label, title: label }, icon(doc, ic), text ? h(doc, "span", { class: "selfp-fle-tool-text" }, text) : null) as HTMLButtonElement;
      b.addEventListener("click", fn);
      return b;
    };
    const nodes = keys.filter((k) => k.startsWith("n:")).length;
    /** "…and keep it": the tools beside it also write a keep rule. */
    const keepToggle = (): HTMLButtonElement => {
      const keepIt = h(doc, "button", { type: "button", class: "selfp-fle-action is-toggle is-keep", "data-testid": "flow-tool-keep", "aria-pressed": String(this.keepIt), title: "Also write a keep rule, so they stay that way as you edit" }, "…and keep it") as HTMLButtonElement;
      keepIt.addEventListener("click", () => {
        this.keepIt = !this.keepIt;
        keepIt.setAttribute("aria-pressed", String(this.keepIt));
      });
      if (this.stateMode) keepIt.disabled = true;
      return keepIt;
    };
    if (keys.length > 1) {
      kids.push(h(doc, "strong", { class: "selfp-fle-name" }, `${keys.length} selected`));
      kids.push(swatches(undefined, (tone) => void this.commit(this.colourAll(keys, tone), "Change colour")));
      if (nodes >= 2) {
        const hows: [E.Arrange, string][] = [
          ["left", "Line up the left edges"],
          ["center", "Line up the middles, across"],
          ["right", "Line up the right edges"],
          ["top", "Line up the tops"],
          ["middle", "Line up the middles, down"],
          ["bottom", "Line up the bottoms"],
          ...(nodes >= 3 ? ([["across", "Spread out evenly across"], ["down", "Spread out evenly down"]] as [E.Arrange, string][]) : []),
        ];
        kids.push(h(doc, "div", { class: "selfp-fle-group is-align", role: "group", "aria-label": "Line up" }, ...hows.map(([how, label]) => tool(`align-${how}`, label, `align-${how}`, () => this.align(how))), keepToggle()));
        // The same size: the first picked keeps its own, the others take it (D256).
        kids.push(h(doc, "div", { class: "selfp-fle-group is-size", role: "group", "aria-label": "Same size" }, action("same-width", "Same width", () => this.sameSize("width")), action("same-height", "Same height", () => this.sameSize("height")), action("same-size", "Same size", () => this.sameSize("size"))));
      }
      // Two things (boxes, groups or placements): one put beside or below the other, as far
      // from it as it is now (D256).
      if (keys.filter((k) => k.startsWith("n:") || k.startsWith("g:")).length === 2) {
        kids.push(h(doc, "div", { class: "selfp-fle-group is-pair", role: "group", "aria-label": "Beside or below" }, action("beside", "Beside", () => this.pairUp("beside")), action("below", "Below", () => this.pairUp("below")), ...(nodes >= 2 ? [] : [keepToggle()])));
      }
      if (nodes) kids.push(tool("group", "Put in a group", "group", () => this.group(), "Group"), tool("make-block", "Make a block of these, to place again", "library", () => this.makeBlock(), "Make a block"));
      const rules = this.keepChips(keys.map((k) => k.slice(2)));
      if (rules) kids.push(rules);
    } else {
      const key = keys[0] as Sel;
      const id = key.slice(2);
      const use = key.startsWith("g:") ? this.d.uses.find((u) => u.id === id) : undefined;
      if (use) {
        // A placement: its block, its values, and the way into the block.
        const lib = new Map<string, FlowBlock>(this.lib.library ?? []);
        for (const b of this.d.blocks) lib.set(b.name, b);
        const b = lib.get(use.block);
        // One of a repeat's copies: its values, how many and the gaps are the repeat line's (D256).
        const rep = E.repeatOf(this.d, id);
        kids.push(h(doc, "strong", { class: "selfp-fle-name" }, id), h(doc, "span", { class: "selfp-fle-quiet" }, rep ? `block ${use.block} · repeat ${rep.prefix}, ${rep.cols * rep.rows} copies` : `block ${use.block}`));
        const keys = [...new Set([...Object.keys(b?.params ?? {}), ...Object.keys(use.values)])];
        for (const k of keys) {
          const input = h(doc, "input", { type: "text", class: "selfp-fle-value", "data-testid": `flow-prop-value-${k}`, "aria-label": rep ? `${k} of every copy of ${rep.prefix}` : `${k} of ${id}`, placeholder: b?.params[k] ?? "", title: rep ? `${k} for every copy: {i}, {row}, {col} and sums like {i*2} give each its own` : b?.params[k] !== undefined ? `${k}: ${b.params[k]} unless you write another` : k }) as HTMLInputElement;
          input.value = use.values[k] ?? "";
          input.addEventListener("change", () => void this.commit(E.setUseValue(this.src, id, k, input.value === "" ? null : input.value), "Change value"));
          kids.push(h(doc, "label", { class: "selfp-fle-field" }, h(doc, "span", {}, k), input));
        }
        kids.push(this.repeatControl(id, rep));
        kids.push(tool("edit-block", `Edit block ${use.block}, for every placement`, "edit", () => this.editBlockOf(use.block), "Edit block"));
        const ren = tool("rename-block", `Rename block ${use.block} everywhere`, "edit", () => this.renameBlockAt(ren, use.block), "Rename");
        kids.push(ren);
        const rules = this.keepChips([id]);
        if (rules) kids.push(rules);
        strip.replaceChildren(h(doc, "div", { class: "selfp-fle-props" }, ...kids), action("delete", "Delete", () => void this.remove()));
        return;
      }
      if (key.startsWith("g:")) {
        const g = this.d.groups.find((x) => x.id === id);
        kids.push(h(doc, "strong", { class: "selfp-fle-name" }, g?.text || id));
        kids.push(tool("ungroup", "Take apart the group, keeping what is in it", "ungroup", () => this.ungroup(), "Ungroup"));
        const rules = this.keepChips([id]);
        if (rules) kids.push(rules);
        strip.replaceChildren(h(doc, "div", { class: "selfp-fle-props" }, ...kids));
        return;
      }
      if (key.startsWith("v:")) {
        const v = this.d.views.find((x) => x.name === id);
        kids.push(h(doc, "strong", { class: "selfp-fle-name" }, v?.title || id), h(doc, "span", { class: "selfp-fle-quiet" }, `view ${id}`));
        kids.push(action("go", "Go there", () => this.goToView(id)));
        // `set open=`: the page shows this view, and the editor opens on it.
        kids.push(toggle("open", "Open here", this.d.open === id, (on) => void this.commit(E.setOpen(this.text, on ? id : null), on ? "Open on this view" : "Open on all of it", "push", "", true)));
      } else if (key.startsWith("n:")) {
        const n = this.d.nodes.find((x) => x.id === id);
        if (!n) return this.closeStrip();
        kids.push(h(doc, "strong", { class: "selfp-fle-name" }, n.text || n.id));
        kids.push(select("shape", "Shape", SHAPE_CHOICES, shapeWord(n), (v) => void this.commit(E.setShape(this.src, id, v), "Change shape")));
        kids.push(swatches(n.color, (tone) => void this.commit(E.setNodeColor(this.src, id, tone), "Change colour")));
        const others = this.d.nodes.filter((x) => x.id !== id);
        if (others.length) kids.push(select("link", "Link to", [["", "Choose…"], ...others.map((x): [string, string] => [x.id, x.text || x.id])], "", (v) => v && void this.commit(E.addLink(this.src, id, v), "Add link")));
        if (!isPart(n.shape) && (this.d.start !== undefined || this.d.links.some((l) => l.text))) kids.push(toggle("start", "Start here", this.d.start === id, (on) => void this.commit(E.setStart(this.src, on ? id : null), on ? "Set start" : "Clear start")));
        kids.push(tool("group", "Put in a group", "group", () => this.group(), "Group"), tool("make-block", "Make a block of this, to place again", "library", () => this.makeBlock(), "Make a block"));
        const rules = this.keepChips([id]);
        if (rules) kids.push(rules);
      } else {
        const L = this.d.links.find((x) => x.id === id);
        if (!L) return this.closeStrip();
        const name = (nid: string) => this.d.nodes.find((x) => x.id === nid)?.text || nid;
        kids.push(h(doc, "strong", { class: "selfp-fle-name" }, L.text || `${name(L.from)} → ${name(L.to)}`));
        const heads: [string, string][] = ARROWS.map((a): [string, string] => [a, a === "none" ? "None" : a.replace(/^./, (c) => c.toUpperCase())]);
        kids.push(select("from-end", "Start", heads, L.start, (v) => void this.commit(E.setLinkOption(this.src, id, "start", v), "Change link")));
        kids.push(select("to-end", "End", heads, L.end, (v) => void this.commit(E.setLinkOption(this.src, id, "end", v), "Change link")));
        kids.push(swatches(L.color, (tone) => void this.commit(E.setLinkOption(this.src, id, "color", tone), "Change colour")));
        const moving = (L.moving ?? this.d.moving ?? "off") !== "off";
        kids.push(toggle("moving", "Moving", moving, (on) => void this.commit(E.setLinkOption(this.src, id, "moving", on ? "on" : this.d.moving ? "off" : null), "Change link")));
        kids.push(toggle("dashed", "Dashed", L.dash === "dashed", (on) => void this.commit(E.setLinkOption(this.src, id, "dash", on ? "dashed" : null), "Change link")));
        kids.push(action("reverse", "Reverse", () => void this.commit(E.reverseLink(this.src, id), "Reverse link")));
      }
    }
    // Delete is always last, at the right end of the first row, however the rest wraps.
    strip.replaceChildren(h(doc, "div", { class: "selfp-fle-props" }, ...kids), action("delete", "Delete", () => void this.remove()));
    if (focused?.startsWith("flow-prop-") || focused?.startsWith("flow-color-")) (strip.querySelector(`[data-testid="${focused}"]`) as HTMLElement | null)?.focus();
  }

  /**
   * The keep rules written in this diagram that hold any of `ids`, each with a button that
   * takes it away (`flow-keep-N`, N counting the diagram's keep lines from 1). A rule a
   * placement brings from its block is changed in the block. Null when there are none.
   */
  private keepChips(ids: readonly string[]): HTMLElement | null {
    if (this.stateMode) return null;
    const { doc } = this;
    const name = (id: string) => this.d.nodes.find((n) => n.id === id)?.text.replace(/\s*\n\s*/g, " ") || this.d.groups.find((g) => g.id === id)?.text || id;
    const chips = E.writtenKeeps(this.d, this.src)
      .map((k, i) => ({ k, n: i + 1 }))
      .filter(({ k }) => k.ids.some((id) => ids.includes(id)))
      .map(({ k, n }) => {
        const words = keepWords(k, name);
        const line = `keep ${keepPhrase(k)}`;
        const remove = h(doc, "button", { type: "button", class: "selfp-fle-chip-x", "data-testid": `flow-keep-${n}`, "aria-label": `Stop keeping ${words}`, title: `Take away the rule ${line}` }, "×") as HTMLButtonElement;
        remove.addEventListener("click", () => void this.commit(E.removeKeep(this.src, k.line), "Remove keep rule"));
        return h(doc, "span", { class: "selfp-fle-keep", title: line }, h(doc, "span", { class: "selfp-fle-keep-text" }, `Kept: ${words}`), remove);
      });
    return chips.length ? h(doc, "div", { class: "selfp-fle-keeps", role: "group", "aria-label": "Keep rules" }, ...chips) : null;
  }

  /** The strip goes, sliding up so the canvas below it moves rather than jumps. */
  private closeStrip(): void {
    const strip = this.inspector;
    this.inspector = null;
    this.stripFor = "";
    if (!strip) return;
    const win = this.doc.defaultView;
    const still = (() => {
      try {
        return !!win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      } catch {
        return true;
      }
    })();
    if (still || !win) return void strip.remove();
    strip.classList.add("is-closing");
    win.setTimeout(() => strip.remove(), 130);
  }

  /** The text with every selected node and link in `tone` (null: none); links from the bottom up. */
  private colourAll(keys: Sel[], tone: string | null): string {
    let text = this.src;
    const refs = keys
      .filter((k) => k.startsWith("l:"))
      .map((k) => ({ id: k.slice(2), ref: E.linkRef(this.d, k.slice(2)) }))
      .filter((x): x is { id: string; ref: E.LinkRef } => !!x.ref)
      .sort((a, b) => b.ref.line - a.ref.line || b.ref.k - a.ref.k);
    for (const { id } of refs) text = E.setLinkOption(text, id, "color", tone);
    for (const k of keys) if (k.startsWith("n:")) text = E.setNodeColor(text, k.slice(2), tone);
    return text;
  }
}

// ------------------------------------------------------------------ placing and viewing

/** How fast (pixels a frame) the view creeps when a drag is within 32 px of the canvas's edge. */
export function edgeSpeed(r: { left: number; top: number; right: number; bottom: number; width: number } | undefined, e: { clientX: number; clientY: number }): Pt {
  if (!r || !r.width) return { x: 0, y: 0 };
  const zone = 32;
  const max = 9;
  const one = (p: number, lo: number, hi: number) => (p < lo + zone ? -Math.min(1, (lo + zone - p) / zone) * max : p > hi - zone ? Math.min(1, (p - (hi - zone)) / zone) * max : 0);
  return { x: Math.round(one(e.clientX, r.left, r.right) * 10) / 10, y: Math.round(one(e.clientY, r.top, r.bottom) * 10) / 10 };
}

/**
 * The top-left corner nearest `want` (snapped to the grid) where a box of `size` covers none
 * of `taken` with `margin` to spare: rings of grid steps outward, right before left and the
 * same row before rows below, before rows above.
 */
export function freeSpot(want: Pt, size: { w: number; h: number }, taken: readonly Box[], margin = 24, step = GRID): Pt {
  const start = { x: Math.round(want.x / step) * step, y: Math.round(want.y / step) * step };
  const hit = (p: Pt) => taken.some((b) => p.x < b.x + b.w + margin && p.x + size.w + margin > b.x && p.y < b.y + b.h + margin && p.y + size.h + margin > b.y);
  if (!hit(start)) return start;
  for (let r = 1; r <= 120; r++) {
    const ring: [number, number][] = [];
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) if (Math.max(Math.abs(i), Math.abs(j)) === r) ring.push([i, j]);
    ring.sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]) || Number(a[1] < 0) - Number(b[1] < 0) || Number(a[0] < 0) - Number(b[0] < 0) || Math.abs(a[0]) - Math.abs(b[0]));
    for (const [i, j] of ring) {
      const p = { x: start.x + i * step, y: start.y + j * step };
      if (!hit(p)) return p;
    }
  }
  return start;
}

export interface ViewIn {
  /** The canvas's width and height, in pixels. */
  cw: number;
  ch: number;
  /** The drawing's size, in its own units. */
  w: number;
  h: number;
  zoom: number;
  pan: Pt;
  /** The person zoomed or panned by hand: only `focus` is brought into view. */
  manual: boolean;
  /** A box (drawing units from the drawing's corner) that must be in view. */
  focus?: Box | null;
  /** The canvas's height when it is fixed (the full editor fills its space). */
  height?: number;
  /** Where the box to show starts, from the picture's corner (view frames may reach past it). */
  x0?: number;
  y0?: number;
}
/** The canvas's height bounds, and the margin kept round the drawing (as "Fit" keeps). */
export const VIEW = { min: 260, max: 640, margin: 16, room: 24 } as const;

/**
 * The view after a change: unless the person has zoomed or panned by hand, the canvas grows or
 * shrinks to the drawing (between its bounds); then the smallest pan that shows the whole of
 * it, or, when it cannot fit, a zoom out to fit, centred. By hand, only the smallest pan that
 * shows `focus`.
 */
export function viewFor(o: ViewIn): { zoom: number; pan: Pt; height: number } {
  const M = VIEW.margin;
  const clamp = (v: number) => Math.min(VIEW.max, Math.max(VIEW.min, Math.round(v)));
  const into = (b: Box, z: number, pan: Pt, height: number): Pt => {
    const sx = b.x * z + pan.x;
    const sy = b.y * z + pan.y;
    const shift = (s: number, len: number, room: number) => (len > room - 2 * M || s < M ? M - s : s + len > room - M ? room - M - (s + len) : 0);
    return { x: pan.x + shift(sx, b.w * z, o.cw), y: pan.y + shift(sy, b.h * z, height) };
  };
  if (o.manual) {
    const pan = o.focus ? into(o.focus, o.zoom, o.pan, o.ch) : { ...o.pan };
    return { zoom: o.zoom, pan, height: o.ch };
  }
  let zoom = o.zoom;
  let height = o.height ?? clamp(o.h * zoom + 2 * VIEW.room);
  if (o.w * zoom > o.cw - 2 * M || o.h * zoom > height - 2 * M) {
    zoom = Math.min(zoom, (o.cw - 2 * M) / o.w, (height - 2 * M) / o.h);
    height = o.height ?? clamp(o.h * zoom + 2 * VIEW.room);
    return { zoom, pan: { x: (o.cw - o.w * zoom) / 2 - (o.x0 ?? 0) * zoom, y: (height - o.h * zoom) / 2 - (o.y0 ?? 0) * zoom }, height };
  }
  return { zoom, pan: into({ x: o.x0 ?? 0, y: o.y0 ?? 0, w: o.w, h: o.h }, zoom, o.pan, height), height };
}

// ------------------------------------------------------------------ small helpers

/** Where a side's handle is caught: the half-disc outside the box, and 4 in from its edge. */
const HANDLE_HIT = {
  n: "M-14,4V0A14,14 0 0 1 14,0V4Z",
  s: "M-14,-4V0A14,14 0 0 0 14,0V-4Z",
  e: "M-4,-14H0A14,14 0 0 1 0,14H-4Z",
  w: "M4,-14H0A14,14 0 0 0 0,14H4Z",
} as const;

function sides(b: Box): [string, Pt][] {
  return [
    ["n", { x: b.x + b.w / 2, y: b.y }],
    ["e", { x: b.x + b.w, y: b.y + b.h / 2 }],
    ["s", { x: b.x + b.w / 2, y: b.y + b.h }],
    ["w", { x: b.x, y: b.y + b.h / 2 }],
  ];
}
const rectOf = (a: Pt, b: Pt): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });
const midOf = (poly: Pt[]): Pt => {
  const a = poly[Math.floor((poly.length - 1) / 2)] ?? { x: 0, y: 0 };
  const b = poly[Math.ceil((poly.length - 1) / 2)] ?? a;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};
/** What a click on `t` selects: a node, a link (or its label) or a group's frame. */
function selOf(t: Element | null): Sel | null {
  const n = t?.closest?.(".selfp-fl-node");
  if (n) return `n:${n.getAttribute("data-id") ?? ""}`;
  const l = t?.closest?.(".selfp-fl-link, .selfp-fl-link-label");
  if (l) return `l:${l.getAttribute("data-link") ?? ""}`;
  const g = t?.closest?.(".selfp-fl-group");
  if (g) return `g:${g.getAttribute("data-id") ?? ""}`;
  const v = t?.closest?.(".selfp-fle-view");
  if (v) return `v:${v.getAttribute("data-view") ?? ""}`;
  return null;
}
