/**
 * The arithmetic of maps (D219): Web Mercator (the projection of every street map), distances
 * along the Earth, the size of an area, and the view that fits a set of places. No library.
 */

export type LatLng = readonly [number, number];

/** Tiles are 256 pixels; at zoom z the world is 256·2^z pixels wide. */
export const TILE = 256;
const MAX_LAT = 85.05112878;
/** Mean radius of the Earth, metres. */
const R = 6371008.8;
const rad = (d: number) => (d * Math.PI) / 180;

/** World pixel of a place at zoom `z` (x east, y south). */
export function project([lat, lng]: LatLng, z: number): [number, number] {
  const size = TILE * 2 ** z;
  const la = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const s = Math.sin(rad(la));
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
}

/** The place at a world pixel at zoom `z`. */
export function unproject(x: number, y: number, z: number): [number, number] {
  const size = TILE * 2 ** z;
  const lng = (x / size) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / size;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return [lat, lng];
}

/** Great-circle distance in metres. */
export function distance(a: LatLng, b: LatLng): number {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length of a path in metres. */
export function pathLength(points: readonly LatLng[]): number {
  let m = 0;
  for (let i = 1; i < points.length; i++) m += distance(points[i - 1]!, points[i]!);
  return m;
}

/** Area of a polygon on the sphere in square metres (any winding). */
export function polygonArea(points: readonly LatLng[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [la1, lo1] = points[i]!;
    const [la2, lo2] = points[(i + 1) % points.length]!;
    sum += rad(lo2 - lo1) * (2 + Math.sin(rad(la1)) + Math.sin(rad(la2)));
  }
  return Math.abs((sum * R * R) / 2);
}

/** Whether a place is inside a polygon (ray casting on the flat map; fine at city sizes). */
export function inside(p: LatLng, poly: readonly LatLng[]): boolean {
  let yes = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i]!;
    const [yj, xj] = poly[j]!;
    if (yi > p[0] !== yj > p[0] && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) yes = !yes;
  }
  return yes;
}

export type Units = "metric" | "imperial";

/** "850 m", "4.2 km", "12 km"; or feet and miles. */
export function formatDistance(m: number, units: Units = "metric"): string {
  if (units === "imperial") {
    const ft = m * 3.28084;
    if (ft < 1000) return `${Math.round(ft)} ft`;
    const mi = m / 1609.344;
    return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
  }
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** "3,400 m²", "12 ha", "4.1 km²"; or acres and square miles. */
export function formatArea(m2: number, units: Units = "metric"): string {
  if (units === "imperial") {
    const ac = m2 / 4046.856;
    if (ac < 640) return `${ac < 10 ? ac.toFixed(1) : Math.round(ac).toLocaleString("en")} acres`;
    const sq = m2 / 2589988;
    return `${sq < 10 ? sq.toFixed(1) : Math.round(sq).toLocaleString("en")} sq mi`;
  }
  if (m2 < 10000) return `${Math.round(m2).toLocaleString("en")} m²`;
  if (m2 < 1e6) return `${(m2 / 10000).toFixed(m2 < 1e5 ? 1 : 0)} ha`;
  const km2 = m2 / 1e6;
  return `${km2 < 10 ? km2.toFixed(1) : Math.round(km2).toLocaleString("en")} km²`;
}

/** A radius written `300m`, `2 km`, `1.5mi`, `500 ft`, in metres; null when it does not read. */
export function parseLength(text: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(m|km|mi|ft|yd)?\s*$/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] ?? "m").toLowerCase();
  return n * ({ m: 1, km: 1000, mi: 1609.344, ft: 0.3048, yd: 0.9144 } as Record<string, number>)[unit]!;
}

/** Coordinates as written in the text: at most 6 decimals (about 10 cm), no trailing zeros. */
export function coord(n: number): string {
  return String(Math.round(n * 1e6) / 1e6);
}

/** `38.7075, -9.1364` */
export function formatLatLng(p: LatLng): string {
  return `${coord(p[0])}, ${coord(p[1])}`;
}

/** Reads `38.7075, -9.1364` (or with a space, or `38.7075 N 9.1364 W`). */
export function parseLatLng(text: string): [number, number] | null {
  const t = text.trim();
  let m = /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/.exec(t);
  if (m) return valid(Number(m[1]), Number(m[2]));
  m = /^(\d+(?:\.\d+)?)\s*°?\s*([NS])[,\s]+(\d+(?:\.\d+)?)\s*°?\s*([EW])$/i.exec(t);
  if (m) return valid(Number(m[1]) * (/s/i.test(m[2]!) ? -1 : 1), Number(m[3]) * (/w/i.test(m[4]!) ? -1 : 1));
  return null;
}

function valid(lat: number, lng: number): [number, number] | null {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

export interface Camera {
  center: [number, number];
  zoom: number;
}

/** The view that shows every place in a `width`×`height` box with `pad` pixels to spare. */
/** The camera that shows every point, `pad` pixels from the top and bottom and `padX` from the sides. */
export function fit(points: readonly LatLng[], width: number, height: number, pad = 40, maxZoom = 16, padX = pad): Camera {
  if (!points.length) return { center: [20, 0], zoom: 1 };
  if (points.length === 1) return { center: [points[0]![0], points[0]![1]], zoom: Math.min(maxZoom, 14) };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    const [x, y] = project(p, 0);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const w = Math.max(1e-9, maxX - minX);
  const h = Math.max(1e-9, maxY - minY);
  const z = Math.log2(Math.min(Math.max(1, width - padX * 2) / w, (height - pad * 2) / h));
  const zoom = Math.max(1, Math.min(maxZoom, Math.floor(z * 4) / 4));
  return { center: unproject((minX + maxX) / 2, (minY + maxY) / 2, 0), zoom };
}

/** Graticule spacing in degrees that gives lines about every 100–200 pixels at zoom `z`. */
export function gridStep(z: number): number {
  const degPerPx = 360 / (TILE * 2 ** z);
  const want = degPerPx * 140;
  for (const s of [0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 45, 90]) if (s >= want) return s;
  return 90;
}

/** A scale bar: a round length about `px` pixels long at latitude `lat`, zoom `z`. */
export function scaleBar(lat: number, z: number, units: Units, px = 90): { label: string; width: number } {
  const mPerPx = (Math.cos(rad(lat)) * 2 * Math.PI * R) / (TILE * 2 ** z);
  const unit = units === "imperial" ? 1609.344 : 1000;
  const small = units === "imperial" ? 0.3048 : 1;
  const want = mPerPx * px;
  const base = want >= unit ? unit : small;
  const n = want / base;
  const pow = 10 ** Math.floor(Math.log10(n));
  const nice = [1, 2, 5, 10].map((k) => k * pow).filter((k) => k <= n).pop() ?? pow;
  const metres = nice * base;
  return { label: formatDistance(metres, units).replace(/\.0 /, " "), width: metres / mPerPx };
}
