// The worker's logic, free of any Worker global so it can be tested directly.
//
// The engine's resolver is synchronous (D17), but the files live on the main thread (it
// owns the file handles). So the worker parses with what it has cached, reads
// `doc.imports` for keys that did not resolve, asks the main thread for them, caches the
// answers (including "missing") and parses again: at most MAX_ROUNDS requests per parse.

import { decorations, parse, render_html } from './core.js';
import { PATCH_LIMITS, applyPatch, ownCopy, patchBase, planPatch, resultDifference, type PatchBase, type PatchLimits } from './patch.js';
import type { Block, ClassStyle, Decoration, Diagnostic, Fold, ImportRecord, PaletteEntry, ParseOptions, Rule, Settings } from './types.js';

/** Everything the editor needs from one parse, all offsets UTF-16 (06 §2). */
export interface WorkerResult {
  html: string;
  css: string;
  blocks: Block[];
  decorations: Decoration[];
  folds: Fold[];
  diagnostics: Diagnostic[];
  rules: Rule[];
  settings: Settings;
  imports: ImportRecord[];
  /** The palette and class styles (D129, D130); empty or absent when the document has none. */
  palette?: PaletteEntry[];
  classStyles?: ClassStyle[];
}

/** Parse options that can cross a `postMessage` boundary (no resolver function). */
export type WorkerParseOptions = Omit<ParseOptions, 'resolver'>;

/** Upper bound on resolve requests for one parse. */
export const MAX_ROUNDS = 8;

/** Asks the main thread for files; answers `[key, text | null]`. */
export type FetchFiles = (keys: string[]) => Promise<[string, string | null][]>;

/** File texts by canonical key; `null` records a file known to be missing. */
export type FileCache = Map<string, string | null>;

/** D67: a host must never read a key with a `..` segment. */
export function refusedKey(key: string): boolean {
  return key.split('/').includes('..');
}

/**
 * Parses `source`, fetching unresolved imports and includes through `fetchFiles` until
 * everything resolves, nothing new is missing, or `maxRounds` requests have been made.
 */
export function parseWithImports(
  source: string | Uint8Array,
  options: WorkerParseOptions,
  cache: FileCache,
  fetchFiles: FetchFiles,
  maxRounds = MAX_ROUNDS,
): Promise<WorkerResult> {
  return parseLoop(source, options, cache, fetchFiles, maxRounds, collect);
}

/** `parseWithImports`, returning the result packed for `postMessage` (see `PackedResult`). */
export function parseWithImportsPacked(
  source: string | Uint8Array,
  options: WorkerParseOptions,
  cache: FileCache,
  fetchFiles: FetchFiles,
  maxRounds = MAX_ROUNDS,
): Promise<PackedResult> {
  return parseLoop(source, options, cache, fetchFiles, maxRounds, collectPacked);
}

async function parseLoop<T>(
  source: string | Uint8Array,
  options: WorkerParseOptions,
  cache: FileCache,
  fetchFiles: FetchFiles,
  maxRounds: number,
  collect: (doc: Document) => T,
): Promise<T> {
  const resolver = (key: string): string | null => cache.get(key) ?? null;
  for (let round = 0; ; round++) {
    const doc = parse(source, { ...options, resolver });
    try {
      const missing: string[] = [];
      for (const rec of doc.imports) {
        if (rec.resolved || cache.has(rec.key) || missing.includes(rec.key)) continue;
        if (refusedKey(rec.key)) cache.set(rec.key, null);
        else missing.push(rec.key);
      }
      if (missing.length === 0 || round >= maxRounds) return collect(doc);
      let answers: [string, string | null][] = [];
      try {
        answers = await fetchFiles(missing);
      } catch {
        answers = []; // a failing host means "missing"; the parse still completes
      }
      for (const [key, text] of answers) {
        if (missing.includes(key)) cache.set(key, typeof text === 'string' ? text : null);
      }
      for (const key of missing) if (!cache.has(key)) cache.set(key, null);
    } finally {
      doc.free();
    }
  }
}

type Document = ReturnType<typeof parse>;

