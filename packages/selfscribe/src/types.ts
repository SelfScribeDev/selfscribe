// Public types of the JS API (03 §5, D50-D53, D65, D69). Offsets are UTF-16 code units
// unless a field says otherwise; AST JSON from `render_ast` keeps UTF-8 byte spans (D53).

/** Anything `init` can load the engine from. */
export type WasmSource = string | URL | Response | ArrayBuffer | Uint8Array | WebAssembly.Module;

/** Options for `parse` (03 §5). */
export interface ParseOptions {
  /** Canonical key of the document; relative imports resolve against its directory (D17). */
  path?: string;
  /** Loads an imported or included file by canonical key, synchronously (D17). */
  resolver?: (key: string) => string | null;
  /** Names of plugins registered in JS (client halves), so they are not unknown targets (D48). */
  plugins?: string[];
  /** Enable full-form `re` rules (D63). */
  allowRe?: boolean;
  /** Pass `scheme://` imports to the resolver (D17). */
  allowRemote?: boolean;
  /** Admit refused elements such as `script` (D43). */
  unsafeHtml?: boolean;
  /** The spec's spelling of `allowRe`. */
  allow_re?: boolean;
  /** The spec's spelling of `allowRemote`. */
  allow_remote?: boolean;
  /** The spec's spelling of `unsafeHtml`. */
  unsafe_html?: boolean;
  /** Render `input=` controls enabled (D45). */
  forms?: boolean;
  /** Host data for the `var` target (D49). */
  vars?: Record<string, string>;
  /** Project and workbook default rule files, applied first (D18). */
  defaults?: { key: string; level: 'project' | 'workbook' }[];
  /**
   * Block-level elements carry `data-self-s="A B"`: their source span in UTF-8 bytes, relative
   * to the start of their top-level block (D101). For editors; see `sourceSpanOf`.
   */
  sourceSpans?: boolean;
}

export type Severity = 'error' | 'warning' | 'info';

/** A diagnostic. `from`/`to` are in the file named by `file` (`null`: this document). */
export interface Diagnostic {
  from: number;
  to: number;
  severity: Severity;
  message: string;
  file: string | null;
  /** 1-based line. */
  line: number;
  /** 1-based column in Unicode scalar values (D9). */
  col: number;
}

/** A fold range (D51): `from` is the end of the header line, `to` the end of the last line. */
export interface Fold {
  kind: 'section' | 'children' | 'block' | 'rules' | 'region';
  level: number;
  from: number;
  to: number;
}

/** An editor decoration (D50). */
export interface Decoration {
  from: number;
  to: number;
  class: string;
  rule: number | null;
  kind: 'node' | 'mark' | 'rules';
}

/** One top-level block of rendered HTML, for hybrid mode (D65). */
export interface Block {
  from: number;
  to: number;
  html: string;
}

/** The result of `render_html` (D65). */
export interface RenderResult {
  /** Body HTML: every block followed by `\n`. */
  html: string;
  /** Contents of the one `<style>` block (D41), without the tags. */
  css: string;
  blocks: Block[];
}

/**
 * A node of the element tree (D114), JsonML: text is a string, an element is
 * `[tag, attributes, ...children]` with the attributes always present.
 */
export type TreeNode = string | TreeElement;
export type TreeElement = [tag: string, attrs: Record<string, string>, ...children: TreeNode[]];

/** The rendered document as data (D114): its CSS and each block's range and nodes. */
export interface ElementTree {
  format: 'selfscribe-tree';
  version: 1;
  css: string;
  /** Top-level blocks; `from`/`to` are UTF-16 offsets into the source (like `Block`). */
  blocks: { from: number; to: number; nodes: TreeNode[] }[];
}

export type Level = 'builtin' | 'project' | 'workbook' | 'import' | 'library' | 'document';

/** Where a rule was written (D52). */
export interface Origin {
  file: string;
  line: number;
  col: number;
  level: Level;
}

/** A compiled rule as in the D52 rule table. */
export interface Rule {
  id: number;
  where: 'block' | 'line' | 'inline' | 'word';
  pattern: string;
  target: string;
  classes: string[];
  /** Attribute name and value as written in the rule (`_2`, `"t _1"`, `noopener`). */
  attrs: [string, string][];
  content: number[];
  modifiers: {
    verbatim: boolean;
    keep: boolean;
    bound: boolean;
    nest: boolean;
    group: string | null;
    split: { sep: string; target: string } | null;
    /** `fold N` level; a bare `fold` is 0; `null` when absent. */
    fold: number | null;
    input: { kind: 'checkbox' | 'radio' | 'text'; checked: boolean } | null;
    /** `url`: a word rule's slots take a whole URL (D141). */
    url: boolean;
  };
  /** `decls` is the CSS (style words expanded); `written` is the block as written (D275). */
  style: { class: string; decls: string[]; written?: string[] } | null;
  name: string | null;
  scope: string | null;
  origin: Origin;
  overridden_by: number | null;
  disabled_at: Origin | null;
  /** Editor hints (D20); `key` is a shortcut written `Mod+Alt+Shift+KEY` (D122). */
  editor: { colour: string | null; icon: string | null; bold: boolean; italic: boolean; hide: boolean; key?: string | null };
  doc: string | null;
}

/** Document settings after imports (D15, D69). */
export interface Settings {
  rules: 'show' | 'hide';
  blanklines: 'collapse' | 'keep';
  indent: number;
  title: string | null;
  project: 'on' | 'off';
  values: [string, string][];
}

/** A `palette` entry (D129): used by rules as `var(--name)`; `dark` is its value on dark pages. */
export interface PaletteEntry {
  name: string;
  value: string;
  dark: string | null;
  origin: Origin;
}

/** A `class NAME { css }` line (D130). */
export interface ClassStyle {
  name: string;
  /** What follows `.NAME` in the selector (`::after`, ` h3`, ` > p`); absent for the class itself. */
  selector?: string;
  /** The CSS, style words expanded (D275). */
  style: string[];
  /** The block as written: style words and declarations. */
  written?: string[];
  origin: Origin;
}

/** A file the resolver was asked for, or a built-in template (03 §2). */
export interface ImportRecord {
  key: string;
  level: Level;
  resolved: boolean;
}
