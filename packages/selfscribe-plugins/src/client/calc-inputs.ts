/**
 * The lines of a `calc` block a reader can change by hand, and sums worked backwards (D283):
 *
 *   price [£320,000] 100,000 to 600,000
 *   deposit* [10%] 5% to 40%
 *   [x] include VAT
 *
 * A name and a number in square brackets is a box; a range after it draws a slider, and
 * `by 500` sets its step. A tick is 1 when it is on and 0 when it is off. Pulling a result
 * changes one of the numbers it rests on: the one with a `*` after its name, else the first.
 *
 * Only text goes in and out here. The page parts are in `calc.ts`.
 */

const CURRENCY = "$£€¥₹₩₽₺₪₫฿₴₦₱¢";
const NAME = "[\\p{L}_][\\p{L}\\p{N}_'’]*(?:\\s+[\\p{L}_][\\p{L}\\p{N}_'’]*)*";
const NUMBER = "\\d{1,3}(?:[,_'’]\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+";
const LITERAL = new RegExp(`^(-?)\\s*([${CURRENCY}]?)\\s*(${NUMBER})(\\s*[${CURRENCY}%]?)$`, "u");
const TICK = new RegExp(`^\\s*\\[([ xX]?)\\]\\s+(${NAME})\\s*$`, "u");
const BOX = new RegExp(`^(\\s*(${NAME})\\s*(\\*?)\\s*\\[)([^\\]]*)\\]\\s*(.*?)\\s*$`, "u");
const RANGE = /^(\S.*?)\s+to\s+(\S.*?)(?:\s+by\s+(\S.*))?$/;

/** How a number is written, so a new one is written the same way. */
export interface Shape {
  n: number;
  pre: string;
  post: string;
  /** Digits after the point. */
  dec: number;
  group: boolean;
}

export interface CalcInput {
  name: string;
  /** A tick box; `on` says whether it is ticked. */
  tick: boolean;
  on: boolean;
  /** What is in the box, as written. */
  raw: string;
  /** Null when the box does not hold a number. */
  shape: Shape | null;
  /** The number a pulled result changes. */
  gives: boolean;
  /** The slider's ends, in the box's own terms (10 for `10%`). */
  /** `by`: the step is the writer's own. */
  range: { lo: number; hi: number; step: number; by: boolean } | null;
}

