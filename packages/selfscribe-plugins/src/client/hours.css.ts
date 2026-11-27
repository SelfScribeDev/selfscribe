/* clock: a dial (or seven day rows) beside a legend of each thing, its times and how long it lasts. */
export const CSS = `
pre.selfp-hours{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-hours .selfp-ck-box{display:flex;flex-wrap:wrap;align-items:center;gap:14px 28px;max-width:760px;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-hours .selfp-ck-dial{flex:0 0 auto;width:240px;max-width:100%;height:auto;overflow:visible}
.selfp-hours .selfp-ck-face{fill:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg));stroke:var(--selfp-border);stroke-width:1}
.selfp-hours .selfp-ck-tick{stroke:color-mix(in srgb,var(--selfp-fg) 30%,transparent);stroke-width:1}
.selfp-hours .selfp-ck-tick.is-major{stroke:color-mix(in srgb,var(--selfp-fg) 60%,transparent);stroke-width:2}
.selfp-hours .selfp-ck-hour{font:600 12px var(--selfp-font);fill:var(--selfp-muted)}
.selfp-hours .selfp-ck-arc{fill:none;stroke:color-mix(in srgb,var(--ck-c) 78%,var(--selfp-bg))}
.selfp-hours .selfp-ck-dot{fill:var(--ck-c);stroke:var(--selfp-bg);stroke-width:1.5}
.selfp-hours .has-lit .selfp-ck-thing:not(.is-lit) .selfp-ck-arc{stroke:color-mix(in srgb,var(--ck-c) 30%,var(--selfp-bg))}
.selfp-hours .has-lit .selfp-ck-thing:not(.is-lit) .selfp-ck-dot{fill:color-mix(in srgb,var(--ck-c) 40%,var(--selfp-bg))}
.selfp-hours .selfp-ck-thing.is-lit .selfp-ck-arc{stroke:var(--ck-c)}
.selfp-hours .selfp-ck-legend{flex:1 1 220px;min-width:0;list-style:none;margin:0;padding:0;display:grid;gap:8px}
.selfp-hours .selfp-ck-legend li{display:grid;grid-template-columns:12px minmax(0,1fr) max-content;column-gap:8px;align-items:baseline;margin:0}
.selfp-hours .selfp-ck-key{width:12px;height:12px;border-radius:3px;background:color-mix(in srgb,var(--ck-c) 78%,var(--selfp-bg));align-self:center}
.selfp-hours .selfp-ck-key.is-dot{border-radius:50%;background:var(--ck-c);transform:scale(.8)}
.selfp-hours .selfp-ck-legend b{font-weight:600;overflow-wrap:anywhere}
.selfp-hours .selfp-ck-long{font-size:12px;color:var(--selfp-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-hours .selfp-ck-said,.selfp-hours .selfp-ck-note{grid-column:2/-1;font-size:12px;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-hours .selfp-ck-note{font-style:italic}
.selfp-hours .selfp-ck-legend li.is-lit b{font-weight:650;color:color-mix(in srgb,var(--ck-c) 70%,var(--selfp-fg))}
.selfp-hours .selfp-ck-legend li.is-lit .selfp-ck-key{background:var(--ck-c);box-shadow:0 0 0 2px color-mix(in srgb,var(--ck-c) 30%,transparent)}
.selfp-hours .selfp-ck-box.is-week{flex-direction:column;align-items:stretch}
.selfp-hours .is-week .selfp-ck-legend{flex:none;align-content:start;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px 20px}
.selfp-hours .selfp-ck-week{display:grid;grid-template-columns:max-content minmax(0,1fr);column-gap:10px;row-gap:3px;align-items:center}
.selfp-hours .selfp-ck-axis{position:relative;height:18px}
.selfp-hours .selfp-ck-at{position:absolute;top:0;transform:translateX(-50%);font-size:11px;color:var(--selfp-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.selfp-hours .selfp-ck-at.is-start{transform:none}
.selfp-hours .selfp-ck-at.is-end{transform:translateX(-100%)}
.selfp-hours .selfp-ck-day{font-size:12px;font-weight:600;color:var(--selfp-muted)}
.selfp-hours .selfp-ck-track{position:relative;height:calc(var(--ck-lanes,1) * 10px + 6px);border-radius:6px;background:color-mix(in srgb,var(--selfp-fg) 5%,var(--selfp-bg))}
.selfp-hours .selfp-ck-line{position:absolute;top:0;bottom:0;width:1px;background:var(--selfp-bg)}
.selfp-hours .selfp-ck-seg{position:absolute;height:8px;min-width:2px;border-radius:3px;background:color-mix(in srgb,var(--ck-c) 78%,var(--selfp-bg))}
.selfp-hours .selfp-ck-pip{position:absolute;top:50%;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:var(--ck-c);box-shadow:0 0 0 1.5px var(--selfp-bg)}
.selfp-hours .has-lit .selfp-ck-seg:not(.is-lit){background:color-mix(in srgb,var(--ck-c) 28%,var(--selfp-bg))}
.selfp-hours .has-lit .selfp-ck-pip:not(.is-lit){background:color-mix(in srgb,var(--ck-c) 40%,var(--selfp-bg))}
.selfp-hours .selfp-ck-seg.is-lit{background:var(--ck-c)}
@media (max-width:520px){.selfp-hours .selfp-ck-box:not(.is-week){justify-content:center}.selfp-hours .selfp-ck-legend{flex-basis:100%}}
@media print{.selfp-hours .selfp-ck-dial *,.selfp-hours .selfp-ck-key,.selfp-hours .selfp-ck-track,.selfp-hours .selfp-ck-seg,.selfp-hours .selfp-ck-pip{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
