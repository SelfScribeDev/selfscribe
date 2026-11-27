/** `score`: a grid of criteria against options; each score sits on a faint bar of its size, weights are small quiet figures, and the top option's column is tinted down to its total. */
export const CSS = `
pre.selfp-score{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-score .selfp-scr-wrap{overflow-x:auto;max-width:100%;border-radius:10px}
.selfp-score .selfp-scr-wrap:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-score .selfp-scr-table{border-collapse:separate;border-spacing:0;width:100%;min-width:calc(8em + var(--scr-n,3) * 5.2em);margin:0;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-score .selfp-scr-table th,.selfp-score .selfp-scr-table td{padding:7px 10px;border:0;border-bottom:1px solid var(--selfp-border);background:none;text-align:left;vertical-align:middle}
.selfp-score .selfp-scr-table thead th,.selfp-score .selfp-scr-table .selfp-scr-corner{vertical-align:bottom;border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 22%,transparent)}
.selfp-score .selfp-scr-table thead th{font-size:13px;font-weight:650;overflow-wrap:anywhere}
.selfp-score .selfp-scr-table .selfp-scr-corner{padding-left:2px;font-size:11.5px;color:var(--selfp-muted)}
.selfp-score .selfp-scr-opt{display:block}
.selfp-score .selfp-scr-tag{display:inline-block;margin:4px 4px 0 0;padding:0 7px;border:1px solid transparent;border-radius:999px;font-size:11px;font-weight:600;line-height:1.6;white-space:nowrap}
.selfp-score .selfp-scr-tag.is-top{background:color-mix(in srgb,var(--selfp-accent) 16%,var(--selfp-bg));color:color-mix(in srgb,var(--selfp-accent) 80%,var(--selfp-fg))}
.selfp-score .selfp-scr-tag.is-chosen{border-color:color-mix(in srgb,var(--selfp-fg) 35%,transparent);color:var(--selfp-fg)}
.selfp-score .selfp-scr-table tbody th{min-width:7em;max-width:16em;padding-left:2px;font-weight:550;overflow-wrap:anywhere}
.selfp-score .selfp-scr-w{margin-left:6px;font-size:11.5px;font-weight:500;color:var(--selfp-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-score .selfp-scr-table tbody td{padding-left:13px;font-weight:550;font-variant-numeric:tabular-nums;background-image:linear-gradient(color-mix(in srgb,var(--selfp-accent) 15%,var(--selfp-bg)),color-mix(in srgb,var(--selfp-accent) 15%,var(--selfp-bg)));background-repeat:no-repeat;background-position:5px 50%;background-size:calc((100% - 10px) * var(--scr-f,0)) calc(100% - 10px)}
.selfp-score .selfp-scr-table tbody td.is-missing{color:var(--selfp-muted);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ui-warning,#c98a1a) 55%,transparent)}
.selfp-score .selfp-scr-table tbody tr:last-child th,.selfp-score .selfp-scr-table tbody tr:last-child td{border-bottom:0}
.selfp-score .selfp-scr-table .is-top{background-color:color-mix(in srgb,var(--selfp-accent) 6%,transparent)}
.selfp-score .selfp-scr-table tr.is-lit th{color:var(--selfp-accent);font-weight:650}
.selfp-score .selfp-scr-table tfoot th,.selfp-score .selfp-scr-table tfoot td{vertical-align:top;border-bottom:0;border-top:2px solid color-mix(in srgb,var(--selfp-fg) 22%,transparent)}
.selfp-score .selfp-scr-table tfoot th{padding-left:2px;font-weight:650}
.selfp-score .selfp-scr-of{display:block;font-size:11.5px;font-weight:500;color:var(--selfp-muted)}
.selfp-score .selfp-scr-table tfoot b{display:block;font-size:15px;font-weight:650;font-variant-numeric:tabular-nums}
.selfp-score .selfp-scr-table tfoot .is-top b{color:var(--selfp-accent)}
.selfp-score .selfp-scr-share{display:block;font-size:12px;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-score .selfp-scr-sum{display:flex;flex-wrap:wrap;gap:2px 12px;margin:8px 0 0;font:13px/1.45 var(--selfp-font);color:var(--selfp-fg)}
.selfp-score .selfp-scr-though{color:var(--selfp-muted)}
.selfp-score .selfp-scr-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (max-width:520px){.selfp-score .selfp-scr-table th,.selfp-score .selfp-scr-table td{padding:6px 7px}.selfp-score .selfp-scr-table tbody td{padding-left:10px;background-position:3px 50%;background-size:calc((100% - 6px) * var(--scr-f,0)) calc(100% - 8px)}.selfp-score .selfp-scr-table tbody th{min-width:6em}}
@media print{.selfp-score .selfp-scr-wrap{overflow:visible}.selfp-score .selfp-scr-table{min-width:0}.selfp-score .selfp-scr-table td,.selfp-score .selfp-scr-table th,.selfp-score .selfp-scr-tag,.selfp-score .selfp-scr-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
