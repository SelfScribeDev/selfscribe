/**
 * The `map` block's text (D219). One thing a line, the way you would jot it down:
 *
 *   # A weekend in Lisbon
 *   Café on the pier @ 38.7075, -9.1364  red -- best pastéis in town
 *   The market @ 38.7131, -9.1453
 *   route Morning walk: Café on the pier -> The market -> 38.715, -9.14  blue
 *   area Old town: 38.711, -9.133 / 38.714, -9.127 / 38.709, -9.124  green
 *   circle Wifi @ 38.71, -9.13  300m
 *
 * Settings come first or anywhere (`tiles:`, `center:`, `zoom:`, `height:`, `units:`). A
 * route's or an area's points are pins (by name) or coordinates. A colour word or `#hex` and a
 * `-- note` may end any line. `//` starts a comment. Lines that do not read are listed, never
 * thrown away, so the text stays the record.
 */

import { formatLatLng, parseLatLng, parseLength, type LatLng, type Units } from "./geo.js";
import { findPlace, fold } from "./places.js";

export type Tiles = "streets" | "light" | "dark" | "none";

export const COLORS: Record<string, string> = {
  red: "#e5484d",
  orange: "#f76b15",
  amber: "#ffb224",
  yellow: "#f5d90a",
  lime: "#99d52a",
  green: "#30a46c",
  teal: "#12a594",
  cyan: "#05a2c2",
  blue: "#0090ff",
  indigo: "#3e63dd",
  purple: "#8e4ec6",
  pink: "#d6409f",
  brown: "#ad7f58",
  gray: "#8b8d98",
  grey: "#8b8d98",
  black: "#1c2024",
};

/** The colours a map gives things that do not name one, in turn. */
export const PALETTE = ["#0090ff", "#e5484d", "#30a46c", "#f76b15", "#8e4ec6", "#12a594", "#d6409f", "#ffb224"];

export type Point = { ref: string } | { at: [number, number] };

interface Base {
  /** 0-based line in the block. */
  line: number;
  label: string;
  /** The colour as written (`red`, `#123456`), or null. */
  color: string | null;
  note: string;
}

export interface Pin extends Base {
  type: "pin";
  at: [number, number];
  /** Whether the line starts with the word `pin`. */
  keyword: boolean;
  /** `Lunch @ Porto` (D227): the place it was put at by name, kept while it stays there. */
  place?: string;
  /** `Porto` alone on its line: the place is its own name. */
  bare?: boolean;
}

export interface Shape extends Base {
  type: "route" | "area";
  /** The word the line starts with (`route`, `path`, `line`, `area`, `region`, `zone`). */
  keyword: string;
  points: Point[];
  /** `->` or `/`, as the line separates its points. */
  sep: "->" | "/";
}

export interface Circle extends Base {
  type: "circle";
  at: [number, number];
  /** Metres. */
  radius: number;
  /** The radius as written (`300m`). */
  radiusText: string;
}

/**
 * A country or a region drawn by its outline (D257): `country Portugal green`, `region
 * Catalonia`, `state Texas`, `province Ontario`. The outline comes from a data pack.
 */
export interface Outline extends Base {
  type: "outline";
  keyword: "country" | "region" | "state" | "province";
}

/** Countries (or regions) shaded by a number (D257): `shade Visitors: Portugal 12, Spain 30`. */
export interface Shade extends Base {
  type: "shade";
  values: { name: string; value: number; text: string }[];
}

export type Item = Pin | Shape | Circle | Outline | Shade;

export interface MapSpec {
  title: string;
  tiles: Tiles | null;
  center: [number, number] | null;
  zoom: number | null;
  height: number | null;
  units: Units | null;
  items: Item[];
  /**
   * `layer visits by who` (D221): a table's records drawn on this map, from a data block, a
   * file or a database's table shown on the same page; `by` colours them.
   */
  layers: { line: number; name: string; by: string | null }[];
  /** Lines that do not read, 0-based, with why. */
  problems: { line: number; text: string; why: string }[];
}

const SETTING = /^(tiles|style|center|centre|zoom|height|units)\s*:\s*(.*)$/i;
const SHAPE = /^(route|path|line|area|region|zone)\b\s*(.*)$/i;
const NOTE = /\s+--\s+(.*)$/;

export function isColor(word: string): boolean {
  return word.toLowerCase() in COLORS || /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(word);
}

