# Browser gate demo

`mermaid.html` is the Phase 2 browser gate: it parses a Selfscribe document with a Mermaid
block, inline math, display math and a small form through the WASM engine, inserts the HTML
and CSS, then calls `hydrate()` from `selfscribe/client`.

## Run

```
pnpm install
pnpm --filter selfscribe build        # wasm/selfscribe_wasm_bg.wasm + dist/
node packages/selfscribe/demo/serve.mjs
```

Open <http://127.0.0.1:5178/> (redirects to `/demo/mermaid.html`). Options:
`--port N`, `--host H` (or `PORT=N`).

`serve.mjs` is a zero-dependency static server rooted at `packages/selfscribe`, so the page
can load `../dist/index.js`, `../dist/client/index.js`, `../wasm/selfscribe_wasm_bg.wasm` (served as
`application/wasm`) and the optional peers from `node_modules`.

## What passes

The status line next to the title reads `PASS` when every Mermaid marker contains an
`<svg>` and every math marker has `data-self-hydrated="done"`, and `FAIL` otherwise; the same
value is on `<body data-gate="pass|fail">` for scripted checks. The buttons exercise
`collect()` and `bind()` on the rendered form (the page parses with `forms: true`, so the
controls are enabled).

`?peers=none` loads the page without an import map for the peers: the Mermaid block stays a
readable `<pre>`, the math stays as TeX text, each marker gets `data-self-hydrated="missing"`,
one console warning is printed per peer, and the status reads `PASS` for that fallback.

## Peers

`mermaid` and `katex` are optional peer dependencies of `selfscribe`. pnpm installs them next
to the package (auto-installed peers, recorded in the lockfile); the page maps the bare
specifiers with an import map:

```
mermaid -> /node_modules/mermaid/dist/mermaid.esm.min.mjs
katex   -> /node_modules/katex/dist/katex.mjs
```

A bundler (Vite, esbuild, webpack) resolves `import('mermaid')` and `import('katex')` in
`selfscribe/client` itself and splits them into lazy chunks. KaTeX renders MathML by default,
which needs no stylesheet; pass `createMathPlugin({ katex: { output: 'htmlAndMathml' } })` and
include `katex/dist/katex.min.css` for the HTML output.
