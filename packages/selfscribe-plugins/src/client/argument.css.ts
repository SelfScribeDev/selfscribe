/* argument: the claim on top, a column for and a column against with answers nested in each card, and what follows under both. */
export const CSS = `
pre.selfp-argument{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-argument .selfp-arg-box{display:flex;flex-direction:column;gap:12px;max-width:720px;font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
.selfp-argument .selfp-arg-claim{margin:0;padding:11px 16px;font:650 16px/1.4 var(--selfp-font);text-align:center;overflow-wrap:anywhere;border:1px solid color-mix(in srgb,var(--selfp-accent) 35%,transparent);border-radius:10px;background:color-mix(in srgb,var(--selfp-accent) 9%,var(--selfp-bg))}
.selfp-argument .selfp-arg-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px 14px;align-items:start}
.selfp-argument .selfp-arg-col{--arg-c:var(--ui-success,#2e9d5b);display:flex;flex-direction:column;gap:8px;min-width:0}
.selfp-argument .selfp-arg-col.is-against{--arg-c:var(--ui-danger,#d64545)}
.selfp-argument .selfp-arg-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 8px;padding:0 2px 5px;border-bottom:2px solid var(--arg-c)}
.selfp-argument .selfp-arg-head b{font:650 12px/1.3 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;color:color-mix(in srgb,var(--arg-c) 80%,var(--selfp-fg))}
.selfp-argument .selfp-arg-count{font-size:11.5px;color:var(--selfp-muted)}
.selfp-argument .selfp-arg-card{padding:9px 12px 10px;border-left:3px solid var(--arg-c);border-radius:4px 9px 9px 4px;background:color-mix(in srgb,var(--arg-c) 8%,var(--selfp-bg))}
.selfp-argument .selfp-arg-card.is-answered{border-left-style:dashed;background:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg))}
.selfp-argument .selfp-arg-card.is-answered>.selfp-arg-text,.selfp-argument .selfp-arg-answer.is-answered>.selfp-arg-text{color:color-mix(in srgb,var(--selfp-fg) 68%,var(--selfp-bg))}
.selfp-argument .selfp-arg-card.is-lit,.selfp-argument .selfp-arg-answer.is-lit{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--selfp-accent) 70%,transparent)}
.selfp-argument .selfp-arg-text{margin:0;overflow-wrap:anywhere}
.selfp-argument .selfp-arg-card>.selfp-arg-text{font-weight:550}
.selfp-argument .selfp-arg-note{margin:2px 0 0;font-size:12px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-argument .selfp-arg-tag{display:inline-block;margin-top:5px;font:600 10px/1.4 var(--selfp-font);letter-spacing:.07em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-argument .selfp-arg-answers{display:flex;flex-direction:column;gap:6px;margin:8px 0 0;padding:0;list-style:none}
.selfp-argument .selfp-arg-answer{--arg-a:color-mix(in srgb,var(--selfp-fg) 35%,transparent);margin:0;padding:6px 10px 7px;font-size:13px;border-left:2px solid var(--arg-a);border-radius:3px 7px 7px 3px;background:var(--selfp-bg)}
.selfp-argument .selfp-arg-answer.is-against{--arg-a:var(--ui-warning,#c98a1a)}
.selfp-argument .selfp-arg-word{margin-right:7px;font:600 10.5px/1 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;color:color-mix(in srgb,var(--arg-a) 85%,var(--selfp-fg))}
.selfp-argument .selfp-arg-so{padding:9px 14px 10px;border-left:3px solid var(--selfp-accent);border-radius:0 9px 9px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,var(--selfp-bg))}
.selfp-argument .selfp-arg-sohead{display:block;font:650 11px/1.4 var(--selfp-font);letter-spacing:.07em;text-transform:uppercase;color:color-mix(in srgb,var(--selfp-accent) 80%,var(--selfp-fg))}
.selfp-argument .selfp-arg-so p{margin:2px 0 0;font-weight:600;overflow-wrap:anywhere}
@media (max-width:520px){.selfp-argument .selfp-arg-cols{grid-template-columns:minmax(0,1fr)}.selfp-argument .selfp-arg-claim{font-size:15px;text-align:left}}
@media print{.selfp-argument .selfp-arg-claim,.selfp-argument .selfp-arg-card,.selfp-argument .selfp-arg-answer,.selfp-argument .selfp-arg-so,.selfp-argument .selfp-arg-head{-webkit-print-color-adjust:exact;print-color-adjust:exact}.selfp-argument .selfp-arg-card{break-inside:avoid}}
`;
