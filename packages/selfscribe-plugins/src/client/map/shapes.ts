/**
 * Country and region outlines (D257). The shapes are not part of the app: they come in a data
 * pack the reader gets once (Settings, or the Get button under a map), which the host fetches,
 * checks and keeps. This module only reads a pack the host hands it: it never goes to the
 * network. A pack is read once and kept, and an outline is simplified for the zoom it is drawn at.
 *
 * Packs are GeoJSON FeatureCollections (Natural Earth's): `countries` (admin 0, 1:110m) and
 * `regions` (admin 1: states and provinces, 1:50m).
 */

import { fold } from "./places.js";
import type { LatLng } from "./geo.js";

export type PackName = "countries" | "regions";

/** One country or region: its names (folded), the country it is in, and its rings. */
export interface ShapeEntry {
  name: string;
  /** Every name it goes by, folded (`portugal`, `portuguese republic`, `pt`, `prt`). */
  names: string[];
  /** For a region, the country it is in (folded); empty for a country. */
  country: string;
  /** Outer rings and holes, as [lat, lng]. */
  rings: LatLng[][];
  /** [south, west, north, east]. */
  box: [number, number, number, number];
}

export interface ShapeIndex {
  pack: PackName;
  entries: ShapeEntry[];
  byName: Map<string, ShapeEntry[]>;
}

/** Names people also use, for shapes whose pack name differs (folded both sides). */
const ALSO: Record<string, string[]> = {
  "united states of america": ["usa", "us", "united states", "america", "the united states"],
  "united kingdom": ["uk", "great britain", "britain", "england and wales"],
  netherlands: ["holland", "the netherlands"],
  "czechia": ["czech republic"],
  "russia": ["russian federation"],
  "south korea": ["korea", "republic of korea"],
  "north korea": ["dprk"],
  "ivory coast": ["cote d'ivoire"],
  "eswatini": ["swaziland"],
  "myanmar": ["burma"],
  "turkey": ["turkiye"],
  "dem. rep. congo": ["democratic republic of the congo", "drc", "congo-kinshasa"],
  "congo": ["republic of the congo", "congo-brazzaville"],
  "bosnia and herz.": ["bosnia and herzegovina", "bosnia"],
  "dominican rep.": ["dominican republic"],
  "central african rep.": ["central african republic"],
  "s. sudan": ["south sudan"],
  "n. cyprus": ["northern cyprus"],
};

const NAME_KEYS = /^(name|name_long|admin|geounit|sovereignt|formal_en|name_en|name_alt|name_local|abbrev|postal|iso_a2|iso_a3|adm0_a3|iso_3166_2|gn_name|woe_name|name_[a-z]{2}|name_[a-z]{2}_[a-z]{2,4})$/i;

/** The keys that name the shape itself, not what it belongs to or a translation. */
const STRONG_KEYS = /^(name|name_long|admin|geounit|formal_en|name_en|name_alt|abbrev|postal|iso_a2|iso_a3|adm0_a3|iso_3166_2|gn_name|woe_name)$/i;

