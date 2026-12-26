// A picture of a page that holds the page's document (D282), hidden in plain sight.
//
// A see-through layer over the page moves its colours by a level or two of 255. The layer has one
// opacity everywhere, so what it does is the same on white paper, on a coloured box and on a dark
// page. It is laid out in small squares ("cells") and says everything twice, in two ways:
//
//   fine   three bits a cell, one each in red, green and blue: which of its two diagonals is one
//          level lighter. Whatever it says, a cell's average is the same, so there are no blotches
//          to see, only a one-level checker too small for the eye. A packet is 8 x 8 cells. Only an
//          exact screenshot (PNG, its full size) keeps it.
//   tough  one bit a cell, in its brightness, for pictures that were shrunk or saved as JPEG. A
//          packet is 24 x 24 cells with a convolutional code. It is far too weak to read from one
//          square. But a short document needs only a few packets, so they repeat over the page like
//          a wallpaper, and the reader lays all the copies over each other until they stand out.
//
// Packets are fountain coded: each is a different mix of the whole document, so any of them do,
// from any part of the page, or from two screenshots together. No packet knows its place.

/** Bytes of a symbol, the piece packets are mixed from: a fine packet holds 2, a tough one 3. */
const SYMBOL = 9;
const FINE = 8;
const TOUGH = 24;
/** Cells of a tough square with a fixed bit: they say where squares begin. */
const MARKS = 32;
const CODED = TOUGH * TOUGH - MARKS;
const INFO_BYTES = 33;
/** What the brightness bit takes from a cell, and the layer's opacity (of 255). */
const DIM = 1;
const ALPHA = DIM + 1;
const VERSION = 1;
/** How many different tough squares a page may repeat. */
const TILES = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48] as const;
/** Cell sizes on a screen, in its own pixels. */
const SIZES = [4, 6, 8, 10, 12] as const;

/** The most a page carries, in packed bytes. */
export const PAPER_MAX = 12000;

// ------------------------------------------------------------------ arithmetic

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  EXP[i + 255] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 256) x ^= 0x11d;
}

/** `to ^= from * f` in GF(256), from index `at`. */
function addTimes(to: Uint8Array, from: Uint8Array, f: number, at = 0): void {
  if (f === 0) return;
  const lf = LOG[f] as number;
  for (let i = at; i < to.length; i++) {
    const v = from[i] as number;
    if (v !== 0) to[i] = (to[i] as number) ^ (EXP[lf + (LOG[v] as number)] as number);
  }
}

/** A stream of bytes that is the same everywhere for the same seed. */
function rng(seed: number): () => number {
  let s = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 24;
  };
}

function crc16(b: Uint8Array, n: number): number {
  let c = 0xffff;
  for (let k = 0; k < n; k++) {
    c ^= (b[k] as number) << 8;
    for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
  }
  return c;
}

