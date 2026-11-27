/**
 * The host plugin catalog (D73): what a host needs to list, describe, configure and create
 * the client half of each plugin. Contract of the v1.2 joint step: extend by adding fields,
 * never by changing them.
 */

import type { ClientPlugin } from "selfscribe/client";

export type PluginCategory = "diagrams" | "ideas" |"math" | "data" | "media" | "text" | "writing" | "code" | "games" | "layout" | "yours";

/** A setting a plugin reads, stored by the editor as `set plugin-NAME-KEY VALUE`. */
export interface PluginSetting {
  /** `[a-z][a-z0-9-]*`. */
  key: string;
  label: string;
  /** One sentence shown under the control. */
  help?: string;
  /**
   * `bool` is `on`/`off`; `list` is space-separated words (e.g. host names); `choice` is one
   * of `choices`; `text` is free text on one line.
   */
  kind: "bool" | "text" | "list" | "choice";
  default: string | boolean | string[];
  choices?: readonly string[];
}

/** Resolved setting values, by key (`bool` as boolean, `list` as string array). */
export type PluginSettings = Record<string, string | boolean | string[]>;

/** One example a manager can show, render and insert. */
export interface PluginExample {
  /** Short title (`Flowchart`, `Sequence diagram`, `Class diagram (UML)`). */
  title: string;
  /** Document body text using the plugin's rules (no rules block). */
  body: string;
  /** Other documents the example shows, by file name (a layout's cells): the gallery has no
   *  folder to read them from. */
  files?: Readonly<Record<string, string>>;
}

/** What the host can do for plugins that need it (the desktop app provides `latex`). */
export interface PluginHost {
  /**
   * Renders LaTeX with a local TeX installation; resolves to SVG markup, or rejects with an
   * `Error` whose message is shown to the user (the TeX log's first error). Absent: no TeX.
   */
  latex?(request: LatexRequest): Promise<LatexResult>;
  /** Asks the user before loading an embed; default: the plugin's own "Load" button. */
  confirmEmbed?(url: string, host: string): Promise<boolean>;
  /**
   * What the local TeX installation offers (for a manager's status line). When `latex`
   * rejects because no TeX is installed, its error's `name` is `NoTexError`.
   */
  latexStatus?(): Promise<LatexStatus>;
  /**
   * A `blob:` URL for a project file named by the document `element` was rendered from (D85),
   * or `null` when it is not there (or the document is not in a project). Absent: no project
   * files (the `media` plugin then plays only `https:` links).
   */
  resolveMedia?(element: Element, path: string): Promise<string | null>;
  /**
   * Another document of the project, rendered, for the `layout` plugin: `path` is relative to
   * the document `element` is in (a cell of a layout counts as its document). `null` when it
   * is not there. Absent: layouts show the file names only.
   */
  loadDocument?(element: Element, path: string): Promise<LoadedDocument | null>;
  /**
   * The text of a file of the folder as it is now (an open tab's unsaved text included):
   * `path` is relative to the document `element` is in. For a `flow` block that shows a
   * diagram file (D168). `null` when it is not there. `key` names it for `openDocument` and
   * `onDocumentChange`.
   */
  readFile?(element: Element, path: string): Promise<{ key: string; text: string } | null>;
  /** Opens a project document (by its key from `loadDocument` or `readFile`) in the editor. */
  openDocument?(key: string, fragment: string): void;
  /** Runs the plugins inside `root` (a layout cell's content). */
  hydrateIn?(root: Element): void;
  /**
   * The text of a project document (by key), for editing it in a layout cell. With
   * `writeDocument`, cells get an Edit button. `null` when it cannot be read.
   */
  readDocument?(key: string): Promise<string | null>;
  /** Replaces a project document's text (an open tab as one undo step); false if refused. */
  writeDocument?(key: string, text: string): Promise<boolean>;
  /**
   * Calls `listener` with a document's key whenever the host changes it (a cell's edit, a data
   * view writing to it), so layouts showing it can draw it again. Returns an unsubscribe.
   */
  onDocumentChange?(listener: (key: string) => void): () => void;
  /** Opens the style builder for the ```style block `element` was drawn from. */
  editStyle?(element: Element): void;
  /**
   * Opens the host's export of the block `element` was drawn in, on `format` (a data view's
   * "Add to calendar" asks for `ics`). Absent: the view shows no such button.
   */
  exportBlock?(element: Element, format: "ics"): void;
  /**
   * The name of the person at the keyboard, for `editors` (D178): a data view lets them
   * change what names them. Empty when no name is set. Absent: nobody is an editor, so what
   * has editors is shown and not changed (a published page).
   */
  user?(): string;
  /**
   * Renders `text` with the rules of the document `element` is in (an unlocked encrypted
   * block's content, D136): the engine's HTML and the rules' CSS, or `null`. The host must not
   * keep, index or cache the text. Absent: the `secret` plugin draws plain Markdown itself.
   */
  renderText?(element: Element, text: string): Promise<{ html: string; css: string } | null>;
}

