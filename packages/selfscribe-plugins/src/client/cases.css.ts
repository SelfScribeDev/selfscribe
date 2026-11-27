/** `cases`: a numbered decision table; yes and no are a tick and a cross, any is a quiet dash, and the outcome columns are tinted and bold. */
export const CSS = `
pre.selfp-cases{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-cases .selfp-cs-wrap{overflow-x:auto;max-width:100%;border-radius:9px}
.selfp-cases .selfp-cs-wrap:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-cases .selfp-cs-table{border-collapse:separate;border-spacing:0;width:auto;margin:0;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-cases .selfp-cs-table th,.selfp-cases .selfp-cs-table td{padding:7px 14px;text-align:center;vertical-align:middle;border:0;border-bottom:1px solid var(--selfp-border);background:none}
.selfp-cases .selfp-cs-table thead th{font-size:12.5px;font-weight:650;vertical-align:bottom;max-width:11em;overflow-wrap:anywhere;border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 24%,transparent)}
.selfp-cases .selfp-cs-table tbody td{max-width:16em;overflow-wrap:anywhere}
.selfp-cases .selfp-cs-table tbody tr:last-child>*{border-bottom:0}
.selfp-cases .selfp-cs-table .selfp-cs-num{padding:7px 8px 7px 2px;width:1.6em;text-align:right;font-size:12px;font-weight:600;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-cases .selfp-cs-hide{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.selfp-cases .selfp-cs-table .is-then{background:color-mix(in srgb,var(--selfp-accent) 9%,var(--selfp-bg));font-weight:650}
.selfp-cases .selfp-cs-table thead .is-then{color:var(--selfp-accent);border-bottom-color:var(--selfp-accent)}
.selfp-cases .selfp-cs-table .is-first-then{border-left:2px solid color-mix(in srgb,var(--selfp-accent) 45%,transparent)}
.selfp-cases .selfp-cs-table thead .is-then:last-child{border-radius:0 9px 0 0}
.selfp-cases .selfp-cs-table tbody tr:last-child .is-then:last-child{border-radius:0 0 9px 0}
.selfp-cases .selfp-cs-table tr.is-lit>*{background:color-mix(in srgb,var(--selfp-accent) 7%,var(--selfp-bg))}
.selfp-cases .selfp-cs-table tr.is-lit .is-then{background:color-mix(in srgb,var(--selfp-accent) 20%,var(--selfp-bg))}
.selfp-cases .selfp-cs-table tr.is-lit .selfp-cs-num{color:var(--selfp-accent)}
.selfp-cases .selfp-cs-table tr.is-clash .selfp-cs-num{color:var(--ui-danger,#d64545);box-shadow:inset 3px 0 0 var(--ui-danger,#d64545)}
.selfp-cases .selfp-cs-mark{display:inline-block;width:16px;height:16px;vertical-align:-3px;border-radius:50%;background:var(--cs-c);position:relative}
.selfp-cases .selfp-cs-mark::after{content:"";position:absolute;inset:0;background:var(--selfp-bg);-webkit-mask:var(--cs-i) center/10px 10px no-repeat;mask:var(--cs-i) center/10px 10px no-repeat}
.selfp-cases .is-yes .selfp-cs-mark{--cs-c:var(--ui-success,#2e9d5b);--cs-i:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")}
.selfp-cases .is-no .selfp-cs-mark{--cs-c:var(--ui-danger,#d64545);--cs-i:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2 2l6 6M8 2l-6 6' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E")}
.selfp-cases .is-any .selfp-cs-mark{width:14px;height:2px;vertical-align:4px;border-radius:1px;background:color-mix(in srgb,var(--selfp-fg) 28%,transparent)}
.selfp-cases .is-any .selfp-cs-mark::after{content:none}
@media (max-width:520px){.selfp-cases .selfp-cs-table th,.selfp-cases .selfp-cs-table td{padding:6px 9px}}
@media print{.selfp-cases .selfp-cs-wrap{overflow:visible}.selfp-cases .selfp-cs-mark,.selfp-cases .is-then,.selfp-cases tr.is-lit>*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
