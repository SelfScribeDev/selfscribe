// Applying a plugin's change to a text (D83): its offsets are UTF-8 bytes, and each change says
// what it expects to replace. Shared by the example pages and the front page's demo.

import type { EditRequest } from 'selfscribe/client';

const utf8 = new TextEncoder();
const text8 = new TextDecoder();

/** `request`'s changes made to `text`, or null when one does not find what it expects. */
export function applyChanges(text: string, request: EditRequest): string | null {
  let bytes = utf8.encode(text);
  const [lo, hi] = request.within;
  // From the end, so earlier offsets stay right.
  for (const c of [...request.changes].sort((a, b) => b.from - a.from)) {
    if (c.from < lo || c.to > hi || c.from > c.to || c.to > bytes.length) return null;
    if (text8.decode(bytes.subarray(c.from, c.to)) !== c.expect) return null;
    const insert = utf8.encode(c.insert);
    const next = new Uint8Array(bytes.length - (c.to - c.from) + insert.length);
    next.set(bytes.subarray(0, c.from));
    next.set(insert, c.from);
    next.set(bytes.subarray(c.to), c.from + insert.length);
    bytes = next;
  }
  return text8.decode(bytes);
}

/** The one change (in UTF-16 offsets) that turns `a` into `b`: what lies between their common start and end. */
export function difference(a: string, b: string): { from: number; to: number; insert: string } {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  return { from: start, to: endA, insert: b.slice(start, endB) };
}
