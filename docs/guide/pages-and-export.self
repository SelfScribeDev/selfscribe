~~~ selfscribe
use ./guide.self
~~~
# Pages and export

## Read it as pages or slides

**Page and view**, next to the modes, lays a document out three ways:

- **Scroll:** one long page, like a web page.
- **Pages:** the pages of a book on the document's paper. Turn them with the arrow keys.
- **Slides:** one screen at a time. A new slide starts at each `---` line, or at each heading
  when there are none. [[F5]] presents full screen and [[O]] shows every slide.

**Keep pages for this document**, in the same menu, writes `set layout pages` or
`set layout slides` into the rules block.

Nothing is cut off. A long table runs on to the next page. A slide that does not fit shrinks
its pictures and text, and **Split this slide**, in the bar under the slides, starts a new
slide where the text runs over.

## Choose the paper

**File › Page setup…** chooses the paper, the margins, the reading column, the fonts and the
language. It writes lines like these, which pages, printing, PDF and Word all use:

```
set page Letter landscape margins narrow
set width 40em
set lang en-US
set font Literata
```

The paper is `A4`, `A5`, `A3`, `Letter` or `Legal`. Without a `set page` line, a document uses
**Settings › Editing › Default paper**.

## Print or save a PDF

Press [[Ctrl+P]]. The document prints on its own paper, with page numbers and its title at the
top of each page. Choose **Save as PDF** in the print dialog for a PDF. A `---page---` line
starts a new page.

To change the header and footer, choose **File › Export…**, then PDF, then
**Header and footer text**. Each band has a left, a centre and a right place, which take `{title}`, `{date}`,
`{page}` and `{pages}`: `Page {page} of {pages}`.

## Send it to someone

**File › Export…** makes each of these on your computer:

| Format | What you get |
|---|---|
| Web page | One `.html` file with its look, fonts and pictures inside. It opens in any browser, offline. |
| Editor | One `.html` file people can write in and save, with your rules working. See below. |
| Text box | A script that puts this editor in a form on your own web page. |
| Website | A folder or workbook as linked pages in a `.zip`, with contents and search. |
| PDF | The printed pages. |
| Word | Headings, lists, tables, pictures, footnotes and equations, on the document's paper. |
| EPUB | An e-book with a cover and contents, for Apple Books, Kobo or Calibre. |
| LaTeX | Sections, tables, footnotes and your maths, for Overleaf or a journal. |
| Fountain | A screenplay, for Highland, Fade In or Final Draft. |
| Markdown, Selfscribe, text | The text without its rules, as it is, or just the words. |

The dialog says what each format cannot keep: a data view becomes a table in Word, and a
diagram becomes a picture. It also chooses the colours, light, dark or your theme.

