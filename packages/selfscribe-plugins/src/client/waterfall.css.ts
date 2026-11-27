/** `waterfall`: a row a line (name, track, amount); bars float from where the one before ended, joined by a dashed line. */
export const CSS = `
pre.selfp-waterfall{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-waterfall .selfp-wf-list{display:grid;grid-template-columns:fit-content(40%) minmax(80px,1fr) max-content;column-gap:14px;row-gap:0;align-items:center;font:13.5px/1.3 var(--selfp-font);color:var(--selfp-fg);max-width:760px}
.selfp-waterfall .selfp-wf-row{display:contents}
.selfp-waterfall .selfp-wf-name{display:flex;flex-direction:column;gap:1px;padding:6px 0;min-width:0;overflow-wrap:anywhere}
.selfp-waterfall .selfp-wf-label{font-weight:500}
.selfp-waterfall .selfp-wf-note{font-size:11.5px;color:var(--selfp-muted)}
.selfp-waterfall .selfp-wf-track{position:relative;align-self:stretch;min-height:32px}
.selfp-waterfall .selfp-wf-zero{position:absolute;top:0;bottom:0;width:1px;margin-left:-.5px;background:color-mix(in srgb,var(--selfp-fg) 22%,transparent)}
.selfp-waterfall .selfp-wf-bar{position:absolute;top:50%;height:18px;margin-top:-9px;min-width:2px;border-radius:3px;background:color-mix(in srgb,var(--selfp-accent) 72%,var(--selfp-bg))}
.selfp-waterfall .is-up .selfp-wf-bar{background:color-mix(in srgb,var(--ui-success,#2e9d5b) 78%,var(--selfp-bg))}
.selfp-waterfall .is-down .selfp-wf-bar{background:color-mix(in srgb,var(--ui-danger,#d64545) 78%,var(--selfp-bg))}
.selfp-waterfall .is-costs .is-up .selfp-wf-bar{background:color-mix(in srgb,var(--ui-danger,#d64545) 78%,var(--selfp-bg))}
.selfp-waterfall .is-costs .is-down .selfp-wf-bar{background:color-mix(in srgb,var(--ui-success,#2e9d5b) 78%,var(--selfp-bg))}
.selfp-waterfall .is-costs .is-up .selfp-wf-said{color:color-mix(in srgb,var(--ui-danger,#d64545) 80%,var(--selfp-fg))}
.selfp-waterfall .is-costs .is-down .selfp-wf-said{color:color-mix(in srgb,var(--ui-success,#2e9d5b) 80%,var(--selfp-fg))}
.selfp-waterfall .selfp-wf-join{position:absolute;width:0;margin-left:-.5px;border-left:1px dashed color-mix(in srgb,var(--selfp-fg) 42%,transparent)}
.selfp-waterfall .selfp-wf-join.is-in{top:0;height:calc(50% - 9px)}
.selfp-waterfall .selfp-wf-join.is-out{bottom:0;height:calc(50% - 9px)}
.selfp-waterfall .selfp-wf-said{font-size:13px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.selfp-waterfall .is-up .selfp-wf-said{color:color-mix(in srgb,var(--ui-success,#2e9d5b) 80%,var(--selfp-fg))}
.selfp-waterfall .is-down .selfp-wf-said{color:color-mix(in srgb,var(--ui-danger,#d64545) 80%,var(--selfp-fg))}
.selfp-waterfall .is-start .selfp-wf-label,.selfp-waterfall .is-total .selfp-wf-label,.selfp-waterfall .is-start .selfp-wf-said,.selfp-waterfall .is-total .selfp-wf-said{font-weight:650}
.selfp-waterfall .selfp-wf-row.is-lit .selfp-wf-label{font-weight:650}
.selfp-waterfall .selfp-wf-row.is-lit .selfp-wf-bar{box-shadow:0 0 0 2px var(--selfp-bg),0 0 0 3.5px color-mix(in srgb,var(--selfp-fg) 55%,transparent)}
.selfp-waterfall .has-lit .selfp-wf-row:not(.is-lit) .selfp-wf-bar{opacity:.42}
.selfp-waterfall .selfp-wf-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (max-width:520px){.selfp-waterfall .selfp-wf-list{grid-template-columns:fit-content(38%) minmax(56px,1fr) max-content;column-gap:9px;font-size:13px}.selfp-waterfall .selfp-wf-said{font-size:12.5px}}
@media print{.selfp-waterfall .selfp-wf-bar,.selfp-waterfall .selfp-wf-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
