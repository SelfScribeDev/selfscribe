/** `approvals`: cells side by side under a thin head rule, the role in small capitals; ruled lines to sign on; no tints, so it prints as it looks. `stacked` is a plain table whose row rules are the signing lines. */
export const CSS = `
pre.selfp-approvals{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-approvals .selfp-ap-grid{display:grid;grid-template-columns:repeat(var(--ap-n,4),minmax(0,1fr));gap:22px 20px;max-width:calc(var(--ap-n,4) * 230px);font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-approvals .selfp-ap-cell{display:flex;flex-direction:column;gap:5px;min-width:0;padding-top:7px;border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 55%,transparent)}
.selfp-approvals .selfp-ap-role{font-size:13px;font-weight:600;font-variant-caps:all-small-caps;letter-spacing:.06em;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-approvals .selfp-ap-body{display:flex;flex-direction:column;gap:1px;min-width:0}
.selfp-approvals .selfp-ap-name{font-weight:600;overflow-wrap:anywhere}
.selfp-approvals .selfp-ap-title{font-size:12.5px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-approvals .selfp-ap-state{display:flex;align-items:baseline;gap:6px;margin-top:6px;font-size:12.5px;font-variant-numeric:tabular-nums}
.selfp-approvals .selfp-ap-mark{font-weight:700;color:var(--ui-success,#2e9d5b)}
.selfp-approvals .is-declined .selfp-ap-state,.selfp-approvals .is-withdrawn .selfp-ap-state{font-weight:600;color:var(--ui-danger,#d64545)}
.selfp-approvals .is-declined .selfp-ap-mark,.selfp-approvals .is-withdrawn .selfp-ap-mark{color:inherit}
.selfp-approvals .selfp-ap-wait{margin-top:3px;font-size:12px;font-style:italic;color:var(--selfp-muted)}
.selfp-approvals .selfp-ap-sign{display:flex;flex-direction:column;margin-top:2px}
.selfp-approvals .selfp-ap-rule{display:block;height:2.1em;border-bottom:1px solid color-mix(in srgb,var(--selfp-fg) 62%,transparent)}
.selfp-approvals .selfp-ap-sign.is-signature .selfp-ap-rule{height:3em}
.selfp-approvals .selfp-ap-sign.is-date{width:60%;min-width:7em;max-width:100%}
.selfp-approvals .selfp-ap-under{margin-top:2px;font-size:11px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-approvals .selfp-ap-cell.is-lit{border-top:2.5px solid var(--selfp-accent)}
.selfp-approvals .selfp-ap-cell.is-lit .selfp-ap-role{color:var(--selfp-accent)}
.selfp-approvals .selfp-ap-sum{margin:12px 0 0;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-approvals .selfp-ap-wrap{overflow-x:auto;max-width:100%}
.selfp-approvals .selfp-ap-wrap:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-approvals .selfp-ap-table{border-collapse:collapse;width:100%;max-width:760px;margin:0;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-approvals .selfp-ap-table th,.selfp-approvals .selfp-ap-table td{padding:6px 14px 6px 0;border:0;background:none;text-align:left;vertical-align:bottom}
.selfp-approvals .selfp-ap-table thead th{font-size:11.5px;font-weight:600;color:var(--selfp-muted);border-bottom:1.5px solid color-mix(in srgb,var(--selfp-fg) 55%,transparent)}
.selfp-approvals .selfp-ap-table tbody th,.selfp-approvals .selfp-ap-table tbody td{height:3.2em;border-bottom:1px solid color-mix(in srgb,var(--selfp-fg) 45%,transparent)}
.selfp-approvals .selfp-ap-table tbody th{min-width:7em;max-width:12em}
.selfp-approvals .selfp-ap-table tbody td:nth-child(2){min-width:9em}
.selfp-approvals .selfp-ap-table tbody td:nth-child(3){min-width:10em}
.selfp-approvals .selfp-ap-table tbody td:nth-child(4){min-width:7em;white-space:nowrap;font-size:12.5px;font-variant-numeric:tabular-nums}
.selfp-approvals .selfp-ap-table .selfp-ap-name,.selfp-approvals .selfp-ap-table .selfp-ap-title{display:block}
.selfp-approvals .selfp-ap-table .selfp-ap-state{margin:0}
.selfp-approvals .selfp-ap-table tr.is-lit th{color:var(--selfp-accent)}
@media (max-width:520px){.selfp-approvals .selfp-ap-grid{grid-template-columns:repeat(var(--ap-m,2),minmax(0,1fr));gap:20px 14px}}
@media print{.selfp-approvals .selfp-ap-grid,.selfp-approvals .selfp-ap-table tr{break-inside:avoid}.selfp-approvals .selfp-ap-rule{border-bottom-color:color-mix(in srgb,var(--selfp-fg) 80%,transparent)}.selfp-approvals .selfp-ap-mark,.selfp-approvals .selfp-ap-state,.selfp-approvals .selfp-ap-cell.is-lit{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
