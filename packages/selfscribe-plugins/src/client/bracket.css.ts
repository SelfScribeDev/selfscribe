/* bracket: a column a round, each match a two-row card, elbows to the next match, the champion at the end. The SVG keeps its own size and the wrapper scrolls sideways. */
export const CSS = `
pre.selfp-bracket{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-bracket .selfp-bk-wrap{overflow-x:auto;overflow-y:hidden;padding:2px 0 6px}
.selfp-bracket .selfp-bk-svg{display:block;max-width:none;overflow:visible;font-family:var(--selfp-font)}
.selfp-bracket .selfp-bk-round{font:600 11.5px var(--selfp-font);fill:var(--selfp-muted);letter-spacing:.02em}
.selfp-bracket .selfp-bk-card{fill:var(--selfp-bg);stroke:color-mix(in srgb,var(--selfp-fg) 22%,var(--selfp-border));stroke-width:1}
.selfp-bracket .selfp-bk-rule{stroke:var(--selfp-border);stroke-width:1}
.selfp-bracket .selfp-bk-match.is-filled .selfp-bk-card{stroke-dasharray:4 3;fill:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg))}
.selfp-bracket .selfp-bk-team,.selfp-bracket .selfp-bk-score{font:500 13px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-bracket .selfp-bk-score{font-variant-numeric:tabular-nums}
.selfp-bracket .selfp-bk-team.is-win,.selfp-bracket .selfp-bk-score.is-win{font-weight:650}
.selfp-bracket .selfp-bk-team.is-lose,.selfp-bracket .selfp-bk-score.is-lose{fill:var(--selfp-muted)}
.selfp-bracket .selfp-bk-team.is-tbd{font:italic 400 12px var(--selfp-font);fill:var(--selfp-muted)}
.selfp-bracket .selfp-bk-match.is-lit .selfp-bk-card{fill:color-mix(in srgb,var(--selfp-accent) 8%,var(--selfp-bg));stroke:color-mix(in srgb,var(--selfp-accent) 60%,transparent)}
.selfp-bracket .selfp-bk-team.is-lit{fill:var(--selfp-accent)}
.selfp-bracket .selfp-bk-mark{fill:var(--selfp-accent)}
.selfp-bracket .selfp-bk-note{font:italic 400 11px var(--selfp-font);fill:var(--selfp-muted)}
.selfp-bracket .selfp-bk-link{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 28%,transparent);stroke-width:1.5}
.selfp-bracket .selfp-bk-link.is-lit{stroke:var(--selfp-accent);stroke-width:2.2}
.selfp-bracket .selfp-bk-champ rect{fill:color-mix(in srgb,var(--ui-warning,#c98a1a) 13%,var(--selfp-bg));stroke:color-mix(in srgb,var(--ui-warning,#c98a1a) 55%,transparent);stroke-width:1.5}
.selfp-bracket .selfp-bk-champ.is-tbd rect{fill:var(--selfp-bg);stroke-dasharray:4 3}
.selfp-bracket .selfp-bk-champ-label{font:650 10.5px var(--selfp-font);letter-spacing:.08em;text-transform:uppercase;fill:color-mix(in srgb,var(--ui-warning,#c98a1a) 72%,var(--selfp-fg))}
.selfp-bracket .selfp-bk-champ-name{font:650 14px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-bracket .selfp-bk-champ.is-lit .selfp-bk-champ-name{fill:var(--selfp-accent)}
.selfp-bracket .selfp-bk-champ.is-tbd .selfp-bk-champ-name{font-weight:400;font-style:italic;fill:var(--selfp-muted)}
.selfp-bracket .selfp-bk-match,.selfp-bracket .selfp-bk-champ{outline:none}
.selfp-bracket .selfp-bk-match:focus-visible .selfp-bk-card,.selfp-bracket .selfp-bk-champ:focus-visible rect{stroke:var(--selfp-accent);stroke-width:2.5}
@media print{.selfp-bracket .selfp-bk-wrap{overflow:visible}.selfp-bracket .selfp-bk-svg{max-width:100%;height:auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
