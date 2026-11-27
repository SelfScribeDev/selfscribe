/** `arc`: a smooth curve with a soft fill over a floor line, a dot on each beat, and the beats named under the floor in slots centred on their dots. */
export const CSS = `
pre.selfp-arc{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-arc .selfp-ar-box{max-width:760px;font:12.5px/1.3 var(--selfp-font);color:var(--selfp-fg)}
.selfp-arc .selfp-ar-plot{position:relative;height:170px;border-bottom:1px solid color-mix(in srgb,var(--selfp-fg) 28%,transparent)}
.selfp-arc .selfp-ar-svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.selfp-arc .selfp-ar-fill{fill:var(--selfp-accent);fill-opacity:.13;stroke:none}
.selfp-arc .selfp-ar-line{fill:none;stroke:var(--selfp-accent);stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round}
.selfp-arc .selfp-ar-drop{stroke:color-mix(in srgb,var(--selfp-fg) 14%,transparent);stroke-width:1}
.selfp-arc .selfp-ar-drop.is-lit{stroke:color-mix(in srgb,var(--selfp-accent) 60%,transparent)}
.selfp-arc .selfp-ar-dot{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--selfp-accent);box-shadow:0 0 0 2.5px var(--selfp-bg);outline:none;cursor:default}
.selfp-arc .selfp-ar-dot.is-lit{width:16px;height:16px;margin:-8px 0 0 -8px;box-shadow:0 0 0 3px var(--selfp-bg),0 0 0 5px color-mix(in srgb,var(--selfp-accent) 35%,transparent)}
.selfp-arc .selfp-ar-dot:focus-visible{box-shadow:0 0 0 2.5px var(--selfp-bg),0 0 0 4.5px var(--selfp-fg)}
.selfp-arc .selfp-ar-dot::after{content:attr(data-v);position:absolute;left:50%;bottom:calc(100% + 6px);transform:translateX(-50%);padding:1px 7px;border:1px solid var(--selfp-border);border-radius:7px;background:var(--selfp-bg);font:600 11.5px/1.4 var(--selfp-font);color:var(--selfp-fg);white-space:nowrap;opacity:0;pointer-events:none}
.selfp-arc .selfp-ar-dot:hover::after,.selfp-arc .selfp-ar-dot:focus-visible::after{opacity:1}
.selfp-arc .selfp-ar-names{display:grid;column-gap:0;row-gap:5px;padding-top:7px}
.selfp-arc .selfp-ar-name{display:flex;flex-direction:column;align-items:center;gap:1px;min-width:0;padding:0 3px;text-align:center;overflow-wrap:break-word;hyphens:auto}
.selfp-arc .selfp-ar-word{font-weight:500;max-width:100%}
.selfp-arc .selfp-ar-note{font-size:11px;color:var(--selfp-muted);max-width:100%}
.selfp-arc .selfp-ar-name.is-lit .selfp-ar-word{font-weight:650;color:color-mix(in srgb,var(--selfp-accent) 70%,var(--selfp-fg))}
.selfp-arc .selfp-ar-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:12px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (prefers-reduced-motion:no-preference){.selfp-arc .selfp-ar-dot::after{transition:opacity .12s}}
@media (max-width:520px){.selfp-arc .selfp-ar-plot{height:140px}.selfp-arc .selfp-ar-box{font-size:12px}.selfp-arc .selfp-ar-name{padding:0 2px}}
@media print{.selfp-arc .selfp-ar-fill,.selfp-arc .selfp-ar-line,.selfp-arc .selfp-ar-dot,.selfp-arc .selfp-ar-verdict{-webkit-print-color-adjust:exact;print-color-adjust:exact}.selfp-arc .selfp-ar-dot::after{display:none}}
`;
