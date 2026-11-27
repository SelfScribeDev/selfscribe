/* seasons: twelve month columns under their initials; a row a thing, its months filled in its tone, a note at the end. */
export const CSS = `
pre.selfp-seasons{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-seasons .selfp-ss-grid{display:grid;grid-template-columns:minmax(0,max-content) minmax(204px,1fr) minmax(0,max-content);column-gap:12px;row-gap:5px;font:13.5px/1.3 var(--selfp-font);color:var(--selfp-fg);max-width:760px}
.selfp-seasons .selfp-ss-top,.selfp-seasons .selfp-ss-row{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:center}
.selfp-seasons .selfp-ss-heads{grid-column:2;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));font-size:11px;font-weight:600;line-height:18px;text-align:center;color:var(--selfp-muted)}
.selfp-seasons .selfp-ss-heads .is-new{box-shadow:inset 1px 0 0 color-mix(in srgb,var(--selfp-fg) 30%,transparent)}
.selfp-seasons .selfp-ss-heads .is-now{color:var(--selfp-accent);font-weight:650;box-shadow:inset 0 -2px 0 color-mix(in srgb,var(--selfp-accent) 60%,transparent)}
.selfp-seasons .selfp-ss-name{grid-column:1;grid-row:1;max-width:14em;overflow-wrap:anywhere}
.selfp-seasons .selfp-ss-months{grid-column:2;grid-row:1;display:grid;grid-template-columns:repeat(12,minmax(0,1fr));height:22px;border-radius:7px;overflow:hidden;background:color-mix(in srgb,var(--selfp-fg) 6%,var(--selfp-bg))}
.selfp-seasons .selfp-ss-m+.selfp-ss-m{box-shadow:inset 1px 0 0 var(--selfp-bg)}
.selfp-seasons .selfp-ss-m.is-on{background:color-mix(in srgb,var(--ss-c) 72%,var(--selfp-bg))}
.selfp-seasons .selfp-ss-m.is-on:not(.is-a){box-shadow:none}
.selfp-seasons .selfp-ss-m.is-a{border-top-left-radius:6px;border-bottom-left-radius:6px}
.selfp-seasons .selfp-ss-m.is-z{border-top-right-radius:6px;border-bottom-right-radius:6px}
.selfp-seasons .selfp-ss-m.is-now{background-image:linear-gradient(color-mix(in srgb,var(--selfp-accent) 16%,transparent),color-mix(in srgb,var(--selfp-accent) 16%,transparent))}
.selfp-seasons .selfp-ss-note{grid-column:3;grid-row:1;max-width:14em;font-size:12px;color:var(--selfp-muted)}
.selfp-seasons .has-lit .selfp-ss-row:not(.is-lit) .selfp-ss-m.is-on{background-color:color-mix(in srgb,var(--ss-c) 28%,var(--selfp-bg))}
.selfp-seasons .selfp-ss-row.is-lit .selfp-ss-name{font-weight:650}
.selfp-seasons .selfp-ss-row.is-lit .selfp-ss-m.is-on{background-color:var(--ss-c)}
@media (max-width:520px){.selfp-seasons .selfp-ss-grid{grid-template-columns:minmax(0,1fr) fit-content(45%);row-gap:3px}.selfp-seasons .selfp-ss-top>span:empty{display:none}.selfp-seasons .selfp-ss-heads{grid-column:1/-1}.selfp-seasons .selfp-ss-name{max-width:none;padding-top:5px}.selfp-seasons .selfp-ss-note{grid-column:2;max-width:none;padding-top:5px;text-align:right}.selfp-seasons .selfp-ss-months{grid-column:1/-1;grid-row:2}}
@media print{.selfp-seasons .selfp-ss-months,.selfp-seasons .selfp-ss-m{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
