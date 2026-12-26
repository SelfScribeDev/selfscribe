/**
 * The catalog (D73). Names, rule lines, settings keys and requirements are the contract of
 * the v1.2 joint step; this file adds the descriptions, the examples and the client halves.
 *
 * Every client half is loaded lazily: `create()` returns a small `ClientPlugin` whose first
 * `hydrate` imports the renderer module (and that module imports its optional peer), so
 * the host's main bundle carries only this catalog.
 */

import { createMathPlugin, type ClientPlugin } from "selfscribe/client";
import type { PluginExample, PluginInfo, PluginSettings } from "./types.js";
import { BLOCKS } from "./blocks.js";

/** A client half that imports its implementation on first use. */
function lazy(name: string, make: () => Promise<ClientPlugin>): ClientPlugin {
  let inner: Promise<ClientPlugin> | undefined;
  return {
    name,
    async hydrate(element, ctx) {
      inner ??= make();
      const plugin = await inner;
      return await plugin.hydrate(element, ctx);
    },
  };
}

const str = (settings: PluginSettings, key: string, fallback: string) => {
  const v = settings[key];
  return typeof v === "string" ? v : fallback;
};

// ------------------------------------------------------------------ the long texts
//
// A plugin's description and examples are most of the catalogue's weight, and are read only
// where a plugin is shown or inserted. They live in `catalog-texts.ts`; an entry reads them
// from here once someone has put them in place (`index.ts` does at once, `core.ts` when
// `loadPluginTexts()` is called). Until then the description is empty and there is one
// example, the first, with its title and no body.

/** A plugin's long texts (`catalog-texts.ts`). */
export interface PluginTexts {
  description: string;
  examples: readonly PluginExample[];
}

let texts: Readonly<Record<string, PluginTexts>> | null = null;

/** Puts the long texts in place: every built-in entry's `description` and `examples` read them from now on. */
export function setPluginTexts(all: Readonly<Record<string, PluginTexts>>): void {
  texts = all;
}

/** True once the long texts are in place. */
export function hasPluginTexts(): boolean {
  return texts !== null;
}

/** The title of each plugin's first example: what a host lists before the texts are in ("Insert Charts: Bar chart"). */
const FIRST_EXAMPLE: Readonly<Record<string, string>> = {
  mermaid: "Flowchart",
  math: "Formulas",
  chart: "Bar chart",
  view: "Task board",
  graphviz: "Directed graph",
  uml: "Class diagram",
  music: "A scale",
  qr: "Link",
  embed: "Map",
  html: "A styled box",
  latex: "Display math",
  highlight: "AutoHotkey",
  callout: "Tip",
  tab: "Code in three languages",
  spoiler: "Details",
  toc: "Contents",
  footnote: "Notes",
  citation: "Author-year",
  sources: "A paper's sources",
  equation: "Euler and Gauss",
  numbered: "A figure, a table and a theorem",
  glossary: "Glossary",
  progress: "Checklist",
  timeline: "Project milestones",
  events: "Agenda",
  chess: "The Opera Game",
  cards: "A hold'em hand",
  layout: "Two documents side by side",
  style: "Teal headings and links",
  flashcards: "Capitals",
  timer: "A pomodoro",
  lint: "The default set",
  media: "A video in the project",
  emoji: "Short names",
  mindmap: "Planning a trip",
  flow: "A small web service",
  tikz: "Boxes and arrows",
  spark: "In a sentence",
  heatmap: "Days I ran",
  meter: "Progress in a sentence",
  trail: "An online order, step by step",
  anatomy: "A web address",
  layers: "How a page reaches you",
  nest: "Where your code runs",
  scale: "How long things take",
  versus: "Where to keep the data",
  ...Object.fromEntries(BLOCKS.map((b) => [b.name, b.first])),
  calc: "Sharing a flat",
  until: "Dates in a sentence",
  poll: "Where to eat",
  sketch: "A plan on a napkin",
  habit: "A log, one line a day",
  dice: "In a sentence",
  pick: "What's for dinner?",
  secret: "Door codes (passphrase: harbour lights)",
  map: "A weekend away",
};

/** A built-in entry: what is written here, with `description` and `examples` read from the long texts. */
function entry(core: Omit<PluginInfo, "description" | "examples">): PluginInfo {
  const name = core.name;
  const first: readonly PluginExample[] = [{ title: FIRST_EXAMPLE[name] ?? "Example", body: "" }];
  return Object.defineProperties(core as PluginInfo, {
    description: { enumerable: true, get: () => texts?.[name]?.description ?? "" },
    examples: { enumerable: true, get: () => texts?.[name]?.examples ?? first },
  });
}

// ------------------------------------------------------------------ mermaid

