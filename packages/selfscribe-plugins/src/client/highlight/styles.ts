/**
 * The code highlighter's stylesheet (D84): token colours from the theme's syntax tokens
 * (docs/design/tokens.md), with fallbacks that follow the page's colour scheme, the bar with
 * the language and the Copy button, and line numbers. Added once per document and per shadow
 * root.
 */

export const HIGHLIGHT_STYLE_ID = "selfscribe-plugins-highlight-css";

const tok = (name: string, token: string, light: string, dark: string) =>
  `--selfhl-${name}:var(${token},light-dark(${light},${dark}));`;

export const HIGHLIGHT_CSS = `
.selfhl,.selfhl-pre{
${tok("k", "--syn-keyword", "#0b5cc4", "#79b8ff")}
${tok("s", "--syn-target", "#16723a", "#8fd18a")}
${tok("n", "--syn-slot", "#b35300", "#ffac60")}
${tok("c", "--syn-comment", "#5f7a55", "#8fa684")}
${tok("f", "--syn-directive", "#8250c4", "#c3a6f0")}
${tok("t", "--syn-style", "#1f6f8b", "#6fc6dd")}
${tok("v", "--syn-attr", "#6f42c1", "#d2a8ff")}
${tok("m", "--syn-modifier", "#8a5a00", "#e3b341")}
${tok("g", "--syn-pattern", "#a3113e", "#ff90ad")}
${tok("e", "--syn-escape", "#946400", "#d7b46a")}
${tok("o", "--syn-mark", "#6a737d", "#8b949e")}
${tok("h", "--syn-heading", "#111418", "#f0f3f6")}
${tok("u", "--syn-link", "#1f5fcc", "#85b4ff")}
${tok("d", "--syn-error", "#c42b1c", "#ff7a70")}
${tok("i", "--ui-success", "#1f7a3d", "#6fcf8f")}
${tok("accent", "--ui-accent", "#3160d8", "#7ea6ff")}
}
.selfhl .selfhl-k{color:var(--selfhl-k)}
.selfhl .selfhl-b{color:var(--selfhl-k);font-style:italic}
.selfhl .selfhl-t{color:var(--selfhl-t)}
.selfhl .selfhl-f{color:var(--selfhl-f)}
.selfhl .selfhl-v,.selfhl .selfhl-a{color:var(--selfhl-v)}
.selfhl .selfhl-s{color:var(--selfhl-s)}
.selfhl .selfhl-e,.selfhl .selfhl-r{color:var(--selfhl-e)}
.selfhl .selfhl-n,.selfhl .selfhl-l{color:var(--selfhl-n)}
.selfhl .selfhl-c{color:var(--selfhl-c);font-style:italic}
.selfhl .selfhl-m{color:var(--selfhl-m)}
.selfhl .selfhl-o,.selfhl .selfhl-p{color:var(--selfhl-o)}
.selfhl .selfhl-g{color:var(--selfhl-g)}
.selfhl .selfhl-x{color:var(--selfhl-t)}
.selfhl .selfhl-h{color:var(--selfhl-h);font-weight:700}
.selfhl .selfhl-u{color:var(--selfhl-u);text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--selfhl-u) 45%,transparent)}
.selfhl .selfhl-i{color:var(--selfhl-i);background:color-mix(in srgb,var(--selfhl-i) 10%,transparent)}
.selfhl .selfhl-d{color:var(--selfhl-d);background:color-mix(in srgb,var(--selfhl-d) 10%,transparent)}
.selfhl .selfhl-em{font-style:italic}
.selfhl .selfhl-st{font-weight:700}
.selfhl-pre.selfhl-pre{position:relative;overflow:visible;color:var(--doc-fg,inherit)}
.selfhl-pre.selfhl-pre>code.selfhl.selfhl{color:var(--doc-fg,inherit)}
.selfhl-pre>code.selfhl{display:block;overflow-x:auto;scrollbar-width:thin}
.selfhl-pre .selfhl-bar{position:absolute;top:6px;right:6px;display:flex;align-items:center;gap:6px;z-index:1;pointer-events:none;user-select:none}
.selfhl-pre .selfhl-bar::before{content:attr(data-label);font:600 10.5px/1 var(--font-ui,system-ui,sans-serif);letter-spacing:.05em;text-transform:uppercase;color:var(--selfhl-o);padding:5px 7px;border-radius:6px;background:var(--doc-code-bg,Canvas);opacity:0;transition:opacity .15s}
.selfhl-pre .selfhl-bar[data-label='']::before{display:none}
.selfhl-pre:hover .selfhl-bar::before,.selfhl-pre:focus-within .selfhl-bar::before,.selfhl-pre .selfhl-bar[data-title]::before{opacity:.85}
.selfhl-pre .selfhl-bar[data-title]::before{text-transform:none;letter-spacing:0;font-weight:500;font-family:var(--font-mono,ui-monospace,monospace)}
.selfhl-pre .selfhl-copy{pointer-events:auto;display:grid;place-items:center;width:26px;height:26px;padding:0;border-radius:6px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:var(--doc-code-bg,Canvas);color:var(--selfhl-o);cursor:pointer;opacity:0;transition:opacity .15s,color .15s,border-color .15s}
.selfhl-pre:hover .selfhl-copy,.selfhl-pre .selfhl-copy:focus-visible,.selfhl-pre .selfhl-copy[data-state=done]{opacity:1}
@media (hover:none){.selfhl-pre .selfhl-copy{opacity:.8}}
.selfhl-pre .selfhl-copy:hover{color:var(--selfhl-accent);border-color:color-mix(in srgb,var(--selfhl-accent) 45%,transparent)}
.selfhl-pre .selfhl-copy:focus-visible{outline:2px solid var(--selfhl-accent);outline-offset:1px}
.selfhl-pre .selfhl-copy[data-state=done]{color:var(--selfhl-i);border-color:color-mix(in srgb,var(--selfhl-i) 45%,transparent)}
.selfhl-pre .selfhl-copy svg{width:14px;height:14px;display:block}
.selfhl-pre .selfhl-copy .selfhl-ok,.selfhl-pre .selfhl-copy[data-state=done] .selfhl-clip{display:none}
.selfhl-pre .selfhl-copy[data-state=done] .selfhl-ok{display:block}
.selfhl-pre.selfhl-has-title{padding-top:2.1em}
.selfhl-pre.selfhl-has-title .selfhl-bar{left:10px;right:6px;justify-content:space-between}
.selfhl-numbered>code{counter-reset:selfhl}
.selfhl .selfhl-line{display:inline-block;min-width:100%;box-sizing:border-box}
.selfhl-numbered .selfhl-line{counter-increment:selfhl}
.selfhl-numbered .selfhl-line::before{content:counter(selfhl);display:inline-block;width:2.2em;margin:0 .9em 0 -.2em;text-align:right;color:var(--selfhl-o);opacity:.5;user-select:none;-webkit-user-select:none;font-variant-numeric:tabular-nums}
.selfhl .selfhl-mark{background:color-mix(in srgb,var(--selfhl-accent) 12%,transparent);box-shadow:inset 3px 0 0 color-mix(in srgb,var(--selfhl-accent) 70%,transparent)}
`;

/** Adds the stylesheet to `el`'s document, and to its shadow root when it has one. */
export function ensureHighlightStyles(el: Element): void {
  const doc = el.ownerDocument;
  const add = (parent: ParentNode & Node): void => {
    if (parent.querySelector?.(`style#${HIGHLIGHT_STYLE_ID}`)) return;
    const style = doc.createElement("style");
    style.id = HIGHLIGHT_STYLE_ID;
    style.setAttribute("data-selfscribe-plugins", "highlight");
    style.textContent = HIGHLIGHT_CSS;
    parent.appendChild(style);
  };
  if (!doc.getElementById(HIGHLIGHT_STYLE_ID)) add(doc.head ?? doc.documentElement);
  const root = el.getRootNode();
  if (root !== doc && (root as Node).nodeType === 11) add(root as ShadowRoot);
}
