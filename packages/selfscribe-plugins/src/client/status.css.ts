/** `status`: a proportional bar of states with counts, then a row a workstream: a coloured pill with its word, a trend arrow, the name, the note and the owner on the right. */
export const CSS = `
pre.selfp-status{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-status .is-green{--rag-c:var(--ui-success,#2e9d5b)}
.selfp-status .is-amber{--rag-c:var(--ui-warning,#c98a1a)}
.selfp-status .is-red{--rag-c:var(--ui-danger,#d64545)}
.selfp-status .is-done{--rag-c:var(--selfp-accent)}
.selfp-status .is-paused{--rag-c:color-mix(in srgb,var(--selfp-fg) 55%,var(--selfp-bg))}
.selfp-status .is-todo{--rag-c:color-mix(in srgb,var(--selfp-fg) 36%,var(--selfp-bg))}
.selfp-status .is-unread{--rag-c:var(--selfp-muted)}
.selfp-status .selfp-rag-sum{max-width:760px;margin:0 0 10px}
.selfp-status .selfp-rag-bar{display:flex;gap:2px;height:8px;border-radius:4px;overflow:hidden}
.selfp-status .selfp-rag-seg{min-width:4px;background:var(--rag-c)}
.selfp-status .selfp-rag-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-status .selfp-rag-key{display:inline-flex;align-items:center;gap:5px}
.selfp-status .selfp-rag-key b{font-weight:650;color:var(--selfp-fg);font-variant-numeric:tabular-nums}
.selfp-status .selfp-rag-dot{display:inline-block;width:7px;height:7px;flex:none;border-radius:50%;background:var(--rag-c)}
.selfp-status .selfp-rag-list{max-width:760px;border-top:2px solid color-mix(in srgb,var(--selfp-fg) 22%,transparent);font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-status .selfp-rag-row{display:grid;grid-template-columns:var(--rag-w,6em) 12px minmax(0,26%) minmax(0,1fr) fit-content(9em);grid-template-areas:"pill trend name note owner";column-gap:10px;align-items:start;padding:8px 4px;border-bottom:1px solid var(--selfp-border)}
.selfp-status .selfp-rag-pill{grid-area:pill;justify-self:start;display:inline-flex;align-items:center;gap:5px;max-width:100%;box-sizing:border-box;padding:3px 8px;border:1px solid color-mix(in srgb,var(--rag-c) 45%,transparent);border-radius:999px;background:color-mix(in srgb,var(--rag-c) 13%,var(--selfp-bg));color:color-mix(in srgb,var(--rag-c) 78%,var(--selfp-fg));font:600 11.5px/1 var(--selfp-font);white-space:nowrap}
.selfp-status .is-todo .selfp-rag-pill{border-style:dashed;background:none;color:var(--selfp-muted)}
.selfp-status .selfp-rag-trend{grid-area:trend;display:flex;padding-top:3.5px}
.selfp-status .selfp-rag-trend svg{width:12px;height:12px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.selfp-status .selfp-rag-trend.is-up{color:color-mix(in srgb,var(--ui-success,#2e9d5b) 82%,var(--selfp-fg))}
.selfp-status .selfp-rag-trend.is-down{color:color-mix(in srgb,var(--ui-danger,#d64545) 82%,var(--selfp-fg))}
.selfp-status .selfp-rag-trend.is-steady{color:var(--selfp-muted)}
.selfp-status .selfp-rag-name{grid-area:name;min-width:0;font-weight:600;overflow-wrap:anywhere}
.selfp-status .selfp-rag-note{grid-area:note;min-width:0;overflow-wrap:anywhere}
.selfp-status .selfp-rag-owner{grid-area:owner;justify-self:end;min-width:0;text-align:right;font-size:12.5px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-status .selfp-rag-row.is-lit{background:color-mix(in srgb,var(--selfp-accent) 6%,transparent)}
.selfp-status .selfp-rag-row.is-lit .selfp-rag-name{color:var(--selfp-accent);font-weight:650}
.selfp-status .selfp-rag-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (max-width:520px){.selfp-status .selfp-rag-row{grid-template-columns:var(--rag-w,6em) 12px minmax(0,1fr) fit-content(32%);grid-template-areas:"pill trend name owner" "note note note note";column-gap:8px}.selfp-status .selfp-rag-note{margin-top:3px;font-size:12.5px}}
@media print{.selfp-status .selfp-rag-row{break-inside:avoid}.selfp-status .selfp-rag-seg,.selfp-status .selfp-rag-dot,.selfp-status .selfp-rag-pill,.selfp-status .selfp-rag-trend,.selfp-status .selfp-rag-row.is-lit,.selfp-status .selfp-rag-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
