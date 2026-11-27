/**
 * A map you can move (D219): street tiles under an SVG layer of pins, routes, areas and
 * circles, with panning, zooming (wheel, pinch, buttons, keys), a card for what you click and,
 * when the host lets it, dragging things and drawing new ones. No library; the tiles are the
 * only thing that comes from the network, and only after the reader agrees (the `tiles`
 * setting, D74).
 */

import { h, icon, s } from "../dom.js";
import {
  fit,
  formatArea,
  formatDistance,
  formatLatLng,
  gridStep,
  pathLength,
  polygonArea,
  project,
  scaleBar,
  TILE,
  unproject,
  type Camera,
  type LatLng,
  type Units,
} from "./geo.js";

export type FeatureKind = "pin" | "route" | "area" | "circle" | "outline";

export interface Feature {
  key: string;
  kind: FeatureKind;
  label: string;
  color: string;
  note?: string;
  points: LatLng[];
  /** Metres, for a circle. */
  radius?: number;
  /** Which points can be dragged (a pin: [0]); absent: none. */
  movable?: boolean[];
  /** Whether new points can be added between the points (routes and areas). */
  growable?: boolean;
  /** Extra lines for the card (a record's other fields). */
  facts?: [string, string][];
  /** Drawn faintly: outside the time window (D220). */
  dim?: boolean;
  /** A group's way through its places in time, drawn as a trail (D220). */
  path?: boolean;
  /** Related to a record picked in another table: drawn with a ring (D223). */
  ring?: boolean;
  /**
   * A country's or region's outline (D257): its rings at full detail, drawn simplified for the
   * zoom (`simplify`). `points` then holds two corners of its box, for fitting the view.
   */
  rings?: readonly (readonly LatLng[])[];
  /** An outline's whole extent, far parts included, for drawing it only when on screen; `points` is what a fit takes. */
  extent?: readonly [LatLng, LatLng];
  simplify?: (z: number) => readonly (readonly LatLng[])[];
  /** Filled with its colour, as one of several shaded by a number. */
  shaded?: boolean;
  /** How far along the shading it is, 0 to 1: mixed from the map's own ground (light or dark) to its colour. */
  share?: number;
}

export interface CardAction {
  label: string;
  run: () => void;
  danger?: boolean;
}

export type Tool = "look" | "pin" | "route" | "area" | "circle";

export interface MapOptions {
  height: number;
  units: Units;
  /** `streets`, `light`, `dark` or `none` (no pictures). */
  tiles: "streets" | "light" | "dark" | "none";
  /** `{z}/{x}/{y}` template. */
  tileUrl: string;
  attribution: string;
  camera: Camera | null;
  label: string;
  /** Names next to pins: always, never, or when there are few. */
  labels?: "auto" | "on" | "off";
  /** A point moved (`index` -1: the whole thing). */
  onMove?(key: string, index: number, at: [number, number]): void;
  /** A point added after `index` by dragging a route's or an area's middle handle. */
  onInsert?(key: string, index: number, at: [number, number]): void;
  /** A click on the map (not on a thing) while a drawing tool is on. */
  onClick?(at: [number, number]): void;
  /** The buttons of a thing's card. */
  actions?(f: Feature): CardAction[];
  /** The view moved (for saving it). */
  onCamera?(c: Camera): void;
  /** A thing was picked (null: none). */
  onSelect?(key: string | null): void;
  /** Enter or a click on the first point while drawing; Escape cancels. */
  onFinish?(cancel: boolean): void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 19;
const MOVE_SLOP = 4;
const FILTERS: Record<string, string> = {
  streets: "",
  light: "grayscale(1) brightness(1.06) contrast(.92)",
  dark: "invert(1) hue-rotate(180deg) brightness(.92) contrast(.88) saturate(.7)",
};
const PIN_PATH = "M0 0C-1.5-5.5-9-9.2-9-16.2A9 9 0 0 1 9-16.2C9-9.2 1.5-5.5 0 0Z";

export class MapView {
  readonly root: HTMLElement;
  private readonly doc: Document;
  private readonly tilesEl: HTMLElement;
  private readonly svg: SVGSVGElement;
  private readonly card: HTMLElement;
  private readonly scale: HTMLElement;
  private readonly attrib: HTMLElement;
  private readonly live: HTMLElement;
  private features: Feature[] = [];
  private center: [number, number] = [20, 0];
  private zoom = 2;
  private width = 600;
  private height: number;
  private frame = 0;
  private tiles = new Map<string, HTMLImageElement>();
  private selected: string | null = null;
  private dragging: { key: string; index: number; at: [number, number]; insert: boolean } | null = null;
  private draft: { kind: Tool; points: LatLng[] } | null = null;
  private hover: [number, number] | null = null;
  private tool: Tool = "look";
  private fitted = false;
  private hintTimer = 0;
  /** Whether the reader (or the text's `center:`) has placed the view. */
  private touched = false;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly cleanup: (() => void)[] = [];

