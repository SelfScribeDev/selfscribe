/** `quadrant`: a square plot with a cross at its middle, quiet corner names, and a dot and label for each thing. */
export const CSS = `
pre.selfp-quadrant{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-quadrant .selfp-qd-svg{display:block;width:100%;max-width:440px;height:auto;font-family:var(--selfp-font);overflow:visible}
.selfp-quadrant .selfp-qd-plot{fill:var(--selfp-panel,color-mix(in srgb,var(--selfp-fg) 4%,var(--selfp-bg)));stroke:var(--selfp-border);stroke-width:1}
.selfp-quadrant .selfp-qd-cross{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 24%,transparent);stroke-width:1}
.selfp-quadrant .selfp-qd-corner{fill:var(--selfp-muted);font-size:12px;font-weight:600;letter-spacing:.02em;opacity:.8}
.selfp-quadrant .selfp-qd-axis{fill:var(--selfp-muted);font-size:12px;font-weight:500}
.selfp-quadrant .selfp-qd-axis.is-name{fill:var(--selfp-fg);font-weight:600}
.selfp-quadrant .selfp-qd-dot{fill:var(--selfp-accent);stroke:var(--selfp-panel,var(--selfp-bg));stroke-width:2}
.selfp-quadrant .selfp-qd-ring{fill:none;stroke:color-mix(in srgb,var(--selfp-accent) 60%,transparent);stroke-width:1.5}
.selfp-quadrant .selfp-qd-lead{stroke:color-mix(in srgb,var(--selfp-fg) 35%,transparent);stroke-width:1}
.selfp-quadrant .selfp-qd-label{fill:var(--selfp-fg);font-size:13px;font-weight:500;paint-order:stroke;stroke:var(--selfp-panel,var(--selfp-bg));stroke-width:3px;stroke-linejoin:round}
.selfp-quadrant .has-lit .selfp-qd-thing:not(.is-lit) .selfp-qd-dot{fill:color-mix(in srgb,var(--selfp-fg) 45%,var(--selfp-bg))}
.selfp-quadrant .has-lit .selfp-qd-thing:not(.is-lit) .selfp-qd-label{fill:color-mix(in srgb,var(--selfp-fg) 75%,var(--selfp-bg))}
.selfp-quadrant .selfp-qd-thing.is-lit .selfp-qd-label{font-weight:650}
.selfp-quadrant .selfp-qd-thing{outline:none}
.selfp-quadrant .selfp-qd-thing:focus-visible .selfp-qd-dot{stroke:var(--selfp-fg);stroke-width:2.5}
.selfp-quadrant .selfp-qd-thing:focus-visible .selfp-qd-label{text-decoration:underline}
@media print{.selfp-quadrant .selfp-qd-svg{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