function crc32(b: Uint8Array): number {
  let c = ~0;
  for (const v of b) {
    c ^= v;
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

const FINE_NOISE = (() => {
  const r = rng(77);
  return Uint8Array.from({ length: 24 }, r);
})();

/** The cells of a tough square, shuffled: first the marks, then the coded bits in order. */
const CELLS = (() => {
  const r = rng(4242);
  const a = Uint16Array.from({ length: TOUGH * TOUGH }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = ((r() << 8) | r()) % (i + 1);
    const t = a[i] as number;
    a[i] = a[j] as number;
    a[j] = t;
  }
  return a;
})();
/** The marks' bits, then what each coded bit is flipped by, so the layer is even noise. */
const FLIPS = (() => {
  const r = rng(9001);
  return Uint8Array.from({ length: TOUGH * TOUGH }, () => r() & 1);
})();

// ------------------------------------------------------------------ packets

/** The mix a packet's `part`-th symbol is: a factor for each of the document's `k` symbols. */
function factors(tough: boolean, seed: number, part: number, k: number): Uint8Array {
  const r = rng(seed * 8 + part * 2 + (tough ? 1 : 0));
  const out = new Uint8Array(k);
  for (let i = 0; i < k; i++) out[i] = r();
  return out;
}

const parts = (tough: boolean): number => (tough ? 3 : 2);

/** The document's bytes as logarithms, whole symbols, 255 for a zero: what mixing needs. */
function logs(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(bytes.length / SYMBOL) * SYMBOL).fill(255);
  for (let i = 0; i < bytes.length; i++) if (bytes[i]) out[i] = LOG[bytes[i] as number] as number;
  return out;
}

/** A packet's bytes: seed, length, symbols, check. */
function packet(document: Uint8Array, length: number, seed: number, tough: boolean): Uint8Array {
  const n = parts(tough);
  const out = new Uint8Array(6 + n * SYMBOL);
  out.set([seed >> 8, seed & 255, length >> 8, length & 255]);
  for (let p = 0; p < n; p++) {
    const at = 4 + p * SYMBOL;
    const f = factors(tough, seed, p, document.length / SYMBOL);
    for (let i = 0; i < f.length; i++) {
      if (f[i] === 0) continue;
      const lf = LOG[f[i] as number] as number;
      for (let j = 0; j < SYMBOL; j++) {
        const v = document[i * SYMBOL + j] as number;
        if (v !== 255) out[at + j] = (out[at + j] as number) ^ (EXP[lf + v] as number);
      }
    }
  }
  const c = crc16(out, out.length - 2);
  out[out.length - 2] = c >> 8;
  out[out.length - 1] = c & 255;
  return out;
}

const parity = (v: number): number => {
  let p = v;
  p ^= p >> 4;
  p ^= p >> 2;
  p ^= p >> 1;
  return p & 1;
};
const G1 = 0o171;
const G2 = 0o133;

/** The bits of a tough packet, two for one (constraint length 7, ended by zeros). */
function encode(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(CODED);
  let reg = 0;
  for (let i = 0; i < CODED / 2; i++) {
    const bit = i < INFO_BYTES * 8 ? ((bytes[i >> 3] as number) >> (7 - (i & 7))) & 1 : 0;
    reg = ((reg << 1) | bit) & 127;
    out[i * 2] = parity(reg & G1);
    out[i * 2 + 1] = parity(reg & G2);
  }
  return out;
}

const SIGN1 = Int8Array.from({ length: 128 }, (_, r) => (parity(r & G1) ? 1 : -1));
const SIGN2 = Int8Array.from({ length: 128 }, (_, r) => (parity(r & G2) ? 1 : -1));

/** The likeliest bytes for what was seen: above 0 for a one, below for a zero, 0 for no idea. */
function decode(seen: Float32Array): Uint8Array {
  const steps = CODED / 2;
  const from = new Uint8Array(steps * 64);
  let score = new Float32Array(64).fill(-1e9);
  let next = new Float32Array(64);
  score[0] = 0;
  for (let i = 0; i < steps; i++) {
    const a = seen[i * 2] as number;
    const b = seen[i * 2 + 1] as number;
    for (let s = 0; s < 64; s++) {
      // A state is the last six bits: it came from one of two, by the bit that dropped out.
      const zero = s;
      const one = s | 64;
      const s0 = (score[zero >> 1] as number) + a * (SIGN1[zero] as number) + b * (SIGN2[zero] as number);
      const s1 = (score[one >> 1] as number) + a * (SIGN1[one] as number) + b * (SIGN2[one] as number);
      const up = s1 > s0;
      next[s] = up ? s1 : s0;
      from[i * 64 + s] = up ? 1 : 0;
    }
    [score, next] = [next, score];
  }
  const out = new Uint8Array(INFO_BYTES);
  let state = 0;
  for (let i = steps - 1; i >= 0; i--) {
    if (i < INFO_BYTES * 8 && state & 1) out[i >> 3] = (out[i >> 3] as number) | (128 >> (i & 7));
    state = (state | ((from[i * 64 + state] as number) << 6)) >> 1;
  }
  return out;
}

// ------------------------------------------------------------------ the layer

export interface PaperLayer {
  /** RGBA, two pixels a cell each way, to be drawn enlarged without smoothing. */
  data: Uint8ClampedArray<ArrayBuffer>;
  width: number;
  height: number;
}

/** Which of `tiles` repeated squares is at column x, row y: each lies beside different ones. */
const tileAt = (x: number, y: number, tiles: number): number => (x + y * (Math.round(tiles * 0.382) | 1)) % tiles;

/**
 * The layer for `bytes`, over at least `columns` x `rows` cells. A different `seed` gives
 * different packets of the same document: a second picture then adds to the first.
 */
export function drawPaper(bytes: Uint8Array, columns: number, rows: number, seed = 0): PaperLayer {
  if (bytes.length > PAPER_MAX) throw new RangeError('too long for a page to carry');
  const across = Math.max(1, Math.ceil(columns / TOUGH));
  const down = Math.max(1, Math.ceil(rows / TOUGH));
  const width = across * TOUGH * 2;
  const height = down * TOUGH * 2;
  const document = logs(bytes);
  // What each quarter of a cell loses, a byte a channel.
  const loss = new Uint8Array(width * height * 3);
  // A few packets to spare: some always lie under a picture, or break up in a JPEG.
  const tiles = TILES.find((t) => t * 3 >= (bytes.length / SYMBOL) * 1.3 + 1) ?? across * down;
  const squares = new Map<number, Uint8Array>();
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const n = tiles === across * down ? y * across + x : tileAt(x, y, tiles);
      let coded = squares.get(n);
      if (!coded) squares.set(n, (coded = encode(packet(document, bytes.length, (seed + n) & 0xffff, true))));
      for (let i = 0; i < CELLS.length; i++) {
        const bit = i < MARKS ? FLIPS[i] : (coded[i - MARKS] as number) ^ (FLIPS[i] as number);
        if (!bit) continue;
        const cell = CELLS[i] as number;
        const p = ((y * TOUGH + Math.floor(cell / TOUGH)) * width + x * TOUGH + (cell % TOUGH)) * 2;
        for (const q of [p, p + 1, p + width, p + width + 1]) loss[q * 3] = loss[q * 3 + 1] = loss[q * 3 + 2] = DIM;
      }
    }
  }
  let at = seed;
  for (let y = 0; y < height; y += FINE * 2) {
    for (let x = 0; x < width; x += FINE * 2) {
      const b = packet(document, bytes.length, at++ & 0xffff, false);
      for (let i = 0; i < 192; i++) {
        const bit = (((b[i >> 3] as number) ^ (FINE_NOISE[i >> 3] as number)) >> (7 - (i & 7))) & 1;
        const cell = Math.floor(i / 3);
        const p = (y + (cell >> 3) * 2) * width + x + (cell & 7) * 2;
        // One diagonal or the other.
        for (const q of bit ? [p, p + width + 1] : [p + 1, p + width]) loss[q * 3 + (i % 3)] = (loss[q * 3 + (i % 3)] as number) + 1;
      }
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = Math.round(((ALPHA - (loss[i * 3 + c] as number)) * 255) / ALPHA);
    data[i * 4 + 3] = ALPHA;
  }
  return { data, width, height };
}

