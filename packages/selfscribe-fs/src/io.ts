/** Small I/O helpers shared by the stores. */

import type { FileHandleLike, FileLike, PermissionMode } from './types.js';

const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
const encoder = new TextEncoder();

/**
 * Decodes UTF-8 lossily (invalid sequences become U+FFFD, as D8) and keeps a BOM, so text read
 * and written back is byte-identical for valid UTF-8.
 */
export function decodeText(bytes: Uint8Array): string {
  return decoder.decode(bytes);
}

/** Encodes text as UTF-8. */
export function encodeText(text: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(text);
}

/** A copy of some bytes backed by a fresh `ArrayBuffer`. */
export function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

/** Reads a file's bytes. */
export async function fileBytes(file: FileLike): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await file.arrayBuffer());
}

/** Reads a file's text with {@link decodeText}. */
export async function fileText(file: FileLike): Promise<string> {
  return decodeText(await fileBytes(file));
}

/**
 * Writes the whole content of a file handle in one writable stream.
 *
 * File System Access writes go to a swap file that replaces the original only on `close()`,
 * so a failure before `close()` leaves the file unchanged. On failure the stream is aborted
 * (discarding the swap file) and the error is rethrown.
 */
export async function writeHandle(
  handle: FileHandleLike,
  data: string | Uint8Array<ArrayBuffer>,
): Promise<void> {
  const writable = await handle.createWritable({ keepExistingData: false });
  try {
    await writable.write(data);
  } catch (error) {
    if (writable.abort) {
      try {
        await writable.abort(error);
      } catch {
        // The original error is the one worth reporting.
      }
    }
    throw error;
  }
  await writable.close();
}

/**
 * Ensures the page holds `mode` permission on a handle: queries it, and requests it when it is
 * not granted (a request needs a user gesture in browsers). Handles without permission methods
 * (fakes, or files from an upload) count as granted. Returns whether access is granted.
 */
export async function ensurePermission(
  handle: { queryPermission?: FileHandleLike['queryPermission']; requestPermission?: FileHandleLike['requestPermission'] },
  mode: PermissionMode = 'readwrite',
): Promise<boolean> {
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission({ mode })) === 'granted') return true;
  if (!handle.requestPermission) return false;
  return (await handle.requestPermission({ mode })) === 'granted';
}

/** True for the DOMException names the File System Access API uses for "no such entry". */
export function isNotFound(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'NotFoundError' || name === 'TypeMismatchError';
}

/** True when a picker was dismissed by the user. */
export function isAbort(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'AbortError';
}
