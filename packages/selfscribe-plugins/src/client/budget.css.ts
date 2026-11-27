/** `budget`: one track as wide as the limit, a mark at the limit, what is left or over, and a legend. */
export const CSS = `
pre.selfp-budget{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-budget .selfp-bu-box{max-width:720px;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-budget .selfp-bu-head{position:relative;height:20px}
.selfp-budget .selfp-bu-limit{position:absolute;bottom:4px;padding-right:6px;font-size:12px;font-weight:600;color:var(--selfp-fg);white-space:nowrap}
.selfp-budget .selfp-bu-limit.is-after{padding:0 0 0 6px}
.selfp-budget .selfp-bu-track{position:relative;display:block;height:30px}
.selfp-budget .selfp-bu-fill{position:relative;display:flex;gap:2px;height:100%;border-radius:9px;overflow:hidden;background:var(--selfp-bg)}
.selfp-budget .selfp-bu-seg{display:flex;align-items:center;justify-content:center;min-width:4px;overflow:hidden;background:var(--bu-c);font:500 11.5px/1 var(--selfp-font);font-style:normal;color:var(--selfp-muted);white-space:nowrap}
.selfp-budget .selfp-bu-seg.is-left{background:color-mix(in srgb,var(--ui-success,#2e9d5b) 10%,var(--selfp-bg));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ui-success,#2e9d5b) 40%,transparent);border-radius:0 9px 9px 0;color:color-mix(in srgb,var(--ui-success,#2e9d5b) 80%,var(--selfp-fg))}
.selfp-budget .selfp-bu-track.has-lit .selfp-bu-seg:not(.is-lit):not(.is-left){background:color-mix(in srgb,var(--bu-c) 38%,var(--selfp-bg))}
.selfp-budget .selfp-bu-over{position:absolute;top:0;bottom:0;right:0;border-left:0;background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--ui-danger,#d64545) 70%,transparent) 0 4px,color-mix(in srgb,var(--ui-danger,#d64545) 22%,transparent) 4px 8px)}
.selfp-budget .selfp-bu-mark{position:absolute;top:-6px;bottom:-6px;width:3px;margin-left:-1.5px;border-radius:2px;background:var(--selfp-fg)}
.selfp-budget .selfp-bu-mark.is-end{margin-left:-3px}
.selfp-budget .is-over .selfp-bu-mark{background:var(--ui-danger,#d64545)}
.selfp-budget .selfp-bu-foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 14px;margin-top:8px;font-size:12.5px;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-budget .selfp-bu-leftby{color:color-mix(in srgb,var(--ui-success,#2e9d5b) 85%,var(--selfp-fg));font-weight:600}
.selfp-budget .selfp-bu-overby{margin-left:auto;color:var(--ui-danger,#d64545);font-weight:650}
.selfp-budget .selfp-bu-legend{display:grid;grid-template-columns:12px minmax(0,1fr) max-content max-content;column-gap:12px;max-width:520px;margin-top:12px;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-budget .selfp-bu-item{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:baseline;padding:5px 0;border-bottom:1px solid color-mix(in srgb,var(--selfp-border) 70%,transparent)}
.selfp-budget .selfp-bu-swatch{display:block;width:12px;height:12px;border-radius:4px;background:var(--bu-c);align-self:center}
.selfp-budget .selfp-bu-name{min-width:0;overflow-wrap:anywhere}
.selfp-budget .selfp-bu-note{margin-left:8px;font-size:12px;color:var(--selfp-muted)}
.selfp-budget .selfp-bu-said{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-budget .selfp-bu-pct{text-align:right;min-width:3.6em;font-size:12.5px;color:var(--selfp-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-budget .selfp-bu-item.is-lit .selfp-bu-name,.selfp-budget .selfp-bu-item.is-lit .selfp-bu-said{font-weight:650}
.selfp-budget .selfp-bu-legend.has-lit .selfp-bu-item:not(.is-lit):not(.is-total) .selfp-bu-swatch{background:color-mix(in srgb,var(--bu-c) 38%,var(--selfp-bg))}
.selfp-budget .selfp-bu-item.is-total{border-bottom:0;border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 28%,transparent);margin-top:-1px;font-weight:600}
.selfp-budget .selfp-bu-item.is-total .selfp-bu-swatch{visibility:hidden}
.selfp-budget .selfp-bu-item.is-total.is-over .selfp-bu-pct{color:var(--ui-danger,#d64545);font-weight:650}
@media (max-width:520px){.selfp-budget .selfp-bu-legend{column-gap:9px;font-size:13px}.selfp-budget .selfp-bu-note{display:block;margin-left:0}}
@media print{.selfp-budget .selfp-bu-seg,.selfp-budget .selfp-bu-over,.selfp-budget .selfp-bu-mark,.selfp-budget .selfp-bu-swatch{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
