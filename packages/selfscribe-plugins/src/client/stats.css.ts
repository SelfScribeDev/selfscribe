/** `stats`: a grid of equal tiles, the name small above a large value, the change in green or red with its mark, a quiet trend line along the foot. */
export const CSS = `
pre.selfp-stats{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-stats .selfp-sts-grid{display:grid;grid-template-columns:repeat(var(--sts-c,3),minmax(0,1fr));gap:10px;max-width:min(100%,calc(var(--sts-c,3) * 230px));font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-stats .selfp-sts-tile{display:flex;flex-direction:column;gap:3px;min-width:0;padding:12px 14px;box-sizing:border-box;border:1px solid var(--selfp-border);border-radius:10px;background:color-mix(in srgb,var(--selfp-fg) 2.5%,var(--selfp-bg))}
.selfp-stats .selfp-sts-name{font-size:12.5px;font-weight:550;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-stats .has-long .selfp-sts-name{min-height:2.7em}
.selfp-stats .selfp-sts-value{margin-top:1px;font-size:var(--sts-v,26px);font-weight:650;line-height:1.15;letter-spacing:-.01em;font-variant-numeric:tabular-nums;overflow-wrap:break-word}
.selfp-stats .selfp-sts-foot{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;margin-top:2px;font-size:12px;line-height:1.35;color:var(--selfp-muted)}
.selfp-stats .selfp-sts-note{min-width:0;overflow-wrap:anywhere}
.selfp-stats .selfp-sts-change{display:inline-flex;align-items:center;gap:4px;font-weight:650;font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--selfp-muted)}
.selfp-stats .is-good .selfp-sts-change{color:color-mix(in srgb,var(--ui-success,#2e9d5b) 82%,var(--selfp-fg))}
.selfp-stats .is-bad .selfp-sts-change{color:color-mix(in srgb,var(--ui-danger,#d64545) 82%,var(--selfp-fg))}
.selfp-stats .selfp-sts-mark{width:9px;height:9px;flex:none;fill:currentColor}
.selfp-stats .selfp-sts-trend{display:block;margin-top:auto;padding-top:8px}
.selfp-stats .selfp-sts-spark{display:block;width:100%;height:24px;overflow:visible}
.selfp-stats .selfp-sts-line{fill:none;stroke:var(--selfp-accent);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.selfp-stats .selfp-sts-area{fill:color-mix(in srgb,var(--selfp-accent) 12%,transparent);stroke:none}
.selfp-stats .selfp-sts-tile.is-lit{border-color:color-mix(in srgb,var(--selfp-accent) 60%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--selfp-accent) 60%,transparent);background:color-mix(in srgb,var(--selfp-accent) 7%,var(--selfp-bg))}
.selfp-stats .selfp-sts-tile.is-lit .selfp-sts-name{color:var(--selfp-accent);font-weight:650}
.selfp-stats .selfp-sts-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (max-width:520px){.selfp-stats .selfp-sts-grid{grid-template-columns:repeat(var(--sts-p,2),minmax(0,1fr));gap:8px;max-width:none}.selfp-stats .selfp-sts-tile{padding:10px 12px}.selfp-stats .selfp-sts-tile.is-odd-last{grid-column:1/-1}.selfp-stats .selfp-sts-value{font-size:calc(var(--sts-v,26px) * .86)}}
.selfp-stats{container-type:inline-size}
@container (max-width:520px){.selfp-stats .selfp-sts-grid{grid-template-columns:repeat(var(--sts-p,2),minmax(0,1fr));gap:8px;max-width:none}.selfp-stats .selfp-sts-tile{padding:10px 12px}.selfp-stats .selfp-sts-tile.is-odd-last{grid-column:1/-1}.selfp-stats .selfp-sts-value{font-size:calc(var(--sts-v,26px) * .86)}}
@media print{.selfp-stats .selfp-sts-tile{break-inside:avoid}.selfp-stats .selfp-sts-tile,.selfp-stats .selfp-sts-change,.selfp-stats .selfp-sts-spark,.selfp-stats .selfp-sts-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