const toRing = (ring: unknown): LatLng[] =>
  Array.isArray(ring) ? ring.filter((c): c is [number, number] => Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number").map((c) => [c[1], c[0]] as const) : [];

/** Reads a pack's GeoJSON into an index of names. Throws when it is not a FeatureCollection. */
export function indexShapes(pack: PackName, geojson: string | object): ShapeIndex {
  const data = (typeof geojson === "string" ? JSON.parse(geojson) : geojson) as { type?: string; features?: unknown[] };
  if (!data || data.type !== "FeatureCollection" || !Array.isArray(data.features)) throw new Error("not a FeatureCollection");
  const entries: ShapeEntry[] = [];
  // How strongly each entry owns a name: 0 its own name, 1 another of its names, 2 a name it
  // only carries (its sovereign, a translation). Kerguelen's sovereign is France; France is not.
  const strength = new Map<ShapeEntry, Map<string, number>>();
  for (const f of data.features) {
    const feat = f as { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } };
    const g = feat.geometry;
    const polys: unknown[] = g?.type === "Polygon" ? [g.coordinates] : g?.type === "MultiPolygon" && Array.isArray(g.coordinates) ? g.coordinates : [];
    const rings = polys.flatMap((p) => (Array.isArray(p) ? p.map(toRing) : [])).filter((r) => r.length >= 3);
    if (!rings.length) continue;
    const props = feat.properties ?? {};
    const lower = Object.fromEntries(Object.entries(props).map(([k, v]) => [k.toLowerCase(), v]));
    const main = String(lower.name ?? lower.admin ?? lower.name_en ?? "").trim();
    if (!main) continue;
    const names = new Set<string>();
    const owns = new Map<string, number>();
    const own = (n: string, st: number) => {
      names.add(n);
      owns.set(n, Math.min(owns.get(n) ?? 2, st));
    };
    for (const [k, v] of Object.entries(lower)) {
      if (!NAME_KEYS.test(k) || typeof v !== "string") continue;
      const st = STRONG_KEYS.test(k) ? 1 : 2;
      // `name_alt` may hold several names: `Catalunya|Cataluña`.
      for (const part of v.split(/[|;]/)) {
        const n = fold(part);
        if (n && n !== "-99" && n.length > 1) own(n, st);
      }
    }
    own(fold(main), 0);
    for (const n of [...names]) for (const a of ALSO[n] ?? []) own(a, owns.get(n) ?? 2);
    let s = 90;
    let w = 180;
    let nth = -90;
    let e = -180;
    for (const r of rings)
      for (const [lat, lng] of r) {
        if (lat < s) s = lat;
        if (lat > nth) nth = lat;
        if (lng < w) w = lng;
        if (lng > e) e = lng;
      }
    const country = pack === "regions" ? fold(String(lower.admin ?? lower.geonunit ?? "")) : "";
    const entry: ShapeEntry = { name: main, names: [...names], country, rings, box: [s, w, nth, e] };
    entries.push(entry);
    strength.set(entry, owns);
  }
  const byName = new Map<string, ShapeEntry[]>();
  for (const en of entries) for (const n of en.names) byName.set(n, [...(byName.get(n) ?? []), en]);
  // The strongest owner of a name first; the file's order among equals.
  for (const [n, list] of byName) if (list.length > 1) list.sort((a, b) => (strength.get(a)!.get(n) ?? 2) - (strength.get(b)!.get(n) ?? 2));
  return { pack, entries, byName };
}

/**
 * The shape a name stands for: any of its names, in any case and without accents. `Georgia,
 * United States` picks the region of that country (else the first one listed).
 */
export function findShape(index: ShapeIndex, name: string): ShapeEntry | null {
  const raw = fold(name);
  if (!raw) return null;
  const whole = index.byName.get(raw);
  if (whole?.length) return whole[0]!;
  const comma = raw.lastIndexOf(",");
  if (comma <= 0) return null;
  const want = raw.slice(0, comma).trim();
  const inCountry = raw.slice(comma + 1).trim();
  const all = index.byName.get(want) ?? [];
  return all.find((e) => e.country === inCountry || (index.pack === "countries" && e.names.includes(inCountry))) ?? null;
}

/** How many single-letter changes turn `a` into `b` (stops counting past `most`). */
function editDistance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      row.push(v);
      if (v < best) best = v;
    }
    if (best > most) return most + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/** The names nearest to one that matched nothing, best first: for "did you mean". */
export function nearestShapes(index: ShapeIndex, name: string, limit = 3): string[] {
  const want = fold(name);
  if (!want) return [];
  const most = Math.max(2, Math.floor(want.length / 3));
  const scored: { name: string; d: number }[] = [];
  for (const e of index.entries) {
    let d = most + 1;
    for (const n of e.names) {
      const k = n.startsWith(want) || want.startsWith(n) ? Math.min(1, Math.abs(n.length - want.length)) : editDistance(want, n, most);
      if (k < d) d = k;
    }
    if (d <= most) scored.push({ name: e.name, d });
  }
  scored.sort((a, b) => a.d - b.d || a.name.localeCompare(b.name));
  return [...new Set(scored.map((s) => s.name))].slice(0, limit);
}

/** How far apart two points may be, in degrees, and still be one at zoom `z` (about a pixel). */
export function toleranceFor(z: number): number {
  return 360 / (256 * 2 ** Math.max(0, z)) * 0.8;
}

