/**
 * `layers`: a stack, top to bottom, one layer a line: its name, what lives in it, and a note.
 *
 *   ```layers
 *   # How a page reaches you
 *   Application | HTTP, DNS, TLS | what programs say to each other
 *   Transport | TCP, UDP | getting it there whole
 *   > Internet | IP | finding the machine
 *   Link | Ethernet, Wi-Fi | the next hop
 *   ```
 *
 * Each line is `Name | things, in, it | note`; the things are drawn as small tags. `>` before
 * a name lights that layer. A line that says `pyramid` draws the stack narrowing to its top
 * (a testing pyramid, a hierarchy of needs). A `# Title` line first is a caption.
 *
 * A line that is a name and a colon alone (`Laptop:`) starts a stack of its own, drawn beside the
 * one before, bottoms level. A line `path Request: Application > Transport > Link` draws a
 * journey through the layers named, with an arrowhead at each. With stacks side by side the path
 * goes down one and, where it turns upward or names the same layer twice (`Link > Link`), crosses
 * to the next and goes up it. It starts in the first stack, or in the one its first layer names
 * (`path Reply: Server Application > …`), and then crosses away from it.
 *
 * Without the plugin the block is its own text, which already reads as a list from the top.
 */

import type { ClientPlugin } from "selfscribe/client";
import { ensureBlockStyle } from "./block-style.js";
import { h, prepare, sourceOf } from "./dom.js";
import { CSS } from "./layers.css.js";
import { cellsOf, linesOf, titleOf, tone } from "./tones.js";

export interface Layer {
  name: string;
  items: string[];
  note: string;
  lit: boolean;
  line: number;
  /** Which stack it is in (0 when there is one). */
  stack: number;
}

/** A stretch of a path in one stack, going one way. Rows count from the top of the tallest stack. */
export interface PathLeg {
  stack: number;
  from: number;
  to: number;
  /** The rows of the layers it names, in order. */
  stops: number[];
}

export interface LayerPath {
  name: string;
  steps: string[];
  legs: PathLeg[];
  line: number;
}

export interface Layers {
  title: string;
  pyramid: boolean;
  rows: Layer[];
  /** The stacks' names; one unnamed stack when no `Name:` line is written. */
  stacks: string[];
  paths: LayerPath[];
  problems: { line: number; message: string }[];
}

const low = (x: string) => x.trim().toLowerCase();

