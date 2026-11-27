/**
 * The `map` block (D219): places, routes, areas and circles written one a line, drawn on a map
 * you can move. Where the host lets plugins write back (D83) the map is also the editor: drag a
 * pin, drag a route's points, pick a tool and click to add a place, a route, an area or a
 * circle, rename and recolour in the strip under the map, drop a GeoJSON file in. Every change
 * is a change to the block's text, one undo step.
 */

import type { ClientPlugin, EditHost, HydrateContext } from "selfscribe/client";
import { editsFor, h, icon, isDark, onThemeChange, prepare, sourceOf } from "../dom.js";
import { locate } from "../poll.js";
import { formatDistance, formatLatLng, pathLength, polygonArea, formatArea, type Camera, type LatLng, type Units } from "./geo.js";
import {
  allPlaces,
  appendLine,
  colorOf,
  COLORS,
  freshName,
  fromGeoJSON,
  lineOf,
  PALETTE,
  parseMap,
  replaceLine,
  resolve,
  toGeoJSON,
  type Item,
  type MapSpec,
  type Shape,
} from "./parse.js";
import { MapView, type Feature, type Tool } from "./render.js";
import { findShape, forgetShapes, loadShapes, nearestShapes, PACKS_CHANGED, simplified, type PackName, type ShapeIndex } from "./shapes.js";
import { outlineFeature, packLine, type Wanted } from "./outlines.js";
import { consentParts } from "./consent.js";
import { searchPlaces, type Place } from "./places.js";
import { onLinks, picks, recordsKey, viewNamed, windows, type LinkedView } from "../view/links.js";
import { geoOf, parseDate, daysFromCivil, placeCells, placeOf, type GeoCols, type Row } from "../view/model.js";

export const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_CREDIT = "© OpenStreetMap contributors";
const CONSENT_KEY = "selfp-map-tiles";

export interface MapSettings {
  tiles?: unknown;
  "tile-url"?: unknown;
  height?: unknown;
  units?: unknown;
  labels?: unknown;
}

let consented = false;

/** Whether street pictures may load: the setting, else what the reader said once. */
export function tilesAllowed(setting: string): boolean {
  if (setting === "never") return false;
  if (setting === "always" || consented) return true;
  try {
    return globalThis.localStorage?.getItem(CONSENT_KEY) === "yes";
  } catch {
    return false;
  }
}

export function allowTiles(): void {
  consented = true;
  try {
    globalThis.localStorage?.setItem(CONSENT_KEY, "yes");
  } catch {
    /* private window: this page only */
  }
}

/** The host's tile URL setting, only `https:` templates with all three of `{z}`, `{x}`, `{y}`. */
export function tileTemplate(v: unknown): string {
  const t = typeof v === "string" ? v.trim() : "";
  return /^https:\/\/[^\s]+$/.test(t) && t.includes("{z}") && t.includes("{x}") && t.includes("{y}") ? t : OSM_TILES;
}

export function tileHost(url: string): string {
  try {
    return new URL(url.replace(/\{[a-z]\}/g, "0")).host;
  } catch {
    return "the tile server";
  }
}

/** The inspector's fields as they are: what is typed in them, and which one has the focus. */
interface Field {
  key: string;
  name: string;
  note: string;
  focus: "name" | "note" | null;
}

/** What a map remembers between drawings of the same block (the text changed under it). */
const memory = new Map<string, { camera: Camera; selected: string | null; tool: Tool; at: number; field?: Field }>();
const bodies = new WeakMap<Element, string>();

export function featuresOf(spec: MapSpec, editable: boolean): Feature[] {
  const out: Feature[] = [];
  let n = 0;
  for (const it of spec.items) {
    const color = colorOf(it.color, PALETTE[n++ % PALETTE.length]!);
    const key = `L${it.line}`;
    if (it.type === "pin") out.push({ key, kind: "pin", label: it.label, color, note: it.note, points: [it.at], movable: [editable] });
    else if (it.type === "circle") out.push({ key, kind: "circle", label: it.label, color, note: it.note, points: [it.at], radius: it.radius, movable: [editable] });
    else if (it.type === "route" || it.type === "area") {
      const pts: LatLng[] = [];
      const movable: boolean[] = [];
      for (const p of it.points) {
        const at = resolve(spec, p);
        if (!at) continue;
        pts.push(at);
        movable.push(editable && "at" in p);
      }
      const min = it.type === "area" ? 3 : 2;
      if (pts.length >= min) out.push({ key, kind: it.type, label: it.label, color, note: it.note, points: pts, movable, growable: editable && pts.length === it.points.length });
    }
  }
  return out;
}

/** The packs a map's lines read (D257); `shade` reads regions too when the reader has them. */
export function packsWanted(spec: MapSpec): { need: PackName[]; quiet: PackName[] } {
  const need = new Set<PackName>();
  const quiet = new Set<PackName>();
  for (const it of spec.items) {
    if (it.type === "outline") need.add(it.keyword === "country" ? "countries" : "regions");
    if (it.type === "shade") {
      need.add("countries");
      quiet.add("regions");
    }
  }
  return { need: [...need], quiet: [...quiet].filter((p) => !need.has(p)) };
}

/** What a map's outlines draw, with the packs it has: features, lines whose names match nothing, and what waits for a pack. */
export interface OutlinesDrawn {
  features: Feature[];
  problems: MapSpec["problems"];
  wanted: Wanted[];
}

/**
 * The outlines of a map's `country`, `region` and `shade` lines (D257), from the packs read so
 * far (`undefined`: still being read, `null`: the reader does not have it). A name that matches
 * nothing is a problem on its line, with the nearest names offered.
 */
