# Writing Selfscribe: a guide for an AI assistant

Give this to an assistant (ChatGPT, Claude, Gemini, a local model) before asking it to turn
something (a photo of a page, a scan, a web page, a Word file, rough notes) into Selfscribe.
Selfscribe, the app, builds a shorter prompt from these parts: **Tools › AI prompt builder…**.
Each part starts with a `<!-- part: NAME -->` line; the app picks the parts you need.

<!-- part: intro -->
## What Selfscribe is

Selfscribe is a plain-text document format whose documents describe their own syntax. A
document may start with a **rules block** between `~~~ selfscribe` and `~~~`; the rules say what the
text below means (a line starting with `# ` is a heading, `**x**` is bold, `Ana: hello` is a
chat bubble, anything you define). The body is ordinary readable text. Files end in `.self`.
There is no code in a document: rules describe patterns, and plugins named in rules draw
richer things (charts, tables, diagrams).

A small document:

````text
~~~ selfscribe
use markdown
set title Harbour notes
line  !! _  -> p.warn  { color: #c92a2a; font-weight: 600 }  as warn
~~~
# Harbour notes

The market opens at **six**. See [the timetable](timetable.self).

!! Parking is hopeless after eight.
````

<!-- part: rules -->
## The rules block

One rule per line: `WHERE  PATTERN  ->  TARGET [attr=value …] [modifiers …] [{ css }] [as NAME]`.
Separate the columns with spaces (two or more keeps them readable). `#` after two spaces
starts a comment.

- **WHERE** is `line` (a whole line), `inline` (a span inside a line), `block` (an opening
  line, lines, a closing line; the pattern contains ` ... `) or `word` (a literal word or
  phrase, or a mark and one word: `word @_ -> span.mention`; there `_` takes one word,
  without trailing punctuation, and at most two `_`).
- **PATTERN** is literal text with **slots**: `_` captures text (`_1`…`_9` when numbered),
  `_#` matches digits without capturing. Inline patterns must start and end with literal
  text (`**_**`, `[[_]]`, `{_}`). A `line` pattern with a trailing `_` takes the rest of the
  line. No regular expressions. The longest matching pattern wins.
- **TARGET** is an HTML element with optional classes (`p`, `div.note`, `span.tag`,
  `h2.room`, `a`, `ins`, `del`, `mark`, `dfn`, `li`, `table`…), a plugin name, `hidden`
  (drop it) or `text` (just its text). Attributes take slots: `-> a href=_2`,
  `-> h2 id=_1 _2` (the id from slot 1, slot 2 as the content), `href="#_1"`.
- **Modifiers:** `group X` wraps neighbouring matches in one X (`group ul`, `group div.chat`),
  `nest` makes more-indented lines children, `fold N` / `fold` makes a foldable section,
  `split "|" td` splits a line into cells, `verbatim` stops further rules inside, `keep`
  keeps the delimiters, `bound` refuses matches inside words, `input=checkbox [checked]`.
- **Style:** `{ … }` says how the rule's elements look, in **style words**:
  `{ bold accent }`, `{ chip warm }`, `{ card }`, `{ label faint }`, `{ line below pad 0.4em 0 }`.
  Prefer words; write CSS (`prop: value`, parts separated by `;`) only for what no word says,
  such as positions, counters or transforms: `{ circle on warm; position: absolute }`.
  `as NAME` names the rule (for `off NAME` and the Inspector).

  | Say | With |
  |---|---|
  | text | `bold` `semibold` `medium` `light` `italic` `underline` `strike` `caps` `no-caps` `small-caps` `serif` `sans` `mono` `font ui` |
  | size | `tiny` `small` `large` `big` `huge` `size 1.3em`, `spaced` `tight`, `snug` `airy` |
  | place | `left` `centre` `right` `justify`, `nowrap` `balanced` `tabular`, `muted` `faint`, `raise 0.2em` (lift a badge) |
  | colour | a palette name or colour on its own (text), `on C` (background, text that reads on it), `tint C`, `C 40%` (faded), `A dark B`, `on A to B` (gradient), `ink` (the text colour: `border ink 20%`) |
  | space | `pad 0.4em 1em`, `pad left 2em`, `margin 0 0 1em`, `margin right 0.4em`, `above 1em`, `below 1em`, `indent`, `hang 1.5em`, `gap 1em`, `width 20em`, `max-width 34em`, `middle` |
  | lines | `border`, `border 2px dashed C`, `line below`, `line left 4px C`, `round`, `round 8px`, `pill`, `circle`, `shadow` |
  | layout | `row`, `row nowrap`, `column`, `grid`, `grid fit 12em`, `grid 3`, `grid 6em 1fr`, `columns 2`, `spread`, `pack middle`, `align middle`, `sit right`, `grow`, `inline`, `block`, `float right`, `tilt -2`, `no-bullets`, `keep-together` |
  | ready-made | `card [C]`, `chip [C]`, `label [C]`, `callout [C]` (later words change them: `card pad 2em`) |
  | pictures | `draw NAME`: the text draws itself and stays text. `bar` (`#####---`); `slider` (`40%`); `pie` (`40%`); `ring` (`3/4`); `bars` (`7 6 8 5 7 4 9`); `line` (`3 5 4 8 6 9`); `heat` (`1 4 2 8 5 7`); `change` (`+12%`); `stars` (`4/5`); `dots` (`7/10`); `tick` (`[x] [ ] (o) ( )`); `switch` (`on`); `track` (`idea > [draft] > done`); `tabs` (`[Day] Week Month`); `keys` (`Ctrl+Shift+P`); `swatch` (`#0b7a75`); `cover` (`the butler`); `tally` (`13`); `beats` (`x--x--x-`); `chords` (`Am C G`); `knit` (`kkppkkoo`); `dice` (`5 3`); `clock` (`14:30`); `hours` (`9:00-17:30`); `sum` (`347 + 589 =`); `metric` (`26.2 miles`); `imperial` (`42 km`); `roman` (`2 14 99`); `morse` (`sos`); `sort` (`31415926`) |
  | other words | `show "as soon as possible"` in place of the ones typed |
  | length | `drop 1` (goes first) to `drop 5` when a reader shortens the page, `drop never` stays |
  | `::before`/`::after` | `text "›"`, `text attr(data-n)` |

- **Colours:** name each colour once in a `palette` and use the name in words (`{ warm }`,
  `{ on warm }`) or as `var(--name)` in CSS. Add `dark` and a second colour for dark pages.

  ```
  palette
    accent  #6741d9  dark #b197fc
    alert   #c92a2a  dark #ff8787
  word  NOTE:  -> strong  { accent tint accent }
  ```
- **Shared looks:** `class NAME { … }` styles every element with that class. Rules that
  should look alike share a class in their target and add only what differs:
  `class kw { bold }`, `word IF -> span.kw { crimson }`,
  `word UNLESS -> span.kw`. A `group` wrapper or `split` cells are styled the same way.
  The name may take a pseudo and one element inside: `class crumb::after { text " › " faint }`,
  `class card h3 { margin 0 }`, `class card > p:first-child { … }` (pseudos: `::before`
  `::after` `::marker` `:hover` `:first-child` `:last-child` `:nth-child()`).
- **Other lines:** `use NAME` imports a rulebook (see below), `set title TEXT` sets the
  title, `off PATTERN` switches an imported rule off.

The quickest way to give the whole page a look is one line, before writing any CSS:

- `set style WORDS`: `paper`, `newspaper` or `academic` (a whole look); `dark` or `light`
  (the page colour); `wide` or `compact`; `serif`, `sans`, `mono`, `justified`; `numbered`
  (numbered headings), `dropcap`, `columns` (two columns). Words add up:
  `set style paper numbered`.
- `set font NAME` and `set heading-font NAME` choose typefaces (`Literata`, `Inter`, or any
  installed font). In a rule, use the page's fonts instead of naming one:
  `font ui` for labels and badges, `mono` for code.
- `set theme NAME` colours the whole app in one of its themes (`sepia`, `nord`, `cyber-dark`)
  while the document is open. Use it only when asked; `set style` is the page's look.
- `set layout pages` reads like a book; `set layout slides` makes a deck (a new slide at each
  `---page---`, `---` or heading).
- `set page A4` (or `Letter`, `A5`, `A3`, `Legal`; add `landscape`, `margins
  narrow|normal|wide`) chooses the paper for printing, PDF and Word; `set width 40em` (or
  `full`) the reading column on screen; `set lang en-GB` the language (spellcheck,
  hyphenation, screen readers).
- In a folder, `selfscribe.self` at the top gives rules to every document, before the
  document's own rules; `set project off` in a document leaves them out.
- `use comments` is a rulebook of colour-coded comment lines (`// ! urgent`, `// ? question`,
  `// - done`) and `TODO:` / `FIXME:` / `NOTE:` words.

A `group` wrapper is styled with a class: with `group div.chat` on the message rules, add
`class chat  { column }`.

<!-- part: markdown -->
## Rulebook: `use markdown`

The usual Markdown: `#`…`######` headings (they fold), `**bold**`, `*italic*`, `~~struck~~`,
`` `code` ``, `[text](url)`, `![alt](src)`, lists with `-`, `*`, `+` or `1.` (indent to
nest), `- [ ]` / `- [x]` tasks, `> ` quotes, `| a | b |` tables, `---` rules, fenced code
blocks with a language, `[^1]` footnotes with `[^1]: text`, and `---page---` for a page
break. Start almost every document with `use markdown`, then add your own rules.

<!-- part: data -->
## Rulebook: `use data` (tables you can view and edit)

````
```data tasks as board by status
title, status:choice(todo|doing|done), owner, due:date, hours:number, done:toggle
Write the guide, doing, Ana, 2026-10-01, 6, no
Print the maps, todo, Tom, 2026-10-04, 2, no
```

view: tasks as table sort due filter not done sum hours
````

- A ` ```data NAME [as KIND] ` block holds CSV (or TSV, a JSON array, JSON Lines). The first
  line names the columns and may type them: `number`, `date` (YYYY-MM-DD), `bool`,
  `toggle` (a switch), `rating` or `rating(10)` (stars), `choice(a|b|c)`, `suggest(a|b)`,
  `list`, `url`, and `choice(from OTHER.column)` to pick from another table.
- `view: NAME OPTIONS` shows a table again: `as table|cards|board|list|calendar|gantt|chart|form`,
  `by COLUMN`, `group COLUMN`, `sort COLUMN [desc]`, `filter EXPRESSION` (`status != done
  and due < 2026-10-01`), `columns a, b`, `search TEXT`, `page N`, `sum|avg|min|max COLUMN`, `count`.
- A form's lines: `view: NAME as form layout Client: name | email, Terms: due, notes` (comma:
  new line; `|`: side by side; `Word:` or `"Two words":` a group's heading). A column takes
  `help 'TEXT'` and `placeholder 'TEXT'` after its type.
- A long form: `as form sections` (groups fold) or `as form steps` (one group at a time,
  Next and Back; `"Step > Section":` puts sections in a step). A column shown only on a test:
  `vat:text if kind = firm required`.
- Lines of a record (a quote's items): a table with a `choice(from quotes.title)` column,
  named alone on a layout line: `layout title | client, Lines: lines`. A `group` column in
  it gathers the lines; in a table picked from, it heads the picker's list. A value that
  comes from elsewhere but may be typed over: `price:number follows item.price`.
- Limits on a column: `qty:number min 1 max 100`, `code:text pattern AA-9999` (`A` a letter,
  `9` a digit, `*` any character).
- Who changes records: `editors ana, tom` on a data block's first line or a view's line;
  `price:number editors ana|tom` for one column.
- A change that starts work elsewhere: `status:choice(draft|won) on status = won add tasks`
  adds a record to `tasks` (which has a `choice(from quotes.title)` column and its own
  `default`s) when a quote becomes won.
- `view: NAME as chart [bar|hbar|line|area|pie|donut] by COLUMN sum COLUMN` charts a total per
  category and follows the records as they change. A date column groups by `day|week|month|quarter|year`
  written after it (`by due month`; `by month` alone uses the first date column). No total means
  `count`; `group COLUMN` adds a series per value. Prefer it to copying totals into a `chart` block.
- At a glance: a `list` that shows a yes/no column is a list to tick (`as list group slot
  columns item, amount, taken`); `as stats` draws each total as a tile and a yes/no column as
  a share (`as stats avg joints, sleep count`); `as heat by DATE` draws a square per day.
- `plain` draws a view with no bar of buttons; `plain find` keeps a box to search it and its
  `list` columns' tags to pick from.
- A folder as an app: a file `app.self` whose rules block has `set app NAME`, up to five
  `set screen LABEL = DOCUMENT.self | ICON` lines and `set accent #RRGGBB`. A screen is an
  ordinary document; use `plain` views on it.
- A block's first line may end with size words: ```` ``` mermaid maxwidth:800px align:center ````, `width:50%`, `height:20em`; they are not matched by the rules.
- `set linebreaks keep` keeps each line break inside a paragraph (poems, addresses); `use plain` does it.
- `key SHORTCUT` after a rule gives it a keyboard shortcut in the editor (`inline ==_== -> mark key Ctrl+Shift+H`); it changes nothing in the output.
- Filters count from the reader's date: `due <= today+2w`, `due < today-1m`, `today+10wd`
  (units `d w m y wd`, `wd` being working days). `set holidays NAME` in the rules block names a
  data block (or file) of days off that working days skip. Cells always hold real dates.
- A calculated column ends its header field with `=` and an expression: `review:date = start + 3w`,
  `due = start + 10wd`, `days = due - start`, `total = hours * rate`, and `email = client.email`
  through a `choice(from clients.name)` column. It takes `+ - * /`, brackets, numbers, dates,
  amounts (`3w`), `today`, earlier columns, text in single quotes, `= != < <= > >=`, `and`,
  `or`, `not`, and the functions `if round min max abs concat join days today()`, with `;`
  between a function's values (`state = if(due < today; 'late'; 'ok')`). On a named table,
  `sum(jobs.total)`, `avg(jobs.hours)` and `count(jobs)` total the rows of the `jobs` block
  whose `choice(from THIS.name)` column points at the record. For rows in a file, quote its
  path: `sum("data/picks.csv".points)`, the file naming this table with `choice(from
  data/players.csv)`. Records have no field for it. Rules that say how it shows come after the
  expression: `guess = if(a > b; 'home'; 'away') hidden` (also `readonly`, `help`, `if`).
- Grouped line items (an invoice) are one table with a group column and `group invoice sum amount`.
- Quote a cell that contains a comma: `"Porto, Portugal"`.

<!-- part: form -->
## Rulebook: `use form`

The form rules only work inside a form region, so wrap the fields in `@scope form` and
`@end`. Inside it, `? Name` is a text field, `[ ] Subscribe` a checkbox and `( ) Option` a
radio button. Good for questionnaires and checklists.

````text
~~~ selfscribe
use markdown
use form
~~~
# Event sign-up

@scope form
? Your name
( ) Saturday
( ) Sunday
[ ] Vegetarian meal
@end
````

<!-- part: workbook -->
## Several documents: a workbook

A workbook is a set of `.self` files with a `workbook.self` that lists them in reading order:

````text
~~~ selfscribe
use workbook
set title Harbour guide
~~~
# Guide
- index.self
- market.self
- getting-there.self
# Appendix
- glossary.self
````

Documents link to each other with relative links: `[the market](market.self)`,
`[parking](getting-there.self#parking)` (a heading's text works as its anchor). Shared rules
go in a file such as `house-style.self` that the others `use ./house-style.self`; shared CSS in
`selfscribe.css` at the root.

<!-- part: style -->
## A document's own CSS: a ```style block

Add the rule `block  ``` style ... ```  -> style  verbatim` and put CSS in a block at the
end of the document. It applies to that document only, and palette colours work in it
(`var(--accent)`). Colours for marks belong in the rules block, in a `palette`; the style
block is for the page as a whole. Page colours are tokens:

````
```style
.self-doc {
  --doc-bg: #fbf7ef; --doc-fg: #2b2b2b; --doc-heading: #1c3d5a; --doc-link: #0c7c8c;
  --doc-font: Georgia, serif; --doc-font-heading: "Segoe UI", sans-serif;
}
h1 { text-align: center; letter-spacing: 0.02em; }
blockquote { border-left-color: #0c7c8c; }
```
````

CSS counters, `::before`, grids and `@media` all work; `url(…)`, `@import` and fonts from the
web do not.

<!-- part: plugins -->
## Plugins

A plugin draws a block (or a line) as something richer. A document names the plugin in a
rule, usually a fenced block: `block  ``` chart ... ```  -> chart  verbatim`, then

````
```chart
type: bar
title: Visitors
Month, 2025, 2026
Jan, 120, 180
Feb, 140, 210
```
````

Only use the plugins listed in this prompt, with exactly the rules given for them, and put
each rule in the rules block. The plugins available are listed below.

<!-- part: automations -->
## Things that happen: actions, buttons, reminders

In a folder, small jobs are plain files too. Give each as its own file (`File: actions/NAME.self`).
The example below shows four files in one block to save space; in your answer each file is
a block of its own, as "How to answer" says.

- **An action** is `actions/NAME.self`: a rules block of `set step` lines, done in order,
  then a heading and a line saying what it does.
- **An automation** is `automations/NAME.self`: `set when MOMENT` and `set do ACTION`.
- **A button** in a document runs an action: put `inline  [[_|_]]  -> span.self-button data-self-action=_2 _1`
  in the document's rules block and write `[[Start today|new-day]]`.

````
File: actions/remind.self
~~~ selfscribe
set step add-rows data/doses.csv from data/plan.csv once day, slot, item | {today} | {slot} | {item} | {amount} | no
set step ask {slot}, {at}\n{what} | Took all = took-slot | Snooze 15 min = snooze 15 | Skip
~~~
# Ask at each reminder's time

File: actions/took-slot.self
~~~ selfscribe
set step set-cells data/doses.csv day = {today} & slot = {slot} | taken = yes
set step notify {slot}: ticked
~~~
# Tick that slot

File: automations/reminders.self
~~~ selfscribe
set when schedule data/reminders.csv
set do remind
~~~
# Reminders, at the times in the table

File: data/reminders.csv
slot,at,on:toggle,days,what
morning,08:00,yes,,"Collagen, 1 scoop."
night,21:30,yes,"mon-fri","Magnesium, 2 capsules."
````

Steps (parts are cut at ` | `):
- `add-row FILE.csv a | b | c` adds a record; `add-rows TO.csv from FROM.csv once KEY, KEY | cell | cell`
  adds one for every record of FROM (a cell may be `{column}` of that record; `once` skips
  what is there already).
- `set-cell FILE.csv KEYCOLUMN = VALUE | COLUMN = VALUE` changes the first record that
  matches; `set-cells FILE.csv a = 1 & b = 2 | COLUMN = VALUE` every one that matches.
- `ask TITLE\nMORE | LABEL = ACTION | LABEL = snooze MINUTES | LABEL | reply = ACTION`
  asks a question that stays until answered. A plain label closes it; `reply` is a line to
  type into. The action it runs knows `{asked}`, `{answer}` and everything the asking run knew.
- `notify TEXT`, `append FILE TEXT`, `prepend FILE TEXT`, `write FILE TEXT`, `create FILE TEXT`,
  `open FILE`, `copy TEXT`. `\n` is a line break. A file name may hold names: `journal/{today}.self`.

Moments for `set when`: `schedule FILE.csv` (once a day per record, at its `at` column;
an `on` cell that says no skips it; a `days` cell such as `mon-fri` or `sat, sun` narrows
it), `daily at 09:00`, `every 30 minutes`, `open`, `record added SOURCE`,
`record changed SOURCE COLUMN to VALUE`, `record deleted SOURCE`, `document saved`.

Names in a step: `{today}`, `{time}`, `{now}`, `{weekday}`; from a record, each cell under
its column's name (`{slot}`, `{item}`), `{key}`, `{column}`, `{was}`, `{value}`, `{who}`.

Keep records in `.csv` files under `data/`, with typed columns in the first line as in a
data block, and show them with `view: data/FILE.csv as …` lines. Do not write requests to
servers unless asked. Automations stay off until the person switches them on.

<!-- part: custom -->
## Inventing a syntax for the content

When the source has a recurring shape (a chat, a recipe, a script, a contract, a log), write
rules that make that shape read naturally in plain text, instead of forcing it into
Markdown. For example:

````text
palette  ana  #1c7ed6  dark #74c0fc
line   Ana: _       -> div.msg.ana   group div.chat  { tint ana 14% round 14px pad 0.4em 0.8em }  as ana
line   INGREDIENT _ -> li.ing        group ul.ingredients
inline {_}          -> span.item     { semibold }
word   MUST         -> span.must     { #c92a2a heavy }
word   @_           -> span.who      keep  { ana }
line   :: _ :: _    -> h2.branch     id=_1 _2  fold 2
inline [[_]]        -> a.jump        href="#_1" _1
````

Keep the text readable without the rules: someone opening the file in a plain editor
should understand it.

<!-- part: output -->
## How to answer

- Output the finished document **inside one fenced code block marked `text`** (```` ```text ````),
  with nothing else inside it. Put any remarks before or after the block, not inside it.
- Inside that block, write the document exactly as the file: first the `~~~ selfscribe` rules
  block, then the body. Code fences inside the document are fine; the outer block uses
  four backticks (```` ````text ````) so they do not close it.
- For several files (a workbook), give **one ```` ````text ```` block per file**, each preceded
  by a line `File: path/name.self`. Include `workbook.self` first.
- Keep every fact, name, number and date from the source. Do not invent content; mark
  anything unreadable as `[unclear]`.
- Prefer plain, readable text. Use rules and plugins where they help the reader, not for show.
