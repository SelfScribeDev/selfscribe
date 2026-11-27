/**
 * Drawing on a `sketch` block in place (D248). The block is a picture with a Draw button;
 * Draw opens the tools over it (on a phone, over the whole screen): pen, eraser, line, arrow,
 * box, oval, note, words, and a pointer that picks a thing to move, recolour or delete. Every
 * finished stroke is written to the text as one undo step, so the text is always the drawing.
 *
 * A signature (`set mode=signature`) has no tools: the line is signed on directly, and
 * Clear takes the signature away.
 *
 * The page is drawn again after each write. The editor that wrote a text is handed the new
 * element for it (`ahead`), so its tools stay as they were.
 */

import type { EditHost, HydrateContext } from "selfscribe/client";
import { errorCard, h, s } from "./dom.js";
import { boxOf, hits, moved, parseSketch, simplify, sketchText, TONES, WIDTHS, type Pt, type Sketch, type SketchItem, type Tone } from "./sketch-parse.js";
import { drawItem, sketchBodies, sketchSvg } from "./sketch.js";

/** Editors that wrote a text the page has not drawn yet, by that text. */
const ahead = new Map<string, SketchEditor>();
/** Editors with their tools open, to carry over when their block is drawn again. */
const open = new Set<SketchEditor>();

/** The editor behind an element (a page may draw the same element again). */
const editorOf = new WeakMap<Element, SketchEditor>();

const utf8 = (t: string) => new TextEncoder().encode(t).length;
/** A block's text as the editor holds it: `\n` line ends, none at the end. */
const clean = (t: string) => t.replace(/\r\n/g, "\n").replace(/\n+$/, "");
const blocksIn = (root: ParentNode) => Array.from(root.querySelectorAll('[data-self-plugin="sketch"]'));

export type Tool = "select" | "pen" | "eraser" | "line" | "arrow" | "box" | "oval" | "note" | "text";

const TOOLS: [Tool, string, string, string[]][] = [
  ["select", "Pick", "v", ["M4 4l7.07 17 2.51-7.39L21 11.07z"]],
  ["pen", "Pen", "p", ["M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5Z", "m15 5 4 4"]],
  ["eraser", "Rubber", "e", ["m7 21-4.3-4.3a1 1 0 0 1 0-1.4l9.6-9.6a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L13 21", "M22 21H7", "m5 11 9 9"]],
  ["line", "Line", "l", ["M5 19 19 5"]],
  ["arrow", "Arrow", "a", ["M5 19 19 5", "M9 5h10v10"]],
  ["box", "Box", "b", ["M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"]],
  ["oval", "Oval", "o", ["M12 5a9 7 0 1 0 0 14 9 7 0 0 0 0-14Z"]],
  ["note", "Note", "n", ["M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z", "M15 3v4a2 2 0 0 0 2 2h4"]],
  ["text", "Words", "t", ["M4 7V4h16v3", "M9 20h6", "M12 4v16"]],
];
const ICON = {
  undo: ["M9 14 4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"],
  redo: ["m15 14 5-5-5-5", "M20 9H9.5a5.5 5.5 0 0 0 0 11H13"],
  trash: ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"],
  draw: TOOLS[1]?.[3] ?? [],
} as const;