  constructor(doc: Document, private opts: MapOptions) {
    this.doc = doc;
    this.height = opts.height;
    this.tilesEl = h(doc, "div", { class: "selfp-map-tiles", "aria-hidden": "true" });
    this.svg = s(doc, "svg", { class: "selfp-map-svg", "aria-hidden": "true" }) as SVGSVGElement;
    this.card = h(doc, "div", { class: "selfp-map-card", role: "dialog", "aria-label": "Details", hidden: "" });
    this.scale = h(doc, "div", { class: "selfp-map-scale", "aria-hidden": "true" });
    this.attrib = h(doc, "div", { class: "selfp-map-attrib" });
    this.live = h(doc, "div", { class: "selfp-sr", "aria-live": "polite" });
    const zoomIn = this.button("plus", "Zoom in", () => this.zoomBy(1));
    const zoomOut = this.button("minus", "Zoom out", () => this.zoomBy(-1));
    const fitBtn = this.button("fit", "Show everything", () => this.fitAll(true));
    const controls = h(doc, "div", { class: "selfp-map-zoom" }, zoomIn, zoomOut, fitBtn);
    this.root = h(
      doc,
      "div",
      { class: "selfp-map-view", tabindex: "0", role: "application", "aria-roledescription": "map", "aria-label": opts.label },
      this.tilesEl,
      this.svg,
      controls,
      this.scale,
      this.attrib,
      this.card,
      this.live,
    );
    this.root.style.height = `${this.height}px`;
    this.setTiles(opts.tiles, opts.tileUrl, opts.attribution);
    if (opts.camera) {
      this.center = [...opts.camera.center];
      this.zoom = opts.camera.zoom;
      this.fitted = true;
      this.touched = true;
    }
    this.listen();
  }