export function outlineFeatures(spec: MapSpec, packs: Partial<Record<PackName, ShapeIndex | null>>): OutlinesDrawn {
  const features: Feature[] = [];
  const problems: MapSpec["problems"] = [];
  const wanted = new Map<PackName, string[]>();
  const want = (p: PackName, name: string) => {
    if (packs[p] === null) wanted.set(p, [...(wanted.get(p) ?? []), name]);
  };
  const miss = (it: Item, what: string, names: string[], idx: ShapeIndex) => {
    const near = names.length === 1 ? nearestShapes(idx, names[0]!) : [];
    const list = names.map((n) => `“${n}”`).join(", ");
    problems.push({ line: it.line, text: lineOf(it), why: `no ${what} called ${list}${near.length ? `: did you mean ${near.join(", ")}?` : ""}` });
  };
  spec.items.forEach((it, n) => {
    if (it.type === "outline") {
      const pack: PackName = it.keyword === "country" ? "countries" : "regions";
      const idx = packs[pack];
      if (!idx) return want(pack, it.label);
      const e = findShape(idx, it.label);
      if (!e) return miss(it, it.keyword, [it.label], idx);
      features.push(outlineFeature(e, `L${it.line}`, it.label, colorOf(it.color, PALETTE[n % PALETTE.length]!), { note: it.note }));
      return;
    }
    if (it.type !== "shade") return;
    const idx = packs.countries;
    if (!idx) return void it.values.forEach((v) => want("countries", v.name));
    const base = colorOf(it.color, "#0090ff");
    const lost: string[] = [];
    // The range is that of the names drawn: one that matches nothing does not pale the others.
    const found = it.values.map((v) => findShape(idx, v.name) ?? (packs.regions ? findShape(packs.regions, v.name) : null));
    const nums = it.values.filter((_, k) => found[k]).map((v) => v.value);
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    it.values.forEach((v, k) => {
      const e = found[k];
      if (!e) return void lost.push(v.name);
      const share = hi > lo ? (v.value - lo) / (hi - lo) : 1;
      features.push(outlineFeature(e, `L${it.line}#${k}`, v.name, base, { shaded: true, share, note: it.note, facts: [[it.label || "Value", v.text]] }));
    });
    if (lost.length) miss(it, packs.regions ? "country or region" : "country", lost, idx);
  });
  return { features, problems, wanted: [...wanted].map(([pack, names]) => ({ pack, names })) };
}

/** "4 places · a route of 2.4 km · an area of 3.1 ha" */
export function summary(spec: MapSpec, units: Units): string {
  const pins = spec.items.filter((i) => i.type === "pin").length;
  const parts: string[] = [];
  if (pins) parts.push(`${pins} ${pins === 1 ? "place" : "places"}`);
  const routes = spec.items.filter((i): i is Shape => i.type === "route");
  if (routes.length) {
    const m = routes.reduce((s, r) => s + pathLength(r.points.map((p) => resolve(spec, p)).filter((p): p is [number, number] => !!p)), 0);
    parts.push(routes.length === 1 ? `a route of ${formatDistance(m, units)}` : `${routes.length} routes, ${formatDistance(m, units)} in all`);
  }
  const areas = spec.items.filter((i): i is Shape => i.type === "area");
  if (areas.length) {
    const m2 = areas.reduce((s, r) => s + polygonArea(r.points.map((p) => resolve(spec, p)).filter((p): p is [number, number] => !!p)), 0);
    parts.push(areas.length === 1 ? `an area of ${formatArea(m2, units)}` : `${areas.length} areas, ${formatArea(m2, units)} in all`);
  }
  const circles = spec.items.filter((i) => i.type === "circle").length;
  if (circles) parts.push(`${circles} ${circles === 1 ? "circle" : "circles"}`);
  const countries = spec.items.filter((i) => i.type === "outline" && i.keyword === "country").length;
  if (countries) parts.push(`${countries} ${countries === 1 ? "country" : "countries"}`);
  const regions = spec.items.filter((i) => i.type === "outline" && i.keyword !== "country").length;
  if (regions) parts.push(`${regions} ${regions === 1 ? "region" : "regions"}`);
  for (const i of spec.items) if (i.type === "shade") parts.push(`${i.values.length} shaded${i.label ? ` by ${i.label.toLowerCase()}` : ""}`);
  return parts.join(" · ");
}

const TOOLS: { tool: Tool; label: string; tip: string; glyph: string }[] = [
  { tool: "look", label: "Move", tip: "Look around; drag things to move them", glyph: "hand" },
  { tool: "pin", label: "Place", tip: "Click the map to add a place", glyph: "map-pin" },
  { tool: "route", label: "Route", tip: "Click point after point; Enter or click the last point again to finish", glyph: "route" },
  { tool: "area", label: "Area", tip: "Click around it; click the first point or press Enter to close", glyph: "pentagon" },
  { tool: "circle", label: "Circle", tip: "Click the middle", glyph: "circle" },
];

export function createMapClient(settings: MapSettings): ClientPlugin {
  const tileSetting = String(settings.tiles ?? "ask");
  const url = tileTemplate(settings["tile-url"]);
  const units: Units = settings.units === "imperial" ? "imperial" : "metric";
  const height = Math.max(160, Math.min(1200, Number(settings.height) || 400));
  const labels = settings.labels === "on" || settings.labels === "off" ? settings.labels : "auto";
  return {
    name: "map",
    hydrate(element: Element, ctx: HydrateContext) {
      const doc = prepare(element, "map");
      const src = bodies.get(element) ?? sourceOf(element);
      bodies.set(element, src);
      // An island in an editable page (Write mode): its buttons and fields are its own, not the
      // page's text (a tap on one must not put a caret there or open the phone's keyboard).
      element.setAttribute("contenteditable", "false");
      element.setAttribute("data-self-interactive", "");
      const edits = !element.closest("[data-self-readonly]") ? editsFor(element, ctx) : undefined;
      const stop = drawMap(doc, element, src, { edits, root: ctx.root, tileSetting, url, units, height, labels });
      // A static copy (an export, D257) is taken once its outlines are drawn, so it carries them.
      const ready = readyOf.get(element);
      if (ready && element.closest("[data-self-static]")) return ready.then(() => stop, () => stop);
      return stop;
    },
  };
}

