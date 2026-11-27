/* facts: a bordered panel, the title as its head, the facts in two columns every group shares (subgrid), each group under a thin rule and a heading in small capitals. across: a strip of label-over-value cells, at most four to a row. aside: a narrow panel set to the right of the text on a wide page. */
export const CSS = `
pre.selfp-facts{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-facts.selfp-kf-aside{float:right;clear:right;width:min(300px,42%);margin:.2em 0 1em 1.5em}
.selfp-facts .selfp-kf-panel{border:1px solid var(--selfp-border);border-radius:10px;background:var(--selfp-panel,var(--selfp-bg));font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg);overflow:hidden}
.selfp-facts .selfp-kf-panel .selfp-kf-head{margin:0;padding:9px 16px;border-bottom:1px solid var(--selfp-border);background:color-mix(in srgb,var(--selfp-fg) 4%,var(--selfp-panel,var(--selfp-bg)));font:650 14px/1.35 var(--selfp-font);color:var(--selfp-fg);overflow-wrap:anywhere}
.selfp-facts .selfp-kf-body{display:grid;grid-template-columns:fit-content(40%) minmax(0,1fr);column-gap:16px;padding:6px 16px 9px}
.selfp-facts .selfp-kf-group,.selfp-facts .selfp-kf-dl{grid-column:1/-1;display:grid;grid-template-columns:subgrid;margin:0}
.selfp-facts .selfp-kf-group+.selfp-kf-group{margin-top:6px;padding-top:6px;border-top:1px solid var(--selfp-border)}
.selfp-facts .selfp-kf-gh{grid-column:1/-1;padding:4px 0 1px;font:650 11px/1.4 var(--selfp-font);letter-spacing:.08em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-facts .selfp-kf-fact{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:baseline;padding:4px 0;border-radius:2px}
.selfp-facts .selfp-kf-fact dt{min-width:0;font-size:12px;font-weight:500;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-facts .selfp-kf-fact dd{min-width:0;margin:0;overflow-wrap:anywhere}
.selfp-facts .selfp-kf-note{display:block;font-size:12px;color:var(--selfp-muted)}
.selfp-facts .selfp-kf-fact.is-lit{background:color-mix(in srgb,var(--selfp-accent) 9%,transparent);box-shadow:0 0 0 5px color-mix(in srgb,var(--selfp-accent) 9%,transparent)}
.selfp-facts .selfp-kf-fact.is-lit dt{color:var(--selfp-accent);font-weight:600}
.selfp-facts .selfp-kf-fact.is-lit .selfp-kf-value{font-weight:650}
.selfp-facts .is-across .selfp-kf-body{grid-template-columns:repeat(auto-fill,minmax(max(150px,23%),1fr));column-gap:0;row-gap:0;padding:8px 6px 10px}
.selfp-facts .is-across .selfp-kf-gh{padding:4px 10px 2px}
.selfp-facts .is-across .selfp-kf-fact{grid-column:auto;display:flex;flex-direction:column;gap:1px;margin:5px 4px;padding:2px 10px;border-left:2px solid var(--selfp-border);border-radius:0;box-shadow:none}
.selfp-facts .is-across .selfp-kf-value{font-size:15px;font-weight:600}
.selfp-facts .is-across .selfp-kf-fact.is-lit{border-left-color:var(--selfp-accent);border-radius:0 6px 6px 0}
@media (max-width:640px){.selfp-facts.selfp-kf-aside{float:none;width:auto;margin:1.2em 0}}
@media print{.selfp-facts .selfp-kf-panel{break-inside:avoid}.selfp-facts .selfp-kf-head,.selfp-facts .selfp-kf-fact.is-lit{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
