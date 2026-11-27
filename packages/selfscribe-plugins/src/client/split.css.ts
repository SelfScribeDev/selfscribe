/** `split`: one bar in shares, and a legend of name, amount and share under it. */
export const CSS = `
pre.selfp-split{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-split .selfp-sp-bar{display:flex;gap:2px;height:28px;max-width:720px;border-radius:9px;overflow:hidden;background:var(--selfp-bg)}
.selfp-split .selfp-sp-seg{display:block;min-width:5px;background:var(--sp-c)}
.selfp-split .selfp-sp-seg.is-rest{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--selfp-fg) 13%,var(--selfp-bg)) 0 5px,color-mix(in srgb,var(--selfp-fg) 5%,var(--selfp-bg)) 5px 10px)}
.selfp-split .selfp-sp-bar.has-lit .selfp-sp-seg:not(.is-lit):not(.is-rest){background:color-mix(in srgb,var(--sp-c) 38%,var(--selfp-bg))}
.selfp-split .selfp-sp-legend{display:grid;grid-template-columns:12px minmax(0,1fr) max-content max-content;column-gap:12px;max-width:520px;margin-top:12px;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-split .selfp-sp-item{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:baseline;padding:5px 0;border-bottom:1px solid color-mix(in srgb,var(--selfp-border) 70%,transparent)}
.selfp-split .selfp-sp-swatch{display:block;width:12px;height:12px;border-radius:4px;background:var(--sp-c);align-self:center}
.selfp-split .selfp-sp-name{min-width:0;overflow-wrap:anywhere}
.selfp-split .selfp-sp-note{margin-left:8px;font-size:12px;color:var(--selfp-muted)}
.selfp-split .selfp-sp-said{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-split .selfp-sp-pct{text-align:right;min-width:3.6em;font-size:12.5px;color:var(--selfp-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-split .selfp-sp-item.is-lit .selfp-sp-name,.selfp-split .selfp-sp-item.is-lit .selfp-sp-said{font-weight:650}
.selfp-split .selfp-sp-item.is-lit .selfp-sp-pct{color:color-mix(in srgb,var(--sp-c) 75%,var(--selfp-fg));font-weight:600}
.selfp-split .selfp-sp-legend.has-lit .selfp-sp-item:not(.is-lit):not(.is-total) .selfp-sp-swatch{background:color-mix(in srgb,var(--sp-c) 38%,var(--selfp-bg))}
.selfp-split .selfp-sp-item.is-rest .selfp-sp-swatch{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--selfp-fg) 22%,var(--selfp-bg)) 0 3px,color-mix(in srgb,var(--selfp-fg) 6%,var(--selfp-bg)) 3px 6px)}
.selfp-split .selfp-sp-item.is-rest .selfp-sp-name{color:var(--selfp-muted);font-style:italic}
.selfp-split .selfp-sp-item.is-total{border-bottom:0;border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 28%,transparent);margin-top:-1px;font-weight:600}
.selfp-split .selfp-sp-item.is-total .selfp-sp-swatch{visibility:hidden}
@media (max-width:520px){.selfp-split .selfp-sp-legend{column-gap:9px;font-size:13px}.selfp-split .selfp-sp-note{display:block;margin-left:0}}
@media print{.selfp-split .selfp-sp-seg,.selfp-split .selfp-sp-swatch{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
