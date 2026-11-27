# Words

The app, Help and these pages use these words, and only these, for these things.

## In a document

**Rules block**: the lines between `~~~ selfscribe` and `~~~` at the top of a document. They
say what the text means and how it looks. In Hybrid mode the block folds into a small **Rules**
chip.

**Rule**: one line of the rules block, such as `word  eggs  -> mark`. A rule says where to look,
what to look for, what it becomes and how it looks. Where to look is a line, a block, a word or
a piece of a line. How it looks is CSS in braces. See [Invent a syntax](rules.md).

**Pattern**: the text a rule looks for. `_` stands for any text, so `!! _` matches every line
that starts with `!!`.

**What it becomes**: the name after `->`. It can be an element such as `h1` or `mark`, a plugin
such as `chart`, or a special name such as `hidden`.

**Option**: a word after what a rule becomes, which changes how it works. `nest`, `fold` and
`key Ctrl+Shift+H` are options. See [Reference](reference.md).

**Setting**: a `set` line in the rules block, such as `set title`, `set page A4` or
`set font Literata`.

**Palette**: a `palette` line names a colour, such as `palette  accent  #6741d9  dark #b197fc`.
Rules use it as `var(--accent)`. The `dark` colour is used on dark pages. See
[Looks and colours](styling.md).

**Class**: a `class` line styles every element that has that class, such as
`class badge { border-radius: 5px }`. Rules that make `span.badge` then share that look. A
rule's own CSS wins over it.

**Rulebook**: a set of rules saved under a name, such as `markdown`, `data`, `form` or one of
your own. A document borrows one with `use NAME`.

**Look**: the overall style of the page, such as `set style paper`. It is separate from what
each rule does.

**Appearance**: the app's theme and interface style. It never travels with a document.

**Plugin**: a part of the app that draws something richer from text: a chart, a diagram, a data
view, maths.

**Problem**: something Selfscribe could not read as you meant it. It is said in plain words on
the line and counted in the status bar. A problem never stops the rest of the document drawing.

## Documents together

**Folder**: a folder of documents on your computer, open in the **Files** panel. Its documents
can link to each other and share rules with `use ./house-style.self`.

**Folder rules**: a `selfscribe.self` file at the top of a folder. Every document of the folder
uses its rules, before the document's own. To leave a document out, write `set project off` in
its rules block.

**Workbook**: several documents bound together in a reading order by a `workbook.self` contents
page. It can stay a folder, or be packed into one `.zip` file to send to someone. See
[Folders and workbooks](folders.md).

## In the app

**Modes**: **Source**, **Hybrid**, **Write**, **Preview** and **Split**, the five ways to see a
document. See [Start here](getting-started.md).

**Side panel**: the panel beside the text, such as Files, Outline, Search, Comments, Inspector
or Help.

**Side rail**: the strip of buttons that opens each side panel.

**Inspector**: the side panel that explains the text at the caret. It says what the text is,
how it looks and which rule made it.

**Settings**: one window for everything you can change (**Ctrl+,**). Its list has three parts:
the app (theme, fonts, editing), your documents (plugins, rulebooks, document looks, snippets,
examples) and the open folder (data, automations, sync). **Tools › Plugins, rulebooks and more…**
opens it at the second part.

**App theme** and **document look**: the app theme colours the whole app and every document in
it (**Settings › Appearance**). A document look styles one document, with a line in its rules
block such as `set style paper wide` (**Settings › Document looks**, or **Look** in the status
bar).

**Reading column**: the width of the text on screen, such as `set width 40em`.

**Draft**: the text of a document you had not saved when the window closed. Home shows it under
**Unsaved work from last time**. See [Unsaved work and versions](unsaved-work.md).

**Version**: a copy kept each time you save. Older ones thin out to one an hour, a day, then a
week. **File › Earlier versions…** shows what changed and brings one back.

**Engine**: the part that reads a document and draws it. It is the same in the app, on the
website and on the command line (`self render`).