function collect(doc: Document): WorkerResult {
  const out = render_html(doc);
  return {
    html: out.html,
    css: out.css,
    blocks: out.blocks,
    decorations: decorations(doc),
    folds: doc.folds,
    diagnostics: doc.diagnostics,
    rules: doc.rules,
    settings: doc.settings,
    imports: doc.imports,
    palette: doc.palette,
    classStyles: doc.classStyles,
  };
}

/**
 * A result as the worker posts it (track L). Structured-cloning a large document's result
 * object by object cost the main thread about 200 ms per parse (a 2 MB document has about
 * 150 000 decorations), so decorations and block spans travel as typed arrays (transferred,
 * not copied), block HTML as one array of strings, and `html` not at all when it is the
 * blocks joined, each followed by `\n` (D65); `unpackResult` rebuilds the `WorkerResult`.
 */
export interface PackedResult {
  css: string;
  /** `[from0, to0, from1, to1, ..]` (UTF-16) per block. */
  spans: Uint32Array;
  /** Each block's HTML, in the order of `spans`. */
  htmls: string[];
  /** Five numbers per decoration: from, to (UTF-16), rule (0: none), kind, class index. */
  decorations: Uint32Array;
  classes: string[];
  /** The whole HTML, or `null` when it is `htmls` joined, each followed by `\n`. */
  html: string | null;
  folds: Fold[];
  diagnostics: Diagnostic[];
  rules: Rule[];
  settings: Settings;
  imports: ImportRecord[];
  /** The palette and class styles (D129, D130); empty when the document has none. */
  palette: PaletteEntry[];
  classStyles: ClassStyle[];
  /**
   * True when `rules` equals the rules of the result posted before this one, and is left
   * empty: the main thread puts that same array back. Typing in the body changes no rule, so
   * the rule table then keeps its identity and whatever is cached on it (compiled patterns,
   * menus) is not worked out again on every key.
   */
  rulesSame?: boolean;
}

const KINDS: readonly Decoration['kind'][] = ['node', 'mark', 'rules'];

function collectPacked(doc: Document): PackedResult {
  const out = doc.sourceSpans ? doc.wasm().render_html_spans() : doc.wasm().render_html();
  let spans: Uint32Array;
  let htmls: string[];
  let html: string | null;
  let css: string;
  try {
    spans = out.spans().slice();
    htmls = out.blocks();
    html = out.html();
    css = out.css();
  } finally {
    out.free();
  }
  for (let i = 0; i < spans.length; i++) spans[i] = doc.utf16(spans[i] as number);
  let joined = 0;
  for (const h of htmls) joined += h.length + 1;
  // D65: `html` is the blocks joined; checked by length so a change there cannot go unseen.
  if (joined === html.length) html = null;
  const raw = doc.wasm().decorations(undefined, undefined);
  let data: Uint32Array;
  let classes: string[];
  try {
    data = raw.data().slice();
    classes = raw.classes();
  } finally {
    raw.free();
  }
  for (let j = 0; j < data.length; j += 5) {
    data[j] = doc.utf16(data[j] as number);
    data[j + 1] = doc.utf16(data[j + 1] as number);
  }
  return {
    css,
    spans,
    htmls,
    decorations: data,
    classes,
    html,
    folds: doc.folds,
    diagnostics: doc.diagnostics,
    rules: doc.rules,
    settings: doc.settings,
    imports: doc.imports,
    palette: doc.palette,
    classStyles: doc.classStyles,
  };
}

/**
 * The result for `source` from the last one (`base`) by parsing only the island around what
 * changed (patch.ts), or null when the whole text has to be parsed. Imports come from `cache`
 * only: a file the small document asks for and the cache lacks means a whole parse.
 */
export function patchPacked(base: PatchBase, source: string, options: WorkerParseOptions, cache: FileCache, limits: PatchLimits = PATCH_LIMITS): PackedResult | null {
  const plan = planPatch(base, source, limits);
  if (!plan) return null;
  const doc = parse(plan.mini, { ...options, resolver: (key: string): string | null => cache.get(key) ?? null });
  try {
    if (doc.imports.some((rec) => !rec.resolved && !cache.has(rec.key))) return null;
    return applyPatch(base, plan, collectPacked(doc), source);
  } finally {
    doc.free();
  }
}

/** The buffers to transfer with a packed result. */
export function packedTransfer(p: PackedResult): ArrayBuffer[] {
  return [p.spans.buffer as ArrayBuffer, p.decorations.buffer as ArrayBuffer];
}

