/** `range`: a row a measure; its name, a banded track with a pin at the value, the value and its band. */
export const CSS = `
pre.selfp-range{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-range .selfp-rg-grid{display:grid;grid-template-columns:fit-content(15em) minmax(140px,1fr) max-content;column-gap:16px;row-gap:2px;max-width:760px;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-range .selfp-rg-row{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:start;padding:8px 8px 6px;border-radius:9px;outline:0}
.selfp-range .selfp-rg-row:focus-visible{box-shadow:0 0 0 2px var(--selfp-accent)}
.selfp-range .selfp-rg-row.is-lit{background:color-mix(in srgb,var(--selfp-accent) 7%,var(--selfp-bg))}
.selfp-range .selfp-rg-row.is-lit .selfp-rg-name{font-weight:650}
.selfp-range .selfp-rg-name{padding-top:3px;font-weight:550;overflow-wrap:anywhere;min-width:0}
.selfp-range .selfp-rg-note{display:block;font-size:12px;font-weight:400;color:var(--selfp-muted)}
.selfp-range .selfp-rg-scale{min-width:0}
.selfp-range .selfp-rg-track{position:relative;height:24px}
.selfp-range .selfp-rg-bands{position:absolute;inset:0;border-radius:7px;overflow:hidden;background:color-mix(in srgb,var(--selfp-fg) 5%,var(--selfp-bg))}
.selfp-range .selfp-rg-band{position:absolute;top:0;bottom:0;box-sizing:border-box;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap;border-left:1.5px solid var(--selfp-bg);font:500 11px/1 var(--selfp-font);color:color-mix(in srgb,var(--rg-c) 70%,var(--selfp-fg));background:color-mix(in srgb,var(--rg-c) 15%,var(--selfp-bg))}
.selfp-range .is-good{--rg-c:var(--ui-success,#2e9d5b)}
.selfp-range .is-warn{--rg-c:var(--ui-warning,#c98a1a)}
.selfp-range .is-bad{--rg-c:var(--ui-danger,#d64545)}
.selfp-range .is-plain{--rg-c:var(--selfp-muted)}
.selfp-range .selfp-rg-band.is-plain:nth-child(even){background:color-mix(in srgb,var(--rg-c) 9%,var(--selfp-bg))}
.selfp-range .selfp-rg-band.is-here{background:color-mix(in srgb,var(--rg-c) 34%,var(--selfp-bg));font-weight:650;color:color-mix(in srgb,var(--rg-c) 55%,var(--selfp-fg))}
.selfp-range .selfp-rg-pin{position:absolute;top:-5px;bottom:-5px;width:4px;margin-left:-2px;border-radius:2px;background:var(--selfp-fg);box-shadow:0 0 0 2px var(--selfp-bg)}
.selfp-range .selfp-rg-edges{position:relative;height:15px;margin-top:6px;font:11px/1 var(--selfp-font);color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-range .selfp-rg-edge{position:absolute;top:0;transform:translateX(-50%);white-space:nowrap}
.selfp-range .selfp-rg-edge.is-first{transform:none}
.selfp-range .selfp-rg-edge.is-last{transform:translateX(-100%)}
.selfp-range .selfp-rg-value{display:flex;flex-direction:column;align-items:flex-end;gap:3px;padding-top:2px;white-space:nowrap}
.selfp-range .selfp-rg-said{font-weight:650;font-variant-numeric:tabular-nums}
.selfp-range .selfp-rg-which{padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;color:color-mix(in srgb,var(--rg-c) 80%,var(--selfp-fg));background:color-mix(in srgb,var(--rg-c) 16%,var(--selfp-bg))}
@media (max-width:520px){.selfp-range .selfp-rg-grid{grid-template-columns:minmax(0,1fr)}.selfp-range .selfp-rg-row{grid-template-columns:minmax(0,1fr) max-content;grid-template-areas:"name value" "scale scale";column-gap:10px;row-gap:8px}.selfp-range .selfp-rg-name{grid-area:name}.selfp-range .selfp-rg-value{grid-area:value}.selfp-range .selfp-rg-scale{grid-area:scale}}
@media print{.selfp-range .selfp-rg-band,.selfp-range .selfp-rg-which,.selfp-range .selfp-rg-pin,.selfp-range .selfp-rg-row.is-lit{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
