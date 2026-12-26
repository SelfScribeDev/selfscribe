# Changes

What changed for people who use the packages (`selfscribe`, `selfscribe-plugins`, `selfscribe-cm6`,
`selfscribe-font`, `selfscribe-fs`) or the `self` command line tool.

Versions: the packages and the engine are 0.x until they are published, and move together;
the headings below name the app version each change came with.

## 0.9.6

Text that draws itself. Two style words: `draw NAME` shows a mark's text as one of thirty drawings
(a bar, stars, a chart, a switch, a sum with its answer), and `show "..."` shows other words in its
place. The text stays what was typed. Two built-in rulebooks: `use drawings` and `use wording`.

`selfscribe-font`: `compileFont` draws them too, takes any letters (`makeWith`: a `.ttf`, `.otf`,
`.ttc` or `.woff`), and leaves out the rules a document does not use when a font is full. `drawFont`
makes the font of one drawing, `assets/draw.css` has them ready for a web page, and
`selfscribe-font/play` says what a drag or a tap makes of the text.

`selfscribe-embed`, `self render --plugins` and `self pdf` load the drawing fonts a document uses.
On a dark page, `<self-doc>` takes the document's dark colours.

A page that gets shorter by a slider. `selfscribe/length`, a new part of `selfscribe`: `foldIn` readies
an element, `setLength` moves it from 0 (all of it) to 100 (its core), and `shorter` does the same to
plain text. The style word `drop 1` to `drop 5`, or `drop never`, says when the text of a rule goes. Its
word lists are English.

`selfscribe-font`: `length` puts that slider in the font as a variable axis, `SHRT`. `toWoff` packs a font
for the web, and `fontCss` takes a third argument for the axis.

## 0.9.5

`selfscribe-font`, a new package: `compileFont` turns a document's rules into a colour font, so
text set in it is coloured by those rules in any program that draws colour fonts, with no
script. Its README says how, and what a font cannot do.

`selfscribe/morph`, a new part of `selfscribe`: `wordsOf` reads the words of an element and where
they stand, and `Morph` moves them from one element's places to another's, by a slider or a play
button. `selfscribe-cm6/pattern` is exported: `compileRules` gives a document's rules as patterns.

`selfscribe/paper`, a new part of `selfscribe`: a page whose screenshot is its document. `drawPaper`
makes a see-through layer from a document's bytes, `putPaper` lays it over an element, and
`PaperReader` gets the bytes back from a picture, or from several that each show a part.
`sealDocument` and `openDocument` pack a name and a text into those bytes and unpack them. The
picture carries the whole source, hidden lines included, so tell people when it is on.

`selfscribe/inline`, a new part of `selfscribe`: `createInline` is the worker's `parse` on the
page's own thread, from the engine's bytes, for pages that cannot start a worker.

`selfscribe-plugins`: `calc` has numbers to change on the page (`price [£320,000] 200,000 to
450,000`, `[x] first home`), and a result that rests on one can be pulled to change it.

`selfscribe-plugins`: a document's `calc` sums work together. A name made in one block works in
the others and in a sentence, `sum(bills.amount)` totals a table, and `budget: left` is a number of
another document. A host says where documents come from with `provideCalcDocs` and tells the page of
a change with `calcChanged`; without one, the page a block is on is read. Charts are drawn at the
width of their place, so their labels keep one size.

`selfscribe-cm6`: Ctrl or Cmd with a click on a link in a drawn block follows it; before, the block's
source opened and the link was gone.

`selfscribe-plugins`: a figure on a data view's tile gets smaller instead of breaking in the
middle, `trail` on a narrow page puts a step's notes under it, and a past `until` takes the colour
of the text around it. `selfscribe-cm6`: the rule chip shows a pattern as it is typed, without its
escapes; four new Help entries.

## 0.9.1

0.9.1 adds, over 0.9.0: data rules, queries, totals and pivots; tables of a database as
sources; mail merge from any of them, set up by clicking; flow diagrams that move, are shown
in steps, draw circuits and can be worked by the reader; and the fixes of a break test.

