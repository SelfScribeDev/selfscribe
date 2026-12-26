# selfscribe

The Selfscribe engine for JavaScript: it reads a Selfscribe document and gives you HTML (or a tree
of elements), its CSS, and any problems found. The engine is Rust compiled to WebAssembly,
about 212 KB compressed, and runs in browsers, Node, Bun, Deno and edge workers.

> Not on npm yet (the name `selfscribe` is taken there); use it from this repository.

```js
// In Node, Bun or Deno; in a browser or a bundler, import from "selfscribe" instead.
import { init, renderToHtml } from "selfscribe/node";

await init();                    // loads the engine once
const { html, css, title, diagnostics } = renderToHtml(text, { path: "notes.self" });
```

For more than one render of the same document (HTML and a tree, say), `parse` once and free it:

```js
import { parse, render_html, render_tree } from "selfscribe/node";

const doc = parse(text, { path: "notes.self" });
const { html, css } = render_html(doc);
const tree = render_tree(doc);
doc.free();                      // frees the engine's memory now (garbage collection would, later)
```

## Entry points

| Import | What it is for |
|---|---|
| `selfscribe` | `init`, `parse`, `render_html`, `render_tree`, `render_ast`, `decorations`, `fmt`; runs anywhere with WebAssembly |
| `selfscribe/node` | the same, loading the `.wasm` from disk |
| `selfscribe/worker` | `createWorker` / `connectWorker`: parse in a Web Worker, for live previews |
| `selfscribe/inline` | `createInline`: the same calls on the page's own thread, for a page opened from the disk |
| `selfscribe/client` | in the page: `registerPlugin`, `hydrate(root)` (draws charts, diagrams, data views), `buildDom` (DOM from `render_tree`, no `innerHTML`) |
| `selfscribe/styles` | the shared stylesheet for document looks (`set style paper`…) |
| `selfscribe/morph` | a text that becomes its page, word by word, with a slider or a play button |
| `selfscribe/length` | a page that gets shorter: `foldIn` readies it, `setLength` moves it from all of it to its core, `shorter` does plain text. English words, and any text a rule says to `drop` |
| `selfscribe/paper` | a page whose screenshot carries its document: `drawPaper`, `putPaper`, and `PaperReader` to read the picture. It carries the whole source, hidden lines too |

`parse(text, options)` takes `path` (the document's name, for messages and relative `use`),
`resolver(key)` (returns the text of a file a document `use`s, or null), `vars` (values for
`{{name}}`) and `plugins` (the plugin names your page will draw, so the engine marks them).

Every call after `init` is synchronous and never throws on bad input: problems come back in
`result.diagnostics`, and the output is as good as the input allows.

More: [docs/INTEGRATE.md](../../docs/INTEGRATE.md) (servers, edge, browsers, other
languages), [docs/PLUGINS.md](../../docs/PLUGINS.md) (writing a plugin).