  private button(glyph: string, label: string, run: () => void): HTMLElement {
    const b = h(this.doc, "button", { type: "button", class: "selfp-map-btn", "aria-label": label, title: label }, icon(this.doc, glyph));
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      run();
    });
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
    return b;
  }

  /** Puts the map in its place and starts drawing. */
  mount(parent: Element): void {
    parent.appendChild(this.root);
    const win = this.doc.defaultView;
    const measure = () => {
      const w = this.root.clientWidth;
      if (w && w !== this.width) {
        this.width = w;
        // Until the reader moves the map, it keeps showing everything as its width settles.
        if (!this.fitted || !this.touched) this.fitAll(false);
        this.draw();
      }
    };
    if (win && "ResizeObserver" in win) {
      const ro = new win.ResizeObserver(measure);
      ro.observe(this.root);
      this.cleanup.push(() => ro.disconnect());
    }
    this.width = this.root.clientWidth || 600;
    if (!this.fitted) this.fitAll(false);
    this.draw();
  }

  destroy(): void {
    for (const c of this.cleanup.splice(0)) c();
    if (this.frame) this.doc.defaultView?.cancelAnimationFrame(this.frame);
  }

  setFeatures(features: Feature[], refit = false): void {
    this.features = features;
    if (this.selected && !features.some((f) => f.key === this.selected)) this.select(null);
    if (refit || !this.fitted) this.fitAll(false);
    this.draw();
    if (this.selected) this.showCard();
  }

  setTiles(kind: MapOptions["tiles"], url: string, attribution: string): void {
    this.opts = { ...this.opts, tiles: kind, tileUrl: url, attribution };
    this.root.classList.toggle("is-plain", kind === "none");
    this.tilesEl.style.filter = FILTERS[kind] ?? "";
    for (const img of this.tiles.values()) img.remove();
    this.tiles.clear();
    this.attrib.replaceChildren();
    if (kind !== "none" && attribution) {
      const a = h(this.doc, "a", { href: "https://www.openstreetmap.org/copyright", target: "_blank", rel: "noopener noreferrer" }, attribution);
      this.attrib.append(a);
    }
    this.draw();
  }

  setTool(tool: Tool): void {
    this.tool = tool;
    this.root.dataset.tool = tool;
    if (tool !== "look") this.select(null);
    this.draw();
  }

  /** The points of the thing being drawn (shown dashed, with a line to the pointer). */
  setDraft(kind: Tool, points: LatLng[] | null): void {
    this.draft = points ? { kind, points } : null;
    this.draw();
  }

  camera(): Camera {
    return { center: [...this.center], zoom: this.zoom };
  }

  say(text: string): void {
    this.live.textContent = text;
  }

  /** Flies to `at` (a place found by name, D227), closer in for a city than for a country. */
  goTo(at: LatLng, zoom: number): void {
    this.touched = true;
    this.flyTo({ center: [at[0], at[1]], zoom });
  }

  /** How wide a label is, in pixels: measured in the labels' font where the page can, else guessed. */
  private widths = new Map<string, number>();
  private ruler: CanvasRenderingContext2D | null | undefined;
  labelWidth(text: string): number {
    const known = this.widths.get(text);
    if (known !== undefined) return known;
    if (this.ruler === undefined) {
      try {
        this.ruler = this.doc.createElement("canvas").getContext("2d");
        // The labels' own font (`--selfp-font`), else the map's; a font the canvas does not take
        // leaves it at its default, and then the width is guessed instead.
        const style = this.doc.defaultView?.getComputedStyle(this.root);
        const family = style?.getPropertyValue("--selfp-font").trim() || style?.fontFamily || "sans-serif";
        if (this.ruler) {
          const font = `600 11.5px ${family}`;
          this.ruler.font = font;
          if (!/11\.5px/.test(this.ruler.font)) this.ruler = null;
        }
      } catch {
        this.ruler = null;
      }
    }
    const m = this.ruler?.measureText?.(text).width;
    // Never under the guess: a narrow measure would let names overlap.
    const w = Math.max(typeof m === "number" && m > 0 ? m : 0, text.length * 6.2);
    this.widths.set(text, w);
    return w;
  }

  fitAll(animate: boolean): void {
    const pts = this.features.flatMap((f) => (f.kind === "circle" && f.radius ? circlePoints(f.points[0]!, f.radius, 8) : f.points));
    if (!pts.length && this.opts.camera) return;
    // Room at the sides for the pins' names, so the outermost are read, not cut by the edge.
    const named = this.opts.labels !== "off" ? this.features.filter((f) => f.kind === "pin" && f.label) : [];
    const longest = named.reduce((m, f) => Math.max(m, this.labelWidth(f.label)), 0);
    // A name beside an outermost pin goes outward or flips inward, so a side needs most of one, not all.
    // On a narrow map (a phone) the pins spread as wide as they can: more room between them reads
    // more names than room at the sides would, and names at an edge flip inward or are thinned.
    const side = this.width < 480 ? 36 : Math.max(48, Math.min(this.width * 0.25, longest * 0.6 + 16));
    const c = fit(pts, this.width, this.height, 48, 17, side);
    this.fitted = pts.length > 0 || this.fitted;
    if (animate) this.flyTo(c);
    else {
      this.center = c.center;
      this.zoom = c.zoom;
      this.draw();
    }
  }

  private flyTo(c: Camera): void {
    const win = this.doc.defaultView;
    const from = { center: this.center, zoom: this.zoom };
    const reduce = win?.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!win || reduce) {
      this.center = c.center;
      this.zoom = c.zoom;
      this.draw();
      this.moved();
      return;
    }
    const t0 = win.performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 320);
      const e = 1 - (1 - k) ** 3;
      this.zoom = from.zoom + (c.zoom - from.zoom) * e;
      this.center = [from.center[0] + (c.center[0] - from.center[0]) * e, from.center[1] + (c.center[1] - from.center[1]) * e];
      this.paint();
      if (k < 1) win.requestAnimationFrame(step);
      else this.moved();
    };
    win.requestAnimationFrame(step);
  }

  zoomBy(dz: number, sx = this.width / 2, sy = this.height / 2): void {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom + dz));
    if (z === this.zoom) return;
    const at = this.toLatLng(sx, sy);
    this.zoom = z;
    // Keep the place under the pointer where it is.
    const [px, py] = project(at, z);
    this.center = unproject(px - (sx - this.width / 2), py - (sy - this.height / 2), z);
    this.draw();
    this.moved();
  }

  private moved(): void {
    this.touched = true;
    this.opts.onCamera?.(this.camera());
  }

  /** Screen pixel (relative to the map) of a place. */
  toScreen(p: LatLng): [number, number] {
    const [cx, cy] = project(this.center, this.zoom);
    const [x, y] = project(p, this.zoom);
    return [x - cx + this.width / 2, y - cy + this.height / 2];
  }

  toLatLng(sx: number, sy: number): [number, number] {
    const [cx, cy] = project(this.center, this.zoom);
    return unproject(cx + sx - this.width / 2, cy + sy - this.height / 2, this.zoom);
  }

  draw(): void {
    const win = this.doc.defaultView;
    if (!win) return this.paint();
    if (this.frame) return;
    this.frame = win.requestAnimationFrame(() => {
      this.frame = 0;
      this.paint();
    });
  }

  private paint(): void {
    this.paintTiles();
    this.paintShapes();
    const sb = scaleBar(this.center[0], this.zoom, this.opts.units);
    this.scale.textContent = sb.label;
    this.scale.style.width = `${Math.round(sb.width)}px`;
    if (this.selected) this.placeCard();
  }

  private paintTiles(): void {
    if (this.opts.tiles === "none") return;
    const tz = Math.max(0, Math.min(MAX_ZOOM, Math.round(this.zoom)));
    const k = 2 ** (this.zoom - tz);
    const [cx, cy] = project(this.center, tz);
    const n = 2 ** tz;
    const size = TILE * k;
    const x0 = Math.floor((cx - this.width / 2 / k) / TILE);
    const x1 = Math.floor((cx + this.width / 2 / k) / TILE);
    const y0 = Math.max(0, Math.floor((cy - this.height / 2 / k) / TILE));
    const y1 = Math.min(n - 1, Math.floor((cy + this.height / 2 / k) / TILE));
    const keep = new Set<string>();
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const key = `${tz}/${tx}/${ty}`;
        keep.add(key);
        let img = this.tiles.get(key);
        if (!img) {
          const wx = ((tx % n) + n) % n;
          img = this.doc.createElement("img");
          img.alt = "";
          img.draggable = false;
          img.decoding = "async";
          img.referrerPolicy = "strict-origin-when-cross-origin";
          img.className = "selfp-map-tile";
          img.addEventListener("load", () => img!.classList.add("is-in"), { once: true });
          img.addEventListener("error", () => img!.classList.add("is-bad"), { once: true });
          img.src = this.opts.tileUrl.replace("{z}", String(tz)).replace("{x}", String(wx)).replace("{y}", String(ty));
          this.tiles.set(key, img);
          this.tilesEl.appendChild(img);
        }
        const left = (tx * TILE - cx) * k + this.width / 2;
        const top = (ty * TILE - cy) * k + this.height / 2;
        img.style.transform = `translate(${left.toFixed(2)}px,${top.toFixed(2)}px)`;
        img.style.width = img.style.height = `${size + 0.5}px`;
      }
    }
    // Tiles of another zoom stay under the new ones until those have loaded, then go.
    for (const [key, img] of this.tiles) {
      if (keep.has(key)) continue;
      const z = Number(key.split("/")[0]);
      if (z === tz || this.tiles.size > 160) {
        img.remove();
        this.tiles.delete(key);
      } else {
        const [, tx, ty] = key.split("/").map(Number) as [number, number, number];
        const kk = 2 ** (this.zoom - z);
        const [ccx, ccy] = project(this.center, z);
        img.style.transform = `translate(${((tx * TILE - ccx) * kk + this.width / 2).toFixed(2)}px,${((ty * TILE - ccy) * kk + this.height / 2).toFixed(2)}px)`;
        img.style.width = img.style.height = `${TILE * kk + 0.5}px`;
        img.style.zIndex = "0";
      }
    }
  }

  private paintShapes(): void {
    const d = this.doc;
    const svg = this.svg;
    svg.setAttribute("width", String(this.width));
    svg.setAttribute("height", String(this.height));
    svg.setAttribute("viewBox", `0 0 ${this.width} ${this.height}`);
    const parts: SVGElement[] = [];
    if (this.opts.tiles === "none") parts.push(this.grid());
    const at = (f: Feature, i: number): LatLng => (this.dragging && this.dragging.key === f.key && this.dragging.index === i && !this.dragging.insert ? this.dragging.at : f.points[i]!);
    const pts = (f: Feature): LatLng[] => {
      const list = f.points.map((_, i) => at(f, i));
      if (this.dragging && this.dragging.key === f.key && this.dragging.insert) list.splice(this.dragging.index + 1, 0, this.dragging.at);
      if (this.dragging && this.dragging.key === f.key && this.dragging.index === -1) return f.points.map(() => this.dragging!.at);
      return list;
    };
    const shapes = s(d, "g", { class: "selfp-map-shapes" });
    const pins = s(d, "g", { class: "selfp-map-pins" });
    const few = this.features.filter((f) => f.kind === "pin").length <= 40;
    const labels = this.opts.labels === "on" || (this.opts.labels !== "off" && few);
    // Labels are placed after everything is drawn, so they keep clear of one another (below).
    type Spot = { x: number; y: number; cls: string };
    const jobs: { g: SVGElement; label: string; ox: number; oy: number; spots: Spot[]; sel: boolean; rank: number }[] = [];
    const pinBoxes: [number, number, number, number][] = [];
    // Outlines lie under everything else.
    const outlines = s(d, "g", { class: "selfp-map-outlines" });
    const view = [this.toLatLng(0, this.height), this.toLatLng(this.width, 0)] as const;
    for (const f of this.features) {
      const sel = f.key === this.selected;
      const g = s(d, "g", { class: `selfp-map-f selfp-map-${f.kind}${sel ? " is-selected" : ""}${f.dim && !sel ? " is-dim" : ""}${f.path ? " is-path" : ""}${f.ring ? " is-related" : ""}${f.shaded ? " is-shaded" : ""}`, "data-key": f.key, style: `--f:${f.color}${f.share !== undefined ? `;--s:${Math.round(15 + 55 * Math.max(0, Math.min(1, f.share)))}%` : ""}` });
      if (f.kind === "outline") {
        // Off the screen: not drawn at all.
        const [a, b] = f.extent ?? [f.points[0], f.points[1]];
        if (a && b && (a[0] > view[1][0] || b[0] < view[0][0] || (view[0][1] < view[1][1] && (a[1] > view[1][1] || b[1] < view[0][1])))) continue;
        const rings = f.simplify ? f.simplify(Math.round(this.zoom)) : (f.rings ?? []);
        let dAttr = "";
        // The name goes on the largest part by area (France's mainland, not French Guiana).
        let big: [number, number][] = [];
        let bigArea = -1;
        for (const r of rings) {
          const xy = r.map((p) => this.toScreen(p));
          const area = Math.abs(xy.reduce((t, [x, y], i) => { const [nx, ny] = xy[(i + 1) % xy.length]!; return t + x * ny - nx * y; }, 0));
          if (area > bigArea) [big, bigArea] = [xy, area];
          dAttr += xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("") + "Z";
        }
        if (!dAttr) continue;
        g.append(s(d, "path", { class: "selfp-map-fill", d: dAttr, "fill-rule": "evenodd" }));
        if ((labels || sel) && f.label && big.length) {
          const xs = big.map((p) => p[0]);
          const ys = big.map((p) => p[1]);
          const c: [number, number] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
          jobs.push({ g, label: f.label, ox: 0, oy: 0, spots: [{ x: c[0], y: c[1], cls: "selfp-map-label is-mid" }, { x: c[0], y: c[1] + 18, cls: "selfp-map-label is-mid" }], sel, rank: 4 });
        }
        outlines.append(g);
        continue;
      }
      if (f.kind === "pin") {
        const [x, y] = this.toScreen(at(f, 0));
        g.setAttribute("transform", `translate(${x.toFixed(1)},${y.toFixed(1)})`);
        if (f.ring) g.append(s(d, "circle", { class: "selfp-map-ring", cx: 0, cy: -16, r: 14 }));
        g.append(s(d, "path", { class: "selfp-map-pin-body", d: PIN_PATH }));
        g.append(s(d, "circle", { class: "selfp-map-pin-dot", cx: 0, cy: -16, r: 3.4 }));
        pinBoxes.push([x - 11, y - 30, x + 11, y + 2]);
        if ((labels || sel) && f.label) {
          // A name that would run off the right edge goes on the pin's left.
          // Near the right edge the label starts on the pin's left (the placing below also checks).
          const flip = x + 12 + this.labelWidth(f.label) > this.width - 6;
          const right: Spot = { x: 12, y: -12, cls: "selfp-map-label" };
          const left: Spot = { x: -12, y: -12, cls: "selfp-map-label is-left" };
          const below: Spot = { x: 0, y: 16, cls: "selfp-map-label is-mid" };
          // Above the pin's head: free where pins lie in a band, as along a coast or a course.
          const above: Spot = { x: 0, y: -36, cls: "selfp-map-label is-mid" };
          jobs.push({ g, label: f.label, ox: x, oy: y, spots: flip ? [left, right, above, below] : [right, left, above, below], sel, rank: 0 });
        }
        pins.append(g);
        continue;
      }
      if (f.kind === "circle") {
        const c = at(f, 0);
        const [x, y] = this.toScreen(c);
        const edge = this.toScreen([c[0], c[1] + (f.radius! / (111320 * Math.cos((c[0] * Math.PI) / 180)))]);
        const r = Math.max(2, Math.abs(edge[0] - x));
        g.append(s(d, "circle", { class: "selfp-map-fill", cx: x, cy: y, r }));
        g.append(s(d, "circle", { class: "selfp-map-center", cx: x, cy: y, r: 3 }));
        if (labels || sel) jobs.push({ g, label: f.label, ox: 0, oy: 0, spots: [{ x, y: y - r - 6, cls: "selfp-map-label is-mid" }, { x, y: y + r + 16, cls: "selfp-map-label is-mid" }], sel, rank: 1 });
        if (sel && f.movable?.[0]) g.append(this.handle(f.key, 0, x, y, false));
        shapes.append(g);
        continue;
      }
      const list = pts(f);
      const xy = list.map((p) => this.toScreen(p));
      const dAttr = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("") + (f.kind === "area" ? "Z" : "");
      if (f.kind === "route") {
        g.append(s(d, "path", { class: "selfp-map-casing", d: dAttr }));
        g.append(s(d, "path", { class: "selfp-map-line", d: dAttr }));
        g.append(s(d, "path", { class: "selfp-map-hit", d: dAttr }));
        const last = xy[xy.length - 1];
        const first = xy[0];
        if (first) g.append(s(d, "circle", { class: "selfp-map-end", cx: first[0], cy: first[1], r: 3.5 }));
        if (last) g.append(s(d, "circle", { class: "selfp-map-end is-last", cx: last[0], cy: last[1], r: 4.5 }));
        // A trail (D220) says its order with an arrowhead halfway along each leg long enough to hold one.
        if (f.path) {
          for (let i = 1; i < xy.length; i++) {
            const [ax, ay] = xy[i - 1]!;
            const [bx, by] = xy[i]!;
            if (Math.hypot(bx - ax, by - ay) < 28) continue;
            const deg = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
            g.append(s(d, "path", { class: "selfp-map-arrow", d: "M-5,-4.5 L5,0 L-5,4.5 Z", transform: `translate(${((ax + bx) / 2).toFixed(1)},${((ay + by) / 2).toFixed(1)}) rotate(${deg.toFixed(1)})` }));
          }
        }
        if ((labels || sel) && xy.length > 1 && f.label) {
          const mid = midpoint(xy);
          jobs.push({ g, label: f.label, ox: 0, oy: 0, spots: [{ x: mid[0], y: mid[1] - 8, cls: "selfp-map-label is-mid" }, { x: mid[0], y: mid[1] + 18, cls: "selfp-map-label is-mid" }], sel, rank: 3 });
        }
      } else {
        g.append(s(d, "path", { class: "selfp-map-fill", d: dAttr }));
        if (labels || sel) {
          const c = centroid(xy);
          jobs.push({ g, label: f.label, ox: 0, oy: 0, spots: [{ x: c[0], y: c[1] }, { x: c[0], y: c[1] + 18 }, { x: c[0], y: c[1] - 18 }].map((p) => ({ ...p, cls: "selfp-map-label is-mid" })), sel, rank: 2 });
        }
      }
      if (sel) {
        list.forEach((_, i) => {
          if (this.dragging?.insert && this.dragging.key === f.key && i === this.dragging.index + 1) return;
          const orig = this.dragging?.insert && this.dragging.key === f.key && i > this.dragging.index ? i - 1 : i;
          const [x, y] = xy[i]!;
          g.append(this.handle(f.key, orig, x, y, !f.movable?.[orig]));
        });
        if (f.growable && !this.dragging) {
          const n = f.kind === "area" ? xy.length : xy.length - 1;
          for (let i = 0; i < n; i++) {
            const a = xy[i]!;
            const b = xy[(i + 1) % xy.length]!;
            const hd = s(d, "circle", { class: "selfp-map-mid", cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, r: 4.5, "data-key": f.key, "data-insert": String(i) });
            g.append(hd);
          }
        }
      }
      shapes.append(g);
    }
    // Each label takes the first of its places that covers no other label and no pin; one
    // with no free place is hidden until its feature is pointed at or selected.
    const taken: [number, number, number, number][] = [];
    const hits = (b: [number, number, number, number], list: [number, number, number, number][]) => list.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]);
    // A label's place is free when it is inside the map and covers no other label and no pin.
    // The picked thing's label goes first; the others by their order. One with no free place is
    // thinned: it shows when its thing is pointed at, picked or zoomed in on, as map apps do.
    const inside = (b: [number, number, number, number]) => b[0] >= 3 && b[2] <= this.width - 3 && b[1] >= 2 && b[3] <= this.height - 2;
    for (const j of jobs.sort((a, b) => Number(b.sel) - Number(a.sel) || a.rank - b.rank)) {
      const w = this.labelWidth(j.label) + 4;
      const boxOf = (p: Spot): [number, number, number, number] => {
        const x = j.ox + p.x;
        const y = j.oy + p.y;
        const x0 = p.cls.includes("is-mid") ? x - w / 2 : p.cls.includes("is-left") ? x - w : x;
        return [x0, y - 12, x0 + w, y + 4];
      };
      const own = j.rank === 0 ? [[j.ox - 11, j.oy - 30, j.ox + 11, j.oy + 2] as [number, number, number, number]] : [];
      const others = pinBoxes.filter((b) => !own.some((o) => o.every((v, i) => v === b[i])));
      const spot = j.spots.find((p) => inside(boxOf(p)) && !hits(boxOf(p), taken) && !hits(boxOf(p), others));
      let use = spot ?? j.spots[0]!;
      // The picked thing's label is always read: pulled inside the map when its place is not.
      if (!spot && j.sel) {
        const b = boxOf(use);
        const shift = b[0] < 3 ? 3 - b[0] : b[2] > this.width - 3 ? this.width - 3 - b[2] : 0;
        use = { ...use, x: use.x + shift };
      }
      const text = s(d, "text", { class: `${use.cls}${spot || j.sel ? "" : " is-crowded"}`, x: use.x, y: use.y }, j.label);
      j.g.append(text);
      if (spot || j.sel) taken.push(boxOf(use));
    }
    parts.push(outlines, shapes, pins);
    if (this.draft && this.draft.points.length) {
      const xy = this.draft.points.map((p) => this.toScreen(p));
      if (this.hover) xy.push(this.toScreen(this.hover));
      const dd = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("") + (this.draft.kind === "area" && xy.length > 2 ? "Z" : "");
      const g = s(d, "g", { class: `selfp-map-draft is-${this.draft.kind}` });
      g.append(s(d, "path", { d: dd }));
      for (const [x, y] of xy.slice(0, this.draft.points.length)) g.append(s(d, "circle", { cx: x, cy: y, r: 4 }));
      parts.push(g);
    }
    svg.replaceChildren(...parts);
  }

  private handle(key: string, index: number, x: number, y: number, fixed: boolean): SVGElement {
    return s(this.doc, "circle", { class: `selfp-map-handle${fixed ? " is-fixed" : ""}`, cx: x, cy: y, r: 6, "data-key": key, "data-index": String(index) });
  }

  private grid(): SVGElement {
    const d = this.doc;
    const g = s(d, "g", { class: "selfp-map-grid" });
    const step = gridStep(this.zoom);
    const tl = this.toLatLng(0, 0);
    const br = this.toLatLng(this.width, this.height);
    let n = 0;
    for (let lng = Math.ceil(tl[1] / step) * step; lng <= br[1] && n < 80; lng += step, n++) {
      const [x] = this.toScreen([0, lng]);
      g.append(s(d, "line", { x1: x, x2: x, y1: 0, y2: this.height }));
    }
    for (let lat = Math.ceil(br[0] / step) * step; lat <= tl[0] && n < 160; lat += step, n++) {
      const [, y] = this.toScreen([lat, 0]);
      g.append(s(d, "line", { x1: 0, x2: this.width, y1: y, y2: y }));
    }
    return g;
  }

  selectedKey(): string | null {
    return this.selected;
  }

  /**
   * Shows a thing picked elsewhere (another view of the same records, D220): picked without
   * telling `onSelect`, and brought into view when `pan` and it is off the map or near its edge.
   */
  reveal(key: string | null, pan: boolean): void {
    this.selected = key;
    this.select(key);
    const f = key ? this.features.find((x) => x.key === key) : null;
    if (!f || !pan) return;
    const at = f.kind === "pin" || f.kind === "circle" ? f.points[0]! : centerOf(f.points);
    const [x, y] = this.toScreen(at);
    const m = 40;
    if (x < m || y < m || x > this.width - m || y > this.height - m) this.flyTo({ center: [at[0], at[1]], zoom: Math.max(this.zoom, 12) });
  }

  select(key: string | null): void {
    const changed = key !== this.selected;
    this.selected = key;
    if (changed) this.opts.onSelect?.(key);
    if (!key) {
      this.card.hidden = true;
      this.draw();
      return;
    }
    this.showCard();
    this.draw();
  }

  private showCard(): void {
    const f = this.features.find((x) => x.key === this.selected);
    if (!f) {
      this.card.hidden = true;
      return;
    }
    const d = this.doc;
    const facts: [string, string][] = [];
    if (f.kind === "route") facts.push(["Length", formatDistance(pathLength(f.points), this.opts.units)]);
    if (f.kind === "area") {
      facts.push(["Size", formatArea(polygonArea(f.points), this.opts.units)]);
      facts.push(["Around", formatDistance(pathLength([...f.points, f.points[0]!]), this.opts.units)]);
    }
    if (f.kind === "circle" && f.radius) facts.push(["Radius", formatDistance(f.radius, this.opts.units)]);
    if (f.kind === "pin" || f.kind === "circle") facts.push(["Where", formatLatLng(f.points[0]!)]);
    if (f.kind === "route" || f.kind === "area") facts.push(["Points", String(f.points.length)]);
    facts.push(...(f.facts ?? []));
    const body = h(
      d,
      "div",
      { class: "selfp-map-card-body" },
      h(d, "div", { class: "selfp-map-card-title" }, h(d, "i", { class: "selfp-map-swatch", style: `--f:${f.color}` }), f.label || "(no name)"),
      f.note ? h(d, "p", { class: "selfp-map-card-note" }, f.note) : "",
      h(d, "dl", { class: "selfp-map-card-facts" }, ...facts.flatMap(([k, v]) => [h(d, "dt", {}, k), h(d, "dd", {}, v)])),
    );
    const actions = h(d, "div", { class: "selfp-map-card-actions" });
    const [lat, lng] = f.kind === "pin" || f.kind === "circle" ? f.points[0]! : centerOf(f.points);
    const osm = h(d, "a", { class: "selfp-map-link", href: `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=${Math.max(12, Math.round(this.zoom))}/${lat.toFixed(5)}/${lng.toFixed(5)}`, target: "_blank", rel: "noopener noreferrer" }, "OpenStreetMap ↗");
    for (const a of this.opts.actions?.(f) ?? []) {
      const b = h(d, "button", { type: "button", class: `selfp-map-card-btn${a.danger ? " is-danger" : ""}` }, a.label);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        a.run();
      });
      actions.append(b);
    }
    actions.append(osm);
    const close = h(d, "button", { type: "button", class: "selfp-map-card-close", "aria-label": "Close" }, "×");
    close.addEventListener("click", (e) => {
      e.stopPropagation();
      this.select(null);
      this.root.focus();
    });
    this.card.replaceChildren(close, body, actions);
    this.card.hidden = false;
    this.placeCard();
    this.say(`${f.label}. ${facts.map(([k, v]) => `${k} ${v}`).join(". ")}`);
  }

  private placeCard(): void {
    const f = this.features.find((x) => x.key === this.selected);
    if (!f || this.card.hidden) return;
    const anchor = f.kind === "pin" || f.kind === "circle" ? this.toScreen(f.points[0]!) : this.toScreen(centerOf(f.points));
    const cw = Math.min(280, this.width - 16);
    this.card.style.width = `${cw}px`;
    const ch = this.card.offsetHeight || 140;
    let x = anchor[0] + 16;
    if (x + cw > this.width - 8) x = anchor[0] - 16 - cw;
    x = Math.max(8, Math.min(this.width - cw - 8, x));
    let y = anchor[1] - ch / 2 - 14;
    y = Math.max(8, Math.min(this.height - ch - 8, y));
    this.card.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }

  private listen(): void {
    const el = this.root;
    let down: { x: number; y: number; cx: number; cy: number; target: Element | null; moved: boolean } | null = null;
    let pinch: { dist: number; zoom: number } | null = null;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as [number, number];
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if ((e.target as Element).closest(".selfp-map-card,.selfp-map-zoom,.selfp-map-attrib,.selfp-map-tools,.selfp-map-consent")) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        pinch = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom: this.zoom };
        down = null;
        return;
      }
      const [x, y] = local(e);
      const [cx, cy] = project(this.center, this.zoom);
      const target = e.target as Element;
      down = { x, y, cx, cy, target, moved: false };
      const handle = target.closest?.(".selfp-map-handle:not(.is-fixed),.selfp-map-mid");
      const f = target.closest?.(".selfp-map-f") as Element | null;
      if (handle) {
        const key = handle.getAttribute("data-key")!;
        const ins = handle.getAttribute("data-insert");
        this.dragging = ins !== null ? { key, index: Number(ins), at: this.toLatLng(x, y), insert: true } : { key, index: Number(handle.getAttribute("data-index")), at: this.toLatLng(x, y), insert: false };
        e.preventDefault();
      } else if (f && this.tool === "look") {
        const key = f.getAttribute("data-key")!;
        const feat = this.features.find((q) => q.key === key);
        if (feat?.kind === "pin" && feat.movable?.[0]) this.dragging = { key, index: 0, at: [...feat.points[0]!], insert: false };
        else if (feat?.kind === "circle" && feat.movable?.[0] && key === this.selected) this.dragging = { key, index: 0, at: [...feat.points[0]!], insert: false };
      }
    };
    const onMove = (e: PointerEvent) => {
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [x, y] = local(e);
      if (pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
        const r = el.getBoundingClientRect();
        const mx = (a!.x + b!.x) / 2 - r.left;
        const my = (a!.y + b!.y) / 2 - r.top;
        this.zoomBy(pinch.zoom + Math.log2(dist / pinch.dist) - this.zoom, mx, my);
        return;
      }
      if (this.tool !== "look" && this.draft) {
        this.hover = this.toLatLng(x, y);
        this.draw();
      }
      if (!down) return;
      if (!down.moved && Math.hypot(x - down.x, y - down.y) < MOVE_SLOP) return;
      down.moved = true;
      if (this.dragging) {
        this.dragging = { ...this.dragging, at: this.toLatLng(x, y) };
        el.classList.add("is-dragging");
        this.draw();
        return;
      }
      el.classList.add("is-panning");
      this.center = unproject(down.cx - (x - down.x), down.cy - (y - down.y), this.zoom);
      this.draw();
    };
    const onUp = (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (pinch) {
        if (this.pointers.size < 2) pinch = null;
        this.moved();
        return;
      }
      el.classList.remove("is-panning", "is-dragging");
      const was = down;
      down = null;
      const drag = this.dragging;
      this.dragging = null;
      if (!was) return;
      if (e.type === "pointercancel") {
        // A press the system took away moves no pin and is no click: the map is drawn as it was.
        if (was.moved && !drag) this.moved();
        else this.draw();
        return;
      }
      const [x, y] = local(e);
      if (drag && was.moved) {
        const at = this.toLatLng(x, y);
        if (drag.insert) this.opts.onInsert?.(drag.key, drag.index, at);
        else this.opts.onMove?.(drag.key, drag.index, at);
        this.draw();
        return;
      }
      if (was.moved) {
        this.moved();
        return;
      }
      if (this.tool !== "look") {
        this.opts.onClick?.(this.toLatLng(x, y));
        return;
      }
      const f = was.target?.closest?.(".selfp-map-f");
      this.select(f ? f.getAttribute("data-key") : null);
      this.draw();
    };
    const onWheel = (e: WheelEvent) => {
      // Only a wheel over a focused map, or with Ctrl, zooms: scrolling the page must not get caught.
      if (!e.ctrlKey && this.doc.activeElement !== el && !el.contains(this.doc.activeElement)) {
        this.root.classList.add("is-hinting");
        const win = this.doc.defaultView;
        if (win) {
          win.clearTimeout(this.hintTimer);
          this.hintTimer = win.setTimeout(() => this.root.classList.remove("is-hinting"), 1100);
        }
        return;
      }
      e.preventDefault();
      const [x, y] = local(e);
      this.zoomBy(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022), x, y);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element) !== el) return;
      const step = 80;
      const pan = (dx: number, dy: number) => {
        const [cx, cy] = project(this.center, this.zoom);
        this.center = unproject(cx + dx, cy + dy, this.zoom);
        this.draw();
        this.moved();
      };
      if (e.key === "ArrowLeft") pan(-step, 0);
      else if (e.key === "ArrowRight") pan(step, 0);
      else if (e.key === "ArrowUp") pan(0, -step);
      else if (e.key === "ArrowDown") pan(0, step);
      else if (e.key === "+" || e.key === "=") this.zoomBy(1);
      else if (e.key === "-" || e.key === "_") this.zoomBy(-1);
      else if (e.key === "0") this.fitAll(true);
      else if (e.key === "Enter" && this.draft) this.opts.onFinish?.(false);
      else if (e.key === "Escape" && this.draft) this.opts.onFinish?.(true);
      else if (e.key === "Escape") this.select(null);
      else if (e.key === "n" || e.key === "p") {
        // Next and previous thing, so the map can be read without a mouse.
        if (!this.features.length) return;
        const i = this.features.findIndex((f) => f.key === this.selected);
        const j = e.key === "n" ? (i + 1) % this.features.length : (i - 1 + this.features.length) % this.features.length;
        this.select(this.features[j]!.key);
      } else return;
      e.preventDefault();
    };
    const onDbl = (e: MouseEvent) => {
      if ((e.target as Element).closest(".selfp-map-card,.selfp-map-zoom,.selfp-map-tools")) return;
      if (this.tool !== "look") return;
      const [x, y] = local(e);
      this.zoomBy(e.shiftKey ? -1 : 1, x, y);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("keydown", onKey);
    el.addEventListener("dblclick", onDbl);
    el.addEventListener("pointerleave", () => {
      if (this.hover) {
        this.hover = null;
        this.draw();
      }
    });
    this.cleanup.push(() => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("dblclick", onDbl);
    });
  }
}