/**
 * The `WorkerResult` of a packed one. Decorations become objects in one tight loop (class
 * and kind strings are shared); `html`, when it was left out, is joined on first read.
 */
export function unpackResult(p: PackedResult): WorkerResult {
  const blocks: Block[] = new Array<Block>(p.htmls.length);
  for (let i = 0; i < blocks.length; i++) {
    blocks[i] = { from: p.spans[2 * i] ?? 0, to: p.spans[2 * i + 1] ?? 0, html: p.htmls[i] ?? '' };
  }
  const d = p.decorations;
  const decorations: Decoration[] = new Array<Decoration>(Math.floor(d.length / 5));
  for (let i = 0, j = 0; i < decorations.length; i++, j += 5) {
    const rule = d[j + 2] as number;
    decorations[i] = {
      from: d[j] as number,
      to: d[j + 1] as number,
      class: p.classes[d[j + 4] as number] ?? '',
      rule: rule === 0 ? null : rule,
      kind: KINDS[d[j + 3] as number] ?? 'node',
    };
  }
  const rest = {
    css: p.css,
    blocks,
    decorations,
    folds: p.folds,
    diagnostics: p.diagnostics,
    rules: p.rules,
    settings: p.settings,
    imports: p.imports,
    palette: p.palette,
    classStyles: p.classStyles,
  };
  if (p.html !== null) return { html: p.html, ...rest };
  let html: string | null = null;
  const result = rest as WorkerResult;
  Object.defineProperty(result, 'html', {
    enumerable: true,
    configurable: true,
    get: () => (html ??= blocks.map((b) => `${b.html}\n`).join('')),
    set: (v: string) => {
      html = v;
    },
  });
  return result;
}

/** A Markdown sample with the common constructs (about 60 KB), for `warmUp`. */
export function warmUpSample(): string {
  const part = [
    '# Heading with *emphasis* and `code`',
    '',
    'A paragraph with **strong** text, a [link](https://example.com), `inline code` and more words to wrap.',
    '',
    '## Section',
    '',
    '- item one with *em*',
    '- item two with [a link](#anchor)',
    '  - nested item',
    '1. first',
    '2. second',
    '',
    '> A quote with **strong** words.',
    '',
    '| Name | Type | Notes |',
    '| --- | --- | --- |',
    '| `a` | String | some *text* here |',
    '',
    '```',
    'code := value(1) ; comment',
    '```',
    '',
    '---',
    '',
  ].join('\n');
  return part.repeat(120);
}

/**
 * Parses a sample a few times so the engine's code is compiled at its fast tier before a
 * large document arrives: the first parse of a 2 MB document took about twice as long cold.
 * Each round is its own task, and `stop()` (a real parse was asked for) ends it at once.
 */
export async function warmUp(stop: () => boolean, rounds = 3, delay = 250): Promise<void> {
  const sample = warmUpSample();
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  await wait(delay);
  for (let i = 0; i < rounds && !stop(); i++) {
    try {
      await parseWithImportsPacked(sample, {}, new Map(), async () => []);
    } catch {
      return;
    }
    await wait(0);
  }
}

/** Main thread to worker. */
export type ToWorker =
  | { type: 'parse'; id: number; source: string | Uint8Array; options: WorkerParseOptions }
  | { type: 'files'; id: number; files: [string, string | null][] }
  | { type: 'invalidate'; key?: string };

/** Worker to main thread. */
export type FromWorker =
  | { type: 'need'; id: number; keys: string[] }
  | { type: 'result'; id: number; result: WorkerResult }
  | { type: 'packed'; id: number; packed: PackedResult }
  | { type: 'error'; id: number; message: string }
  /** A patched result turned out to differ from a whole parse: ask again for `path`. */
  | { type: 'stale'; path: string | null };

/** How the handler patches (tests pass their own). */
export interface PatchSettings extends PatchLimits {
  /** Milliseconds without a parse before a patched result is checked against a whole parse. */
  checkAfter: number;
  /** Told how each answer was made (tests; a host that wants to count). */
  report?: (how: 'patch' | 'whole') => void;
}

export const PATCH_SETTINGS: Readonly<PatchSettings> = Object.freeze({ ...PATCH_LIMITS, checkAfter: 400 });