/**
 * A cell's size in CSS pixels, an even number of the screen's own. A sharper screen gets more
 * pixels a cell, for JPEG and shrinking, and still more cells, so a phone's window holds enough.
 */
export function paperCell(ratio: number): number {
  return Math.min(12, Math.max(4, 2 * Math.round(1 + ratio))) / ratio;
}

/**
 * Puts a layer on a canvas that lies over the element it is in, from its top left corner. The
 * canvas needs `position: absolute`, `pointer-events: none` and `image-rendering: pixelated`, and
 * the element a position and `overflow: hidden`.
 */
export function putPaper(canvas: HTMLCanvasElement, layer: PaperLayer, ratio: number): void {
  const cell = paperCell(ratio);
  canvas.width = layer.width;
  canvas.height = layer.height;
  canvas.style.width = `${(layer.width * cell) / 2}px`;
  canvas.style.height = `${(layer.height * cell) / 2}px`;
  // On the screen's own pixels, or some cells would be a pixel wider than others. Where it lands
  // is measured: a border's width is reported rounded, and at 125% it is not a whole pixel.
  canvas.style.left = '0px';
  canvas.style.top = '0px';
  const box = canvas.getBoundingClientRect();
  const onto = (at: number): number => Math.ceil(at * ratio - 0.05) / ratio - at;
  canvas.style.left = `${onto(box.left)}px`;
  canvas.style.top = `${onto(box.top)}px`;
  canvas.getContext('2d')?.putImageData(new ImageData(layer.data, layer.width, layer.height), 0, 0);
}

/** How many tough packets, and fine ones, a picture must show for a document of this size. */
export function paperNeeds(length: number): { tough: number; fine: number } {
  const k = Math.ceil(length / SYMBOL);
  return { tough: Math.ceil(k / 3), fine: Math.ceil(k / 2) };
}

// ------------------------------------------------------------------ reading

/** A packet that passed its check. */
interface Packet {
  tough: boolean;
  bytes: Uint8Array;
  /** Whether part of it was worked out from its check, which then checks less. */
  mended?: boolean;
}

