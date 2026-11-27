/* spans: a row a thing (name, a track with its bar, the dates as written) under one axis of round dates; groups are small headings. */
export const CSS = `
pre.selfp-spans{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-spans .selfp-sp-grid{display:grid;grid-template-columns:minmax(0,max-content) minmax(140px,1fr) max-content;column-gap:14px;row-gap:2px;font:13.5px/1.3 var(--selfp-font);color:var(--selfp-fg);max-width:760px}
.selfp-spans .selfp-sp-top,.selfp-spans .selfp-sp-row,.selfp-spans .selfp-sp-head{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:center}
.selfp-spans .selfp-sp-axis{grid-column:2;position:relative;height:20px}
.selfp-spans .selfp-sp-tick{position:absolute;top:0;transform:translateX(-50%);font-size:11px;color:var(--selfp-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.selfp-spans .selfp-sp-tick.is-start{transform:none}
.selfp-spans .selfp-sp-tick.is-end{transform:translateX(-100%)}
.selfp-spans .selfp-sp-name{grid-column:1;grid-row:1;max-width:15em;padding:4px 0;overflow-wrap:anywhere}
.selfp-spans .selfp-sp-note{display:block;font-size:11.5px;color:var(--selfp-muted)}
.selfp-spans .selfp-sp-row.is-in .selfp-sp-name{padding-left:10px}
.selfp-spans .selfp-sp-head .selfp-sp-hname{grid-column:1/-1;margin-top:8px;font-size:11.5px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:color-mix(in srgb,var(--sp-c) 75%,var(--selfp-fg))}
.selfp-spans .selfp-sp-track{grid-column:2;grid-row:1;position:relative;align-self:stretch;min-height:26px}
.selfp-spans .selfp-sp-line{position:absolute;top:0;bottom:0;width:1px;background:color-mix(in srgb,var(--selfp-fg) 9%,transparent)}
.selfp-spans .selfp-sp-bar{position:absolute;top:50%;height:12px;margin-top:-6px;min-width:4px;border-radius:4px;background:color-mix(in srgb,var(--sp-c) 72%,var(--selfp-bg))}
.selfp-spans .selfp-sp-bar.is-open{border-radius:4px 1px 1px 4px;box-shadow:inset -2px 0 0 var(--sp-c)}
.selfp-spans .selfp-sp-dia{position:absolute;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;transform:rotate(45deg);border-radius:2px;background:var(--sp-c);box-shadow:0 0 0 2px var(--selfp-bg)}
.selfp-spans .selfp-sp-said{grid-column:3;grid-row:1;font-size:12px;color:var(--selfp-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.selfp-spans .has-lit .selfp-sp-row:not(.is-lit) .selfp-sp-bar{background:color-mix(in srgb,var(--sp-c) 26%,var(--selfp-bg))}
.selfp-spans .has-lit .selfp-sp-row:not(.is-lit) .selfp-sp-dia{background:color-mix(in srgb,var(--sp-c) 40%,var(--selfp-bg))}
.selfp-spans .selfp-sp-row.is-lit .selfp-sp-name{font-weight:650}
.selfp-spans .selfp-sp-row.is-lit .selfp-sp-bar{background:var(--sp-c);box-shadow:0 0 0 2px color-mix(in srgb,var(--sp-c) 30%,transparent)}
.selfp-spans .selfp-sp-row.is-lit .selfp-sp-said{color:var(--selfp-fg);font-weight:600}
@media (max-width:520px){.selfp-spans .selfp-sp-grid{grid-template-columns:minmax(0,1fr) fit-content(55%);row-gap:0}.selfp-spans .selfp-sp-top>span:empty{display:none}.selfp-spans .selfp-sp-axis{grid-column:1/-1}.selfp-spans .selfp-sp-name{max-width:none;padding:6px 0 0}.selfp-spans .selfp-sp-said{grid-column:2;padding-top:6px;white-space:normal;text-align:right}.selfp-spans .selfp-sp-track{grid-column:1/-1;grid-row:2;min-height:18px}}
@media print{.selfp-spans .selfp-sp-bar,.selfp-spans .selfp-sp-dia,.selfp-spans .selfp-sp-line{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
