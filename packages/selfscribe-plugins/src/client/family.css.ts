/* family: a card a person, couples joined by a short line, a line down to a bar over the children; each generation takes a tone. The SVG keeps its own size and the wrapper scrolls sideways. */
export const CSS = `
pre.selfp-family{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-family .selfp-fm-wrap{overflow-x:auto;overflow-y:hidden;padding:2px 0 6px}
.selfp-family .selfp-fm-svg{display:block;max-width:none;overflow:visible;font-family:var(--selfp-font)}
.selfp-family .selfp-fm-link,.selfp-family .selfp-fm-bond{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 34%,transparent);stroke-width:1.5}
.selfp-family .selfp-fm-bond{stroke-width:2.2}
.selfp-family .selfp-fm-card{fill:color-mix(in srgb,var(--fm-c) 9%,var(--selfp-bg));stroke:color-mix(in srgb,var(--fm-c) 45%,transparent);stroke-width:1.2}
.selfp-family .selfp-fm-name{font:650 13px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-family .selfp-fm-details{font:500 11.5px var(--selfp-font);fill:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-family .is-dead .selfp-fm-card{fill:color-mix(in srgb,var(--selfp-fg) 4%,var(--selfp-bg));stroke:color-mix(in srgb,var(--selfp-fg) 26%,transparent)}
.selfp-family .is-dead .selfp-fm-name{fill:color-mix(in srgb,var(--selfp-fg) 78%,var(--selfp-bg))}
.selfp-family .is-again .selfp-fm-card{stroke-dasharray:4 3}
.selfp-family .is-lit .selfp-fm-card{fill:color-mix(in srgb,var(--selfp-accent) 13%,var(--selfp-bg));stroke:var(--selfp-accent);stroke-width:2}
.selfp-family .is-lit .selfp-fm-name{fill:var(--selfp-accent)}
.selfp-family .is-pedigree .selfp-fm-name{font-size:12.5px}
.selfp-family .is-pedigree .selfp-fm-details{font-size:11px}
.selfp-family .selfp-fm-hit{fill:transparent;stroke:none}
.selfp-family .selfp-fm-sym{fill:var(--selfp-bg);stroke:var(--selfp-fg);stroke-width:1.6}
.selfp-family .is-affected .selfp-fm-sym{fill:var(--selfp-fg)}
.selfp-family .is-again .selfp-fm-sym{stroke-dasharray:3 2}
.selfp-family .is-lit .selfp-fm-sym{stroke:var(--selfp-accent);stroke-width:2.4}
.selfp-family .is-lit.is-affected .selfp-fm-sym{fill:var(--selfp-accent)}
.selfp-family .selfp-fm-slash{stroke:var(--selfp-fg);stroke-width:1.6;stroke-linecap:round}
.selfp-family .selfp-fm-person{outline:none}
.selfp-family .selfp-fm-person:focus-visible .selfp-fm-card,.selfp-family .selfp-fm-person:focus-visible .selfp-fm-hit{stroke:var(--selfp-accent);stroke-width:2.5}
@media print{.selfp-family .selfp-fm-wrap{overflow:visible}.selfp-family .selfp-fm-svg{max-width:100%;height:auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