export const mermaid: PluginInfo = entry({
  name: "mermaid",
  title: "Mermaid diagrams",
  summary: "Flowcharts, sequence, class (UML), state, ER, Gantt, pie, mind maps and timelines.",
  category: "diagrams",
  icon: "workflow",
  rules: ["block  ``` mermaid ... ```  -> mermaid  verbatim"],
  settings: [
    {
      key: "theme",
      label: "Diagram theme",
      kind: "choice",
      default: "auto",
      choices: ["auto", "default", "neutral", "dark", "forest"],
      help: "Auto follows your Selfscribe theme, light or dark.",
    },
  ],
  enabledByDefault: true,
  requires: { peer: "mermaid" },
  credits: "Mermaid (MIT), mermaid.js.org",
  create: ({ settings }) => lazy("mermaid", async () => (await import("./client/mermaid.js")).createMermaidClient(settings)),
});

// ------------------------------------------------------------------ math

export const math: PluginInfo = entry({
  name: "math",
  title: "Math (KaTeX)",
  summary: "Inline $x^2$ and display $$ … $$ formulas.",
  category: "math",
  icon: "sigma",
  rules: ["inline  $_$  -> math  verbatim", "block  $$ ... $$  -> math  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: { peer: "katex" },
  credits: "KaTeX (MIT), katex.org",
  create: () => createMathPlugin({ katex: { errorColor: "var(--ui-danger, #c62828)" } }),
});

// ------------------------------------------------------------------ chart

export const chart: PluginInfo = entry({
  name: "chart",
  title: "Charts",
  summary: "Bar, line, area, pie, donut and scatter charts from a few lines of data.",
  category: "data",
  icon: "chart-column",
  rules: ["block  ``` chart ... ```  -> chart  verbatim"],
  settings: [
    {
      key: "palette",
      label: "Colours",
      kind: "choice",
      default: "theme",
      choices: ["theme", "vivid", "pastel", "mono"],
      help: "Theme uses your Selfscribe theme's colours; a chart can override it with a palette: line.",
    },
  ],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own SVG renderer (MIT).",
  create: ({ settings }) => lazy("chart", async () => (await import("./client/chart.js")).createChartClient(settings)),
});

// ------------------------------------------------------------------ view (data views, D80-D83)

/** The rules of the built-in `data` template (`use data`). */
export const DATA_RULES = ["block  ```data\\ _ ... ```  -> data  info=_1  verbatim", "line  view: _  -> view  verbatim"] as const;

export const view: PluginInfo = entry({
  name: "view",
  title: "Data views",
  summary: "Tables, cards, boards, lists, calendars and forms from CSV, TSV, JSON or records, editable in place.",
  category: "data",
  icon: "table",
  rules: DATA_RULES,
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own views (MIT).",
  create: ({ host }) => lazy("view", async () => (await import("./client/view/view.js")).createViewClient(host)),
});

// ------------------------------------------------------------------ graphviz

export const graphviz: PluginInfo = entry({
  name: "graphviz",
  title: "Graphviz (DOT)",
  summary: "Graphs and architecture diagrams in the DOT language.",
  category: "diagrams",
  icon: "share-2",
  rules: ["block  ``` dot ... ```  -> graphviz  verbatim", "block  ``` graphviz ... ```  -> graphviz  verbatim"],
  settings: [
    {
      key: "engine",
      label: "Layout",
      kind: "choice",
      default: "dot",
      choices: ["dot", "neato", "fdp", "circo", "twopi", "osage"],
      help: "The default layout; a graph can choose its own with layout=… in the DOT.",
    },
  ],
  enabledByDefault: true,
  requires: { peer: "@viz-js/viz" },
  credits: "Graphviz (EPL) compiled to WebAssembly by @viz-js/viz (MIT).",
  create: ({ settings }) =>
    lazy("graphviz", async () => (await import("./client/graphviz.js")).createGraphvizClient(undefined, str(settings, "engine", "dot"))),
});

// ------------------------------------------------------------------ uml

export const uml: PluginInfo = entry({
  name: "uml",
  title: "UML (nomnoml)",
  summary: "Class and component diagrams from a compact text syntax.",
  category: "diagrams",
  icon: "boxes",
  rules: ["block  ``` uml ... ```  -> uml  verbatim", "block  ``` nomnoml ... ```  -> uml  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: { peer: "nomnoml" },
  credits: "nomnoml (MIT) by Daniel Kallin.",
  create: () => lazy("uml", async () => (await import("./client/uml.js")).createUmlClient()),
});

// ------------------------------------------------------------------ music

export const music: PluginInfo = entry({
  name: "music",
  title: "Music notation (ABC)",
  summary: "Sheet music from ABC notation.",
  category: "media",
  icon: "music",
  rules: ["block  ``` abc ... ```  -> music  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: { peer: "abcjs" },
  credits: "abcjs (MIT) by Paul Rosen and Gregory Dyke.",
  create: () => lazy("music", async () => (await import("./client/music.js")).createMusicClient()),
});

// ------------------------------------------------------------------ qr

export const qr: PluginInfo = entry({
  name: "qr",
  title: "QR codes",
  summary: "A QR code for a link or any text.",
  category: "media",
  icon: "qr-code",
  rules: ["line  qr: _  -> qr"],
  settings: [
    { key: "size", label: "Size (px)", kind: "text", default: "168", help: "Width of the code on screen, 80 to 480." },
    { key: "level", label: "Error correction", kind: "choice", default: "M", choices: ["L", "M", "Q", "H"], help: "Higher levels survive smudges and logos but make denser codes." },
  ],
  enabledByDefault: true,
  requires: { peer: "qrcode-generator" },
  credits: "qrcode-generator (MIT) by Kazuhiko Arase. QR Code is a registered trademark of DENSO WAVE.",
  create: ({ settings }) => lazy("qr", async () => (await import("./client/qr.js")).createQrClient(settings)),
});

// ------------------------------------------------------------------ embed

export const embed: PluginInfo = entry({
  name: "embed",
  title: "Embeds",
  summary: "Videos, maps and pens from https links; nothing loads until you click.",
  category: "media",
  icon: "app-window",
  rules: ["line  embed: _  -> embed"],
  settings: [
    { key: "allow", label: "Load automatically from", kind: "list", default: [], help: "Host names, separated by spaces." },
    { key: "height", label: "Frame height (px)", kind: "text", default: "360" },
  ],
  enabledByDefault: true,
  requires: { network: true },
  create: ({ settings, host }) => lazy("embed", async () => (await import("./client/embed.js")).createEmbedClient(settings, host)),
});

// ------------------------------------------------------------------ html

export const html: PluginInfo = entry({
  name: "html",
  title: "Live HTML",
  summary: "An HTML fragment in a sandboxed frame; no network, no scripts unless allowed.",
  category: "text",
  icon: "code-xml",
  rules: ["block  <html> ... </html>  -> html  verbatim"],
  settings: [{ key: "scripts", label: "Allow scripts", kind: "bool", default: false, help: "Scripts still run in an isolated origin with no network." }],
  enabledByDefault: true,
  requires: {},
  create: ({ settings }) => lazy("html", async () => (await import("./client/html.js")).createHtmlClient(settings)),
});

// ------------------------------------------------------------------ latex

export const latex: PluginInfo = entry({
  name: "latex",
  title: "LaTeX",
  summary: "Real LaTeX (TikZ, tables, theorems) through your TeX installation.",
  category: "math",
  icon: "sigma-square",
  rules: ["block  ``` latex ... ```  -> latex  verbatim"],
  settings: [
    { key: "engine", label: "TeX engine", kind: "choice", default: "lualatex", choices: ["lualatex", "pdflatex", "xelatex"] },
    { key: "preamble", label: "Extra preamble", kind: "text", default: "", help: "For example \\usepackage{tikz}." },
  ],
  enabledByDefault: true,
  requires: { host: "latex" },
  credits: "Your TeX installation (MiKTeX or TeX Live); pdftocairo (Poppler) or dvisvgm for SVG. KaTeX (MIT) as the fallback.",
  create: ({ settings, host }) => lazy("latex", async () => (await import("./client/latex.js")).createLatexClient(settings, host)),
});

// ------------------------------------------------------------------ v1.3 track C (D84-D92)

/** A client half that does nothing: for engine targets that need none (`glossary`, `progress`, `emoji`). */
function engineOnly(name: string): ClientPlugin {
  return { name, hydrate() {} };
}

// ------------------------------------------------------------------ highlight

export const highlight: PluginInfo = entry({
  name: "highlight",
  title: "Code highlighting",
  summary: "Colours for code blocks in 30 languages, AutoHotkey included, with a copy button and line numbers.",
  category: "code",
  icon: "file-code",
  rules: [],
  claims: "Code blocks (pre > code) of any rulebook; the Markdown rules make them with ``` fences",
  hint: "<pre><code",
  settings: [
    { key: "numbers", label: "Line numbers", kind: "choice", default: "off", choices: ["off", "on", "long"], help: "Long: blocks of 12 lines or more. A block can ask with lines or nolines." },
    { key: "copy", label: "Copy button", kind: "bool", default: true },
  ],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own tokenizer (MIT); colours from your theme.",
  create: ({ settings }) => ({
    ...lazy("highlight", async () => (await import("./client/highlight/client.js")).createHighlightClient(settings)),
    selector: "pre > code",
    hint: "<pre><code",
  }),
});

// ------------------------------------------------------------------ callout

export const callout: PluginInfo = entry({
  name: "callout",
  title: "Callouts",
  summary: "Notes, tips and warnings with an icon, in Selfscribe or GitHub style.",
  category: "writing",
  icon: "message-square-warning",
  rules: ["block  ::: _ ... :::  -> callout kind=_1", "line  > [!_]  -> callout  group blockquote"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT). Icons after lucide (ISC).",
  create: () => lazy("callout", async () => (await import("./client/callout.js")).createCalloutClient()),
});

// ------------------------------------------------------------------ tabs

export const tabs: PluginInfo = entry({
  name: "tab",
  title: "Tabs",
  summary: "Tabbed content: the same steps for Windows, macOS and Linux, or code in three languages.",
  category: "writing",
  icon: "panels-top-left",
  rules: ["block  ::: tab _ ... :::  -> tab label=_1  group div"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  create: () => lazy("tab", async () => (await import("./client/tabs.js")).createTabsClient()),
});

// ------------------------------------------------------------------ details and spoilers

export const spoiler: PluginInfo = entry({
  name: "spoiler",
  title: "Details and spoilers",
  summary: "Foldable sections with a summary, and ||hidden text|| revealed on click.",
  category: "writing",
  icon: "eye-off",
  rules: ["block  ::: details _ ... :::  -> details summary=_1", "inline  ||_||  -> spoiler"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  create: () => lazy("spoiler", async () => (await import("./client/spoiler.js")).createSpoilerClient()),
});

// ------------------------------------------------------------------ contents

export const toc: PluginInfo = entry({
  name: "toc",
  title: "Contents",
  summary: "A contents list of the document's headings, linked to them, in every export.",
  category: "writing",
  icon: "table-of-contents",
  rules: ["block  ``` toc ... ```  -> toc  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () =>
    lazy("toc", async () => {
      const [toc, dom] = await Promise.all([import("./client/toc.js"), import("./client/dom.js")]);
      return toc.createTocClient(dom.prepare);
    }),
});

// ------------------------------------------------------------------ footnotes, citations, equations, glossary

export const footnote: PluginInfo = entry({
  name: "footnote",
  title: "Footnotes",
  summary: "Numbered footnotes linked both ways, with a preview on hover.",
  category: "writing",
  icon: "superscript",
  rules: [],
  settings: [],
  enabledByDefault: true,
  requires: {},
  builtin: "Previews of the note when you hover or focus a reference.",
  create: () => lazy("footnote", async () => (await import("./client/peek.js")).createPeekClient("footnote")),
});
export const citation: PluginInfo = entry({
  name: "citation",
  title: "Citations",
  summary: "[@key] citations and a bibliography from a .bib file or a records block.",
  category: "writing",
  icon: "quote",
  rules: ["inline  [@_]  -> citation", "line  bibliography: _  -> bibliography", DATA_RULES[0]],
  settings: [],
  enabledByDefault: true,
  requires: {},
  builtin: "Previews of the reference when you hover or focus a citation.",
  create: () => lazy("citation", async () => (await import("./client/peek.js")).createPeekClient("citation")),
});

/**
 * Citations against a list written in the document, one reference a line (D269). Not `cite`:
 * that is an HTML element rulebooks already make (`-> cite` for a work's title), and a plugin
 * wins over an element of its name (D44).
 */
export const sources: PluginInfo = entry({
  name: "sources",
  title: "Sources and citations",
  summary: "[@key] in the text, numbered in the order you cite, and a sources block of one reference a line that lists what is cited, linked both ways.",
  category: "writing",
  icon: "book-open",
  rules: ["inline  [@_]  -> sources  verbatim", "block  ``` sources ... ```  -> sources  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("sources", async () => (await import("./client/sources.js")).createSourcesClient()),
});

export const equation: PluginInfo = entry({
  name: "equation",
  title: "Numbered equations",
  summary: "Display equations numbered (1), (2)… and referenced by label.",
  category: "math",
  icon: "square-function",
  rules: ["block  $$ {#_} ... $$  -> equation label=_1 verbatim", "block  $$ ... $$  -> math verbatim", "inline  $_$  -> math verbatim", "inline  [@eq:_]  -> eqref"],
  settings: [],
  enabledByDefault: true,
  requires: { peer: "katex" },
  builtin: "Previews of the equation when you hover or focus a reference.",
  create: () => lazy("equation", async () => (await import("./client/peek.js")).createPeekClient("equation")),
});

export const numbered: PluginInfo = entry({
  name: "numbered",
  title: "Figures, tables and theorems",
  summary: "Number figures, tables, theorems or any kind you name, and refer to them as Figure 2.",
  category: "writing",
  icon: "list-ordered",
  rules: [
    "block  ::: figure {#_} _ ... :::  -> numbered kind=figure label=_1 caption=_2",
    "block  ::: table {#_} _ ... :::  -> numbered kind=table label=_1 caption=_2",
    "block  ::: theorem {#_} _ ... :::  -> numbered kind=theorem label=_1 caption=_2",
    "inline  [@fig:_]  -> ref kind=figure",
    "inline  [@tbl:_]  -> ref kind=table",
    "inline  [@thm:_]  -> ref kind=theorem",
  ],
  settings: [],
  enabledByDefault: true,
  requires: {},
  builtin: "Numbers and references are the engine's, so every export shows them.",
  create: () => engineOnly("numbered"),
});

export const glossary: PluginInfo = entry({
  name: "glossary",
  title: "Glossary and abbreviations",
  summary: "Define a term once; every use of it gets its meaning on hover.",
  category: "writing",
  icon: "book-a",
  rules: ["line  *[_]: _  -> glossary key=_1  group dl"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  builtin: "",
  create: () => engineOnly("glossary"),
});

// ------------------------------------------------------------------ progress, timeline, events

export const progress: PluginInfo = entry({
  name: "progress",
  title: "Task progress",
  summary: "A progress bar that counts the ticked tasks of its section.",
  category: "data",
  icon: "list-checks",
  rules: ["line  progress: _  -> progress"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  builtin: "",
  create: () => engineOnly("progress"),
});

export const timeline: PluginInfo = entry({
  name: "timeline",
  title: "Timeline",
  summary: "Milestones on a vertical timeline, done, current and planned.",
  category: "data",
  icon: "milestone",
  rules: ["block  ``` timeline ... ```  -> timeline  verbatim"],
  settings: [{ key: "layout", label: "Layout", kind: "choice", default: "vertical", choices: ["vertical", "alternate"], help: "Alternate places milestones on both sides of the line on wide pages." }],
  enabledByDefault: true,
  requires: {},
  create: ({ settings }) => lazy("timeline", async () => (await import("./client/timeline.js")).createTimelineClient(settings)),
});

export const events: PluginInfo = entry({
  name: "events",
  title: "Calendar and events",
  summary: "Dated events as an agenda or month grids, with the next one marked.",
  category: "data",
  icon: "calendar-days",
  rules: ["block  ``` events ... ```  -> events  verbatim"],
  settings: [
    { key: "view", label: "Default view", kind: "choice", default: "agenda", choices: ["agenda", "month"] },
    { key: "weekstart", label: "Weeks start on", kind: "choice", default: "mon", choices: ["mon", "sun"] },
  ],
  enabledByDefault: true,
  requires: {},
  create: ({ settings }) => lazy("events", async () => (await import("./client/events.js")).createEventsClient(settings)),
});

// ------------------------------------------------------------------ chess, media, emoji

export const chess: PluginInfo = entry({
  name: "chess",
  title: "Chess",
  summary: "A board for a FEN position or a PGN game, with the moves to step through.",
  category: "games",
  icon: "crown",
  rules: ["block  ``` chess ... ```  -> chess  verbatim", "block  ``` pgn ... ```  -> chess  verbatim"],
  settings: [
    { key: "board", label: "Board", kind: "choice", default: "theme", choices: ["theme", "green", "brown", "blue"] },
    { key: "coordinates", label: "Coordinates", kind: "bool", default: true },
  ],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own board and move rules (MIT).",
  create: ({ settings }) => lazy("chess", async () => (await import("./client/chess.js")).createChessClient(settings)),
});

export const cards: PluginInfo = entry({
  name: "cards",
  title: "Playing cards",
  summary: "Hands, a board and notes as real cards: poker hands named, the winner marked, streets to step through, blackjack totals.",
  category: "games",
  icon: "spade",
  rules: ["block  ``` cards ... ```  -> cards  verbatim", "block  ``` poker ... ```  -> cards  verbatim"],
  settings: [
    { key: "table", label: "Table", kind: "choice", default: "felt", choices: ["felt", "theme"] },
    { key: "colours", label: "Suit colours", kind: "choice", default: "two", choices: ["two", "four"] },
  ],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own cards and hand scoring (MIT).",
  create: ({ settings }) => lazy("cards", async () => (await import("./client/cards.js")).createCardsClient(settings)),
});
export const layout: PluginInfo = entry({
  name: "layout",
  // Written `grid` (D245): `layout` reads as `set layout` (the page, D102). Old documents keep
  // `-> layout`, which draws the same.
  aliases: ["grid"],
  title: "Grids",
  summary: "Other documents side by side or in a grid, each in its own style: a dashboard, a reading desk, a board of notes.",
  category: "layout",
  icon: "layout-grid",
  rules: ["block  ``` grid ... ```  -> grid  verbatim", "block  ``` split ... ```  -> grid  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own layout (MIT).",
  create: ({ host }) => lazy("layout", async () => (await import("./client/layout.js")).createLayoutClient(host)),
});

export const style: PluginInfo = entry({
  name: "style",
  title: "Custom style",
  summary: "CSS for one document in a ```style block: colours, faces, spacing and page colours, kept to that document.",
  category: "layout",
  icon: "palette",
  rules: ["block  ``` style ... ```  -> style  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: ({ host }) => lazy("style", async () => (await import("./client/style.js")).createStyleClient(host)),
});

export const flashcards: PluginInfo = entry({
  name: "flashcards",
  title: "Flashcards",
  summary: "A deck to study with spaced repetition: question :: answer per line, the cards due today, and the next date written back.",
  category: "games",
  icon: "layers",
  rules: ["block  ``` flashcards ... ```  -> flashcards  verbatim"],
  settings: [{ key: "new", label: "New cards a day", kind: "choice", default: "10", choices: ["0", "5", "10", "20", "30", "50"], help: "How many cards never studied join each day's review." }],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT). Scheduling after SM-2 (Piotr Woźniak) as adapted by Anki.",
  create: ({ settings }) => lazy("flashcards", async () => (await import("./client/flashcards.js")).createFlashcardsClient(settings)),
});

export const timer: PluginInfo = entry({
  name: "timer",
  title: "Timer",
  summary: "Countdowns written as text: a phase per line (Focus 25m, Break 5m), repeat N, and a chime between phases.",
  category: "data",
  icon: "timer",
  rules: ["block  ``` timer ... ```  -> timer  verbatim", "block  ``` pomodoro ... ```  -> timer  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("timer", async () => (await import("./client/timer.js")).createTimerClient()),
});

export const lint: PluginInfo = entry({
  name: "lint",
  title: "Style check",
  summary: "Checks the document it sits in: words to watch, -ing endings, long sentences, passive voice, repeated words, each marked in the page with a count.",
  category: "writing",
  icon: "spell-check",
  rules: ["block  ``` lint ... ```  -> lint  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("lint", async () => (await import("./client/lint.js")).createLintClient()),
});

export const media: PluginInfo = entry({
  name: "media",
  title: "Audio and video",
  summary: "Play audio and video files from your project, or https links on request.",
  category: "media",
  icon: "clapperboard",
  rules: ["line  media: _  -> media", "line  audio: _  -> media kind=audio", "line  video: _  -> media kind=video"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  create: ({ host }) => lazy("media", async () => (await import("./client/media.js")).createMediaClient(host)),
});

export const emoji: PluginInfo = entry({
  name: "emoji",
  title: "Emoji",
  summary: ":tada: short names, and an emoji picker in the editor.",
  category: "writing",
  icon: "smile",
  rules: ["inline  :_:  -> emoji"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  builtin: "",
  create: () => engineOnly("emoji"),
});

// ------------------------------------------------------------------ small pictures of plain text (v1.7)

export const mindmap: PluginInfo = entry({
  name: "mindmap",
  title: "Mind map",
  summary: "An indented list drawn as a map that branches out; click a node to fold its branch.",
  category: "diagrams",
  icon: "network",
  rules: ["block  ``` mindmap ... ```  -> mindmap  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("mindmap", async () => (await import("./client/mindmap.js")).createMindmapClient()),
});

export const flow: PluginInfo = entry({
  name: "flow",
  title: "Flow diagram",
  summary: "Boxes and arrows from readable lines, laid out and routed for you.",
  category: "diagrams",
  icon: "waypoints",
  rules: ["block  ``` flow ... ```  -> flow  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own, ported from Flowcraft, the author's diagram editor (MIT).",
  create: ({ host }) => lazy("flow", async () => (await import("./client/flow.js")).createFlowClient(host)),
});

export const tikz: PluginInfo = entry({
  name: "tikz",
  title: "TikZ pictures",
  summary: "TikZ drawings as sharp SVG in the page, without installing TeX.",
  category: "diagrams",
  icon: "pen-tool",
  rules: ["block  ``` tikz ... ```  -> tikz  verbatim"],
  settings: [{ key: "theme", label: "Theme", kind: "choice", default: "auto", choices: ["auto", "tex", "dark", "mocha", "nord", "solarized-light", "solarized-dark", "blueprint", "mono"], help: "Auto follows your theme's text and background colours." }],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own, ported from NuaLatex, the author's TikZ editor (MIT).",
  create: ({ settings }) => lazy("tikz", async () => (await import("./client/tikz.js")).createTikzClient(settings)),
});

export const spark: PluginInfo = entry({
  name: "spark",
  title: "Sparklines",
  summary: "A tiny line or bar chart inside a sentence: ~[3 5 2 8 6]~.",
  category: "data",
  icon: "activity",
  rules: ["inline  ~[_]~  -> spark  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("spark", async () => (await import("./client/spark.js")).createSparkClient()),
});

export const heatmap: PluginInfo = entry({
  name: "heatmap",
  title: "Heatmap calendar",
  summary: "Dates, one per line, as a calendar of weeks with busier days darker.",
  category: "data",
  icon: "grid-3x3",
  rules: ["block  ``` heatmap ... ```  -> heatmap  verbatim"],
  settings: [{ key: "weekstart", label: "Weeks start on", kind: "choice", default: "mon", choices: ["mon", "sun"] }],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: ({ settings }) => lazy("heatmap", async () => (await import("./client/heatmap.js")).createHeatmapClient(settings)),
});

export const meter: PluginInfo = entry({
  name: "meter",
  title: "Meter",
  summary: "A small bar inside a sentence: [= 72 / 100 =], [= 3 of 8 =] or [= 45% =].",
  category: "data",
  icon: "gauge",
  rules: ["inline  [=_=]  -> meter  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("meter", async () => (await import("./client/meter.js")).createMeterClient()),
});

export const calc: PluginInfo = entry({
  name: "calc",
  title: "Calculator notes",
  summary: "Sums in plain lines: end a line with = and its result shows after it, with names, percentages, currencies and sliders.",
  category: "math",
  icon: "calculator",
  rules: ["block  ``` calc ... ```  -> calc  verbatim", "inline  [calc _]  -> calc kind=inline  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT), after Soulver and Numi.",
  create: () => lazy("calc", async () => (await import("./client/calc.js")).createCalcClient()),
});

export const trail: PluginInfo = entry({
  name: "trail",
  title: "Trails",
  summary: "What happens, step by step, down the page or across it: branches indented, a time lined up beside each step, ticked as a reader goes.",
  category: "ideas",
  icon: "waypoints",
  rules: ["block  ``` trail ... ```  -> trail  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("trail", async () => (await import("./client/trail.js")).createTrailClient()),
});

export const anatomy: PluginInfo = entry({
  name: "anatomy",
  title: "Anatomy",
  summary: "A line or a few taken apart: a command, an address or a piece of code with each part underlined in its own colour and named below it.",
  category: "ideas",
  icon: "spell-check",
  rules: ["block  ``` anatomy ... ```  -> anatomy  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("anatomy", async () => (await import("./client/anatomy.js")).createAnatomyClient()),
});

export const layers: PluginInfo = entry({
  name: "layers",
  title: "Layers",
  summary: "A stack from the top, one layer a line: its name, what lives in it and a note. Stacks side by side, a path through them, or a pyramid.",
  category: "ideas",
  icon: "layers",
  rules: ["block  ``` layers ... ```  -> layers  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("layers", async () => (await import("./client/layers.js")).createLayersClient()),
});

export const nest: PluginInfo = entry({
  name: "nest",
  title: "Nested boxes",
  summary: "What is inside what: an indented outline drawn as boxes inside boxes.",
  category: "ideas",
  icon: "boxes",
  rules: ["block  ``` nest ... ```  -> nest  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("nest", async () => (await import("./client/nest.js")).createNestClient()),
});

export const scale: PluginInfo = entry({
  name: "scale",
  title: "Scales",
  summary: "Amounts placed along one measure, so a nanosecond and a second, or a village and a city, can be seen against each other.",
  category: "ideas",
  icon: "milestone",
  rules: ["block  ``` scale ... ```  -> scale  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("scale", async () => (await import("./client/scale.js")).createScaleClient()),
});

export const versus: PluginInfo = entry({
  name: "versus",
  title: "Comparisons",
  summary: "Two or more choices side by side, point by point, with strengths and weaknesses marked and a verdict under them.",
  category: "ideas",
  icon: "list-checks",
  rules: ["block  ``` versus ... ```  -> versus  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("versus", async () => (await import("./client/versus.js")).createVersusClient()),
});

/**
 * The concept blocks (`blocks.ts`, written from `blocks-meta/*.json`): each a fenced block of
 * plain text drawn as one picture of an idea, with its own small stylesheet loaded with it.
 */
export const conceptBlocks: readonly PluginInfo[] = BLOCKS.map((b) =>
  entry({
    name: b.name,
    title: b.title,
    summary: b.summary,
    category: "ideas",
    icon: b.icon,
    rules: [`block  \`\`\` ${b.name} ... \`\`\`  -> ${b.name}  verbatim`],
    settings: [],
    enabledByDefault: true,
    requires: {},
    credits: "Selfscribe's own (MIT).",
    create: () => lazy(b.name, b.load),
  }),
);

export const until: PluginInfo = entry({
  name: "until",
  title: "Days until",
  summary: "How far away a date is, inside a sentence: ((2026-12-24 Christmas)) reads “Christmas in 3 days”, then “today”.",
  category: "writing",
  icon: "hourglass",
  rules: ["inline  ((_))  -> until  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("until", async () => (await import("./client/until.js")).createUntilClient()),
});

export const poll: PluginInfo = entry({
  name: "poll",
  title: "Poll",
  summary: "A question with options as bars of votes; clicking an option casts your one vote in the text.",
  category: "data",
  icon: "vote",
  rules: ["block  ``` poll ... ```  -> poll  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("poll", async () => (await import("./client/poll.js")).createPollClient()),
});

export const sketch: PluginInfo = entry({
  name: "sketch",
  title: "Sketch",
  summary: "A drawing by hand: pen, lines, arrows, boxes, sticky notes and words. Also a line to sign on.",
  category: "media",
  icon: "pencil-line",
  rules: ["block  ``` sketch ... ```  -> sketch  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("sketch", async () => (await import("./client/sketch.js")).createSketchClient()),
});

export const habit: PluginInfo = entry({
  name: "habit",
  title: "Habit tracker",
  summary: "One line a day, the date and what you did: a row of days per habit, streaks, and a tick for today.",
  category: "data",
  icon: "calendar-check",
  rules: ["block  ``` habit ... ```  -> habit  verbatim"],
  settings: [{ key: "days", label: "Days shown", kind: "choice", default: "28", choices: ["14", "21", "28", "60", "90"], help: "How many days each row shows, up to today." }],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: ({ settings }) => lazy("habit", async () => (await import("./client/habit.js")).createHabitClient(settings)),
});

export const dice: PluginInfo = entry({
  name: "dice",
  title: "Dice",
  summary: "A die inside a sentence: [roll 2d6] rolls when you click it.",
  category: "games",
  icon: "dices",
  rules: ["inline  [roll _]  -> dice  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("dice", async () => (await import("./client/dice.js")).createDiceClient()),
});

export const pick: PluginInfo = entry({
  name: "pick",
  title: "Pick one",
  summary: "A list of options and a button that shuffles through them and picks one at random.",
  category: "games",
  icon: "shuffle",
  rules: ["block  ``` pick ... ```  -> pick  verbatim"],
  settings: [],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT).",
  create: () => lazy("pick", async () => (await import("./client/dice.js")).createPickClient()),
});
export const secret: PluginInfo = entry({
  name: "secret",
  title: "Encrypted blocks",
  summary: "A block locked with a passphrase: the file stays plain text, and only Selfscribe with the passphrase shows what it says.",
  category: "writing",
  icon: "lock",
  rules: ["block  ``` secret ... ```  -> secret  verbatim"],
  settings: [{ key: "idle", label: "Lock after (minutes idle)", kind: "choice", default: "5", choices: ["1", "2", "5", "10", "15", "30", "60"], help: "Forgets every passphrase after this many minutes without typing or clicking." }],
  enabledByDefault: true,
  requires: {},
  credits: "Selfscribe's own (MIT), on the browser's Web Crypto.",
  create: ({ settings, host }) => lazy("secret", async () => (await import("./client/secret.js")).createSecretClient(settings, { host })),
});

// ------------------------------------------------------------------ map

export const map: PluginInfo = entry({
  name: "map",
  title: "Maps",
  summary: "Places, routes, areas and circles, one a line, on a map you can move and draw on.",
  category: "data",
  icon: "map",
  rules: ["block  ``` map ... ```  -> map  verbatim"],
  settings: [
    { key: "tiles", label: "Street map pictures", kind: "choice", default: "ask", choices: ["ask", "always", "never"], help: "Ask: maps draw on a plain grid until you click Show the street map. The pictures come from the tile server below." },
    { key: "tile-url", label: "Tile server", kind: "text", default: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", help: "An https address with {z}, {x} and {y}, for your own or another tile server." },
    { key: "height", label: "Height (px)", kind: "text", default: "400", help: "How tall a map is, 160 to 1200; a map's height: line wins." },
    { key: "units", label: "Units", kind: "choice", default: "metric", choices: ["metric", "imperial"], help: "Metres and kilometres, or feet and miles." },
    { key: "labels", label: "Names on the map", kind: "choice", default: "auto", choices: ["auto", "on", "off"], help: "Auto: names show when there are 40 places or fewer." },
  ],
  enabledByDefault: true,
  requires: { network: true },
  credits: "Selfscribe's own (MIT). Map pictures © OpenStreetMap contributors (ODbL), when shown.",
  create: ({ settings }) => lazy("map", async () => (await import("./client/map/index.js")).createMapClient(settings)),
});

const entries: PluginInfo[] = [
  mermaid,
  math,
  equation,
  numbered,
  calc,
  chart,
  spark,
  heatmap,
  habit,
  meter,
  view,
  map,
  progress,
  timeline,
  events,
  until,
  poll,
  graphviz,
  uml,
  mindmap,
  flow,
  trail,
  anatomy,
  layers,
  nest,
  scale,
  versus,
  ...conceptBlocks,
  sketch,
  tikz,
  highlight,
  callout,
  tabs,
  spoiler,
  toc,
  secret,
  footnote,
  citation,
  sources,
  glossary,
  lint,
  emoji,
  music,
  chess,
  cards,
  flashcards,
  timer,
  dice,
  pick,
  layout,
  style,
  media,
  qr,
  embed,
  html,
  latex,
];
export const catalog: readonly PluginInfo[] = entries;

/** Names of the built-in plugins: an installed plugin may not take one. */
const BUILTIN = new Set(entries.map((p) => p.name));

/**
 * Adds a plugin the user installed (v1.5, D110) to the catalog, or replaces an installed one of
 * the same name. False for a built-in's name.
 */
export function addPlugin(info: PluginInfo): boolean {
  if (BUILTIN.has(info.name)) return false;
  const at = entries.findIndex((p) => p.name === info.name);
  if (at >= 0) entries.splice(at, 1, info);
  else entries.push(info);
  return true;
}

/** Takes an installed plugin out of the catalog (built-ins stay). */
export function removePlugin(name: string): boolean {
  if (BUILTIN.has(name)) return false;
  const at = entries.findIndex((p) => p.name === name);
  if (at < 0) return false;
  entries.splice(at, 1);
  return true;
}

/** Whether `name` is a built-in plugin. */
export function isBuiltinPlugin(name: string): boolean {
  return BUILTIN.has(name);
}