interface Env {
  edits?: EditHost;
  root: ParentNode;
  tileSetting: string;
  url: string;
  units: Units;
  height: number;
  labels: "auto" | "on" | "off";
}

function drawMap(doc: Document, element: Element, src: string, env: Env): () => void {
  let text = src;
  let spec = parseMap(text);
  const editable = !!env.edits;
  const twins = () => Array.from(env.root.querySelectorAll('[data-self-plugin="map"]'));
  const memKey = `${twins().indexOf(element)}`;
  const kept = memory.get(memKey);
  const units = spec.units ?? env.units;
  const tilesWanted = spec.tiles ?? "streets";
  const tilesKind = (): "streets" | "light" | "dark" | "none" =>
    tilesWanted === "none" || !tilesAllowed(env.tileSetting) ? "none" : tilesWanted === "streets" && isDark(element) ? "dark" : tilesWanted;

  const fig = h(doc, "figure", { class: "selfp-map-root" });
  const head = h(doc, "div", { class: "selfp-map-head" });
  const title = h(doc, "div", { class: "selfp-map-title" }, spec.title);
  const toolbar = h(doc, "div", { class: "selfp-map-tools", role: "toolbar", "aria-label": "Map tools" });
  head.append(title, toolbar);
  const inspector = h(doc, "div", { class: "selfp-map-inspect", hidden: "" });
  const foot = h(doc, "figcaption", { class: "selfp-map-foot" });
  const problems = h(doc, "div", { class: "selfp-map-problems", hidden: "" });
  const status = h(doc, "div", { class: "selfp-map-status", "aria-live": "polite" });

  let tool: Tool = "look";
  let draft: LatLng[] = [];

  const view = new MapView(doc, {
    height: spec.height ?? env.height,
    units,
    tiles: tilesKind(),
    tileUrl: env.url,
    attribution: env.url === OSM_TILES ? OSM_CREDIT : tileHost(env.url),
    camera: spec.center ? { center: spec.center, zoom: spec.zoom ?? 13 } : kept?.camera ?? null,
    label: spec.title ? `Map: ${spec.title}` : "Map",
    labels: env.labels,
    onCamera: (c) => remember({ camera: c }),
    onSelect: (key) => {
      remember({ selected: key });
      showInspector(key);
      const lr = key ? layerRows.get(key) : null;
      if (lr) lr.view.pickRecord(lr.row.index);
    },
    onMove: (key, index, at) => {
      const lr = layerRows.get(key);
      if (lr) void lr.view.write("Move on the map", lr.row, placeCells(lr.g, at));
      else void moveTo(key, index, at);
    },
    actions: (f) => {
      const lr = layerRows.get(f.key);
      if (!lr) return [];
      return [{ label: "Open record", run: () => {
        lr.view.openSheet("edit", lr.row, {});
        lr.view.el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      } }];
    },
    onInsert: (key, index, at) => void insertAt(key, index, at),
    onClick: (at) => void clicked(at),
    onFinish: (cancel) => void finish(cancel),
  });

  function remember(part: Partial<{ camera: Camera; selected: string | null; tool: Tool; field: Field }>): void {
    const was = memory.get(memKey) ?? { camera: view.camera(), selected: null, tool: "look" as Tool, at: 0 };
    memory.set(memKey, { ...was, ...part, at: Date.now() });
  }

  // ---- toolbar
  const toolButtons = new Map<Tool, HTMLElement>();
  if (editable) {
    for (const t of TOOLS) {
      const b = h(doc, "button", { type: "button", class: "selfp-map-tool", "aria-pressed": String(t.tool === "look"), title: t.tip, "data-tool": t.tool }, icon(doc, t.glyph, "selfp-icon selfp-map-glyph"), t.label);
      b.addEventListener("click", () => setTool(tool === t.tool && t.tool !== "look" ? "look" : t.tool));
      toolButtons.set(t.tool, b);
      toolbar.append(b);
    }
    toolbar.append(h(doc, "span", { class: "selfp-map-sep", "aria-hidden": "true" }));
  }
  const geo = h(doc, "button", { type: "button", class: "selfp-map-tool", title: "Save the map as GeoJSON, for other map tools" }, icon(doc, "download", "selfp-icon selfp-map-glyph"), "GeoJSON");
  geo.addEventListener("click", () => exportGeo());
  toolbar.append(geo);
  if (editable) {
    const pick = h(doc, "input", { type: "file", accept: ".geojson,.json,application/geo+json,application/json", hidden: "" }) as HTMLInputElement;
    const imp = h(doc, "button", { type: "button", class: "selfp-map-tool", title: "Add the places, lines and shapes of a GeoJSON file" }, icon(doc, "upload", "selfp-icon selfp-map-glyph"), "Import");
    imp.addEventListener("click", () => pick.click());
    pick.addEventListener("change", async () => {
      const f = pick.files?.[0];
      if (f) await importGeo(await f.text());
      pick.value = "";
    });
    toolbar.append(imp, pick);
  }

  // ---- find a place by name (D227): built in, nothing asked of the network
  const find = h(doc, "div", { class: "selfp-map-find" });
  const findInput = h(doc, "input", { type: "search", class: "selfp-map-find-in", placeholder: "Find a place", "aria-label": "Find a place", autocomplete: "off", role: "combobox", "aria-expanded": "false", "aria-autocomplete": "list" }) as HTMLInputElement;
  const findList = h(doc, "div", { class: "selfp-map-find-list", role: "listbox", hidden: "" });
  find.append(icon(doc, "search", "selfp-icon selfp-map-find-glyph"), findInput, findList);
  head.insertBefore(find, toolbar);
  let found: Place[] = [];
  let at = 0;
  const showFound = (): void => {
    findList.replaceChildren();
    findList.hidden = found.length === 0;
    findInput.setAttribute("aria-expanded", String(!findList.hidden));
    found.forEach((p, i) => {
      const row = h(doc, "div", { class: `selfp-map-find-row${i === at ? " is-on" : ""}`, role: "option", "aria-selected": String(i === at) });
      const go = h(doc, "button", { type: "button", class: "selfp-map-find-go", tabindex: "-1" }, h(doc, "span", {}, p.name), h(doc, "span", { class: "selfp-map-find-where" }, p.kind === "country" ? "country" : p.country));
      go.addEventListener("click", () => goToPlace(p));
      row.append(go);
      if (editable) {
        const add = h(doc, "button", { type: "button", class: "selfp-map-find-add", title: `Add ${p.name} to the map`, tabindex: "-1" }, icon(doc, "plus", "selfp-icon"), "Add");
        add.addEventListener("click", () => void addPlace(p));
        row.append(add);
      }
      findList.append(row);
    });
  };
  const closeFind = (): void => {
    found = [];
    showFound();
  };
  function goToPlace(p: Place): void {
    view.goTo(p.at, p.kind === "country" ? 5 : 12);
    findInput.value = "";
    closeFind();
  }
  async function addPlace(p: Place): Promise<void> {
    // `Porto` alone when the name is free; else `Porto 2 @ Porto`.
    const taken = spec.items.some((i) => i.label.toLowerCase() === p.name.toLowerCase());
    const line = taken ? `${freshName(spec, p.name)} @ ${p.name}` : p.name;
    const next = appendLine(text, line);
    findInput.value = "";
    closeFind();
    view.goTo(p.at, Math.max(view.camera().zoom, p.kind === "country" ? 5 : 11));
    await write(next, "Map: add a place", `L${lineCount(next) - 1}`);
  }
  findInput.addEventListener("input", () => {
    found = searchPlaces(findInput.value, 7);
    at = 0;
    showFound();
  });
  findInput.addEventListener("keydown", (e) => {
    const k = (e as KeyboardEvent).key;
    e.stopPropagation();
    if (k === "ArrowDown" || k === "ArrowUp") {
      e.preventDefault();
      if (found.length) at = (at + (k === "ArrowDown" ? 1 : found.length - 1)) % found.length;
      showFound();
    } else if (k === "Enter") {
      e.preventDefault();
      const p = found[at];
      if (!p) return;
      // Enter goes there; with Ctrl (or Cmd) it is added to the map too.
      if (((e as KeyboardEvent).ctrlKey || (e as KeyboardEvent).metaKey) && editable) void addPlace(p);
      else goToPlace(p);
    } else if (k === "Escape") {
      findInput.value = "";
      closeFind();
    }
  });
  findInput.addEventListener("blur", () => setTimeout(() => {
    if (!find.contains(doc.activeElement)) closeFind();
  }, 150));
  for (const type of ["pointerdown", "wheel", "dblclick"]) find.addEventListener(type, (e) => e.stopPropagation());

  function setTool(t: Tool): void {
    tool = t;
    draft = [];
    view.setDraft(t, null);
    view.setTool(t);
    for (const [k, b] of toolButtons) b.setAttribute("aria-pressed", String(k === t));
    remember({ tool: t });
    const tip = TOOLS.find((x) => x.tool === t)!;
    say(t === "look" ? "" : tip.tip + ". Escape stops.");
  }

  function say(msg: string, bad = false): void {
    status.textContent = msg;
    status.classList.toggle("is-bad", bad);
  }

  // ---- consent for street pictures
  const consent = h(doc, "div", { class: "selfp-map-consent" });
  const refreshConsent = () => {
    const show = tilesWanted !== "none" && env.tileSetting !== "never" && !tilesAllowed(env.tileSetting);
    consent.hidden = !show;
    if (!show) return;
    consent.replaceChildren(
      ...consentParts(doc, tileHost(env.url), () => {
        allowTiles();
        consent.hidden = true;
        view.setTiles(tilesKind(), env.url, env.url === OSM_TILES ? OSM_CREDIT : tileHost(env.url));
        // Every other map on the page follows.
        for (const other of twins()) other.dispatchEvent(new CustomEvent("selfp-map-tiles"));
      }),
    );
  };
  const onTiles = () => {
    refreshConsent();
    view.setTiles(tilesKind(), env.url, env.url === OSM_TILES ? OSM_CREDIT : tileHost(env.url));
  };
  element.addEventListener("selfp-map-tiles", onTiles);
  const offTheme = onThemeChange(doc, onTiles);
  refreshConsent();

  // ---- drop a GeoJSON file on the map
  if (editable) {
    view.root.addEventListener("dragover", (e) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        e.stopPropagation();
        view.root.classList.add("is-drop");
      }
    });
    view.root.addEventListener("dragleave", () => view.root.classList.remove("is-drop"));
    view.root.addEventListener("drop", async (e) => {
      const f = e.dataTransfer?.files?.[0];
      view.root.classList.remove("is-drop");
      if (!f || !/\.(geo)?json$/i.test(f.name)) return;
      e.preventDefault();
      e.stopPropagation();
      await importGeo(await f.text());
    });
  }

  // ---- layers: a table's records on this map (D221)
  const layerRows = new Map<string, { view: LinkedView; row: Row; g: GeoCols }>();
  let layerNotes: string[] = [];
  let layerCount = 0;
  const shownPick = new Map<string, number | null>();
  function layerFeatures(): Feature[] {
    layerRows.clear();
    layerNotes = [];
    const out: Feature[] = [];
    let colourAt = spec.items.length;
    spec.layers.forEach((L, li) => {
      const v = viewNamed(L.name);
      if (!v) {
        layerNotes.push(`layer ${L.name}: no view of it on this page yet (a data block or a view: line shows it)`);
        return;
      }
      const cols = v.p.columns;
      const g = geoOf(cols, v.rows.map((r) => r.cells));
      if (!g) {
        layerNotes.push(`layer ${L.name}: no columns with places (lat and lng, or one of lat, lng)`);
        return;
      }
      const geo = "both" in g ? [g.both] : [g.lat, g.lng];
      const by = L.by ? cols.findIndex((c) => c.name.toLowerCase() === L.by!.toLowerCase()) : cols.findIndex((c) => c.type === "choice");
      if (L.by && by < 0) layerNotes.push(`layer ${L.name}: no column ${L.by}`);
      const label = cols.findIndex((c, i) => !geo.includes(i) && c.type !== "number");
      const when = cols.findIndex((c, i) => c.type === "date" && i !== by);
      const w = windows.get(recordsKey(v.p)) ?? null;
      const colours = new Map<string, string>();
      for (const c of by >= 0 ? (cols[by]!.choices ?? []) : []) colours.set(c, PALETTE[colours.size % PALETTE.length]!);
      const base = PALETTE[colourAt++ % PALETTE.length]!;
      for (const r of v.rows) {
        const at = placeOf(g, r.cells);
        if (!at) continue;
        const key = `D${li}:${r.index}`;
        layerRows.set(key, { view: v, row: r, g });
        // The colour every view of these records gives it (D259), when the layer says no other `by`.
        let color = (!L.by && v.toneOf?.(r)) || base;
        if (by >= 0 && (L.by || !v.toneOf?.(r))) {
          const val = (r.cells[by] ?? "").trim() || "—";
          if (!colours.has(val)) colours.set(val, PALETTE[colours.size % PALETTE.length]!);
          color = colours.get(val)!;
        }
        let dim = false;
        if (w && when >= 0) {
          const d = parseDate(r.cells[when] ?? "");
          if (d) {
            const day = daysFromCivil(...d.ymd);
            dim = day < w[0] || day > w[1];
          }
        }
        const facts: [string, string][] = cols
          .map((c, i) => [c.name, r.cells[i] ?? ""] as [string, string])
          .filter(([, val], i) => i !== label && !geo.includes(i) && val.trim())
          .slice(0, 5);
        out.push({ key, kind: "pin", label: label >= 0 ? (r.cells[label] ?? "") : "", color, points: [at], movable: [!v.readonly], facts, dim });
      }
    });
    return out;
  }

  // ---- outlines from the packs the reader has (D257): read once, never fetched here
  let packs: Partial<Record<PackName, ShapeIndex | null>> = {};
  let drawn: OutlinesDrawn = { features: [], problems: [], wanted: [] };
  let packsShown = "";
  let packBox = h(doc, "div", { class: "selfp-map-packs", hidden: "" });
  let outlinesFitted = false;
  /** Reads the packs this map's lines use, then draws again; `fresh` reads them anew. */
  function readPacks(fresh: boolean): Promise<void> {
    const { need, quiet } = packsWanted(spec);
    if (!need.length) return Promise.resolve();
    if (fresh) packs = {};
    return Promise.all([...need, ...quiet].map(async (p) => [p, await loadShapes(element, p)] as const)).then((got) => {
      packs = Object.fromEntries(got);
      if (!fig.isConnected && !element.isConnected) return;
      // The first outlines to arrive are fitted, as a layer's records are, unless the map says where to look.
      const fit = !outlinesFitted && !spec.center && !kept && got.some(([, x]) => x);
      if (fit) outlinesFitted = true;
      paint(fit);
    });
  }

  // ---- what is drawn
  function paint(refit: boolean): void {
    title.textContent = spec.title;
    title.hidden = !spec.title;
    const fromLayers = layerFeatures();
    // The first time a layer's records arrive (its view is drawn after this map), the map fits them.
    const fitLayers = fromLayers.length > 0 && layerCount === 0 && !spec.center && !kept;
    layerCount = fromLayers.length;
    drawn = outlineFeatures(spec, packs);
    view.setFeatures([...drawn.features, ...featuresOf(spec, editable), ...fromLayers], refit || fitLayers);
    // What waits for a pack: one quiet line, asked again only when that changes.
    const waiting = JSON.stringify(drawn.wanted);
    if (waiting !== packsShown) {
      packsShown = waiting;
      packBox.replaceWith((packBox = packLine(doc, element, drawn.wanted, editable && !element.closest("[data-self-static]"), () => void readPacks(true))));
    }
    const sum = summary(spec, units);
    const chips = h(doc, "div", { class: "selfp-map-legend" });
    let n = 0;
    for (const it of spec.items) {
      const color = colorOf(it.color, it.type === "shade" ? "#0090ff" : PALETTE[n % PALETTE.length]!);
      n++;
      const words = it.type === "shade" ? shadeChip(it.label, it.values.map((v) => v.value)) : it.label || "(no name)";
      const c = h(doc, "button", { type: "button", class: `selfp-map-chip is-${it.type}`, style: `--f:${color}` }, h(doc, "i", { "aria-hidden": "true" }), words);
      c.addEventListener("click", () => view.select(it.type === "shade" ? `L${it.line}#0` : `L${it.line}`));
      chips.append(c);
    }
    // A chip per layer: its name and how many of its records are on the map.
    spec.layers.forEach((L, li) => {
      const n = [...layerRows.keys()].filter((k) => k.startsWith(`D${li}:`)).length;
      const c = h(doc, "button", { type: "button", class: "selfp-map-chip is-layer", title: `Records of ${L.name}` }, h(doc, "i", { "aria-hidden": "true" }), `${L.name} · ${n}`);
      c.addEventListener("click", () => view.fitAll(true));
      chips.append(c);
    });
    const recordsShown = layerRows.size ? `${layerRows.size} ${layerRows.size === 1 ? "record" : "records"}` : "";
    const joined = [sum, recordsShown].filter(Boolean).join(" · ");
    const line = joined.charAt(0).toUpperCase() + joined.slice(1);
    foot.replaceChildren(h(doc, "span", { class: "selfp-map-sum" }, line || (editable ? "Nothing on this map yet: pick Place and click the map." : "Nothing on this map yet.")), chips);
    const bad = [...spec.problems, ...drawn.problems].sort((a, b) => a.line - b.line);
    if (bad.length || layerNotes.length) {
      problems.hidden = false;
      problems.replaceChildren(
        ...(bad.length
          ? [
              h(doc, "strong", {}, bad.length === 1 ? "One line is not on the map: " : `${bad.length} lines are not on the map: `),
              ...bad.slice(0, 4).map((p) => h(doc, "span", { class: "selfp-map-problem" }, h(doc, "code", {}, `${p.line + 1}: ${p.text}`), ` (${p.why})`)),
            ]
          : []),
        ...layerNotes.map((n) => h(doc, "span", { class: "selfp-map-problem" }, n)),
      );
    } else problems.hidden = true;
  }

  // ---- the inspector: name, colour, note, delete, for the picked thing
  function showInspector(key: string | null): void {
    const it = key ? itemOf(key) : null;
    if (!editable || !it) {
      inspector.hidden = true;
      inspector.replaceChildren();
      return;
    }
    const name = h(doc, "input", { type: "text", class: "selfp-map-in-name", value: it.label, "aria-label": "Name", spellcheck: "false" }) as HTMLInputElement;
    const note = h(doc, "input", { type: "text", class: "selfp-map-in-note", value: it.note, placeholder: "A note", "aria-label": "Note" }) as HTMLInputElement;
    const swatches = h(doc, "div", { class: "selfp-map-swatches", role: "radiogroup", "aria-label": "Colour" });
    for (const c of ["", "red", "orange", "amber", "green", "teal", "blue", "purple", "pink", "gray"]) {
      const on = (it.color ?? "").toLowerCase() === c;
      const b = h(doc, "button", { type: "button", role: "radio", "aria-checked": String(on), class: `selfp-map-sw${c ? "" : " is-auto"}`, title: c || "No colour of its own", style: c ? `--f:${COLORS[c]}` : "" });
      b.addEventListener("click", () => void update(key!, (x) => ({ ...x, color: c || null }), "Map: colour"));
      swatches.append(b);
    }
    const commit = () => {
      const label = name.value.replace(/[@:]|->|\s--\s/g, " ").replace(/\s+/g, " ").trim();
      const nn = note.value.replace(/\s+/g, " ").trim();
      if ((label && label !== it.label) || nn !== it.note) void rename(key!, label || it.label, nn);
    };
    // Kept for this map drawn again: the engine's drawing of an edit (the place just added)
    // replaces the whole block, and a name typed meanwhile, or the focus, is not lost.
    const keep = (): void => {
      const at = doc.activeElement === name ? "name" : doc.activeElement === note ? "note" : null;
      remember({ field: { key: key!, name: name.value, note: note.value, focus: at } });
    };
    keep();
    for (const inp of [name, note]) {
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          view.select(null);
          view.root.focus();
        }
      });
      inp.addEventListener("change", commit);
      inp.addEventListener("input", keep);
      inp.addEventListener("focus", keep);
      // Taken out of the page with the old block, it keeps its word that it had the focus
      // (looked at once the removal is over: a blur may come while it is still in the page).
      inp.addEventListener("blur", () => {
        queueMicrotask(() => {
          if (inp.isConnected) keep();
        });
      });
    }
    const del = h(doc, "button", { type: "button", class: "selfp-map-in-del" }, "Delete");
    del.addEventListener("click", () => void remove(key!));
    const kind = h(doc, "span", { class: "selfp-map-in-kind" }, it.type === "pin" ? "Place" : it.type === "outline" ? it.keyword[0]!.toUpperCase() + it.keyword.slice(1) : it.type === "shade" ? "Shading" : it.type[0]!.toUpperCase() + it.type.slice(1));
    inspector.replaceChildren(kind, name, swatches, note, del);
    inspector.hidden = false;
  }

  // ---- writing
  // A shaded country's key is its line's, then `#` and its place on the line.
  const itemOf = (key: string): Item | undefined => spec.items.find((i) => `L${i.line}` === key.split("#")[0]);
  let queue: Promise<unknown> = Promise.resolve();
  function write(next: string, label: string, select?: string | null): Promise<boolean> {
    const run = async () => {
      if (!env.edits) return false;
      const ok = await propose(env.edits, element, text, next, env.root, label);
      if (ok) {
        text = next;
        bodies.set(element, next);
        spec = parseMap(next);
        if (select !== undefined) remember({ selected: select });
        paint(false);
        // A line that names a country now: its pack is read (never fetched).
        void readPacks(false);
        if (select !== undefined) view.select(select);
        else showInspector(view.selectedKey());
      } else {
        say("Not changed: the map's text has changed or cannot be written. Try again.", true);
        paint(false);
      }
      return ok;
    };
    const p = queue.then(run, run);
    queue = p.catch(() => undefined);
    return p;
  }

  function update(key: string, fn: (it: Item) => Item, label: string): Promise<boolean> {
    const it = itemOf(key);
    if (!it) return Promise.resolve(false);
    return write(replaceLine(text, it.line, lineOf(fn(it))), label, key);
  }

  function rename(key: string, label: string, note: string): Promise<boolean> {
    const it = itemOf(key);
    if (!it) return Promise.resolve(false);
    let next = replaceLine(text, it.line, lineOf({ ...it, label, note }));
    // Routes and areas that went through a renamed pin follow it.
    if (it.type === "pin" && label.toLowerCase() !== it.label.toLowerCase()) {
      for (const other of spec.items) {
        if (other.type !== "route" && other.type !== "area") continue;
        if (!other.points.some((p) => "ref" in p && p.ref.toLowerCase() === it.label.toLowerCase())) continue;
        const points = other.points.map((p) => ("ref" in p && p.ref.toLowerCase() === it.label.toLowerCase() ? { ref: label } : p));
        next = replaceLine(next, other.line, lineOf({ ...other, points }));
      }
    }
    return write(next, "Map: rename", key);
  }

  function moveTo(key: string, index: number, at: [number, number]): Promise<boolean> {
    const it = itemOf(key);
    if (!it) return Promise.resolve(false);
    if (it.type === "pin" || it.type === "circle") return update(key, (x) => ({ ...x, at } as Item), "Map: move");
    // An outline is where its country is: it does not move.
    if (it.type !== "route" && it.type !== "area") return Promise.resolve(false);
    const real = realIndex(it, index);
    if (real < 0 || !("at" in it.points[real]!)) return Promise.resolve(false);
    return update(key, (x) => ({ ...(x as Shape), points: (x as Shape).points.map((p, i) => (i === real ? { at } : p)) }), "Map: move a point");
  }

  function insertAt(key: string, index: number, at: [number, number]): Promise<boolean> {
    const it = itemOf(key);
    if (!it || (it.type !== "route" && it.type !== "area")) return Promise.resolve(false);
    const points = [...it.points];
    points.splice(index + 1, 0, { at });
    return update(key, (x) => ({ ...(x as Shape), points }), "Map: add a point");
  }

  /** A drawn point's place among the written points (points that do not resolve are skipped). */
  function realIndex(it: Shape, drawn: number): number {
    let k = -1;
    for (let i = 0; i < it.points.length; i++) {
      if (resolve(spec, it.points[i]!)) k++;
      if (k === drawn) return i;
    }
    return -1;
  }

  function remove(key: string): Promise<boolean> {
    const it = itemOf(key);
    if (!it) return Promise.resolve(false);
    view.select(null);
    return write(replaceLine(text, it.line, null), "Map: delete", null);
  }

  async function clicked(at: [number, number]): Promise<void> {
    if (tool === "pin") {
      const name = freshName(spec, "Place");
      const next = appendLine(text, `${name} @ ${formatLatLng(at)}`);
      setTool("look");
      await write(next, "Map: add a place", `L${lineCount(next) - 1}`);
      focusName();
      return;
    }
    if (tool === "circle") {
      const name = freshName(spec, "Circle");
      const r = niceRadius(view);
      const next = appendLine(text, `circle ${name} @ ${formatLatLng(at)} ${r}`);
      setTool("look");
      await write(next, "Map: add a circle", `L${lineCount(next) - 1}`);
      focusName();
      return;
    }
    if (tool === "route" || tool === "area") {
      // A click on the first point closes an area; on the last point, ends a route.
      if (draft.length) {
        const near = (p: LatLng) => {
          const a = view.toScreen(p);
          const b = view.toScreen(at);
          return Math.hypot(a[0] - b[0], a[1] - b[1]) < 10;
        };
        if ((tool === "area" && draft.length >= 3 && near(draft[0]!)) || near(draft[draft.length - 1]!)) return finish(false);
      }
      draft.push(at);
      view.setDraft(tool, draft);
      const need = tool === "area" ? 3 : 2;
      say(draft.length < need ? `Point ${draft.length}. Keep clicking.` : `Point ${draft.length}. Enter or a click on the ${tool === "area" ? "first" : "last"} point finishes; Escape stops.`);
    }
  }

  async function finish(cancel: boolean): Promise<void> {
    const kind = tool;
    const pts = draft;
    if (cancel || (kind !== "route" && kind !== "area")) {
      setTool("look");
      return;
    }
    if (pts.length < (kind === "area" ? 3 : 2)) {
      say(kind === "area" ? "An area needs three points." : "A route needs two points.", true);
      return;
    }
    const name = freshName(spec, kind === "area" ? "Area" : "Route");
    const line = kind === "area" ? `area ${name}: ${pts.map(formatLatLng).join(" / ")}` : `route ${name}: ${pts.map(formatLatLng).join(" -> ")}`;
    const next = appendLine(text, line);
    setTool("look");
    await write(next, kind === "area" ? "Map: add an area" : "Map: add a route", `L${lineCount(next) - 1}`);
    focusName();
  }

  function focusName(): void {
    const input = inspector.querySelector<HTMLInputElement>(".selfp-map-in-name");
    input?.focus();
    input?.select();
  }

  function exportGeo(): void {
    // The outlines drawn go too, simplified as they are drawn now, so the file needs no pack.
    const geo = toGeoJSON(spec) as { features: object[] };
    geo.features.unshift(...outlinesGeo(drawn.features, Math.round(view.camera().zoom)));
    const json = JSON.stringify(geo, null, 2);
    const win = doc.defaultView;
    try {
      const blob = new Blob([json], { type: "application/geo+json" });
      const a = h(doc, "a", { href: URL.createObjectURL(blob), download: `${(spec.title || "map").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").toLowerCase() || "map"}.geojson` }) as HTMLAnchorElement;
      doc.body.append(a);
      a.click();
      a.remove();
      win?.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      say("Saved as GeoJSON.");
    } catch {
      void win?.navigator.clipboard?.writeText(json).then(() => say("GeoJSON copied."));
    }
  }

  async function importGeo(json: string): Promise<void> {
    const lines = fromGeoJSON(json, spec);
    if (!lines) return say("That file is not GeoJSON.", true);
    if (!lines.length) return say("Nothing in that file could go on a map.", true);
    let next = text;
    for (const l of lines) next = appendLine(next, l);
    const ok = await write(next, "Map: import GeoJSON");
    if (ok) {
      view.fitAll(true);
      say(`Added ${lines.length} ${lines.length === 1 ? "thing" : "things"} from the file.`);
    }
  }

  fig.append(head, inspector, problems, packBox, foot, status);
  element.replaceChildren(fig);
  // The map goes between the head and the inspector.
  view.mount(fig);
  fig.insertBefore(view.root, inspector);
  // The street-map question is a strip under the map, not a box over its pins.
  fig.insertBefore(consent, inspector);
  paint(false);
  // Outlines: drawn once their packs are read. A pack got or taken away anywhere draws them again.
  // Ready once read and painted: the map paints in the next frame.
  const frame = (): Promise<void> => new Promise((r) => (doc.defaultView?.requestAnimationFrame ? doc.defaultView.requestAnimationFrame(() => r()) : setTimeout(r, 0)));
  const ready = readPacks(false).then(frame);
  const onPacks = (e: Event): void => {
    const name = (e as CustomEvent<{ name?: PackName }>).detail?.name;
    forgetShapes(name);
    void readPacks(true);
  };
  doc.addEventListener(PACKS_CHANGED, onPacks);
  readyOf.set(element, ready);
  if (kept && Date.now() - kept.at < 8000) {
    const field = kept.field;
    if (kept.selected && itemOf(kept.selected)) view.select(kept.selected);
    if (kept.tool !== "look" && editable) setTool(kept.tool);
    if (field && field.key === kept.selected && !inspector.hidden) restoreField(field);
  }

  /** The inspector's fields as they were in the map this one replaces: typed text and focus. */
  function restoreField(f: Field): void {
    const name = inspector.querySelector<HTMLInputElement>(".selfp-map-in-name");
    const note = inspector.querySelector<HTMLInputElement>(".selfp-map-in-note");
    if (!name || !note) return;
    const fresh = name.value === f.name && note.value === f.note;
    name.value = f.name;
    note.value = f.note;
    // Only when the focus went with the old block (to the page), never from somewhere else.
    const lost = !doc.activeElement || doc.activeElement === doc.body;
    const to = f.focus === "name" ? name : f.focus === "note" ? note : null;
    remember({ field: { ...f, focus: to && lost ? f.focus : null } });
    if (!to || !lost) return;
    to.focus({ preventScroll: true });
    // A name not yet changed is selected, ready to be typed over, as when the place was added.
    if (fresh) to.select();
  }
  if (!editable) toolbar.classList.add("is-read");
  // Layers follow their tables: records drawn again, a record picked elsewhere shown here.
  const offLinks = onLinks(() => {
    if (!spec.layers.length || !fig.isConnected) return;
    paint(false);
    spec.layers.forEach((L, li) => {
      const v = viewNamed(L.name);
      if (!v) return;
      const k = recordsKey(v.p);
      const p = picks.get(k) ?? null;
      if (shownPick.get(k) === p) return;
      shownPick.set(k, p);
      if (p !== null && layerRows.has(`D${li}:${p}`)) view.reveal(`D${li}:${p}`, true);
    });
  });
  return () => {
    offLinks();
    doc.removeEventListener(PACKS_CHANGED, onPacks);
    element.removeEventListener("selfp-map-tiles", onTiles);
    offTheme();
    view.destroy();
  };
}