/** The document's length that most packets give. */
function commonLength(packets: readonly Packet[]): number {
  const count = new Map<number, number>();
  let most = 0;
  for (const { bytes } of packets) {
    const n = ((bytes[2] as number) << 8) | (bytes[3] as number);
    count.set(n, (count.get(n) ?? 0) + 1);
    if ((count.get(n) as number) > (count.get(most) ?? 0)) most = n;
  }
  return most;
}

const passes = (b: Uint8Array): boolean => crc16(b, b.length - 2) === (((b[b.length - 2] as number) << 8) | (b[b.length - 1] as number)) && (b[2] !== 0 || b[3] !== 0);

// ---- fine: an exact picture

/** What each bit of a fine packet does to the check, which is a sum of them. */
const EFFECT = (() => {
  const none = crc16(new Uint8Array(24), 22);
  return Uint16Array.from({ length: 192 }, (_, i) => {
    if (i >= 176) return 1 << (191 - i);
    const b = new Uint8Array(24);
    b[i >> 3] = 128 >> (i & 7);
    return crc16(b, 22) ^ none;
  });
})();
/** The most bits to work out from a check of 16. */
const MEND = 13;

/**
 * A square with a few cells hidden: the length is known from the others, and the check is a sum
 * of the bits, so the hidden ones are what makes it right. Null when too many are.
 */
function mend(square: Int8Array, length: number): Uint8Array | null {
  const b = Uint8Array.from(FINE_NOISE);
  const missing: number[] = [];
  let hidden = 0;
  for (let cell = 0; cell < 64; cell++) {
    const v = square[cell] as number;
    if (v < 0 && ++hidden > 8) return null;
    for (let k = 0; k < 3; k++) {
      const i = cell * 3 + k;
      const at = i >> 3;
      const bit = 128 >> (i & 7);
      if (v >= 0) {
        if (v & (4 >> k)) b[at] = (b[at] as number) ^ bit;
        continue;
      }
      b[at] = (b[at] as number) & ~bit;
      if (at === 2 || at === 3) b[at] = (b[at] as number) | ((at === 2 ? length >> 8 : length & 255) & bit);
      else missing.push(i);
    }
  }
  if (hidden === 0 || missing.length > MEND || (((b[2] as number) << 8) | (b[3] as number)) !== length) return null;
  let rest = crc16(b, 22) ^ (((b[22] as number) << 8) | (b[23] as number));
  // Each row: what it does to the check, and which of the missing bits it stands for.
  const rows: { lead: number; does: number; bits: number }[] = [];
  for (const [n, i] of missing.entries()) {
    let does = EFFECT[i] as number;
    let bits = 1 << n;
    for (const r of rows) {
      if (does & r.lead) {
        does ^= r.does;
        bits ^= r.bits;
      }
    }
    // Two ways to be right: no telling which.
    if (does === 0) return null;
    rows.push({ lead: 1 << (31 - Math.clz32(does)), does, bits });
  }
  let set = 0;
  for (const r of rows) {
    if (rest & r.lead) {
      rest ^= r.does;
      set ^= r.bits;
    }
  }
  if (rest !== 0) return null;
  for (const [n, i] of missing.entries()) if (set & (1 << n)) b[i >> 3] = (b[i >> 3] as number) ^ (128 >> (i & 7));
  return passes(b) ? b : null;
}

/**
 * Where cells of `size` pixels begin along one side, or -1. Every cell steps by one level in all
 * three colours at its middle, and in about half of them where it meets the next.
 */
function startOf(px: ArrayLike<number>, width: number, height: number, size: number, down: boolean): number {
  const count = new Float64Array(size);
  const back = down ? width * 4 : 4;
  for (let y = down ? 1 : 0; y < height; y++) {
    for (let x = down ? 0 : 1; x < width; x++) {
      const p = (y * width + x) * 4;
      let n = 0;
      for (let c = 0; c < 3; c++) {
        const d = Math.abs((px[p + c] as number) - (px[p + c - back] as number));
        if (d > ALPHA) {
          n = 0;
          break;
        }
        if (d) n++;
      }
      if (n) count[(down ? y : x) % size] = (count[(down ? y : x) % size] as number) + n;
    }
  }
  let middle = 0;
  let all = 0;
  for (let i = 0; i < size; i++) {
    all += count[i] as number;
    if ((count[i] as number) > (count[middle] as number)) middle = i;
  }
  const begin = (middle + size / 2) % size;
  const top = count[middle] as number;
  const edge = count[begin] as number;
  const rest = (all - top - edge) / (size - 2);
  return top > 0 && edge > top * 0.15 && rest < top * 0.4 ? begin : -1;
}

