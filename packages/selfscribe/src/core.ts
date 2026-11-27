// The four API functions (03 §5) over the WASM engine, plus `init` and the `Document`
// wrapper. Edge-safe: no Node-only imports here or in anything this module imports.

import initWasm, { parse as wasmParse, parse_bytes as wasmParseBytes, fmt_block as wasmFmtBlock, type Doc } from '../wasm/selfscribe_wasm.js';
import type {
  Block,
  Decoration,
  Diagnostic,
  Fold,
  ImportRecord,
  ClassStyle,
  PaletteEntry,
  ParseOptions,
  RenderResult,
  ElementTree,
  TreeNode,
  Rule,
  Settings,
  WasmSource,
} from './types.js';
import { Utf16Map } from './utf16.js';

// Bits of the engine's `flags` argument (engine/crates/selfscribe-wasm FLAG_*).
const FLAG_ALLOW_RE = 1;
const FLAG_ALLOW_REMOTE = 1 << 1;
const FLAG_UNSAFE_HTML = 1 << 2;
const FLAG_FORMS = 1 << 3;

let loading: Promise<void> | null = null;
let ready = false;

/**
 * Loads the engine. Idempotent: later calls return the first call's promise. On the edge
 * pass bytes, a `Response`, a URL or a compiled module; without an argument the module is
 * fetched from next to the generated glue (`wasm/selfscribe_wasm_bg.wasm`), which works in
 * browsers and bundlers. `selfscribe/node` reads it from disk instead.
 */
export function init(wasm?: WasmSource): Promise<void> {
  if (loading) return loading;
  loading = initWasm(wasm === undefined ? undefined : { module_or_path: wasm }).then(
    () => {
      ready = true;
    },
    (err: unknown) => {
      loading = null; // allow a retry with another source
      throw err;
    },
  );
  return loading;
}

/** True once `init` has finished. */
export function initialized(): boolean {
  return ready;
}

function assertReady(): void {
  if (!ready) throw new Error('selfscribe: the engine is not loaded; await init() first');
}

interface Meta {
  folds: { kind: Fold['kind']; level: number; span: [number, number] }[];
  diagnostics: {
    severity: Diagnostic['severity'];
    message: string;
    span: [number, number];
    file: string | null;
    line: number;
    col: number;
  }[];
  settings: Settings;
  rules: Rule[];
  imports: ImportRecord[];
  /** Present only when the document has a palette or class styles (D129, D130). */
  palette?: PaletteEntry[];
  classes?: ClassStyle[];
}

/**
 * A parsed document. Positions it exposes are UTF-16 code units (D53). Call `free()` when
 * done to release the engine's memory (it is also reclaimed when garbage collected).
 */
export class Document {
  /** The text that was parsed (for `Uint8Array` input, the lossily decoded text, D8). */
  readonly source: string;
  private handle: Doc | null;
  private readonly map: Utf16Map;
  /** Texts the resolver returned, to convert diagnostics that belong to other files. */
  private readonly files: Map<string, string>;
  private meta: Meta | null = null;
  private diags: Diagnostic[] | null = null;
  private foldList: Fold[] | null = null;
  /** @internal Render with source spans (D101). */
  readonly sourceSpans: boolean;

  /** @internal Use `parse`. */
  constructor(handle: Doc, source: string, files: Map<string, string>, sourceSpans = false) {
    this.handle = handle;
    this.source = source;
    this.map = new Utf16Map(source);
    this.files = files;
    this.sourceSpans = sourceSpans;
  }

  /** @internal The live engine handle. */
  wasm(): Doc {
    if (!this.handle) throw new Error('selfscribe: document has been freed');
    return this.handle;
  }

  /** @internal UTF-8 byte offset to UTF-16 offset in `source`. */
  utf16(byte: number): number {
    return this.map.toUtf16(byte);
  }

  /** @internal UTF-16 offset in `source` to UTF-8 byte offset. */
  utf8(unit: number, roundUp = false): number {
    return this.map.toUtf8(unit, roundUp);
  }

