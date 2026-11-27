# Selfscribe for Obsidian: a design brief

Selfscribe is a technology; the editor is one app built on it. Obsidian is another place people
write, and a good one. This brief is about a plugin that lets Obsidian use Selfscribe, not about a
rival. Researched against the current plugin API (obsidian-api typings 1.13) and the community
review rules, September 2026. Nothing here is built yet.

## What it would bring

Obsidian already has the vault, links, graph, search, sync and a fine Markdown editor. What it
lacks is exactly Selfscribe's idea: **a document that says how it is written**. So the plugin is
mostly "the self-styling", and that is the point:

- ` ```selfscribe ` blocks inside ordinary notes, drawn by the engine: a recipe card, a
  screenplay, a data table with views, a chart, flashcards, a timer, in a note you already have.
- `.self` files as first-class files in the vault: open, read, edit (source and reading modes,
  like Markdown).
- **Rulebooks** (rule sets, `use NAME`): the built-in ones, plus a vault folder of your own,
  managed in the plugin's settings the way the app's Manager manages them.
- **Selfscribe plugins inside the Obsidian plugin**: yes, "plugins for the plugin". The catalog
  (charts, diagrams, data views, flashcards, timer, cards, layouts…) ships inside, each with a
  switch. Other people's Selfscribe plugins come as small companion Obsidian plugins that register
  with ours (the way plugins build on Dataview's API), because loading code from the vault at
  run time is refused by the review (below).

What it should not do: replace or restyle Obsidian's Markdown editor, compete with Bases (its
tables and cards over note properties), Canvas or the graph, take over `::` in plain Markdown
(Dataview and Spaced Repetition use it), or fetch anything from the network.

## How it maps onto the API

| Selfscribe | Obsidian API |
|---|---|
| ` ```selfscribe ` blocks in notes | `registerMarkdownCodeBlockProcessor(lang, (source, el, ctx) => …)`; `ctx.addChild(MarkdownRenderChild)` cleans up widgets |
| `.self` files | `registerExtensions(['self'], VIEW)` + `registerView(VIEW, leaf => new SelfView(leaf))`, a `TextFileView` (Obsidian loads and saves) |
| Source mode with Selfscribe highlighting | `selfscribe-cm6` on Obsidian's own CodeMirror 6 (the sample plugin marks `@codemirror/*` external; our package already takes them as peers) |
| Rulebook manager, plugin switches | `PluginSettingTab`; to keep "text behind every GUI", the settings edit a `preferences.self` in the vault, not only `data.json` |
| `use NAME`, layouts, links | `vault.cachedRead`, `metadataCache.getFirstLinkpathDest`; links open with `workspace.openLinkText`, hover previews with `registerHoverLinkSource` |
| Data views writing back | `vault.process(file, fn)` (atomic), or the Editor API when the note is open; `ctx.getSectionInfo(el)` gives the block's lines for mapping spans |
| The engine | the WASM, embedded in `main.js` (plugins install only `main.js`, `manifest.json` and `styles.css`); ~630 KB as base64. Templater embeds WASM this way and runs on phones |

## What the review rules change

Community plugins pass an automated lint (`obsidianmd/eslint-plugin`). At error level it
refuses `eval`, `new Function`, non-literal `innerHTML` / `insertAdjacentHTML`, dynamic
`import()` of a non-literal, regex lookbehind (old iOS), and creating `<style>` or `<link>`
elements. Three consequences:

1. **No HTML strings into the page.** The engine's HTML output cannot be dropped in with
   `innerHTML`, and `sanitizeHTMLToDom` would strip the JSON that data views carry. The clean
   answer is a new engine output: **an element tree as JSON** (tag, attributes, text,
   children, spans) that the plugin builds with `createEl`. It fits "rules never see HTML" and
   other hosts would use it too (React Native, email). It is an output format, not a kernel
   change: a D-entry, a conformance mode, and a small builder in `selfscribe/client`.
2. **No `<style>` elements.** A document's CSS goes into a constructable `CSSStyleSheet`
   (`adoptedStyleSheets`), scoped like layouts scope it today (`css-scope.ts`). Selfscribe's page
   tokens map to Obsidian's (`--doc-fg` → `--text-normal`, …) in `styles.css`, so notes follow
   the user's theme.
3. **No plugins loaded from the vault.** Hence companion plugins and a small public API
   (`app.plugins.plugins.selfscribe.api.registerPlugin(def)`), like Dataview's.

The engine's resolver is synchronous and the vault is not, so rulebooks are read into memory at
start-up and kept up to date on vault events.

## Links and the graph

Obsidian indexes links in Markdown only. There is no public API to add links from another file
type; plugins that do it write into `metadataCache.resolvedLinks` directly (works, unofficial).
Excalidraw moved to `.excalidraw.md` for exactly this reason. Two options:

- `.self` files with unofficial link indexing (Advanced Canvas does this), accepting that core
  search may not see their text; or
- Selfscribe inside `.md` files: a note whose first block is ` ~~~ selfscribe ` is already valid
  Markdown, so it degrades well and Obsidian indexes it. This needs Selfscribe to allow YAML
  front matter before the rules block, which the spec does not today.

Links inside code blocks are not indexed either, so `[[links]]` inside a ` ```selfscribe ` block
will not show in backlinks.

## A name to check first

Another, unrelated project called "markform" (Markdown forms for AI agents, github.com/jlevy/markform)
appears to use the npm name `selfscribe`. Before publishing packages or the plugin, pick names
that cannot be confused (for instance `@selfscribe/engine`), or talk to its author.

## A plan

1. **Engine: element-tree output.** Done (D114): `render_tree` and `buildDom` in
   `selfscribe/client`. Useful beyond Obsidian.
2. **MVP plugin:** ` ```selfscribe ` blocks in notes, embedded WASM, the built-in rulebooks, the
   catalog's plugins with switches, mobile on. Test in a real vault on desktop and Android.
3. **v1:** `.self` files with source and reading modes, a rulebook folder and manager, links that
   open and preview.
4. **v2:** data views writing back, the companion-plugin API, optional link indexing, maybe a
   Selfscribe view for Bases.

## Sources

- API typings: https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts
- Plugin guidelines: https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines
- Submission requirements: https://docs.obsidian.md/community-directory/submission-requirements-for-plugins
- Developer policies: https://docs.obsidian.md/Developer+policies
- Review lint: https://github.com/obsidianmd/eslint-plugin
- Sample plugin build (CM6 external): https://github.com/obsidianmd/obsidian-sample-plugin/blob/master/esbuild.config.mjs
- WASM embedded (Templater): https://github.com/SilentVoid13/Templater/blob/master/esbuild.config.mjs
- Links for custom file types (feature request): https://forum.obsidian.md/t/api-method-to-add-link-and-have-it-parsed-into-metadatacache/72046
- Excalidraw's file formats: https://deepwiki.com/zsviczian/obsidian-excalidraw-plugin/3.1-file-formats-and-storage
- Custom File Extensions plugin: https://github.com/MeepTech/obsidian-custom-file-extensions-plugin
- Spaced Repetition syntax: https://stephenmwangi.com/obsidian-spaced-repetition/

Not verified: whether Obsidian's bundled CodeMirror versions meet `selfscribe-cm6`'s ranges;
how the Backlinks pane treats a custom view; WebAssembly under iOS Lockdown Mode; whether Sync
needs "other file types" on for `.self`.
