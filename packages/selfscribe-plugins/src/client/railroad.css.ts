/* railroad: one track a rule, rounded boxes for words written as they stand, square boxes for names of other things, a bypass over what may be left out and a loop under what repeats. Each diagram keeps its own size and scrolls sideways. */
export const CSS = `
pre.selfp-railroad{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-railroad .selfp-rr-rule{margin:0 0 10px}
.selfp-railroad .selfp-rr-rule:last-of-type{margin-bottom:0}
.selfp-railroad .selfp-rr-name{font:650 13px/1.4 var(--selfp-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);color:var(--selfp-fg);margin:0 0 2px}
.selfp-railroad .selfp-rr-wrap{overflow-x:auto;overflow-y:hidden;padding:2px 0 4px;border-radius:7px;outline:none}
.selfp-railroad .selfp-rr-wrap:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--selfp-accent) 55%,transparent)}
.selfp-railroad .selfp-rr-svg{display:block;max-width:none;overflow:visible}
.selfp-railroad .selfp-rr-track{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 50%,transparent);stroke-width:1.6;stroke-linejoin:round}
.selfp-railroad .selfp-rr-end{fill:var(--selfp-bg);stroke:color-mix(in srgb,var(--selfp-fg) 50%,transparent);stroke-width:1.6}
.selfp-railroad .selfp-rr-lit{fill:color-mix(in srgb,var(--selfp-accent) 9%,var(--selfp-bg));stroke:color-mix(in srgb,var(--selfp-accent) 55%,transparent);stroke-width:1.3}
.selfp-railroad .selfp-rr-ref{fill:var(--selfp-panel,var(--selfp-bg));stroke:color-mix(in srgb,var(--selfp-fg) 45%,transparent);stroke-width:1.3}
.selfp-railroad .selfp-rr-lit-text{font:600 13px var(--selfp-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace);fill:var(--selfp-fg)}
.selfp-railroad .selfp-rr-ref-text{font:italic 500 13px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-railroad .is-lit .selfp-rr-name{color:var(--selfp-accent)}
.selfp-railroad .is-lit .selfp-rr-track,.selfp-railroad .is-lit .selfp-rr-end{stroke:var(--selfp-accent);stroke-width:2}
@media print{.selfp-railroad .selfp-rr-wrap{overflow:visible}.selfp-railroad .selfp-rr-svg{max-width:100%;height:auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
