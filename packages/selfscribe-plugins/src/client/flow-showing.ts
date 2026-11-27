/**
 * `flow`: a block that shows another diagram, or a window of it, instead of a body of its own:
 *
 *   from orders.flow                    the whole diagram in a file of the folder
 *   from orders.flow view checkout      the window `view checkout …` names in it
 *   from orders view checkout           a diagram on the same page, named `diagram orders`
 *
 * `set` lines under the `from` line change only this showing. The picture is cropped to the
 * view and fits the page column; moving links, steps, switches and the machine work in it. It
 * draws again when the file changes, and "Open" takes the reader to the diagram itself.
 */

import type { EditHost } from "selfscribe/client";
import type { PluginHost } from "../types.js";
import { errorCard, h } from "./dom.js";
import { parseFlow, type FlowDiagram, type ParseOptions } from "./flow-parse.js";
import { layoutFlow } from "./flow-layout.js";
import { drawReading, loadLibrary } from "./flow.js";
import { bodies, editBlock } from "./flow-editor.js";
import { keeperFor } from "./flow-keep.js";

/** What the flow plugin uses of the host; every part is optional. */
export interface FlowHost extends Pick<PluginHost, "openDocument" | "onDocumentChange"> {
  /** A file of the folder, `path` relative to the document `element` is in; null when it is not there. */
  readFile?(element: Element, path: string): Promise<{ key: string; text: string } | null>;
}

/** Where `at X,Y` puts things in the drawing: the layout's shift (0 when nothing is placed by hand). */
export function atOffset(d: FlowDiagram): { x: number; y: number } {
  const pinned = d.nodes.find((n) => n.x !== undefined && n.y !== undefined);
  if (!pinned) return { x: 0, y: 0 };
  const b = layoutFlow(d).nodes.get(pinned.id);
  return b ? { x: b.x - (pinned.x ?? 0), y: b.y - (pinned.y ?? 0) } : { x: 0, y: 0 };
}

/** The named diagrams among the flow blocks of `root`, other than `self`: name to its text and element. */
export function namedDiagrams(root: ParentNode, self: Element | null): Map<string, { text: string; el: Element }> {
  const out = new Map<string, { text: string; el: Element }>();
  for (const el of Array.from(root.querySelectorAll('[data-self-plugin="flow"]'))) {
    if (el === self) continue;
    const text = bodies.get(el) ?? el.textContent ?? "";
    const name = parseFlow(text).diagram.name;
    if (name && !out.has(name)) out.set(name, { text, el });
  }
  return out;
}

