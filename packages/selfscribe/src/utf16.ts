// UTF-8 byte offsets (the engine's spans, D53) to UTF-16 code-unit offsets (JS strings,
// CodeMirror) and back.
//
// The map is built from the exact string the engine parsed. Only non-ASCII characters are
// recorded, so an ASCII document costs nothing and lookups are a binary search over the
// non-ASCII characters before the offset. A lone surrogate counts as U+FFFD (3 bytes), which
// is what `TextEncoder` and wasm-bindgen send to the engine.

/** Two-way offset map between UTF-8 bytes and UTF-16 code units for one string. */
export class Utf16Map {
  /** Length of the string in UTF-8 bytes. */
  readonly byteLength: number;
  /** Length of the string in UTF-16 code units. */
  readonly length: number;
  // Per non-ASCII character: start and end byte, start and end code unit.
  private readonly bStart: Uint32Array;
  private readonly bEnd: Uint32Array;
  private readonly uStart: Uint32Array;
  private readonly uEnd: Uint32Array;
  private readonly count: number;

  constructor(source: string) {
    const n = source.length;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const c = source.charCodeAt(i);
      if (c < 0x80) continue;
      count++;
      if (isHigh(c) && i + 1 < n && isLow(source.charCodeAt(i + 1))) i++;
    }
    this.count = count;
    this.length = n;
    this.bStart = new Uint32Array(count);
    this.bEnd = new Uint32Array(count);
    this.uStart = new Uint32Array(count);
    this.uEnd = new Uint32Array(count);
    let b = 0;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const c = source.charCodeAt(i);
      if (c < 0x80) {
        b++;
        continue;
      }
      this.bStart[k] = b;
      this.uStart[k] = i;
      if (c < 0x800) {
        b += 2;
      } else if (isHigh(c) && i + 1 < n && isLow(source.charCodeAt(i + 1))) {
        b += 4;
        i++;
      } else {
        b += 3;
      }
      this.bEnd[k] = b;
      this.uEnd[k] = i + 1;
      k++;
    }
    this.byteLength = b;
  }

  /** The UTF-16 offset of a UTF-8 byte offset. Offsets inside a character map to its start. */
  toUtf16(byteOffset: number): number {
    const byte = clamp(byteOffset, this.byteLength);
    const k = lastAtOrBefore(this.bStart, this.count, byte);
    if (k < 0) return byte;
    const end = this.bEnd[k] as number;
    if (byte < end) return this.uStart[k] as number;
    return (this.uEnd[k] as number) + (byte - end);
  }

  /**
   * The UTF-8 byte offset of a UTF-16 offset. An offset between the two halves of a
   * surrogate pair maps to the character's start, or its end when `roundUp` is set.
   */
  toUtf8(unitOffset: number, roundUp = false): number {
    const unit = clamp(unitOffset, this.length);
    const k = lastAtOrBefore(this.uStart, this.count, unit);
    if (k < 0) return unit;
    const start = this.uStart[k] as number;
    const end = this.uEnd[k] as number;
    if (unit < end) return unit === start || !roundUp ? (this.bStart[k] as number) : (this.bEnd[k] as number);
    return (this.bEnd[k] as number) + (unit - end);
  }
}

/** D53 helper: a function mapping UTF-8 byte offsets in `source` to UTF-16 offsets. */
export function toUtf16(source: string): (byteOffset: number) => number {
  const map = new Utf16Map(source);
  return (byteOffset) => map.toUtf16(byteOffset);
}

function isHigh(c: number): boolean {
  return c >= 0xd800 && c <= 0xdbff;
}

function isLow(c: number): boolean {
  return c >= 0xdc00 && c <= 0xdfff;
}

function clamp(x: number, max: number): number {
  if (!(x > 0)) return 0; // also NaN
  return x > max ? max : Math.floor(x);
}

/** Index of the last element `<= x` in the sorted prefix `a[0..n)`, or -1. */
function lastAtOrBefore(a: Uint32Array, n: number, x: number): number {
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((a[mid] as number) <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}
