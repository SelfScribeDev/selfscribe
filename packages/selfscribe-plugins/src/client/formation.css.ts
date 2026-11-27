/* formation: an upright pitch, quiet lines on a tinted ground, each player a numbered disc with the name under it; the second side in another tone. The SVG scales with the page up to a team-sheet size. */
export const CSS = `
pre.selfp-formation{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-formation .selfp-fn-wrap{max-width:400px}
.selfp-formation .selfp-fn-svg{display:block;width:100%;height:auto;overflow:visible;font-family:var(--selfp-font)}
.selfp-formation .selfp-fn-svg.is-grass{--fn-ground:color-mix(in srgb,var(--ui-success,#2e9d5b) 10%,var(--selfp-bg))}
.selfp-formation .selfp-fn-svg.is-court{--fn-ground:color-mix(in srgb,var(--ui-warning,#c98a1a) 11%,var(--selfp-bg))}
.selfp-formation .selfp-fn-svg.is-plain{--fn-ground:color-mix(in srgb,var(--selfp-fg) 5%,var(--selfp-bg))}
.selfp-formation .selfp-fn-ground{fill:var(--fn-ground);stroke:color-mix(in srgb,var(--selfp-fg) 10%,transparent);stroke-width:1}
.selfp-formation .selfp-fn-line{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 24%,transparent);stroke-width:1.3;stroke-linejoin:round}
.selfp-formation .selfp-fn-spot{fill:color-mix(in srgb,var(--selfp-fg) 28%,transparent)}
.selfp-formation .selfp-fn-disc{fill:color-mix(in srgb,var(--fn-c) 22%,var(--selfp-bg));stroke:var(--fn-c);stroke-width:1.8}
.selfp-formation .selfp-fn-num{font:650 11px var(--selfp-font);fill:color-mix(in srgb,var(--fn-c) 70%,var(--selfp-fg));font-variant-numeric:tabular-nums}
.selfp-formation .selfp-fn-name{font:600 11px var(--selfp-font);fill:var(--selfp-fg);stroke:var(--fn-ground);stroke-width:3px;stroke-linejoin:round;paint-order:stroke}
.selfp-formation .selfp-fn-halo{fill:none;stroke:color-mix(in srgb,var(--fn-c) 45%,transparent);stroke-width:3}
.selfp-formation .selfp-fn-player.is-lit .selfp-fn-disc{fill:color-mix(in srgb,var(--fn-c) 42%,var(--selfp-bg));stroke-width:2.4}
.selfp-formation .selfp-fn-player.is-lit .selfp-fn-name{font-weight:650;fill:color-mix(in srgb,var(--fn-c) 65%,var(--selfp-fg))}
.selfp-formation .selfp-fn-player{outline:none}
.selfp-formation .selfp-fn-player:focus-visible .selfp-fn-disc{stroke:var(--selfp-accent);stroke-width:3}
.selfp-formation .selfp-fn-key{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:8px;font:500 12px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-formation .selfp-fn-key span{display:inline-flex;align-items:center;gap:6px}
.selfp-formation .selfp-fn-key i{width:10px;height:10px;border-radius:50%;background:color-mix(in srgb,var(--fn-c) 22%,var(--selfp-bg));border:1.5px solid var(--fn-c)}
@media print{.selfp-formation .selfp-fn-svg,.selfp-formation .selfp-fn-key i{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
