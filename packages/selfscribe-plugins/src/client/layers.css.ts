/** `layers`: what stacks side by side and paths through them add. The bands themselves are in `styles-more.ts`. Every line of a path is a border, so it prints. */
export const CSS = `
.selfp-layers .selfp-ly-box.is-route:not(.is-pyramid){grid-template-columns:var(--ly-cols);max-width:760px}
.selfp-layers .selfp-ly-box.is-stacks:not(.is-pyramid){max-width:none}
.selfp-layers .is-stacks .selfp-ly-band{row-gap:2px}
.selfp-layers .is-stacks .selfp-ly-note{grid-column:1/-1;text-align:left}
.selfp-layers .is-stacks .selfp-ly-note:empty,.selfp-layers .is-stacks .selfp-ly-items:empty{display:none}
.selfp-layers .selfp-ly-stack{align-self:end;padding:0 0 2px 16px;font:650 12.5px/1.3 var(--selfp-font);color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-layers .selfp-ly-wire{position:relative;min-height:100%}
.selfp-layers .selfp-ly-run{position:absolute;width:0;margin-left:-1px;border-left:2px solid var(--ly-p)}
.selfp-layers .selfp-ly-across{position:absolute;top:calc(50% + var(--ly-dy,0px));height:0;margin-top:-1px;border-top:2px solid var(--ly-p)}
.selfp-layers .selfp-ly-run.is-dashed{border-left-style:dashed}
.selfp-layers .selfp-ly-across.is-dashed{border-top-style:dashed}
.selfp-layers .selfp-ly-tip{position:absolute;top:calc(50% + var(--ly-dy,0px));width:0;height:0;border:0 solid transparent}
.selfp-layers .selfp-ly-tip.is-down{border-width:8px 5px 0;border-top-color:var(--ly-p);margin:-8px 0 0 -5px}
.selfp-layers .selfp-ly-tip.is-up{border-width:0 5px 8px;border-bottom-color:var(--ly-p);margin:0 0 0 -5px}
.selfp-layers .selfp-ly-tip.is-right{border-width:5px 0 5px 8px;border-left-color:var(--ly-p);margin:-5px 0 0 -8px}
.selfp-layers .selfp-ly-tip.is-left{border-width:5px 8px 5px 0;border-right-color:var(--ly-p);margin:-5px 0 0 0}
.selfp-layers .selfp-ly-start{position:absolute;top:calc(50% + var(--ly-dy,0px));width:0;height:0;margin:-4px 0 0 -4px;border:4px solid var(--ly-p);border-radius:50%}
.selfp-layers .selfp-ly-paths{display:flex;flex-wrap:wrap;gap:6px 20px;margin-top:10px;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-layers .selfp-ly-key{display:flex;align-items:baseline;gap:8px;min-width:0}
.selfp-layers .selfp-ly-swatch{flex:none;align-self:center;position:relative;width:24px;border-top:2px solid var(--ly-p)}
.selfp-layers .selfp-ly-swatch::after{content:"";position:absolute;right:-2px;top:-6px;border:5px solid transparent;border-right:0;border-left:8px solid var(--ly-p)}
.selfp-layers .selfp-ly-key.is-dashed .selfp-ly-swatch{border-top-style:dashed}
.selfp-layers .selfp-ly-pname{font-weight:650}
.selfp-layers .selfp-ly-route{color:var(--selfp-muted);overflow-wrap:anywhere}
@media (max-width:520px){.selfp-layers .selfp-ly-box.is-route:not(.is-pyramid){grid-template-columns:var(--ly-cols-n)}.selfp-layers .is-stacks .selfp-ly-band{padding:8px 8px 8px 9px}.selfp-layers .is-stacks .selfp-ly-item{white-space:normal}.selfp-layers .selfp-ly-stack{padding-left:12px}}
@media print{.selfp-layers .selfp-ly-run,.selfp-layers .selfp-ly-across,.selfp-layers .selfp-ly-tip,.selfp-layers .selfp-ly-start,.selfp-layers .selfp-ly-swatch{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
