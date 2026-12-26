~~~ selfscribe
use ./guide.self
~~~
# Writing

Write as you would in any text editor. The marks below work in every document that starts
with `use markdown`.

## Format text with Markdown

```demo
~~~ selfscribe
use markdown
~~~
## Ferry day

Bring **cash**, *a coat* and ~~the old map~~. The `08:40` boat is fastest.
See [the timetable](https://example.com/ferry).[^1]

- [x] Book the tickets
- [ ] Pack the stove
  - and the matches

> The sea is calm until noon.

| Day | Ferry |
|---|---|
| Saturday | 09:40 |
| Sunday | 11:15 |

[^1]: Times change in winter.
```

`1.` starts a numbered list and `---` draws a line. A `---page---` line starts a new page in
print, PDF and slides. To write a mark as plain text, put a backslash before it: `\*not italic\*`.

## Write on the page

**Write** mode shows the finished page, and you type straight onto it. Each change goes into
the text at exactly that place, so the marks stay as they are.

- **The rule bar**, over the text, shows what the line is, such as **Text** or **Heading 2**.
  Pick what it should become. Its marks wrap the selected words.
- **The block menu**, the ⋮⋮ handle beside a block or [[Alt+/]], turns a block into a heading,
  a list, a quote or any block your rules make.
- **The slash menu.** Type `/` at the start of a line to insert a block, a table or a snippet.

**View › Watch the text become the page** shows what your marks do: each word travels from its
place in the text to its place on the page. Drag the slider to stop on the way.

## Add links, pictures and footnotes

- **A link:** `[the timetable](https://example.com/ferry)`. In a folder, link another document
  by name: `[[Trip plan]]`. [Folders and sync](folders.self) says more.
- **A picture:** in a folder, paste or drop it into the text. It is saved in `images/` beside
  the document, and the text gets `![A map](images/map.png)`. Outside a folder, link a picture
  on the web.
- **A footnote:** write `[^1]` where the note belongs and `[^1]: The note.` on a line of its
  own. Notes are numbered and gathered at the end.

## Change a table

Put the caret in a cell and open **Edit › Table**, or type `Table:` in the palette. Add or
delete rows and columns, move a column, align it, or sort the rows by it. **Line up the pipes**
pads the cells so the bars sit under each other, and the table stays lined up as you type.

For a table you can sort, filter and total on the page, see [Data](data.self).

## Paste from the web, Word or a spreadsheet

Press [[Ctrl+V]]. Headings, bold, links, lists, quotes, code and tables arrive as Markdown.
Cells copied from a spreadsheet become a table, and the note that follows offers
**Make it a data block**. [[Ctrl+Shift+V]] pastes the words alone.

To bring in a whole file, choose **File › Import Word or PDF…**. To turn a photo, a scan or a
web page into a document, **Tools › AI prompt builder…** writes a prompt for the assistant you
use, then reads its answer back.

## Move faster with the keyboard

| Keys | What they do |
|---|---|
| [[Ctrl+K]] | Find any command. `:42` goes to line 42. |
| [[?]] | List the shortcuts that work here, and change them. Press it outside the text. |
| [[Alt+Shift+↑]] [[Alt+Shift+↓]] | Move the section under the caret, with everything in it. |
| [[Alt+Shift+←]] [[Alt+Shift+→]] | Make a heading a level higher or lower, its subheadings too. |
| [[Alt+A]] | Select a little more each time: the word, the mark, the sentence, the block. |
| [[Ctrl+↑]] [[Ctrl+↓]] | Change a number or a date, tick a box, or step `todo` to `doing` to `done`. |
| [[Alt+Shift+D]] | Put in today's date. |
| [[Alt+Shift+C]] | Comment on the selection. The **Comments** panel lists every comment. |
| [[Alt+R]] | Read aloud from the caret, with your computer's voice. |
| [[Ctrl+Shift+T]] | Open the tab you closed. In a browser, [[Alt+Shift+T]]. |
| [[Ctrl+F]] [[Ctrl+H]] | Find, and replace. Each replacement shows before you make it. |

**Drag a number.** Rest the pointer on a number, a date or a time in the text, then drag the
small grip that shows under it. Sums, tables and charts made from it change along, best seen in
**Split**. Hold [[Shift]] for bigger steps, press [[Esc]] to put it back, and undo takes the
whole drag back at once.

Select numbers anywhere and the status bar shows their sum. **Fold to level 2** in the palette
shows only the first two levels of headings.

## Let it finish your words

After two or three letters the rest of the word shows in grey. [[Tab]] writes it, [[Esc]] hides
it, and typing on ignores it. A phrase you often write shows whole: `I hope th` offers
`is finds you well`.

It learns from the document and from what you type, and keeps that on your computer.
**Settings › Editing** turns it off, or empties its memory with **Forget what it learned**.

## Insert text you use often

Type `/` and a snippet's name at the start of a line, such as `/signature`, and press
[[Enter]]. To make one, open **Tools › Snippets and autocorrect…** and press **New snippet**. A
snippet can fill in `{{date}}`, `{{time}}` and `{{title}}`, and the caret lands on
`{{cursor}}`.

**Autocorrect** in the same window fixes your usual typos, `teh` to `the`, as you type. Curly
quotes, closing brackets and Vim keys are switches in **Settings › Editing**.

## Keep a daily note

Press [[Alt+T]], or **Today** on Home. Today's note opens as `daily/2026-09-27.self` in the
open folder. `[]` is a box to tick, and `(9:30)` is a time. When yesterday left boxes unticked,
**Carry over** brings them into today.

- **Capture a thought.** Press [[Alt+Q]], type a line and press [[Enter]]. It goes to the end
  of `inbox.self`. The desktop app can listen for a shortcut in every app:
  **Settings › Editing › Capture from anywhere**.
- **Repeat a task.** Choose **Recurring tasks…** in the palette and write one task a line:
  `[] water the plants every 3d`. On its day it goes into today's note.
- **Get a reminder.** Turn on **Settings › Editing › Reminders**, then write a date with a
  time between double brackets: `((2026-10-17 09:40 ferry))`. It needs the **Days until** rule
  in the document.

## Check your writing

- **View › Check style** marks filler words, wordy phrases and very long sentences. Press a
  mark's button to take the shorter form.
- Click the word count in the status bar to set a word goal.

## Get your work back

Everything you type is kept as a draft within a second or two. If the window closes before you
save, open Selfscribe again: Home lists **Unsaved work from last time**. **Open** brings back a
new document, and **Put back** returns a folder's document to its file.

Each save also keeps a version. **File › Earlier versions…** lists them with what changed, and
**Restore** brings one back as one step [[Ctrl+Z]] undoes. Older versions thin out to one an
hour, a day, then a week.

## Keep part of a document private

Select the text, choose **Edit › Encrypt selection…** and type a passphrase twice. The file
keeps that part as a `secret` block only the passphrase opens. Search, drafts and exports never
see the plain text. **Lock** closes it again, and **Edit › Decrypt block** turns it back into
text.

::: warning
Nobody can bring back a forgotten passphrase. Keep it somewhere safe.
:::

=> [Rules](rules.self) Marks of your own, colours and the look of the page.
=> [Data](data.self) Tables you can sort, filter and show as boards.
=> [Pages and export](pages-and-export.self) Slides, paper, PDF and every export.
