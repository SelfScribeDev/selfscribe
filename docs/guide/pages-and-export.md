# Pages, slides, printing and export

## Three ways to read in Preview

The **Page and view** button next to the modes (or **View › Layout**) lays a document out as:

- **Scroll**: one long page, like a web page.
- **Pages**: the pages of a book, on the document's paper, turned with the arrow keys, Page
  Up and Down, a click on the edge, or a swipe. Two pages side by side when the window is wide.
- **Slides**: one screen at a time. A new slide starts at each `---` line, or at each heading
  when there are none. A `---page---` line always starts one. **F5** presents full screen,
  **O** shows every slide, and **Escape** comes back.

A layout you switch to lasts until you close the tab. To keep it, choose **Keep pages for this
document** (or slides) in the same menu. It writes `set layout pages` or `set layout slides`.

## When something does not fit

Nothing is cut off. On pages, a long table or code block runs on to the next page, and a table
too wide for the page gets smaller, or scrolls sideways when it would become too small to read.

A slide that does not fit shrinks its pictures, then its text, then everything together. If it
still does not fit, it scrolls, and the bar under the slides says how many slides are too full.
Press **Split this slide** there: it starts a new slide where the text runs over. In a deck cut
at headings, the new slide repeats the heading with "(continued)".

While you edit a deck in Split or Write, a labelled line marks where each slide starts.

## The paper

![Page setup: paper, margins, reading column, fonts and language, with the lines it writes](../images/guide-page-setup.png)

**File › Page setup…** chooses the paper (A4, Letter, A5, A3, Legal), portrait or landscape,
the margins, the reading column's width, two columns, the fonts and the language. It writes
lines like

```
set page Letter landscape margins narrow
set width 40em
set lang en-US
set font Literata
```

and the Pages view, printing, PDF and Word all use them. Documents that choose no paper use
**Settings › Editing › Default paper** (A4 or Letter). Page setup's **Back to the default
paper** removes the line again.

## Printing and PDF

**Ctrl+P** prints the document on its paper, with page numbers and the title at the top of each
page (both can be turned off in **File › Export… › PDF**). Choose **Save as PDF** in the
browser's print dialog. A `---page---` line starts a new page.

## Change the header and footer

In **File › Export…**, choose PDF or Word, then open **Header and footer text**. Each band has
three places, left, centre and right:

| Write | It shows |
|---|---|
| `{title}` | the document's title |
| `{date}` | its `set date` (28 October 2026), else today |
| `{page}`, `{pages}` | the page number, and how many pages there are |

`Page {page} of {pages}` on the right of the footer, and `{title}` on the left of the header, is
a common pair. The first page has no header: its title is at its top already. **Back to the title
and page numbers** puts the usual texts back. The dialog remembers what you wrote.

## Export

**File › Export…** makes, all on your computer:

| Format | What you get |
|---|---|
| Web page (.html) | one file with its look, fonts and pictures inside, which opens in any browser, offline |
| Website (.zip) | a folder or workbook as pages that link to each other, with a contents page and search |
| PDF | the printed pages, as above |
| EPUB | an e-book for Apple Books, Kobo or Calibre, with a cover and contents |
| Word (.docx) | headings, lists, tables, pictures, footnotes and real equations, on the document's paper |
| LaTeX (.tex) | sections, lists, tables, footnotes and your maths as you wrote it, for Overleaf or a journal |
| Fountain | a script for Highland, Fade In, Beat or Final Draft (only for a screenplay) |
| Markdown, Selfscribe, plain text | the text, without its rules, as it is, or just the words |

