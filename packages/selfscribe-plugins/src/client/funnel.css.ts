/** `funnel`: centred bars narrowing down, the words over each bar, and between two bars a narrowing band with the share that went on. */
export const CSS = `
pre.selfp-funnel{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-funnel .selfp-fn-list{display:flex;flex-direction:column;max-width:680px;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-funnel .selfp-fn-stage{position:relative;display:flex;justify-content:center;align-items:center;min-height:36px;padding:6px 12px;box-sizing:border-box;text-align:center}
.selfp-funnel .selfp-fn-bar{position:absolute;top:0;bottom:0;left:50%;transform:translateX(-50%);min-width:3px;border-radius:7px;background:color-mix(in srgb,var(--selfp-accent) var(--fn-k,24%),var(--selfp-bg))}
.selfp-funnel .selfp-fn-words{position:relative;display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;gap:1px 8px;max-width:100%;min-width:0;overflow-wrap:anywhere;text-shadow:0 0 2px var(--selfp-bg),0 0 3px var(--selfp-bg),0 0 5px var(--selfp-bg)}
.selfp-funnel .selfp-fn-name{font-weight:600}
.selfp-funnel .selfp-fn-said{font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-funnel .selfp-fn-all{font-size:11.5px;color:color-mix(in srgb,var(--selfp-fg) 76%,transparent);font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-funnel .selfp-fn-note{flex-basis:100%;font-size:11.5px;color:color-mix(in srgb,var(--selfp-fg) 76%,transparent)}
.selfp-funnel .selfp-fn-step{position:relative;display:flex;justify-content:center;align-items:center;min-height:24px;padding:2px 12px;box-sizing:border-box;text-align:center}
.selfp-funnel .selfp-fn-neck{position:absolute;inset:0;background:color-mix(in srgb,var(--selfp-accent) 9%,var(--selfp-bg))}
.selfp-funnel .selfp-fn-rate{position:relative;font-size:11.5px;color:color-mix(in srgb,var(--selfp-fg) 76%,transparent);font-variant-numeric:tabular-nums}
.selfp-funnel .selfp-fn-rate::before{content:"\\2193  "}
.selfp-funnel .selfp-fn-step.is-more .selfp-fn-rate{color:color-mix(in srgb,var(--ui-warning,#c98a1a) 70%,var(--selfp-fg))}
.selfp-funnel .selfp-fn-step.is-more .selfp-fn-rate::before{content:"\\2191  "}
.selfp-funnel .selfp-fn-stage.is-lit .selfp-fn-bar{background:color-mix(in srgb,var(--selfp-accent) 40%,var(--selfp-bg));box-shadow:0 0 0 1.5px color-mix(in srgb,var(--selfp-accent) 80%,transparent)}
.selfp-funnel .selfp-fn-stage.is-lit .selfp-fn-name{font-weight:650}
.selfp-funnel .has-lit .selfp-fn-stage:not(.is-lit) .selfp-fn-bar{opacity:.55}
.selfp-funnel .selfp-fn-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (max-width:520px){.selfp-funnel .selfp-fn-stage,.selfp-funnel .selfp-fn-step{padding-left:4px;padding-right:4px}.selfp-funnel .selfp-fn-words{gap:0 6px}}
@media print{.selfp-funnel .selfp-fn-bar,.selfp-funnel .selfp-fn-neck,.selfp-funnel .selfp-fn-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
