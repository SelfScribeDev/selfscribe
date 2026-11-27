/** `ledger`: the numbered entries, a T for each account, and the check that the books balance. */
export const CSS = `
pre.selfp-ledger{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-ledger .selfp-lg-root{max-width:760px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-ledger .selfp-lg-entries{list-style:none;margin:0 0 14px;padding:0;display:flex;flex-direction:column;gap:2px}
.selfp-ledger .selfp-lg-entry{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 9px;margin:0;padding:3px 9px 3px 4px;border-radius:7px;outline:0;cursor:default}
.selfp-ledger .selfp-lg-entry:focus-visible{box-shadow:0 0 0 2px var(--selfp-accent)}
.selfp-ledger .selfp-lg-entry.is-lit,.selfp-ledger .selfp-lg-entry.is-on{background:color-mix(in srgb,var(--selfp-accent) 9%,var(--selfp-bg))}
.selfp-ledger .selfp-lg-num,.selfp-ledger .selfp-lg-ref{display:inline-flex;align-items:center;justify-content:center;flex:none;min-width:19px;height:19px;padding:0 5px;box-sizing:border-box;border-radius:999px;font:650 11px/1 var(--selfp-font);font-variant-numeric:tabular-nums;color:var(--selfp-muted);background:color-mix(in srgb,var(--selfp-fg) 8%,var(--selfp-bg))}
.selfp-ledger .selfp-lg-ref{min-width:17px;height:17px;font-size:10.5px}
.selfp-ledger .selfp-lg-entry.is-lit .selfp-lg-num,.selfp-ledger .selfp-lg-entry.is-on .selfp-lg-num{background:var(--selfp-accent);color:var(--selfp-accent-fg,var(--selfp-bg))}
.selfp-ledger .selfp-lg-what{min-width:0;overflow-wrap:anywhere}
.selfp-ledger .selfp-lg-note{font-size:12px;color:var(--selfp-muted)}
.selfp-ledger .selfp-lg-off{font-size:12px;font-weight:600;color:var(--ui-danger,#d64545)}
.selfp-ledger .selfp-lg-entry.is-off .selfp-lg-num{color:var(--ui-danger,#d64545);background:color-mix(in srgb,var(--ui-danger,#d64545) 14%,var(--selfp-bg))}
.selfp-ledger .selfp-lg-ts{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--lg-w,180px)),1fr));gap:12px}
.selfp-ledger .selfp-lg-t{display:flex;flex-direction:column;min-width:0;padding:8px 10px 9px;border:1px solid var(--selfp-border);border-radius:10px;background:var(--selfp-bg)}
.selfp-ledger .selfp-lg-name{padding:0 2px 6px;text-align:center;font-weight:650;color:color-mix(in srgb,var(--lg-c) 72%,var(--selfp-fg));border-bottom:2px solid var(--lg-c);overflow-wrap:anywhere}
.selfp-ledger .selfp-lg-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);flex:1;min-height:30px}
.selfp-ledger .selfp-lg-side{display:flex;flex-direction:column;gap:2px;min-width:0;padding:5px 0}
.selfp-ledger .selfp-lg-side.is-dr,.selfp-ledger .selfp-lg-sum.is-dr{border-right:2px solid var(--lg-c);padding-right:7px}
.selfp-ledger .selfp-lg-side.is-cr,.selfp-ledger .selfp-lg-sum.is-cr{padding-left:9px}
.selfp-ledger .selfp-lg-post{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:2px 6px;padding:1px 3px;border-radius:5px;font-variant-numeric:tabular-nums}
.selfp-ledger .selfp-lg-amt{margin-left:auto;white-space:nowrap}
.selfp-ledger .selfp-lg-post.is-lit{background:color-mix(in srgb,var(--selfp-accent) 11%,var(--selfp-bg))}
.selfp-ledger .selfp-lg-root.has-on .selfp-lg-post:not(.is-on){opacity:.4}
.selfp-ledger .selfp-lg-root.has-on .selfp-lg-post.is-on{background:color-mix(in srgb,var(--selfp-accent) 18%,var(--selfp-bg));font-weight:650}
.selfp-ledger .selfp-lg-root.has-on .selfp-lg-post.is-on .selfp-lg-ref{background:var(--selfp-accent);color:var(--selfp-accent-fg,var(--selfp-bg))}
.selfp-ledger .selfp-lg-sum{padding-top:3px;text-align:right;border-top:1px solid color-mix(in srgb,var(--selfp-fg) 30%,transparent);font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-ledger .selfp-lg-sum.is-cr{padding-right:3px}
.selfp-ledger .selfp-lg-sum.is-dr{padding-right:10px}
.selfp-ledger .selfp-lg-bal{margin-top:6px;padding-top:5px;border-top:1px dashed var(--selfp-border);font-size:12px;text-align:center;color:var(--selfp-muted)}
.selfp-ledger .selfp-lg-bal.is-dr,.selfp-ledger .selfp-lg-bal.is-cr{color:var(--selfp-fg);font-weight:600}
.selfp-ledger .selfp-lg-check{width:fit-content;max-width:100%;box-sizing:border-box;margin:12px 0 0;padding:8px 13px;border-left:3px solid;border-radius:0 7px 7px 0;font:13.5px/1.45 var(--selfp-font)}
.selfp-ledger .selfp-lg-check.is-even{border-color:var(--ui-success,#2e9d5b);background:color-mix(in srgb,var(--ui-success,#2e9d5b) 9%,var(--selfp-bg))}
.selfp-ledger .selfp-lg-check.is-off{border-color:var(--ui-danger,#d64545);background:color-mix(in srgb,var(--ui-danger,#d64545) 9%,var(--selfp-bg));color:var(--selfp-fg)}
@media (prefers-reduced-motion:no-preference){.selfp-ledger .selfp-lg-post,.selfp-ledger .selfp-lg-entry{transition:opacity .12s,background .12s}}
@media print{.selfp-ledger .selfp-lg-root.has-on .selfp-lg-post{opacity:1}.selfp-ledger .selfp-lg-name,.selfp-ledger .selfp-lg-side,.selfp-ledger .selfp-lg-check,.selfp-ledger .selfp-lg-num{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