function readFine(px: ArrayLike<number>, width: number, height: number): Packet[] {
  for (const size of SIZES) {
    const x0 = startOf(px, width, height, size, false);
    if (x0 < 0) continue;
    const y0 = startOf(px, width, height, size, true);
    if (y0 < 0) continue;
    const half = size / 2;
    const columns = Math.floor((width - x0) / size);
    const rows = Math.floor((height - y0) / size);
    // A cell's three bits, or -1 where a letter hides it.
    const bits = new Int8Array(columns * rows).fill(-1);
    const sum = new Int32Array(3);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < columns; c++) {
        // Pixels that face each other over the cell's two middle lines: what a letter leaves of
        // them says enough, and the page's own slow changes cancel out.
        sum.fill(0);
        let n = 0;
        for (let i = 0; i < size * 2; i++) {
          const along = i % size;
          const upright = i < size;
          const p = ((y0 + r * size + (upright ? along : half - 1)) * width + x0 + c * size + (upright ? half - 1 : along)) * 4;
          const q = p + (upright ? 4 : width * 4);
          const a = (px[p] as number) - (px[q] as number);
          const b = (px[p + 1] as number) - (px[q + 1] as number);
          const d = (px[p + 2] as number) - (px[q + 2] as number);
          if (Math.abs(a) > ALPHA || Math.abs(b) > ALPHA || Math.abs(d) > ALPHA) continue;
          const sign = along < half ? 1 : -1;
          sum[0] = (sum[0] as number) + a * sign;
          sum[1] = (sum[1] as number) + b * sign;
          sum[2] = (sum[2] as number) + d * sign;
          n++;
        }
        if (n < half) continue;
        let v = 0;
        let clear = true;
        for (let k = 0; k < 3; k++) {
          const t = sum[k] as number;
          if (Math.abs(t) < n * 0.6) clear = false;
          v = (v << 1) | (t < 0 ? 1 : 0);
        }
        if (clear) bits[r * columns + c] = v;
      }
    }
    let best: Packet[] = [];
    let where: [number, number] = [0, 0];
    for (let oy = 0; oy < FINE; oy++) {
      for (let ox = 0; ox < FINE; ox++) {
        const got: Packet[] = [];
        for (let y = oy; y + FINE <= rows; y += FINE) {
          next: for (let x = ox; x + FINE <= columns; x += FINE) {
            const b = Uint8Array.from(FINE_NOISE);
            for (let cell = 0; cell < 64; cell++) {
              const v = bits[(y + (cell >> 3)) * columns + x + (cell & 7)] as number;
              if (v < 0) continue next;
              for (let k = 0; k < 3; k++) if (v & (4 >> k)) b[(cell * 3 + k) >> 3] = (b[(cell * 3 + k) >> 3] as number) ^ (128 >> ((cell * 3 + k) & 7));
            }
            if (passes(b)) got.push({ tough: false, bytes: b });
          }
        }
        if (got.length > best.length) {
          best = got;
          where = [ox, oy];
        }
      }
    }
    if (best.length === 0) continue;
    // Then the squares that miss a few cells, in the same places.
    const length = commonLength(best);
    const [ox, oy] = where;
    for (let y = oy; y + FINE <= rows; y += FINE) {
      for (let x = ox; x + FINE <= columns; x += FINE) {
        const square = new Int8Array(64);
        for (let cell = 0; cell < 64; cell++) square[cell] = bits[(y + (cell >> 3)) * columns + x + (cell & 7)] as number;
        const b = mend(square, length);
        if (b) best.push({ tough: false, bytes: b, mended: true });
      }
    }
    return best;
  }
  return [];
}

// ---- tough: a picture that was shrunk or saved as JPEG

/** For every pixel, the sum of `a` within `reach` of it each way. */
function around(a: Float32Array, width: number, height: number, reach: number): Float32Array {
  const rows = new Float32Array(a.length);
  for (let y = 0; y < height; y++) {
    const at = y * width;
    let sum = 0;
    for (let x = -reach; x < width; x++) {
      if (x + reach < width) sum += a[at + x + reach] as number;
      if (x - reach > 0) sum -= a[at + x - reach - 1] as number;
      if (x >= 0) rows[at + x] = sum;
    }
  }
  const out = new Float32Array(a.length);
  const sum = new Float64Array(width);
  for (let y = -reach; y < height; y++) {
    const inn = (y + reach) * width;
    const gone = (y - reach - 1) * width;
    for (let x = 0; x < width; x++) {
      if (y + reach < height) sum[x] = (sum[x] as number) + (rows[inn + x] as number);
      if (gone >= 0) sum[x] = (sum[x] as number) - (rows[gone + x] as number);
      if (y >= 0) out[y * width + x] = sum[x] as number;
    }
  }
  return out;
}

