/**
 * `sheet`: a table ruled on every side in thin lines that print, each row tall enough for a line of handwriting (34 px, about 9 mm), the header repeated on each printed page, group rows across the table, tick boxes printed empty; no tints.
 *
 * A document folder may carry its own stylesheet that styles `td`, `th`, `tr` or
 * `table tr:first-child td` under `.self-doc` (one shaded and upper-cased the first row of every
 * table, at specificity 0,2,3). So the table, its rows and its cells are styled through the
 * block's class written twice (`.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td`, 0,3,3),
 * which outranks such rules without `!important`: the table sets the type, colour, letter
 * spacing and case, and rows and cells take them from it again. Every rule for a cell is at
 * least that strong and comes after the reset, so the sheet's own look wins over the reset.
 */
export const CSS = `
pre.selfp-sheet{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-sheet.selfp-sheet .selfp-sh-wrap{overflow-x:auto;max-width:100%;margin:0;padding:1px;box-sizing:border-box}
.selfp-sheet .selfp-sh-wrap:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-sheet.selfp-sheet .selfp-sh-table{border-collapse:collapse;width:100%;min-width:calc(var(--sh-n,3) * 5.5em);max-width:none;margin:0;border:0;font:13.5px/1.35 var(--selfp-font);letter-spacing:normal;text-transform:none;color:var(--selfp-fg);background:none}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-fixed{table-layout:fixed}
.selfp-sheet.selfp-sheet .selfp-sh-table thead,.selfp-sheet.selfp-sheet .selfp-sh-table tbody,.selfp-sheet.selfp-sheet .selfp-sh-table tr{font:inherit;letter-spacing:inherit;text-transform:inherit;color:inherit;background:none;vertical-align:middle}
.selfp-sheet.selfp-sheet .selfp-sh-table thead tr th,.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr th,.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td{padding:4px 8px;border:1px solid color-mix(in srgb,var(--selfp-fg) 50%,transparent);background:none;font:inherit;letter-spacing:inherit;text-transform:inherit;color:inherit;text-align:left;text-indent:0;vertical-align:middle;white-space:normal;overflow-wrap:anywhere}
.selfp-sheet.selfp-sheet .selfp-sh-table td span,.selfp-sheet.selfp-sheet .selfp-sh-table th span{margin:0;letter-spacing:inherit;text-transform:inherit;background:none}
.selfp-sheet.selfp-sheet .selfp-sh-table thead tr th{padding:6px 8px;font-size:12px;font-weight:650;line-height:1.3;vertical-align:bottom;border-bottom:1.5px solid color-mix(in srgb,var(--selfp-fg) 80%,transparent)}
.selfp-sheet.selfp-sheet .selfp-sh-table:not(.is-fixed) thead tr th{min-width:4em}
.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td{height:34px;box-sizing:border-box}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-tall tbody tr td,.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr.is-tall td{height:68px}
.selfp-sheet.selfp-sheet .selfp-sh-table thead tr th.is-num,.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td.is-num{width:3em;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td.is-num{color:var(--selfp-muted)}
.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr.selfp-sh-group th{padding:8px 8px 4px;font-size:11.5px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;text-align:left;color:var(--selfp-fg);border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 80%,transparent)}
.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td.is-hint{text-align:right;vertical-align:bottom;padding-bottom:3px}
.selfp-sheet.selfp-sheet .selfp-sh-table .selfp-sh-hint{font-size:11px;color:var(--selfp-muted);letter-spacing:.02em}
.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td.is-box{text-align:center}
.selfp-sheet.selfp-sheet .selfp-sh-table .selfp-sh-q{display:block;margin-bottom:2px;font-size:12px;color:var(--selfp-muted)}
.selfp-sheet.selfp-sheet .selfp-sh-table .selfp-sh-opts{display:flex;flex-wrap:wrap;gap:4px 16px}
.selfp-sheet.selfp-sheet .selfp-sh-table td.is-box .selfp-sh-opts{justify-content:center}
.selfp-sheet.selfp-sheet .selfp-sh-table .selfp-sh-opt{display:inline-flex;align-items:center;gap:6px;min-width:0}
.selfp-sheet.selfp-sheet .selfp-sh-table .selfp-sh-tick{flex:none;display:inline-block;width:14px;height:14px;padding:0;border:1.5px solid color-mix(in srgb,var(--selfp-fg) 75%,transparent);border-radius:2px;font:700 11px/11px var(--selfp-font);text-align:center}
.selfp-sheet.selfp-sheet .selfp-sh-table .selfp-sh-sub{display:block;margin-top:1px;font-size:11.5px;font-weight:400;line-height:1.3;color:var(--selfp-muted)}
.selfp-sheet.selfp-sheet .selfp-sh-table .selfp-sh-gap{display:inline-block;width:calc(var(--gap,6) * .62em);max-width:100%;height:1em;margin:0 2px;border-bottom:1px solid color-mix(in srgb,var(--selfp-fg) 70%,transparent);vertical-align:baseline}
.selfp-sheet.selfp-sheet .selfp-sh-table a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense{font-size:11px;min-width:0}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense thead tr th,.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense tbody tr th,.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense tbody tr td{padding:2px 3px}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense thead tr th{min-width:0;padding:3px 0;font-size:9.5px;letter-spacing:-.02em;text-align:center;white-space:nowrap;overflow-wrap:normal;overflow:hidden}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense thead tr th:first-child{white-space:normal;overflow-wrap:anywhere;letter-spacing:0;text-align:left;padding-left:5px}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense tbody tr td{height:26px}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense tbody tr td:first-child{padding-left:5px}
.selfp-sheet.selfp-sheet .selfp-sh-table.is-dense .selfp-sh-tick{width:11px;height:11px;border-width:1px}
.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr.is-lit td{font-weight:600}
.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr.is-lit td:first-child{border-left:3px solid var(--selfp-accent)}
@media (max-width:520px){.selfp-sheet.selfp-sheet .selfp-sh-table{font-size:13px}.selfp-sheet.selfp-sheet .selfp-sh-table thead tr th,.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td{padding-left:6px;padding-right:6px}}
@media print{pre.selfp-sheet{break-inside:auto}.selfp-sheet.selfp-sheet .selfp-sh-wrap{overflow:visible}.selfp-sheet.selfp-sheet .selfp-sh-table{min-width:0}.selfp-sheet.selfp-sheet .selfp-sh-table thead{display:table-header-group}.selfp-sheet.selfp-sheet .selfp-sh-table tr{break-inside:avoid}.selfp-sheet.selfp-sheet .selfp-sh-table tr.selfp-sh-group{break-after:avoid}.selfp-sheet.selfp-sheet .selfp-sh-table thead tr th,.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr th,.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr td{border-color:color-mix(in srgb,var(--selfp-fg) 75%,transparent)}.selfp-sheet.selfp-sheet .selfp-sh-table tbody tr.is-lit td:first-child{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
