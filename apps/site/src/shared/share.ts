// Shareable playground links: the document, deflated (fflate) and base64url-encoded, in the
// URL fragment (`#s=...`). The fragment never reaches a server. share-stream.ts reads and
// writes the same links with the browser's compression streams (the reader page).

import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { fromBase64Url, SHARE_PREFIX, toBase64Url } from './share-format.ts';

export { SHARE_PREFIX };

/** The fragment payload (without `#`) for a document. */
export function encodeShare(text: string): string {
  return SHARE_PREFIX + toBase64Url(deflateSync(strToU8(text), { level: 9 }));
}

/** The document in a fragment (with or without `#`), or null if it holds none or is corrupt. */
export function decodeShare(fragment: string): string | null {
  const f = fragment.startsWith('#') ? fragment.slice(1) : fragment;
  if (!f.startsWith(SHARE_PREFIX)) return null;
  const bytes = fromBase64Url(f.slice(SHARE_PREFIX.length));
  if (!bytes) return null;
  try {
    return strFromU8(inflateSync(bytes));
  } catch {
    return null;
  }
}
