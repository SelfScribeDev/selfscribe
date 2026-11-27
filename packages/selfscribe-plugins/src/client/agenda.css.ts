/** `agenda`: a row an item (start time, number, title and who, length with a thin bar), hairlines between rows, breaks quieter, the end and the total under it. */
export const CSS = `
pre.selfp-agenda{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-agenda .selfp-ag-list{display:grid;grid-template-columns:1.6em minmax(0,1fr) minmax(4.6em,max-content);column-gap:12px;max-width:760px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg);border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 24%,transparent)}
.selfp-agenda .selfp-ag-list.is-timed{grid-template-columns:max-content 1.6em minmax(0,1fr) minmax(4.6em,max-content)}
.selfp-agenda .selfp-ag-row{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:baseline;padding:8px 6px 8px 9px;border-bottom:1px solid var(--selfp-border)}
.selfp-agenda .selfp-ag-row:last-child{border-bottom:1.5px solid color-mix(in srgb,var(--selfp-fg) 24%,transparent)}
.selfp-agenda .selfp-ag-time{font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-agenda .selfp-ag-num{font-size:12.5px;color:var(--selfp-muted);font-variant-numeric:tabular-nums;text-align:right}
.selfp-agenda .selfp-ag-num:not(:empty)::after{content:"."}
.selfp-agenda .selfp-ag-main{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:10px;row-gap:1px;min-width:0}
.selfp-agenda .selfp-ag-title{font-weight:600;overflow-wrap:anywhere}
.selfp-agenda .selfp-ag-who{font-size:12.5px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-agenda .selfp-ag-tag{font-size:10.5px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;padding:1px 7px;border:1px solid color-mix(in srgb,var(--selfp-fg) 45%,transparent);border-radius:999px;color:var(--selfp-fg);white-space:nowrap}
.selfp-agenda .selfp-ag-list.is-plain{grid-template-columns:0 minmax(0,1fr) minmax(4.6em,max-content)}
.selfp-agenda .selfp-ag-list.is-plain.is-timed{grid-template-columns:max-content 0 minmax(0,1fr) minmax(4.6em,max-content)}
.selfp-agenda .selfp-ag-list.is-plain .selfp-ag-num{margin-right:-12px}
.selfp-agenda .selfp-ag-note{flex-basis:100%;font-size:12px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-agenda .selfp-ag-clash{flex-basis:100%;margin-top:2px;font-size:12px;font-weight:600;color:color-mix(in srgb,var(--ui-warning,#c98a1a) 82%,var(--selfp-fg))}
.selfp-agenda .selfp-ag-clash::before{content:"\\26A0\\FE0E  ";font-weight:400}
.selfp-agenda .selfp-ag-len{font-size:12.5px;color:var(--selfp-muted);font-variant-numeric:tabular-nums;white-space:nowrap;text-align:right}
.selfp-agenda .selfp-ag-bar{display:block;height:3px;min-width:3px;margin:5px 0 0 auto;border-radius:2px;background:color-mix(in srgb,var(--selfp-fg) 20%,transparent)}
.selfp-agenda .selfp-ag-row.is-break .selfp-ag-title{font-weight:500;color:var(--selfp-muted)}
.selfp-agenda .selfp-ag-row.is-break .selfp-ag-time{font-weight:500;color:var(--selfp-muted)}
.selfp-agenda .selfp-ag-row.is-break .selfp-ag-bar{background:color-mix(in srgb,var(--selfp-fg) 11%,transparent)}
.selfp-agenda .selfp-ag-row.is-free .selfp-ag-title{font-weight:500;font-style:italic;color:var(--selfp-muted)}
.selfp-agenda .selfp-ag-row.is-free .selfp-ag-time{font-weight:500;color:var(--selfp-muted)}
.selfp-agenda .selfp-ag-row.is-lit{background:color-mix(in srgb,var(--selfp-accent) 7%,transparent);box-shadow:inset 3px 0 0 var(--selfp-accent)}
.selfp-agenda .selfp-ag-row.is-lit .selfp-ag-title{color:color-mix(in srgb,var(--selfp-accent) 80%,var(--selfp-fg))}
.selfp-agenda .selfp-ag-row.is-lit .selfp-ag-bar{background:var(--selfp-accent)}
.selfp-agenda .selfp-ag-row.is-clash .selfp-ag-time{color:color-mix(in srgb,var(--ui-warning,#c98a1a) 82%,var(--selfp-fg))}
.selfp-agenda .selfp-ag-foot{margin:8px 0 0;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-agenda .selfp-ag-foot.is-approx{font-style:italic}
.selfp-agenda .selfp-ag-foot b{font-weight:600;color:var(--selfp-fg);font-variant-numeric:tabular-nums}
@media (max-width:520px){.selfp-agenda .selfp-ag-list,.selfp-agenda .selfp-ag-list.is-timed{column-gap:8px}.selfp-agenda .selfp-ag-row{padding:7px 2px 7px 7px}.selfp-agenda .selfp-ag-list.is-timed{grid-template-columns:max-content 1.3em minmax(0,1fr) minmax(3.6em,max-content)}.selfp-agenda .selfp-ag-who{flex-basis:100%}}
@media print{.selfp-agenda .selfp-ag-row{break-inside:avoid}.selfp-agenda .selfp-ag-row.is-lit,.selfp-agenda .selfp-ag-bar,.selfp-agenda .selfp-ag-clash,.selfp-agenda .is-clash .selfp-ag-time{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