`selfscribe-plugins`: the flow editor's toolbar has an Export tool. It does not export by
itself: it sends a `selfscribe:export-block` event (it bubbles) from the diagram's element,
and the page that shows the diagram does the exporting. `selfscribe-cm6`: `evergreen` is a
theme name `set theme` completes.

Forms (D170). A view's line takes `layout Client: name | email, notes`: a form's lines, its
fields side by side and its groups. A column takes `help 'TEXT'` and `placeholder 'TEXT'`.
The view's payload gains `view.layout` (`[{ group, fields }]`) and a column's `help` and
`placeholder`, each only when written. The static page draws `fieldset.self-group` and
`.self-row` inside `.self-form`. A rule's value in single quotes is now taken whole, so
`default 'when ready'` no longer stops at `when`.

Form fields (D171). A view drawn `as form` carries the records its linked columns pick from
(`columns[].link.peek`, at most 200), so the form shows the picked record and works lookups
out as they are typed; other view kinds are unchanged. In the form's DOM, a short choice and
a rating are a `[role=radiogroup]` of buttons named after the column, with the `select` that
holds the value hidden beside them; the group's `fieldset` is `.v-set`.

Lines and the picker (D172, D173). A `layout` line that is a table's name
(`{ group, fields: [], records: NAME }`) shows that table's records as lines of the form;
the payload gains `related: [{ name, via, key, payload }]`, each a payload of that table. A
`choice(from …)` column in a form is a `[role=combobox]` button that opens a list of the
other table's records (`.v-pick-pop`). Fixed: a form view no longer draws a second form when
a record is picked.

Sections, steps and `if` (D174). `as form sections` and `as form steps` (`view.flow`). A
column takes `if TEST`; its payload gains `if: { text, test }`. The engine no longer reports
a required cell as missing in a record whose `if` test does not hold.

`follows` (D175). A column takes `follows SUM`: its empty cells hold what the sum gives. The
payload's records carry that value, `followed: [[record, column]]` says which cells follow,
and the column has `follows`. Writing an empty CSV field that sits right after its comma now
adds the space the other fields have.

`on … add` (D176). A column takes `on TEST add TABLE`: a change through a view that makes the
test true adds a record to TABLE naming this one. The payload gains `starts` (each such
table, without records) and the column `on: { text, test, add }`.

`editors` (D178). `editors NAMES` on a data block or a view, and `editors a|b` on a column;
the payload carries `view.editors` and a column's `editors`. `PluginHost.user()` tells the
view plugin who is at the keyboard; without it, what has editors is shown and not changed.
Automations (D177): a record event's action gets `{was}`, `{key}` and `{who}`.

Limits and lines (D179, D180). A column takes `min`, `max` and `pattern`; the payload carries
`atLeast`, `atMost` and `pattern`, and the engine reports a cell outside them. The static
form draws a `table.self-lines` for each table it shows as lines. `selfscribe-plugins`
exports nothing new; a view's edit may now be labelled "Move line" or "Rename group".

Sync (D181). A new crate, `selfscribe-sync`: `sync(folder, place, state, options, tell)`
brings a folder and a `Place` into step and returns a `Report`; places are `Folder`,
`WebDav`, `S3`, `Sftp`, `Ftp`, `Drive` and `Sealed` (any of them, encrypted), or `Where`
(what a place is, as written down) with `open`. The desktop app has the commands
`sync_places`, `sync_save`, `sync_remove` and `sync_run`, and the editor a `SyncHost`.

Live editing (D187, D190, D191). The desktop app has the commands `live_open`, `live_take`,
`live_answer`, `live_close` and `live_ask` (a relay over the local network, on the standard
library) and the host object a `live()` part. The editor store has `dispatchTab`.

Apps (D185, D192). The web build writes `app-files.json`, the list of its own files, and
A view word `linked card|line|none` (D213): how a form shows the record a picked value
names; the view's payload carries `"linked"`.