export function readShape(text: string): Shape | null {
  const m = LITERAL.exec(text.trim());
  if (!m) return null;
  const digits = m[3] as string;
  const n = Number(digits.replace(/[,_'’]/g, ""));
  if (!Number.isFinite(n)) return null;
  return {
    n: m[1] ? -n : n,
    pre: m[2] ?? "",
    post: m[4] ?? "",
    dec: (digits.split(".")[1] ?? "").length,
    group: /[,_'’]/.test(digits) || n < 1000,
  };
}

/** `n` written the way `shape` is. */
export function sayNumber(n: number, shape: Shape): string {
  const fixed = Math.abs(n).toFixed(shape.dec);
  const [int = "0", frac] = fixed.split(".");
  const body = (shape.group ? int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : int) + (frac ? `.${frac}` : "");
  return `${n < 0 && Number(fixed) !== 0 ? "-" : ""}${shape.pre}${body}${shape.post}`;
}

/** The nearest easy step (1, 2 or 5 and noughts) at or above `raw`. */
export function easyStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const k = raw / p;
  return Number(((k <= 1.000001 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : 10) * p).toPrecision(6));
}

/** A line as an input, or null when it is something else. */
export function readInput(line: string): CalcInput | null {
  const t = TICK.exec(line);
  if (t) return { name: t[2] as string, tick: true, on: /x/i.test(t[1] ?? ""), raw: "", shape: null, gives: false, range: null };
  const m = BOX.exec(line);
  if (!m) return null;
  const raw = (m[4] ?? "").trim();
  const shape = readShape(raw);
  let range: CalcInput["range"] = null;
  if (m[5]) {
    const r = RANGE.exec(m[5]);
    const lo = r && readShape(r[1] as string);
    const hi = r && readShape(r[2] as string);
    const by = r?.[3] ? readShape(r[3]) : null;
    if (!lo || !hi || lo.n >= hi.n || (r?.[3] && !(by && by.n > 0))) return null;
    const finest = 10 ** -Math.max(shape?.dec ?? 0, lo.dec, hi.dec);
    range = { lo: lo.n, hi: hi.n, step: by ? by.n : Math.max(finest, easyStep((hi.n - lo.n) / 200)), by: by !== null };
  }
  return { name: m[2] as string, tick: false, on: false, raw, shape, gives: m[3] === "*", range };
}

/** The block with other words in line `at`'s box; everything else as written. */
export function withRaw(text: string, at: number, raw: string): string {
  const lines = text.split("\n");
  const m = BOX.exec((lines[at] ?? "").replace(/\r$/, ""));
  if (!m) return text;
  const head = m[1] as string;
  const line = lines[at] as string;
  lines[at] = head + raw.replace(/[[\]\r\n]/g, "") + line.slice(head.length + (m[4] ?? "").length);
  return lines.join("\n");
}

/** The block with the tick on line `at` on or off. */
export function withTick(text: string, at: number, on: boolean): string {
  const lines = text.split("\n");
  lines[at] = (lines[at] ?? "").replace(/^(\s*)\[[ xX]?\]/, `$1[${on ? "x" : " "}]`);
  return lines.join("\n");
}

/** Every line's value as a plain number, or null where it has none. */
export type Work = (text: string) => (number | null)[];

/** For each line, the lines of the numbers it rests on, in the order written. */
export function restsOn(text: string, work: Work): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const now = work(text);
  text.split("\n").forEach((line, at) => {
    const input = readInput(line);
    if (!input?.shape) return;
    const s = input.shape;
    const fine = { ...s, dec: Math.min(12, s.dec + 4) };
    const nudged = work(withRaw(text, at, sayNumber(s.n + (Math.abs(s.n) || 1) * 0.0137, fine)));
    now.forEach((v, i) => {
      if (i !== at && v !== null && nudged[i] !== v) out.set(i, [...(out.get(i) ?? []), at]);
    });
  });
  return out;
}

export interface Pull {
  /** The line whose number changes. */
  input: number;
  /** What the result can be made to say. */
  min: number;
  max: number;
  now: number;
  /** The block with that number set so the result comes as near `want` as it can. */
  to(want: number): string;
}

const SAMPLES = 64;

/** Gets ready to pull the result on line `at` to other values. Null when nothing can give. */
export function pullOf(text: string, at: number, under: readonly number[], work: Work): Pull | null {
  const now = work(text)[at];
  if (now === null || now === undefined) return null;
  const lines = text.split("\n");
  const inputs = under.map((line) => ({ line, input: readInput(lines[line] ?? "") })).filter((x) => x.input?.shape);
  const pick = inputs.find((x) => x.input?.gives) ?? inputs[0];
  const input = pick?.input;
  const shape = input?.shape;
  if (!pick || !input || !shape) return null;
  const stepped = input.range?.by ? input.range.step : 0;
  const percent = shape.post.trim() === "%";
  const lo = input.range?.lo ?? Math.min(0, shape.n * 2);
  const hi = input.range?.hi ?? (percent ? Math.max(100, shape.n) : Math.max(Math.abs(shape.n) * 20, 100));
  const fine = { ...shape, dec: Math.min(12, shape.dec + 8) };
  const f = (x: number): number | null => work(withRaw(text, pick.line, sayNumber(x, fine)))[at] ?? null;
  const xs: number[] = [];
  for (let i = 0; i <= SAMPLES; i++) xs.push(lo + ((hi - lo) * i) / SAMPLES);
  if (shape.n >= lo && shape.n <= hi) xs.push(shape.n);
  xs.sort((a, b) => a - b);
  const known = xs.map((x) => ({ x, y: f(x) })).filter((p): p is { x: number; y: number } => p.y !== null);
  if (known.length < 2) return null;
  const ys = known.map((p) => p.y);
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  if (min === max) return null;
  const to = (want: number): string => {
    let best: { a: (typeof known)[number]; b: (typeof known)[number]; far: number } | null = null;
    for (let i = 1; i < known.length; i++) {
      const a = known[i - 1] as (typeof known)[number];
      const b = known[i] as (typeof known)[number];
      if ((a.y - want) * (b.y - want) > 0) continue;
      const far = Math.abs((a.x + b.x) / 2 - shape.n);
      if (!best || far < best.far) best = { a, b, far };
    }
    let x: number;
    if (!best) x = known.reduce((p, q) => (Math.abs(q.y - want) < Math.abs(p.y - want) ? q : p)).x;
    else {
      let { a, b } = best;
      for (let i = 0; i < 40 && b.x - a.x > 10 ** -(shape.dec + 2); i++) {
        const x2 = (a.x + b.x) / 2;
        const y = f(x2);
        if (y === null) break;
        if ((a.y - want) * (y - want) <= 0) b = { x: x2, y };
        else a = { x: x2, y };
      }
      x = Math.abs(a.y - want) < Math.abs(b.y - want) ? a.x : b.x;
    }
    // `by 10` holds here too, and a small pull still moves one step.
    if (stepped) {
      const near = Math.round(x / stepped) * stepped;
      x = near === shape.n && x !== shape.n && f(x) !== now ? shape.n + Math.sign(x - shape.n) * stepped : near;
      x = Math.max(lo, Math.min(hi, x));
    }
    return withRaw(text, pick.line, sayNumber(x, shape));
  };
  return { input: pick.line, min, max, now, to };
}
