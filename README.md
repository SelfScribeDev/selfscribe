# Selfscribe

**Plain to write. Rich to read.**

Put a few lines at the top of a text file saying what its marks mean, and Selfscribe draws the
rest: a recipe card, a chat, a screenplay, a board of tasks. Change a rule and the page
changes. Any editor can still open the file.

```
~~~ selfscribe
use markdown
palette  ana  steelblue  dark lightskyblue
line  Ana: _   -> p       { color: var(--ana) }
word  SHALL    -> strong  { color: crimson }
~~~
# Harbour notes

Ana: the market opens at six.
The tenant SHALL pay the rent on the first.
```

This repository holds the open parts of Selfscribe: the format and its specification, the
engine, the JavaScript packages, the rulebooks and examples, the help docs and the website.

## Get the app

- **Download** Selfscribe for Windows, macOS, Linux or Android from
  [selfscribe.dev](https://selfscribe.dev/download.html). The installers are on this
  repository's [Releases](https://github.com/SelfScribeDev/selfscribe/releases/latest) page.
- **Use it in the browser** at [app.selfscribe.dev](https://app.selfscribe.dev). It works offline once
  opened.

Installed desktop apps update themselves from the latest release here. The app's own source is
not in this repository.

## What is in here

| Folder | What it is |
|---|---|
| [`spec/`](spec/) | The format, precisely: what every engine must do. `spec/conformance/` holds paired `.self` and `.html` files that every engine must reproduce byte for byte |
| [`engine/`](engine/) | The engine, in Rust: `selfscribe-core` (the parser and renderers), `selfscribe-plugins` (data views, citations and the other built-in plugins), `selfscribe-wasm` (the engine as WebAssembly), `selfscribe-cli` (the `self` command), `selfscribe-sync` (keeps a folder in step with another place) and `selfscribe-conformance` (runs the fixtures) |
| [`packages/selfscribe`](packages/selfscribe) | The engine for JavaScript: browsers, Node, Bun, Deno and edge workers |
| [`packages/selfscribe-plugins`](packages/selfscribe-plugins) | The plugin catalog: charts, diagrams, maths, music, data views and more |
| [`packages/selfscribe-cm6`](packages/selfscribe-cm6) | Selfscribe for CodeMirror 6: highlighting that follows each document's rules, live preview, help text |
| [`packages/selfscribe-embed`](packages/selfscribe-embed) | Selfscribe on any web page from one script tag: TikZ pictures, flow diagrams, any block, whole documents |
| [`packages/selfscribe-font`](packages/selfscribe-font) | A document's rules compiled into a colour font, which any program that draws colour fonts can use |
| [`packages/selfscribe-fs`](packages/selfscribe-fs) | Folders, workbooks (`.zip`, `.gz`) and stores for hosts that open and save files |
| [`templates/`](templates/) | The built-in rulebooks (`use markdown`, `data`, `form`…) and `styles.css` |
| [`examples/`](examples/) | The example documents and rulebooks the app offers |
| [`docs/`](docs/) | The guide for people who write, how to embed the engine and write plugins, and the decisions behind the format |
| [`apps/site/`](apps/site/) | The website, [selfscribe.dev](https://selfscribe.dev): the guide, the spec, the examples and a playground |
| [`tools/plugin-starter`](tools/plugin-starter) | A plugin project to copy, with a worked example in `tools/plugin-examples` |
| [`PROMPT.md`](PROMPT.md) | A guide to hand an AI assistant that writes Selfscribe |

## Start writing

- [Start here](docs/guide/getting-started.self): five minutes from a blank page to a rule of your own.
- [Writing](docs/guide/writing.self) and [Rules](docs/guide/rules.self): Markdown, marks of your own, colours and looks.
- [Reference](docs/guide/reference.self): every word of the rules block on one page.

## Build it

You need [Rust](https://rustup.rs) for the engine. The JavaScript parts also need
[Node.js 22](https://nodejs.org), [pnpm 9](https://pnpm.io/installation), the
`wasm32-unknown-unknown` target and `wasm-bindgen-cli` 0.2.127. The
[CI workflow](.github/workflows/ci.yml) runs every step below.

**Test the engine** and render a document from the command line:

```
cd engine
cargo test --workspace
cargo run -q -p selfscribe-cli --bin self -- render ../examples/recipe.self
```

**Build the packages** and run their tests. The first line builds the engine as WebAssembly
into `packages/selfscribe/wasm/`. wasm-opt makes it smaller when it is on the `PATH`.

```
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.127 --locked
pnpm install
pnpm --filter "./packages/**" build
pnpm -r test
```

**Build the website** into `apps/site/dist/`, then look at it on http://localhost:5191:

```
pnpm --filter site build
pnpm --filter site preview
```

**Build the embed** into `packages/selfscribe-embed/dist/`, one file per entry to load from any
static host: `pnpm --filter selfscribe-embed build`.

More: [put the engine in your site or app](docs/INTEGRATE.md),
[write a plugin](docs/PLUGINS.md), and [the specification](spec/README.md).

## Questions and ideas

The Discord (link to come). Issues are turned off on this repository.

## Licence

The format, the engine, the packages, the docs, the rulebooks and the examples are MIT
([LICENSE](LICENSE)). The website in `apps/site/` is FSL-1.1-MIT ([its LICENSE](apps/site/LICENSE)),
which becomes MIT two years after each release. [LICENSING.md](LICENSING.md) says what that
means for you.