A form's group shown on a test (D210): `layout "Tax (if kind = firm)": vat | reg`; a
layout line's payload carries `"if":{"text","test"}`.

A column rule `warn` (D209): after `min`, `max` or `pattern`, a value outside the limit is
kept and marked (`.v-warn`, `"warn":true` in a column's payload) instead of refused.

`selfscribe-plugins` draws a share in an `as stats` tile as a ring, and the last fourteen
days as bars under the days-in-a-row tile (`.v-stat-bars`, D208).

Data views (D198). The engine reads the view word `find` and passes it in the payload;
`selfscribe-plugins` draws a search box and tag chips over a plain view that has it.

Data views (D186). The engine reads `as stats` (`tiles`) and `as heat` (`heatmap`); a
static page prints them as their table. `selfscribe-plugins` draws them, a `list` that
shows a yes/no column ticks it, and a `plain` view no longer shows its filter chips.

Sync by itself (D183). `Setup` has `auto` (minutes; left out of the file when 0). `sync_run`
emits `selfscribe://sync-progress` per file and answers `busy` when the place is already
being synced; `SyncHost` has an optional `onProgress`.

The public version is 0.9.0 in what follows: close to a first full release, which 0.1.7 did not say. Inside
the project this is still the work called v1.7.

**Faster.** The engine in the browser parses about 1.4 times faster (a 2 MB document in 86 ms,
was 120 ms; an ordinary one under a millisecond), for 41 KB more to download. Typing costs
the page about a quarter less work: the rule bar, the format keys and the slash menu are
worked out again only when the rules change, the repeated-word check reads the text once
per key, not twice, and the Outline is drawn again only when a heading or a task count
changes. A document outside a folder is no longer read for heading links at every pause.
In a very large document (150 000 characters or more) only the paragraph you are typing in
is parsed, and the result is checked against the whole text when you pause: on 2 MB the
preview shows a key after 81 ms, was 168 (D144).
The wheel scrolls the page when the pointer is over a card (it did nothing over Home's
examples and the theme cards). A theme previews when the pointer rests on it, not for every
card it crosses. Settings and the Manager are one window to the eye: one list on the left
names both halves ("The app" and "The Manager"), the frame is the same and larger, and
settings are grouped in cards (D145). Updates and the licence are under App and updates.
In a small window that list stays on the left. The rule bar's Text menu shows what you type
for a choice beside how it looks, and the selection's toolbar no longer sits on top of it.
A right click opens the app's own menu everywhere, with what fits the thing clicked (Shift +
right-click gives the system's, for spelling), and scrollbars follow the theme (D146).
Trying a theme in Settings shows it on a sample beside the cards; the app changes on a
click (D147). A right click on a word suggests its spelling, or synonyms when it is right,
in British or American English (`set spell-language`, automatic by default; D148). The
menu is short and grouped, follows the UI style, and is set up under Settings › Editing ›
Right-click menu (`set context-menu`, `context-menu-layout`, `-header`, `-quick`; D149).
The Manager has a Data section: a document's data sources, and a guided way to make one from
nothing, pasted text, a table of the document or a file, SQLite databases included (read
directly); a source copies out as CSV or SQL (D150). In the desktop app a table of a SQLite
database in the open folder is a data source edited in place: `view: shop.sqlite/clients.csv`
(D151). `selfscribe/client`: `EditHost.records` and `RecordOp`, for records that are not text.
In the desktop app a document opened on its own reads the folder it is in, so a database or
data file beside it is found (D152).
Data columns take rules after their type: `required`, `unique`, `readonly`, `hidden`,
`default VALUE` and `when TEST then VALUE [else VALUE]`, which sets a cell when a change
makes a test true (D153). A header such as `x:text sometimes` now warns "unknown rule"
where it used to be a column named `x:text sometimes`. Views and data blocks take
`readonly`, `locked`, `unlocked` and `views KIND, KIND` (D154); table columns have a menu to
sort and to tick the values shown. `data NAME from OTHER where TEST` is a query: some of
another source's records under a name of their own (D155). The view payload gains, only when
written: on columns `required`, `unique`, `readonly`, `hidden`, `default`, `when`; on the
view `readonly`, `locked`, `views`; on the source `query`.
A query can total: `data load from jobs per client sum hours count` holds one record per
client with `sum_hours` and `records` (D156). A `choice(from …)` column's payload gains
`link` (where each value's record is written), and views show an arrow to it (D157).
Automations: `record added`, `record deleted` and `record changed [SOURCE [COLUMN [to
VALUE]]]` (D160). The editor completes sources, columns, options, types and rules on data
lines (D159).
Totals keep the lookup of the column they are per, so their calculated columns read the
other source (`cost = sum_hours * client.rate`, D161). Completion knows the columns of a
data file, the values of a `choice(from …)` column and the folder's data files; a value
from a database table opens a card with its record (the payload's `link` gains `peek` for
those); the Data section lists the folder's data files (D162).
Mail merge takes its rows from a query, from totals and from a table of a database
(`set merge late`, `set merge bill`, `set merge shop.sqlite/clients.csv`); all three were
refused before (D163). A merge is set up by clicking: `/mail`, a "Where are the rows?"
screen, a Field menu and `{{` completion, and the page of each row in the dialog; merge
conditions compare numbers (`{{#if cost > 2000}}`); a new example, *Statements* (D164).
A totals query takes `across COLUMN` and becomes a pivot: a column for each value of that
column and a `total` (D165).
Flow diagrams: `a -> b -> c` chains, `moving` links, `step "Caption": a b` with a player
under the diagram, and circuit parts (`:battery`, `:switch`, `:lamp`, `:resistor`, `:led`
…); a mistake in a flow block no longer hides the rest of the diagram; switches in a drawn
circuit are flipped by clicking, `:button` is a push button, and `set start=STATE` makes a
diagram a state machine with a button for each event (D166).
A diagram editor in the `flow` plugin (D168): Edit on a drawn diagram, a full editor, and
`.flow` files (a file's text is a flow block's text). New in the language: `view NAME … at
X,Y size WxH`, a block body `from FILE [view NAME]` or `from NAME view V`, `diagram NAME`,
`set hidden=on`, `block NAME { … }`, `use NAME as ID`, `import FILE`. `PluginHost` gains
`readFile(element, path)`. Also `state NAME { … }` with `state=` on `set`, `view` and
`step`; `keep … in-a-row | in-a-column | left-of | above | same-size | centred-on`; and
`set keep=NAME`, which keeps switches, the machine's state and the step as rows of a data
block (D169).
Fixed after a break test (D167): the slash menu no longer takes Enter in a document whose
own rules start with `/`; Write mode keeps what is typed on a line that is only its rule's
mark; Enter after a view word typed in full starts a new line and Tab takes a completion;
Enter no longer carries auto-closed brackets to the next line; Ctrl+Shift+Z redoes; the
command bar opened from a data cell takes the keys; `{{` offers merge fields in Source
mode; no console error after switching tabs.
Dark themes keep their own colour in the frame instead of near-black; Sepia's page is tan
again; Solarized Dark's text is brighter; Two-tone and the Cyber themes are calmer.
The app's first script is 42 % smaller (338 KB gzipped, was 583 KB): the editor's code and
Help's dictionary had slipped into it and load after the first screen again.

**The app.** Home is a start page: New document first, recent work as cards, and six short
tours, from a to-do list you tick to a whole trip in one file, that type into a document while
the page draws itself beside it, with captions pointing at what changed. A first visit is offered the first tour, which starts by itself unless turned
down; click or type in the text at any time to take it over. The first tips are offered when a
tour ends, never pushed. The website's front page plays the same tours. Themes are
layered, with Dusk as the default dark and Cyber Dark, Cyber Light and Two-tone added; the
theme button in the status bar shows each one as a picture, and a document's `set theme`
colours the app while it is open (D132). The rule bar puts the document's own marks and line
rules over the editor. Snippets (`/name`) and autocorrect live in `snippets.self`. `?` shows
every shortcut, and any command's keys can be changed (`set key-COMMAND`). Vim keys are a
setting. Long code, data and plugin blocks fold in the middle. Line numbers show in Source by
default, and in Hybrid only when turned on. Pages and slides never hide what does not fit
(D128). The guide, Help and the site are rewritten as Start here, How to…, Recipes and
Reference. Any drawn block (a diagram, chart, drawing or formula) exports on its own as SVG
with its fonts inside, vector PDF or PNG up to 8x (hover it, or File › Export › This block).
Printed and exported tables repeat their header row on every page. Editing a large data view
changes the cell at once instead of redrawing the table. The app starts faster (its first script is a third of
the size) and lets go of closed documents; the desktop app draws its styles again.
Today's note (Alt+T, or Today on Home) is `daily/YYYY-MM-DD.self`, a checklist the first day,
with an offer to carry over what the last note left unticked and arrows to the day before or
after; Quick capture (Alt+Q, or a system-wide shortcut in the desktop app) adds a line to
`inbox.self`; and with `set reminders on` a countdown notifies you when it reaches zero.
Recurring tasks live in `recurring.self` (`[] water the plants every 3d`, `every mon`,
`every month on 1`, …): the ones due go into Today's note once, marked ↻, and ticking one
moves its `next:` date on. Text or a link shared from another app on a phone (the installed
web app's share target, or Android's Share) is added to the inbox like a quick capture.
Ctrl+Up and Ctrl+Down nudge what is at the caret: a number, a date by its day, month or year,
a time, a task box, or a word of a set (`Mon`, `true`, `todo`); Shift makes the step bigger.
Selecting numbers shows their sum in the status bar. Alt+A grows the selection by the
document's structure (word, rule, sentence, line, block, section) and Alt+Shift+A shrinks it.
Fold to level 1, 2 or 3 shows a long document as its headings. Read aloud (Alt+R) speaks the
document from the caret with the computer's own voice, tinting the part it reads. A
web page can be exported locked with a passphrase (AES-256-GCM): it opens in any browser with
no server.
The Outline shows how many task boxes of each section are ticked (`2/5`). A document opens with
the caret where it was left, on this computer. Alt+Shift+D writes today's date, and resting the
pointer on a date says its weekday and how far away it is. Check style (View menu, `set
style-check on`) gives quiet hints on filler words, wordy phrases, worn phrases and sentences
of more than 40 words, in English, with a one-click shorter form.
A data view with dates has **Add to calendar**: the block export dialog opens on Calendar
(.ics) and saves its dated records as events any calendar app imports.
Mail merge (D135): `set merge guests` makes a document a template, with `{{name}}` fields
filled from each row of a data block, a `.csv`, `.tsv` or `.json` file, or another
document's block (`set merge people.self#guests`). Arrows over the page step through the
rows; File › Export › Mail merge… makes one PDF with a page per row, or a .zip of web pages,
Word files or `.self` files named from a pattern (`{{name}}`), for the rows a filter picks.
Example: *Course certificates*.
Documents link to each other by name: `[[Trip plan]]`, `[[Trip plan#Budget]]` or
`[[Trip plan|the plan]]` opens with Ctrl+click in the editor or a click in the preview, a
link to nothing yet is dimmed and offers to create the document, and exports link the right
page. The Links panel lists the documents that link to the open one, the Tags panel every
`#tag` of the folder with its lines, and search takes `tag:NAME`. Typing `[[`, `#` or `@`
suggests documents, tags and mentions. Documents whose rules give `[[...]]` a meaning keep it.
Encrypted blocks (D136): Edit › Encrypt selection… turns selected text into a ```secret block
of ciphertext under a passphrase (AES-256-GCM, the key from PBKDF2-SHA-256 with 600000
iterations, WebCrypto only), so the file stays plain text. The block shows Locked until the
passphrase opens it, then its content with the document's rules, and Edit re-encrypts on
Save, so the text and Undo hold ciphertext only. Lock, or a few idle minutes
(`set plugin-secret-idle`), forgets the key, which is never stored. Exports show the block
locked; find, the outline and the Write view never see it. Edit › Decrypt block turns it back
into plain text. The format is in spec 04 §8, with a Node script that opens a block.
`PluginHost.renderText` lets a plugin draw text with the document's rules.
An Obsidian vault opens as a folder as it is: `.md` notes render as Markdown, `![[Note]]`,
`![[Note#Heading]]` and `![[picture.png|200]]` embed the note, the section or the picture
(cycles cut, a few levels deep), YAML front matter shows as a properties card and its `tags:`
and `aliases:` count (links find a note by an alias), `> [!note] Title` quotes are callouts,
nested tags (`#garden/pears`) count under their parent, `[[folder/Note]]` is read from the top
of the vault, and `.obsidian/` and `.trash/` are left out. Nothing is written into a note that
you did not type. The Graph side panel (and a larger dialog) draws notes as circles sized by
their links and links as lines, marks the open note, filters by text or tag or to the open
note's neighbours two links out, and opens a note on a click or Enter; it lays out in slices
so a couple of thousand notes never hold up typing.

**The format.** `palette` names colours, with a dark shade (D129); `class NAME { css }`
styles a class without a rule (D130); rules can read the page's fonts, `--doc-font-ui` and
`--doc-font-mono` (D131); `set theme` (D132).
A `word` rule can take one word after a mark: `word @_ -> span.mention` styles `@ana` and
`@9:30`, and `#_`, `$_`, `_%` and `v_` work the same way (D133). A `class` can add
`::before`, `::after`, `::marker`, `:hover`, `:first-child`, `:last-child` or `:nth-child()`,
and style one element inside it: `class crumb::after { content: "›" }`, `class card h3`.
Each palette colour also gives `--on-NAME`, text that reads on it in either shade. The
editor says when a palette entry loses its dark shade or is replaced by a rulebook's, and
when a `class` restyles a rulebook's elements too. A data view with `plain` is drawn as part of the page (no bar of
views or buttons, sums as bare figures), for invoices and reports.
`view: expenses as chart by month sum amount` draws a data view as a chart (D134): `bar`,
`hbar`, `line`, `area`, `pie` or `donut`, one category per value or per day, week, month,
quarter or year of a date column, the view's totals as the values, and `group` for a series
per value. It changes as the records are edited, shows each value on hover or focus, and
`self` draws it as an SVG with a table of the numbers. **Chart** joins a view's kinds when it
has numbers to add up.

**The docs.** Looks and colours is rewritten around what you want to do: pick a look, colour a
mark, name your colours once (with dark versions, tints and gradients), share styling with a
class, fonts, a document's own theme, your own CSS, and which wins. How to…, Reference, Help and
PROMPT.md follow it.

**selfscribe-plugins**
- Six new built-ins that need no library: `mindmap`, `spark`, `meter`, `until`, `poll` and
  `heatmap`. The poll writes votes back into the text through `ctx.edits`.
- `flow`: boxes and arrows from readable lines (`node api "API" :service`, `api -> db "SQL"`),
  laid out in layers, with arrows routed round the boxes, groups, lanes, database tables with
  row-to-row links, and colours by kind from the theme. No library.
- `tikz`: a TikZ subset drawn as SVG without TeX (nodes, paths, arcs, plots, anchors, styles,
  xcolor mixes); what it does not draw is named under the picture, and dark colours are
  lightened on a dark page.
- Data views patch the edited row in place and keep their table when the new text agrees.
- `habit`: a streak tracker from one line a day (`2026-09-21 run read`), a row of days per
  habit with its current and best streak, and a box that writes today into the text.
- `dice` (`[roll 2d6]`, `4d6kh3`, `d%`) and `pick` (a list and a Pick one button), random from
  `crypto.getRandomValues`, never written back. `createDiceClient`/`createPickClient` take a
  `random` source and `motion` for tests.
- `calendarOf(payload)` and `hasCalendar(payload)`: a view's dated records as an RFC 5545
  calendar (all-day and timed events, ranges, stable UIDs, escaping and folding).
  `PluginHost.exportBlock(element, "ics")` gives views an Add to calendar button.
- `calc`: calculator notes. A line ending in `=` shows its result, words before a number name
  it, `name = sum` names a result, and `%`, `^`, brackets, currencies (`£12`, `12 €`, never
  mixed), `sum =` and `avg =` work, in exact decimals. `[calc 12 * 4]` works in a sentence.
  Nothing is written back; the parser is pure (`evaluate`, `evaluateSheet`), with no eval.
- `flashcards`: spaced repetition. The deck reviews the cards due today, and a grade (Again,
  Hard, Good, Easy, or 1 to 4) writes the next date at the end of the card's line
  (`Portugal :: Lisbon  ~ 2026-10-04 6d`, with ` 230%` when the ease is not 250%) through
  `ctx.edits`. SM-2 as in Anki, deterministic (`schedule`). New cards come in at `new: 10` a
  day (in the block, or the `new` setting). Decks without dates read as before; read-only
  output keeps the practice deck. `parseDeck` cards now carry `line` and `sched`.

**selfscribe-cm6**
- `collapseLongBlocks(options)` folds long raw blocks in the middle (`DEFAULT_COLLAPSE`).
- Help entries for the rule bar, snippets, folding, Vim keys and themes.
- Fixed: a block that changed its own text (a habit ticked, a vote cast) is not kept for a
  remount, so a habit ticked and unticked no longer comes back ticked. A host marks such
  output with `EDITED_MARK` (`data-self-edited`); `wasEdited(el)` reads it.

## Unreleased (v1.6)

**The name (D121, D265).** Markform is now **Selfscribe**, the format and the app alike. A clean
break: files are `.self`, the rules block opens with `~~~ selfscribe`, rendered HTML uses
`self-` and `data-self-` (plugins `selfp-`), the command is `self` (or `selfscribe`), the
packages are `selfscribe`, `selfscribe-plugins`, `selfscribe-cm6` and `selfscribe-fs`, and
environment variables start `SELFSCRIBE_`. Nothing reads the old names.

**Dates and calculated columns (D119, D120).** Date cells take `+2d`, `2w`, `10wd`,
`tomorrow`, `fri`; filters take `today+2w`, `today+10wd`; `set holidays NAME` gives working days
their days off; a header field `NAME = EXPRESSION` is a calculated column (`start + 3w`,
`hours * client.rate`, `client.email` through a `choice(from …)` column).

**selfscribe**
- `renderToHtml(text, options)`: parse, render and free in one call; returns `html`, `css`,
  `title`, `settings` and `diagnostics`. `settingOf(result, key)` reads one `set` value.
- `renderToHtml(text, { scope: "#post-42" })` keeps the document's CSS inside one element
  and leaves out `position: fixed` (D118); `scopeRuleCss` does the same for your own calls.
- camelCase names: `renderHtml`, `renderTree`, `renderAst`, and the options `unsafeHtml`,
  `allowRemote`, `allowRe`.
- `selfscribe/client`: `hydrate` may get a clean-up function back from a plugin, and
  `dispose(root)` runs the clean-ups of everything inside `root`.
- New settings documents can use: `set page`, `set width`, `set lang` (D117).

**selfscribe-plugins**
- Your own plugins: `definePlugin`, `pluginFromModule` (plain error messages) and
  `registerPlugins({ only, extra, settings, host })`, which returns the names to parse with and
  an `off()`. `extra` plugins are registered even when `only` limits the built-ins.
- A plugin file may say its `version`, the hosts it contacts (`network`) and its `credits`; the
  app shows them before installing and on the plugin's card, and refuses a file that says
  something else when it runs than when it was read.

**selfscribe-cm6**
- `plainMessage(message)`: an engine message in plain words, for showing problems to people.
- `setBlockDisposer(dispose)`: plugins drawn in hybrid mode and the preview are cleaned up when
  their blocks go.

## v1.5 and earlier

See `docs/01-DECISIONS.md` for every change to the format.