/**
 * How much darker each pixel is than the page around it, weighed by how calm the picture is
 * there: 0 at letters and edges, little beside them, where a JPEG is at its worst.
 */
function dimness(px: ArrayLike<number>, width: number, height: number): Float32Array {
  const n = width * height;
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) light[i] = (px[i * 4] as number) * 0.299 + (px[i * 4 + 1] as number) * 0.587 + (px[i * 4 + 2] as number) * 0.114 - 128;
  const edge = new Float32Array(n);
  for (let i = width; i < n; i++) if (Math.abs((light[i] as number) - (light[i - 1] as number)) > 12 || Math.abs((light[i] as number) - (light[i - width] as number)) > 12) edge[i] = 1;
  const near = around(edge, width, height, 2);
  const flat = edge;
  const kept = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    flat[i] = near[i] === 0 ? 1 : 0;
    kept[i] = flat[i] ? (light[i] as number) : 0;
  }
  const mean = around(kept, width, height, 14);
  const count = around(flat, width, height, 14);
  const out = light;
  for (let i = 0; i < n; i++) {
    const c = count[i] as number;
    const d = flat[i] && c > 150 ? (mean[i] as number) / c - (light[i] as number) : 9;
    // Past this it is the page's own shape, not the layer.
    out[i] = Math.abs(d) < 7 ? d : 0;
    flat[i] = out[i] ? 1 : 0;
    kept[i] = (out[i] as number) ** 2;
  }
  const rough = around(kept, width, height, 6);
  const some = around(flat, width, height, 6);
  for (let i = 0; i < n; i++) if (out[i]) out[i] = (out[i] as number) / ((rough[i] as number) / (some[i] as number) + 0.3);
  return out;
}

interface Place {
  size: number;
  x: number;
  y: number;
  score: number;
}

/** Quarters of a cell across a square. */
const BINS = TOUGH * 4;

/**
 * Where squares of cells `size` pixels large lie, if there are any: the part of the picture is
 * laid over itself square by square, and the marks looked for in what adds up.
 */
function lay(dim: Float32Array, width: number, part: { x: number; y: number; w: number; h: number }, size: number, stride: number): Place {
  const bins = new Float32Array(BINS * BINS);
  const col = Uint8Array.from({ length: part.w }, (_, i) => Math.floor(((part.x + i + 0.5) / size) * 4) % BINS);
  for (let j = 0; j < part.h; j++) {
    const row = (Math.floor(((part.y + j + 0.5) / size) * 4) % BINS) * BINS;
    const at = (part.y + j) * width + part.x;
    for (let i = 0; i < part.w; i++) bins[row + (col[i] as number)] = (bins[row + (col[i] as number)] as number) + (dim[at + i] as number);
  }
  // Each bin as the corner of a cell: the sum of 4 x 4.
  const wide = new Float32Array(bins.length);
  const cell = new Float32Array(bins.length);
  for (let y = 0; y < BINS; y++) for (let x = 0; x < BINS; x++) for (let k = 0; k < 4; k++) wide[y * BINS + x] = (wide[y * BINS + x] as number) + (bins[y * BINS + ((x + k) % BINS)] as number);
  for (let y = 0; y < BINS; y++) for (let k = 0; k < 4; k++) for (let x = 0; x < BINS; x++) cell[y * BINS + x] = (cell[y * BINS + x] as number) + (wide[((y + k) % BINS) * BINS + x] as number);
  let best = 0;
  let bx = 0;
  let by = 0;
  let all = 0;
  let n = 0;
  for (let y = 0; y < BINS; y += stride) {
    for (let x = 0; x < BINS; x += stride) {
      let sum = 0;
      for (let i = 0; i < MARKS; i++) {
        const c = CELLS[i] as number;
        const v = cell[((y + 4 * Math.floor(c / TOUGH)) % BINS) * BINS + ((x + 4 * (c % TOUGH)) % BINS)] as number;
        sum += FLIPS[i] ? v : -v;
      }
      all += sum * sum;
      n++;
      if (sum > best) {
        best = sum;
        bx = x;
        by = y;
      }
    }
  }
  return { size, x: (bx / 4) * size, y: (by / 4) * size, score: all > 0 ? best / Math.sqrt(all / n) : 0 };
}

