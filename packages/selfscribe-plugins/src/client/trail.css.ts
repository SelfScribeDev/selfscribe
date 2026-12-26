/** `trail`: what the steps across and a reader's ticks add. The list down the page is in `styles-more.ts`. A tick is the reader's own, so it shows on screen only: paper shows the marks as written. */
export const CSS = `
.selfp-trail .selfp-trail-text[role=button]{cursor:pointer;border-radius:4px}
.selfp-trail .selfp-trail-text[role=button]:hover{text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--selfp-fg) 30%,transparent);text-underline-offset:3px}
.selfp-trail .selfp-trail-text[role=button]:focus{outline:0}
.selfp-trail .selfp-trail-text[role=button]:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-trail .selfp-trail-wrap{container-type:inline-size}
.selfp-trail .selfp-trail-wrap.is-across>.selfp-trail-list{display:none}
.selfp-trail .selfp-trail-across{display:flex;flex-wrap:wrap;row-gap:18px;line-height:1.35}
.selfp-trail .selfp-trail-stop{flex:1 1 9em;min-width:7.5em;max-width:15em;padding-right:16px;box-sizing:border-box}
.selfp-trail .selfp-trail-hrail{position:relative;display:block;height:24px;margin-right:-16px}
.selfp-trail .selfp-trail-hline{position:absolute;top:11.25px;height:0;border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 34%,transparent)}
.selfp-trail .selfp-trail-hline.is-in{left:0;width:9px}
.selfp-trail .selfp-trail-hline.is-out{left:9px;right:0}
.selfp-trail .selfp-trail-hdot{position:absolute;left:0;top:0;overflow:visible}
.selfp-trail .selfp-trail-across .selfp-trail-text{display:block;margin:3px 0 0;overflow-wrap:anywhere}
.selfp-trail .selfp-trail-hextra{display:block;margin-top:1px;font-size:.8em;line-height:1.35;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-trail .selfp-trail-forks{margin:6px 0 0 8.25px;padding-left:2px;border-left:1.5px solid color-mix(in srgb,var(--selfp-fg) 34%,transparent);font-size:.92em}
.selfp-trail .selfp-trail-fork{position:relative;display:flex;align-items:flex-start;padding-left:calc(var(--trail-d,0) * 12px);line-height:20px}
.selfp-trail .selfp-trail-fork::before{content:"";position:absolute;left:-3.5px;top:9.25px;width:calc(var(--trail-d,0) * 12px + 10px);border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 34%,transparent)}
.selfp-trail .selfp-trail-fdot{position:relative;flex:none;margin-top:-2px;overflow:visible}
.selfp-trail .selfp-trail-fbody{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.selfp-trail .selfp-trail-fork .selfp-trail-text{display:inline;margin:0}
.selfp-trail .selfp-trail-fork .selfp-trail-hextra{display:inline;margin-left:.5em;line-height:inherit}
@container (max-width:520px){.selfp-trail .selfp-trail-wrap.is-across>.selfp-trail-list{display:grid}.selfp-trail .selfp-trail-wrap.is-across>.selfp-trail-across{display:none}}
@media (max-width:520px){.selfp-trail .selfp-trail-wrap.is-across>.selfp-trail-list{display:grid}.selfp-trail .selfp-trail-wrap.is-across>.selfp-trail-across{display:none}}
@container (max-width:520px){.selfp-trail .selfp-trail-list:not(.is-lanes){display:block}.selfp-trail .selfp-trail-list:not(.is-lanes)>.selfp-trail-row{display:block;position:relative;padding:0 0 5px calc(var(--trail-rail) + 10px)}.selfp-trail .selfp-trail-list:not(.is-lanes)>.selfp-trail-row>.selfp-trail-railbox{position:absolute;left:0;top:0;width:var(--trail-rail);height:100%}.selfp-trail .selfp-trail-list:not(.is-lanes)>.selfp-trail-row>.selfp-trail-text{display:block;margin:0}.selfp-trail .selfp-trail-list:not(.is-lanes)>.selfp-trail-row>.selfp-trail-extra{margin-right:1em;line-height:18px;white-space:normal}}
@media screen{.selfp-trail .is-ticked>.selfp-trail-railbox .selfp-trail-dot,.selfp-trail .is-ticked>.selfp-trail-hrail .selfp-trail-dot,.selfp-trail .is-ticked>.selfp-trail-fdot .selfp-trail-dot{fill:var(--ui-success,#2e9d5b);stroke:var(--selfp-bg);stroke-width:1.5}.selfp-trail .is-ticked>.selfp-trail-railbox .selfp-trail-sign circle,.selfp-trail .is-ticked>.selfp-trail-hrail .selfp-trail-sign circle,.selfp-trail .is-ticked>.selfp-trail-fdot .selfp-trail-sign circle{fill:color-mix(in srgb,var(--ui-success,#2e9d5b) 22%,var(--selfp-bg))}.selfp-trail .is-ticked>.selfp-trail-text[role=button],.selfp-trail .is-ticked>.selfp-trail-fbody>.selfp-trail-text[role=button]{font-weight:400;color:var(--selfp-fg)}.selfp-trail .is-ticked>.selfp-trail-text[role=button]::after,.selfp-trail .is-ticked>.selfp-trail-fbody>.selfp-trail-text[role=button]::after{content:" \\2713";color:var(--ui-success,#2e9d5b);font-weight:650}.selfp-trail .is-unticked>.selfp-trail-railbox .selfp-trail-dot,.selfp-trail .is-unticked>.selfp-trail-hrail .selfp-trail-dot,.selfp-trail .is-unticked>.selfp-trail-fdot .selfp-trail-dot{fill:var(--selfp-bg);stroke:color-mix(in srgb,var(--selfp-fg) 55%,transparent)}.selfp-trail .is-unticked>.selfp-trail-text[role=button],.selfp-trail .is-unticked>.selfp-trail-fbody>.selfp-trail-text[role=button]{font-weight:600}}
@media print{.selfp-trail .selfp-trail-text[role=button]{cursor:auto;text-decoration:none}.selfp-trail .selfp-trail-hdot,.selfp-trail .selfp-trail-fdot{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