  private loadMeta(): Meta {
    if (!this.meta) this.meta = JSON.parse(this.wasm().meta_json()) as Meta;
    return this.meta;
  }

  /** Diagnostics in engine order (D56). */
  get diagnostics(): Diagnostic[] {
    if (!this.diags) {
      const other = new Map<string, Utf16Map>();
      this.diags = this.loadMeta().diagnostics.map((d) => {
        let map: Utf16Map | undefined = this.map;
        if (d.file !== null) {
          map = other.get(d.file);
          const text = this.files.get(d.file);
          if (!map && text !== undefined) {
            map = new Utf16Map(text);
            other.set(d.file, map);
          }
        }
        // Built-in templates are ASCII, so without the text the byte offsets are already right.
        const conv = (b: number) => (map ? map.toUtf16(b) : b);
        return {
          from: conv(d.span[0]),
          to: conv(d.span[1]),
          severity: d.severity,
          message: d.message,
          file: d.file,
          line: d.line,
          col: d.col,
        };
      });
    }
    return this.diags;
  }

  /** Fold ranges, by start ascending (D51). */
  get folds(): Fold[] {
    if (!this.foldList) {
      this.foldList = this.loadMeta().folds.map((f) => ({
        kind: f.kind,
        level: f.level,
        from: this.map.toUtf16(f.span[0]),
        to: this.map.toUtf16(f.span[1]),
      }));
    }
    return this.foldList;
  }

  /** Settings in effect after imports (D15, D69). */
  get settings(): Settings {
    return this.loadMeta().settings;
  }

  /** The compiled rule table with origins and overrides (D52). */
  get rules(): Rule[] {
    return this.loadMeta().rules;
  }

  /** Every key the resolver was asked for, and whether it resolved (03 §2). */
  get imports(): ImportRecord[] {
    return this.loadMeta().imports;
  }

  /** The palette: named values with their dark values, in first-definition order (D129). */
  get palette(): PaletteEntry[] {
    return this.loadMeta().palette ?? [];
  }

  /** The `class NAME { css }` styles (D130). */
  get classStyles(): ClassStyle[] {
    return this.loadMeta().classes ?? [];
  }

  /** Releases the engine handle. Getters already read keep working; engine calls throw. */
  free(): void {
    if (this.handle) {
      // Cache what the getters need so a freed document stays readable.
      this.loadMeta();
      this.handle.free();
      this.handle = null;
    }
  }
}

/**
 * Parses a document (03 §5). Never throws for bad input: problems are diagnostics.
 * A `Uint8Array` is decoded lossily, adding `error 1:1 input is not valid UTF-8` (D8, D67).
 */
export function parse(source: string | Uint8Array, options: ParseOptions = {}): Document {
  assertReady();
  const files = new Map<string, string>();
  const user = options.resolver;
  const resolver = user
    ? (key: string): string | null => {
        let text: unknown;
        try {
          text = user(key);
        } catch {
          return null; // a throwing resolver means "not found"; the engine never fails
        }
        if (typeof text !== 'string') return null;
        files.set(key, text);
        return text;
      }
    : undefined;
  let flags = 0;
  if (options.allow_re || options.allowRe) flags |= FLAG_ALLOW_RE;
  if (options.allow_remote || options.allowRemote) flags |= FLAG_ALLOW_REMOTE;
  if (options.unsafe_html || options.unsafeHtml) flags |= FLAG_UNSAFE_HTML;
  if (options.forms) flags |= FLAG_FORMS;
  const plugins = (options.plugins ?? []).filter((p): p is string => typeof p === 'string');
  const vars: string[] = [];
  for (const [k, v] of Object.entries(options.vars ?? {})) vars.push(k, String(v));
  const defaults: string[] = [];
  for (const d of options.defaults ?? []) defaults.push(d.key, d.level);
  const path = options.path;
  if (typeof source === 'string') {
    const handle = wasmParse(source, path, resolver, flags, plugins, vars, defaults);
    return new Document(handle, source, files, options.sourceSpans === true);
  }
  const handle = wasmParseBytes(source, path, resolver, flags, plugins, vars, defaults);
  // Invalid input: the engine hands back its own lossy decoding so spans line up exactly.
  const text = handle.decoded_source() ?? new TextDecoder('utf-8', { ignoreBOM: true }).decode(source);
  return new Document(handle, text, files, options.sourceSpans === true);
}

