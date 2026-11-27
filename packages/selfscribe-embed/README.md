# selfscribe-embed

Selfscribe on any web page. One script tag, then write the text in a tag: TikZ pictures, flow
diagrams, charts and whole documents are drawn in the reader's browser. No server, no TeX, no
build step, nothing sent anywhere.

```html
<script type="module" src="https://cdn.jsdelivr.net/gh/SelfScribeDev/embed@0.1/dist/tikz.js"></script>

<self-tikz>
  \draw[->] (0,0) -- (2,1) node[right] {hello};
  \draw (0,0) circle (0.5);
</self-tikz>
```

The built files are in [github.com/SelfScribeDev/embed](https://github.com/SelfScribeDev/embed),
which jsDelivr serves: `@0.1` is the newest 0.1 release, and `@0.1.0` stays that release for
good. The same files work from your own host: copy the `dist` folder anywhere and point the
script tag at it. Everything a tag needs is fetched from beside the file it was loaded from.

## The tags

| Tag | File | Draws |
|---|---|---|
| `<self-tikz>` | `tikz.js` | A TikZ picture as SVG. Paste a picture body, a `tikzpicture`, or a whole LaTeX document |
| `<self-flow>` | `flow.js` | A flow diagram: boxes, arrows, lanes, steps to play, circuits |
| `<self-block type="…">` | `block.js` | Any one block of the catalog: `chart`, `mindmap`, `timeline`, `mermaid`, `graphviz`, `music`, `qr`, `chess`… |
| `<self-doc>` | `doc.js` | A whole Selfscribe document, with its own rules and styles |
| all four | `selfscribe.js` | |

Load only what the page uses. What a page fetches at once, compressed as a web host sends it:

| File | Fetched at once | Then, when used |
|---|---|---|
| `tikz.js` | 33 KB | nothing more |
| `flow.js` | 140 KB | nothing more (the editor is in it) |
| `block.js` | 13 KB | the block's own code, and its library if it has one (KaTeX, Mermaid, Graphviz…) |
| `doc.js` | 26 KB | the engine (WebAssembly, 908 KB before compression), and each block's code |

`tikz.js` is the renderer and a frame of its own, nothing else. `<self-block type="tikz">`
draws the same picture inside the app's own block, with the stylesheet all blocks share.

### Where the text goes

Straight in the tag, indented as you like. When the text has characters HTML would read as
markup (`<b>`, `&amp;`), put it in a child that keeps text as text:

```html
<self-doc>
  <script type="text/plain">
  # Tides
  High water at **08:10**. Use `<kbd>` for keys.
  </script>
</self-doc>
```

Or name a file: `<self-flow src="diagrams/booking.flow"></self-flow>`.

### Attributes

- `src`: a file to read the text from (same origin, or a host that allows it).
- `<self-tikz theme="…">`: `auto` (the default: black and white follow your page's text and
  background colours, so pictures fit a dark page) or one of the diagram themes.
- `<self-flow editable>`: an Edit button; the reader changes the diagram by hand.
- `<self-flow editor>`: the full editor, filling the tag. Give the tag a height.
- `<self-block type="chart" …>`: a plugin's settings are attributes of the tag.

### A site's own rules and look

A blog can give every post its own notations and styles without each post saying so. Keep
them in one rule file and name it once in the page's head, or on a tag:

```html
<meta name="selfscribe-rules" content="/blog.self" />
…
<self-doc src="posts/tides.self"></self-doc>
<self-doc rules="/special.self">…</self-doc>
```

The file is applied before the document's own rules, as a folder's default rules are in the
app, and is fetched once for the page. A document can also name files itself
(`use ./house.self`): they are fetched from beside the document (`src`), else beside the page.

Colours and fonts are CSS variables, set from the site's own stylesheet; they reach into
every tag:

```css
self-doc, self-flow, self-tikz, self-block {
  --doc-link: #b4451f;        /* links */
  --doc-font: Georgia, serif;  /* a document's text */
  --ui-accent: #b4451f;        /* buttons and highlights in blocks */
}
```

Without any of that, a tag takes the page's font, text colour and background.

### From a script

Every tag has `value` (its text, also after changes made by hand; set it to draw another) and
`ready` (a promise). An editable flow sends `change`:

```js
const flow = document.querySelector('self-flow');
flow.addEventListener('change', (e) => save(e.detail.text));
flow.value = 'node a "One"\nnode b "Two"\na -> b';
```

## Functions

For tools that draw things themselves, import the same files:

```js
import { tikzSvg, renderTikz } from 'https://cdn.jsdelivr.net/gh/SelfScribeDev/embed@0.1/dist/tikz.js';

const drawn = tikzSvg('\\draw (0,0) -- (1,1);');
if (drawn.ok) document.body.append(drawn.svg);      // an SVG element
else console.log(drawn.line, drawn.message);        // what is wrong, and on which line
```

| Function | From | What it does |
|---|---|---|
| `tikzSvg(text, { theme })` | `tikz.js` | TikZ in, an SVG element out (or the mistake and its line). Adds nothing to the page |
| `renderTikz(element, text, { theme })` | `tikz.js` | The picture in `element`, as the app shows it: framed, with notes and error cards |
| `flowSvg(text)` | `flow.js` | Flow text in, an SVG element out |
| `flowProblems(text)` | `flow.js` | What is wrong with a flow text, by line |
| `mountFlow(element, text, { editable, whole, onChange })` | `flow.js` | The diagram in `element`; `editable` lets the reader change it, `whole` makes `element` the full editor |
| `mountBlockOf(type, element, text, { settings })` | `block.js` | Any block of the catalog |
| `await blockTypes()` | `block.js` | The kinds of block there are, each with an example of its text (fetched on the first call) |
| `renderDocument(element, text)` | `doc.js` | A whole document; resolves to `{ diagnostics, update, destroy }` |

`renderTikz`, `mountFlow` and `mountBlockOf` return `{ text, update(text), destroy() }`.

With a bundler: `npm install selfscribe-embed`, then `import 'selfscribe-embed/tikz'`.

## A flow editor of your own

`mountFlow` with `editable` and `whole` is the editor the Selfscribe app uses for `.flow`
files: a library of shapes, an outline, views, steps, undo, export. Your page owns the text:

```js
import { mountFlow } from 'selfscribe-embed/flow';

const editor = mountFlow(document.getElementById('canvas'), await load(), {
  editable: true,
  whole: true,
  onChange: (text) => store(text),
});
```

## Draw a page the engine wrote

`hydrate.js` draws every chart, diagram, score and data view on a page of the engine's own
HTML, as the app does when it exports a page. `self render --plugins` and `self pdf` link it
for you. On a page of your own, add it at the end:

```html
<script src="selfscribe-embed/hydrate.js" defer></script>
```

It is one classic script with everything inside (8.6 MB, 2.6 MB compressed), so it works on a
page opened straight from the disk, where browsers refuse module scripts. When every block
is drawn it sets `data-self-ready` on `<html>`. `plugins.txt` beside it lists the plugin
names to give the engine (`plugins` in `parse`), so their blocks are left for it to draw.

## What a tag can and cannot do

- A block's text is drawn as text and SVG; it never runs as script. A whole document is read
  by the engine, which escapes what it is given.
- Blocks that would reach the network (`embed`) ask the reader first, as in the app.
- Things that need the app around them (files of a folder, data tables written back, LaTeX
  through a local TeX) show what they can and say what is missing.
- `<self-doc>` is drawn in a shadow root: your page's styles do not reach into it, and its own
  do not leak out. It takes your page's font and text colour unless it sets its own.

## Build

`pnpm --filter selfscribe-embed build` writes `dist`; `pnpm --filter selfscribe-embed demo`
serves the demo page (`demo/index.html`).

MIT. Made with [Selfscribe](https://selfscribe.dev), where all of this can be written,
previewed and exported.
