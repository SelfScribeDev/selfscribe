/* truth: a plain table, inputs on the left, quiet step columns, and each result column set apart; true is a filled mark, false an empty one. */
export const CSS = `
pre.selfp-truth{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-truth .selfp-tt-wrap{max-width:100%;overflow-x:auto}
.selfp-truth .selfp-tt-table{border-collapse:separate;border-spacing:0;width:auto;margin:0;font:13.5px/1.3 var(--selfp-font);color:var(--selfp-fg)}
.selfp-truth .selfp-tt-table th,.selfp-truth .selfp-tt-table td{padding:5px 12px;text-align:center;vertical-align:middle;border:0;background:none}
.selfp-truth .selfp-tt-table thead th{vertical-align:bottom;font-weight:650;border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 28%,transparent)}
.selfp-truth .selfp-tt-table tbody tr:nth-child(even) td{background:color-mix(in srgb,var(--selfp-fg) 3.5%,transparent)}
.selfp-truth .selfp-tt-table th.selfp-tt-var{white-space:nowrap;font-family:var(--selfp-mono,ui-monospace,Menlo,Consolas,monospace);font-size:13px}
.selfp-truth .selfp-tt-table th code{font:500 12px/1.35 var(--selfp-mono,ui-monospace,Menlo,Consolas,monospace);background:none;padding:0;white-space:normal;overflow-wrap:anywhere}
.selfp-truth .selfp-tt-table th.selfp-tt-step{min-width:4em;max-width:12em;color:var(--selfp-muted);font-weight:500}
.selfp-truth .selfp-tt-table th.selfp-tt-result{min-width:4em;max-width:14em}
.selfp-truth .selfp-tt-src{display:block;margin-top:2px;color:var(--selfp-muted)}
.selfp-truth .selfp-tt-table .selfp-tt-result{border-left:2px solid color-mix(in srgb,var(--selfp-accent) 45%,transparent);background:color-mix(in srgb,var(--selfp-accent) 6%,transparent)}
.selfp-truth .selfp-tt-table tbody tr:nth-child(even) td.selfp-tt-result{background:color-mix(in srgb,var(--selfp-accent) 10%,transparent)}
.selfp-truth .selfp-tt-table .selfp-tt-result.is-lit{background:color-mix(in srgb,var(--selfp-accent) 16%,transparent)}
.selfp-truth .selfp-tt-table thead .selfp-tt-result{border-bottom-color:var(--selfp-accent);color:color-mix(in srgb,var(--selfp-accent) 75%,var(--selfp-fg))}
.selfp-truth .selfp-tt-table thead .selfp-tt-result code{color:inherit}
.selfp-truth .selfp-tt-mark{display:inline-block;width:11px;height:11px;border-radius:50%;box-sizing:border-box;vertical-align:-1px;border:1.5px solid color-mix(in srgb,var(--selfp-fg) 45%,transparent)}
.selfp-truth .is-true .selfp-tt-mark{background:var(--selfp-fg);border-color:var(--selfp-fg)}
.selfp-truth td.selfp-tt-step .selfp-tt-mark{opacity:.55}
.selfp-truth td.selfp-tt-result.is-true .selfp-tt-mark{width:13px;height:13px;background:var(--selfp-accent);border-color:var(--selfp-accent)}
.selfp-truth td.selfp-tt-result .selfp-tt-mark{width:13px;height:13px;vertical-align:-2px}
.selfp-truth .is-bits td{font:500 13px/1.3 var(--selfp-mono,ui-monospace,Menlo,Consolas,monospace);font-variant-numeric:tabular-nums}
.selfp-truth .is-bits td.is-false{color:var(--selfp-muted)}
.selfp-truth .is-bits td.selfp-tt-step{color:var(--selfp-muted)}
.selfp-truth .is-bits td.selfp-tt-result.is-true{font-weight:700;color:color-mix(in srgb,var(--selfp-accent) 80%,var(--selfp-fg))}
.selfp-truth .selfp-tt-say{margin-top:8px;font:13px/1.45 var(--selfp-font);color:var(--selfp-fg)}
.selfp-truth .selfp-tt-say p{margin:2px 0}
.selfp-truth .selfp-tt-say code{font:12.5px var(--selfp-mono,ui-monospace,Menlo,Consolas,monospace);background:none;padding:0}
.selfp-truth .selfp-tt-same{color:color-mix(in srgb,var(--selfp-accent) 75%,var(--selfp-fg))}
@media (max-width:520px){.selfp-truth .selfp-tt-table th,.selfp-truth .selfp-tt-table td{padding:4px 7px}}
@media print{.selfp-truth .selfp-tt-wrap{overflow:visible}.selfp-truth .selfp-tt-table td,.selfp-truth .selfp-tt-mark{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
