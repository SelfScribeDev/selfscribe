/** `okr`: each objective a ring and its average, its key results indented under it as thin bars with their shares in a right-hand column; done in green, at risk in amber. */
export const CSS = `
pre.selfp-okr{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-okr .selfp-okr-list{max-width:760px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-okr .selfp-okr-obj{padding:12px 0 8px;border-top:1px solid var(--selfp-border)}
.selfp-okr .selfp-okr-obj:first-child{border-top:0;padding-top:2px}
.selfp-okr .selfp-okr-head{display:grid;grid-template-columns:30px minmax(0,1fr) 3.6em;column-gap:10px;align-items:center}
.selfp-okr .selfp-okr-ring{display:block;width:30px;height:30px}
.selfp-okr .selfp-okr-track{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 11%,transparent);stroke-width:5}
.selfp-okr .selfp-okr-arc{fill:none;stroke:var(--selfp-accent);stroke-width:5}
.selfp-okr .selfp-okr-ring.is-done .selfp-okr-arc{stroke:var(--ui-success,#2e9d5b)}
.selfp-okr .selfp-okr-ring.is-risk .selfp-okr-arc{stroke:var(--ui-warning,#c98a1a)}
.selfp-okr .selfp-okr-oname{display:flex;flex-direction:column;gap:1px;min-width:0;overflow-wrap:anywhere}
.selfp-okr .selfp-okr-oname b{font-size:14px;font-weight:650}
.selfp-okr .selfp-okr-note{font-size:12px;color:var(--selfp-muted)}
.selfp-okr .selfp-okr-avg{text-align:right;font-size:15px;font-weight:650;font-variant-numeric:tabular-nums}
.selfp-okr .selfp-okr-obj.is-lit .selfp-okr-oname b{color:var(--selfp-accent)}
.selfp-okr .selfp-okr-krs{list-style:none;margin:6px 0 0;padding:0 0 0 40px}
.selfp-okr .selfp-okr-kr{display:grid;grid-template-columns:minmax(0,1fr) minmax(70px,30%) 3.6em;column-gap:12px;align-items:center;margin:0;padding:5px 0}
.selfp-okr .selfp-okr-kname{display:flex;flex-direction:column;gap:1px;min-width:0;overflow-wrap:anywhere}
.selfp-okr .selfp-okr-meta{font-size:12px;color:var(--selfp-muted)}
.selfp-okr .selfp-okr-bar{position:relative;height:6px;border-radius:3px;background:color-mix(in srgb,var(--selfp-fg) 10%,transparent);overflow:hidden}
.selfp-okr .selfp-okr-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:3px;background:var(--selfp-accent)}
.selfp-okr .selfp-okr-kr.is-done .selfp-okr-bar i{background:var(--ui-success,#2e9d5b)}
.selfp-okr .selfp-okr-kr.is-risk .selfp-okr-bar i{background:var(--ui-warning,#c98a1a)}
.selfp-okr .selfp-okr-pct{text-align:right;font-size:13px;font-weight:600;font-variant-numeric:tabular-nums}
.selfp-okr .selfp-okr-kr.is-done .selfp-okr-word,.selfp-okr .selfp-okr-tally.is-done{font-weight:600;color:color-mix(in srgb,var(--ui-success,#2e9d5b) 80%,var(--selfp-fg))}
.selfp-okr .selfp-okr-kr.is-risk .selfp-okr-word,.selfp-okr .selfp-okr-tally.is-risk{font-weight:600;color:color-mix(in srgb,var(--ui-warning,#c98a1a) 80%,var(--selfp-fg))}
.selfp-okr .selfp-okr-kr.is-lit .selfp-okr-kname>span:first-child{font-weight:650;color:var(--selfp-accent)}
.selfp-okr .selfp-okr-total{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px;max-width:760px;box-sizing:border-box;margin:6px 0 0;padding-top:8px;border-top:2px solid color-mix(in srgb,var(--selfp-fg) 22%,transparent);font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-okr .selfp-okr-total b{font-size:14px;font-weight:650;color:var(--selfp-fg);font-variant-numeric:tabular-nums}
.selfp-okr .selfp-okr-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (max-width:520px){.selfp-okr .selfp-okr-krs{padding-left:12px}.selfp-okr .selfp-okr-kr{grid-template-columns:minmax(0,1fr) 3.4em;row-gap:4px}.selfp-okr .selfp-okr-kname{grid-column:1/-1}}
@media print{.selfp-okr .selfp-okr-obj{break-inside:avoid}.selfp-okr .selfp-okr-bar,.selfp-okr .selfp-okr-ring,.selfp-okr .selfp-okr-word,.selfp-okr .selfp-okr-tally,.selfp-okr .selfp-okr-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
