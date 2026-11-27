/** `who`: tasks against people; each part is a small coloured letter badge, a flagged task is marked in amber, and a legend sits under the grid. */
export const CSS = `
pre.selfp-who{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-who .selfp-wh-wrap{overflow-x:auto;max-width:100%;border-radius:9px}
.selfp-who .selfp-wh-wrap:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-who .selfp-wh-table{border-collapse:separate;border-spacing:0;width:auto;margin:0;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-who .selfp-wh-table th,.selfp-who .selfp-wh-table td{padding:7px 10px;border:0;border-bottom:1px solid var(--selfp-border);background:none;vertical-align:middle}
.selfp-who .selfp-wh-table thead th{font-size:12.5px;font-weight:650;text-align:center;vertical-align:bottom;min-width:3.5em;max-width:9em;overflow-wrap:anywhere;border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 24%,transparent)}
.selfp-who .selfp-wh-table .selfp-wh-corner{border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 24%,transparent)}
.selfp-who .selfp-wh-table tbody th{text-align:left;font-weight:550;padding-left:2px;min-width:8em;max-width:18em;overflow-wrap:anywhere}
.selfp-who .selfp-wh-table tbody td{text-align:center;white-space:nowrap}
.selfp-who .selfp-wh-table tbody tr:last-child th,.selfp-who .selfp-wh-table tbody tr:last-child td{border-bottom:0}
.selfp-who .selfp-wh-table tbody td:nth-child(even){background:color-mix(in srgb,var(--selfp-fg) 3%,transparent)}
.selfp-who .selfp-wh-task{display:block}
.selfp-who .selfp-wh-flag{display:block;margin-top:2px;font-size:11.5px;font-weight:600;color:color-mix(in srgb,var(--ui-warning,#c98a1a) 80%,var(--selfp-fg))}
.selfp-who .selfp-wh-flag::before{content:"\\26A0\\FE0E  ";font-weight:400}
.selfp-who tr.is-flagged th{box-shadow:inset 3px 0 0 var(--ui-warning,#c98a1a);padding-left:10px}
.selfp-who tr.is-lit th .selfp-wh-task{font-weight:650;color:var(--selfp-accent)}
.selfp-who .selfp-wh-badge{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;margin:1px 2px;padding:0 4px;box-sizing:border-box;border:1px solid color-mix(in srgb,var(--wh-c) 55%,transparent);border-radius:6px;background:color-mix(in srgb,var(--wh-c) 16%,var(--selfp-bg));color:color-mix(in srgb,var(--wh-c) 78%,var(--selfp-fg));font:650 12px/1 var(--selfp-font)}
.selfp-who .selfp-wh-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:9px 0 0;padding:0;list-style:none;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-who .selfp-wh-legend li{display:flex;align-items:center;gap:4px;margin:0}
.selfp-who .selfp-wh-legend .selfp-wh-badge{min-width:19px;height:19px;font-size:11px;margin:0}
@media (max-width:520px){.selfp-who .selfp-wh-table th,.selfp-who .selfp-wh-table td{padding:6px 6px}.selfp-who .selfp-wh-table tbody th{min-width:6.5em;padding-left:2px}.selfp-who tr.is-flagged th{padding-left:8px}}
@media print{.selfp-who .selfp-wh-wrap{overflow:visible}.selfp-who .selfp-wh-badge,.selfp-who tr.is-flagged th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
