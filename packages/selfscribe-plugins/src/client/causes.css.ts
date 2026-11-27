/* causes: a fishbone drawn to scale from estimated text widths, and group cards around the effect for phones and for what a fishbone cannot hold. */
export const CSS = `
pre.selfp-causes{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-causes .selfp-cau-root{max-width:900px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-causes .selfp-cau-svg{display:block;height:auto;overflow:visible}
.selfp-causes .selfp-cau-spine{stroke:var(--selfp-fg);stroke-width:2.5;stroke-linecap:round}
.selfp-causes .selfp-cau-head{fill:var(--selfp-fg)}
.selfp-causes .selfp-cau-rib{stroke:var(--cau-c);stroke-width:2;stroke-linecap:round}
.selfp-causes .selfp-cau-bone.is-lit .selfp-cau-rib{stroke-width:3.5}
.selfp-causes .selfp-cau-label{font:650 13px var(--selfp-font);fill:color-mix(in srgb,var(--cau-c) 80%,var(--selfp-fg))}
.selfp-causes .selfp-cau-bone.is-lit .selfp-cau-label{text-decoration:underline}
.selfp-causes .selfp-cau-tick{stroke:color-mix(in srgb,var(--cau-c) 55%,transparent);stroke-width:1.2}
.selfp-causes .selfp-cau-cause{font:400 12px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-causes .selfp-cau-cause.is-lit{font-weight:650}
.selfp-causes .selfp-cau-box{fill:color-mix(in srgb,var(--selfp-accent) 12%,var(--selfp-bg));stroke:var(--selfp-accent);stroke-width:1.5}
.selfp-causes .selfp-cau-etext{font:650 14px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-causes .selfp-cau-grid{display:flex;flex-direction:column;gap:10px}
.selfp-causes .is-bone .selfp-cau-grid{display:none}
.selfp-causes .selfp-cau-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.selfp-causes .selfp-cau-cards:empty{display:none}
.selfp-causes .selfp-cau-card{min-width:0;padding:8px 11px 9px;border-top:3px solid var(--cau-c);border-radius:9px;background:color-mix(in srgb,var(--cau-c) 8%,var(--selfp-bg))}
.selfp-causes .selfp-cau-card.is-lit{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--cau-c) 70%,transparent)}
.selfp-causes .selfp-cau-name{display:block;font:650 12.5px/1.3 var(--selfp-font);color:color-mix(in srgb,var(--cau-c) 80%,var(--selfp-fg));overflow-wrap:anywhere}
.selfp-causes .selfp-cau-list{margin:4px 0 0;padding:0 0 0 16px;font-size:13px}
.selfp-causes .selfp-cau-list li{margin:1px 0;overflow-wrap:anywhere}
.selfp-causes .selfp-cau-list li.is-lit{font-weight:650}
.selfp-causes .selfp-cau-effect{padding:9px 14px 10px;font:650 15px/1.4 var(--selfp-font);text-align:center;overflow-wrap:anywhere;border:1.5px solid var(--selfp-accent);border-radius:10px;background:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-bg))}
.selfp-causes .selfp-cau-effect::before{content:"Effect";display:block;font:600 10.5px/1.5 var(--selfp-font);letter-spacing:.07em;text-transform:uppercase;color:var(--selfp-muted)}
@media (max-width:520px){.selfp-causes .is-bone .selfp-cau-fish{display:none}.selfp-causes .is-bone .selfp-cau-grid{display:flex}.selfp-causes .selfp-cau-effect{order:-1}}
@media print{.selfp-causes .selfp-cau-svg,.selfp-causes .selfp-cau-card,.selfp-causes .selfp-cau-effect{-webkit-print-color-adjust:exact;print-color-adjust:exact}.selfp-causes .selfp-cau-card{break-inside:avoid}}
`;
