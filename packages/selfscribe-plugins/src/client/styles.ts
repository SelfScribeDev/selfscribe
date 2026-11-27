/**
 * The plugins' stylesheet, injected once per document (idempotent) so any host, the site
 * included, gets the same look. Colours come from the theme tokens (docs/design/tokens.md)
 * with fallbacks derived from `currentColor`, so output fits pages without tokens too.
 */

export const STYLE_ID = "selfscribe-plugins-css";

const series = Array.from({ length: 8 }, (_, i) => {
  const n = i + 1;
  return [
    `.selfp-s${n}{--selfp-c:var(--selfp-c${n})}`,
  ].join("");
}).join("");

import { MORE_CSS } from "./styles-more.js";
import { MAP_CSS } from "./styles-map.js";
import { SKETCH_CSS } from "./styles-sketch.js";
import { MERMAID_ROLES_CSS } from "./mermaid-roles.js";

export const CSS_BASE = `
.selfp{
  --selfp-fg:var(--doc-fg,currentColor);
  --selfp-heading:var(--doc-heading,var(--selfp-fg));
  --selfp-muted:var(--doc-muted,color-mix(in srgb,currentColor 62%,transparent));
  --selfp-border:var(--doc-border,color-mix(in srgb,currentColor 16%,transparent));
  --selfp-bg:var(--doc-bg,Canvas);
  --selfp-panel:color-mix(in srgb,var(--selfp-bg) 96.5%,var(--selfp-fg));
  --selfp-well:var(--doc-code-bg,color-mix(in srgb,currentColor 5%,transparent));
  --selfp-accent:var(--ui-accent,var(--doc-link,#3b6fd8));
  --selfp-accent-fg:var(--ui-accent-fg,#fff);
  --selfp-danger:var(--ui-danger,#c62828);
  --selfp-warning:var(--ui-warning,#a86b00);
  --selfp-font:var(--doc-font-blocks,var(--font-ui,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif));
  --selfp-mono:var(--font-mono,ui-monospace,"Cascadia Code",Menlo,Consolas,monospace);
  --selfp-radius:var(--radius,8px);
  --selfp-shadow:0 1px 2px color-mix(in srgb,var(--selfp-fg) 6%,transparent),0 4px 16px -8px color-mix(in srgb,var(--selfp-fg) 14%,transparent);
}
[data-self-plugin].selfp{display:block;margin:1.35em 0;font-style:normal}
pre[data-self-plugin].selfp{font:inherit;color:inherit;background:none;border:0;padding:0;white-space:normal;overflow:visible;border-radius:0}
.selfp .selfp-figure{margin:0;padding:0;border:0;background:none}
.selfp .selfp-canvas{display:flex;justify-content:center;overflow-x:auto;padding:22px 20px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel)}
.selfp .selfp-canvas>svg{max-width:100%;height:auto;flex:0 1 auto}
.selfp-sr-only,.selfp table.selfp-sr-only{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;white-space:nowrap!important;border:0!important}

/* ------------------------------------------------ cards: loading, notes, errors */
.selfp .selfp-card{font:13.5px/1.5 var(--selfp-font);color:var(--selfp-fg);border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 2px);background:var(--selfp-panel);padding:12px 14px 12px;box-shadow:var(--selfp-shadow)}
.selfp .selfp-card-error{border-color:color-mix(in srgb,var(--selfp-danger) 38%,var(--selfp-border));background:color-mix(in srgb,var(--selfp-danger) 5%,var(--selfp-panel));box-shadow:inset 3px 0 0 var(--selfp-danger)}
.selfp .selfp-card-head{display:flex;align-items:center;gap:8px;font-weight:600;color:var(--selfp-heading)}
.selfp .selfp-card-error .selfp-card-head{color:var(--selfp-danger)}
.selfp .selfp-card-head .selfp-icon{flex:none;width:16px;height:16px}
.selfp .selfp-card-msg{margin:6px 0 0;color:var(--selfp-fg);font-size:13px}
.selfp[data-selfp-rewritten]::after{content:"Written in a notation of this document's own. Change it in the text.";display:block;margin-top:4px;font:12px/1.4 var(--selfp-font,inherit);color:var(--selfp-muted,currentColor);opacity:.75}
.selfp pre.selfp-card-msg{white-space:pre-wrap;font:12px/1.5 var(--selfp-mono);background:none;border:0;padding:0;color:var(--selfp-fg)}
.selfp .selfp-card-actions{display:flex;gap:8px;margin-top:10px}
.selfp .selfp-source{margin:10px 0 0;padding:8px 0;font:12px/1.55 var(--selfp-mono);color:var(--selfp-fg);background:var(--selfp-well);border:1px solid var(--selfp-border);border-radius:var(--selfp-radius);overflow-x:auto;max-height:22em;counter-reset:selfp-line;white-space:pre}
.selfp .selfp-source code{display:block;padding:0;background:none;font:inherit;color:inherit;border:0}
.selfp .selfp-line{display:block;padding:0 12px 0 0;counter-increment:selfp-line}
.selfp .selfp-line::before{content:counter(selfp-line);display:inline-block;width:2.6em;padding-right:1em;text-align:right;color:var(--selfp-muted);opacity:.6;user-select:none}
.selfp .selfp-line-bad{background:color-mix(in srgb,var(--selfp-danger) 13%,transparent);box-shadow:inset 2px 0 0 var(--selfp-danger)}
.selfp .selfp-line-bad::before{color:var(--selfp-danger);opacity:1}
.selfp .selfp-spinner{flex:none;width:14px;height:14px;border-radius:50%;border:2px solid color-mix(in srgb,var(--selfp-accent) 25%,transparent);border-top-color:var(--selfp-accent);animation:selfp-spin .8s linear infinite}
.selfp .selfp-card-loading .selfp-card-head{color:var(--selfp-muted);font-weight:500}
@keyframes selfp-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.selfp .selfp-spinner{animation-duration:2.4s}}
.selfp .selfp-button{display:inline-flex;align-items:center;gap:6px;font:600 12.5px/1 var(--selfp-font);padding:7px 12px;border-radius:999px;border:1px solid var(--selfp-border);background:var(--selfp-bg);color:var(--selfp-fg);cursor:pointer;transition:background .15s,transform .15s,box-shadow .15s}
.selfp .selfp-button .selfp-icon{width:13px;height:13px}
.selfp .selfp-button-primary{background:var(--selfp-accent);border-color:transparent;color:var(--selfp-accent-fg);box-shadow:0 1px 2px color-mix(in srgb,var(--selfp-accent) 40%,transparent)}
.selfp .selfp-button-primary .selfp-icon{fill:currentColor;stroke:none}
.selfp .selfp-button:hover{transform:translateY(-1px)}
.selfp .selfp-button:focus-visible,.selfp .selfp-legend-item:focus-visible,.selfp a:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp .selfp-button[disabled]{opacity:.6;cursor:progress}

/* ------------------------------------------------ mermaid */
.selfp.selfp-mermaid.self-mermaid-rendered{display:flex;justify-content:center;overflow-x:auto;padding:22px 20px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);line-height:1.2}
.selfp.selfp-mermaid.self-mermaid-rendered>svg{max-width:100%;height:auto}
.selfp.selfp-mermaid:not(.self-mermaid-rendered):not(.selfp-failed){white-space:pre;font:12.5px/1.5 var(--selfp-mono);color:var(--selfp-muted);padding:14px 16px;border:1px dashed var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px)}
${MERMAID_ROLES_CSS}

/* ------------------------------------------------ math display */
.self-math-display{display:block;overflow-x:auto;overflow-y:hidden;margin:1em 0;padding:.2em 0;text-align:center}
.self-math-display math{font-size:1.12em}

/* ------------------------------------------------ chart */
.selfp-chart{
  --selfp-c1:var(--ui-accent,#4c6ef5);--selfp-c2:var(--ui-success,#2e9d5b);--selfp-c3:var(--ui-warning,#d9901a);--selfp-c4:var(--syn-directive,#8e5cc2);
  --selfp-c5:var(--syn-style,#1f8a9e);--selfp-c6:var(--ui-danger,#d64545);--selfp-c7:var(--ui-info,#2f80ed);--selfp-c8:var(--syn-attr,#a07c2c);
  --selfp-on-c:var(--doc-bg,#fff);
}
.selfp-chart .selfp-pal-vivid{--selfp-c1:#2563eb;--selfp-c2:#f97316;--selfp-c3:#10b981;--selfp-c4:#e11d48;--selfp-c5:#8b5cf6;--selfp-c6:#eab308;--selfp-c7:#06b6d4;--selfp-c8:#db2777;--selfp-on-c:#fff}
.selfp-chart .selfp-pal-pastel{--selfp-c1:#8fb8ed;--selfp-c2:#f6b38a;--selfp-c3:#94d3ac;--selfp-c4:#f2a1b4;--selfp-c5:#c3b1e8;--selfp-c6:#efd27f;--selfp-c7:#8fd3dc;--selfp-c8:#e3b0d4;--selfp-on-c:#23262b}
.selfp-chart .selfp-pal-mono{--selfp-c1:var(--selfp-accent);--selfp-c2:color-mix(in srgb,var(--selfp-accent) 72%,var(--selfp-bg));--selfp-c3:color-mix(in srgb,var(--selfp-accent) 50%,var(--selfp-bg));--selfp-c4:color-mix(in srgb,var(--selfp-accent) 34%,var(--selfp-bg));--selfp-c5:color-mix(in srgb,var(--selfp-accent) 82%,var(--selfp-fg));--selfp-c6:color-mix(in srgb,var(--selfp-accent) 60%,var(--selfp-fg));--selfp-c7:color-mix(in srgb,var(--selfp-accent) 22%,var(--selfp-bg));--selfp-c8:color-mix(in srgb,var(--selfp-accent) 44%,var(--selfp-fg))}
${series}
.selfp-chart .selfp-chart-figure{padding:18px 20px 14px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);font-family:var(--selfp-font);position:relative}
.selfp-chart .selfp-chart-head{margin:0 0 6px}
.selfp-chart .selfp-chart-title{font:650 15.5px/1.3 var(--selfp-font);color:var(--selfp-heading);letter-spacing:-.01em}
.selfp-chart .selfp-chart-subtitle{font:13px/1.4 var(--selfp-font);color:var(--selfp-muted);margin-top:2px}
.selfp-chart .selfp-chart-caption{font:12px/1.4 var(--selfp-font);color:var(--selfp-muted);margin-top:6px}
.selfp-chart .selfp-chart-plot{margin-top:6px}
.selfp-chart svg{display:block;width:100%;height:auto;overflow:visible;font-family:var(--selfp-font)}
.selfp-chart .selfp-axis text{font-size:11px;fill:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-chart .selfp-axis-title{font-size:11.5px;font-weight:600;fill:var(--selfp-muted)}
.selfp-chart .selfp-grid{stroke:var(--selfp-border);stroke-width:1;stroke-dasharray:2 4}
.selfp-chart .selfp-zero{stroke:color-mix(in srgb,var(--selfp-fg) 38%,transparent);stroke-width:1}
.selfp-chart .selfp-bar,.selfp-chart .selfp-slice{fill:var(--selfp-c);transition:opacity .18s,filter .18s}
.selfp-chart .selfp-seg,.selfp-chart .selfp-slice{stroke:var(--selfp-panel);stroke-width:1.5;paint-order:stroke}
.selfp-chart .selfp-slice{stroke-width:2.5;stroke-linejoin:round}
.selfp-chart .selfp-bar:hover,.selfp-chart .selfp-slice:hover{filter:brightness(1.08) saturate(1.1)}
.selfp-chart .selfp-line{fill:none;stroke:var(--selfp-c);stroke-width:2.4;stroke-linejoin:round;stroke-linecap:round}
.selfp-chart .selfp-stop-top{stop-color:var(--selfp-c);stop-opacity:.34}
.selfp-chart .selfp-stop-bottom{stop-color:var(--selfp-c);stop-opacity:.03}
.selfp-chart .selfp-kind-area .selfp-series .selfp-line{stroke-width:2}
.selfp-chart .selfp-dot{fill:var(--selfp-c);stroke:var(--selfp-panel);stroke-width:2;transition:r .15s}
.selfp-chart .selfp-dot:hover{r:5.5}
.selfp-chart .selfp-point{fill:var(--selfp-c);fill-opacity:.72;stroke:var(--selfp-c);stroke-width:1.2;transition:fill-opacity .15s}
.selfp-chart .selfp-point:hover{fill-opacity:1}
.selfp-chart .selfp-value{font-size:10.5px;font-weight:600;fill:var(--selfp-fg);font-variant-numeric:tabular-nums}
.selfp-chart .selfp-slice-label{font-size:12px;font-weight:700;fill:var(--selfp-on-c);pointer-events:none}
.selfp-chart .selfp-donut-total{font-size:26px;font-weight:700;fill:var(--selfp-heading);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.selfp-chart .selfp-donut-label{font-size:11.5px;fill:var(--selfp-muted);text-transform:uppercase;letter-spacing:.08em}
.selfp-chart .selfp-off{opacity:.1}
.selfp-chart .selfp-legend{display:flex;flex-wrap:wrap;gap:4px 6px;list-style:none;margin:4px 0 0;padding:0}
.selfp-chart .selfp-legend>li{margin:0;padding:0}
.selfp-chart .selfp-legend-item{display:inline-flex;align-items:center;gap:7px;font:500 12.5px/1 var(--selfp-font);color:var(--selfp-fg);background:none;border:1px solid transparent;border-radius:999px;padding:5px 9px 5px 7px;cursor:pointer;transition:background .15s,opacity .15s}
.selfp-chart .selfp-legend-item:hover{background:color-mix(in srgb,var(--selfp-fg) 6%,transparent)}
.selfp-chart .selfp-legend-item[aria-pressed=false]{opacity:.45}
.selfp-chart .selfp-legend-item[aria-pressed=false] .selfp-swatch{background:transparent;box-shadow:inset 0 0 0 1.5px var(--selfp-c)}
.selfp-chart .selfp-swatch{width:10px;height:10px;border-radius:3px;background:var(--selfp-c);flex:none}
.selfp-chart .selfp-legend-value{color:var(--selfp-muted);font-variant-numeric:tabular-nums;margin-left:auto;padding-left:10px}
.selfp-chart .selfp-pie-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:12px 36px}
.selfp-chart .selfp-pie-wrap{flex:0 1 260px;min-width:180px}
.selfp-chart .selfp-legend-pie{flex-direction:column;flex:0 1 260px;gap:2px}
.selfp-chart .selfp-legend-pie .selfp-legend-item{width:100%}

/* ------------------------------------------------ graphviz and nomnoml: recolour the defaults */
.selfp-graphviz svg text{font-family:var(--selfp-font)}
.selfp-graphviz svg [stroke="black"],.selfp-graphviz svg [stroke="#000000"]{stroke:color-mix(in srgb,var(--selfp-fg) 62%,transparent)}
.selfp-graphviz svg .edge [stroke="black"],.selfp-graphviz svg .edge [stroke="#000000"]{stroke:var(--selfp-muted)}
.selfp-graphviz svg .edge [fill="black"],.selfp-graphviz svg .edge [fill="#000000"]{fill:var(--selfp-muted)}
.selfp-graphviz svg .node [fill="none"]{fill:color-mix(in srgb,var(--selfp-accent) 9%,var(--selfp-bg))}
.selfp-graphviz svg .cluster [fill="none"]{fill:color-mix(in srgb,var(--selfp-fg) 3%,transparent)}
.selfp-graphviz svg .cluster [stroke="black"]{stroke:var(--selfp-border);stroke-dasharray:4 3}
.selfp-graphviz svg [fill="white"],.selfp-graphviz svg [fill="#ffffff"]{fill:var(--selfp-bg)}
.selfp-graphviz svg text[fill="black"],.selfp-graphviz svg text:not([fill]){fill:var(--selfp-fg)}
.selfp-uml svg [stroke="#33322E" i]{stroke:color-mix(in srgb,var(--selfp-fg) 64%,transparent)}
.selfp-uml svg [fill="#33322E" i]{fill:var(--selfp-fg)}
.selfp-uml svg [fill="#eee8d5" i]{fill:color-mix(in srgb,var(--selfp-accent) 13%,var(--selfp-bg))}
.selfp-uml svg [fill="#fdf6e3" i]{fill:var(--selfp-bg)}
.selfp-uml svg path[fill="none"]{fill:none}

/* ------------------------------------------------ music */
.selfp-music .selfp-score{display:flex;flex-direction:column;gap:12px}
.selfp-music .selfp-score-page{display:block;padding:14px 18px;color:var(--selfp-fg)}
.selfp-music .selfp-score-page svg{display:block;width:100%;height:auto;color:var(--selfp-fg)}
.selfp-music .abcjs-title{font-weight:600}
.selfp-music .selfp-warnings{font:12.5px/1.45 var(--selfp-font);color:var(--selfp-muted);border:0;padding:0 4px;margin:0}
.selfp-music .selfp-warnings>summary{cursor:pointer;color:var(--selfp-warning)}
.selfp-music .selfp-warnings ul{margin:4px 0 0;padding-left:1.2em}

/* ------------------------------------------------ qr */
.selfp-qr .selfp-qr-figure{display:inline-flex;flex-direction:column;align-items:center;gap:8px;margin:0}
.selfp-qr .selfp-qr-tile{padding:10px;background:#fff;border-radius:calc(var(--selfp-radius) + 6px);box-shadow:0 0 0 1px var(--selfp-border),var(--selfp-shadow);line-height:0}
.selfp-qr .selfp-qr-svg{display:block;height:auto;max-width:100%}
.selfp-qr .selfp-qr-bg{fill:#fff}
.selfp-qr .selfp-qr-fg{fill:#111418}
.selfp-qr .selfp-qr-caption{font:12.5px/1.35 var(--selfp-font);color:var(--selfp-muted);width:0;min-width:100%;text-align:center;overflow-wrap:anywhere}
.selfp-qr .selfp-qr-caption a{color:var(--doc-link,var(--selfp-accent));text-decoration:none}
.selfp-qr .selfp-qr-caption a:hover{text-decoration:underline}

/* ------------------------------------------------ embed */
.selfp-embed.selfp-embed-text{font-family:var(--selfp-mono);font-size:.9em;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-embed .selfp-embed-card{display:flex;align-items:center;gap:14px;padding:16px 18px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:linear-gradient(135deg,color-mix(in srgb,var(--selfp-accent) 7%,var(--selfp-panel)),var(--selfp-panel) 60%);font-family:var(--selfp-font);box-shadow:var(--selfp-shadow)}
.selfp-embed .selfp-embed-video{aspect-ratio:16/9;max-height:420px;flex-direction:column;justify-content:center;text-align:center;gap:10px;background:radial-gradient(120% 90% at 50% 40%,color-mix(in srgb,var(--selfp-accent) 16%,var(--selfp-panel)),var(--selfp-panel) 70%)}
.selfp-embed .selfp-embed-video .selfp-embed-text-col{flex:none;max-width:100%}
.selfp-embed .selfp-embed-video .selfp-embed-badge{width:56px;height:56px;border-radius:50%}
.selfp-embed .selfp-embed-video .selfp-embed-note{justify-content:center}
.selfp-embed .selfp-embed-badge{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:color-mix(in srgb,var(--selfp-accent) 14%,var(--selfp-bg));color:var(--selfp-accent)}
.selfp-embed .selfp-embed-badge .selfp-icon{width:22px;height:22px}
.selfp-embed .selfp-embed-video .selfp-embed-badge{cursor:pointer;background:var(--selfp-accent);color:var(--selfp-accent-fg);box-shadow:0 6px 20px -6px color-mix(in srgb,var(--selfp-accent) 60%,transparent)}
.selfp-embed .selfp-embed-video .selfp-embed-badge .selfp-icon{fill:currentColor;stroke:none;margin-left:3px}
.selfp-embed .selfp-embed-text-col{flex:1;min-width:0}
.selfp-embed .selfp-embed-site{font:650 14.5px/1.3 var(--selfp-font);color:var(--selfp-heading)}
.selfp-embed .selfp-embed-url{font:12px/1.4 var(--selfp-mono);color:var(--selfp-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.selfp-embed .selfp-embed-note{font:12px/1.4 var(--selfp-font);color:var(--selfp-muted);margin-top:6px;display:flex;align-items:center;gap:5px}
.selfp-embed .selfp-embed-actions{flex:none;display:flex;align-items:center;gap:10px}
.selfp-embed .selfp-embed-open{display:inline-flex;align-items:center;gap:5px;font:500 12.5px/1 var(--selfp-font);color:var(--selfp-muted);text-decoration:none}
.selfp-embed .selfp-embed-open:hover{color:var(--selfp-fg)}
.selfp-embed .selfp-embed-open .selfp-icon{width:13px;height:13px}
.selfp-embed .selfp-embed-loaded{border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);overflow:hidden;background:var(--selfp-panel)}
.selfp-embed .selfp-embed-frame{display:block;width:100%;border:0;background:var(--selfp-well)}
.selfp-embed .selfp-embed-bar{display:flex;align-items:center;gap:10px;padding:7px 12px;border-top:1px solid var(--selfp-border);font-family:var(--selfp-font)}
.selfp-embed .selfp-embed-bar .selfp-embed-site{font-size:12.5px}
.selfp-embed .selfp-embed-bar .selfp-embed-url{flex:1;min-width:0;margin:0}
@media (max-width:560px){.selfp-embed .selfp-embed-card{flex-wrap:wrap}.selfp-embed .selfp-embed-actions{width:100%}}

/* ------------------------------------------------ html */
.selfp-html .selfp-html-figure{position:relative;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);padding:14px 16px;background:var(--selfp-bg)}
.selfp-html .selfp-html-frame{display:block;width:100%;height:120px;border:0;background:transparent}
.selfp-html .selfp-html-frame:not(.selfp-html-sized){resize:vertical;overflow:auto}
.selfp-html .selfp-html-badge{position:absolute;top:-9px;right:12px;font:600 10px/1 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;color:var(--selfp-muted);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:999px;padding:3px 7px}

/* ------------------------------------------------ latex */
.selfp-latex .selfp-latex-figure{display:flex;flex-direction:column;align-items:center;gap:14px}
.selfp-latex .selfp-latex-sheet{max-width:100%;overflow-x:auto;text-align:center}
.selfp-latex .selfp-latex-page{display:inline-block;max-width:100%;height:auto;border-radius:0;vertical-align:top}
.selfp-latex[data-selfp-scheme=dark] .selfp-latex-page{filter:invert(1) hue-rotate(180deg) brightness(.92)}
.selfp-latex .selfp-latex-formula{max-width:100%;overflow-x:auto;text-align:center}
.selfp-latex .selfp-latex-formula math{font-size:1.12em}
.selfp-latex .selfp-latex-note{display:flex;align-items:center;gap:6px;font:12px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-latex .selfp-latex-note .selfp-icon{width:13px;height:13px}
`;

export const CSS = CSS_BASE + MORE_CSS + MAP_CSS + SKETCH_CSS;

/** Adds the stylesheet to `doc` once, and to `el`'s shadow root when it is in one. */
export function ensureStyles(doc: Document, el?: Element): void {
  const add = (parent: ParentNode & Node): void => {
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.setAttribute("data-selfscribe-plugins", "base");
    style.textContent = CSS;
    parent.appendChild(style);
  };
  if (!doc.getElementById(STYLE_ID)) add(doc.head ?? doc.documentElement);
  const root = el?.getRootNode();
  if (root && root !== doc && root.nodeType === 11 && !(root as ShadowRoot).querySelector(`style#${STYLE_ID}`)) add(root as ShadowRoot);
}
