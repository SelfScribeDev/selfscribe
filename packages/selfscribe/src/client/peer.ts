/**
 * Optional peer loading (04 §4). Only packages the host installed are imported; a
 * document can never name a module or a URL.
 */

/** Thrown by a built-in plugin when its optional peer (`mermaid`, `katex`) cannot be loaded. */
export class MissingPeerError extends Error {
  /** The package name that could not be loaded. */
  readonly peer: string;

  constructor(peer: string, cause?: unknown) {
    super(`optional peer '${peer}' is not available`, { cause });
    this.name = "MissingPeerError";
    this.peer = peer;
  }
}

/**
 * Wrap a loader so it runs at most once, unwraps a CommonJS-interop `default`, checks the
 * module shape, and turns any failure into a `MissingPeerError`.
 */
export function lazyPeer<T>(
  peer: string,
  load: () => Promise<unknown>,
  check: (mod: unknown) => mod is T,
): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= Promise.resolve()
      .then(load)
      .then(
        (mod) => {
          const api = pickModule(mod, check);
          if (api === undefined) throw new MissingPeerError(peer, new TypeError(`'${peer}' has an unexpected shape`));
          return api;
        },
        (err: unknown) => {
          throw new MissingPeerError(peer, err);
        },
      );
    return pending;
  };
}

function pickModule<T>(mod: unknown, check: (m: unknown) => m is T): T | undefined {
  if (isObject(mod) && "default" in mod && check(mod.default)) return mod.default;
  if (check(mod)) return mod;
  return undefined;
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return (typeof v === "object" || typeof v === "function") && v !== null;
}
