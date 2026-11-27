// Phase 2 browser gate: parse through WASM, render, hydrate Mermaid and KaTeX.
// Plain ES module, no build step: imports the built package from ../dist.
import { init, parse, render_html } from "../dist/index.js";
import { bind, collect, hydrate, plugins } from "../dist/client/index.js";

const SOURCE = String.raw`~~~ selfscribe
use form
set title Selfscribe browser gate
block   ${"```"} mermaid ... ${"```"}  -> mermaid  verbatim
inline  $_$                  -> math     verbatim
block   $$ ... $$            -> math     verbatim
~~~
# Selfscribe browser gate

${"```"}mermaid
graph TD
  A[Source .self] --> B(WASM engine)
  B --> C{render_html}
  C --> D[Mermaid SVG]
  C --> E[KaTeX math]
${"```"}

Inline math: $e^{i\pi} + 1 = 0$, and a display equation:

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

@scope form
? Your name
[ ] Subscribe
@end
`;

const NO_PEERS = new URLSearchParams(location.search).get("peers") === "none";
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const source = /** @type {HTMLTextAreaElement} */ ($("source"));
const output = $("output");
const status = $("status");

function setStatus(gate, text) {
  document.body.dataset.gate = gate;
  status.textContent = text;
}

async function render() {
  const t0 = performance.now();
  // Registered client plugin names are passed so JS-only plugins get markers (D48).
  const doc = parse(source.value, { path: "demo.self", plugins: plugins(), forms: true });
  let html;
  let css;
  let diagnostics;
  try {
    ({ html, css } = render_html(doc));
    diagnostics = doc.diagnostics;
  } finally {
    doc.free?.();
  }
  const parsed = performance.now() - t0;

  $("self-css").textContent = css;
  output.innerHTML = html;
  $("diagnostics").textContent = diagnostics.length
    ? diagnostics.map((d) => `${d.severity} ${d.file ? `${d.file}:` : ""}${d.line}:${d.col} ${d.message}`).join("\n")
    : "no diagnostics";

  const result = await hydrate(output);
  const total = performance.now() - t0;

  const mermaid = output.querySelectorAll('[data-self-plugin="mermaid"]');
  const math = output.querySelectorAll('[data-self-plugin="math"]');
  const svgs = output.querySelectorAll('[data-self-plugin="mermaid"] svg');
  const mathDone = output.querySelectorAll('[data-self-plugin="math"][data-self-hydrated="done"]');
  const missing = output.querySelectorAll('[data-self-hydrated="missing"]');
  const markers = mermaid.length + math.length;
  // With ?peers=none the gate checks the fallback instead: every marker keeps its static text.
  const pass = NO_PEERS
    ? markers > 0 && missing.length === markers && svgs.length === 0
    : mermaid.length > 0 && svgs.length === mermaid.length && math.length > 0 && mathDone.length === math.length;
  const summary =
    `parse+render ${parsed.toFixed(1)} ms, total ${total.toFixed(0)} ms; ` +
    `mermaid ${svgs.length}/${mermaid.length} SVG, math ${mathDone.length}/${math.length}` +
    (missing.length ? `, ${missing.length} kept static (peer missing)` : "") +
    (result.failed.length - missing.length > 0 ? `, ${result.failed.length - missing.length} failed (see console)` : "");
  setStatus(pass ? "pass" : "fail", `${pass ? "PASS" : "FAIL"}: ${summary}`);
}

async function main() {
  source.value = SOURCE;
  try {
    await init(new URL("../wasm/selfscribe_wasm_bg.wasm", import.meta.url));
  } catch (err) {
    setStatus("fail", `FAIL: could not load the WASM engine (${err}). Run pnpm --filter selfscribe build first.`);
    throw err;
  }
  $("render").addEventListener("click", () => void render().catch(fail));
  $("collect").addEventListener("click", () => {
    $("values").textContent = JSON.stringify(collect(output), null, 2);
  });
  $("bind").addEventListener("click", () => {
    const n = bind(output, { "Your name": "Ada", Subscribe: true });
    $("values").textContent = `bound ${n} controls\n` + JSON.stringify(collect(output), null, 2);
  });
  await render();
}

function fail(err) {
  setStatus("fail", `FAIL: ${err instanceof Error ? err.message : String(err)}`);
  console.error(err);
}

main().catch(fail);
