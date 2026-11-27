# selfscribe-cm6

Selfscribe for [CodeMirror 6](https://codemirror.net/): the editor half of the Selfscribe app, for
your own page.

- **Highlighting that follows each document's own rules**, folding, and problems as you type
  (in plain words: `plainMessage`).
- **Hybrid mode**: the text drawn as you type, the marks shown only where the caret is, charts
  and diagrams drawn in place.
- **The rules block**: suggestions as you type, hover cards, colour swatches, the long-form view
  of long rules.
- **A preview** that draws only what is on screen (`VirtualPreview`), for documents of any size.
- **The Help dictionary** (`selfscribe-cm6/dictionary`): every word of the rule language, with
  live examples.

## A complete editor

```js
import { EditorView } from "@codemirror/view";
import { createWorker } from "selfscribe/worker";
import { dispose, hydrate } from "selfscribe/client";
import { registerPlugins } from "selfscribe-plugins";
import { selfscribe, selfscribeEditing, selfscribeTheme, setBlockDisposer, setMode } from "selfscribe-cm6";

const { names } = registerPlugins();                 // charts, diagrams, data views…
const worker = createWorker({ resolve: async (key) => files[key] ?? null });  // `use ./x.self`
setBlockDisposer(dispose);                            // plugins stop their timers when blocks go

const view = new EditorView({
  doc: text,
  parent: document.querySelector("#editor"),
  extensions: [
    selfscribe({
      parse: (src) => worker.parse(src, { plugins: names }),
      mode: "hybrid",                                 // or "source"
      hydrate: (el) => hydrate(el),                   // draws plugins inside hybrid widgets
    }),
    selfscribeEditing({ render: (src) => worker.parse(src, { plugins: names }) }), // suggestions, hover cards, slash menu
    selfscribeTheme,
  ],
});

setMode(view, "source");                              // switch at any time
```

## A preview beside it

```js
import { VirtualPreview, getResult } from "selfscribe-cm6";

const preview = new VirtualPreview(scroller, content, { hydrate: (el) => void hydrate(el) });
// after each parse (selfscribe({ onResult })):
preview.set({ blocks: result.blocks, css: result.css });
```

`getResult(view.state)` is the latest engine result (blocks, rules, problems, settings);
`inspectAt(result, offset)` says which rule made the text at an offset, and which it overrode.

## Plain words

`plainMessage(message)` turns an engine message into one a person can act on
(`unknown target 'x'` → "Nothing is called “x”…"). The lint layer uses it already; use it
wherever you show `result.diagnostics` yourself.