function ic(doc: Document, paths: readonly string[]): SVGElement {
  const svg = s(doc, "svg", { class: "selfp-ske-icon", viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
  for (const d of paths) svg.appendChild(s(doc, "path", { d }));
  return svg;
}

/** Where the block whose text is `body` is in `text` (its `nth` copy); `\r\n` line ends too. */
export function locateSketch(text: string, body: string, nth = 0): { from: number; to: number } | null {
  if (!body.trim()) {
    // An empty block has no text to find: the inside of the nth empty sketch fence.
    const re = /^([`~]{3,})[ \t]*sketch[ \t]*\r?\n([ \t]*\r?\n)*?(?=\1[ \t]*(\r?\n|$))/gm;
    let k = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (k++ === nth) return { from: text.indexOf("\n", m.index) + 1, to: m.index + m[0].length };
    }
    return null;
  }
  for (const b of [body, body.replace(/\r?\n/g, "\r\n")]) {
    let at = -1;
    for (let i = 0; i <= nth; i++) {
      at = text.indexOf(b, at + 1);
      if (at < 0) break;
    }
    if (at >= 0) return { from: at, to: at + b.length };
  }
  return null;
}

/** Now, as a signature's date is written: `2026-11-21 14:05`. */
export function stamp(d = new Date()): string {
  const p = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Draws `element` with an editor behind it, or hands it to the editor that wrote its text. */
export function hydrateSketchEditor(doc: Document, element: Element, src: string, ctx: HydrateContext): void {
  const edits = ctx.edits as EditHost;
  const root = ctx.root ?? doc;
  const index = Math.max(0, blocksIn(root).indexOf(element));
  // The very element this editor drew in, handed over again: its drawing goes back as it is
  // (what the element says now is that drawing, not a text).
  const same = editorOf.get(element);
  if (same) return same.again();
  const mine = ahead.get(clean(src));
  if (mine) return mine.adopt(element, src, index);
  // The same block drawn again for another reason (the host's undo, a typed change): tools
  // open on it a moment ago stay open.
  for (const ed of open) {
    if (ed.element.isConnected || ed.index !== index || ed.root !== root || Date.now() - ed.touched > 15000) continue;
    return ed.adopt(element, src, index);
  }
  for (const ed of [...open]) if (!ed.element.isConnected && Date.now() - ed.touched > 15000) open.delete(ed);
  new SketchEditor(doc, element, src, edits, root, index).show();
}

/** Forgets every editor (for tests). */
export function forgetSketchEditors(): void {
  ahead.clear();
  open.clear();
}

type Drag =
  | { kind: "pen"; pts: Pt[]; el: SVGElement }
  | { kind: "shape"; tool: "line" | "arrow" | "box" | "oval"; from: Pt; to: Pt }
  | { kind: "move"; i: number; from: Pt; dx: number; dy: number }
  | { kind: "erase"; before: string }
  | { kind: "grow"; y: number; h: number };

export class SketchEditor {
  /** The text shown (its own writes included). */
  text: string;
  /** The last text known to be in the file. */
  private accepted: string;
  private sk: Sketch;
  touched = Date.now();
  editing = false;
  tool: Tool = "pen";
  tone: Tone = "ink";
  width: number = WIDTHS[0];
  private sel: number | null = null;
  private drag: Drag | null = null;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private svg: SVGSVGElement | null = null;
  private wrap: HTMLElement | null = null;
  private status: HTMLElement | null = null;
  private input: HTMLTextAreaElement | null = null;
  private writing = false;
  private label = "Draw";

  constructor(
    readonly doc: Document,
    public element: Element,
    src: string,
    private readonly edits: EditHost,
    readonly root: ParentNode,
    public index: number,
  ) {
    this.text = this.accepted = clean(src);
    this.sk = parseSketch(this.text).sketch;
    editorOf.set(element, this);
  }

  /** What this editor drew last (the page may empty the element before drawing it again). */
  private nodes: Node[] = [];

  /** Puts this editor's drawing back in its own element. */
  again(): void {
    this.touched = Date.now();
    if (this.nodes.some((n) => n.parentNode !== this.element)) this.element.replaceChildren(...this.nodes);
    this.refocus();
  }

  /**
   * What had the focus in the tools, while they are on the page. A page drawn again takes the
   * old element away, and the focus with it, without a word: it is given back here.
   */
  private lastFocus: HTMLElement | null = null;
  private refocus(): void {
    const f = this.lastFocus;
    const active = this.doc.activeElement;
    if (!f || !f.isConnected || !this.element.contains(f)) return;
    if (active && active !== this.doc.body && active !== f && !this.element.contains(active)) return;
    f.focus?.();
  }

  /** Takes over `el`, the page's new drawing of `src`. */
  adopt(el: Element, src: string, index: number): void {
    const now = clean(src);
    this.element = el;
    this.index = index;
    this.touched = Date.now();
    editorOf.set(el, this);
    sketchBodies.set(el, src);
    if (ahead.get(now) === this) ahead.delete(now);
    if (now === this.text || now === this.accepted) {
      // One of this editor's own writes drawn: what is on screen moves in as it is.
      if (now === this.text) this.accepted = now;
      el.replaceChildren(...this.nodes);
      this.refocus();
      return;
    }
    // Changed from elsewhere: the text wins.
    this.text = this.accepted = now;
    this.sk = parseSketch(now).sketch;
    this.sel = null;
    this.undoStack = [];
    this.redoStack = [];
    this.show();
  }

  private small(): boolean {
    try {
      return !!this.doc.defaultView?.matchMedia?.("(max-width:620px),(max-height:500px) and (max-width:960px)").matches;
    } catch {
      return false;
    }
  }

  private get signature(): boolean {
    return this.sk.mode === "signature";
  }

  /** Draws the block: the picture with its button, or the tools when they are open. */
  show(): void {
    const { doc } = this;
    const { errors } = parseSketch(this.text);
    this.svg = sketchSvg(doc, this.sk);
    this.status = h(doc, "div", { class: "selfp-ske-status", role: "status", "aria-live": "polite", hidden: true });
    const canvas = h(doc, "div", { class: "selfp-ske-canvas", "data-testid": "sketch-canvas" }, this.svg);
    const kids: (Node | null)[] = [];
    if (this.signature) {
      // Signed on directly; Clear appears once there is something to clear.
      this.svg.classList.add("is-live");
      this.svg.setAttribute("tabindex", "0");
      if (!this.sk.items.length) canvas.appendChild(h(doc, "div", { class: "selfp-ske-hint", "aria-hidden": "true" }, "Sign here"));
      const clear = this.button("clear", "Clear", "Take the signature away", null, "Clear");
      clear.hidden = !this.sk.items.length;
      clear.addEventListener("click", () => {
        this.sk = { ...this.sk, items: [], signed: "" };
        this.commit("Clear signature");
      });
      kids.push(canvas, h(doc, "div", { class: "selfp-ske-under" }, clear), this.status);
      this.wrap = h(doc, "div", { class: "selfp-ske is-signature" }, ...kids);
    } else if (this.editing) {
      const grow = h(doc, "div", { class: "selfp-ske-grow", "data-testid": "sketch-grow", role: "separator", "aria-orientation": "horizontal", "aria-label": "Drag to make the sketch taller or shorter", title: "Drag to make the sketch taller or shorter" });
      grow.addEventListener("pointerdown", (e) => this.growFrom(e as PointerEvent, grow));
      this.svg.classList.add("is-live");
      this.svg.setAttribute("tabindex", "0");
      this.wrap = h(doc, "div", { class: `selfp-ske is-editing${this.small() ? " is-screen" : ""}`, role: "region", "aria-label": "Sketch tools" }, this.buildBar(), this.status, canvas, grow);
      this.wrap.addEventListener("keydown", (e) => this.key(e as KeyboardEvent));
    } else {
      const draw = h(doc, "button", { type: "button", class: "selfp-ske-enter", "data-testid": "sketch-draw", title: "Draw on this sketch (or double-click it)" }, ic(doc, ICON.draw), "Draw");
      draw.addEventListener("click", () => this.enter());
      canvas.addEventListener("dblclick", () => this.enter());
      if (!this.sk.items.length) canvas.appendChild(h(doc, "div", { class: "selfp-ske-hint", "aria-hidden": "true" }, "An empty sketch: press Draw"));
      this.wrap = h(doc, "div", { class: "selfp-ske" }, canvas, draw);
    }
    this.listen();
    const wrap = this.wrap;
    this.lastFocus = null;
    wrap.addEventListener("focusin", (e) => (this.lastFocus = e.target as HTMLElement));
    // A focus that leaves while the tools are on the page was taken away on purpose.
    wrap.addEventListener("focusout", (e) => {
      const to = (e as FocusEvent).relatedTarget as Node | null;
      if (wrap.isConnected && to && !wrap.contains(to)) this.lastFocus = null;
    });
    const bad = errors[0];
    const card = bad ? errorCard(doc, "Sketch", `Line ${bad.line}: ${bad.message}.${errors.length > 1 ? ` There ${errors.length === 2 ? "is 1 more problem" : `are ${errors.length - 1} more problems`} after it.` : ""}`, this.text, bad.line) : null;
    this.nodes = [h(doc, "figure", { class: `selfp-figure selfp-sk${this.signature ? " is-signature" : ""}` }, this.wrap), ...(card ? [card] : [])];
    this.element.replaceChildren(...this.nodes);
    this.paint();
  }

  enter(): void {
    if (this.editing || this.signature) return;
    this.editing = true;
    this.touched = Date.now();
    open.add(this);
    this.show();
    this.svg?.focus();
  }

  leave(): void {
    if (!this.editing) return;
    this.endText(true);
    this.editing = false;
    this.sel = null;
    this.drag = null;
    open.delete(this);
    this.show();
    (this.element.querySelector(".selfp-ske-enter") as HTMLElement | null)?.focus();
  }

  private button(name: string, label: string, tip: string, paths: readonly string[] | null, text?: string): HTMLButtonElement {
    const b = h(this.doc, "button", { type: "button", class: `selfp-ske-tool is-${name}`, "data-testid": `sketch-${name}`, "aria-label": label, title: tip }) as HTMLButtonElement;
    if (paths) b.appendChild(ic(this.doc, paths));
    if (text) b.appendChild(h(this.doc, "span", { class: "selfp-ske-word" }, text));
    return b;
  }

  private buildBar(): HTMLElement {
    const { doc } = this;
    const done = this.button("done", "Done", "Stop drawing (Escape)", null, "Done");
    done.addEventListener("click", () => this.leave());
    const undo = this.button("undo", "Undo", "Undo (Ctrl+Z)", ICON.undo);
    const redo = this.button("redo", "Redo", "Redo (Ctrl+Shift+Z)", ICON.redo);
    undo.disabled = !this.undoStack.length;
    redo.disabled = !this.redoStack.length;
    undo.addEventListener("click", () => this.undo());
    redo.addEventListener("click", () => this.redo());
    const del = this.button("delete", this.sel === null ? "Clear the sketch" : "Delete what is picked", this.sel === null ? "Take everything off the sketch" : "Delete what is picked (Delete)", ICON.trash);
    del.disabled = !this.sk.items.length;
    del.addEventListener("click", () => this.remove());
    const top = h(doc, "div", { class: "selfp-ske-top" }, done, undo, redo, del);
    const tools = h(doc, "div", { class: "selfp-ske-group", role: "group", "aria-label": "Tools" });
    for (const [tool, label, k, paths] of TOOLS) {
      const b = this.button(`tool-${tool}`, label, `${label} (${k.toUpperCase()})`, paths, label);
      b.setAttribute("aria-pressed", String(this.tool === tool));
      b.addEventListener("click", () => this.setTool(tool));
      tools.appendChild(b);
    }
    const tones = h(doc, "div", { class: "selfp-ske-group is-tones", role: "group", "aria-label": "Colour" });
    for (const tone of TONES) {
      const b = h(doc, "button", { type: "button", class: `selfp-ske-swatch selfp-sk-${tone}`, "data-testid": `sketch-tone-${tone}`, "aria-label": tone === "ink" ? "The page's ink" : tone.replace(/^./, (c) => c.toUpperCase()), title: tone === "ink" ? "The page's ink" : tone, "aria-pressed": String(this.tone === tone) });
      b.addEventListener("click", () => this.setTone(tone));
      tones.appendChild(b);
    }
    const widths = h(doc, "div", { class: "selfp-ske-group is-widths", role: "group", "aria-label": "Thickness" });
    WIDTHS.forEach((w, k) => {
      const name = ["Thin", "Medium", "Thick"][k] ?? String(w);
      const b = h(doc, "button", { type: "button", class: "selfp-ske-width", "data-testid": `sketch-width-${w}`, "aria-label": name, title: name, "aria-pressed": String(this.width === w) }, h(doc, "span", { style: `height:${w + 1}px` }));
      b.addEventListener("click", () => this.setWidth(w));
      widths.appendChild(b);
    });
    const reel = h(doc, "div", { class: "selfp-ske-reel" }, tools, tones, widths);
    return h(doc, "div", { class: "selfp-ske-bar", role: "toolbar", "aria-label": "Sketch" }, top, reel);
  }

  private refreshBar(): void {
    const bar = this.wrap?.querySelector(".selfp-ske-bar");
    if (!bar || !this.editing) return;
    const focused = (this.doc.activeElement as Element | null)?.getAttribute?.("data-testid");
    bar.replaceWith(this.buildBar());
    if (focused) (this.wrap?.querySelector(`[data-testid="${focused}"]`) as HTMLElement | null)?.focus();
  }

  setTool(tool: Tool): void {
    this.endText(true);
    this.tool = tool;
    if (tool !== "select") this.sel = null;
    this.refreshBar();
    this.paint();
  }

  /** A colour: for what is picked, and for what is drawn next. */
  setTone(tone: Tone): void {
    this.tone = tone;
    const it = this.sel === null ? undefined : this.sk.items[this.sel];
    if (it && it.tone !== tone) {
      this.replace(this.sel as number, { ...it, tone });
      return this.commit("Change colour");
    }
    this.refreshBar();
  }

  setWidth(width: number): void {
    this.width = width;
    const it = this.sel === null ? undefined : this.sk.items[this.sel];
    if (it && "width" in it && it.width !== width) {
      this.replace(this.sel as number, { ...it, width });
      return this.commit("Change thickness");
    }
    this.refreshBar();
  }

  private replace(i: number, it: SketchItem): void {
    this.sk = { ...this.sk, items: this.sk.items.map((x, k) => (k === i ? it : x)) };
  }

  // ---------------------------------------------------------------- writing

  /** Makes the sketch as it is now the text: drawn at once, then written as one undo step. */
  private commit(label: string, history: "push" | "undo" | "redo" = "push"): void {
    const next = sketchText(this.sk);
    if (next === this.text) return this.paint();
    if (history === "push") {
      this.undoStack.push(this.text);
      this.redoStack = [];
    }
    this.text = next;
    this.label = label;
    this.touched = Date.now();
    if (this.signature) this.show();
    else {
      this.refreshBar();
      this.paint();
    }
    void this.flush();
  }

  /** Writes what is shown, one write at a time; strokes drawn meanwhile go in the next one. */
  private async flush(): Promise<void> {
    if (this.writing) return;
    this.writing = true;
    try {
      while (this.text !== this.accepted) {
        const want = this.text;
        const before = this.accepted;
        ahead.set(want, this);
        const ok = await this.write(before, want, this.label).catch(() => false);
        if (!ok) {
          ahead.delete(want);
          // Refused (the text changed since, or the document is read-only): back to the file's.
          if (this.accepted === before) {
            this.text = this.accepted;
            this.sk = parseSketch(this.text).sketch;
            this.undoStack = [];
            this.redoStack = [];
            this.sel = null;
            this.show();
            this.say("Not saved: the text changed since this was drawn. Draw it again.", true);
          }
          return;
        }
        if (this.accepted === before) this.accepted = want;
      }
    } finally {
      this.writing = false;
    }
  }

  private async write(before: string, next: string, label: string): Promise<boolean> {
    const file = await this.edits.read(this.element, null);
    if (file === null) return false;
    const twins = blocksIn(this.root).filter((e) => e === this.element || clean(sketchBodies.get(e) ?? "") === before);
    const nth = Math.max(0, twins.indexOf(this.element));
    const block = locateSketch(file, before, nth);
    if (!block) return false;
    const was = file.slice(block.from, block.to);
    const crlf = file.includes("\r\n");
    let want = crlf ? next.replace(/\n/g, "\r\n") : next;
    // Text written into an empty fence needs its own line end before the closing fence.
    if (!before.trim() && want) want += crlf ? "\r\n" : "\n";
    const from = utf8(file.slice(0, block.from));
    const to = utf8(file.slice(0, block.to));
    return this.edits.propose(this.element, { file: null, within: [from, to], changes: [{ from, to, insert: want, expect: was }], label });
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (prev === undefined) return;
    this.redoStack.push(this.text);
    this.sk = parseSketch(prev).sketch;
    this.sel = null;
    this.commit("Undo sketch", "undo");
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (next === undefined) return;
    this.undoStack.push(this.text);
    this.sk = parseSketch(next).sketch;
    this.sel = null;
    this.commit("Redo sketch", "redo");
  }

  /** Deletes what is picked; with nothing picked, everything. */
  remove(): void {
    if (this.sel !== null) {
      const i = this.sel;
      this.sk = { ...this.sk, items: this.sk.items.filter((_, k) => k !== i) };
      this.sel = null;
      return this.commit("Delete from sketch");
    }
    if (!this.sk.items.length) return;
    this.sk = { ...this.sk, items: [] };
    this.commit("Clear sketch");
    this.say("Cleared. Undo brings it back.");
  }

  private sayTimer: ReturnType<typeof setTimeout> | undefined;
  private say(msg: string, error = false): void {
    const st = this.status;
    if (!st) return;
    clearTimeout(this.sayTimer);
    st.textContent = msg;
    st.hidden = false;
    st.classList.toggle("is-error", error);
    if (!error) this.sayTimer = setTimeout(() => (st.hidden = true), 4000);
  }

  // ---------------------------------------------------------------- drawing

  /** Draws the things again, with what is picked framed. */
  private paint(): void {
    const svg = this.svg;
    if (!svg) return;
    svg.setAttribute("viewBox", `0 0 ${this.sk.w} ${this.sk.h}`);
    svg.setAttribute("width", String(this.sk.w));
    svg.setAttribute("height", String(this.sk.h));
    const items = svg.querySelector(".selfp-sk-items");
    if (!items) return;
    items.replaceChildren(...this.sk.items.map((it, i) => drawItem(this.doc, it, i)));
    svg.querySelector(".selfp-ske-frame")?.remove();
    svg.setAttribute("data-tool", this.editing ? this.tool : this.signature ? "pen" : "");
    const it = this.sel === null ? undefined : this.sk.items[this.sel];
    if (it) {
      const b = boxOf(it);
      svg.appendChild(s(this.doc, "rect", { class: "selfp-ske-frame", x: b.x - 6, y: b.y - 6, width: b.w + 12, height: b.h + 12, rx: 4 }));
    }
  }

  /** A pointer's place on the sketch, in its own units. */
  private point(e: { clientX: number; clientY: number }): Pt {
    const r = this.svg?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return { x: 0, y: 0 };
    return { x: ((e.clientX - r.left) * this.sk.w) / r.width, y: ((e.clientY - r.top) * this.sk.h) / r.height };
  }

  private at(p: Pt): number | null {
    for (let i = this.sk.items.length - 1; i >= 0; i--) if (hits(this.sk.items[i] as SketchItem, p)) return i;
    return null;
  }

  private listen(): void {
    const svg = this.svg;
    if (!svg || (!this.editing && !this.signature)) return;
    svg.addEventListener("pointerdown", (e) => this.down(e as PointerEvent));
    svg.addEventListener("pointermove", (e) => this.move(e as PointerEvent));
    svg.addEventListener("pointerup", (e) => this.up(e as PointerEvent, false));
    svg.addEventListener("pointercancel", (e) => this.up(e as PointerEvent, true));
    svg.addEventListener("dblclick", (e) => {
      if (!this.editing) return;
      e.stopPropagation();
      const i = this.at(this.point(e as MouseEvent));
      const it = i === null ? undefined : this.sk.items[i];
      if (i !== null && it && (it.kind === "note" || it.kind === "text" || it.kind === "box" || it.kind === "oval")) this.editText(i);
    });
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0 || this.drag) return;
    this.endText(true);
    const svg = this.svg as SVGSVGElement;
    const p = this.point(e);
    const tool: Tool = this.signature ? "pen" : this.tool;
    e.preventDefault();
    this.touched = Date.now();
    try {
      svg.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    if (tool === "pen") {
      const tone: Tone = this.signature ? "ink" : this.tone;
      const el = drawItem(this.doc, { kind: "pen", pts: [p], tone, width: this.signature ? 3 : this.width }, -1);
      svg.querySelector(".selfp-sk-items")?.appendChild(el);
      this.drag = { kind: "pen", pts: [p], el };
      this.wrap?.querySelector(".selfp-ske-hint")?.remove();
    } else if (tool === "eraser") {
      this.drag = { kind: "erase", before: this.text };
      this.erase(p);
    } else if (tool === "line" || tool === "arrow" || tool === "box" || tool === "oval") {
      this.drag = { kind: "shape", tool, from: p, to: p };
    } else if (tool === "note" || tool === "text") {
      this.newText(tool, p);
    } else {
      const i = this.at(p);
      this.sel = i;
      if (i !== null) this.drag = { kind: "move", i, from: p, dx: 0, dy: 0 };
      this.refreshBar();
      this.paint();
    }
  }

  private move(e: PointerEvent): void {
    const dr = this.drag;
    if (!dr) return;
    const p = this.point(e);
    if (dr.kind === "pen") {
      // Every place the pointer was, not only where it was when the page looked.
      const all = (e as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] }).getCoalescedEvents?.() ?? [];
      for (const c of all.length ? all : [e]) dr.pts.push(this.point(c));
      const path = dr.el.querySelector("path");
      path?.setAttribute("d", `M${dr.pts.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join("L")}`);
    } else if (dr.kind === "erase") this.erase(p);
    else if (dr.kind === "shape") {
      dr.to = p;
      this.preview(this.shaped(dr));
    } else if (dr.kind === "move") {
      dr.dx = p.x - dr.from.x;
      dr.dy = p.y - dr.from.y;
      const g = this.svg?.querySelector(`.selfp-sk-item[data-i="${dr.i}"]`);
      g?.setAttribute("transform", `translate(${dr.dx.toFixed(1)} ${dr.dy.toFixed(1)})`);
      this.svg?.querySelector(".selfp-ske-frame")?.setAttribute("transform", `translate(${dr.dx.toFixed(1)} ${dr.dy.toFixed(1)})`);
    }
  }

  private up(e: PointerEvent, cancelled: boolean): void {
    const dr = this.drag;
    if (!dr || dr.kind === "grow") return;
    this.drag = null;
    try {
      this.svg?.releasePointerCapture?.(e.pointerId);
    } catch {
      // Not held.
    }
    this.svg?.querySelector(".selfp-ske-preview")?.remove();
    if (dr.kind === "pen") {
      dr.el.remove();
      if (cancelled) return this.paint();
      const pts = simplify(dr.pts.map((p) => this.inside(p)));
      const sig = this.signature;
      this.sk = { ...this.sk, items: [...this.sk.items, { kind: "pen", pts, tone: sig ? "ink" : this.tone, width: sig ? 3 : this.width }], ...(sig && !this.sk.signed ? { signed: stamp() } : {}) };
      return this.commit(sig ? "Sign" : "Draw");
    }
    if (dr.kind === "erase") {
      if (cancelled) {
        this.sk = parseSketch(dr.before).sketch;
        return this.paint();
      }
      return this.commit("Rub out");
    }
    if (dr.kind === "shape") {
      const it = cancelled ? null : this.shaped(dr);
      if (!it) return this.paint();
      this.sk = { ...this.sk, items: [...this.sk.items, it] };
      return this.commit(`Draw ${dr.tool === "oval" ? "an oval" : dr.tool === "arrow" ? "an arrow" : `a ${dr.tool}`}`);
    }
    if (dr.kind === "move") {
      const it = this.sk.items[dr.i];
      if (cancelled || !it || Math.hypot(dr.dx, dr.dy) < 2) return this.paint();
      this.replace(dr.i, moved(it, dr.dx, dr.dy));
      return this.commit("Move");
    }
  }

  /** A place kept on the sketch. */
  private inside(p: Pt): Pt {
    return { x: Math.min(this.sk.w, Math.max(0, p.x)), y: Math.min(this.sk.h, Math.max(0, p.y)) };
  }

  /** The thing a drag of a shape tool makes; null while it is too small to mean anything. */
  private shaped(dr: Extract<Drag, { kind: "shape" }>): SketchItem | null {
    const a = this.inside(dr.from);
    const b = this.inside(dr.to);
    const r = (p: Pt): Pt => ({ x: Math.round(p.x), y: Math.round(p.y) });
    if (dr.tool === "line" || dr.tool === "arrow") return Math.hypot(b.x - a.x, b.y - a.y) < 4 ? null : { kind: dr.tool, a: r(a), b: r(b), tone: this.tone, width: this.width };
    const w = Math.abs(b.x - a.x);
    const hh = Math.abs(b.y - a.y);
    if (w < 6 || hh < 6) return null;
    return { kind: dr.tool, at: r({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }), w: Math.round(w), h: Math.round(hh), text: "", tone: this.tone, width: this.width };
  }

  private preview(it: SketchItem | null): void {
    this.svg?.querySelector(".selfp-ske-preview")?.remove();
    if (!it || !this.svg) return;
    const g = drawItem(this.doc, it, -1);
    g.classList.add("selfp-ske-preview");
    this.svg.appendChild(g);
  }

  private erase(p: Pt): void {
    const i = this.at(p);
    if (i === null) return;
    this.sk = { ...this.sk, items: this.sk.items.filter((_, k) => k !== i) };
    this.paint();
  }

  /** Dragging the bar under the sketch makes it taller or shorter. */
  private growFrom(e: PointerEvent, bar: HTMLElement): void {
    const r = this.svg?.getBoundingClientRect();
    if (!r || !r.height) return;
    e.preventDefault();
    const scale = this.sk.h / r.height;
    const start = { y: e.clientY, h: this.sk.h };
    this.drag = { kind: "grow", y: e.clientY, h: this.sk.h };
    try {
      bar.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer that is already gone.
    }
    const move = (m: Event): void => {
      const hh = Math.round((start.h + ((m as PointerEvent).clientY - start.y) * scale) / 10) * 10;
      this.sk = { ...this.sk, h: Math.min(4000, Math.max(80, hh)), sized: true };
      this.paint();
    };
    const up = (): void => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", up);
      this.drag = null;
      this.commit("Resize sketch");
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", up);
  }

  // ---------------------------------------------------------------- words

  private endText: (keep: boolean) => void = () => undefined;

  private newText(kind: "note" | "text", p: Pt): void {
    const q = this.inside(p);
    const it: SketchItem = kind === "note" ? { kind, at: { x: Math.round(q.x), y: Math.round(q.y) }, text: "", tone: this.tone === "ink" ? "yellow" : this.tone } : { kind, at: { x: Math.round(q.x), y: Math.round(q.y) }, text: "", tone: this.tone };
    this.typeInto(it, null);
  }

  private editText(i: number): void {
    const it = this.sk.items[i];
    if (it) this.typeInto(it, i);
  }

  /** A field over the sketch for a thing's words: Enter keeps them, Escape does not. */
  private typeInto(it: SketchItem, i: number | null): void {
    this.endText(true);
    const svg = this.svg;
    const canvas = svg?.parentElement;
    const r = svg?.getBoundingClientRect();
    const c = canvas?.getBoundingClientRect();
    if (!svg || !canvas || !r || !c || !("text" in it)) return;
    const b = boxOf(it);
    const k = r.width / this.sk.w || 1;
    const many = it.kind === "note";
    const input = h(this.doc, "textarea", { class: "selfp-ske-text", rows: many ? 3 : 1, "data-testid": "sketch-text", "aria-label": many ? "The note's words" : "Words", placeholder: many ? "A note" : "Words" }) as HTMLTextAreaElement;
    input.value = it.text;
    input.style.left = `${Math.max(0, r.left - c.left + b.x * k)}px`;
    input.style.top = `${Math.max(0, r.top - c.top + b.y * k)}px`;
    input.style.width = `${Math.max(140, Math.min(c.width - 8, (it.kind === "text" ? 220 : b.w) * k))}px`;
    let done = false;
    this.endText = (keep: boolean): void => {
      if (done) return;
      done = true;
      this.endText = () => undefined;
      const words = input.value.replace(/\s+$/, "");
      input.remove();
      this.input = null;
      if (!keep || words === it.text) return void this.svg?.focus();
      if (i === null) {
        if (!words) return;
        this.sk = { ...this.sk, items: [...this.sk.items, { ...it, text: words } as SketchItem] };
      } else if (!words && (it.kind === "note" || it.kind === "text")) this.sk = { ...this.sk, items: this.sk.items.filter((_, n) => n !== i) };
      else this.replace(i, { ...it, text: words } as SketchItem);
      this.commit(i === null ? (many ? "Add a note" : "Add words") : "Change words");
      this.svg?.focus();
    };
    input.addEventListener("keydown", (e) => {
      const ke = e as KeyboardEvent;
      ke.stopPropagation();
      if (ke.key === "Escape") {
        ke.preventDefault();
        this.endText(false);
      } else if (ke.key === "Enter" && !ke.shiftKey) {
        ke.preventDefault();
        this.endText(true);
      }
    });
    input.addEventListener("blur", () => this.endText(true));
    for (const type of ["pointerdown", "dblclick"]) input.addEventListener(type, (e) => e.stopPropagation());
    canvas.appendChild(input);
    this.input = input;
    input.focus();
    input.select();
  }

  // ---------------------------------------------------------------- keys

  private key(e: KeyboardEvent): void {
    if (this.input) return;
    const t = e.target as Element | null;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (this.drag) {
        this.drag = null;
        this.svg?.querySelector(".selfp-ske-preview")?.remove();
        return this.paint();
      }
      if (this.sel !== null) {
        this.sel = null;
        this.refreshBar();
        return this.paint();
      }
      return this.leave();
    }
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.stopPropagation();
      return e.shiftKey ? this.redo() : this.undo();
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      e.stopPropagation();
      return this.redo();
    }
    if (mod || e.altKey || t?.closest?.("button")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && this.sel !== null) {
      e.preventDefault();
      return this.remove();
    }
    if (e.key === "Enter" && this.sel !== null) {
      e.preventDefault();
      return this.editText(this.sel);
    }
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    const it = this.sel === null ? undefined : this.sk.items[this.sel];
    if (dir && it) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      this.replace(this.sel as number, moved(it, (dir[0] ?? 0) * step, (dir[1] ?? 0) * step));
      return this.commit("Move");
    }
    const tool = TOOLS.find(([, , k]) => k === e.key.toLowerCase());
    if (tool) {
      e.preventDefault();
      this.setTool(tool[0]);
    }
  }
}