Website, EPUB, Word and LaTeX are part of [Selfscribe Pro](https://selfscribe.dev/pricing.html),
in the desktop app. They show a **Pro** tag until Pro is on. The other formats are free.

The dialog says what each format cannot keep: a data view becomes a static table in a web page,
a diagram becomes a picture in Word, a custom rule's colours are simplified. The colours of the
export (light, dark or your theme) and whether fonts are embedded are choices in the dialog,
and it remembers them for next time.

## Lock a web page with a passphrase

Choose **Web page**, and type a passphrase of six characters or more under **Lock with a
passphrase**. The exported file holds the page encrypted, and a small form that asks for the
passphrase. The right one opens the page in the reader's browser. Nothing is sent anywhere and
no server is needed, so the file works from an email, a memory stick or any web host.

Only the title can be read without the passphrase. The page is encrypted with AES-256-GCM, and
its key is made from the passphrase the same way as for
[an encrypted block](plugins.md#lock-part-of-a-document-with-a-passphrase). A long passphrase of
a few words is safer than a short one. The passphrase is not remembered, and nobody can bring a
forgotten one back, so keep the document itself.

Locking a page is part of [Selfscribe Pro](https://selfscribe.dev/pricing.html).

## Say who wrote it

Four lines in the rules block tell every export about the document:

```
set author Ada Lindqvist
set description Where to eat, sleep and swim on the island.
set cover pictures/harbour.jpg
set date 2026-10-28
```

An e-book shows the author under its title and the description in the reader's library. Word
keeps them in the file's properties, and a web page in its description, which search engines and
link previews show. Without `set author`, exports use **Settings › Your name**. In a whole
workbook, the first document that sets a line speaks for the book.

## Make an e-book

**File › Export › E-book (.epub)…** makes one book of the document, or of every document of a
workbook or folder. Its contents list each document and its headings down to level 3, so a
reader can jump to a section. The cover is the picture of `set cover`. Without one, the book gets
a cover made of its title and author.

## Publish a website

Choose **Whole folder** in **File › Export…**, then **Website**. You get a .zip to upload to any
host:

- `index.html`, the contents, with a search box that finds pages by their words and headings
- a page per document, with its description and link preview (Open Graph), and its own contents
  list when it has four headings or more
- a favicon (the folder's `favicon.svg`, `.png` or `.ico`, else the site's first letter)
- `script.js`, which keeps tabs, spoilers and flashcards working and lets readers sort and filter
  a data view's table

Type the **Site address** (`https://example.org/notes/`) to add `sitemap.xml` and `robots.txt`,
and full addresses in link previews. Turn off **Keep tabs, spoilers, flashcards and table sorting
working** for pages with no script at all. A one-file web page keeps them too.

## Put the website online

Choose **Whole folder** in **File › Export…**, then **Website**, and press **Publish…**. Pick
where the site goes. The folder remembers the choice, so next time you only press **Publish**.
The site goes to an account of your own, and Selfscribe keeps no copy.

### On Cloudflare Pages

1. In the Cloudflare dashboard, open **My Profile › API Tokens** and make a token with
   **Account › Cloudflare Pages › Edit**. The free plan is enough.
2. Paste the token and your **Account ID**. The ID is on the right of the Workers & Pages page.
3. Check the **Project name**. The site will be at `NAME.pages.dev`.
4. Press **Test**, then **Publish**.

When it is done, the dialog shows the site's address and the last publishes. Press
**Publish** again after a change, and only the files that changed are uploaded. Choose
**Test copy** to publish to a preview address first (`staging.NAME.pages.dev`), and **Public
site** when it looks right.

Publish from the desktop app. The web app cannot reach Cloudflare, because browsers block
pages from calling Cloudflare's API. There the dialog says so, links to the desktop app, and
asks for no token. On the desktop the token stays in the system keychain, and the app asks
once before it first sends it to Cloudflare.

To take the site down, press **Unpublish…**. The dialog says what stops working and asks
again; **Delete the site NAME.pages.dev** deletes the project on Cloudflare, with its test copy
and every earlier version. Your documents are not touched. It uses the same token.

### With GitHub Pages

Choose **GitHub Pages** and press **Save for GitHub Pages…**. The .zip holds the site, a
workflow (`.github/workflows/publish.yml`) and `PUBLISHING.md` with the steps:

1. Put the files in a GitHub repository and push them to `main`.
2. On GitHub, open **Settings › Pages** and set **Source** to **GitHub Actions**.

Each push publishes the site at `https://YOUR-NAME.github.io/REPOSITORY/`. Selfscribe does not
sign in to GitHub. You push the files yourself.

### On a server of your own

Uploading to your own server from the app is not ready yet. Export the website, then copy its
files to the server's web folder with an SFTP program such as WinSCP or FileZilla. They are
plain files, so any web server serves them.

## Put a contents list in a document

In **Tools › Manage plugins…**, choose **Contents** and press **Add to this document**. Then write
an empty `toc` block where the contents should go:

````
```toc
```
````

It lists the headings with links to them and follows them as you write. A document with one
level-1 title lists levels 2 and 3. More lines choose otherwise:

````
```toc
levels: 1-2
numbered: yes
title: In this report
```
````

`title: none` leaves the word Contents out. Web pages, PDF and EPUB keep the list and its links.
Word gets a real contents field: it asks to update it as the file opens, and then shows the page
numbers. LaTeX gets `\tableofcontents`.

## Save a data view as a spreadsheet

Hover over the view and press **Export…**, then choose **Table (.csv)**. You get the rows the
view shows now, in its columns, with its search, filter and sort as you left them. Excel,
Numbers and Google Sheets open it.

## Make a copy for every row

To send the same letter to forty people, or print a certificate, a name badge or a statement
for each, write the page once and let the rows of a list fill it in. This is a mail merge.

### Set one up without typing any rules

1. Type `/mail` on an empty line and choose **Mail merge** (or **File › Export › Mail
   merge…**).
2. **Where are the rows?** lists what the document can take its rows from: its own tables,
   queries and totals, the data files of the folder, the database tables it shows. Click
   one. With no list yet, **Start a new list** adds a small table of people for you to
   change.
3. Put fields in the text. Press **Field** in the bar at the bottom of the page and pick a
   column, or type `{{` and choose from the list, or type `/field` on a new line. A field
   looks like `{{name}}` and shows the value of the row on screen.
4. The arrows in the bar step through the rows, so you see every copy before you make one.
5. Press **Merge…**. Click a row on the left to see its page on the right, choose what to
   make, and export.

What those clicks write is plain text you could have typed, and can change:

```
~~~ selfscribe
use data
set merge guests
set name Guest
inline {{_}} -> var
~~~
Dear {{name}}, we look forward to seeing you in {{town}}.
```

### Where the rows can be

| Line | Where the rows are |
|---|---|
| `set merge guests` | the data block `guests` in this document |
| `set merge guests.csv` | a `.csv`, `.tsv` or `.json` file next to the document |
| `set merge people.self#guests` | the data block `guests` of another document in the folder |
| `set merge late` | a query (`data late from jobs where not done`): only those rows |
| `set merge bill` | totals (`data bill from jobs per client sum hours`): one copy per client |
| `set merge shop.sqlite/clients.csv` | a table of a database in the folder (desktop app) |

`set merge people.self` alone takes that document's data block when it has only one.

In the Merge dialog, **Change…** beside the list's name goes back to "Where are the rows?".

Add `as hidden` to a block's opening line to keep the rows off the page while you write; the
merge still reads them. The data block of the template itself is left out of every copy
either way. A `set` line with a column's name is what the field shows outside a merge:
`set name Guest` above.

### Example: a letter to everyone on a list

````
~~~ selfscribe
use data
set merge guests
inline {{_}} -> var
~~~
Dear {{name}},

Your table is number {{table}}. {{#if vip}}Come to the side door.{{/if}}

```data guests
name, table:number, vip:bool
Ada Lindqvist, 4, yes
Björn Aas, 7, no
```
````

### Example: only some rows, from a query

A query is some of another table's rows under a name. Merge from it and only those rows get a
copy. Here, a reminder for each job that is not done:

````
~~~ selfscribe
use data
set merge open
inline {{_}} -> var
~~~
Reminder: **{{job}}** for {{client}} is still open ({{hours}} hours so far).

```data jobs
job, client, hours:number, done:bool
Survey, Harbour Co, 12, no
Menu, Cafe Luna, 4, yes
```

```data open from jobs where not done as hidden
```
````

### Example: a statement per client, from totals

Totals give one row per client, with the hours added up. The line under the totals reads the
client's own rate from the `clients` table and works out what is due. Each of those columns
is a field:

````
~~~ selfscribe
use data
set merge bill
inline {{_}} -> var
~~~
# Statement for {{client}}

{{records}} open jobs, {{sum_hours}} hours at {{rate}} an hour: **{{cost}}** due.
{{#if cost > 2000}}This can be paid in two parts.{{/if}}

```data clients as hidden
name, rate:number
Harbour Co, 80
Cafe Luna, 60
```

```data jobs as hidden
job, client:choice(from clients.name), hours:number, done:bool
Survey, Harbour Co, 12, no
Plans, Harbour Co, 30, no
Signs, Cafe Luna, 9, no
```

```data bill from jobs where not done per client sum hours count as hidden
% client, rate = client.rate, cost = sum_hours * client.rate
```
````

Harbour Co gets "2 open jobs, 42 hours at 80 an hour: 3360 due. This can be paid in two
parts." The example *Client statements* is this page with a letterhead.

### Example: a page per row of a database (desktop app)

````
~~~ selfscribe
set merge shop.sqlite/clients.csv
inline {{_}} -> var
~~~
{{name}} has been a client since {{since}}.
````

The database is read each time, so the copies are as it is now.

### Make the copies

**File › Export › Mail merge…**, or **Merge…** in the bar, makes the copies. Making them is
part of [Selfscribe Pro](https://selfscribe.dev/pricing.html); setting up, the fields, the
arrows and the page of each row work without it.

| Choice | What you get |
|---|---|
| One PDF | every row in one file, each on a new page, through the print dialog |
| Web pages | a .zip with an .html file per row |
| Word | a .zip with a .docx file per row |
| Selfscribe | a .zip with a .self file per row, the row's values written in as `set` lines |
| Emails | a .zip with an .eml file per row, addressed and ready to send |

**Name each file** takes a pattern: `{{name}}` gives `Ada Lindqvist.html`, and `{{_row}}` is
the row's number. Names that repeat get (2), (3). **Only rows where** takes a filter like a
view's, such as `not sent` or `table > 4`. Press **Stop** to end a long merge early.

### Send an email to each row

Choose **Emails**. **Send to the address in** picks the column with the addresses: a column
called `email` is found by itself. **Subject** takes a pattern like the file names, such as
`Your ticket for {{town}}`. **From** is optional: without it, your mail app fills it in.

Open an .eml file in Outlook, Apple Mail or Thunderbird and it is a message ready to send, the
page as its text, pictures inside. Nothing is sent from Selfscribe.

### Say different things to different rows

Put text that only some rows get between `{{#if column}}` and `{{/if}}`:

```
Dear {{name}},
{{#if paid}}Thank you for your payment.{{else}}Please pay by Friday.{{/if}}
```

A value counts as yes unless it is empty, `0`, `no`, `false`, `off` or `none`. `{{#if town =
Oslo}}` compares, and `!=` is "is not". `{{#if cost > 2000}}` compares numbers (`<`, `<=`,
`>`, `>=`), and dates written year first. `{{#unless vip}}` … `{{/unless}}` is the opposite
of if.
A branch can hold whole paragraphs, headings and lists: put each marker on a line of its own.
The arrows over the page show each row's text, and file names and subjects can choose too.

More:

- A value is always text. `<b>` in a cell shows as `<b>`, not bold.
- Editing the list, in this document, the other document or the file, updates the preview.
- The example *Certificates* shows a template with a page per name, and *Client
  statements* one with a page per client, made from totals.
