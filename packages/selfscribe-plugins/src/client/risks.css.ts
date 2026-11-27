/** `risks`: a heat grid banded green to red by score, numbered dots with arrows for moved risks, a small key, and the register in rows under it. */
export const CSS = `
pre.selfp-risks{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-risks .is-low{--rk-c:var(--ui-success,#2e9d5b)}
.selfp-risks .is-medium{--rk-c:var(--ui-warning,#c98a1a)}
.selfp-risks .is-high{--rk-c:color-mix(in srgb,var(--ui-warning,#c98a1a) 45%,var(--ui-danger,#d64545))}
.selfp-risks .is-extreme{--rk-c:var(--ui-danger,#d64545)}
.selfp-risks .selfp-rk-top{display:flex;flex-wrap:wrap;align-items:center;gap:14px 32px;margin-bottom:16px}
.selfp-risks .selfp-rk-map{display:block;flex:0 1 368px;width:368px;max-width:100%;min-width:0;height:auto;font-family:var(--selfp-font);overflow:visible}
.selfp-risks .selfp-rk-cell{fill:color-mix(in srgb,var(--rk-c) 22%,var(--selfp-bg));stroke:color-mix(in srgb,var(--rk-c) 38%,transparent);stroke-width:1}
.selfp-risks .selfp-rk-axis{fill:var(--selfp-muted);font-size:11px;font-weight:500}
.selfp-risks .selfp-rk-axis.is-name{fill:var(--selfp-fg);font-size:11.5px;font-weight:600}
.selfp-risks .selfp-rk-dot{outline:none}
.selfp-risks .selfp-rk-dot circle{fill:var(--selfp-fg);stroke:var(--selfp-bg);stroke-width:1.5}
.selfp-risks .selfp-rk-dot text{fill:var(--selfp-bg);font-weight:650;font-variant-numeric:tabular-nums}
.selfp-risks .selfp-rk-dot.is-lit circle{fill:var(--selfp-accent)}
.selfp-risks .selfp-rk-dot.is-lit text{fill:var(--selfp-accent-fg,var(--selfp-bg))}
.selfp-risks .has-lit .selfp-rk-dot:not(.is-lit) circle{fill:color-mix(in srgb,var(--selfp-fg) 42%,var(--selfp-bg))}
.selfp-risks .selfp-rk-dot:focus-visible circle{stroke:var(--selfp-accent);stroke-width:2.5}
.selfp-risks .selfp-rk-ghost circle{fill:color-mix(in srgb,var(--selfp-bg) 55%,transparent);stroke:color-mix(in srgb,var(--selfp-fg) 50%,transparent);stroke-width:1.2;stroke-dasharray:2.2 1.8}
.selfp-risks .selfp-rk-ghost text{fill:var(--selfp-muted);font-weight:600}
.selfp-risks .selfp-rk-arrow{stroke:color-mix(in srgb,var(--selfp-fg) 55%,transparent);stroke-width:1.3}
.selfp-risks .selfp-rk-head{fill:color-mix(in srgb,var(--selfp-fg) 55%,transparent)}
.selfp-risks .selfp-rk-key{display:flex;flex-direction:column;gap:6px;margin:0;padding:0;list-style:none;font:12.5px/1.3 var(--selfp-font);color:var(--selfp-fg)}
.selfp-risks .selfp-rk-key li{display:flex;align-items:center;gap:8px;margin:0}
.selfp-risks .selfp-rk-key b{font-weight:650;font-variant-numeric:tabular-nums}
.selfp-risks .selfp-rk-swatch{flex:none;width:12px;height:12px;border-radius:3px;background:color-mix(in srgb,var(--rk-c) 45%,var(--selfp-bg));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rk-c) 65%,transparent)}
.selfp-risks .selfp-rk-ring{flex:none;width:11px;height:11px;border-radius:50%;border:1.2px dashed color-mix(in srgb,var(--selfp-fg) 50%,transparent)}
.selfp-risks .selfp-rk-moved{color:var(--selfp-muted);margin-top:4px}
.selfp-risks .selfp-rk-reg{display:grid;grid-template-columns:var(--rk-cols);column-gap:14px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg);max-width:900px}
.selfp-risks .selfp-rk-row,.selfp-risks .selfp-rk-head{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:baseline;padding:8px 4px;border-bottom:1px solid var(--selfp-border)}
.selfp-risks .selfp-rk-head{padding-top:0;font-size:11.5px;font-weight:600;letter-spacing:.03em;color:var(--selfp-muted);border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 22%,transparent)}
.selfp-risks .selfp-rk-row:last-child{border-bottom:0}
.selfp-risks .selfp-rk-num{text-align:right;font-size:12.5px;font-weight:600;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-risks .selfp-rk-name{font-weight:550;overflow-wrap:anywhere}
.selfp-risks .selfp-rk-rate{display:flex;flex-direction:column;align-items:flex-start;gap:2px}
.selfp-risks .selfp-rk-pill{padding:1px 9px;border-radius:999px;white-space:nowrap;font-size:12px;font-weight:650;font-variant-numeric:tabular-nums;color:color-mix(in srgb,var(--rk-c) 70%,var(--selfp-fg));background:color-mix(in srgb,var(--rk-c) 20%,var(--selfp-bg));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rk-c) 45%,transparent)}
.selfp-risks .selfp-rk-was{font-size:11.5px;color:var(--selfp-muted);white-space:nowrap}
.selfp-risks .selfp-rk-act{font-size:13px;overflow-wrap:anywhere}
.selfp-risks .selfp-rk-owner{font-size:13px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-risks .selfp-rk-who{display:none}
.selfp-risks .selfp-rk-row.is-lit{background:color-mix(in srgb,var(--selfp-accent) 8%,var(--selfp-bg));border-radius:7px}
.selfp-risks .selfp-rk-row.is-lit .selfp-rk-name{font-weight:650}
.selfp-risks .selfp-rk-row.is-lit .selfp-rk-num{color:var(--selfp-accent)}
@media (max-width:520px){.selfp-risks .selfp-rk-key{flex-direction:row;flex-wrap:wrap;gap:5px 14px}.selfp-risks .selfp-rk-reg{grid-template-columns:1.6em minmax(0,1fr) max-content;column-gap:10px}.selfp-risks .selfp-rk-head{display:none}.selfp-risks .selfp-rk-act,.selfp-risks .selfp-rk-owner{grid-column:2/-1;margin-top:3px}.selfp-risks .selfp-rk-who{display:inline;color:var(--selfp-muted)}.selfp-risks .selfp-rk-owner{color:var(--selfp-fg)}}
@media print{.selfp-risks .selfp-rk-map,.selfp-risks .selfp-rk-pill,.selfp-risks .selfp-rk-swatch,.selfp-risks .selfp-rk-row.is-lit{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