/** The flow blocks of a whole document's text: what is between a ```` ```flow ```` fence and its close. */
export function flowBlocksIn(text: string): string[] {
  const out: string[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([`~]{3,})[ \t]*flow\b[^`~]*$/.exec(lines[i] ?? "");
    if (!m) continue;
    const fence = m[1] ?? "```";
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const l = lines[j] ?? "";
      if (l.startsWith(fence[0] ?? "`") && /^([`~]{3,})[ \t]*$/.test(l) && l.trim().length >= fence.length) break;
      body.push(l);
    }
    out.push(body.join("\n"));
    i = j;
  }
  return out;
}

/**
 * The text of the diagram named `name`: from the flow blocks drawn under `root` (or anywhere in
 * the page), else from the document's text when the host can read it, since a page may draw
 * only the blocks near the screen and a hidden diagram is never drawn. Null when there is none;
 * `names` then lists the names that were found.
 */
export async function findNamed(name: string, root: ParentNode, self: Element, read?: () => Promise<string | null>): Promise<{ text: string; el: Element | null } | { names: string[] }> {
  const doc = self.ownerDocument;
  const near = namedDiagrams(root, self);
  const hit = near.get(name) ?? (root !== doc ? namedDiagrams(doc, self).get(name) : undefined);
  if (hit) return hit;
  const names = new Set([...near.keys(), ...namedDiagrams(doc, self).keys()]);
  const whole = read ? await read().catch(() => null) : null;
  if (whole) {
    for (const body of flowBlocksIn(whole)) {
      const n = parseFlow(body).diagram.name;
      if (n === name) return { text: body, el: null };
      if (n) names.add(n);
    }
  }
  return { names: [...names] };
}

const list = (names: string[]) => (names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Draws the showing `src` (a `from` block) into `element`. */
export function showing(doc: Document, element: Element, src: string, host: FlowHost, root: ParentNode, still: boolean, edits?: EditHost): void {
  const me = parseFlow(src).diagram;
  const s = me.source;
  if (!s) return;
  // This block's own settings, after the diagram's, so they win.
  const own = src
    .split(/\r?\n/)
    .filter((l) => /^\s*(set|direction)\b/.test(l))
    .join("\n");
  const where = s.file ?? s.name ?? "";
  const fail = (msg: string): void => {
    element.replaceChildren(errorCard(doc, "Flow diagram", `Line ${s.line}: ${msg}`, src, s.line));
  };
  let key: string | null = null;
  let stop: (() => void) | null = null;
  let turn = 0;

  const draw = async (): Promise<void> => {
    const mine = ++turn;
    // A quiet stand-in, as tall as what was there, while the file is read.
    const tall = (element as HTMLElement).offsetHeight || 240;
    if (!element.querySelector(".selfp-fl-showing")) element.replaceChildren(h(doc, "div", { class: "selfp-fl-showing-wait", role: "status", "aria-label": `Loading the diagram from ${where}`, style: `height:${tall}px` }));
    let text: string | null = null;
    let source: Element | null = null;
    if (s.file) {
      if (!host.readFile) return fail(`this page cannot read ${s.file}: diagrams from other files show in the app.`);
      const got = await host.readFile(element, s.file).catch(() => null);
      if (mine !== turn) return;
      if (!got) return fail(`there is no file called "${s.file}" next to this document.`);
      key = got.key;
      text = got.text;
    } else {
      const found = await findNamed(s.name ?? "", root, element, edits ? () => edits.read(element, null) : undefined);
      if (mine !== turn) return;
      if ("names" in found) {
        const names = found.names;
        return fail(`there is no diagram called "${s.name}" on this page. ${names.length ? `The diagrams with names here are ${list(names)}.` : 'Give a diagram a name with a first line like diagram orders "Orders".'}`);
      }
      text = found.text;
      source = found.el;
    }
    const from = parseFlow(text).diagram;
    if (from.source) return fail(`${where} shows another diagram itself; show that one instead.`);
    const v = s.view ? from.views.find((x) => x.name === s.view) : undefined;
    if (s.view && !v) {
      const names = from.views.map((x) => x.name);
      return fail(`${where} has no view called "${s.view}". ${names.length ? `Its views are ${list(names)}.` : "It has no views yet: add one in its editor with Add view."}`);
    }
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const whole = [text, "set hidden=off", ...(v?.start ? [`set start=${v.start}`] : []), ...(v?.state ? [`set state=${v.state}`] : []), own].filter((t) => t !== "").join(eol);
    // The blocks it imports, read next to the file it is in.
    let lib: ParseOptions = {};
    if (from.imports.length) {
      const dir = s.file && s.file.includes("/") ? s.file.slice(0, s.file.lastIndexOf("/") + 1) : "";
      lib = await loadLibrary(element, from.imports.map((im) => ({ file: im.file, path: dir + im.file })), host);
      if (mine !== turn) return;
    }
    // Kept in the document (`set keep=`): every showing reads the same rows, so they agree.
    const keep = parseFlow(whole, lib).diagram.keep;
    if (keep && edits && !still) {
      await keeperFor(edits, keep, element).ready(element);
      if (mine !== turn) return;
    }
    const holder = h(doc, "div", { class: "selfp-fl-showing-pic" });
    const figure = drawReading(doc, holder, whole, still, { lib, ...(v ? { open: null } : {}), ...(v?.step !== undefined ? { step: v.step } : {}), ...(edits && !still ? { keep: { edits, at: element } } : {}) });
    const svg = holder.querySelector("svg.selfp-fl-svg");
    if (v && svg) {
      // The window: the view's rectangle, drawn as wide as the column at its own proportions.
      const off = atOffset(parseFlow(whole, lib).diagram);
      svg.setAttribute("viewBox", `${v.x + off.x} ${v.y + off.y} ${v.w} ${v.h}`);
      svg.setAttribute("width", String(v.w));
      svg.setAttribute("height", String(v.h));
      svg.classList.add("is-cropped");
      svg.setAttribute("aria-label", v.title || `${from.title || where}: ${v.name}`);
    }
    const wrap = h(doc, "div", { class: "selfp-fl-showing", "data-from": where }, holder);
    if (figure && !still && (host.openDocument || source)) {
      const open = h(doc, "button", { type: "button", class: "selfp-fle-enter selfp-fl-open", "data-testid": "flow-open", "aria-label": `Open the diagram ${where}`, title: `Open ${where} to change it (this block only shows it, so it has nothing of its own to edit)` }, "Open");
      open.addEventListener("click", () => {
        if (source) {
          (source as HTMLElement).scrollIntoView?.({ block: "center", behavior: "smooth" });
          editBlock(source);
        } else if (key) host.openDocument?.(key, "");
      });
      figure.classList.add("selfp-fle-host");
      figure.appendChild(open);
    }
    element.replaceChildren(wrap);
  };

  if (s.file && host.onDocumentChange && !still) {
    stop = host.onDocumentChange((k) => {
      if (!element.isConnected) {
        stop?.();
        return;
      }
      if (k === key) void draw();
    });
  }
  void draw();
}