/** Options of {@link parseAsync}: the resolver may return a promise (a fetch, IndexedDB). */
export interface ParseAsyncOptions extends Omit<ParseOptions, 'resolver'> {
  resolver?: (key: string) => string | null | Promise<string | null>;
  /** Rounds of loading before giving up on keys still asked for (default 32). */
  maxRounds?: number;
}

/**
 * {@link parse} with an asynchronous resolver (D142). The document is parsed, every file the
 * engine asked for and did not have (imports, includes, the project default) is loaded, and
 * it is parsed again until it asks for nothing new. Each key is loaded once; a resolver that
 * throws or rejects means "not found", as in `parse`.
 */
export async function parseAsync(source: string | Uint8Array, options: ParseAsyncOptions = {}): Promise<Document> {
  const { resolver: load, maxRounds = 32, ...rest } = options;
  if (!load) return parse(source, rest);
  const known = new Map<string, string | null>();
  for (let round = 0; ; round++) {
    const missing = new Set<string>();
    const doc = parse(source, {
      ...rest,
      resolver: (key) => {
        if (known.has(key)) return known.get(key) ?? null;
        missing.add(key);
        return null;
      },
    });
    if (missing.size === 0 || round >= maxRounds) return doc;
    doc.free();
    await Promise.all(
      [...missing].map(async (key) => {
        let text: unknown = null;
        try {
          text = await load(key);
        } catch {
          text = null;
        }
        known.set(key, typeof text === 'string' ? text : null);
      }),
    );
  }
}

/** HTML, CSS and per-block HTML for hybrid mode (D39, D41, D65). */
export function render_html(doc: Document): RenderResult {
  const out = doc.sourceSpans ? doc.wasm().render_html_spans() : doc.wasm().render_html();
  try {
    const spans = out.spans();
    const htmls = out.blocks();
    const blocks: Block[] = htmls.map((html, i) => ({
      from: doc.utf16(spans[2 * i] ?? 0),
      to: doc.utf16(spans[2 * i + 1] ?? 0),
      html,
    }));
    return { html: out.html(), css: out.css(), blocks };
  } finally {
    out.free();
  }
}

/**
 * Rewrites the rules block so every rule is in full form (`full: true`) or short form
 * (02 §5). The body is returned unchanged. Used by the rule wizard and `self fmt`.
 */
export function fmt(source: string, options: { full?: boolean } = {}): string {
  assertReady();
  return wasmFmtBlock(source, options.full === true);
}

/**
 * The rendered document as an element tree (D114): the same content as `render_html`, as data
 * a host builds with DOM calls (`buildDom` in `selfscribe/client`) or maps to native views.
 */
export function render_tree(doc: Document): ElementTree {
  const raw = JSON.parse(doc.wasm().render_tree(doc.sourceSpans)) as { format: 'selfscribe-tree'; version: 1; css: string; blocks: { span: [number, number]; nodes: TreeNode[] }[] };
  return { format: raw.format, version: raw.version, css: raw.css, blocks: raw.blocks.map((b) => ({ from: doc.utf16(b.span[0]), to: doc.utf16(b.span[1]), nodes: b.nodes })) };
}

/** The AST as D52 JSON text. Spans in it are UTF-8 byte offsets (D53). */
export function render_ast(doc: Document): string {
  return doc.wasm().render_ast();
}

/** Plain text (03 §4): what `self render --text` prints, for search indexes and previews. */
export function render_text(doc: Document): string {
  return doc.wasm().render_text();
}

/**
 * Editor decorations (D50), sorted by start then end descending. `from`/`to` (UTF-16)
 * limit the result to decorations intersecting that range (06 §7).
 */
