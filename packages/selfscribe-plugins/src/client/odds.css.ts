/* odds: an indented tree on a rail drawn row by row; chance, payoff and the average in right-aligned columns. */
export const CSS = `
pre.selfp-odds{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-odds .selfp-od-list{--od-gap:16px;display:grid;column-gap:var(--od-gap);align-items:baseline;max-width:720px;font:13.5px/24px var(--selfp-font);color:var(--selfp-fg)}
.selfp-odds .selfp-od-row,.selfp-odds .selfp-od-head{display:contents}
.selfp-odds .selfp-od-list .selfp-od-head span:empty{border-bottom-color:transparent}
.selfp-odds .selfp-od-head span{font:500 11px/20px var(--selfp-font);color:var(--selfp-muted);text-align:right;white-space:nowrap;border-bottom:1px solid var(--selfp-border);margin-bottom:4px}
.selfp-odds .selfp-od-railbox{position:relative;align-self:stretch;min-height:24px}
.selfp-odds .selfp-od-rail{position:absolute;left:0;top:0;height:100%;display:block;overflow:visible}
.selfp-odds .selfp-od-line{stroke:color-mix(in srgb,var(--selfp-fg) 34%,transparent);stroke-width:1.5;fill:none}
.selfp-odds .selfp-od-mark{stroke-width:1.5}
.selfp-odds .selfp-od-mark.is-choice{fill:var(--selfp-bg);stroke:var(--selfp-fg)}
.selfp-odds .selfp-od-mark.is-choice.is-best{fill:var(--ui-success,#2e9d5b);stroke:var(--ui-success,#2e9d5b)}
.selfp-odds .selfp-od-mark.is-chance{fill:var(--selfp-bg);stroke:color-mix(in srgb,var(--selfp-fg) 60%,transparent)}
.selfp-odds .selfp-od-mark.is-end{fill:color-mix(in srgb,var(--selfp-fg) 45%,var(--selfp-bg));stroke:none}
.selfp-odds .selfp-od-name{min-width:0;overflow-wrap:anywhere;line-height:1.35;padding:3px 0}
.selfp-odds .is-choice .selfp-od-name{font-weight:650}
.selfp-odds .is-lit .selfp-od-name{text-decoration:underline;text-decoration-color:var(--selfp-accent);text-decoration-thickness:2px;text-underline-offset:3px}
.selfp-odds .selfp-od-best{display:inline-block;margin-left:8px;padding:0 7px;font:600 10.5px/17px var(--selfp-font);letter-spacing:.05em;text-transform:uppercase;vertical-align:1px;color:var(--ui-success,#2e9d5b);background:color-mix(in srgb,var(--ui-success,#2e9d5b) 13%,var(--selfp-bg));border-radius:999px}
.selfp-odds .selfp-od-note{margin-left:8px;font-size:12px;font-weight:400;color:var(--selfp-muted)}
.selfp-odds .selfp-od-num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.selfp-odds .selfp-od-num.is-chance{font-size:12.5px;color:var(--selfp-muted)}
.selfp-odds .selfp-od-num.is-chance.is-rest{font-style:italic}
.selfp-odds .selfp-od-num.is-worth{font-weight:600}
.selfp-odds .is-choice .selfp-od-num.is-worth{font-weight:650}
.selfp-odds .is-best .selfp-od-num.is-worth{color:var(--ui-success,#2e9d5b)}
.selfp-odds .selfp-od-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--ui-success,#2e9d5b);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--ui-success,#2e9d5b) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
.selfp-odds .selfp-od-own{display:block;margin-top:3px}
@media (max-width:520px){.selfp-odds .selfp-od-list{--od-gap:10px;font-size:13px}.selfp-odds .selfp-od-head span{font-size:10.5px;white-space:normal;line-height:1.2;align-self:end;padding-bottom:3px}.selfp-odds .selfp-od-best{margin-left:5px}}
@media print{.selfp-odds .selfp-od-mark,.selfp-odds .selfp-od-best,.selfp-odds .selfp-od-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