/** Past this the marks are there, and not chance. */
const SURE = 6.5;

function find(dim: Float32Array, width: number, height: number): Place | null {
  const whole = { x: 0, y: 0, w: width, h: height };
  let best: Place = { size: 0, x: 0, y: 0, score: 0 };
  const take = (p: Place): void => {
    if (p.score > best.score) best = p;
  };
  for (const s of SIZES) take(lay(dim, width, whole, s, 1));
  if (best.score > SURE) return best;
  // Shrunk by who knows how much: every size, in the calmest part, then closer in on the whole.
  const w = Math.min(width, 512);
  const h = Math.min(height, 512);
  let part = { x: 0, y: 0, w, h };
  let calm = -1;
  for (let y = 0; y + h <= height; y += 128) {
    for (let x = 0; x + w <= width; x += 128) {
      let n = 0;
      for (let j = y; j < y + h; j += 8) for (let i = x; i < x + w; i += 8) if (dim[j * width + i]) n++;
      if (n > calm) {
        calm = n;
        part = { x, y, w, h };
      }
    }
  }
  best = { size: 0, x: 0, y: 0, score: 0 };
  for (let s = 2.2; s < 9; s *= 1.0018) take(lay(dim, width, part, s, 2));
  if (best.score < 4.5) return null;
  for (const by of [0.0016, 0.0008, 0.0004, 0.0002]) {
    const s = best.size;
    if (by === 0.0016) best = lay(dim, width, whole, s, 1);
    take(lay(dim, width, whole, s * (1 + by), 1));
    take(lay(dim, width, whole, s * (1 - by), 1));
  }
  return best.score > SURE ? best : null;
}

function readTough(px: ArrayLike<number>, width: number, height: number): Packet[] {
  const dim = dimness(px, width, height);
  const at = find(dim, width, height);
  if (!at) return [];
  // The first whole square begins at (x, y); one before it may show in part.
  const across = Math.ceil((width - at.x) / at.size / TOUGH) + 1;
  const down = Math.ceil((height - at.y) / at.size / TOUGH) + 1;
  const columns = across * TOUGH;
  const cells = new Float32Array(columns * down * TOUGH);
  const col = Int32Array.from({ length: width }, (_, x) => Math.floor((x + 0.5 - at.x) / at.size) + TOUGH);
  for (let y = 0; y < height; y++) {
    const row = (Math.floor((y + 0.5 - at.y) / at.size) + TOUGH) * columns;
    for (let x = 0; x < width; x++) cells[row + (col[x] as number)] = (cells[row + (col[x] as number)] as number) + (dim[y * width + x] as number);
  }
  const squares: Float32Array[] = [];
  const out: Packet[] = [];
  const known = new Set<number>();
  const read = (bits: Float32Array): void => {
    const bytes = decode(bits);
    const seed = ((bytes[0] as number) << 8) | (bytes[1] as number);
    if (!passes(bytes) || known.has(seed)) return;
    known.add(seed);
    out.push({ tough: true, bytes });
  };
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const bits = new Float32Array(CODED);
      let shown = 0;
      for (let i = 0; i < CODED; i++) {
        const cell = CELLS[i + MARKS] as number;
        const v = cells[(y * TOUGH + Math.floor(cell / TOUGH)) * columns + x * TOUGH + (cell % TOUGH)] as number;
        if (v) shown++;
        bits[i] = FLIPS[i + MARKS] ? -v : v;
      }
      squares.push(bits);
      if (shown > CODED * 0.4) read(bits);
    }
  }
  // Copies of one square laid over each other, for each number of squares that may repeat.
  for (const tiles of TILES) {
    if (tiles >= squares.length) break;
    const sums = Array.from({ length: tiles }, () => new Float32Array(CODED));
    squares.forEach((bits, n) => {
      const sum = sums[tileAt(n % across, Math.floor(n / across), tiles)] as Float32Array;
      for (let i = 0; i < CODED; i++) sum[i] = (sum[i] as number) + (bits[i] as number);
    });
    for (const sum of sums) read(sum);
  }
  return out;
}

export interface PaperProgress {
  /** Whether the picture carries a document at all. */
  found: boolean;
  /** How much of it is known, from 0 to 1, by every picture so far. */
  part: number;
  /** The document's bytes, once all of it is known. */
  bytes: Uint8Array | null;
}

/** Reads pictures of a page. A picture that shows too little is kept, and the next adds to it. */
export class PaperReader {
  private length = 0;
  /** Solved rows by the symbol each one gives: its factors, then its bytes. */
  private rows: (Uint8Array | null)[] = [];
  private rank = 0;

