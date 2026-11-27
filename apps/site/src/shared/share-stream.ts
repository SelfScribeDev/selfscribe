// Share links (`#s=...`, see share.ts) read and written with the browser's own compression
// streams, so the reader page needs no compression library. The links are the same: raw
// DEFLATE, base64url, after `s=`. A link either side writes, the other reads.

import { fromBase64Url, SHARE_PREFIX, toBase64Url } from './share-format.ts';

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The fragment payload (without `#`) for a document. */
export async function encodeShareAsync(text: string): Promise<string> {
  return SHARE_PREFIX + toBase64Url(await pipe(new TextEncoder().encode(text), new CompressionStream('deflate-raw')));
}

/** The document in a fragment (with or without `#`), or null if it holds none or is corrupt. */
export async function decodeShareAsync(fragment: string): Promise<string | null> {
  const f = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  if (!f.startsWith(SHARE_PREFIX)) return null;
  const bytes = fromBase64Url(f.slice(SHARE_PREFIX.length));
  if (!bytes || bytes.length === 0) return null;
  try {
    return new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw')));
  } catch {
    return null;
  }
}
