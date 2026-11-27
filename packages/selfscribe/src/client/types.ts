/**
 * Types shared by the client half of Selfscribe plugins (spec 04 §2, D48).
 *
 * A client plugin is host code. A document can only name it: the engine emits a
 * `data-self-plugin="NAME"` marker and `hydrate()` hands each marked element to the
 * plugin registered under that name.
 */

/** What a plugin's `hydrate` receives besides the element. */
export interface HydrateContext {
  /** The plugin name (the value of `data-self-plugin`). */
  readonly name: string;
  /** The root that was passed to `hydrate()`. */
  readonly root: ParentNode;
  /** Print a console warning at most once per `key` for the lifetime of the page. */
  warnOnce(key: string, ...data: unknown[]): void;
  /**
   * Present when the host lets plugins propose changes to the source their element came from
   * (D83). Absent: the output is read-only (galleries, static pages).
   */
  readonly edits?: EditHost;
}

/** One change to a text, in UTF-8 byte offsets, with the text it expects to replace (D83). */
export interface SourceChange {
  from: number;
  to: number;
  insert: string;
  /** The text now at `[from, to)`; the host refuses the change when it differs. */
  expect: string;
}

/** A plugin's proposal (D83). */
export interface EditRequest {
  /** `null` for the document the element was rendered from, else a data file's key. */
  file: string | null;
  /** The byte span the plugin may touch (the source its view names); every change is inside it. */
  within: readonly [number, number];
  changes: readonly SourceChange[];
  /** A short description ("Edit cell", "Move card") for the undo history and messages. */
  label: string;
}

/**
 * A change to records that are not text (a table of a database, D151). A row is named by its
 * place among the records the view was given, with the cells it showed: the host refuses the
 * change when that row no longer shows them. Cells are named by their column's place.
 */
export type RecordOp =
  | { kind: 'set'; index: number; expect: string[]; cells: [number, string][] }
  | { kind: 'add'; values: [number, string][] }
  | { kind: 'delete'; index: number; expect: string[] };

/** A plugin's proposal for records that are not text (D151). */
export interface RecordRequest {
  /** The data file's key (`shop.sqlite/clients.csv`). */
  file: string;
  op: RecordOp;
  /** A short description ("Edit cell", "Add record") for messages. */
  label: string;
}

/** What a host offers plugins that write back to the text (D83). */
export interface EditHost {
  /**
   * Applies a change to records that are not text (D151), when the host has such sources.
   * Resolves to `false` when refused; the host says why.
   */
  records?(element: Element, request: RecordRequest): Promise<boolean>;
  /** The current text of the document (`file` null) or of a data file the document read. */
  read(element: Element, file: string | null): Promise<string | null>;
  /**
   * Applies the changes as one undo step through the host's store, after checking them.
   * Resolves to `false` when refused (outside `within`, a file the document did not read,
   * stale `expect`, a read-only document).
   */
  propose(element: Element, request: EditRequest): Promise<boolean>;
  /** Shows the source at a byte offset (hybrid: moves the caret there). */
  reveal?(element: Element, file: string | null, offset: number): void;
}

/** The client half of a plugin (04 §2). */
export interface ClientPlugin {
  /** Target name used in rules, and the `data-self-plugin` value it hydrates. */
  readonly name: string;
  /**
   * Enhance one marked element. Called at most once per element. May be async; a
   * rejection leaves the static engine output in place and is reported through
   * `HydrateOptions.onError`. It may return a clean-up function (stop timers, disconnect
   * observers, tear down a library's widget), which `dispose()` runs when the host throws
   * the element away (v1.6).
   */
  hydrate(element: Element, ctx: HydrateContext): void | (() => void) | Promise<void | (() => void)>;
  /**
   * Optional (D84): a CSS selector for ordinary engine output this plugin also enhances (the
   * code highlighter claims `pre > code`). `hydrate()` hands every matching element that is
   * not hydrated yet to the plugin, once, marked like a `data-self-plugin` element.
   */
  readonly selector?: string;
  /**
   * Optional (D84): a substring the HTML of every element the selector claims contains
   * (`<pre><code`), so hosts can skip blocks without it (`needsHydration`).
   */
  readonly hint?: string;
}

/** Options for `hydrate()`. */
export interface HydrateOptions {
  /** Only run the plugins with these names. Default: every registered plugin. */
  only?: readonly string[];
  /**
   * Called for each element whose plugin failed (other than a missing optional peer,
   * which is warned about once). Default: `console.warn`.
   */
  onError?: (element: Element, error: unknown, plugin: string) => void;
  /** Lets plugins propose source edits (D83); passed to them as `ctx.edits`. */
  edits?: EditHost;
}

/** What `hydrate()` resolves to. */
export interface HydrateResult {
  /** Elements a plugin enhanced during this call. */
  hydrated: Element[];
  /** Elements whose plugin failed or whose optional peer is missing; static output kept. */
  failed: { element: Element; plugin: string; error: unknown }[];
}

/** A value read from or written to a form control: checkbox and radio are booleans. */
export type FormValue = string | boolean;

/** Form values keyed by label text (D45, 04 §5). */
export type FormValues = Record<string, FormValue>;

/** One `input=` control found in rendered output. */
export interface FormControl {
  /** The label's text content, trimmed (nested blocks and nested controls excluded). */
  key: string;
  /** The control kind (D45). */
  kind: "checkbox" | "radio" | "text";
  /** The `<input>` element. */
  input: HTMLInputElement;
  /** The element the engine prepended the input to (`label`, `li`, `p`, ...). */
  label: Element;
}
