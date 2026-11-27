# The command line

`self` turns Selfscribe documents into web pages and PDFs without the app. It is one small
program, also called `selfscribe`, with the engine inside. Use it in scripts, in a site's
build, or to print a folder of documents at once.

```
self render report.self --plugins -o site/report.html
self pdf report.self
```

## Get it

Download the command line for your system from the [Download](https://selfscribe.dev/download.html) page, then
unzip it anywhere. Nothing is installed. The folder holds `self`, `selfscribe`, a
`selfscribe-embed` folder and a short README.

Keep `selfscribe-embed` next to `self`. It draws the charts, diagrams, music and maths.

On macOS and Linux, run it from its folder as `./self`, or add the folder to your PATH.

## Make a web page

```
self render report.self --standalone -o report.html
```

The page has the document's own look (`set style`) and its title (`set title`). Without
`--standalone` you get the document's HTML alone, to put inside a page of your own.

## Draw the charts and diagrams too

```
self render report.self --plugins -o site/report.html
```

Charts, diagrams, music, maths and data views are drawn in the browser, as in the app.
`--plugins` writes a page that draws them as it opens. The script that does it is copied
into `site/selfscribe-embed/` beside the page.

Open the page straight from the disk, or put the folder on any web host. When you move the
page, move `selfscribe-embed` with it.

## Make a PDF

```
self pdf report.self
self pdf tune.self -o tune.pdf --page Letter --landscape
```

The first line writes `report.pdf` beside the document. A browser already on your computer
prints it without opening a window. That is Edge, Chrome, Chromium or Brave, whichever it
finds first. Every Windows computer has Edge.

The paper is the document's own: `set page A5 landscape margins wide`, else A4. `--page` and
`--landscape` choose another for this PDF. A `---page---` line starts a new page, and
`set header` and `set footer` run along every page. A long table runs on to the next page
with its header row printed again.

`self pdf` waits until every block is drawn, then prints. A slow block gets 30 seconds.
Give it longer with `--wait 60`.

## Check, tidy and watch a document

```
self check report.self
self fmt --full -w report.self
self watch report.self --plugins -o report.html
```

`check` lists the problems with their lines and ends with an error status when there are
any. `fmt` writes every rule of the rules block in its full form, or the short one with
`--short`. `watch` writes the page again each time the document, or a file it uses, changes.

## How it relates to the other ways to read a document

Every way to read a document uses the same engine and the same plugins.

| Where | What it is for |
| --- | --- |
| The app (web and desktop) | Writing, with the page beside the text. File › Export › PDF… prints it. |
| The site's [Read](https://selfscribe.dev/read.html) page | Reading a document someone sent you. Paste or drop it in. Nothing is uploaded. |
| `<self-doc>` on your own page | A whole document drawn inside a web page from its text, with one script tag. |
| The command line | Pages and PDFs made from files, by a script or a site's build. |

The app, the Read page and `<self-doc>` run the engine in the browser. The command line
runs it on your computer and writes the page. The browser then draws the blocks, with the
same script the app's export uses.

## More

- **Which folder documents import from.** A document's imports are read from the nearest
  folder above it that holds a `selfscribe.self`, else from the folder you run `self` in.
  `--root DIR` names another.
- **Another browser.** `--browser PATH`, or the variable `SELFSCRIBE_BROWSER`, names the
  browser that prints.
- **The plugin files somewhere else.** `--plugins=DIR`, or the variable `SELFSCRIBE_EMBED`,
  names the `selfscribe-embed` folder. The embed package's `dist` folder works too.
- **A PDF without the drawings.** `self pdf --no-plugins` prints the blocks as their text.
- **From another program.** `self serve --stdio` answers parse and render requests as lines
  of JSON. See [Embed the engine](integrate.html).
- **Every option.** `self --help`, and `self render --help` for each command.

## Next

- [Pages and export](pages-and-export.md): paper, page breaks and printing from the app.
- [Charts, diagrams, maths](plugins.md): the blocks the plugins draw.
- [Embed the engine](integrate.html): the engine in your own site or app.
