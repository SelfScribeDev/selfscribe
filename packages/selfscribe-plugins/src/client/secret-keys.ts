/**
 * Keys of unlocked encrypted blocks (D136), in memory only: never written to storage, a
 * preference, the text or the undo history. A key is a non-extractable `CryptoKey`, so not even
 * this page can read its bytes back. Keys are found by the block's salt and iterations (a block
 * saved again keeps both), so an unlocked block stays open while the preview draws it again.
 *
 * Locking forgets keys: one block's Lock button, or everything after the idle time (a plugin
 * setting) with no key or pointer activity on the page.
 */

const keys = new Map<string, CryptoKey>();
const watchers = new Set<{ id: string; lock: () => void }>();

let idleMs = 5 * 60_000;
let timer: ReturnType<typeof setTimeout> | undefined;
let listening: Document | null = null;
let lastPoke = 0;

/** Minutes of no activity after which every key is forgotten (the `idle` setting). */
export function setIdleMinutes(minutes: number): void {
  if (Number.isFinite(minutes) && minutes > 0) idleMs = Math.round(minutes * 60_000);
  if (keys.size > 0) arm();
}

function arm(): void {
  clearTimeout(timer);
  timer = keys.size > 0 ? setTimeout(forgetAll, idleMs) : undefined;
}

/** Activity on the page puts the idle lock back (at most once a second). */
function poke(): void {
  const now = Date.now();
  if (now - lastPoke < 1000) return;
  lastPoke = now;
  arm();
}

const EVENTS = ["keydown", "pointerdown", "wheel", "touchstart"] as const;

function listen(doc: Document | undefined): void {
  if (!doc || listening === doc) return;
  unlisten();
  for (const e of EVENTS) doc.addEventListener(e, poke, { capture: true, passive: true });
  listening = doc;
}

function unlisten(): void {
  if (!listening) return;
  for (const e of EVENTS) listening.removeEventListener(e, poke, { capture: true });
  listening = null;
}

/** The key that opened blocks with this `keyId`, if it is still remembered. */
export function rememberedKey(id: string): CryptoKey | null {
  return keys.get(id) ?? null;
}

/** Remembers `key` for blocks with this `keyId` until they are locked or the page is idle. */
export function rememberKey(id: string, key: CryptoKey, doc: Document | undefined = globalThis.document): void {
  keys.set(id, key);
  listen(doc);
  lastPoke = Date.now();
  arm();
}

/** Forgets one key; every block showing it locks. */
export function forgetKey(id: string): void {
  keys.delete(id);
  for (const w of [...watchers]) if (w.id === id) w.lock();
  if (keys.size === 0) {
    arm();
    unlisten();
  }
}

/** Forgets every key; every open block locks. */
export function forgetAll(): void {
  keys.clear();
  clearTimeout(timer);
  timer = undefined;
  unlisten();
  for (const w of [...watchers]) w.lock();
}

/** Calls `lock` when the key `id` is forgotten; returns the unsubscribe. */
export function onForget(id: string, lock: () => void): () => void {
  const w = { id, lock };
  watchers.add(w);
  return () => void watchers.delete(w);
}

/** How many keys are held (tests). */
export function heldKeys(): number {
  return keys.size;
}