export function decorations(doc: Document, from?: number, to?: number): Decoration[] {
  let a: number | undefined;
  let b: number | undefined;
  if (from !== undefined || to !== undefined) {
    a = doc.utf8(from ?? 0);
    b = doc.utf8(to ?? doc.source.length, true);
    if (b < a) b = a;
  }
  const raw = doc.wasm().decorations(a, b);
  let data: Uint32Array;
  let classes: string[];
  try {
    data = raw.data();
    classes = raw.classes();
  } finally {
    raw.free();
  }
  // Five numbers per decoration: start, end, rule (0: none), kind, class index.
  const out: Decoration[] = new Array<Decoration>(data.length / 5);
  for (let i = 0, j = 0; j < data.length; i++, j += 5) {
    const rule = data[j + 2] as number;
    out[i] = {
      from: doc.utf16(data[j] as number),
      to: doc.utf16(data[j + 1] as number),
      class: classes[data[j + 4] as number] ?? '',
      rule: rule === 0 ? null : rule,
      kind: KINDS[data[j + 3] as number] ?? 'node',
    };
  }
  return out;
}

const KINDS: readonly Decoration['kind'][] = ['node', 'mark', 'rules'];

/** What `renderToHtml` gives back. */
export interface HtmlDocument {
  html: string;
  css: string;
  /** The document's title (`set title`), or null. */
  title: string | null;
  /**
   * What the document says about itself: every `set` value in order (`values`), such as
   * `["style", "paper"]`, `["lang", "fr"]`, `["page", "A4 landscape"]`, `["width", "40em"]`.
   * `settingOf(result, key)` reads one.
   */
  settings: Settings;
  diagnostics: Diagnostic[];
}

/** The last `set KEY` value of a result (`"fr"` for `set lang fr`), trimmed, or null. */
export function settingOf(result: { settings: Pick<Settings, 'values'> }, key: string): string | null {
  const values = result.settings.values;
  for (let i = values.length - 1; i >= 0; i--) {
    const [k, v] = values[i] as [string, string];
    if (k === key) return v.trim() || null;
  }
  return null;
}

/** Options of `renderToHtml`: those of `parse`, and where the document's CSS may apply. */
export interface RenderToHtmlOptions extends ParseOptions {
  /**
   * A CSS selector for the element the host puts the HTML in (`#post-42`, `.comment[data-id="7"]`).
   * Every rule of the document's CSS then applies only inside it, so several documents on one
   * page cannot restyle each other or the page, and `position: fixed` is left out (it would
   * cover the page). Recommended whenever the text comes from other people (D118).
   */
  scope?: string;
}

/**
 * The engine's CSS kept inside `scope`, without `position: fixed`: the palette (D129) goes on
 * the scope element itself, class styles (D130) and rule styles (D41) under it.
 */
export function scopeRuleCss(css: string, scope: string): string {
  return css.replace(/^(?::where\(\.self-doc, \.self-palette\)( \.[A-Za-z_][\w-]*)?|(\.[A-Za-z_][\w-]*)) \{ (.*) \}$/gm, (_m, cls: string | undefined, rule: string | undefined, body: string) => {
    const kept = body.split('; ').filter((d) => !/^position\s*:\s*fixed\b/i.test(d.trim()));
    const sel = cls ?? (rule ? ` ${rule}` : '');
    return kept.length > 0 ? `${scope}${sel} { ${kept.join('; ')} }` : '';
  });
}

/**
 * Parses and renders in one call, freeing the engine's memory before it returns: the easy
 * way for a server or a static site. `init()` must have finished.
 */
export function renderToHtml(source: string | Uint8Array, options: RenderToHtmlOptions = {}): HtmlDocument {
  const { scope, ...parseOptions } = options;
  const doc = parse(source, parseOptions);
  try {
    const { html, css } = render_html(doc);
    const settings = doc.settings;
    return { html, css: scope ? scopeRuleCss(css, scope) : css, title: settings.title ?? null, settings, diagnostics: doc.diagnostics };
  } finally {
    doc.free();
  }
}

// camelCase names for JavaScript code; the snake_case ones are the spec's (03 §5).
export { render_html as renderHtml, render_tree as renderTree, render_ast as renderAst, render_text as renderText };
