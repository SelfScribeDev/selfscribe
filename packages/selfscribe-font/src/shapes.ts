// Outlines drawn from numbers: the parts every drawing in `draw.ts` is made of. Contours are
// TrueType's: quadratic, outer ones clockwise, holes the other way.

export type Point = readonly [x: number, y: number, on: boolean];
export type Contour = readonly Point[];

const TAU = Math.PI * 2;

/** A clockwise arc from angle `from` down to `to` (radians), its end points included. */
export function arc(cx: number, cy: number, r: number, from: number, to: number): Point[] {
  const steps = Math.max(1, Math.ceil(Math.abs(from - to) / (Math.PI / 4) - 1e-6));
  const step = (to - from) / steps;
  const far = r / Math.cos(step / 2);
  const out: Point[] = [[cx + r * Math.cos(from), cy + r * Math.sin(from), true]];
  for (let i = 0; i < steps; i++) {
    const mid = from + step * (i + 0.5);
    const end = from + step * (i + 1);
    out.push([cx + far * Math.cos(mid), cy + far * Math.sin(mid), false], [cx + r * Math.cos(end), cy + r * Math.sin(end), true]);
  }
  return out;
}

export const hole = (c: Contour): Contour => [...c].reverse();

export const box = (x0: number, y0: number, x1: number, y1: number): Contour => [
  [x0, y0, true],
  [x0, y1, true],
  [x1, y1, true],
  [x1, y0, true],
];

/** A box with round corners, `left` and `right` radii apart: a piece of a pill has one round end. */
export function pill(x0: number, y0: number, x1: number, y1: number, left: number, right = left): Contour {
  const most = Math.min((y1 - y0) / 2, x1 - x0);
  const l = Math.max(0, Math.min(left, right > 0 ? Math.min(most, (x1 - x0) / 2) : most));
  const r = Math.max(0, Math.min(right, left > 0 ? Math.min(most, (x1 - x0) / 2) : most));
  const out: Point[] = [];
  if (l > 0) out.push(...arc(x0 + l, y0 + l, l, -Math.PI / 2, -Math.PI), ...arc(x0 + l, y1 - l, l, Math.PI, Math.PI / 2));
  else out.push([x0, y0, true], [x0, y1, true]);
  if (r > 0) out.push(...arc(x1 - r, y1 - r, r, Math.PI / 2, 0), ...arc(x1 - r, y0 + r, r, 0, -Math.PI / 2));
  else out.push([x1, y1, true], [x1, y0, true]);
  return out;
}

export const disc = (cx: number, cy: number, r: number): Contour => arc(cx, cy, r, TAU, 0).slice(0, -1);

export const ring = (cx: number, cy: number, r: number, t: number): Contour[] => [disc(cx, cy, r), hole(disc(cx, cy, r - t))];

/** A slice of a disc, clockwise from twelve o'clock; `part` is 0 to 1. */
export function slice(cx: number, cy: number, r: number, part: number): Contour[] {
  if (part <= 0) return [];
  if (part >= 1) return [disc(cx, cy, r)];
  return [[[cx, cy, true], ...arc(cx, cy, r, Math.PI / 2, Math.PI / 2 - TAU * part)]];
}

/** A band along a circle, clockwise from `from` to `to`, square at its ends. */
export function band(cx: number, cy: number, r: number, t: number, from: number, to: number): Contour {
  return [...arc(cx, cy, r, from, to), ...[...arc(cx, cy, r - t, from, to)].reverse()];
}

export const polygon = (points: readonly (readonly [number, number])[]): Contour => {
  // Clockwise, whichever way they were given.
  let area = 0;
  for (const [i, [x, y]] of points.entries()) {
    const [nx, ny] = points[(i + 1) % points.length] as readonly [number, number];
    area += x * ny - nx * y;
  }
  const p = points.map(([x, y]): Point => [x, y, true]);
  return area > 0 ? p.reverse() : p;
};

/** A straight stroke of thickness `t`. */
export function stroke(x0: number, y0: number, x1: number, y1: number, t: number): Contour {
  const d = Math.hypot(x1 - x0, y1 - y0) || 1;
  const nx = (-(y1 - y0) / d) * (t / 2);
  const ny = ((x1 - x0) / d) * (t / 2);
  return polygon([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]);
}

/** Strokes joined by round corners and ends. */
export function path(points: readonly (readonly [number, number])[], t: number): Contour[] {
  const out: Contour[] = points.map(([x, y]) => disc(x, y, t / 2));
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1] as readonly [number, number], points[i] as readonly [number, number]];
    out.push(stroke(a[0], a[1], b[0], b[1], t));
  }
  return out;
}

export function star(cx: number, cy: number, r: number, part: 'whole' | 'left' = 'whole'): Contour {
  const at = (i: number): [number, number] => {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.44 : r;
    return [cx + d * Math.cos(a), cy + d * Math.sin(a)];
  };
  // Points run anticlockwise from the top: the left half is the first five and the bottom notch.
  return polygon(part === 'left' ? [0, 1, 2, 3, 4, 5].map(at) : Array.from({ length: 10 }, (_, i) => at(i)));
}

/** A wave along the foot of a letter: the squiggle of a misspelt word. `x` keeps letters in step. */
export function wave(advance: number, y: number, t: number, size: number): Contour {
  const n = Math.max(2, Math.round(advance / size) * 2);
  const w = advance / n;
  const top: [number, number][] = [];
  for (let i = 0; i <= n; i++) top.push([i * w, y + (i % 2 ? size * 0.32 : 0)]);
  return polygon([...top.map(([x, v]): [number, number] => [x, v + t / 2]), ...[...top].reverse().map(([x, v]): [number, number] => [x, v - t / 2])]);
}
