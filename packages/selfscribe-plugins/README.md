# selfscribe-plugins

The plugin catalog: charts, diagrams (Mermaid, Graphviz, UML), maths, music, data views,
flashcards, timers, callouts, tabs, embeds and more. Each entry says what it draws, the rules a
document adds to use it, its settings, and creates its browser half for `registerPlugin` from
`selfscribe/client`.

```js
import { hydrate } from "selfscribe/client";
import { registerPlugins } from "selfscribe-plugins";

const { names } = registerPlugins({ only: ["chart", "math"] }); // or every plugin: registerPlugins()
// parse (on the server or here) with { plugins: names }, put the HTML in the page, then:
await hydrate(document.querySelector(".self-doc"));
```

The list must be the same when parsing and in the page: the engine marks only the blocks of
the plugins it is told about. Your own plugin files go in through `pluginFromModule` and the
`extra` option; `definePlugin` types one.
Big libraries (KaTeX, Mermaid, Graphviz, ABC music) are optional peer dependencies, loaded the
first time a document needs them; nothing is fetched from the network unless a plugin says so
(`embed`, after the reader agrees).

To write your own, see [docs/PLUGINS.md](../../docs/PLUGINS.md).
