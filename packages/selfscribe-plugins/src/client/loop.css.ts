/* loop: stages in boxes round a ring, an arrow head halfway between each and the next; on a phone, a list that points back to its start. */
export const CSS = `
pre.selfp-loop{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-loop .selfp-lp-box{position:relative;width:100%;max-width:640px;aspect-ratio:4/3;margin-block:-3%;font:13.5px/1.3 var(--selfp-font);color:var(--selfp-fg)}
.selfp-loop .selfp-lp-arrows{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.selfp-loop .selfp-lp-ring{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 32%,transparent);stroke-width:1.5}
.selfp-loop .selfp-lp-ring.is-open{stroke-dasharray:4 4}
.selfp-loop .selfp-lp-head{fill:color-mix(in srgb,var(--selfp-fg) 62%,var(--selfp-bg))}
.selfp-loop .selfp-lp-sign{fill:var(--selfp-bg);stroke-width:1.3}
.selfp-loop .selfp-lp-sign.is-plus{stroke:var(--ui-success,#2e9d5b)}
.selfp-loop .selfp-lp-sign.is-minus{stroke:var(--ui-danger,#d64545)}
.selfp-loop .selfp-lp-signtext{font:700 10px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-loop .selfp-lp-centre{position:absolute;left:50%;top:50%;width:34%;transform:translate(-50%,-50%);display:flex;flex-direction:column;gap:4px;text-align:center}
.selfp-loop .selfp-lp-centre b{font-weight:650;font-size:14px;overflow-wrap:anywhere}
.selfp-loop .selfp-lp-verdict{font-size:12px;font-weight:600}
.selfp-loop .selfp-lp-verdict.is-reinforcing{color:color-mix(in srgb,var(--ui-warning,#c98a1a) 80%,var(--selfp-fg))}
.selfp-loop .selfp-lp-verdict.is-balancing{color:color-mix(in srgb,var(--selfp-accent) 80%,var(--selfp-fg))}
.selfp-loop .selfp-lp-list{position:absolute;inset:0;margin:0;padding:0;list-style:none}
.selfp-loop .selfp-lp-stage{position:absolute;width:var(--lp-w);box-sizing:border-box;margin:0;padding:7px 10px;transform:translate(-50%,-50%);border:1.5px solid color-mix(in srgb,var(--lp-c) 50%,var(--selfp-border));border-radius:10px;background:color-mix(in srgb,var(--lp-c) 9%,var(--selfp-bg));text-align:center}
.selfp-loop .selfp-lp-name{display:block;font-weight:600;color:color-mix(in srgb,var(--lp-c) 70%,var(--selfp-fg));overflow-wrap:anywhere;hyphens:auto}
.selfp-loop .selfp-lp-note{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;margin-top:2px;font-size:12px;line-height:1.3;color:var(--selfp-muted)}
.selfp-loop .is-many .selfp-lp-stage{padding:6px 8px;font-size:13px}
.selfp-loop .is-many .selfp-lp-note{-webkit-line-clamp:2}
.selfp-loop .selfp-lp-stage.is-lit{background:color-mix(in srgb,var(--lp-c) 22%,var(--selfp-bg));border-color:var(--lp-c);box-shadow:0 0 0 2px color-mix(in srgb,var(--lp-c) 25%,transparent)}
.selfp-loop .selfp-lp-stage.is-lit .selfp-lp-name{font-weight:650}
.selfp-loop .selfp-lp-stage::after{display:none}
@media (max-width:520px){.selfp-loop .selfp-lp-box{aspect-ratio:auto;display:flex;flex-direction:column;gap:12px}.selfp-loop .selfp-lp-arrows{display:none}.selfp-loop .selfp-lp-centre{position:static;width:auto;transform:none;text-align:left}.selfp-loop .selfp-lp-list{position:static;display:flex;flex-direction:column;gap:26px;padding-bottom:24px}.selfp-loop .selfp-lp-stage{position:relative;left:auto!important;top:auto!important;width:auto;transform:none}.selfp-loop .selfp-lp-stage::after{display:block;content:attr(data-after);position:absolute;left:0;right:0;top:100%;margin-top:4px;font:600 12px/18px var(--selfp-font);color:var(--selfp-muted);text-align:center}}
@media print{.selfp-loop .selfp-lp-stage,.selfp-loop .selfp-lp-sign,.selfp-loop .selfp-lp-head{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