/** When a map's outlines are drawn (a static copy waits for them before it is taken). */
const readyOf = new WeakMap<Element, Promise<void>>();

/** "Visitors 12 – 30", for a shaded line's chip. */
function shadeChip(label: string, values: readonly number[]): string {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const range = lo === hi ? String(lo) : `${lo} – ${hi}`;
  return label ? `${label} ${range}` : range;
}

/** Outlines as GeoJSON features, simplified as drawn at zoom `z`, coordinates to 4 places. */
export function outlinesGeo(features: readonly Feature[], z: number): object[] {
  const r4 = (n: number) => Math.round(n * 1e4) / 1e4;
  return features
    .filter((f) => f.kind === "outline")
    .map((f) => ({
      type: "Feature",
      properties: { name: f.label, color: f.color, ...(f.note ? { note: f.note } : {}), ...(f.facts?.[0] ? { [f.facts[0][0]]: f.facts[0][1] } : {}) },
      geometry: { type: "MultiPolygon", coordinates: (f.simplify ? f.simplify(z) : (f.rings ?? [])).map((ring) => [[...ring, ring[0]!].map(([lat, lng]) => [r4(lng), r4(lat)])]) },
    }));
}

function lineCount(text: string): number {
  return text.replace(/\s+$/, "").split(/\r?\n/).length;
}