function midpoint(xy: [number, number][]): [number, number] {
  let total = 0;
  for (let i = 1; i < xy.length; i++) total += Math.hypot(xy[i]![0] - xy[i - 1]![0], xy[i]![1] - xy[i - 1]![1]);
  let half = total / 2;
  for (let i = 1; i < xy.length; i++) {
    const a = xy[i - 1]!;
    const b = xy[i]!;
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (seg >= half && seg > 0) return [a[0] + ((b[0] - a[0]) * half) / seg, a[1] + ((b[1] - a[1]) * half) / seg];
    half -= seg;
  }
  return xy[0]!;
}

function centroid(xy: [number, number][]): [number, number] {
  let x = 0, y = 0;
  for (const p of xy) {
    x += p[0];
    y += p[1];
  }
  return [x / xy.length, y / xy.length];
}

export function centerOf(points: readonly LatLng[]): [number, number] {
  let a = 0, b = 0;
  for (const p of points) {
    a += p[0];
    b += p[1];
  }
  return [a / Math.max(1, points.length), b / Math.max(1, points.length)];
}

/** Points around a circle, for fitting the view to it. */
function circlePoints(c: LatLng, r: number, n: number): LatLng[] {
  const out: LatLng[] = [];
  const dLat = r / 111320;
  const dLng = r / (111320 * Math.cos((c[0] * Math.PI) / 180));
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI;
    out.push([c[0] + dLat * Math.sin(t), c[1] + dLng * Math.cos(t)]);
  }
  return out;
}
