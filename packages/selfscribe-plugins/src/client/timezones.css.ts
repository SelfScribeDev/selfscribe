/* timezones: a ruled table a place a row, the local time large with the day when it differs, a word for the part of the day, and a strip of the 24 hours around the moment shaded by working hours, evening and night, the moment a line down through every strip. */
export const CSS = `
pre.selfp-timezones{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-timezones{--tz-work:color-mix(in srgb,var(--ui-success,#2e9d5b) 34%,var(--selfp-bg));--tz-early:color-mix(in srgb,var(--ui-warning,#c98a1a) 30%,var(--selfp-bg));--tz-evening:color-mix(in srgb,var(--ui-warning,#c98a1a) 40%,var(--selfp-bg));--tz-night:color-mix(in srgb,#2b3a78 62%,var(--selfp-bg));--tz-work-dot:var(--ui-success,#2e9d5b);--tz-evening-dot:var(--ui-warning,#c98a1a);--tz-night-dot:color-mix(in srgb,#3b4aa0 75%,var(--selfp-fg))}
.selfp-timezones .selfp-tz-wrap{max-width:100%;overflow-x:auto}
.selfp-timezones .selfp-tz-table{border-collapse:collapse;width:100%;max-width:46rem;margin:0;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg);font-variant-numeric:tabular-nums}
.selfp-timezones .selfp-tz-cap{caption-side:top;text-align:left;padding:0 0 8px}
.selfp-timezones .selfp-tz-title{display:block;font:650 14px/1.3 var(--selfp-font);color:var(--selfp-heading)}
.selfp-timezones .selfp-tz-when{display:block;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-timezones .selfp-tz-title+.selfp-tz-when{margin-top:1px}
.selfp-timezones .selfp-tz-table th,.selfp-timezones .selfp-tz-table td{padding:7px 10px 7px 0;text-align:left;vertical-align:middle;border:0;border-bottom:1px solid var(--selfp-border);background:none}
.selfp-timezones .selfp-tz-table thead th{font:600 11.5px/1.2 var(--selfp-font);color:var(--selfp-muted);border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 24%,transparent);padding-top:3px;padding-bottom:5px;vertical-align:bottom}
.selfp-timezones .selfp-tz-place{width:30%;min-width:7.5em}
.selfp-timezones tbody .selfp-tz-place{font-weight:400}
.selfp-timezones .selfp-tz-name{display:block;font-weight:600}
.selfp-timezones .selfp-tz-off{display:block;font-size:11.5px;color:var(--selfp-muted);margin-top:1px}
.selfp-timezones .selfp-tz-time{width:28%;min-width:8.5em;white-space:nowrap}
.selfp-timezones .selfp-tz-line{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 7px}
.selfp-timezones .selfp-tz-clock{font:650 16px/1.2 var(--selfp-font);font-variant-numeric:tabular-nums;color:var(--selfp-heading)}
.selfp-timezones .selfp-tz-day{font-size:12px;color:var(--selfp-muted)}
.selfp-timezones .selfp-tz-shift{display:inline-block;padding:1px 5px;border-radius:999px;font:700 10.5px/1.3 var(--selfp-font);color:var(--selfp-accent);background:color-mix(in srgb,var(--selfp-accent) 13%,transparent)}
.selfp-timezones .selfp-tz-shift.is-before{color:color-mix(in srgb,var(--ui-warning,#c98a1a) 80%,var(--selfp-fg));background:color-mix(in srgb,var(--ui-warning,#c98a1a) 14%,transparent)}
.selfp-timezones .selfp-tz-band{display:block;margin-top:2px;font-size:11.5px;color:var(--selfp-muted)}
.selfp-timezones .selfp-tz-band::before{content:"";display:inline-block;width:7px;height:7px;margin-right:5px;border-radius:50%;vertical-align:.05em;background:var(--tz-evening-dot)}
.selfp-timezones .selfp-tz-band.is-work::before{background:var(--tz-work-dot)}
.selfp-timezones .selfp-tz-band.is-night::before{background:var(--tz-night-dot)}
.selfp-timezones .selfp-tz-strip{width:42%;min-width:11rem;padding-right:2px}
.selfp-timezones tbody .selfp-tz-strip{padding-top:19px;padding-bottom:9px}
.selfp-timezones .selfp-tz-ends{display:flex;justify-content:space-between;font-weight:500}
.selfp-timezones .selfp-tz-bar{position:relative;display:block;height:13px;border-radius:4px;background:var(--tz-night)}
.selfp-timezones .selfp-tz-run{position:absolute;top:0;bottom:0;background:var(--tz-night)}
.selfp-timezones .selfp-tz-run:first-child{border-radius:4px 0 0 4px}
.selfp-timezones .selfp-tz-run:last-of-type{border-radius:0 4px 4px 0}
.selfp-timezones .selfp-tz-run.is-work{background:var(--tz-work)}
.selfp-timezones .selfp-tz-run.is-early{background:var(--tz-early)}
.selfp-timezones .selfp-tz-run.is-evening{background:var(--tz-evening)}
.selfp-timezones .selfp-tz-midnight{position:absolute;top:-4px;bottom:-2px;width:1px;margin-left:-.5px;background:color-mix(in srgb,var(--selfp-fg) 50%,transparent)}
.selfp-timezones .selfp-tz-mid-label{position:absolute;top:-17px;transform:translateX(-50%);font:600 10px/1.2 var(--selfp-font);color:var(--selfp-muted);white-space:nowrap}
.selfp-timezones .selfp-tz-now{position:absolute;left:50%;top:-5px;bottom:-5px;width:2px;margin-left:-1px;border-radius:1px;background:var(--selfp-accent);box-shadow:0 0 0 1.5px var(--selfp-bg)}
.selfp-timezones .selfp-tz-row.is-origin .selfp-tz-clock{color:var(--selfp-accent)}
.selfp-timezones .selfp-tz-row.is-lit>*{background:color-mix(in srgb,var(--selfp-accent) 7%,transparent)}
.selfp-timezones .selfp-tz-row.is-lit .selfp-tz-name{color:var(--selfp-accent)}
.selfp-timezones .selfp-tz-row.is-reader>*{border-top:2px dashed color-mix(in srgb,var(--selfp-fg) 22%,transparent);border-bottom:0}
.selfp-timezones .selfp-tz-row.is-reader .selfp-tz-name{font-style:italic}
.selfp-timezones .selfp-tz-unknown{font-style:italic;color:var(--ui-danger,#d64545)}
.selfp-timezones .selfp-tz-row.is-unknown .selfp-tz-name{text-decoration:underline wavy color-mix(in srgb,var(--ui-danger,#d64545) 70%,transparent);text-underline-offset:3px}
.selfp-timezones .selfp-tz-source{margin:0;padding:10px 12px;font:12.5px/1.5 var(--selfp-mono);white-space:pre-wrap;color:var(--selfp-fg);background:var(--selfp-well);border:1px solid var(--selfp-border);border-radius:var(--selfp-radius)}
@media (max-width:560px){.selfp-timezones .selfp-tz-strip{display:none}.selfp-timezones .selfp-tz-place{width:auto}}
@media print{.selfp-timezones .selfp-tz-wrap{overflow:visible}.selfp-timezones .selfp-tz-bar,.selfp-timezones .selfp-tz-run,.selfp-timezones .selfp-tz-now,.selfp-timezones .selfp-tz-midnight,.selfp-timezones .selfp-tz-band::before,.selfp-timezones .selfp-tz-shift,.selfp-timezones .selfp-tz-row>*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
