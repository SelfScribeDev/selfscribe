/** `horizons`: columns side by side, each under a heading ruled in its own colour with a count, the cards stacked below; with lanes, a grid of themes against columns. */
export const CSS = `
pre.selfp-horizons{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-horizons .selfp-hz-wrap{overflow-x:auto;max-width:100%;border-radius:9px}
.selfp-horizons .selfp-hz-wrap:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-horizons .selfp-hz-board{display:grid;grid-template-columns:repeat(var(--hz-n,3),minmax(0,1fr));gap:14px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-horizons .selfp-hz-board.is-many{grid-template-columns:repeat(var(--hz-n,6),minmax(10.5em,1fr))}
.selfp-horizons .selfp-hz-col{display:flex;flex-direction:column;gap:8px;min-width:0}
.selfp-horizons .selfp-hz-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:0 2px 6px;border-bottom:2px solid var(--hz-c)}
.selfp-horizons .selfp-hz-title{min-width:0;font-weight:650;color:color-mix(in srgb,var(--hz-c) 72%,var(--selfp-fg));overflow-wrap:anywhere}
.selfp-horizons .selfp-hz-count{flex:none;min-width:1.7em;box-sizing:border-box;padding:0 6px;border-radius:999px;text-align:center;font-size:11.5px;font-weight:600;color:var(--selfp-muted);background:color-mix(in srgb,var(--hz-c) 13%,var(--selfp-bg));font-variant-numeric:tabular-nums}
.selfp-horizons .selfp-hz-cards{display:flex;flex-direction:column;gap:6px;min-width:0}
.selfp-horizons .selfp-hz-card{min-width:0;padding:7px 10px 8px;border:1px solid var(--selfp-border);border-radius:8px;background:var(--selfp-panel,var(--selfp-bg))}
.selfp-horizons .selfp-hz-line{display:flex;align-items:flex-start;gap:7px}
.selfp-horizons .selfp-hz-name{min-width:0;font-weight:550;overflow-wrap:anywhere}
.selfp-horizons .selfp-hz-note{margin-top:2px;font-size:12px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-horizons .selfp-hz-mark{flex:none;position:relative;width:14px;height:14px;margin-top:2px;border-radius:50%}
.selfp-horizons .is-done .selfp-hz-mark{background:var(--ui-success,#2e9d5b)}
.selfp-horizons .is-done .selfp-hz-mark::after{content:"";position:absolute;inset:0;background:var(--selfp-bg);-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/9px 9px no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/9px 9px no-repeat}
.selfp-horizons .is-done .selfp-hz-name{color:var(--selfp-muted)}
.selfp-horizons .is-now .selfp-hz-mark{box-shadow:inset 0 0 0 2px var(--selfp-accent);background:radial-gradient(circle,var(--selfp-accent) 0 2.5px,transparent 3px)}
.selfp-horizons .selfp-hz-card.is-now{border-color:color-mix(in srgb,var(--selfp-accent) 40%,var(--selfp-border))}
.selfp-horizons .selfp-hz-card.is-lit{border-color:var(--selfp-accent);box-shadow:0 0 0 1px var(--selfp-accent);background:color-mix(in srgb,var(--selfp-accent) 7%,var(--selfp-bg))}
.selfp-horizons .selfp-hz-card.is-lit .selfp-hz-name{font-weight:650}
.selfp-horizons .selfp-hz-none{margin:0;padding:4px 2px;font-size:12.5px;font-style:italic;color:var(--selfp-muted)}
.selfp-horizons .selfp-hz-lanes{display:grid;grid-template-columns:minmax(5em,max-content) repeat(var(--hz-n,3),minmax(9.5em,1fr));gap:8px 12px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-horizons .selfp-hz-theme{max-width:11em;padding:8px 2px 0;border-top:1px solid var(--selfp-border);font-size:12.5px;font-weight:650;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-horizons .selfp-hz-lanes>.selfp-hz-cards{padding-top:8px;border-top:1px solid var(--selfp-border)}
@media (max-width:520px){.selfp-horizons .selfp-hz-board,.selfp-horizons .selfp-hz-board.is-many{grid-template-columns:minmax(0,1fr);gap:18px}}
@media print{.selfp-horizons .selfp-hz-wrap{overflow:visible}.selfp-horizons .selfp-hz-board.is-many{grid-template-columns:repeat(var(--hz-n,6),minmax(0,1fr))}.selfp-horizons .selfp-hz-lanes{grid-template-columns:minmax(4em,max-content) repeat(var(--hz-n,3),minmax(0,1fr))}.selfp-horizons .selfp-hz-head,.selfp-horizons .selfp-hz-count,.selfp-horizons .selfp-hz-mark,.selfp-horizons .selfp-hz-card{-webkit-print-color-adjust:exact;print-color-adjust:exact}.selfp-horizons .selfp-hz-card{break-inside:avoid}}
`;
