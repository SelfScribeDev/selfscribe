/** `cross`: a Punnett square of tinted cells, the gametes along two edges, then each outcome's share and the genotype ratio. */
export const CSS = `
pre.selfp-cross{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-cross .selfp-cx-wrap{overflow-x:auto;max-width:100%}
.selfp-cross .selfp-cx-grid{border-collapse:separate;border-spacing:4px;width:auto;margin:0;font:14px/1.3 var(--selfp-font);color:var(--selfp-fg)}
.selfp-cross .selfp-cx-grid th,.selfp-cross .selfp-cx-grid td{padding:0;border:0;background:none;text-align:center;vertical-align:middle}
.selfp-cross .selfp-cx-grid .selfp-cx-gamete{padding:6px 9px;font:600 14px/1 var(--selfp-mono);color:var(--selfp-muted)}
.selfp-cross .selfp-cx-grid .selfp-cx-corner{max-width:10em;padding:0 8px 6px 0;text-align:left;vertical-align:bottom;font-size:11.5px;line-height:1.35;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-cross .selfp-cx-top{display:block;text-align:right}
.selfp-cross .selfp-cx-side{display:block;margin-top:4px}
.selfp-cross .selfp-cx-grid .selfp-cx-child{width:4.4em;height:3.3em;border-radius:9px;background:color-mix(in srgb,var(--cx-c) 16%,var(--selfp-bg));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--cx-c) 40%,transparent)}
.selfp-cross .selfp-cx-grid .selfp-cx-child.is-lit{background:color-mix(in srgb,var(--cx-c) 28%,var(--selfp-bg));box-shadow:inset 0 0 0 2px var(--cx-c)}
.selfp-cross .selfp-cx-genes{font:600 16px/1 var(--selfp-mono);color:color-mix(in srgb,var(--cx-c) 55%,var(--selfp-fg))}
.selfp-cross .is-two .selfp-cx-child{width:3.6em;height:2.5em;border-radius:7px}
.selfp-cross .is-two .selfp-cx-genes{font-size:13.5px}
.selfp-cross .is-two .selfp-cx-gamete{padding:5px 5px;font-size:12.5px}
.selfp-cross .selfp-cx-hide{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.selfp-cross .selfp-cx-out{display:flex;flex-direction:column;gap:4px;margin:10px 0 0;padding:0;list-style:none;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-cross .selfp-cx-out li{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 7px;margin:0}
.selfp-cross .selfp-cx-swatch{align-self:center;flex:none;width:11px;height:11px;border-radius:3px;background:color-mix(in srgb,var(--cx-c) 60%,var(--selfp-bg))}
.selfp-cross .selfp-cx-out b{min-width:3.6em;font-weight:650;font-variant-numeric:tabular-nums}
.selfp-cross .selfp-cx-which{font:12px/1.4 var(--selfp-mono);color:var(--selfp-muted)}
.selfp-cross .has-lit li:not(.is-lit){color:var(--selfp-muted)}
.selfp-cross .has-lit li.is-lit{font-weight:600}
.selfp-cross .selfp-cx-ratio{margin:7px 0 0;font:12px/1.5 var(--selfp-mono);color:var(--selfp-fg)}
.selfp-cross .selfp-cx-ratio span{margin-right:4px;font-family:var(--selfp-font);color:var(--selfp-muted)}
@media (max-width:520px){.selfp-cross .is-two .selfp-cx-child{width:3.1em;height:2.3em}.selfp-cross .is-two .selfp-cx-genes{font-size:12.5px}.selfp-cross .is-two .selfp-cx-gamete{padding:4px 3px}}
@media print{.selfp-cross .selfp-cx-wrap{overflow:visible}.selfp-cross .selfp-cx-child,.selfp-cross .selfp-cx-swatch{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