export function parseLayers(source: string): Layers {
  const out: Layers = { title: "", pyramid: false, rows: [], stacks: [""], paths: [], problems: [] };
  const said: { name: string; steps: string[]; line: number }[] = [];
  const headed = [0];
  for (const { text, line } of linesOf(source)) {
    const t = text.trim();
    if (out.rows.length === 0) {
      const title = titleOf(t);
      if (title !== null && !out.title) {
        out.title = title;
        continue;
      }
      if (/^pyramid$/i.test(t)) {
        out.pyramid = true;
        continue;
      }
    }
    const path = /^path\b\s*(.*)$/i.exec(t);
    if (path && /->|→|>/.test(path[1] ?? "")) {
      if (out.pyramid) out.problems.push({ line, message: "a path is drawn through a stack, not a pyramid: take out the line pyramid" });
      const body = (path[1] ?? "").replace(/^:\s*/, "");
      const named = /^([^>→:-][^>→:]*?)\s*:\s*(.*)$/.exec(body);
      const steps = (named ? (named[2] ?? "") : body).split(/\s*(?:->|→|>)\s*/).filter(Boolean);
      if (!out.pyramid) said.push({ name: named ? (named[1] ?? "").trim() : "", steps, line });
      continue;
    }
    const head = /^([^|>#\s:][^|:]*?)\s*:$/.exec(t);
    if (head) {
      const name = (head[1] ?? "").trim();
      if (out.pyramid) out.problems.push({ line, message: `a pyramid is one stack, so "${name}:" starts nothing: take it out, or the line pyramid` });
      else {
        // The first name before any layer names the one stack there is so far.
        const first = out.stacks.length === 1 && !out.stacks[0] && out.rows.length === 0;
        if (!first) out.stacks.push("");
        out.stacks[out.stacks.length - 1] = name;
        headed[out.stacks.length - 1] = line;
      }
      continue;
    }
    const lit = /^>\s+/.test(t);
    const [name = "", items = "", ...note] = cellsOf(lit ? t.replace(/^>\s+/, "") : t);
    if (!name) continue;
    out.rows.push({ name, items: items.split(/\s*,\s*/).filter(Boolean), note: note.join(" | "), lit, line, stack: out.stacks.length - 1 });
  }
  // A stack with nothing under it is said, and left out.
  const keep = out.stacks.map((_, k) => out.rows.some((r) => r.stack === k));
  out.stacks.forEach((name, k) => {
    if (!keep[k] && (name || out.stacks.length > 1)) out.problems.push({ line: headed[k] ?? 0, message:`"${name}:" has no layers under it: write them one a line below it` });
  });
  const renumber = out.stacks.map((_, k) => keep.slice(0, k).filter(Boolean).length);
  for (const r of out.rows) r.stack = renumber[r.stack] ?? 0;
  out.stacks = out.stacks.filter((_, k) => keep[k]);
  if (out.stacks.length === 0) out.stacks = [""];
  out.paths = said.map((p) => walk(out, p)).filter((p): p is LayerPath => p !== null);
  return out;
}

/** The rows of each stack, bottoms level: `grid[k][row]` is a layer or undefined. */
export function stackRows(l: Layers): (Layer | undefined)[][] {
  const per = l.stacks.map((_, k) => l.rows.filter((r) => r.stack === k));
  const tall = Math.max(0, ...per.map((p) => p.length));
  return per.map((p) => [...Array<undefined>(tall - p.length).fill(undefined), ...p]);
}

/** Follows a path through the stacks, a problem for each step it cannot take. */
function walk(l: Layers, p: { name: string; steps: string[]; line: number }): LayerPath | null {
  const grid = stackRows(l);
  const n = l.stacks.length;
  const find = (k: number, name: string) => (grid[k] ?? []).findIndex((x) => x !== undefined && low(x.name) === low(name));
  const say = (message: string) => l.problems.push({ line: p.line, message });
  const legs: PathLeg[] = [];
  let k = -1;
  let r = -1;
  let way = 1;
  for (const raw of p.steps) {
    // `Server Application`: a layer of the stack it names.
    const own = l.stacks.findIndex((s, j) => s !== "" && low(raw).startsWith(`${low(s)} `) && find(j, raw.trim().slice(s.length)) >= 0);
    const name = own >= 0 ? raw.trim().slice((l.stacks[own] as string).length).trim() : raw;
    const known = l.rows.slice(0, 6).map((x) => x.name).join(", ");
    const leg = legs[legs.length - 1];
    if (!leg) {
      const start = own >= 0 ? own : grid.findIndex((_, j) => find(j, name) >= 0);
      if (start < 0) {
        say(`"${raw}" is not a layer: a path names layers as they are written, such as ${known}`);
        continue;
      }
      k = start;
      r = find(k, name);
      way = n > 1 && k === n - 1 ? -1 : 1;
      legs.push({ stack: k, from: r, to: r, stops: [r] });
      continue;
    }
    const next = k + way >= 0 && k + way < n ? k + way : -1;
    const here = own >= 0 && own !== k ? -1 : find(k, name);
    const there = next >= 0 && (own < 0 || own === next) ? find(next, name) : -1;
    const dir = Math.sign(leg.to - leg.from);
    let cross = false;
    if (own >= 0 && own !== k && own !== next) {
      say(`a path crosses only to the stack beside it, so "${raw}" cannot come next`);
      continue;
    } else if (here < 0) {
      if (there < 0) {
        say(`"${raw}" is not a layer${n > 1 ? " of this stack or the next" : ""}: a path names layers as they are written, such as ${known}`);
        continue;
      }
      cross = true;
    } else if (here === r) {
      if (there < 0) {
        say(`"${raw}" comes twice in a row: name the next layer down or up${n > 1 ? ", or the same layer in the next stack" : ""}`);
        continue;
      }
      cross = true;
    } else if (here < r && dir > 0 && there >= 0) cross = true;
    if (cross) {
      k = next;
      legs.push({ stack: k, from: r, to: there, stops: [there] });
      r = there;
    } else {
      if (dir !== 0 && Math.sign(here - r) !== dir) legs.push({ stack: k, from: r, to: here, stops: [here] });
      else {
        leg.to = here;
        leg.stops.push(here);
      }
      r = here;
    }
  }
  if (legs.reduce((sum, g) => sum + g.stops.length, 0) < 2) {
    if (legs.length) say("a path names at least two layers, with > between them: path Request: Application > Link");
    return null;
  }
  return { name: p.name, steps: p.steps, legs, line: p.line };
}

const PATH_C = ["var(--selfp-fg)", "var(--selfp-accent)", "var(--ui-danger,#d64545)", "var(--ui-success,#2e9d5b)"];

/** The stacks side by side and the paths through them, on one grid so the rows line up. */
function drawRoute(doc: Document, box: HTMLElement, l: Layers, said: (r: Layer) => string): HTMLElement | null {
  const n = l.stacks.length;
  const grid = stackRows(l);
  const head = l.stacks.some(Boolean) ? 1 : 0;
  const bridges = n > 1 ? n - 1 : l.paths.length ? 1 : 0;
  // Each leg runs beside its stack, on the side it came in from or is heading for.
  const lanes: { bridge: number; left: boolean; i: number }[][] = [];
  const count = Array.from({ length: bridges }, () => [0, 0]);
  for (const p of l.paths) {
    const way = Math.sign((p.legs[p.legs.length - 1] as PathLeg).stack - (p.legs[0] as PathLeg).stack) || (n > 1 && (p.legs[0] as PathLeg).stack === n - 1 ? -1 : 1);
    lanes.push(
      p.legs.map((g, j) => {
        const arrived = j > 0 && (p.legs[j - 1] as PathLeg).stack !== g.stack;
        const toward = n === 1 ? 1 : arrived ? g.stack - way : g.stack + way >= 0 && g.stack + way < n ? g.stack + way : g.stack - way;
        const bridge = n === 1 ? 0 : Math.min(g.stack, toward);
        const left = bridge === g.stack;
        const c = count[bridge] as number[];
        const i = c[left ? 0 : 1] ?? 0;
        c[left ? 0 : 1] = i + 1;
        return { bridge, left, i };
      }),
    );
  }
  const width = count.map(([a = 0, b = 0]) => (n === 1 ? 20 + 12 * Math.max(0, a - 1) : a + b ? Math.max(44, 20 + 12 * (a + b)) : 28));
  const xOf = (o: { bridge: number; left: boolean; i: number }) => (o.left ? 10 + 12 * o.i : (width[o.bridge] as number) - 10 - 12 * o.i);
  const track = (narrow: boolean) => {
    let cols = "[s0]";
    for (let k = 0; k < n; k++) {
      cols += narrow ? " minmax(0,1fr)" : n > 1 ? " max-content minmax(0,1fr)" : " max-content minmax(0,1fr) max-content";
      cols += k < bridges ? ` [e${k} w${k}] ${width[k]}px [w${k}x${k + 1 < n ? ` s${k + 1}` : ""}]` : ` [e${k}]`;
    }
    return cols;
  };
  box.classList.add("is-route");
  if (n > 1) box.classList.add("is-stacks");
  box.setAttribute("style", `--ly-cols:${track(false)};--ly-cols-n:${track(true)}`);
  if (n > 1 && !l.title) box.setAttribute("aria-label", `${n} stacks side by side: ${l.stacks.filter(Boolean).join(", ")}`);
  l.stacks.forEach((name, k) => {
    if (name) box.appendChild(h(doc, "div", { class: "selfp-ly-stack", "aria-hidden": "true", style: `grid-column:s${k}/e${k};grid-row:1` }, name));
  });
  const cells = new Map<string, HTMLElement>();
  const cell = (b: number, r: number) => {
    let c = cells.get(`${b} ${r}`);
    if (!c) {
      c = h(doc, "div", { class: "selfp-ly-wire", "aria-hidden": "true", style: `grid-column:w${b}/w${b}x;grid-row:${head + r + 1}` });
      cells.set(`${b} ${r}`, c);
      box.appendChild(c);
    }
    return c;
  };
  l.paths.forEach((p, pi) => {
    // A second path runs a little lower in a row, so where two cross the same row they do not lie on each other.
    const dy = (pi % 3) * 5;
    const piece = (b: number, r: number, cls: string, style: string) => cell(b, r).appendChild(h(doc, "span", { class: cls, style: `--ly-p:${PATH_C[pi % PATH_C.length]};--ly-dy:${dy}px;${style}` }));
    const dash = pi % 2 ? " is-dashed" : "";
    p.legs.forEach((g, j) => {
      const at = (lanes[pi] as { bridge: number; left: boolean; i: number }[])[j] as { bridge: number; left: boolean; i: number };
      const x = xOf(at);
      const [lo, hi] = [Math.min(g.from, g.to), Math.max(g.from, g.to)];
      if (lo !== hi) for (let r = lo; r <= hi; r++) piece(at.bridge, r, `selfp-ly-run${dash}`, `left:${x}px;top:${r > lo ? "-2px" : `calc(50% + ${dy}px)`};bottom:${r < hi ? "-2px" : `calc(50% - ${dy}px)`}`);
      let enter = "";
      const before = j > 0 ? (lanes[pi] as { bridge: number; left: boolean; i: number }[])[j - 1] : undefined;
      if (before) {
        // The turn from the leg before: across this row, through a band when it is on the far side of one.
        const bx = xOf(before);
        if (before.bridge === at.bridge) {
          piece(at.bridge, g.from, `selfp-ly-across${dash}`, `left:${Math.min(bx, x)}px;width:${Math.abs(bx - x)}px`);
          enter = x > bx ? "is-right" : "is-left";
        } else {
          const right = at.bridge > before.bridge;
          piece(before.bridge, g.from, `selfp-ly-across${dash}`, right ? `left:${bx}px;right:0` : `left:0;width:${bx}px`);
          piece(at.bridge, g.from, `selfp-ly-across${dash}`, right ? `left:0;width:${x}px` : `left:${x}px;right:0`);
          enter = right ? "is-right" : "is-left";
        }
      }
      g.stops.forEach((r, si) => {
        if (j === 0 && si === 0) piece(at.bridge, r, "selfp-ly-start", `left:${x}px`);
        else piece(at.bridge, r, `selfp-ly-tip ${r === g.from ? enter : r > g.from ? "is-down" : "is-up"}`, `left:${x}px`);
      });
    });
  });
  l.rows.forEach((r) => {
    const band = box.querySelector(`[data-line="${r.line}"]`);
    const row = (grid[r.stack] ?? []).indexOf(r);
    band?.setAttribute("style", `${band.getAttribute("style") ?? ""};grid-column:s${r.stack}/e${r.stack};grid-row:${head + row + 1}`);
    band?.removeAttribute("data-line");
    if (l.stacks[r.stack]) band?.setAttribute("aria-label", `${l.stacks[r.stack]}, ${said(r)}`);
  });
  if (!l.paths.length) return null;
  const key = h(doc, "div", { class: "selfp-ly-paths", role: "list", "aria-label": "Paths" });
  l.paths.forEach((p, pi) => {
    const words = p.legs.map((g) => g.stops.map((r) => grid[g.stack]?.[r]?.name ?? "").join(", ") + (n > 1 && l.stacks[g.stack] ? ` on ${l.stacks[g.stack]}` : "")).join("; then ");
    const item = h(doc, "div", { class: `selfp-ly-key${pi % 2 ? " is-dashed" : ""}`, role: "listitem", style: `--ly-p:${PATH_C[pi % PATH_C.length]}`, "aria-label": `${p.name || "Path"}: ${words}` });
    item.appendChild(h(doc, "span", { class: "selfp-ly-swatch", "aria-hidden": "true" }));
    if (p.name) item.appendChild(h(doc, "b", { class: "selfp-ly-pname", "aria-hidden": "true" }, p.name));
    item.appendChild(h(doc, "span", { class: "selfp-ly-route", "aria-hidden": "true" }, p.steps.join(" → ")));
    key.appendChild(item);
  });
  return key;
}

export function drawLayers(doc: Document, element: Element, l: Layers): void {
  element.textContent = "";
  const box = h(doc, "div", { class: `selfp-ly-box${l.pyramid ? " is-pyramid" : ""}`, role: "list", "aria-label": l.title || `${l.rows.length} layers, from the top` });
  const n = l.rows.length;
  const route = !l.pyramid && (l.stacks.length > 1 || !!l.stacks[0] || l.paths.length > 0);
  // Side by side, a layer has the colour of the layer of its name in the other stacks.
  const names = [...new Set(l.rows.map((r) => low(r.name)))];
  const said = (r: Layer) => [r.name, r.items.join(", "), r.note].filter(Boolean).join(": ");
  l.rows.forEach((r, i) => {
    // A pyramid's top layer is 46% as wide as its base, the ones between in even steps.
    const width = l.pyramid && n > 1 ? `;--ly-w:${Math.round(46 + (54 * i) / (n - 1))}%` : "";
    const band = h(doc, "div", {
      class: `selfp-ly-band${r.lit ? " is-lit" : ""}`,
      role: "listitem",
      style: `--ly-c:${tone(l.stacks.length > 1 ? names.indexOf(low(r.name)) : i)}${width}`,
      "aria-label": said(r),
      "data-line": route ? r.line : undefined,
    });
    band.appendChild(h(doc, "b", { class: "selfp-ly-name", "aria-hidden": "true" }, r.name));
    const items = h(doc, "span", { class: "selfp-ly-items", "aria-hidden": "true" });
    for (const it of r.items) items.appendChild(h(doc, "span", { class: "selfp-ly-item" }, it));
    band.appendChild(items);
    band.appendChild(h(doc, "span", { class: "selfp-ly-note", "aria-hidden": "true" }, r.note));
    box.appendChild(band);
  });
  const key = route ? drawRoute(doc, box, l, said) : null;
  if (l.title) element.appendChild(h(doc, "div", { class: "selfp-cap" }, l.title));
  element.appendChild(box);
  if (key) element.appendChild(key);
  if (l.problems.length) {
    const first = l.problems[0] as { line: number; message: string };
    element.appendChild(h(doc, "p", { class: "selfp-problem", role: "note" }, `${first.line ? `Line ${first.line}: ` : ""}${first.message}.${l.problems.length > 1 ? ` (${l.problems.length - 1} more)` : ""}`));
  }
}

export function createLayersClient(): ClientPlugin {
  return {
    name: "layers",
    hydrate(element) {
      const l = parseLayers(sourceOf(element));
      if (l.rows.length === 0) return;
      const doc = prepare(element, "layers");
      ensureBlockStyle(element, "layers", CSS);
      element.setAttribute("contenteditable", "false");
      drawLayers(doc, element, l);
    },
  };
}
