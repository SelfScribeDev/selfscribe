/** `through`: upright bars in columns joined by soft bands in their source's colour; names and totals beside the bars on a halo of the page. */
export const CSS = `
pre.selfp-through{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-through .selfp-thr-wrap{overflow-x:auto;padding:2px 0}
.selfp-through .selfp-thr-svg{display:block;width:100%;height:auto;font-family:var(--selfp-font);overflow:visible}
.selfp-through .selfp-thr-band{fill:var(--thr-c);fill-opacity:.3;outline:none;cursor:default}
.selfp-through .selfp-thr-band.is-lit{fill-opacity:.58}
.selfp-through .selfp-thr-svg.has-lit .selfp-thr-band:not(.is-lit){fill-opacity:.17}
.selfp-through .selfp-thr-svg.has-on .selfp-thr-band{fill-opacity:.1}
.selfp-through .selfp-thr-svg.has-on .selfp-thr-band.is-on{fill-opacity:.6}
.selfp-through .selfp-thr-svg.has-on .selfp-thr-node:not(.is-on){opacity:.45}
.selfp-through .selfp-thr-band:focus-visible{stroke:var(--selfp-fg);stroke-width:1.5;stroke-opacity:.7}
.selfp-through .selfp-thr-node{outline:none;cursor:default}
.selfp-through .selfp-thr-bar{fill:var(--thr-c)}
.selfp-through .selfp-thr-node:focus-visible .selfp-thr-bar{stroke:var(--selfp-fg);stroke-width:2}
.selfp-through .selfp-thr-label{paint-order:stroke;stroke:var(--selfp-bg);stroke-width:3.5px;stroke-linejoin:round}
.selfp-through .selfp-thr-name{font-size:13px;font-weight:600;fill:var(--selfp-fg)}
.selfp-through .selfp-thr-total{font-size:11.5px;font-weight:500;fill:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-through .selfp-thr-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (prefers-reduced-motion:no-preference){.selfp-through .selfp-thr-band,.selfp-through .selfp-thr-node{transition:fill-opacity .12s,opacity .12s}}
@media print{.selfp-through .selfp-thr-wrap{overflow:visible}.selfp-through .selfp-thr-svg{min-width:0!important}.selfp-through .selfp-thr-band,.selfp-through .selfp-thr-bar,.selfp-through .selfp-thr-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