/** Fewer points along a ring, none further than `tol` degrees from it (Douglas and Peucker). */
export function simplifyRing(ring: readonly LatLng[], tol: number): LatLng[] {
  if (ring.length <= 4 || tol <= 0) return [...ring];
  const keep = new Uint8Array(ring.length);
  keep[0] = 1;
  keep[ring.length - 1] = 1;
  const stack: [number, number][] = [[0, ring.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ay, ax] = ring[a]!;
    const [by, bx] = ring[b]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    let far = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [py, px] = ring[i]!;
      let d: number;
      if (len === 0) d = (px - ax) ** 2 + (py - ay) ** 2;
      else {
        const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
        d = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2;
      }
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (far > t2 && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out = ring.filter((_, i) => keep[i]);
  // A ring smaller than a pixel or so keeps its box, so a small island is still seen.
  return out.length >= 3 ? out : [...ring.slice(0, 3)];
}

/** A shape simplified for zoom `z`, rings smaller than the tolerance left out. */
export function simplified(entry: ShapeEntry, z: number): LatLng[][] {
  const tol = toleranceFor(z);
  return entry.rings
    .filter((r) => {
      let s = 90;
      let n = -90;
      let w = 180;
      let e = -180;
      for (const [lat, lng] of r) {
        if (lat < s) s = lat;
        if (lat > n) n = lat;
        if (lng < w) w = lng;
        if (lng > e) e = lng;
      }
      return n - s > tol * 2 || e - w > tol * 2;
    })
    .map((r) => simplifyRing(r, tol));
}

// ------------------------------------------------------------------ the host's packs

/** What the host says of a pack: its title, its size in bytes, whether the reader has it. */
export interface PackInfo {
  title: string;
  size: number;
  have: boolean;
}

/**
 * The question a map asks the host about a pack (`selfscribe:pack`): `info`, `read` (the
 * text, only when the reader has it: never fetched), or `get` (fetch it now; asked only when
 * the reader pressed Get). The host calls `reply` with a promise. A page with no host gets no
 * answer: the outlines are not included there.
 */
export interface PackQuestion {
  name: PackName;
  want: "info" | "read" | "get";
  reply(answer: Promise<unknown>): void;
}

export const PACK_EVENT = "selfscribe:pack";
/** Sent on the document by the host when a pack arrives or is removed. */
export const PACKS_CHANGED = "selfscribe:packs-changed";

function ask<T>(el: Element, name: PackName, want: PackQuestion["want"]): Promise<T | null> {
  let answer: Promise<unknown> | null = null;
  const View = el.ownerDocument.defaultView as (Window & typeof globalThis) | null;
  const Custom = View?.CustomEvent ?? globalThis.CustomEvent;
  const detail: PackQuestion = { name, want, reply: (a) => void (answer = Promise.resolve(a)) };
  if (Custom) el.dispatchEvent(new Custom(PACK_EVENT, { detail, bubbles: true, composed: true }));
  const pending = answer as Promise<unknown> | null;
  if (!pending) return Promise.resolve(null);
  return pending.then((a) => (a ?? null) as T | null, () => null);
}

export const packInfo = (el: Element, name: PackName) => ask<PackInfo>(el, name, "info");
export const getPack = (el: Element, name: PackName) => ask<{ ok: boolean; message?: string }>(el, name, "get");

/** Packs read once: the index of each, while the host keeps the same text. */
const indexes = new Map<PackName, Promise<ShapeIndex | null>>();

/** The index of a pack the reader has; null when they do not (or no host answers). */
export function loadShapes(el: Element, name: PackName): Promise<ShapeIndex | null> {
  let p = indexes.get(name);
  if (!p) {
    p = ask<string>(el, name, "read").then((text) => {
      if (!text) {
        indexes.delete(name);
        return null;
      }
      try {
        return indexShapes(name, text);
      } catch {
        indexes.delete(name);
        return null;
      }
    });
    indexes.set(name, p);
  }
  return p;
}

/** Forgets what was read (a pack arrived or was removed). */
export function forgetShapes(name?: PackName): void {
  if (name) indexes.delete(name);
  else indexes.clear();
}

/** "1.1 MB", "0.8 MB", "240 KB": megabytes from half of one. */
export function sizeText(bytes: number): string {
  if (bytes >= 5e5) return `${(bytes / 1e6).toFixed(1).replace(/\.0$/, "")} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/** A colour `share` of the way from pale to `color` (#rrggbb): for shading by a number. */
export function shadeOf(color: string, share: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const n = parseInt(m[1]!, 16);
  const k = 0.18 + 0.82 * Math.max(0, Math.min(1, share));
  const mix = (c: number) => Math.round(255 + (c - 255) * k);
  const hex = (c: number) => mix(c).toString(16).padStart(2, "0");
  return `#${hex(n >> 16)}${hex((n >> 8) & 255)}${hex(n & 255)}`;
}
