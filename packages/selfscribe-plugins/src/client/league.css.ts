/* league: a plain ruled table a group, the places that go through marked at the left and ruled off, the last five results as small lettered squares, and the matches still to play under it. */
export const CSS = `
pre.selfp-league{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-league{--lg-up:var(--ui-success,#2e9d5b);--lg-down:var(--ui-danger,#d64545);--lg-draw:color-mix(in srgb,var(--selfp-fg) 42%,var(--selfp-bg))}
.selfp-league .selfp-lg-groups{display:flex;flex-direction:column;gap:22px}
.selfp-league .selfp-lg-groups.is-many{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,31rem),1fr));gap:22px 30px}
.selfp-league .selfp-lg-group{min-width:0}
.selfp-league .selfp-lg-wrap{max-width:100%;overflow-x:auto}
.selfp-league .selfp-lg-table{border-collapse:collapse;width:100%;max-width:46rem;margin:0;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg);font-variant-numeric:tabular-nums}
.selfp-league .selfp-lg-cap{caption-side:top;text-align:left;padding:0 0 6px;font:650 14px/1.3 var(--selfp-font);color:var(--selfp-heading)}
.selfp-league .selfp-lg-table th,.selfp-league .selfp-lg-table td{padding:6px 7px;text-align:center;vertical-align:middle;border:0;border-bottom:1px solid var(--selfp-border);background:none;white-space:nowrap}
.selfp-league .selfp-lg-table thead th{font:600 11.5px/1.2 var(--selfp-font);color:var(--selfp-muted);border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 24%,transparent);padding-top:4px;padding-bottom:5px}
.selfp-league .selfp-lg-table abbr{text-decoration:none;cursor:help;border:0}
.selfp-league .selfp-lg-table .selfp-lg-team{text-align:left;font-weight:600;white-space:normal;min-width:7.5em;width:40%}
.selfp-league .selfp-lg-table thead .selfp-lg-team{font-weight:600}
.selfp-league .selfp-lg-table .selfp-lg-pos{width:2em;color:var(--selfp-muted);text-align:right;padding-right:9px}
.selfp-league .selfp-lg-table td.selfp-lg-pts{font-weight:750;color:var(--selfp-heading)}
.selfp-league .selfp-lg-table thead .selfp-lg-pts{color:var(--selfp-fg)}
.selfp-league .selfp-lg-table td.selfp-lg-gd{color:color-mix(in srgb,var(--selfp-fg) 80%,var(--selfp-bg))}
.selfp-league .selfp-lg-table .selfp-lg-form{text-align:left;padding-left:12px}
.selfp-league .selfp-lg-row.is-up td.selfp-lg-pos{box-shadow:inset 3px 0 0 var(--lg-up);color:color-mix(in srgb,var(--lg-up) 75%,var(--selfp-fg));font-weight:650}
.selfp-league .selfp-lg-row.is-down td.selfp-lg-pos{box-shadow:inset 3px 0 0 var(--lg-down);color:color-mix(in srgb,var(--lg-down) 75%,var(--selfp-fg));font-weight:650}
.selfp-league .selfp-lg-row.is-cut>*{border-bottom:2px dashed color-mix(in srgb,var(--lg-up) 60%,transparent)}
.selfp-league .selfp-lg-row.is-cut-down>*{border-bottom:2px dashed color-mix(in srgb,var(--lg-down) 55%,transparent)}
.selfp-league .selfp-lg-row.is-lit>*{background:color-mix(in srgb,var(--selfp-accent) 8%,transparent)}
.selfp-league .selfp-lg-row.is-lit .selfp-lg-team{color:var(--selfp-accent)}
.selfp-league .selfp-lg-marks{display:inline-flex;gap:3px;vertical-align:middle}
.selfp-league .selfp-lg-mark{display:inline-grid;place-items:center;width:17px;height:17px;border-radius:4px;font:700 10px/1 var(--selfp-font);color:var(--selfp-bg);background:var(--lg-draw)}
.selfp-league .selfp-lg-mark.is-w{background:var(--lg-up)}
.selfp-league .selfp-lg-mark.is-l{background:var(--lg-down)}
.selfp-league .selfp-lg-key{margin:7px 0 0;font:12px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-league .selfp-lg-key span::before{content:"";display:inline-block;width:3px;height:.95em;margin-right:6px;vertical-align:-.12em;border-radius:1px;background:var(--lg-up)}
.selfp-league .selfp-lg-key .selfp-lg-key-down::before{background:var(--lg-down)}
.selfp-league .selfp-lg-to-play{margin:12px 0 3px;font:650 10.5px/1.2 var(--selfp-font);letter-spacing:.08em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-league .selfp-lg-fixtures{list-style:none;margin:0;padding:0;font:13px/1.45 var(--selfp-font);color:var(--selfp-fg)}
.selfp-league .selfp-lg-fixtures li{display:flex;flex-wrap:wrap;gap:2px 10px;margin:0;padding:3px 0;border-bottom:1px dashed var(--selfp-border)}
.selfp-league .selfp-lg-fixtures li:last-child{border-bottom:0}
.selfp-league .selfp-lg-fix{font-weight:550}
.selfp-league .selfp-lg-v{color:var(--selfp-muted);font-weight:400}
.selfp-league .selfp-lg-note{color:var(--selfp-muted);font-size:12px}
@media (max-width:560px){.selfp-league .selfp-lg-table .selfp-lg-goals{display:none}.selfp-league .selfp-lg-table th,.selfp-league .selfp-lg-table td{padding:5px 4px}.selfp-league .selfp-lg-mark{width:14px;height:14px;font-size:9px}.selfp-league .selfp-lg-marks{gap:2px}}
@media print{.selfp-league .selfp-lg-wrap{overflow:visible}.selfp-league .selfp-lg-group{break-inside:avoid}.selfp-league .selfp-lg-mark,.selfp-league .selfp-lg-row>*,.selfp-league .selfp-lg-key span::before{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