A web page or website can have **a slider at the top that makes the page shorter**, so a reader
picks how much of it to read. [Say what goes first](rules.self#say-what-goes-first-when-the-page-gets-shorter)
with `drop`.

Four lines tell every export about the document. An e-book shows them, and a web page uses
them for search engines and link previews:

```
set author Ada Lindqvist
set description Where to eat, sleep and swim on the island.
set cover pictures/harbour.jpg
set date 2026-10-28
```

## Send a copy people can write in

**File › Share › A copy they can write in…** makes one `.html` file that holds the document and
its editor. Whoever gets it opens it in a browser, changes the text, moves the sliders, ticks the
boxes, and saves. They need no app, no account and no connection.

When they send their copy back, drop it on Selfscribe. It shows each thing they changed, and
takes the ones you leave ticked into your document. What you changed meanwhile stays. Where you
both changed the same line, yours stays unless you pick theirs. Undo puts it all back.

- **The rules** are hidden in the file and cannot be changed, unless you tick **Let people see and
  change the rules**. They are still in the file, so do not put secrets in them.
- **Several copies** can be dropped together. They come one after another.

## Put the editor on your own web page

Choose **Text box** in **File › Export…** and save the script. The dialog shows the two lines
your page needs. The box colours and draws your marks as people type, and the form sends the
plain text.

## Send it as a screenshot

Turn on **View › Screenshots carry this document**, and a screenshot of the page is also its
file. The page looks the same: its colours move by a step or two in 255, and those steps hold
the whole text. Paste or drop the picture into Selfscribe and the document opens.
**File › Open the document in a screenshot…** does the same.

- **What it carries:** everything in the text, hidden lines and rules too. Send it only to
  people who may read all of it. The status bar shows while it is on.
- **Part of the page** is often enough. When it is not, add another screenshot, taken after
  scrolling a little.
- **Send the picture as a file.** Many chat apps make pictures into JPEGs. A good JPEG keeps a
  short document, and a strongly compressed one keeps nothing. A photo of the screen does not
  work.

## Take your rules along as a font

**File › Export › A font from its rules (.ttf)…** turns the document's rules into a font. Install
it and choose it in another program, and your marks are coloured there as you type them, with
no plugin. The dialog shows it at work in a plain text box, where you can try it.

- **Letters:** of even width, plain, a book's, or your own: choose a font of this computer or drop
  its files on the dialog. The licence of that font goes for the new one too.
- **Marks:** as typed, quiet, or hidden.
- **Drawings:** what the rules `draw` or `show` is in the font as well: bars, stars, charts,
  switches, sums. Dragging them works in Selfscribe only.
- **A slider that makes text shorter:** tick it, and the font itself takes out filler, then asides,
  then small words. Design programs show it among a font's own sliders, as "Shorten". It works line
  by line, so whole sentences stay.
- **For a web page:** **Save for the web…** gives a `.zip` with a smaller font file, the CSS for it
  and a page that shows both.
- **Works in:** programs that draw colour fonts, such as web browsers. Others show the same
  letters in one colour.

A font sees one line at a time, so what is written between two fences stays ordinary text. A
`calc` block or a `chart` block stays the text it is written as. A font has room for so much: with
very many rules, those the document does not use are left out, and the dialog lists them.

## Lock a web page with a passphrase

Choose **Web page** and type a passphrase under **Lock with a passphrase**. The file asks for
the passphrase, then opens in the reader's browser. Nothing is sent anywhere, so the file works
from an email, a memory stick or any web host. Only the title can be read without the
passphrase.

## Put a website online

Choose **Whole folder** in **File › Export…**, then **Website**, and press **Publish…**. The
site goes to an account of your own:

- **Cloudflare Pages.** Paste an API token with **Account › Cloudflare Pages › Edit** and your
  account ID, then press **Publish**. The site is at `NAME.pages.dev`, and **Test copy** gives
  it a preview address first.
- **GitHub Pages.** **Save for GitHub Pages…** makes a `.zip` with the site and a workflow.
  Push it to a repository and set **Settings › Pages › Source** to **GitHub Actions**.
- **A server of your own.** Export the website and copy its files to the server. They are plain
  files that any web server serves.

Publishing to Cloudflare needs the desktop app, because a browser cannot reach Cloudflare's
API.

## Add a contents list

Add **Contents** in **Tools › Manage plugins…**, then write an empty `toc` block where the list
goes. It lists the headings with links and follows them as you write. `levels: 1-2`,
`numbered: yes` and `title: In this report` inside the block change it. Word gets a contents
field with page numbers.

## Make a copy for every row

To send one letter to forty people, or print a certificate for each, write the page once and
let a list fill it in. Type `/mail` on an empty line and choose **Mail merge**, or write it
yourself:

````
~~~ selfscribe
use markdown
use data
set merge guests
inline {{_}} -> var
~~~
Dear {{name}},

Your table is number {{table}}. {{#if vip}}Come to the side door.{{/if}}

```data guests as hidden
name, table:number, vip:bool
Ada Lindqvist, 4, yes
Björn Aas, 7, no
```
````

The rows are a data block of the document (`guests`), a file beside it (`guests.csv`), a block
of another document (`people.self#guests`), a query or a table of a database. On screen, the
arrows over the page step through the rows. `{{#if paid}}` … `{{else}}` … `{{/if}}` says
different things to different rows.

**Merge…** in the bar at the bottom makes the copies:

| Choice | What you get |
|---|---|
| One PDF | Every row in one file, each on a new page. |
| Web pages, Word | A `.zip` with a file per row. |
| Selfscribe | A `.zip` with a `.self` file per row, its values written in as `set` lines. |
| Emails | A `.zip` with an `.eml` file per row, addressed and ready to send from your mail app. |

**Name each file** takes a pattern such as `{{name}}`, and **Only rows where** takes a filter
such as `not sent`.

=> [Folders and sync](folders.self) Workbooks, shared rules and your documents on every device.
=> [Command line](command-line.self) Pages and PDFs from a script.
=> [Data](data.self) The lists a mail merge reads.