export function colorOf(c: string | null, fallback: string): string {
  if (!c) return fallback;
  return COLORS[c.toLowerCase()] ?? c;
}

/** Splits `text -- note` and a trailing colour word. */
function tail(text: string): { rest: string; color: string | null; note: string } {
  let rest = text;
  let note = "";
  const n = NOTE.exec(rest);
  if (n) {
    note = n[1]!.trim();
    rest = rest.slice(0, n.index);
  }
  rest = rest.trim();
  let color: string | null = null;
  const m = /\s+(\S+)$/.exec(rest);
  if (m && isColor(m[1]!)) {
    color = m[1]!;
    rest = rest.slice(0, m.index).trim();
  }
  return { rest, color, note };
}

export function parseMap(text: string): MapSpec {
  const spec: MapSpec = { title: "", tiles: null, center: null, zoom: null, height: null, units: null, items: [], layers: [], problems: [] };
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const later: Pin[] = [];
  let centerZoom: number | null = null;
  lines.forEach((raw, line) => {
    const t = raw.trim();
    if (!t || t.startsWith("//")) return;
    const bad = (why: string) => spec.problems.push({ line, text: t, why });
    if (/^#\s/.test(t)) {
      if (!spec.title) spec.title = t.replace(/^#\s+/, "");
      return;
    }
    const set = SETTING.exec(t);
    if (set) {
      const key = set[1]!.toLowerCase();
      const v = set[2]!.trim();
      if (key === "tiles" || key === "style") {
        const w = v.toLowerCase();
        if (w === "streets" || w === "light" || w === "dark" || w === "none") spec.tiles = w;
        else if (w === "plain" || w === "off" || w === "no") spec.tiles = "none";
        else bad("tiles are streets, light, dark or none");
      } else if (key === "center" || key === "centre") {
        const p = parseLatLng(v);
        const named = p ? null : findPlace(v);
        if (p) spec.center = p;
        else if (named) {
          spec.center = [...named.at];
          centerZoom = named.kind === "country" ? 5 : 12;
        } else bad("a center is a latitude and a longitude (38.71, -9.14) or a place's name (Lisbon)");
      } else if (key === "zoom") {
        const z = Number(v);
        if (Number.isFinite(z) && z >= 0 && z <= 19) spec.zoom = z;
        else bad("zoom is a number from 0 (the world) to 19 (a street)");
      } else if (key === "height") {
        const hgt = Number(v.replace(/px$/i, ""));
        if (Number.isFinite(hgt) && hgt >= 120 && hgt <= 1600) spec.height = hgt;
        else bad("height is in pixels, 120 to 1600");
      } else {
        const w = v.toLowerCase();
        if (w === "metric" || w === "km" || w === "m") spec.units = "metric";
        else if (w === "imperial" || w === "mi" || w === "miles") spec.units = "imperial";
        else bad("units are metric or imperial");
      }
      return;
    }
    const layer = /^layer\s+(\S.*?)(?:\s+by\s+(\S.*))?$/i.exec(t);
    if (layer && !t.includes("@")) {
      spec.layers.push({ line, name: layer[1]!.trim(), by: layer[2]?.trim() ?? null });
      return;
    }
    const sh = SHAPE.exec(t);
    if (sh && /[:]/.test(sh[2]!)) {
      const kw = sh[1]!.toLowerCase();
      const body = sh[2]!;
      const colon = body.indexOf(":");
      const label = body.slice(0, colon).trim();
      const { rest, color, note } = tail(body.slice(colon + 1));
      const sep: "->" | "/" = rest.includes("->") ? "->" : "/";
      const parts = rest.split(/\s*(?:->|\/)\s*/).map((p) => p.trim()).filter(Boolean);
      const points: Point[] = parts.map((p) => {
        const at = parseLatLng(p);
        return at ? { at } : { ref: p };
      });
      const area = kw === "area" || kw === "region" || kw === "zone";
      if (points.length < (area ? 3 : 2)) {
        bad(area ? "an area needs three points or more, separated by /" : "a route needs two points or more, separated by ->");
        return;
      }
      spec.items.push({ type: area ? "area" : "route", keyword: kw, line, label, color, note, points, sep });
      return;
    }
    // `country Portugal`, `region Catalonia` (without a colon: with one it is drawn by hand).
    const outline = /^(country|region|state|province)\s+(.+)$/i.exec(t);
    if (outline && !t.includes("@")) {
      const { rest, color, note } = tail(outline[2]!);
      if (!rest) return bad("an outline is: country Portugal, or region Catalonia");
      spec.items.push({ type: "outline", keyword: outline[1]!.toLowerCase() as Outline["keyword"], line, label: rest, color, note });
      return;
    }
    const shade = /^shade\s+(.*)$/i.exec(t);
    if (shade) {
      const { rest, color, note } = tail(shade[1]!);
      const colon = rest.indexOf(":");
      const label = colon >= 0 ? rest.slice(0, colon).trim() : "";
      const values = shadeValues(colon >= 0 ? rest.slice(colon + 1) : rest);
      if (!values.length) return bad("shading is: shade Visitors: Portugal 12, Spain 30");
      spec.items.push({ type: "shade", line, label, color, note, values });
      return;
    }
    const circ = /^circle\s+(.*)$/i.exec(t);
    if (circ) {
      const { rest, color, note } = tail(circ[1]!);
      const at = rest.lastIndexOf("@");
      if (at < 0) return bad("a circle is: circle Name @ lat, lng 300m");
      const label = rest.slice(0, at).trim();
      const m = /^(.*?)\s+(\d+(?:\.\d+)?\s*(?:m|km|mi|ft|yd))$/i.exec(rest.slice(at + 1).trim());
      const p = m ? (parseLatLng(m[1]!) ?? placeAt(m[1]!)) : null;
      const radius = m ? parseLength(m[2]!) : null;
      if (!p || radius === null) return bad("a circle is: circle Name @ lat, lng 300m (or @ a place's name)");
      spec.items.push({ type: "circle", line, label, color, note, at: p, radius, radiusText: m![2]!.replace(/\s+/g, "") });
      return;
    }
    const keyword = /^pin\s+/i.test(t);
    const body = keyword ? t.replace(/^pin\s+/i, "") : t;
    const at = body.lastIndexOf("@");
    if (at >= 0) {
      const { rest, color, note } = tail(body.slice(at + 1));
      const p = parseLatLng(rest);
      if (p) {
        spec.items.push({ type: "pin", keyword, line, label: body.slice(0, at).trim(), color, note, at: p });
        return;
      }
      // `Lunch @ Porto` (D227): a built-in place, or (once every line is read) another pin.
      if (rest && !/^[-+\d.,\s]+$/.test(rest)) {
        const pin: Pin = { type: "pin", keyword, line, label: body.slice(0, at).trim(), color, note, at: placeAt(rest) ?? [0, 0], place: rest };
        spec.items.push(pin);
        if (!findPlace(rest)) later.push(pin);
        return;
      }
    } else {
      // `Porto` alone: a pin at a built-in place of that name.
      const { rest, color, note } = tail(body);
      const found = rest ? findPlace(rest) : null;
      if (found) {
        spec.items.push({ type: "pin", keyword, line, label: rest, color, note, at: [...found.at], place: rest, bare: true });
        return;
      }
    }
    bad("a place is: Name @ latitude, longitude, or Name @ a city (Porto)");
  });
  // Pins put at another pin by name; a name that is neither is said.
  for (const pin of later) {
    const key = fold(pin.place ?? "");
    const other = spec.items.find((i): i is Pin => i.type === "pin" && i !== pin && !later.includes(i) && fold(i.label) === key);
    if (other) pin.at = [...other.at];
    else {
      spec.items.splice(spec.items.indexOf(pin), 1);
      spec.problems.push({ line: pin.line, text: lines[pin.line]?.trim() ?? "", why: `no place called “${pin.place}” is built in: write its latitude and longitude, or a city's name` });
    }
  }
  if (centerZoom !== null && spec.zoom === null) spec.zoom = centerZoom;
  return spec;
}

/**
 * `Portugal 12, Spain 30.5, Georgia, United States 4`: a name and a number each. A part with
 * no number goes with the next (a name with a comma in it). Numbers may end in `%`.
 */
export function shadeValues(text: string): Shade["values"] {
  const out: Shade["values"] = [];
  let carry = "";
  for (const raw of text.split(",")) {
    const part = (carry ? `${carry}, ${raw.trim()}` : raw.trim()).trim();
    if (!part) continue;
    const m = /^(.*\S)\s+(-?\d+(?:\.\d+)?)\s*%?$/.exec(part);
    if (!m) {
      carry = part;
      continue;
    }
    carry = "";
    out.push({ name: m[1]!.trim(), value: Number(m[2]), text: part.slice(m[1]!.length).trim() });
  }
  return out;
}

/** Where a built-in place is (D227), or null. */
function placeAt(name: string): [number, number] | null {
  const p = findPlace(name.trim());
  return p ? [...p.at] : null;
}

/** Where a point is: its coordinates, or its pin's. */
export function resolve(spec: MapSpec, p: Point): [number, number] | null {
  if ("at" in p) return p.at;
  const key = p.ref.toLowerCase();
  const pin = spec.items.find((i) => i.type === "pin" && i.label.toLowerCase() === key) as Pin | undefined;
  // Else a built-in place (D227): `route Trip: Lisbon -> Porto`.
  return pin ? pin.at : placeAt(p.ref);
}

/** Every place the map shows, for fitting the view. */
export function allPlaces(spec: MapSpec): LatLng[] {
  const out: LatLng[] = [];
  for (const i of spec.items) {
    if (i.type === "pin" || i.type === "circle") out.push(i.at);
    else if (i.type === "route" || i.type === "area") for (const p of i.points) {
      const at = resolve(spec, p);
      if (at) out.push(at);
    }
  }
  return out;
}

const end = (color: string | null, note: string) => `${color ? `  ${color}` : ""}${note ? ` -- ${note}` : ""}`;
const pointText = (p: Point) => ("at" in p ? formatLatLng(p.at) : p.ref);

/** The line an item is written as. */
export function lineOf(i: Item): string {
  if (i.type === "pin") {
    // Put at a place by name and still there: the name stays (moved, it is written as numbers).
    const there = i.place ? placeAt(i.place) : null;
    const named = i.place && there && Math.abs(there[0] - i.at[0]) < 1e-6 && Math.abs(there[1] - i.at[1]) < 1e-6;
    if (named && i.bare && i.label === i.place) return `${i.keyword ? "pin " : ""}${i.label}${end(i.color, i.note)}`;
    return `${i.keyword ? "pin " : ""}${i.label} @ ${named ? i.place : formatLatLng(i.at)}${end(i.color, i.note)}`;
  }
  if (i.type === "circle") return `circle ${i.label} @ ${formatLatLng(i.at)} ${i.radiusText}${end(i.color, i.note)}`;
  if (i.type === "outline") return `${i.keyword} ${i.label}${end(i.color, i.note)}`;
  if (i.type === "shade") return `shade ${i.label ? `${i.label}: ` : ""}${i.values.map((v) => `${v.name} ${v.text}`).join(", ")}${end(i.color, i.note)}`;
  return `${i.keyword} ${i.label}: ${i.points.map(pointText).join(` ${i.sep} `)}${end(i.color, i.note)}`;
}

/** The text with line `line` replaced (`null` removes it). Line ends are kept. */
export function replaceLine(text: string, line: number, next: string | null): string {
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  if (line < 0 || line >= lines.length) return text;
  if (next === null) lines.splice(line, 1);
  else lines[line] = next;
  return lines.join(nl);
}

/** The text with `line` added at the end (before trailing blank lines). */
export function appendLine(text: string, line: string): string {
  const nl = text.includes("\r\n") ? "\r\n" : "\n";
  const trimmed = text.replace(/\s+$/, "");
  const trail = text.slice(trimmed.length);
  return trimmed ? `${trimmed}${nl}${line}${trail || ""}` : `${line}${trail}`;
}

/** A name not used by any pin yet: `Place 3`. */
export function freshName(spec: MapSpec, base: string): string {
  const used = new Set(spec.items.map((i) => i.label.toLowerCase()));
  for (let n = 1; ; n++) {
    const name = `${base} ${n}`;
    if (!used.has(name.toLowerCase())) return name;
  }
}

/** The map as GeoJSON (a FeatureCollection), for other map tools. */
export function toGeoJSON(spec: MapSpec): object {
  const xy = (p: readonly [number, number]) => [p[1], p[0]];
  const features: object[] = [];
  for (const i of spec.items) {
    const properties: Record<string, unknown> = { name: i.label };
    if (i.color) properties.color = colorOf(i.color, i.color);
    if (i.note) properties.note = i.note;
    if (i.type === "pin") features.push({ type: "Feature", properties, geometry: { type: "Point", coordinates: xy(i.at) } });
    else if (i.type === "circle") features.push({ type: "Feature", properties: { ...properties, radius: i.radius }, geometry: { type: "Point", coordinates: xy(i.at) } });
    else if (i.type === "outline" || i.type === "shade") {
      // Outlines come from a pack: the map's own export adds those it drew (`outlines`).
      continue;
    } else {
      const pts = i.points.map((p) => resolve(spec, p)).filter((p): p is [number, number] => !!p).map(xy);
      if (i.type === "route") features.push({ type: "Feature", properties, geometry: { type: "LineString", coordinates: pts } });
      else features.push({ type: "Feature", properties, geometry: { type: "Polygon", coordinates: [[...pts, pts[0]]] } });
    }
  }
  return { type: "FeatureCollection", features };
}

/**
 * Lines for the features of a GeoJSON text (a FeatureCollection, a Feature or a geometry):
 * points become pins, lines routes, polygons areas. Null when the text is not GeoJSON.
 */
export function fromGeoJSON(json: string, taken: MapSpec): string[] | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  const out: string[] = [];
  const used = new Set(taken.items.map((i) => i.label.toLowerCase()));
  const name = (props: Record<string, unknown> | null | undefined, base: string) => {
    const given = props && ["name", "title", "label", "Name"].map((k) => props[k]).find((v) => typeof v === "string" && v.trim());
    let n = typeof given === "string" ? given.trim().replace(/[@:]|->|\s--\s/g, " ").replace(/\s+/g, " ") : "";
    if (!n || used.has(n.toLowerCase())) {
      for (let k = 1; ; k++) if (!used.has(`${base} ${k}`.toLowerCase())) { n = n ? `${n} ${k}` : `${base} ${k}`; break; }
    }
    used.add(n.toLowerCase());
    return n;
  };
  const ll = (c: unknown): [number, number] | null =>
    Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number" && Math.abs(c[1]) <= 90 && Math.abs(c[0]) <= 180 ? [c[1], c[0]] : null;
  const geometry = (g: { type?: string; coordinates?: unknown; geometries?: unknown[] } | null | undefined, props: Record<string, unknown> | null | undefined) => {
    if (!g || typeof g !== "object") return;
    const c = g.coordinates as unknown[];
    switch (g.type) {
      case "Point": {
        const p = ll(c);
        if (p) out.push(`${name(props, "Place")} @ ${formatLatLng(p)}`);
        break;
      }
      case "MultiPoint":
        for (const x of c ?? []) geometry({ type: "Point", coordinates: x }, props);
        break;
      case "LineString": {
        const pts = (c ?? []).map(ll).filter((p): p is [number, number] => !!p);
        if (pts.length >= 2) out.push(`route ${name(props, "Route")}: ${simplify(pts).map(formatLatLng).join(" -> ")}`);
        break;
      }
      case "MultiLineString":
        for (const x of c ?? []) geometry({ type: "LineString", coordinates: x }, props);
        break;
      case "Polygon": {
        const ring = ((c?.[0] as unknown[]) ?? []).map(ll).filter((p): p is [number, number] => !!p);
        if (ring.length > 3 && ring[0]![0] === ring[ring.length - 1]![0] && ring[0]![1] === ring[ring.length - 1]![1]) ring.pop();
        if (ring.length >= 3) out.push(`area ${name(props, "Area")}: ${simplify(ring).map(formatLatLng).join(" / ")}`);
        break;
      }
      case "MultiPolygon":
        for (const x of c ?? []) geometry({ type: "Polygon", coordinates: x }, props);
        break;
      case "GeometryCollection":
        for (const x of g.geometries ?? []) geometry(x as never, props);
        break;
    }
  };
  const d = data as { type?: string; features?: unknown[]; geometry?: unknown; properties?: Record<string, unknown> };
  if (!d || typeof d !== "object") return null;
  if (d.type === "FeatureCollection") for (const f of d.features ?? []) {
    const ff = f as { geometry?: never; properties?: Record<string, unknown> };
    geometry(ff.geometry, ff.properties);
  }
  else if (d.type === "Feature") geometry(d.geometry as never, d.properties);
  else if (typeof d.type === "string") geometry(d as never, null);
  else return null;
  return out;
}

/** At most 200 points a line, so a traced GPS track stays a readable line of text. */
function simplify(pts: [number, number][]): [number, number][] {
  if (pts.length <= 200) return pts;
  const step = pts.length / 199;
  const out: [number, number][] = [];
  for (let i = 0; i < 199; i++) out.push(pts[Math.floor(i * step)]!);
  out.push(pts[pts.length - 1]!);
  return out;
}
