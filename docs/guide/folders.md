# Folders and workbooks

A document can stand alone, or live with others. Keep documents together in a **folder** on your
computer. Bind them into a **workbook** to read them in order, as one book.

## Work with a folder of documents

Open **File › Open folder…**. The **Files** panel shows what is in the folder. Documents in it
can do more together.

- **Link to each other.** Write `[[The market]]`, or `[the market](market.self)`. See
  [Link documents by name](#link-documents-by-name).
- **Share rules.** Put rules in a file such as `house-style.self`, and start each document with
  `use ./house-style.self`. Change the file and every document follows. The file can hold a
  `palette` and `class` lines too, so every document shares its colours and looks.
- **Share rules without asking.** A `selfscribe.self` at the top of the folder gives its rules to
  every document there, before the document's own rules. The **Files** panel calls it the
  *folder rules*. To leave a document out, write `set project off` in its rules block.
- **Share a stylesheet.** A `selfscribe.css` at the top of the folder styles every document.
  **View › Style every document of the folder (selfscribe.css)…** edits it.
- **Show pictures and data that sit next to them.** Write `![A map](images/map.png)` or
  `view: expenses.csv as table`. When you paste or drop a picture, it is saved in `images/`.

To find and replace in every document at once, press **Ctrl+Shift+F**, or choose
**Edit › Find in folder…**. It shows each change before you make it.

## Open a file, and the folder it is in

In the desktop app, when you open one document from a folder of Selfscribe documents (a
folder with a `.self` file in it, or one up to three folders above), a note offers the
folder: "plan.self is in the folder Harbour. Open the folder…?" Press **Open the folder** to
work with the whole folder. Let the note go to keep working on the file alone. The app asks
once per folder and remembers your answer. Your Downloads, Desktop and Documents, your home
folder and a folder of more than 200 files are never offered, even with a `.self` in them.

To see or change the answers, open **Settings › File types**. Under **When a file is in a
Selfscribe folder**, choose **Ask**, **Open the folder** or **Just the file** for every folder,
or press **Forget** beside a folder to be asked about it again.

Tables open the same way: see [Open a table file](data.md#open-a-table-file). In the browser a
file opened on its own has no folder the app can see, so open the folder with **File › Open
folder…** instead.

## Rename, move or delete a file

Right-click a file or a folder in the **Files** panel, or select it and press a key:

| To | Press | What happens |
|---|---|---|
| Rename it | **F2** | Type a new name. Type a path, such as `archive/Trip`, to move it. |
| Copy it | | **Duplicate** makes `Trip copy.self` beside it and opens it. |
| Delete it | **Delete** | It goes to the folder's trash, and the note offers **Undo**. |

Links follow a rename. `[[Trip]]` becomes `[[Trip plan]]` in the documents that link to it,
and so do Markdown links, pictures and `use` lines. A document you are moving keeps its own
pictures and links working from its new place. An open document with unsaved changes is left as
it is, and the note names it.

The trash is the `.trash` folder at the top of your folder, the same one Obsidian uses. The
**Files** panel does not show it. To bring back a file after **Undo** has gone, move it out of
`.trash` with your file manager. The palette has **Rename or move this document…**, **Duplicate
this document** and **Move this document to the trash** too.

## Link documents by name

Write the name of another document in double square brackets:

```
Meet at the ferry, then follow [[Trip plan]].
The money is in [[Trip plan#Budget]], and the list is [[packing|what to bring]].
```

`[[Trip plan]]` finds `Trip plan.self`, or a document whose `set title` is Trip plan, in any
case. After `#` comes a heading, and after `|` the words to show instead of the name.

- **Open a link.** In the editor, **Ctrl+click** it (**Cmd+click** on a Mac). In the preview,
  click it. In Write, Ctrl+click it, since a plain click puts the caret there.
- **Make the document it names.** A link to a document that does not exist yet is dimmed.
  Click it and choose **Create**. The new document goes next to the one you are in.
- **Let the editor finish the name.** Type `[[` and pick a document from the list.
- **See what links here.** The **Links** side panel lists every document that links to the one
  you are in, each with its line. Below them are the links this document makes.
- **Link the mentions you missed.** Under **Mentioned, not linked**, the Links panel lists the
  lines of other documents that name this one without linking it. **Link** turns the name into
  `[[Name]]`, and **Link all** does every one. An open document is changed in its tab, and you
  save it as usual.

Export turns each link into a link to the right page or chapter, like any other link.

The `[the market](market.self)` links of Markdown work as well, and `[[...]]` never needs a rule.
A document whose own rules give `[[...]]` a meaning, such as a timer pill in a recipe, keeps
that meaning.

## Tag lines and mention people

Write `#` and a word anywhere in a line to tag it, and `@` and a name to mention someone:

```
Plant the pears by the south wall. #garden @sam
```

The **Tags** side panel counts every tag in the folder. Pick a tag to see the lines that carry
it, and pick a line to go there. Typing `#` suggests the tags you already use, and `@` the
names you have mentioned.

To search only the tagged lines, add `tag:garden` to the filter of the find bar or the Search
panel.

A `#` counts as a tag when a space or the start of the line comes before it and the word has
a letter in it. So `# Heading`, `C#`, `#1` and the end of `example.com/#top` are not tags.
Nothing in code or in the rules block is a tag or a link. To give tags a look of their own,
add a rule such as `word #_ -> span.tag`.

Without a folder, links and tags work between the open tabs. Open a folder to see them across
all its files.

A tag can have parts, such as `#garden/pears`. Picking `#garden` in the Tags panel also lists
the lines tagged `#garden/pears`.

## See how your notes link

Open the **Graph** side panel. Each note is a circle and each link a line, and bigger circles
have more links. The note you are in is marked.

- **Open a note.** Click its circle. With the keyboard, the arrow keys move from note to note
  and **Enter** opens one.
- **See its neighbours.** Hover a note to light up the notes it links with. The neighbours
  button shows only the open note and the notes up to two links away.
- **Narrow it down.** Type in **Filter notes**, or pick a tag.
- **Look closer.** Drag to move around, and use the wheel to zoom. The **Open the graph large**
  button shows it in a big window.

## List tasks and notes from across the folder

To see every open task of the garden notes on one page, write a query block:

````
```query
tasks open in:garden/ sort due
```
````

The block shows the tasks it finds, each with its note. Tick a box there and the task is
ticked in its own note. Click a task to open its note at that line. The list keeps up as you
write: a task ticked or added anywhere shows here at once.

A task is a line that starts with a box: `[] water the beds`, `- [ ] book the ferry`. Give it a
date with `📅 2026-11-02` or `due:2026-11-02`.

More ways to ask:

| Write | To list |
|---|---|
| `tasks #garden` | open tasks tagged #garden, on their line or in their note |
| `tasks due:7d sort due` | tasks due in the next week, and any overdue |
| `tasks done in:this` | the ticked tasks of this note |
| `notes #trip sort changed desc` | notes tagged #trip, the latest first |
| `notes changed:7d` | notes changed in the last week |
| `notes path:archive/ changed:2026-10` | archived notes changed in October 2026 |
| `notes links:"Trip plan"` | notes that link to Trip plan |
| `tasks "ferry" -in:archive/` | tasks with the word ferry, outside the archive |

To show the results another way, add `as table`, `as cards`, `as board` (open and done
columns) or `as calendar` (by due date). The view's own buttons sort, filter and search them.

More: filters are `in:` (a folder; `in:.` this note's folder), `path:`, `tag:`, `mention:`,
`links:`, `title:`, `due:` and `changed:`, plus plain words. A `-` before one leaves those
out. Dates are `today`, `overdue`, `none`, `7d`, `2w`, `2026-10`, `2026-10-28` and `<2026-11-01`.
`sort`, `limit 10` and `by` arrange the results. Export draws the results as they are now.

## Coming from Obsidian

Open your vault with **File › Open folder…**. It works as it is:

- **Notes** are the vault's `.md` files, shown as Markdown. `[[links]]`, `[[Note|other words]]`,
  `[[Note#Heading]]`, `#tags` and nested tags such as `#garden/pears` all work. A new note made
  from a link next to Markdown notes is Markdown too.
- **Embeds.** `![[Ferry]]` shows the note Ferry on the page, and `![[Ferry#Times]]` just that
  section. `![[harbour.png]]` shows the picture, wherever the vault keeps it, and
  `![[harbour.png|200]]` makes it 200 pixels wide.
- **Properties.** The `---` block at the top of a note shows as a small card, not as text. Its
  `tags:` count as tags, and its `aliases:` are names links find the note by.
- **Callouts.** A quote that starts with `[!note] Title` is a callout, and `[!tip]-` starts
  folded.
- **Settings.** The `.obsidian` and `.trash` folders are left out of **Files**, search and the
  graph.

Selfscribe writes nothing into the vault except the edits you make. It adds no rules block to
your notes. Like every folder, it remembers the open tabs in `.selfscribe/state.json`. Keep Obsidian
and Selfscribe side by side if you like, since each reads the same files.

More: embeds show a note at most a few levels deep, and a note never shows itself inside itself.
Block references (`[[Note#^id]]`), Canvas files and Obsidian's plugins are not read.

## Bind documents into a workbook

Add a contents page called `workbook.self` that lists the documents in order:

````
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

The **Files** panel shows it as a contents list. Drag the entries to reorder them, or use the
keyboard. Export then makes the whole workbook one book, with a cover and chapters. It can be a
web page, a PDF, an EPUB or a Word file. It can also be a small website. The EPUB, Word and
website exports are part of [Selfscribe Pro](https://selfscribe.dev/pricing.html).

## Send a workbook to someone

A workbook can stay a folder with a `workbook.self` in it. To send it, pack it into one `.zip`
file with **File › Export › Export folder as workbook (.zip)**. To turn a `.zip` back into a
folder, use **Unpack workbook to a folder** in the same menu.

To export each document of the folder as a file of its own, choose **Every document of the
folder…** in that menu.

## Where your files are kept

In the desktop app, documents are ordinary files, wherever you save them.

In the Android app, your folders are kept inside the app. **File › Open folder…** lists them,
with **New folder…** beside them. Uninstalling the app deletes them, so keep a copy elsewhere:
[On Android](sync.md#on-android) says how, and how to bring files in.

In the web app, the browser asks before it opens a folder. Documents you have not saved anywhere
are kept in the browser. If the window closes, **Unsaved work from last time** on Home brings
back anything that was open. See [Unsaved work and versions](unsaved-work.md).

To use the same folder on several computers, keep it in Dropbox, iCloud, OneDrive, Syncthing or
git. [Several computers](sync.md) says how, and what happens when two of them change a document.

## Next

- [How to…](how-to.md): short answers, each with the steps.
- [Pages and export](pages-and-export.md): paper, slides, print and PDF.