/** About a sixth of the view's width, rounded: `250m`, `2km`. */
function niceRadius(view: MapView): string {
  const a = view.toLatLng(0, 0);
  const b = view.toLatLng(view.root.clientWidth / 6 || 100, 0);
  const m = Math.abs(b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180);
  const pow = 10 ** Math.floor(Math.log10(Math.max(1, m)));
  const nice = [1, 2, 2.5, 5, 10].map((k) => k * pow).filter((k) => k <= m).pop() ?? pow;
  return nice >= 1000 ? `${nice / 1000}km` : `${nice}m`;
}

/** Writes the block's new text through the host (one undo step). */
async function propose(edits: EditHost, element: Element, src: string, next: string, root: ParentNode, label: string): Promise<boolean> {
  const file = await edits.read(element, null);
  if (file === null) return false;
  const twins = Array.from(root.querySelectorAll('[data-self-plugin="map"]')).filter((e) => (bodies.get(e) ?? e.textContent) === src);
  const block = locate(file, src, Math.max(0, twins.indexOf(element)));
  if (!block) return false;
  const old = file.slice(block.from, block.to);
  const insert = old.includes("\r\n") ? next.replace(/\r?\n/g, "\r\n") : next;
  const from = utf8(file.slice(0, block.from));
  const to = utf8(file.slice(0, block.to));
  return edits.propose(element, { file: null, within: [from, to], changes: [{ from, to, insert, expect: old }], label });
}

function utf8(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}