/**
 * The worker's message handler. `post` sends to the main thread; `ready` is the engine's
 * `init()` promise. Returns the handler to call with each incoming message.
 */
export function createWorkerHandler(
  post: (msg: FromWorker, transfer?: ArrayBuffer[]) => void,
  ready: Promise<void>,
  patching: PatchSettings = PATCH_SETTINGS,
): (msg: ToWorker) => void {
  const cache: FileCache = new Map();
  // The last result of each large document (by its options, which hold its path), for the
  // next edit to patch. A few at most: each holds a document's worth of HTML.
  const bases = new Map<string, PatchBase>();
  let patchOn = true;
  let check: ReturnType<typeof setTimeout> | null = null;
  const keep = (key: string, source: string, packed: PackedResult): void => {
    bases.delete(key);
    if (!patchOn || source.length < patching.minSize) return;
    bases.set(key, patchBase(source, ownCopy(packed)));
    while (bases.size > 2) bases.delete(bases.keys().next().value as string);
  };
  /** When typing pauses: the whole parse of a patched text, compared with the patched result. */
  const checkLater = (key: string, options: WorkerParseOptions): void => {
    if (check !== null) clearTimeout(check);
    check = setTimeout(() => {
      check = null;
      const base = bases.get(key);
      if (!base) return;
      void parseWithImportsPacked(base.source, options, cache, fetchFiles).then(
        (whole) => {
          if (bases.get(key) !== base) return;
          const differs = resultDifference(base.packed, whole);
          if (differs !== null) {
            // Never trust it again in this worker; the main thread asks for this text again.
            patchOn = false;
            bases.clear();
            console.warn(`selfscribe: a patched result differed from the whole parse (${differs.slice(0, 200)}); patching is off`);
            post({ type: 'stale', path: options.path ?? null });
            return;
          }
          keep(key, base.source, whole);
        },
        () => undefined,
      );
    }, patching.checkAfter);
  };
  const parseFor = async (source: string | Uint8Array, options: WorkerParseOptions): Promise<PackedResult> => {
    if (check !== null) clearTimeout(check);
    check = null;
    const key = JSON.stringify(options);
    if (typeof source === 'string' && patchOn) {
      const base = bases.get(key);
      const patched = base ? patchPacked(base, source, options, cache, patching) : null;
      if (patched) {
        keep(key, source, patched);
        checkLater(key, options);
        patching.report?.('patch');
        return patched;
      }
    }
    const packed = await parseWithImportsPacked(source, options, cache, fetchFiles);
    patching.report?.('whole');
    if (typeof source === 'string') keep(key, source, packed);
    return packed;
  };
  const waiting = new Map<number, (files: [string, string | null][]) => void>();
  let nextNeed = 1;
  // The rules of the result posted last, as text: an equal table is not sent again.
  let lastRules: string | null = null;
  const shareRules = (packed: PackedResult): PackedResult => {
    const text = JSON.stringify(packed.rules);
    if (text === lastRules) return { ...packed, rules: [], rulesSame: true };
    lastRules = text;
    return packed;
  };
  const fetchFiles: FetchFiles = (keys) =>
    new Promise((resolve) => {
      const id = nextNeed++;
      waiting.set(id, resolve);
      post({ type: 'need', id, keys });
    });
  return (msg) => {
    switch (msg.type) {
      case 'parse':
        ready
          .then(() => parseFor(msg.source, msg.options ?? {}))
          .then(
            (packed) => post({ type: 'packed', id: msg.id, packed: shareRules(packed) }, packedTransfer(packed)),
            (err: unknown) => post({ type: 'error', id: msg.id, message: String(err) }),
          );
        break;
      case 'files': {
        const done = waiting.get(msg.id);
        waiting.delete(msg.id);
        done?.(Array.isArray(msg.files) ? msg.files : []);
        break;
      }
      case 'invalidate':
        if (msg.key === undefined) cache.clear();
        else cache.delete(msg.key);
        // A file changed: a result parsed with it is no base for a patch. (The editor says so
        // of the document itself after every edit, for the documents that embed it: that one
        // is not among its own imports.)
        for (const [k, base] of bases) {
          if (msg.key === undefined || base.packed.imports.some((rec) => rec.key === msg.key)) bases.delete(k);
        }
        break;
    }
  };
}
