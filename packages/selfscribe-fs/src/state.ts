/**
 * Editor state in `.selfscribe/state.json` (05 §4): open tabs and fold state only, never rules.
 * The folder is safe to delete; a missing or broken file loads as the empty state.
 */

import { canonicalPath } from './path.js';
import type { FileStore } from './types.js';

/** Where the state file lives, relative to the folder root. */
export const STATE_PATH = '.selfscribe/state.json';

/** The editor state kept per folder. */
export interface EditorState {
  /** Open tabs, in order, as store paths. */
  tabs: string[];
  /** The active tab, or `null`. Always one of `tabs`. */
  active: string | null;
  /** Folded regions per file: 1-based line numbers of each folded region's first line, sorted. */
  folds: Record<string, number[]>;
}

/** An empty state. */
export function emptyState(): EditorState {
  return { tabs: [], active: null, folds: {} };
}

/**
 * Reads `.selfscribe/state.json` from a store. Never throws on content: a missing file, invalid
 * JSON or unexpected values give the empty state, and invalid entries are dropped.
 */
export async function loadState(store: FileStore): Promise<EditorState> {
  let text: string | null;
  try {
    text = await store.read(STATE_PATH);
  } catch {
    return emptyState();
  }
  if (text === null) return emptyState();
  try {
    return sanitizeState(JSON.parse(text) as unknown);
  } catch {
    return emptyState();
  }
}

/** Writes `.selfscribe/state.json` (creating `.selfscribe/`), keeping only tabs and folds. */
export async function saveState(store: FileStore, state: EditorState): Promise<void> {
  const clean = sanitizeState(state);
  await store.write(STATE_PATH, `${JSON.stringify({ version: 1, ...clean }, null, 2)}\n`);
}

/** Normalises a parsed state: canonical paths, no duplicates, positive integer lines, no other keys. */
export function sanitizeState(value: unknown): EditorState {
  const input = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const tabs: string[] = [];
  if (Array.isArray(input.tabs)) {
    for (const tab of input.tabs) {
      const path = typeof tab === 'string' ? canonicalPath(tab) : null;
      if (path !== null && !tabs.includes(path)) tabs.push(path);
    }
  }
  const activePath = typeof input.active === 'string' ? canonicalPath(input.active) : null;
  const active = activePath !== null && tabs.includes(activePath) ? activePath : null;
  const folds: Record<string, number[]> = {};
  if (typeof input.folds === 'object' && input.folds !== null && !Array.isArray(input.folds)) {
    for (const [file, lines] of Object.entries(input.folds as Record<string, unknown>)) {
      const path = canonicalPath(file);
      if (path === null || !Array.isArray(lines)) continue;
      const clean = [...new Set(lines.filter((n): n is number => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
      if (clean.length > 0) folds[path] = clean;
    }
  }
  return { tabs, active, folds };
}
