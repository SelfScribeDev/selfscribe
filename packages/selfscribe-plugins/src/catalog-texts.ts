/**
 * The long texts of the catalogue: each plugin's description and its examples. They are most of
 * the catalogue's weight and are read only where a plugin is shown or inserted, so they live
 * apart from `catalog.ts`, which a host needs at once. `index.ts` puts them in place;
 * `core.ts` leaves them out until `loadPluginTexts()` is called.
 */

import type { PluginTexts } from "./catalog.js";
import { BLOCK_TEXTS } from "./blocks-texts.js";

const fence = (lang: string, body: string) => `\`\`\`${lang}\n${body}\n\`\`\``;

const BIB_EXAMPLE = [
  "```data refs records as hidden",
  "key: lovelace1843",
  "author: Lovelace, Ada",
  "title: Notes on the Analytical Engine",
  "journal: Scientific Memoirs",
  "volume: 3",
  "year: 1843",
  "",
  "key: knuth1984",
  "author: Donald E. Knuth",
  "title: Literate Programming",
  "journal: The Computer Journal",
  "volume: 27",
  "issue: 2",
  "pages: 97-111",
  "year: 1984",
  "doi: 10.1093/comjnl/27.2.97",
  "```",
].join("\n");

export const LAYOUT_SAMPLES = {
  draft: "# The lighthouse keeper\n\nThe lamp had not gone out in forty years, and Mara did not mean to be the one who let it.\n\nEvery evening she climbed the hundred and twelve steps, counted them aloud, and wound the clockwork that turned the lens.",
  notes: "# Notes\n\n- Mara: stubborn, kind, in her sixties\n- The lens came from Paris in 1881\n- A storm in chapter 3?\n\n> Keep the steps: the count is her clock.",
  plan: "# This week\n\n## Monday\n\nFinish the grant draft and send it to Ana for a read.\n\n## Wednesday\n\nWorkshop with the design team, 10:00 to 12:00.\n\n## Friday\n\nRelease notes, then the newsletter.",
  todo: "# To do\n\n- [x] Book the room\n- [ ] Grant draft\n- [ ] Order the prints\n- [ ] Reply to Sam",
  budget: "# Budget\n\n## Items\n\n- Prints: 120\n- Room: 80\n\n## Totals\n\n| Month | Planned | Spent |\n|---|---|---|\n| September | 400 | 200 |",
  meeting: "# Meeting notes\n\n**Monday stand-up.** The site is on track; the prints are a week late. Ana takes the grant review.",
  chapter: "# Chapter 1\n\nThe ferry left at six, whether or not anyone was on it. That morning there were two of us: me, and a woman carrying a birdcage with no bird in it.\n\nShe held it on her knees the whole way across, as if something might still fly out.",
  chapterNotes: "# Notes on chapter 1\n\n- Open on the ferry, not the harbour\n- The empty birdcage comes back in chapter 4\n- Six o'clock: check the 1952 timetable",
  mission: "# Our mission\n\nWe make tools that let people write the way they think: plain text first, and every document free to set its own rules.",
  team: "# Team\n\n- **Ana**, writing\n- **Sam**, engineering\n- **Lee**, design",
  roadmap: "# Roadmap\n\n1. Spring: the first release\n2. Summer: folders and workbooks\n3. Autumn: the phone app",
  faq: "# Questions\n\n**Is it free?** Yes.\n\n**Can I leave?** Your files are plain text; any editor opens them.",
};

export const SECRET_SAMPLE = [
  "selfscribe-secret v1 aes-256-gcm pbkdf2-sha256 600000",
  "salt: DRG2cFh4e3gugyBRzJ3gEg==",
  "iv: VTh2Hs78Iz5vDxzv",
  "Gy7NmVqY0976bd0uMOcRNgAxs04jBygnRGrcvEIj6wD4LR99Uhfojh6CkvIXc5KIj10WLJakKT9d",
  "yRPSWW4jVCIyVMzlKlxlibL/oy8OmP7UaHIHTY7VXvGUBzUiJ+sR9WKCO0/urx4W/1qmKDcIvRXl",
  "mUjRUuteYGDVcGVr9kZ5lt1hvshxgJwD4KEC0TaX6vh89TjsmcZaLsyGdxleLsk=",
].join("\n");

