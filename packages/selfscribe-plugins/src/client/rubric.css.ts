/** `rubric`: a grid of criteria against levels; the level that applies is tinted, deeper the further along, and the rest are quiet. */
export const CSS = `
pre.selfp-rubric{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-rubric .selfp-rb-wrap{overflow-x:auto;max-width:100%;border-radius:10px}
.selfp-rubric .selfp-rb-wrap:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-rubric .selfp-rb-table{border-collapse:separate;border-spacing:4px;width:100%;min-width:calc(7em + var(--rb-n,4) * 9.5em);margin:0;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-rubric .selfp-rb-table th,.selfp-rubric .selfp-rb-table td{padding:8px 11px;text-align:left;vertical-align:top;border:0;background:none}
.selfp-rubric .selfp-rb-table thead th{font-size:12.5px;font-weight:650;vertical-align:bottom;padding-bottom:6px;border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 22%,transparent)}
.selfp-rubric .selfp-rb-table tbody th{width:7em;max-width:13em;padding-left:2px;font-weight:600;overflow-wrap:anywhere}
.selfp-rubric .selfp-rb-table tbody td{border-radius:8px;background:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg));overflow-wrap:anywhere}
.selfp-rubric .selfp-rb-table tr.is-marked td:not(.is-at){color:var(--selfp-muted)}
.selfp-rubric .selfp-rb-table td.is-at{background:color-mix(in srgb,var(--selfp-accent) var(--rb-k,18%),var(--selfp-bg));box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--selfp-accent) 55%,transparent);font-weight:550}
.selfp-rubric .selfp-rb-table tr.is-lit th{color:var(--selfp-accent);font-weight:650}
.selfp-rubric .selfp-rb-pts{display:inline-block;margin-left:6px;padding:0 6px;border:1px solid var(--selfp-border);border-radius:999px;font-size:11px;font-weight:600;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-rubric .selfp-rb-tick{display:inline-block;width:14px;height:14px;margin:0 6px -2px 0;border-radius:50%;background:var(--selfp-accent);position:relative}
.selfp-rubric .selfp-rb-tick::after{content:"";position:absolute;inset:0;background:var(--selfp-accent-fg,var(--selfp-bg));-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/9px 9px no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/9px 9px no-repeat}
.selfp-rubric .selfp-rb-foot{display:flex;flex-wrap:wrap;gap:4px 14px;margin:8px 0 0;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-rubric .selfp-rb-foot b{font-weight:650;color:var(--selfp-fg)}
.selfp-rubric .selfp-rb-score{font-weight:650;color:var(--selfp-accent)}
@media (max-width:520px){.selfp-rubric .selfp-rb-table{min-width:calc(6em + var(--rb-n,4) * 8.5em);font-size:13px}}
@media print{.selfp-rubric .selfp-rb-wrap{overflow:visible}.selfp-rubric .selfp-rb-table{min-width:0}.selfp-rubric .selfp-rb-table td,.selfp-rubric .selfp-rb-tick{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
