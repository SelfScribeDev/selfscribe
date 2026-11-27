/**
 * Store paths and resolver keys.
 *
 * The engine (D17) joins an import path with the importing file's directory and normalises
 * `.` and `..` into a canonical `/`-separated key; a leading `/` is dropped. `..` above the
 * root stays in the key (D67) and hosts must refuse it. Store paths use the same form.
 */

const REMOTE = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//;

/**
 * Canonicalises a store path or resolver key: `\`-free, `/`-separated, relative to the store
 * root. A leading `/`, empty segments and `.` segments are dropped. Returns `null` for keys
 * that must be refused: any `..` segment (D67), remote `scheme://` keys, empty paths, and
 * segments containing `\` or NUL (they cannot name a file portably).
 */
export function canonicalPath(path: string): string | null {
  if (REMOTE.test(path)) return null;
  const out: string[] = [];
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') return null;
    if (segment.includes('\\') || segment.includes('\0')) return null;
    out.push(segment);
  }
  return out.length === 0 ? null : out.join('/');
}

/** Like {@link canonicalPath} but throws a `TypeError` naming the path when it is refused. */
export function requirePath(path: string): string {
  const canonical = canonicalPath(path);
  if (canonical === null) throw new TypeError(`invalid path '${path}'`);
  return canonical;
}

/** The segments of a canonical path. */
export function splitPath(path: string): string[] {
  return path.split('/');
}

/** The directory part of a canonical path (`''` for a file at the root). */
export function dirname(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/** The last segment of a path. */
export function basename(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? path : path.slice(slash + 1);
}