export interface LoadedDocument {
  /** The project key (path from the project root). */
  key: string;
  title: string;
  /** The rendered body. */
  html: string;
  /** The document's own rule styles. */
  css: string;
  /** The document's style words (`paper`, `dark`…) as classes for the cell. */
  classes: string;
}

export interface LatexStatus {
  /** Engines found on the PATH (`lualatex`, `pdflatex`, `xelatex`). */
  engines: string[];
  /** `MiKTeX`, `TeX Live`, or `null` when unknown. */
  distribution: string | null;
  /** The PDF-to-SVG converter found (`pdftocairo`, `dvisvgm`), or `null`. */
  converter: string | null;
}

export interface LatexRequest {
  /** The block body (a fragment, or a whole document starting with `\documentclass`). */
  source: string;
  engine: "lualatex" | "pdflatex" | "xelatex";
  /** Extra preamble lines (from the plugin setting `preamble`). */
  preamble: string;
}

export interface LatexResult {
  /** One SVG per page, as markup. */
  pages: string[];
  /** Milliseconds the host spent (0 when cached). */
  ms: number;
  cached: boolean;
}

/** What `create` receives. */
export interface CreateContext {
  settings: PluginSettings;
  host: PluginHost;
}

/** One catalog entry. */
export interface PluginInfo {
  /** The target name in rules and the `data-self-plugin` value (`chart`). */
  name: string;
  /**
   * More target names it draws (D245): a name it is written with now beside the one it is
   * known by (`grid` for `layout`). Settings and switches stay under `name`.
   */
  aliases?: readonly string[];
  title: string;
  /** One line for cards. */
  summary: string;
  /** A paragraph or two of plain text for the detail view. */
  description: string;
  category: PluginCategory;
  /** A lucide icon name in kebab case (`chart-column`, `workflow`), mapped by the host. */
  icon: string;
  /**
   * Rule lines (short form) a document adds to use the plugin, e.g.
   * ``block  ```chart ... ```  -> chart  verbatim``. They must not clash with `use markdown`.
   */
  rules: readonly string[];
  /** At least one; the first is the default sample. */
  examples: readonly PluginExample[];
  settings: readonly PluginSetting[];
  /** Whether a new install has it on. */
  enabledByDefault: boolean;
  requires: {
    /** The optional npm peer loaded lazily on first use (`@viz-js/viz`). */
    peer?: string;
    /** A host service (`PluginHost[capability]`); without it the plugin degrades. */
    host?: "latex";
    /** True when the plugin can reach the network (only `embed`, D74). */
    network?: boolean;
  };
  /** Credits and licence of any third-party library it uses. */
  credits?: string;
  /** An installed plugin's own version, as its file says. */
  version?: string;
  /** The hosts an installed plugin says it contacts (`network` in its file). */
  reaches?: readonly string[];
  /**
   * The engine draws this target itself (04 §3, D92): documents get it with or without the
   * client half, and the switch turns only the client half (previews, interaction) on or off.
   * The text says what the client half adds.
   */
  builtin?: string;
  /** What a selector plugin enhances, shown instead of a target (`Code blocks`, D84). */
  claims?: string;
  /** For a selector plugin: the HTML its output contains (`<pre><code`), to count uses. */
  hint?: string;
  /** Builds the client half. Called again when settings change. */
  create(ctx: CreateContext): ClientPlugin;
  /** Where it came from: `user` for a plugin the user installed (D110); absent for built-ins. */
  source?: "user";
}