export const TEXTS: Readonly<Record<string, PluginTexts>> = {
  "mermaid": {
    description: [
    "Mermaid turns a few lines of text into a diagram: flowcharts, sequence diagrams, UML class and state diagrams, entity-relationship models, Gantt charts, pie charts, mind maps, timelines and git graphs. The first word of the block says which kind it is (flowchart, sequenceDiagram, classDiagram, …).",
    "With the theme set to auto, diagrams are coloured from your Selfscribe theme and redrawn when you switch between light and dark. The other themes are Mermaid's own. Diagrams are drawn in strict security mode: no scripts, no links that run code, and nothing is fetched.",
    "Without the plugin the block stays readable text, so a document never depends on it.",
  ].join("\n\n"),
    examples: [
    {
      title: "Flowchart",
      body: fence(
        "mermaid",
        "flowchart LR\n  A[Write text] --> B{Rules block?}\n  B -- yes --> C[Parse with its rules]\n  B -- no --> D[Plain text]\n  C --> E([Render])\n  D --> E",
      ),
    },
    {
      title: "Sequence diagram",
      body: fence(
        "mermaid",
        "sequenceDiagram\n  autonumber\n  actor U as Writer\n  participant E as Editor\n  participant W as Engine (WASM)\n  U->>E: types a line\n  E->>W: parse(text, plugins)\n  W-->>E: blocks + diagnostics\n  E-->>U: preview updates\n  Note over E,W: runs in a worker, off the main thread",
      ),
    },
    {
      title: "Class diagram (UML)",
      body: fence(
        "mermaid",
        "classDiagram\n  class Document {\n    +String text\n    +RuleTable rules\n    +parse() Node\n  }\n  class RuleDecl {\n    +String pattern\n    +String target\n  }\n  class Node {\n    +Span span\n    +children: Node[]\n  }\n  Document \"1\" *-- \"many\" RuleDecl : declares\n  Document --> Node : produces\n  Node o-- Node : contains",
      ),
    },
    {
      title: "State diagram",
      body: fence(
        "mermaid",
        "stateDiagram-v2\n  [*] --> Draft\n  Draft --> Review : submit\n  Review --> Draft : changes requested\n  Review --> Published : approve\n  Published --> Archived : after a year\n  Archived --> [*]",
      ),
    },
    {
      title: "Entity-relationship",
      body: fence(
        "mermaid",
        "erDiagram\n  AUTHOR ||--o{ DOCUMENT : writes\n  DOCUMENT ||--|{ BLOCK : contains\n  DOCUMENT }o--o{ RULEBOOK : uses\n  AUTHOR {\n    string name\n    string email\n  }\n  DOCUMENT {\n    string title\n    date updated\n  }",
      ),
    },
    {
      title: "Gantt chart",
      body: fence(
        "mermaid",
        "gantt\n  title Release plan\n  dateFormat YYYY-MM-DD\n  axisFormat %b %d\n  section Design\n    Research       :done,    d1, 2026-01-05, 10d\n    Spec           :active,  d2, after d1, 8d\n  section Build\n    Engine         :         b1, after d2, 20d\n    Editor         :         b2, after d2, 25d\n  section Ship\n    Beta           :crit,    s1, after b2, 7d",
      ),
    },
    {
      title: "Pie chart",
      body: fence("mermaid", 'pie showData\n  title Where the time goes\n  "Writing" : 45\n  "Editing" : 25\n  "Formatting" : 5\n  "Reading" : 25'),
    },
    {
      title: "Mind map",
      body: fence(
        "mermaid",
        "mindmap\n  root((Selfscribe))\n    Documents\n      Rules block\n      Plain text\n    Rules\n      Patterns\n      Targets\n      Modifiers\n    Plugins\n      Diagrams\n      Charts\n      LaTeX",
      ),
    },
    {
      title: "Timeline",
      body: fence(
        "mermaid",
        "timeline\n  title A document's life\n  Monday : Outline written\n  Tuesday : Rules added : First draft\n  Thursday : Review\n  Friday : Published",
      ),
    },
    {
      title: "Git graph",
      body: fence(
        "mermaid",
        'gitGraph\n  commit id: "init"\n  branch feature\n  checkout feature\n  commit id: "rules"\n  commit id: "plugins"\n  checkout main\n  commit id: "fix"\n  merge feature\n  commit id: "v1.2"',
      ),
    },
  ],
  },
  "math": {
    description: [
    "Write TeX math between dollar signs: $x^2$ inside a sentence, or a display formula between $$ lines. KaTeX typesets it in the browser in a few milliseconds, as MathML that scales with your text and copies cleanly.",
    "KaTeX covers the math most documents need (fractions, sums, matrices, aligned equations, cases, accents, Greek and blackboard letters). For whole LaTeX documents, TikZ pictures or packages, use the LaTeX plugin.",
  ].join("\n\n"),
    examples: [
    { title: "Formulas", body: "Euler's identity $e^{i\\pi} + 1 = 0$.\n\n$$\n\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}\n$$" },
    {
      title: "Aligned equations",
      body: "$$\n\\begin{aligned}\n(a+b)^2 &= (a+b)(a+b) \\\\\n&= a^2 + 2ab + b^2\n\\end{aligned}\n$$",
    },
    { title: "Matrix", body: "A rotation by $\\theta$:\n\n$$\nR(\\theta) = \\begin{pmatrix} \\cos\\theta & -\\sin\\theta \\\\ \\sin\\theta & \\cos\\theta \\end{pmatrix}\n$$" },
    {
      title: "Cases and sums",
      body: "$$\n|x| = \\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}\n\\qquad\n\\sum_{k=1}^{n} k^2 = \\frac{n(n+1)(2n+1)}{6}\n$$",
    },
    {
      title: "In a sentence",
      body: "The roots of $ax^2 + bx + c = 0$ are $x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$, real when $b^2 \\ge 4ac$.",
    },
  ],
  },
  "chart": {
    description: [
    "Write the data as comma-separated rows and get a clean SVG chart: bars (grouped, stacked or horizontal), lines, areas, pies, donuts and scatter plots. No library and nothing fetched; the chart is drawn in the page and follows your theme's colours.",
    "Start with a few settings, one per line: type (bar, stacked, hbar, line, area, pie, donut, scatter), title, subtitle, x and y (axis labels), stacked: yes, values: yes (numbers on the marks), unit and prefix (like % or $), min and max, palette and caption. Then the header row names the columns, and every other row is a category with its values. Tabs, semicolons and Markdown table rows work too.",
    "Hover a mark to see its exact value; click a legend entry to hide or show a series. Screen readers get the data as a table. Mistakes show a card that points at the line.",
  ].join("\n\n"),
    examples: [
    { title: "Bar chart", body: fence("chart", "type: bar\ntitle: Visitors\nMonth, 2025, 2026\nJan, 120, 180\nFeb, 140, 210\nMar, 165, 260") },
    {
      title: "Stacked bars",
      body: fence(
        "chart",
        "type: stacked\ntitle: Support tickets by channel\ny: Tickets\nWeek, Email, Chat, Phone\nW1, 42, 30, 12\nW2, 38, 41, 10\nW3, 45, 52, 9\nW4, 40, 61, 7\nW5, 36, 70, 6",
      ),
    },
    {
      title: "Horizontal bars",
      body: fence(
        "chart",
        "type: hbar\ntitle: Favourite plugins\nvalues: yes\nunit: %\nPlugin, Share\nCharts, 34\nMermaid, 27\nMath, 18\nLaTeX, 11\nMusic, 6\nQR codes, 4",
      ),
    },
    {
      title: "Line chart",
      body: fence(
        "chart",
        "type: line\ntitle: Average temperature\nsubtitle: Two cities, by month\ny: °C\nunit: °\nMonth, Lisbon, Oslo\nJan, 11.6, -3.4\nFeb, 12.6, -3.1\nMar, 14.6, 0.4\nApr, 15.8, 4.8\nMay, 18.2, 10.7\nJun, 21.3, 15.1\nJul, 23.1, 16.6\nAug, 23.5, 15.4\nSep, 22.1, 11.2\nOct, 18.9, 6.1\nNov, 15.0, 1.3\nDec, 12.6, -2.1",
      ),
    },
    {
      title: "Stacked area",
      body: fence(
        "chart",
        "type: area\nstacked: yes\ntitle: Monthly active users\nprefix:\ny: Users\nMonth, Web, Desktop, Mobile\nJan, 1200, 300, 800\nFeb, 1350, 380, 950\nMar, 1500, 460, 1200\nApr, 1580, 590, 1500\nMay, 1720, 720, 1880\nJun, 1900, 860, 2300",
      ),
    },
    {
      title: "Pie chart",
      body: fence("chart", "type: pie\ntitle: A week of writing\nActivity, Hours\nDrafting, 12\nEditing, 7\nResearch, 5\nMeetings, 3"),
    },
    {
      title: "Donut",
      body: fence("chart", "type: donut\ntitle: Budget\nprefix: $\nItem, Spent\nRent, 1450\nFood, 620\nTransport, 180\nFun, 240\nSavings, 500"),
    },
    {
      title: "Scatter plot",
      body: fence(
        "chart",
        "type: scatter\ntitle: Study time and scores\nx: Hours studied\ny: Score\nHours, Class A, Class B\n1, 52, 48\n2, 58, 55\n3, 61, 63\n4, 70, 66\n5, 74, 72\n6, 80, 75\n7, 83, 84\n8, 88, 86",
      ),
    },
    {
      title: "Markdown table data",
      body: fence("chart", "type: bar\ntitle: Pages written\npalette: vivid\n| Day | Pages |\n|-----|-------|\n| Mon | 4 |\n| Tue | 6 |\n| Wed | 3 |\n| Thu | 8 |\n| Fri | 5 |"),
    },
  ],
  },
  "view": {
    description: [
    "Keep records as plain text (CSV, TSV, a JSON array, JSON Lines, or field: value records) in a data block or in a file next to your document, give the columns types in the header (number, date, bool, choice(a|b), list, url), and show them with one readable line: view: tasks as board by status sort due.",
    "Every renderer shows a real table, cards or calendar. With this plugin on, views become interactive: search, sort by clicking a column, filter chips, pages, virtual scrolling for tens of thousands of records, editing cells with a date picker, a choice list or a checkbox, dragging cards between board columns, and a form to add records. Every change is written back into the text, as one undo step. Save view writes the sort and filter you picked into the view's line.",
  ].join("\n\n"),
    examples: [
    {
      title: "Task board",
      body: [
        "```data tasks as board by status",
        "title, status:choice(todo|doing|done), owner, due:date",
        "Write the spec, doing, Ada, 2026-09-20",
        "Review fixtures, todo, Bo, 2026-09-24",
        "Ship v1.3, todo, Ada, 2026-10-01",
        "Draft release notes, done, Cy, 2026-09-12",
        "```",
        "",
        "view: tasks as table sort due filter status != done",
      ].join("\n"),
    },
    {
      title: "Reading list as cards",
      body: [
        "```data books records as cards sort rating desc",
        "% title, author, rating:number, read:date, tags:list",
        "title: The Dispossessed",
        "author: Ursula K. Le Guin",
        "rating: 5",
        "read: 2026-03-02",
        "tags: sf, utopia",
        "",
        "title: Middlemarch",
        "author: George Eliot",
        "rating: 4",
        "tags: classic",
        "```",
      ].join("\n"),
    },
    {
      title: "Budget with totals",
      body: [
        "```data budget as table sort amount desc sum amount count",
        "item, category:choice(home|food|fun), amount:number, paid:bool",
        "Rent, home, 900.00, yes",
        "Groceries, food, 312.40, yes",
        "Cinema, fun, 24.00, no",
        "```",
      ].join("\n"),
    },
    {
      title: "Contacts with a form",
      body: [
        "```data contacts as table columns name, company, email",
        "name, company, email:url, since:date",
        "Priya Shah, Greenway Bakery, mailto:priya@greenway.example, 2024-02-01",
        "Tom Reid, Kestrel Physio, mailto:tom@kestrel.example, 2025-06-15",
        "```",
        "",
        "view: contacts as form",
      ].join("\n"),
    },
    {
      title: "Calendar",
      body: [
        "```data events as calendar by when",
        "what, when:date, where",
        "Kick-off, 2026-09-14T10:00, Room 2",
        "Review, 2026-09-18, Online",
        "Launch party, 2026-09-30T18:30, Rooftop",
        "```",
      ].join("\n"),
    },
  ],
  },
  "graphviz": {
    description: [
    "Graphviz lays out graphs written in DOT: nodes and edges, clusters, records and HTML-like labels, with the classic hierarchical layout (dot) or force-directed ones (neato, fdp, circo, twopi). It is ideal for architecture sketches, dependency graphs and state machines.",
    "Graphviz runs as WebAssembly inside the page (loaded only when a document uses it). The default black-on-white drawing takes your theme's colours; colours you set in the DOT are kept. Links and images in the output are removed.",
  ].join("\n\n"),
    examples: [
    { title: "Directed graph", body: fence("dot", "digraph { rankdir=LR; order -> kitchen; kitchen -> pass; pass -> table; pass -> takeaway }") },
    {
      title: "Architecture with clusters",
      body: fence(
        "dot",
        'digraph G {\n  rankdir=LR\n  node [shape=box, style=rounded]\n  subgraph cluster_editor {\n    label="Editor"\n    ui [label="UI"]; worker [label="Worker"]\n  }\n  subgraph cluster_engine {\n    label="Engine"\n    parser [label="Parser"]; plugins [label="Plugins"]; renderer [label="Renderer"]\n  }\n  ui -> worker [label="text"]\n  worker -> parser -> plugins -> renderer\n  renderer -> ui [label="HTML", style=dashed]\n}',
      ),
    },
    {
      title: "State machine",
      body: fence(
        "graphviz",
        'digraph door {\n  rankdir=LR\n  node [shape=circle, width=0.9]\n  start [shape=point, width=0.15]\n  locked [shape=doublecircle]\n  start -> closed\n  closed -> open [label="open"]\n  open -> closed [label="close"]\n  closed -> locked [label="lock"]\n  locked -> closed [label="unlock"]\n}',
      ),
    },
    {
      title: "Undirected network",
      body: fence(
        "dot",
        "graph net {\n  layout=neato\n  node [shape=circle, style=filled, fillcolor=\"#8fb8ed\", fontcolor=\"#1b2430\", color=\"#5d88c7\"]\n  edge [color=\"#9aa4b2\"]\n  A -- B -- C -- A\n  C -- D -- E -- C\n  E -- F\n  B -- F\n}",
      ),
    },
    {
      title: "Records",
      body: fence(
        "dot",
        'digraph structs {\n  node [shape=record]\n  doc [label="{Document|text\\lrules\\l|parse()\\lrender()\\l}"]\n  rule [label="{RuleDecl|pattern\\ltarget\\lmodifiers\\l}"]\n  doc -> rule [label=" declares", arrowhead=diamond]\n}',
      ),
    },
  ],
  },
  "uml": {
    description: [
    "nomnoml draws UML-style diagrams from a very small syntax: [Name|fields|methods] is a class, and arrows connect boxes ([A] -> [B], [A] <:- [B] for inheritance, [A] +-> [B] for composition). Tags change the shape: <actor>, <database>, <package>, <frame>, <state>, <choice>, <note>, <abstract>, <interface>.",
    "Diagrams take your theme's colours; directives such as #direction: right or #fill: … at the top of the block change the look for one diagram.",
  ].join("\n\n"),
    examples: [
    { title: "Class diagram", body: fence("uml", "[Member|name;card number|borrow();renew()]\n[Member]->[Loan|due date]") },
    {
      title: "Inheritance and composition",
      body: fence(
        "uml",
        "#direction: down\n[<abstract>Shape|area(): number]\n[Circle|radius]-:>[Shape]\n[Square|side]-:>[Shape]\n[Drawing|shapes: list of Shape]+->0..*[Shape]",
      ),
    },
    {
      title: "Components",
      body: fence(
        "nomnoml",
        "[<actor>Writer]->[<frame>Editor|[Source view]-[Preview]]\n[Editor]->[<package>Engine|[Parser]->[Renderer]]\n[Engine]->[<database>Files]",
      ),
    },
    {
      title: "Activity",
      body: fence(
        "uml",
        "#direction: down\n[<start>start]->[Open document]\n[Open document]->[<choice>Has rules?]\n[<choice>Has rules?]yes->[Apply rules]\n[<choice>Has rules?]plain->[Plain text]\n[Apply rules]->[<end>end]\n[Plain text]->[<end>end]",
      ),
    },
    {
      title: "Notes and interfaces",
      body: fence("uml", "[<interface>Renderer|render(node)]\n[HtmlRenderer]--:>[<interface>Renderer]\n[TextRenderer]--:>[<interface>Renderer]\n[<note>Renderers are pure functions of the AST]--[<interface>Renderer]"),
    },
  ],
  },
  "music": {
    description: [
    "ABC is a plain-text music notation used for folk tunes for decades: a few header lines (X: number, T: title, M: metre, L: note length, K: key) and then the notes, with | for bar lines. abcjs engraves it as sheet music that reflows to the width of the page.",
    "Chords go in quotes (\"Am\"), lyrics on w: lines, several tunes in one block each start with X:. Playback is not included, because it would need sound fonts from the network.",
  ].join("\n\n"),
    examples: [
    { title: "A scale", body: fence("abc", "X:1\nT:Scale\nM:4/4\nK:C\nCDEF GABc|") },
    {
      title: "Ode to Joy (Beethoven)",
      body: fence(
        "abc",
        "X:1\nT:Ode to Joy\nC:L. van Beethoven\nM:4/4\nL:1/4\nQ:1/4=112\nK:D\n\"D\"F F G A|\"A\"A G F E|\"D\"D D E F|\"A\"F3/2 E/ E2|\n\"D\"F F G A|\"A\"A G F E|\"D\"D D E F|\"A\"E3/2 D/ \"D\"D2|]",
      ),
    },
    {
      title: "A jig with chords",
      body: fence(
        "abc",
        "X:2\nT:The Selfscribe Jig\nC:Original\nR:jig\nM:6/8\nL:1/8\nK:G\n|:\"G\"GAB \"C\"cBA|\"G\"BGG \"D\"A2G|\"Em\"EFG \"C\"AGE|\"D\"DEF \"G\"G3:|\n|:\"G\"dBd \"C\"ece|\"G\"dBG \"D\"A3|\"Em\"BGB \"C\"cAc|\"D\"BAF \"G\"G3:|",
      ),
    },
    {
      title: "Song with lyrics",
      body: fence(
        "abc",
        "X:3\nT:Twinkle, Twinkle\nC:Traditional\nM:2/4\nL:1/8\nK:C\nCC GG|AA G2|FF EE|DD C2|\nw:Twin-kle twin-kle lit-tle star, how I won-der what you are",
      ),
    },
  ],
  },
  "qr": {
    description: [
    "Write qr: followed by a link or any text and get a crisp QR code, drawn as SVG so it prints sharply at any size. It is always dark on a light tile, because not every phone reads inverted codes.",
    "Handy for handouts, posters and slides: a link to the online version, Wi-Fi details (WIFI:T:WPA;S:name;P:password;;), a phone number (tel:…) or a contact card.",
  ].join("\n\n"),
    examples: [
    { title: "Link", body: "qr: https://example.com" },
    { title: "Wi-Fi", body: "qr: WIFI:T:WPA;S:Guest network;P:correct-horse-battery;;" },
    { title: "Phone number", body: "qr: tel:+15550123456" },
    { title: "Plain text", body: "qr: Table 12 · Selfscribe workshop · Room B" },
  ],
  },
  "embed": {
    description: [
    "Put a web page in your document: embed: and an https link. YouTube (through youtube-nocookie.com), Vimeo, OpenStreetMap, CodePen, Figma and Loom links become their players; other pages are shown as they are.",
    "Privacy first: the document shows a card with the site and the link, and nothing is fetched until you click Load. Sites you trust can load straight away: list their host names in the plugin's settings. The page runs in a sandboxed frame with its own origin and no referrer; it cannot read your document or navigate the editor. Links that are not https stay text.",
  ].join("\n\n"),
    examples: [
    { title: "Map", body: "embed: https://www.openstreetmap.org/#map=13/51.5074/-0.1278" },
    { title: "Video", body: "embed: https://www.youtube.com/watch?v=aqz-KE-bpKQ" },
    { title: "Vimeo", body: "embed: https://vimeo.com/76979871" },
    { title: "CodePen", body: "embed: https://codepen.io/team/codepen/pen/PNaGbb" },
  ],
  },
  "html": {
    description: [
    "Write HTML and CSS between <html> and </html> lines and see it live: a styled card, a small SVG drawing, a layout experiment. It renders in an isolated frame that sizes itself to its content and picks up your theme's text colour and font.",
    "The frame has a unique origin, so it cannot touch the document, the editor or your data, and its content security policy blocks every network request (images and fonts only as data: URLs). Scripts and on… handlers do not run unless you switch on Allow scripts; even then they stay isolated, with no network.",
  ].join("\n\n"),
    examples: [
    { title: "A styled box", body: "<html>\n<div style=\"padding:12px;border-radius:8px;background:rgba(110,120,255,.14)\"><b>Open today</b> 8:00 to 18:00 · closed on Sundays</div>\n</html>" },
    {
      title: "Progress card",
      body:
        "<html>\n<style>\n  .card { font: 14px system-ui; padding: 16px 18px; border-radius: 14px; background: linear-gradient(135deg, #6d5dfc22, #22c1c322); }\n  .bar { height: 8px; border-radius: 99px; background: #8882; overflow: hidden; margin-top: 10px; }\n  .bar > i { display: block; height: 100%; width: 68%; background: linear-gradient(90deg, #6d5dfc, #22c1c3); }\n</style>\n<div class=\"card\"><b>Chapter 3</b> · 68% written<div class=\"bar\"><i></i></div></div>\n</html>",
    },
    {
      title: "Inline SVG",
      body:
        "<html>\n<svg viewBox=\"0 0 200 60\" width=\"200\" role=\"img\" aria-label=\"Three dots\">\n  <circle cx=\"30\" cy=\"30\" r=\"20\" fill=\"#f97316\"/>\n  <circle cx=\"100\" cy=\"30\" r=\"20\" fill=\"#10b981\"/>\n  <circle cx=\"170\" cy=\"30\" r=\"20\" fill=\"#2563eb\"/>\n</svg>\n</html>",
    },
    {
      title: "Details and kbd",
      body: "<html>\n<details open>\n  <summary>Keyboard shortcuts</summary>\n  <p>Press <kbd>Ctrl</kbd> + <kbd>K</kbd> to open the palette.</p>\n</details>\n</html>",
    },
    {
      title: "Script (needs Allow scripts)",
      body:
        "<html>\n<button id=\"b\" style=\"font:14px system-ui;padding:6px 12px\">Clicked 0 times</button>\n<script>\n  let n = 0;\n  b.onclick = () => (b.textContent = `Clicked ${++n} times`);\n</script>\n</html>",
    },
  ],
  },
  "latex": {
    description: [
    "Compile real LaTeX inside your document: equations with amsmath, TikZ and pgfplots pictures, tables, theorems, even a whole document with its own \\documentclass. The Selfscribe desktop app runs your local TeX installation (MiKTeX or TeX Live) and shows each page as a sharp SVG image; results are cached, so a block compiles once.",
    "A fragment is wrapped in a standalone page with amsmath and amssymb (and TikZ when the block draws with it); add other packages with the Extra preamble setting (for example \\usepackage{siunitx}). Only packages already installed can be used. TeX runs in restricted mode in a fresh temporary folder: no shell escape, no writing outside that folder, no package downloads, and a 30 second limit.",
    "Without TeX (in the browser, or when none is installed) a block that is only formulas is typeset with KaTeX, and anything else shows its source with a note.",
  ].join("\n\n"),
    examples: [
    { title: "Display math", body: fence("latex", "\\[ \\sum_{k=1}^{n} k = \\frac{n(n+1)}{2} \\]") },
    {
      title: "Aligned derivation",
      body: fence("latex", "\\begin{align*}\n  \\nabla \\cdot \\mathbf{E} &= \\frac{\\rho}{\\varepsilon_0} \\\\\n  \\nabla \\times \\mathbf{B} &= \\mu_0 \\mathbf{J} + \\mu_0 \\varepsilon_0 \\frac{\\partial \\mathbf{E}}{\\partial t}\n\\end{align*}"),
    },
    {
      title: "TikZ picture",
      body: fence(
        "latex",
        "\\begin{tikzpicture}[scale=1.4]\n  \\draw[->] (-1.2,0) -- (1.4,0) node[right] {$x$};\n  \\draw[->] (0,-1.2) -- (0,1.4) node[above] {$y$};\n  \\draw[thick, blue] (0,0) circle (1);\n  \\draw[thick, red] (0,0) -- (40:1) node[midway, above left] {$r$};\n  \\draw (0.3,0) arc (0:40:0.3) node[midway, right] {$\\theta$};\n\\end{tikzpicture}",
      ),
    },
    {
      title: "Table",
      body: fence(
        "latex",
        "\\begin{tabular}{lrr}\n  \\hline\n  Engine & Time (s) & Pages \\\\\n  \\hline\n  lualatex & 1.6 & 1 \\\\\n  pdflatex & 0.8 & 1 \\\\\n  xelatex & 1.2 & 1 \\\\\n  \\hline\n\\end{tabular}",
      ),
    },
    {
      title: "Whole document",
      body: fence(
        "latex",
        "\\documentclass[border=8pt]{standalone}\n\\usepackage{amsmath}\n\\begin{document}\n\\begin{minipage}{9cm}\n\\textbf{Theorem.} For every prime $p$ and integer $a$,\n\\[ a^p \\equiv a \\pmod{p}. \\]\n\\end{minipage}\n\\end{document}",
      ),
    },
  ],
  },
  "highlight": {
    description: [
    "Fenced code blocks get colours for their language: AutoHotkey, JavaScript and TypeScript, Python, Rust, C and C++, C#, Go, Java, Kotlin, Swift, PHP, Ruby, Lua, shell, PowerShell and batch files, SQL, JSON, YAML, TOML and INI, HTML, XML and CSS, Markdown, diffs, regular expressions and Selfscribe itself. The colours come from your theme, light or dark, and the text stays exactly the code (search and copy see the same characters).",
    "Write the language after the fence (```ahk, ```python). More words on that line: lines or nolines for line numbers, {2,4-6} to mark lines, title=script.ahk for a file name. Every block gets a Copy button; unknown languages stay plain. Only the blocks on screen are coloured, so a 2 MB manual stays fast.",
  ].join("\n\n"),
    examples: [
    {
      title: "AutoHotkey",
      body: fence(
        "ahk",
        '#Requires AutoHotkey v2.0\n#SingleInstance Force\n\n; Win+N opens Notepad, Ctrl+Alt+S types a signature.\n#n::Run "notepad"\n^!s::Send "Sincerely,{Enter}Ada"\n\n::btw::by the way\n\nclass Greeter {\n    __New(name := "world") => this.name := name\n    Show() {\n        MsgBox "Hello, " this.name "!", "Greeter", 0x40\n    }\n}\nGreeter("Selfscribe").Show()',
      ),
    },
    {
      title: "TypeScript with line numbers",
      body: fence(
        "ts lines {3}",
        'interface Rule {\n  where: "inline" | "line" | "block";\n  target: string;\n}\n\nexport function describe(rule: Rule): string {\n  return `${rule.where} rule -> ${rule.target}`;\n}',
      ),
    },
    {
      title: "Python",
      body: fence("python", '@dataclass\nclass Note:\n    title: str\n    tags: list[str]\n\n    def slug(self) -> str:\n        """A file name for the note."""\n        return self.title.lower().replace(" ", "-")  # simple\n'),
    },
    { title: "Shell and PowerShell", body: `${fence("sh", '$ pnpm install\n$ self render notes.self --standalone -o notes.html  # one file')}\n\n${fence("powershell", 'Get-ChildItem -Path "$HOME\\notes" -Filter *.self |\n  ForEach-Object { self check $_.FullName }')}` },
    { title: "A file with a title", body: fence("json title=package.json", '{\n  "name": "my-notes",\n  "private": true,\n  "scripts": { "build": "self render index.self" }\n}') },
    { title: "A diff", body: fence("diff", "@@ -1,3 +1,3 @@\n ~~~ selfscribe\n-use plain\n+use markdown\n ~~~") },
  ],
  },
  "callout": {
    description: [
    "Set a passage apart: ::: tip, a title if you like, the text, and ::: to close. Kinds: note, info, tip, success, question, important, example, warning, caution, danger, bug and quote (and their usual aliases). Each has its icon and a tint from your theme.",
    "::: warning- Title starts folded (a click opens it) and ::: tip+ Title is foldable but open. GitHub's alerts work too: a quote whose first line is [!NOTE], [!TIP], [!IMPORTANT], [!WARNING] or [!CAUTION]. Without the plugin a callout is still a readable block or quote.",
  ].join("\n\n"),
    examples: [
    { title: "Tip", body: "::: tip\nPress **Ctrl+K** to open the palette from anywhere.\n:::" },
    { title: "Warning with a title", body: "::: warning Back up first\nThe converter rewrites every file in the folder.\n\n- Close other editors\n- Commit your work\n:::" },
    { title: "GitHub alerts", body: "> [!NOTE]\n> Selfscribe reads GitHub-style alerts.\n\n> [!CAUTION]\n> Deleted files do not go to the recycle bin." },
    { title: "Folded", body: "::: question- Why plain text?\nBecause it outlives every app that edits it.\n:::" },
    { title: "Every kind", body: ["note", "success", "important", "danger", "bug", "example", "quote"].map((k) => `::: ${k}\nThis is a ${k} callout.\n:::`).join("\n\n") },
  ],
  },
  "tab": {
    description: [
    "Write one ::: tab Label block per tab, one after the other; together they become a tab set. Choosing a tab chooses the same label in every tab set of the page, so a reader who picks Python keeps seeing Python. Arrow keys, Home and End move between tabs.",
    "Without the plugin every tab shows, one after the other, so nothing is lost.",
  ].join("\n\n"),
    examples: [
    {
      title: "Code in three languages",
      body: `::: tab JavaScript\n${fence("js", 'console.log("Hello");')}\n:::\n::: tab Python\n${fence("python", 'print("Hello")')}\n:::\n::: tab AutoHotkey\n${fence("ahk", 'MsgBox "Hello"')}\n:::`,
    },
    {
      title: "Steps per system",
      body: "::: tab Windows\n1. Open **Settings**\n2. Choose **Apps**\n:::\n::: tab macOS\n1. Open **System Settings**\n2. Choose **General**\n:::\n::: tab Linux\nRun `sudo apt install selfscribe`.\n:::",
    },
  ],
  },
  "spoiler": {
    description: [
    "::: details Summary … ::: folds a section under its summary line (the details element: it works everywhere, even without this plugin). Inline, ||the butler did it|| hides a spoiler until the reader clicks it or presses Enter.",
    "Spoilers are covered, not removed: the text is still in the document and prints in the clear.",
  ].join("\n\n"),
    examples: [
    { title: "Details", body: "::: details What does Selfscribe store?\nOnly your text files. Settings are text too, in preferences.self.\n:::" },
    { title: "Spoiler", body: "The murderer was ||the gardener, with the rake||. Did you guess?" },
  ],
  },
  "toc": {
    description: [
    "Write ```toc and ``` where the contents should go. It lists the headings with links to them and follows them as you write. levels: 2-3 chooses the levels (without it, a document with one level-1 title lists 2 and 3), numbered: yes numbers the entries 1, 1.1, 1.2, and title: none leaves the word Contents out.",
    "Web pages, PDF and EPUB keep the list and its links. Word gets a real contents field, which shows page numbers once Word updates it. Without the plugin the block shows its lines.",
  ].join("\n\n"),
    examples: [
    { title: "Contents", body: `# Harbour guide\n\n${fence("toc", "")}\n\n## Getting there\n\nThe ferry leaves every hour.\n\n## Where to eat\n\n### By the quay\n\nFish soup at noon.\n\n## Where to swim` },
    { title: "Numbered, two levels", body: `${fence("toc", "levels: 1-2\nnumbered: yes\ntitle: In this report")}\n\n# Summary\n\n# Results\n\n## Spring\n\n## Autumn\n\n# Next steps` },
  ],
  },
  "footnote": {
    description: [
    "Write [^key] where a note belongs and [^key]: the note on a line of its own, anywhere in the document (usually at the end, under a Footnotes heading). Notes are numbered in the order they are first referenced; the number links to the note, and the note links back.",
    "Footnotes are part of the engine and of the built-in Markdown rules, so every renderer draws them. This plugin adds a preview of the note when you hover or focus a reference. For other rulebooks, add: inline [^_] -> footref and line [^_]: _ -> footnote key=_1.",
  ].join("\n\n"),
    examples: [
    {
      title: "Notes",
      body: "Plain text outlives the apps that edit it.[^1] Selfscribe keeps the formatting rules next to the text.[^rules]\n\n## Footnotes\n\n[^1]: Early word processor files are hard to open today.\n[^rules]: In the rules block at the top of the file.",
    },
  ],
  },
  "citation": {
    description: [
    "Cite with [@key], [@key, p. 12] or [@a; see @b]. A bibliography: line names the references: a BibTeX file next to the document (bibliography: refs.bib) or a data block of records with key, author, title, year, journal, volume, issue, pages, publisher, doi and url fields. The list shows the works you cite (add all to list every one).",
    "Author-year citations by default, (Knuth 1984, p. 99); set cite-style numeric in the rules block for [1]. Citations and the list are drawn by the engine; this plugin adds a preview of the reference on hover and focus.",
  ].join("\n\n"),
    examples: [
    { title: "Author-year", body: `Literate programs are essays [@knuth1984, p. 99], an idea with a long history [@lovelace1843].\n\n${BIB_EXAMPLE}\n\n## References\n\nbibliography: refs` },
  ],
  },
  "sources": {
    description: [
    "Write each source on a line of its own in a ```sources block, a key in square brackets and then the reference as it should read: [smith2021] Smith, J. (2021). Street trees and summer heat. *Journal of Urban Ecology* 7(2). Cite it in the text as [@smith2021], or [@smith2021, p. 4] for a page, or [@lee2019; @smith2021] for two at once.",
    "Citations are numbered in the order you first make them, [1], [2], and each links to its source. The list shows only the sources you cite, in that order, each with a link back to where it is cited, so a source you stop citing leaves it. A key the list does not have is marked in the text and named under the list.",
    "style author-year in the block cites as (Smith 2021) and sorts the list by name, and style superscript raises the numbers. all lists the sources nobody cites as well. *Words between stars* are in italics, and web addresses and doi: numbers become links. Without the plugin a citation shows its key, and the list its lines.",
  ].join("\n\n"),
    examples: [
    { title: "A paper's sources", body: `Shaded pavement stays within 3 °C of the air [@smith2021, p. 4], while in sun it reaches 51 °C. Narrow streets cool most [@lee2019; @smith2021].\n\n## References\n\n${fence("sources", "[smith2021] Smith, J. (2021). Street trees and summer heat. *Journal of Urban Ecology* 7(2). https://doi.org/10.1093/jue/juab012\n[lee2019] Lee, K., & Park, S. (2019). Canyon streets at noon. *Urban Climate* 28, 100–112.\n[oke1982] Oke, T. R. (1982). The energetic basis of the urban heat island. *Quarterly Journal of the Royal Meteorological Society* 108.")}` },
    { title: "Author and year", body: `Programs can be read as essays [@knuth1984, p. 99], an idea older than computers [@lovelace1843].\n\n${fence("sources", "style author-year\n[knuth1984] Knuth, D. E. (1984). Literate programming. *The Computer Journal* 27(2), 97–111.\n[lovelace1843] Lovelace, A. (1843). Notes on the Analytical Engine. *Scientific Memoirs* 3.")}` },
  ],
  },
  "equation": {
    description: [
    "Open a display equation with $$ {#label} instead of $$, and it gets a number; [@eq:label] refers to it as (1) and links to it. Unlabelled numbered equations use $$ {#}. Numbers follow the order of the document.",
    "The numbers are the engine's, so every renderer shows them; the formula is typeset by the Math plugin. This plugin adds a preview of the equation on hover and focus.",
  ].join("\n\n"),
    examples: [
    {
      title: "Euler and Gauss",
      body: "Euler's identity [@eq:euler] links the five constants.\n\n$$ {#euler}\ne^{i\\pi} + 1 = 0\n$$\n\nGauss's sum [@eq:gauss] follows from pairing terms:\n\n$$ {#gauss}\n\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}\n$$",
    },
  ],
  },
  "numbered": {
    description: [
    "Wrap a picture in ::: figure {#triangle} A right-angled triangle … ::: and it becomes Figure 1, with its caption under it. [@fig:triangle] in the text reads Figure 1 and links to it, so the numbers stay right when you move things around. Tables (::: table, [@tbl:…]) put their caption above, and theorems (::: theorem, [@thm:…]) open with Theorem 1 run into their first line.",
    "Each kind counts on its own, in the order of the document. Any word is a kind: a rule with -> numbered kind=recipe numbers recipes, and name=Rezept shows them in another language. [@eq:…] refers to equations in the same way.",
  ].join("\n\n"),
    examples: [
    {
      title: "A figure, a table and a theorem",
      body: "The triangle in [@fig:triangle] has sides 3, 4 and 5, the first row of [@tbl:triples]. [@thm:pythagoras] says why they fit.\n\n::: figure {#triangle} A right-angled triangle\n![A right-angled triangle with sides 3, 4 and 5](data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='210' height='160'><polygon points='20,135 180,135 180,15' fill='lightblue' stroke='steelblue' stroke-width='3'/><text x='96' y='155' font-size='15' fill='steelblue'>4</text><text x='188' y='80' font-size='15' fill='steelblue'>3</text><text x='84' y='68' font-size='15' fill='steelblue'>5</text></svg>)\n:::\n\n::: table {#triples} Whole-number right triangles\n| a | b  | c  |\n| --- | --- | --- |\n| 3 | 4  | 5  |\n| 5 | 12 | 13 |\n| 8 | 15 | 17 |\n:::\n\n::: theorem {#pythagoras} Pythagoras\nIn a right-angled triangle, the square on the longest side is the sum of the squares on the other two: 3² + 4² = 5².\n:::",
    },
  ],
  },
  "glossary": {
    description: [
    "*[HTML]: HyperText Markup Language defines a term. Wherever HTML appears as a word in the text (not in code or links), it is marked as an abbreviation with its meaning, shown on hover. With the glossary rule the definitions also show as a glossary list where you write them; use the abbreviation target instead to keep them hidden, as Markdown Extra does.",
    "Terms are marked by the engine, so every renderer shows them.",
  ].join("\n\n"),
    examples: [
    { title: "Glossary", body: "The WAI-ARIA roles make HTML widgets accessible.\n\n## Glossary\n\n*[HTML]: HyperText Markup Language\n*[WAI-ARIA]: Web Accessibility Initiative, Accessible Rich Internet Applications" },
  ],
  },
  "progress": {
    description: [
    "progress: Launch checklist draws a bar for the task list items (- [ ] and - [x]) of the section it is in: from the heading above it to the next heading of the same level, or the whole document when it comes before any heading. Tick a task and the bar moves.",
    "The count is the engine's, so the bar is right in every view and every renderer.",
  ].join("\n\n"),
    examples: [
    { title: "Checklist", body: "## Launch\n\nprogress: Launch checklist\n\n- [x] Write the announcement\n- [x] Record the demo\n- [ ] Update the website\n- [ ] Tell the newsletter" },
  ],
  },
  "timeline": {
    description: [
    "One milestone per line: a date, a title and optional details separated by |. Mark a milestone [x] done, [>] current or [ ] planned. A title: line at the top names the timeline, and layout: alternate places the milestones on both sides of the line on wide pages.",
  ].join("\n\n"),
    examples: [
    {
      title: "Project milestones",
      body: fence("timeline", "title: The new village hall\n[x] 2025-06 | Planning approved | After two rounds of drawings\n[x] 2026-03 | Walls and roof | Weathertight before the spring rain\n[>] 2026-09 | Fitting out | Kitchen, stage and lighting\n[ ] 2027-04 | Opening | A dance on the first Saturday"),
    },
    {
      title: "A life in dates",
      body: fence("timeline", "layout: alternate\n1815-12-10 | Born in London | Daughter of Lord Byron\n1833 | Meets Charles Babbage\n1843 | Publishes the Notes | The first published program\n1852-11-27 | Dies in London"),
    },
  ],
  },
  "events": {
    description: [
    "One event per line: a date (2026-09-14), an optional time or time range, the title, and @ place. A range of days is 2026-10-02..2026-10-04. The agenda groups events by month, dims past ones and marks what is next, from the reader's own date; view: month draws month grids instead.",
    "For records you also sort and filter, use a data view as calendar; this plugin is for quick lists of dates in running text.",
  ].join("\n\n"),
    examples: [
    {
      title: "Agenda",
      body: fence("events", "title: Autumn at the studio\n2026-09-14 10:00-11:30 Kick-off @ Room 2\n2026-09-18 Design review\n2026-09-30 18:30 Launch party @ Rooftop\n2026-10-02..2026-10-04 Team retreat @ Lake house"),
    },
    { title: "Month view", body: fence("events", "view: month\n2026-09-03 Dentist\n2026-09-14 Kick-off\n2026-09-21..2026-09-23 Conference @ Lisbon\n2026-09-30 Launch") },
  ],
  },
  "chess": {
    description: [
    "Paste a position in FEN (one line) or a game in PGN, headers included, into a ```chess block. A game shows its moves: click one, or use the buttons and the arrow keys, to replay it; the last move is highlighted. [Orientation \"black\"] or a first line flip: yes shows the board from Black's side.",
    "Pieces are drawn as text, in your theme's board colours or a classic green, brown or blue board. Comments in braces are shown under their move; variations are left out.",
  ].join("\n\n"),
    examples: [
    {
      title: "The Opera Game",
      body: fence(
        "chess",
        '[Event "Paris Opera"]\n[Date "1858.??.??"]\n[White "Paul Morphy"]\n[Black "Duke Karl / Count Isouard"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7\n8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8\n13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# {A famous finish.} 1-0',
      ),
    },
    { title: "A position", body: fence("chess", "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4") },
  ],
  },
  "cards": {
    description: [
    "Write cards as a rank and a suit (As, Kd, 10h, 7c, or with ♠ ♥ ♦ ♣); ?? is a card face down. hand NAME: lines give each player's cards (a | adds a note), board: the community cards with | between the flop, the turn and the river, and title: and pot: say what the hand is. Any other line is a note.",
    "With a board the table is a hold'em hand: step through pre-flop, flop, turn and river with the buttons or the arrow keys, each hand's best five cards are named, and at the river the winner is marked. game: poker scores five-card hands, game: blackjack counts totals (soft aces, busts and the dealer), game: none just shows the cards.",
  ].join("\n\n"),
    examples: [
    {
      title: "A hold'em hand",
      body: fence("cards", "title: Cooler on the river\npot: 4,800\nboard: Ah Kd 7s | 7c | Kh\nhand Ana: As Ad | slow-played\nhand Bo: Ks Kc\nhand Cy: 7h 7d | flopped a set"),
    },
    { title: "Poker hands", body: fence("poker", "game: poker\nhand Royal flush: Ah Kh Qh Jh 10h\nhand Full house: 3c 3d 3s 9h 9d\nhand Two pair: Qs Qd 4c 4h 8s") },
    { title: "Blackjack", body: fence("cards", "game: blackjack\ndealer: Kh 6c 5d\nhand You: As 7d | stood on soft 18\nhand Sam: 9c 4h 10s") },
    { title: "Just cards", body: fence("cards", "title: A royal flush in spades\nAs Ks Qs Js 10s") },
  ],
  },
  "layout": {
    description: [
    "Draw the grid with file names: each line is a row and | separates its cells, so intro.self | notes.self puts two documents side by side. Write the same name in neighbouring cells to make it span them (it must make a rectangle), and . for an empty cell. notes.self#Todo shows only the section under that heading.",
    "Lines before the grid set it up: columns 2fr 1fr (plain numbers are shares, so columns 2 1 is the same; columns 3 is three equal columns), rows auto 1fr, gap 24 (or narrow, wide, none), height 80vh (or screen; cells then scroll), look cards, plain or split, and title Some words. Every cell shows its document's title and an Open button, and keeps that document's own rules and colours. On a narrow screen the cells stack in reading order. Layouts work in a folder or a workbook, where the other documents are.",
  ].join("\n\n"),
    examples: [
    { title: "Two documents side by side", body: fence("grid", "draft.self | notes.self"), files: { "draft.self": LAYOUT_SAMPLES.draft, "notes.self": LAYOUT_SAMPLES.notes } },
    {
      title: "A dashboard",
      body: fence("grid", "title Monday\ncolumns 2fr 1fr\nheight 80vh\nplan.self           | todo.self\nplan.self           | budget.self#Totals\nmeeting-notes.self  | budget.self#Totals"),
      files: { "plan.self": LAYOUT_SAMPLES.plan, "todo.self": LAYOUT_SAMPLES.todo, "budget.self": LAYOUT_SAMPLES.budget, "meeting-notes.self": LAYOUT_SAMPLES.meeting },
    },
    { title: "Split view", body: fence("split", "look split\nheight screen\nchapter-1.self | chapter-1-notes.self"), files: { "chapter-1.self": LAYOUT_SAMPLES.chapter, "chapter-1-notes.self": LAYOUT_SAMPLES.chapterNotes } },
    {
      title: "Three columns, one wide row",
      body: fence("grid", "columns 3\ngap wide\nmission.self | mission.self | mission.self\nteam.self    | roadmap.self | faq.self"),
      files: { "mission.self": LAYOUT_SAMPLES.mission, "team.self": LAYOUT_SAMPLES.team, "roadmap.self": LAYOUT_SAMPLES.roadmap, "faq.self": LAYOUT_SAMPLES.faq },
    },
  ],
  },
  "style": {
    description: [
    "Write CSS in a ```style block and it styles this document only: h1 { color: teal } colours its headings, blockquote { border-left-color: gold } its quotes, and .self-doc { --doc-link: teal } sets one of the page colours every built-in style uses (--doc-bg, --doc-fg, --doc-heading, --doc-link, --doc-quote-bar, --doc-code-bg and more).",
    "Rules stay inside the document, so the editor and other documents are not touched. As in a rule's { } block, what could fetch or escape (url(), @import, @font-face, backslash escapes) is left out and counted on the label. The block shows as a small label while writing and disappears when reading; exports keep the style. For every document of a folder or workbook, put the same CSS in selfscribe.css at its root. The style builder (Format › Custom style…) writes this block for you, with presets, colour pickers and a live preview.",
  ].join("\n\n"),
    examples: [
    { title: "Teal headings and links", body: "# A teal page\n\nWith a [link](https://example.com) and a quote.\n\n> Quiet words.\n\n" + fence("style", ".self-doc { --doc-heading: #0f766e; --doc-link: #0f766e; --doc-quote-bar: #14b8a6 }\nh1 { letter-spacing: -0.02em }") },
    { title: "Editorial", body: "# The long read\n\nA first paragraph that sets the scene.\n\n" + fence("style", "h1 { font-family: Georgia, serif; font-size: 2.6em; font-weight: 400 }\np:first-of-type::first-letter { float: left; font-size: 3.2em; line-height: 0.9; padding-right: 0.08em }") },
  ],
  },
  "flashcards": {
    description: [
    "One card per line: the question, then :: (or a | between spaces) and the answer. A line starting with # names the deck. The deck shows how many cards are due today and how many you have learned. Click a card or press Space to flip it, then grade it Again, Hard, Good or Easy (or press 1 to 4).",
    "The grade writes the card's next date at the end of its line, as one undo step: Portugal :: Lisbon  ~ 2026-10-04 6d is due on 4 October, six days after its last review. A card without ~ is new, and ten new cards come in a day (new: 5 in the block, or the setting, changes that). The spacing is SM-2, as in Anki.",
    "Practise all goes through every card without writing anything, with the missed ones again at the end of a round. Where a document is read-only, the deck is that practice deck, and the file prints as a list of questions and answers.",
  ].join("\n\n"),
    examples: [
    { title: "Capitals", body: fence("flashcards", "# European capitals\nPortugal :: Lisbon  ~ 2026-10-04 6d\nNorway :: Oslo  ~ 2026-09-30 3d\nHungary :: Budapest\nLatvia :: Riga") },
    { title: "Words, five new a day", body: fence("flashcards", "# Portuguese, week 1\nnew: 5\nobrigado | thank you\npor favor | please\nbom dia | good morning") },
  ],
  },
  "timer": {
    description: [
    "Each line is a phase: a name and a duration in either order (Focus 25m, 10m Tea, Stretch 1:30, 1h30m). repeat N repeats the phases above it; lines after it (or starting with then) come once at the end, and the last round's rest gives way to them. # Title names it; sound off keeps it quiet. An empty block is a pomodoro: 25 minutes of focus and 5 of rest, four times, then a long break.",
    "Start, Pause, Skip and Reset (Space starts and pauses a focused timer); the time is kept by the clock, so a hidden tab keeps counting. Nothing is written back, and other renderers show the phases as text.",
  ].join("\n\n"),
    examples: [
    { title: "A pomodoro", body: fence("pomodoro", "") },
    { title: "Tea and stretches", body: fence("timer", "# Morning\nKettle 4m\nStretch 1:30\nrepeat 2\nthen Tea 3m") },
  ],
  },
  "lint": {
    description: [
    "Each line is a check: words AND OR NOT (any case), exact Shall Must (as written), ending ing, starting un, adverbs (-ly), long 30 (sentences over 30 words), passive (a guess: was, were, been … and a past participle) and repeats (the the). as LABEL names a check; a last word underline, highlight or colour says how its hits are drawn. # Title names the card. An empty block runs a sensible set.",
    "The card lists every check with a count: click the count to go from one hit to the next, and the box to show or hide that check. Hits are marked in the rendered page, never in the text, and code, other plugins and form fields are left alone. Nothing is written back; other renderers show the list of checks.",
  ].join("\n\n"),
    examples: [
    { title: "The default set", body: fence("lint", "") + "\n\nIf the dough is rising AND the oven is heating, we were told that opening the door was really quite risky, and the the head baker agreed." },
    { title: "Contract words", body: fence("lint", "# Contract words\nexact SHALL MUST MAY as Obligations colour\nwords AND OR NOT UNLESS as Conditions\nlong 25") + "\n\nThe tenant SHALL pay rent monthly AND MUST NOT sublet UNLESS the landlord agrees in writing." },
  ],
  },
  "media": {
    description: [
    "media: clips/demo.mp4 | A short demo plays a file next to the document in a folder or workbook (audio: and video: lines work too). The file is read from the project on your machine; nothing is uploaded or fetched. An https: link works as well, and loads only when you press play.",
    "Drop or paste an audio or video file into a project document to copy it next to the document and insert the line.",
  ].join("\n\n"),
    examples: [
    { title: "A video in the project", body: "video: media/demo.mp4 | The editor in two minutes" },
    { title: "Audio", body: "audio: media/interview.mp3 | Interview, part 1" },
  ],
  },
  "emoji": {
    description: [
    "With an inline :_: -> emoji rule, :rocket: becomes 🚀 (about 150 common GitHub names, drawn by the engine). The editor's emoji picker (the toolbar, the palette's Insert emoji, /emoji, or Alt-;) searches by name and inserts the character, or the :name: when the document has the rule.",
  ].join("\n\n"),
    examples: [{ title: "Short names", body: "Shipped it :rocket: :tada: Thanks, everyone :heart:" }],
  },
  "mindmap": {
    description: [
    "Write one idea per line and indent a line to make it a branch of the one above; list bullets are fine. The first line is the middle of the map. With several lines at the left edge, a # Title line names the map that joins them.",
    "Click a node, or press Enter on it, to fold or unfold its branch; a folded node shows how many ideas it hides. The arrow keys move between nodes. Folding changes only the view, never the text, so the list prints and reads as a list anywhere.",
  ].join("\n\n"),
    examples: [
    { title: "Planning a trip", body: fence("mindmap", "Lisbon in May\n  Travel\n    Flights\n    Train from the airport\n  Stay\n    Alfama flat\n  See\n    Belém tower\n    Tram 28\n    Sintra day trip") },
    { title: "Several branches", body: fence("mindmap", "# The school summer fair\n- Music\n  - Brass band\n  - Choir\n- Food\n  - Cake stall\n  - Barbecue\n- Games\n  - Tug of war\n  - Egg and spoon race") },
  ],
  },
  "flow": {
    description: [
    'Write one node per line (node api "API" :service) and join nodes with link api -> db "SQL". The diagram lays itself out in layers, top to bottom, and the links find their way round the boxes. Write set direction=LR to run it left to right.',
    "Name a node's shape after a colon, as in :database, :decision, :start, :person, :cloud, :note or :table. A table's rows are the indented lines under it. Each kind takes a colour from your theme: starts and ends green, decisions orange, data teal, people purple. Write color=red on a node to choose, or set colors=plain for one colour throughout. Put nodes in a box with group backend \"Backend\" { api db }, or in a band across the flow with lane. Links are ->, <-, <->, -- or => for a heavy one, with route=ortho, straight or curved, dash=dashed, and color=green for a theme colour.",
    "Give a node at X,Y to place it yourself; the nodes without one are laid out below them. Hover over a node, or tab to it and use the arrow keys, to light its links. Nothing is written back, and without the plugin the lines still read as a list of what connects to what.",
    "To make a link move, write moving at the end of it: dots travel along it the way it points. moving=slow and moving=fast change the pace, and set moving=on moves every link. a -> b -> c joins several nodes in one line. To show a diagram in stages, add step lines such as step \"The browser asks\": web api. A bar under the diagram then steps through them, and a node no step names is there from the start. Printed and exported copies show everything, and nothing moves for readers who turn motion off.",
    'To let a reader follow a way through the diagram, write a path: path incoming "For this machine": door hall kitchen color=green names the boxes it passes, in order. Each path is a button under the diagram. Press one and its boxes and links light up in its colour, everything else dims, and a packet travels it from box to box, resting a moment on each; press it again for the whole diagram. speed=slow or speed=fast sets the pace. A step can show a path too (step "The order arrives" path=incoming), and then the steps bar drives them. set path=incoming shows one from the start, and in a printed copy. While a path is shown, the arrows beside its button walk it a hop at a time: next and back move the packet from box to box and say which stop it is on, the arrow keys do the same, and play lets it go round again.',
    "For a circuit, give nodes the shapes :battery, :resistor, :lamp, :switch (open), :switch-closed, :led, :diode, :capacitor, :motor, :ground or :junction. They are drawn as schematic symbols and joined by plain wires. A single loop is drawn as a rectangle. Current only moves round a loop that is closed, and a lamp on it lights up. Click a switch to flip it, or hold down a :button, and the current and the lamps follow at once. The text stays as you wrote it.",
    'To draw a shape of your own, make a type: type valve draw="M4 10 L96 90 L96 10 L4 90 Z" size 54x38 color=teal, then node inlet "Inlet" :valve for each one. draw= is the outline as SVG path letters in a box 100 wide and 100 tall, stretched to the node\'s size; icon="🔔" is one sign instead. The words sit under the shape (label=inside puts them on it). motion=spin, pulse, blink or float makes a type or a single node move, and a state line can change it (fan motion=none), so a fan turns while the plant runs and falls still when it stops. Nothing moves on paper or for readers who turn motion off.',
    "To edit a diagram by hand, hover over it and press Edit, or double-click an empty part of it. Drag a box to move it, drag from the dot on a box's side to another box to join them, double-click a box or a link to change its words, and press Delete to take things away. The toolbar adds shapes and circuit parts, undoes, tidies and zooms, and a row under the toolbar changes the shape, colour, arrow heads and more of what you selected. Every change is written into the block's text as a short line you can read, so the text is still what is saved. Press Done or Escape to finish.",
    "For more room, press Full editor: the same editor fills the page area, with a library of shapes and parts on the left and an outline of everything, the views and the steps on the right. A .flow file opens straight in it. Select several boxes to line them up or put them in a group, drag a corner to resize, and press ? for the keys.",
    "To keep boxes lined up while you edit, write a keep line: keep web api db in-a-row gap=60, keep a b in-a-column, keep a left-of b, keep a above b, keep a b same-size (or same-width, same-height) or keep a centred-on b. The first name stays and the others follow it, and a name can be a box, a group or a placement. In the editor, dragging a box takes the boxes a rule ties to it along, and …and keep it next to the line-up buttons writes the rule for you. The rules of a selected box are listed under the toolbar, each with a × to take it away.",
    "To show one diagram in several places, give it a name on its first line, diagram booking \"Booking\", and save windows onto it as views: view front \"Front\" at 0,0 size 300x120, or press Add view. Another block then shows a view with one line, from booking view front, or from orders.flow view checkout for a diagram in its own file. Write set hidden=on in a diagram that should only be seen through its views. To move a diagram out of a document, put the caret in it and run Save this diagram as a file of its own: it becomes NAME.flow beside the document and the block shows it with from NAME.flow. Bring this diagram into the document does the reverse.",
    "To draw a part once and place it many times, write it as a block: block pump \"Pump {n}\" n=1 { … } holding ordinary lines, then use pump as p1 at 0,0 n=2 for each place. {n} is filled from the use line. Links go to a placement (tank -> p1) or into it (tank -> p1.motor). import parts.flow brings in another file's blocks. In the editor, Make a block turns a selection into one, and double-clicking a placement edits its block for every placement.",
    "A state is the same drawing with a few things different: state night { lamp color=yellow, door at 120,40, guard hidden, sw closed, sign \"Closed\" }, one thing a line. A line written as a link changes the links between those two boxes, either way round: door -> hall color=red dashed moving, hall -> yard hidden, or still to stop one that moves, and \"words\" to change what it says. Show it with set state=night, with state=night on a view or a step, or by giving it the name of a machine state. The boxes glide from one state to the next. In the full editor, click a state in the States list to edit it, and your changes go into that state.",
    "To make a state machine a reader can run, write set start=idle. Each node is a state and each link's text is an event. The current state is lit, and the events that leave it are buttons under the diagram. Click one to move along its link, and Reset to go back. A trail shows the states passed through.",
    'To drive a packet over a detailed drawing instead, with its groups and tables as they are, add move lines to set start=: move "accepted": filter app names an event and the boxes the packet passes, from the stop it leaves to the stop it reaches. The events that leave the stop the packet is on are the buttons; press one and the packet travels the links between, lighting each box it passes, and the stop it reaches is lit. The trail names each stop with its group, such as INPUT filter. Boxes no move starts or ends at are only passed on the way.',
    "Long words on a link wrap onto up to three lines and are cut short after that; hover over the link to read them all. Boxes you place so close together that a link cannot find its way between them get a straight line, and the problem under the diagram says which two to move apart.",
    "To have a diagram remember what the reader clicked, write set keep=panel and add a data block called panel whose first line is name, value. Each switch, the machine's state and the step shown are kept as rows such as kettle.state, boiled, so the diagram is as it was left when the document opens again, and every showing of it agrees. A named diagram puts its name in front of each row, so several diagrams can share one block. Show the block with view: panel as table to see the rows, and an automation hears each click as a changed record. When the block is missing, the diagram shows the three lines to add and a Create it button. In the editor, Forget takes the diagram's rows away.",
  ].join("\n\n"),
    examples: [
    {
      title: "A small web service",
      body: fence(
        "flow",
        'set direction=LR\nnode web "Browser" :person\ngroup backend "Backend" {\n  node api "API" :service\n  node jobs "Job queue" :cloud\n  node db "Orders" :database\n}\nlink web -> api "HTTPS"\nlink api -> db "SQL"\nlink api -> jobs dash=dashed\nlink jobs -> db',
      ),
    },
    {
      title: "A decision",
      body: fence(
        "flow",
        'node start "Kettle on" :start\nnode full "Enough water?" :decision\nnode fill "Fill it"\nnode boil "Boil"\nnode done "Tea" :end\nlink start -> full\nlink full -> boil "yes"\nlink full -> fill "no"\nlink fill -> boil\nlink boil -> done',
      ),
    },
    {
      title: "Swimlanes",
      body: fence(
        "flow",
        'set direction=LR\nlane guest "Guest" {\n  node book "Books a table" :start\n  node eat "Eats"\n}\nlane host "Host" {\n  node check "Table free?" :decision\n  node seat "Seats them"\n}\nlink book -> check\nlink check -> seat "yes"\nlink seat -> eat\nlink check -> book "no, try later" dash=dashed',
      ),
    },
    {
      title: "Links that move",
      body: fence("flow", 'set direction=LR\nnode phone "Phone" :person\nnode api "Booking service" :service\nnode db "Sailings" :database\nphone -> api -> db moving'),
    },
    {
      title: "In steps",
      body: fence(
        "flow",
        'set direction=LR\nnode web "Browser" :person\nnode api "API" :service\nnode db "Orders" :database\nweb -> api "asks" moving\napi -> db "reads"\nstep "The browser asks": web api\nstep "The API reads the orders": db',
      ),
    },
    {
      title: "Paths to follow",
      body: fence(
        "flow",
        'set direction=LR\nnode door "Front door" :start\nnode hall "Hall"\nnode kitchen "Kitchen"\nnode study "Study"\nnode garden "Garden" :end\ndoor -> hall\nhall -> kitchen\nhall -> study\nkitchen -> garden\npath cook "To the kitchen": door hall kitchen color=green\npath out "Out to the garden": door hall kitchen garden color=orange\npath work "To the study": door hall study color=purple',
      ),
    },
    {
      title: "Shapes of your own",
      body: fence(
        "flow",
        'set direction=LR\ntype valve draw="M4 10 L96 90 L96 10 L4 90 Z" size 54x38 color=teal\ntype fan draw="M50 50 C30 30 30 4 50 4 C62 4 62 30 50 50 Z M50 50 C70 30 96 30 96 50 C96 62 70 62 50 50 Z M50 50 C70 70 70 96 50 96 C38 96 38 70 50 50 Z M50 50 C30 70 4 70 4 50 C4 38 30 38 50 50 Z" size 58x58 motion=spin\ntype bell icon="🔔" size 44x44\nnode inlet "Inlet" :valve\nnode fan "Fan" :fan\nnode alarm "Alarm" :bell\ninlet -> fan moving\nstate stopped {\n  fan motion=none color=grey\n  inlet color=red\n  alarm motion=pulse\n}\nstep "Running"\nstep "Stopped" state=stopped',
      ),
    },
    {
      title: "A circuit",
      body: fence("flow", 'node cell "9 V" :battery\nnode sw :switch-closed\nnode bulb "Lamp" :lamp\ncell -> sw -> bulb -> cell moving'),
    },
    {
      title: "Switches to flip",
      body: fence("flow", 'node cell "6 V" :battery\nnode door "Door shut" :switch\nnode key "Key turned" :switch\nnode bulb "Lamp" :lamp\ncell -> door -> key -> bulb -> cell moving'),
    },
    {
      title: "Views of one diagram",
      body: [
        fence("flow", 'diagram trip "A trip"\nset direction=LR\nnode home "Home" at 0,0\nnode quay "Quay" at 160,0\nnode isle "Island" at 320,0\nhome -> quay -> isle moving\nview first "To the quay" at -10,-10 size 270x70'),
        fence("flow", "from trip view first"),
      ].join("\n\n"),
    },
    {
      title: "A state machine",
      body: fence(
        "flow",
        'set start=idle\nnode idle "Cold" :start\nnode heating "Heating"\nnode ready "Boiled" :end\nidle -> heating "switch on"\nheating -> ready "boils"\nheating -> idle "switch off"\nready -> idle "pour"',
      ),
    },
    {
      title: "A packet you drive over a map",
      body: fence(
        "flow",
        'set direction=LR\nset start=gate\nnode gate "Gate" :start\ngroup house "House" {\n  node door "Door"\n  node hall "Hall"\n  node kitchen "Kitchen"\n}\nnode garden "Garden" :end\ngate -> door -> hall -> kitchen -> garden\nhall -> garden "side door"\nmove "comes in": gate door hall\nmove "makes tea": hall kitchen\nmove "goes out the back": kitchen garden\nmove "goes out the side": hall garden',
      ),
    },
  ],
  },
  "tikz": {
    description: [
    "Write TikZ commands such as \\draw, \\node and \\fill, each ending in ;, and the picture is drawn in the page. You can paste a whole \\begin{tikzpicture} … \\end{tikzpicture}, or even a full LaTeX document; only the picture is drawn. Lengths in cm, mm and pt are kept, and a wide picture shrinks to fit the column.",
    "Nodes, lines, arrows, rectangles, circles, arcs, grids, plots, named anchors, |- and -| corners, bends, relative ++ coordinates, polar coordinates, scopes, \\tikzset styles and xcolor mixes such as blue!80!black all work. Commands this renderer does not draw, such as \\foreach and \\matrix, are left out and named in a note under the picture.",
    "Black and white follow your theme, so a picture stays readable on a dark page. Choose a Theme to draw with one of NuaLatex's diagram colours instead, or tex for black on white as TeX prints it. For real TeX output, use the LaTeX plugin.",
  ].join("\n\n"),
    examples: [
    {
      title: "Boxes and arrows",
      body: fence(
        "tikz",
        "\\begin{tikzpicture}[box/.style={draw, rounded corners, fill=blue!10, minimum height=8mm}, node distance=2cm]\n  \\node[box] (quay) {Harbour};\n  \\node[box, right=of quay] (ferry) {Ferry};\n  \\node[box, right=of ferry] (island) {Island};\n  \\node[box, below=of ferry, fill=orange!15] (cafe) {Café};\n  \\draw[->, thick] (quay) -- node[above] {8:10} (ferry);\n  \\draw[->, thick] (ferry) -- node[above] {40 min} (island);\n  \\draw[->] (ferry) -- (cafe);\n  \\draw[->, dashed] (cafe) -| node[near start, below] {walk back} (quay);\n\\end{tikzpicture}",
      ),
    },
    {
      title: "A coloured triangle",
      body: fence(
        "tikz",
        "\\begin{tikzpicture}[scale=1.2]\n  \\coordinate (A) at (0,0);\n  \\coordinate (B) at (4,0);\n  \\coordinate (C) at (1,3);\n  \\filldraw[fill=blue!15, draw=blue!70!black, thick] (A) -- (B) -- (C) -- cycle;\n  \\draw[red, dashed] (C) -- (1,0) node[below] {$h$};\n  \\draw[orange, thick] (0.6,0) arc (0:71.6:0.6);\n  \\node at (0.55,0.35) {$\\alpha$};\n  \\fill[blue!70!black] (A) circle (2pt) node[below left] {$A$};\n  \\fill[blue!70!black] (B) circle (2pt) node[below right] {$B$};\n  \\fill[blue!70!black] (C) circle (2pt) node[above] {$C$};\n\\end{tikzpicture}",
      ),
    },
    {
      title: "A plot with axes",
      body: fence(
        "tikz",
        "\\begin{tikzpicture}\n  \\draw[very thin, gray!40] (0,-1) grid (6,1);\n  \\draw[->] (-0.3,0) -- (6.6,0) node[right] {$x$};\n  \\draw[->] (0,-1.4) -- (0,1.5) node[above] {$y$};\n  \\draw[thick, blue, domain=0:6.28, samples=60, smooth] plot (\\x, {sin(\\x r)});\n  \\draw[thick, red, dashed, domain=0:6.28, samples=60, smooth] plot (\\x, {cos(\\x r)});\n  \\node[blue, above right] at (1.6,1) {$\\sin x$};\n  \\node[red, below] at (3.14,-1) {$\\cos x$};\n\\end{tikzpicture}",
      ),
    },
  ],
  },
  "spark": {
    description: [
    "Put numbers between ~[ and ]~, with spaces or commas between them, and they become a small line as tall as the text, with dots on the lowest and highest values. Start with bar: for bars instead: ~[bar: 4 7 3 9]~.",
    "Hover over it, or tab to it and use the arrow keys, to read the values one by one. Without the plugin the numbers stay in the sentence.",
  ].join("\n\n"),
    examples: [
    { title: "In a sentence", body: "Visitors this week ~[120 135 128 160 190 240 210]~, with the weekend busiest." },
    { title: "Bars", body: "Rain by month ~[bar: 80 62 55 40 31 12 6 9 28 71 95 102]~ in millimetres." },
  ],
  },
  "heatmap": {
    description: [
    "Write one date per line, with a number after it when a day counts more than once (2026-09-14 3). A date alone counts 1, and a date written twice adds up. A # Title line names the calendar. The grid covers the weeks from the first date to the last, up to a year.",
    "Hover over a day, or tab to the calendar and use the arrow keys, to see its date and value. The lines stay a plain log, and nothing is written back.",
  ].join("\n\n"),
    examples: [
    { title: "Days I ran", body: fence("heatmap", "# Running, kilometres\n2026-08-03 5\n2026-08-05 8\n2026-08-08 12\n2026-08-12 5\n2026-08-15 21\n2026-08-19 6\n2026-08-22 10\n2026-08-26 5\n2026-08-29 15\n2026-09-02 8\n2026-09-05 12") },
    { title: "Just dates", body: fence("heatmap", "# Swims\n2026-09-01\n2026-09-02\n2026-09-02\n2026-09-06\n2026-09-09\n2026-09-13\n2026-09-13\n2026-09-13") },
  ],
  },
  "trail": {
    description: [
    "Write what happens one step a line, and the steps are joined down a line with a dot each, in the flow of your text and no wider than it needs to be. Indent a line to put it on a branch of the step above it; yes: or no: at its start names the branch. A step that ends in a question mark is drawn as a decision.",
    "Everything after a bar ( | ) is a side column: who does it, a time, a note. The columns line up across the steps, each only as wide as its widest entry, in small quiet type. Leave one empty to skip it.",
    "Start a step with [x], [>], [ ] or [!] to mark it done, the one happening now, still to do, or failed. Any other sign in the brackets is drawn on the line in place of the dot ([🚀] Launch), and a number makes a numbered step ([1], [2]).",
    "For messages between parties, make the first line lanes: Customer, Shop, Bank and write each message as Customer -> Shop: what is sent. An arrow is drawn between the two lanes; --> draws a reply as a dashed one. The side columns work the same way.",
    "A line that says across (or horizontal) before the first step lays the steps from left to right, on as many rows as they need. Signs and marks are drawn the same way. A branch is listed under the step it hangs from, and the side columns become small lines under each step, so they no longer line up in columns. On a narrow page or a phone the steps go back down the page. Messages between lanes are always drawn down the page.",
    "Click a step, or tab to it and press Enter or Space, to tick it done. The tick is yours and lasts while the page is open: it is never written into the document, and on paper only the marks in the text show.",
    "Without the plugin the block is its own text, which already reads as an indented list.",
  ].join("\n\n"),
    examples: [
    { title: "An online order, step by step", body: fence("trail", "Basket checked out | customer\nCard accepted? | card issuer\n  yes: Order number sent by email | shop\n  no: Ask for another card\nPacked at the warehouse | | same day\nHanded to the courier | warehouse team | ≤4h\nLeft at the door | courier | 1 day") },
    { title: "Messages between parties", body: fence("trail", "lanes: Customer, Shop, Bank\nCustomer -> Shop: Pay £42.50 | card number and address\nShop -> Bank: Take £42.50? | card and amount\nBank --> Shop: approved | within 3 seconds\nShop --> Customer: order confirmed | email with the order number") },
    { title: "A checklist with where it stands", body: fence("trail", "[x] Order placed | 09:12\n[x] Paid | 09:13\n[>] Packed | warehouse 2\n[ ] Sent\n[ ] Delivered") },
    { title: "Branches inside branches", body: fence("trail", "Request arrives\nSigned in?\n  no: Send to sign-in\n  yes: Allowed to see it?\n    no: Show 'not yours'\n    yes: Load the page\nLog the visit") },
    { title: "A delivery, across the page", body: fence("trail", "across\n[x] Order placed | 09:12\n[x] Paid | 09:13\nIn stock? | warehouse\n  yes: Packed the same day\n  no: Ordered from the maker | 3 days\n[>] With the courier | ≤4h\n[ ] Delivered") },
  ],
  },
  "anatomy": {
    description: [
    "Write the thing on the first line: a command, a web address, a formula, a date format, a sentence. Under it, name its parts, one a line, as part: name | note. Each part is underlined in its own colour where it stands in the line, and its name and note sit below, joined to it by a line. The labels step down from right to left so no line crosses another.",
    "A part is found as you wrote it, the next place it occurs, so a part that occurs twice is named in order. Put a part in `backticks` when it holds a colon and a space. Parts you do not name stay plain. A # Title line first is a caption.",
    "To take several lines apart together, such as a short piece of code or a long command, write them all and end them with a line of three dashes: ---. Every line above it is the thing, kept as it is indented, and the parts below it are found through those lines in the same way, in order. Each line's labels sit under that line, and the lines below move down to make room. Put a title first when the code itself starts with #.",
    "Point at a part or its label, or tab to it, to light the pair. Without the plugin the block is its own text: the line, then what each part of it is.",
  ].join("\n\n"),
    examples: [
    { title: "A web address", body: fence("anatomy", "https://shop.example.com:8443/orders/42?expand=items\nhttps: scheme | how to talk to it\nshop.example.com: host | which machine\n8443: port | which door on it\n/orders/42: path | which thing\nexpand=items: query | how you want it") },
    { title: "A command", body: fence("anatomy", "# Copy a folder to another machine\nrsync -avz --delete site/ deploy@web1:/var/www/\nrsync: the program\n-avz: flags | keep everything, say what happens, compress\n--delete: flag | remove what is gone from the source\nsite/: from | the trailing slash means its contents\ndeploy@web1: who and where\n/var/www/: to") },
    { title: "A timetable line", body: fence("anatomy", "30 6 * * 1-5\n30: minute\n6: hour | 06:30\n*: day of the month | any\n*: month | any\n1-5: weekday | Monday to Friday") },
    { title: "A few lines of code", body: fence("anatomy", "# Adding up a basket\ntotal = 0\nfor item in basket:\n    total += item.price\n---\ntotal: a name | starts at nothing\nfor: a loop | once for each thing in the basket\nitem: each thing in turn\n+=: add to it | total = total + item.price\nitem.price: what it costs") },
  ],
  },
  "layers": {
    description: [
    "Write one layer a line, from the top: Name | what, lives, in it | a note. The layers are drawn as bands stacked on each other, each in its own colour, with the things in a layer as small tags and the note at the end. The columns line up across the bands.",
    "Put > before a name to light that layer. A line that says pyramid draws the stack narrowing to its top, for a hierarchy or a testing pyramid. A # Title line first is a caption.",
    "A line that is a name and a colon alone, such as Laptop:, starts a stack of its own, drawn beside the one before with their bottoms level. A layer has the colour of the layer of the same name in the other stacks.",
    "A line such as path Request: Application > Transport > Link draws a journey through the layers it names, as a line beside the stack with an arrowhead at each layer and the name in a key below. With stacks side by side, the path goes down the first and crosses to the next where it turns upward, or where it names the same layer twice (Link > Link), then goes up that one. It starts in the first stack, or in the stack named before its first layer (path Reply: Server Application > ...), and crosses away from it. A second path is drawn dashed in another colour. A layer the path cannot find is said in words under the drawing.",
    "Without the plugin the block is its own text, which already reads as a list from the top.",
  ].join("\n\n"),
    examples: [
    { title: "How a page reaches you", body: fence("layers", "Application | HTTP, DNS, TLS | what programs say to each other\nTransport | TCP, UDP | getting it there whole\n> Internet | IP | finding the machine\nLink | Ethernet, Wi-Fi | the next hop") },
    { title: "A pyramid", body: fence("layers", "# What to test, and how much\npyramid\nBy hand | a few journeys\nEnd to end | the paths that earn money\nBetween parts | every seam\nUnit | everything else | fast, and run on every save") },
    { title: "From a laptop to a server", body: fence("layers", "# A web page, from laptop to server\nLaptop:\nApplication | HTTP\nTransport | TCP\nNetwork | IP\nLink | Wi-Fi\nServer:\nApplication | HTTP\nTransport | TCP\nNetwork | IP\nLink | Ethernet\npath Request: Application > Transport > Network > Link > Link > Network > Transport > Application") },
    { title: "Reading a file", body: fence("layers", "# Reading a file\nProgram | your code\nLibrary | libc | read()\nKernel | system call, file system\nDriver | disk driver\nDisk | SSD\npath Read: Program > Library > Kernel > Driver > Disk\npath Data back: Disk > Driver > Kernel > Library > Program") },
  ],
  },
  "nest": {
    description: [
    "Write an outline: indent a line to put it inside the line above. Each thing that holds others is drawn as a box with its name on top and its contents side by side inside it; a thing that holds nothing is a tile. Everything after a bar ( | ) is a small note.",
    "The outermost boxes each take a colour, and the boxes inside them take a deeper shade of it. Contents wrap where the page ends, so the picture is as wide as your text and no wider. A # Title line first is a caption.",
    "Without the plugin the block is its own text: an indented list.",
  ].join("\n\n"),
    examples: [
    { title: "Where your code runs", body: fence("nest", "Your laptop\n  Browser\n    Tab | your page\n    Extension\n  Editor\nThe data centre\n  Load balancer\n  App servers | three of them\n    Your service\n    A sidecar | logs and metrics\n  Database") },
    { title: "A company", body: fence("nest", "# Who sits where\nProduct\n  Design\n  Research\nEngineering\n  Apps | web and phone\n  Platform\n  Data\nOperations\n  Support\n  Finance") },
  ],
  },
  "scale": {
    description: [
    "Write What: amount, one a line. Each gets a row with a dot where its amount falls along one line, so their sizes can be seen against each other. Amounts in units of one kind are brought to one measure: times (ns, us, ms, s, min, h, d, y), sizes (B, KB, MB, GB, TB), lengths (nm, um, mm, cm, m, km) and weights (mg, g, kg, t). 3k, 2M and 1bn are thousands, millions and billions, and any other unit works as long as every line uses the same one.",
    "When the largest amount is a thousand times the smallest, each step along the line is ten times the one before, which is the only way a nanosecond and a second fit in one picture; a line that says log or linear chooses for you. Put > before a name to light that row. A # Title line first is a caption.",
    "Without the plugin the block is its own text: a list of names and amounts.",
  ].join("\n\n"),
    examples: [
    { title: "How long things take", body: fence("scale", "Read from memory: 100 ns\nRead from an SSD: 150 us\nRound trip in a data centre: 0.5 ms\n> A disk seek: 10 ms\nPacket to another continent and back: 150 ms\nA person noticing a delay: 0.2 s") },
    { title: "Plain amounts", body: fence("scale", "# Visitors a month\nJanuary: 12k\nFebruary: 15k\nMarch: 14k\n> April: 31k") },
  ],
  },
  "versus": {
    description: [
    "Name the choices on the first line, each after a bar: | This | That. Then write one point a line as Point: what the first does | the second. The choices become columns and the points rows.",
    "Start a cell with + for a strength, - for a weakness or ~ for in between, and it gets a small green, red or amber sign; yes and no alone count as + and -. Put * before the name of the choice you made and its column is tinted. A line that starts => is the verdict, set under the comparison. A # Title line first is a caption.",
    "Without the plugin the block is its own text, which reads as a list of points.",
  ].join("\n\n"),
    examples: [
    { title: "Where to keep the data", body: fence("versus", "| A server database | *One file | Plain files\nSetup: - a server to run | + nothing | + nothing\nMany writers at once: + yes | ~ one at a time | - no\nSearch: + fast, any question | + fast, any question | - read everything\nBackups: a dump or a replica | copy the file | copy the folder\n=> One file: the app has one writer, and a backup is a copy.") },
    { title: "Two ways to travel", body: fence("versus", "| Train | Car\nDoor to door: 3 h 10 | 3 h 40\nCost for two: £96 | £58\nCan work on the way: yes | no") },
  ],
  },
  ...BLOCK_TEXTS,
  "meter": {
    description: [
    "Write an amount and its whole between [= and =], as 72 / 100, 3 of 8 or 45%, and get a small bar filled that far, with the numbers beside it. A full bar turns green.",
    "Without the plugin the numbers stay in the sentence, which already says the same thing.",
  ].join("\n\n"),
    examples: [
    { title: "Progress in a sentence", body: "Raised so far [= 7200 / 10000 =] for the new lifeboat." },
    { title: "A list of goals", body: "- Chapters drafted [= 9 of 12 =]\n- Photos chosen [= 40% =]\n- Index [= 1 / 1 =]" },
  ],
  },
  "calc": {
    description: [
    "Write a sum on a line and end it with =, and the result shows after the = on the page (rent 900 + bills 120 = reads 1,020). Words before a number are its label and name it, so rent is 900 and bills 120 on the lines below. name = sum names a result too, and a name can be several words (per person = total / 3).",
    "The usual + - * / ^ and brackets work, % gives percentages (20% of 80, 80 + 10%) and a currency sign before or after a number (£12, 12 €) carries through. Two currencies never mix: the line says so instead. sum = and avg = add up the results above, back to a blank line. Numbers are exact decimals, and thousands separators are fine.",
    "A number in square brackets can be changed on the page: price [£320,000] 200,000 to 450,000 is a box with a slider (by 500 sets the step), and [x] first home is a tick worth 1 or 0. A result that rests on one can be pulled left and right, and the number behind it follows: the first it rests on, or the one whose name ends in *. The new number is written into the block.",
    "Inside a sentence, [calc 12 * 4] shows 48, and hovering shows the sum. Results are never written into the text, so the document reads the same without the plugin.",
    "A name made in one block works in the whole document, in its other blocks and in sentences. sum(bills.amount) adds up a column of the table called bills, and budget: left is the number called left in the document called budget. All of them follow when a number changes.",
  ].join("\n\n"),
    examples: [
    { title: "Sharing a flat", body: fence("calc", "# September\nrent 900 + bills 120 =\nfood 45 * 4 =\ntotal = rent + bills + food\nper person = total / 3") },
    { title: "Numbers to change", body: fence("calc", "# Buying a flat\nprice [£320,000] 200,000 to 450,000\ndeposit* [£48,000] 10,000 to 120,000\nrate [4.5%] 1% to 8%\n[x] first home\n\nloan = price - deposit\nstamp duty = 2% of price * (1 - first home)\ninterest a month = rate of loan / 12") },
    { title: "Currencies and percentages", body: fence("calc", "flights £240 * 2 =\nhotel £95 * 4 =\ntip 10% of hotel =\nsum =") },
    { title: "In a sentence", body: "Four weeks of lunches come to [calc 4 * 5 * £7.50]." },
    { title: "A sentence that follows a slider", body: "In a year that is [calc a month * 12].\n\n" + fence("calc", "a month [£200] 50 to 400 by 10") },
  ],
  },
  "until": {
    description: [
    "Put a date between (( and )), with a name after it if you like, and it reads in 91 days, tomorrow, today or 3 days ago, counted from the reader's own date. Add a time (2026-12-24 18:00) and the last day counts down in hours and minutes.",
    "It keeps counting while the page is open, and hovering shows the full date. Without the plugin the date stays as written.",
  ].join("\n\n"),
    examples: [
    { title: "Dates in a sentence", body: "The winter timetable starts ((2026-11-01)). Next up: ((2027-06-20 Summer fair))." },
    { title: "With a time", body: "The party starts ((2026-12-31 20:00)); the boat leaves at midnight." },
  ],
  },
  "poll": {
    description: [
    "The first line is the question. Each option starts with -, and its votes follow it as tally marks (- Tea |||) or a number (- Tea (3)). The poll shows each option as a bar with its count and share, and marks the leader.",
    "Click an option to vote: the line in the text changes, as one undo step, so the document stays the record and anyone can read the result without the plugin. Each reader has one vote: clicking another option moves it, and clicking yours again takes it back. Where a document is read-only, the bars show without buttons.",
  ].join("\n\n"),
    examples: [
    { title: "Where to eat", body: fence("poll", "Where shall we eat on Friday?\n- The Thai place |||\n- Noodle bar ||||| |\n- Bring our own |") },
    { title: "With numbers", body: fence("poll", "Which day suits the book club?\n- Tuesday (4)\n- Wednesday (7)\n- Thursday (2)") },
  ],
  },
  "sketch": {
    description: [
    "A sketch is a small whiteboard in the page. Press Draw and use the pen, the line, the arrow, the box, the oval, a sticky note or words; the rubber takes a stroke away, and the pointer picks a thing to move, recolour or delete. On a phone the tools open over the whole screen and a finger draws.",
    'Every stroke is one line of the text (pen blue 4: 40,60 52,58 70,49), written as one undo step, so the document is always the drawing and a change reads as a change of lines. Drag the bar under the sketch to make it taller, or write its size on the first line: size 640x360.',
    'For a signature, start the block with set mode=signature. The block is then a line to sign on, with name "Ada Lovelace" under it. Signing writes the strokes and the date (signed 2026-11-21 14:05); Clear takes them away.',
    "Where a document is read-only (a published page, a gallery, print) the sketch is a picture.",
  ].join("\n\n"),
    examples: [
    {
      title: "A plan on a napkin",
      body: fence(
        "sketch",
        'size 560x260\nbox 30,40 150x70 "Quay" blue\nbox 380,40 150x70 "Island" green\narrow 180,75 380,75 2\npen orange 4: 200,120 226,138 254,128 282,140 310,126 338,138 362,124\nnote 210,160 "Two sailings a day\\nin winter"\ntext 30,230 "Ferry plan" grey',
      ),
    },
    { title: "A signature", body: fence("sketch", 'set mode=signature\nname "Ada Lovelace"') },
    { title: "Empty", body: fence("sketch", "size 640x320") },
  ],
  },
  "habit": {
    description: [
    "Write one line a day with the date and what you did (2026-09-21 run read). Each habit gets a row of the last days as small squares, with its current and its best streak. A habits: line fixes the rows and their order, a # Title line names the tracker and days: 14 shows fewer days. A habit can also keep its own line of dates (run: 2026-09-01 2026-09-02).",
    "Click the box in front of a habit to mark today done or not done: the line for today changes, as one undo step, so the document stays a plain log. Tab to a row and use the arrow keys to read its days. Where a document is read-only, the rows show without boxes.",
  ].join("\n\n"),
    examples: [
    { title: "A log, one line a day", body: fence("habit", "# Autumn habits\nhabits: run, read, stretch\n2026-09-20 read\n2026-09-21 run read\n2026-09-22 read stretch\n2026-09-23 run read\n2026-09-24 read\n2026-09-25 run read stretch") },
    { title: "A line per habit", body: fence("habit", "# Practice\ndays: 14\npiano: 2026-09-18 2026-09-19 2026-09-21 2026-09-22 2026-09-23\nspanish: 2026-09-20 2026-09-22") },
  ],
  },
  "dice": {
    description: [
    "Write dice between [roll and ], in the tabletop way: [roll d20], [roll 3d6+2], [roll d%] or [roll 4d6kh3] to keep the highest three. Words after the dice name the roll: [roll d20 initiative]. Click it, or tab to it and press Enter, to roll; hovering shows each die.",
    "The result is only on your screen and the text never changes, so each reader rolls for themselves. Without the plugin the dice stay in the sentence as written.",
  ].join("\n\n"),
    examples: [
    { title: "In a sentence", body: "The door is stuck. Roll [roll 1d6] and on 4 or more it opens." },
    { title: "A character sheet", body: "- Strength [roll 4d6kh3]\n- Initiative [roll d20+2 initiative]\n- Damage [roll 1d8+1d6+3]" },
  ],
  },
  "pick": {
    description: [
    "List the options one per line, each starting with -, under an optional question or # Title. The Pick one button shuffles through them for a moment and lands on one.",
    "The pick is only on your screen and the text never changes. With reduced motion the choice shows at once.",
  ].join("\n\n"),
    examples: [
    { title: "What's for dinner?", body: fence("pick", "What's for dinner?\n- Pasta\n- Fish and chips\n- Curry\n- Soup and bread") },
    { title: "Who washes up", body: fence("pick", "# Who washes up\n- Ana\n- Ben\n- Chloé") },
  ],
  },
  "secret": {
    description: [
    "Select some text and choose Edit › Encrypt selection…, then type a passphrase twice. The text becomes a ```secret block of ciphertext, which any other editor shows as gibberish. Here it shows Locked until you enter the passphrase; then it shows its content, and Edit changes it. Save encrypts it again.",
    "Lock forgets the passphrase, and so does the app after a few idle minutes. The passphrase is never stored, and there is no way to get it back. Exports show the block as locked. Decrypt block turns it back into plain text. The block says how it was encrypted (AES-256-GCM with a key from PBKDF2-SHA-256), so other tools can open it too.",
  ].join("\n\n"),
    examples: [{ title: "Door codes (passphrase: harbour lights)", body: fence("secret", SECRET_SAMPLE) }],
  },
  "map": {
    description: [
    "Write a place as its name, @ and where it is (Café on the pier @ 38.7075, -9.1364). A route goes through places or coordinates (route Walk: Café -> Market -> 38.715, -9.14); an area goes around them (area Old town: … / … / …); a circle has a middle and a radius (circle Wifi @ 38.71, -9.13 300m). End any line with a colour (red, blue, #e5484d) and -- a note. A # Title line names the map; tiles:, center:, zoom:, height: and units: change how it shows.",
    "The map is the editor too: drag a place or a route's points, drag the small dots between points to add one, pick Place, Route, Area or Circle and click the map to draw, then rename, recolour or add a note in the strip under the map. Every change is written into the text as one undo step. Click anything for its card: a route's length, an area's size, where a place is. Save as GeoJSON for other map tools, or drop a GeoJSON file on the map to bring its places in.",
    "Street pictures come from OpenStreetMap, and only after you click Show the street map (or switch it on for good in this plugin's settings). Without them the map draws on a plain grid, offline. For records, a data view shows them on the same map (view: places as map), from a data block, a CSV or TSV file or a database's table; and a layer places.csv line puts them on a drawn map, among its routes and areas, still editable.",
  ].join("\n\n"),
    examples: [
    {
      title: "A weekend away",
      body: fence(
        "map",
        "# A weekend in Lisbon\nCafé on the pier @ 38.7075, -9.1364  orange -- best pastéis in town\nThe market @ 38.7069, -9.1459\nCastle @ 38.7139, -9.1335  purple\nroute Morning walk: Café on the pier -> The market -> 38.7106, -9.1420 -> Castle  blue -- about 40 minutes\narea Old town: 38.7155, -9.1340 / 38.7130, -9.1265 / 38.7095, -9.1290 / 38.7105, -9.1360  green",
      ),
    },
    {
      title: "Delivery zones",
      body: fence(
        "map",
        "# Delivery zones\nunits: metric\nKitchen @ 51.5155, -0.0922  red\ncircle Free delivery @ 51.5155, -0.0922 1.5km  green\ncircle Same day @ 51.5155, -0.0922 4km  amber -- £3.50",
      ),
    },
  ],
  },
};
