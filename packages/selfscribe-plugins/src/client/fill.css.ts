/**
 * `fill`: boxes in thin rules, the label small at the top and room under it for a line of handwriting (34 px, about 9 mm), three or four to a row; tick boxes printed empty; notes in ordinary small type; no tints, so it prints as it looks.
 *
 * A document folder may carry its own stylesheet with rules on `div`, `p`, `span` or lists under
 * `.self-doc` (margins, upper case, letter spacing, a colour). So everything inside the form is
 * first reset through the block's class written twice (`.selfp-fill.selfp-fill .selfp-fl-form p`,
 * 0,3,1), which outranks such rules without `!important`, and every rule of the block's own is
 * stronger again (`.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box`, 0,4,0).
 */
export const CSS = `
pre.selfp-fill{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-fill.selfp-fill .selfp-fl-form{display:flex;flex-direction:column;gap:14px;max-width:760px;margin:0;padding:0;font:13.5px/1.4 var(--selfp-font);letter-spacing:normal;text-transform:none;text-align:left;white-space:normal;color:var(--selfp-fg);background:none}
.selfp-fill.selfp-fill .selfp-fl-form div,.selfp-fill.selfp-fill .selfp-fl-form p,.selfp-fill.selfp-fill .selfp-fl-form span,.selfp-fill.selfp-fill .selfp-fl-form ul,.selfp-fill.selfp-fill .selfp-fl-form ol,.selfp-fill.selfp-fill .selfp-fl-form li{margin:0;padding:0;font:inherit;letter-spacing:inherit;text-transform:inherit;text-indent:0;text-align:inherit;color:inherit;background:none}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-gh{margin:0 0 6px;font-size:12px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--selfp-muted);overflow-wrap:anywhere;break-after:avoid}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(190px,100%),1fr));gap:8px}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-grid.is-across{grid-template-columns:repeat(var(--fl-n,3),minmax(0,1fr))}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box{display:flex;flex-direction:column;min-width:0;padding:4px 9px 5px;border:1px solid color-mix(in srgb,var(--selfp-fg) 55%,transparent);border-radius:7px;break-inside:avoid}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box.is-wide,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-ticks{grid-column:1/-1}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box.is-lit{border:2px solid color-mix(in srgb,var(--selfp-accent) 75%,var(--selfp-fg));padding:3px 8px 4px}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-label{font-size:11px;font-weight:600;line-height:1.3;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box.is-lit .selfp-fl-label{color:color-mix(in srgb,var(--selfp-accent) 80%,var(--selfp-fg))}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-write{flex:1;display:flex;align-items:flex-end;flex-wrap:wrap;column-gap:6px;min-height:calc(var(--fl-l,1) * 34px)}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box:not(.is-blank) .selfp-fl-write{align-items:flex-start;padding-top:3px}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-value{font-weight:500;overflow-wrap:anywhere;min-width:0}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-hint{font-size:11.5px;color:var(--selfp-muted);overflow-wrap:anywhere;letter-spacing:.02em}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box:not(.is-blank) .selfp-fl-hint{font-size:12.5px;color:var(--selfp-muted)}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box.is-blank .selfp-fl-hint.is-unit{margin-left:auto}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-ticks{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 18px;padding:6px 2px;break-inside:avoid}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-ticks.is-lit{padding:5px 9px;border:2px solid color-mix(in srgb,var(--selfp-accent) 75%,var(--selfp-fg));border-radius:7px}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-q{font-size:12px;font-weight:600;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-opts{display:flex;flex-wrap:wrap;gap:8px 22px;min-width:0}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-opt{display:inline-flex;align-items:center;gap:7px;min-width:0;overflow-wrap:anywhere}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-tick{flex:none;display:inline-block;width:15px;height:15px;padding:0;border:1.5px solid color-mix(in srgb,var(--selfp-fg) 75%,transparent);border-radius:2px;font:700 12px/12px var(--selfp-font);text-align:center}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-gap{display:inline-block;width:calc(var(--gap,6) * .62em);max-width:100%;height:1em;margin:0 2px;border-bottom:1px solid color-mix(in srgb,var(--selfp-fg) 70%,transparent);vertical-align:baseline}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-opt .selfp-fl-gap{min-width:7em}
.selfp-fill.selfp-fill .selfp-fl-form a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-note,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-onote{min-width:0;font-size:12.5px;font-weight:400;line-height:1.45;color:var(--selfp-fg);overflow-wrap:anywhere}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-note p,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-onote p{margin:0 0 4px}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-note ul,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-onote ul{margin:0 0 4px;padding-left:1.35em;list-style:disc outside}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-note ol,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-onote ol{margin:0 0 4px;padding-left:1.6em;list-style:decimal outside}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-note li,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-onote li{margin:0 0 1px;display:list-item}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-note > :last-child,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-onote > :last-child{margin-bottom:0}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box .selfp-fl-note{margin-top:1px;font-size:11.5px;line-height:1.4;color:var(--selfp-muted)}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box .selfp-fl-note p,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box .selfp-fl-note li{color:var(--selfp-muted)}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-ticks > .selfp-fl-note{flex:1 1 100%}
.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-onote{margin-top:-3px;padding-left:22px}
.selfp-fill.selfp-fill .selfp-fl-form.is-right .selfp-fl-grid:not(.is-across),.selfp-fill.selfp-fill .selfp-fl-form.is-centre .selfp-fl-grid:not(.is-across){grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),220px))}
.selfp-fill.selfp-fill .selfp-fl-form.is-right .selfp-fl-grid{justify-content:end}
.selfp-fill.selfp-fill .selfp-fl-form.is-centre .selfp-fl-grid{justify-content:center}
.selfp-fill.selfp-fill .selfp-fl-form.is-stacked .selfp-fl-ticks{flex-direction:column;align-items:stretch;gap:7px;padding:8px 2px 10px}
.selfp-fill.selfp-fill .selfp-fl-form.is-stacked .selfp-fl-q{font-size:inherit;font-weight:600;color:var(--selfp-fg)}
.selfp-fill.selfp-fill .selfp-fl-form.is-stacked .selfp-fl-opts{flex-direction:column;gap:6px;padding-left:2px}
.selfp-fill.selfp-fill .selfp-fl-form.is-stacked .selfp-fl-opt{align-items:flex-start}
.selfp-fill.selfp-fill .selfp-fl-form.is-stacked .selfp-fl-tick{margin-top:2px}
.selfp-fill.selfp-fill .selfp-fl-form.is-stacked .selfp-fl-ticks > .selfp-fl-note{flex:none;margin-top:-2px}
@media (max-width:520px){.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-grid.is-across{grid-template-columns:repeat(auto-fill,minmax(min(140px,100%),1fr))}.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-opts{gap:8px 16px}}
@media print{pre.selfp-fill{break-inside:auto}.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-group{break-inside:auto}.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-box,.selfp-fill.selfp-fill .selfp-fl-form .selfp-fl-tick{border-color:color-mix(in srgb,var(--selfp-fg) 80%,transparent)}.selfp-fill.selfp-fill .selfp-fl-form .is-lit,.selfp-fill.selfp-fill .selfp-fl-form .is-lit .selfp-fl-label{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
