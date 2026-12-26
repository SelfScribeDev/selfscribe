# Licensing

Selfscribe is two kinds of thing, under two licences.

| What | Where | Licence |
|---|---|---|
| The format, the engine, the packages, the spec, rulebooks and examples | `engine/`, `packages/`, `spec/`, `templates/`, `examples/`, `tools/`, `docs/` | MIT ([LICENSE](LICENSE)) |
| The Selfscribe app and the website | `apps/editor/`, `apps/desktop/`, `apps/site/` | FSL-1.1-MIT (the `LICENSE` in each folder) |

The letters in `packages/selfscribe-font/assets/` come from Geist Mono and Literata, under the
SIL Open Font License (`OFL.txt` beside them), and so is every font the app makes from a document.

**Where the source is.** The format, the engine, the packages, the embed, the docs and the
website are at [github.com/SelfScribeDev/selfscribe](https://github.com/SelfScribeDev/selfscribe),
and the relay at [github.com/SelfScribeDev/relay](https://github.com/SelfScribeDev/relay). The
app's own source (`apps/editor/`, `apps/desktop/`) is not public yet; it will be under the
licence above.

**Build with the engine freely.** Embed it, ship it in a product and sell that product: MIT
lets you.

**Read, change and use the app freely.** The Functional Source License lets you do anything
with the app's code except offer it, or something built from it, as a competing commercial
product. Two years after each version is released, that version becomes MIT too.

**The app is free, every feature of it.** There is no trial, no key and no locked feature, and
the app stays that way. Later there will be a paid service for what needs our servers: hosting
documents and forms online, cloud storage and sync through us. It is a service, not a part of
the app: keeping your own devices in step, directly or through your own relay, stays free.
Donations pay for code signing and for building and testing the app on every system (Windows,
macOS, Linux and Android). People who want to can [donate](https://selfscribe.dev/donate.html).

**Use the command line anywhere.** `self` (`engine/crates/selfscribe-cli`, MIT) turns documents
into web pages and PDFs, checks, tidies and watches them, with the same plugins as the app, on
any computer and with no app installed: in scripts, build pipelines, servers and other people's
tools. It is one program you can copy anywhere, and you may ship it inside your own product.

**Put it on your own pages.** `packages/selfscribe-embed` (MIT) draws TikZ pictures, flow
diagrams, any block of the catalog and whole documents on any web page from one script tag,
and gives tools the same renderers and the flow editor as functions. Build on it freely.