  add(rgba: ArrayLike<number>, width: number, height: number): PaperProgress {
    const none: PaperProgress = { found: false, part: 0, bytes: null };
    if (width < 100 || height < 100) return none;
    const packets = [...readFine(rgba, width, height), ...readTough(rgba, width, height)];
    // One document only: the length most of them say.
    const length = commonLength(packets);
    const mine = packets.filter((p) => (((p.bytes[2] as number) << 8) | (p.bytes[3] as number)) === length);
    const sure = mine.filter((p) => !p.mended);
    if (sure.length < 2 || length > PAPER_MAX) return none;
    if (length !== this.length) this.start(length);
    // The mended ones last, only if they are needed. When it does not add up: this picture alone
    // (two documents can be of one length), then without them.
    for (const some of [[...sure, ...mine.filter((p) => p.mended)], null, sure]) {
      if (some === null || some === sure) this.start(length);
      const bytes = this.solve(some ?? mine);
      if (bytes !== 'wrong') return { found: true, part: this.part, bytes };
    }
    return { found: true, part: this.part, bytes: null };
  }

  private get part(): number {
    return this.rows.length ? this.rank / this.rows.length : 0;
  }

  private start(length: number): void {
    this.length = length;
    this.rows = new Array<Uint8Array | null>(Math.ceil(length / SYMBOL)).fill(null);
    this.rank = 0;
  }

  private solve(packets: readonly Packet[]): Uint8Array | null | 'wrong' {
    const k = this.rows.length;
    for (const { tough, bytes } of packets) {
      for (let p = 0; p < parts(tough) && this.rank < k; p++) {
        const row = new Uint8Array(k + SYMBOL);
        row.set(factors(tough, ((bytes[0] as number) << 8) | (bytes[1] as number), p, k));
        row.set(bytes.subarray(4 + p * SYMBOL, 4 + (p + 1) * SYMBOL), k);
        for (let i = 0; i < k; i++) {
          const f = row[i] as number;
          if (f === 0) continue;
          const known = this.rows[i];
          if (known) {
            addTimes(row, known, f, i);
            continue;
          }
          const by = 255 - (LOG[f] as number);
          for (let j = i; j < row.length; j++) if (row[j]) row[j] = EXP[by + (LOG[row[j] as number] as number)] as number;
          this.rows[i] = row;
          this.rank++;
          break;
        }
      }
    }
    if (this.rank < k) return null;
    const out = new Uint8Array(k * SYMBOL);
    for (let i = k - 1; i >= 0; i--) {
      const sum = (this.rows[i] as Uint8Array).slice(k);
      const f = this.rows[i] as Uint8Array;
      for (let j = i + 1; j < k; j++) addTimes(sum, out.subarray(j * SYMBOL, (j + 1) * SYMBOL), f[j] as number);
      out.set(sum, i * SYMBOL);
    }
    const bytes = out.slice(0, this.length);
    const check = ((bytes[1] as number) << 24) | ((bytes[2] as number) << 16) | ((bytes[3] as number) << 8) | (bytes[4] as number);
    return check >>> 0 === crc32(bytes.subarray(5)) ? bytes : 'wrong';
  }
}

// ------------------------------------------------------------------ the document

const through = async (bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> =>
  new Uint8Array(await new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>) as BodyInit).arrayBuffer());

/** A document as the bytes a page carries: a version, a check, its name and its text, packed. */
export async function sealDocument(name: string, text: string): Promise<Uint8Array> {
  const packed = await through(new TextEncoder().encode(`${name.replace(/\0/g, '')}\0${text}`), new CompressionStream('deflate-raw'));
  const out = new Uint8Array(packed.length + 5);
  const c = crc32(packed);
  out.set([VERSION, c >>> 24, (c >>> 16) & 255, (c >>> 8) & 255, c & 255]);
  out.set(packed, 5);
  return out;
}

/** The document in those bytes, or null when they are of a later version or damaged. */
export async function openDocument(bytes: Uint8Array): Promise<{ name: string; text: string } | null> {
  if (bytes[0] !== VERSION) return null;
  try {
    const all = new TextDecoder().decode(await through(bytes.subarray(5), new DecompressionStream('deflate-raw')));
    const at = all.indexOf('\0');
    return at < 0 ? null : { name: all.slice(0, at), text: all.slice(at + 1) };
  } catch {
    return null;
  }
}
