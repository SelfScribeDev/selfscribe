/** `swot`: four panels in a two by two, each topped by its colour with a quiet hint of what it means, the points as a plain list; one column on a phone. */
export const CSS = `
pre.selfp-swot{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-swot .selfp-sw-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg);max-width:860px}
.selfp-swot .selfp-sw-panel{min-width:0;padding:10px 14px 12px;border:1px solid color-mix(in srgb,var(--sw-c) 24%,var(--selfp-border));border-top:3px solid var(--sw-c);border-radius:9px;background:color-mix(in srgb,var(--sw-c) 6%,var(--selfp-bg))}
.selfp-swot .selfp-sw-panel.is-empty{background:var(--selfp-bg);border-style:dashed;border-top-style:solid}
.selfp-swot .selfp-sw-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 10px;margin-bottom:7px}
.selfp-swot .selfp-sw-name{font-size:12.5px;font-weight:650;letter-spacing:.05em;text-transform:uppercase;color:color-mix(in srgb,var(--sw-c) 72%,var(--selfp-fg))}
.selfp-swot .selfp-sw-hint{font-size:11.5px;color:var(--selfp-muted)}
.selfp-swot .selfp-sw-list{display:flex;flex-direction:column;gap:5px;margin:0;padding:0;list-style:none}
.selfp-swot .selfp-sw-list li{position:relative;margin:0;padding-left:15px;overflow-wrap:anywhere}
.selfp-swot .selfp-sw-list li::before{content:"";position:absolute;left:2px;top:.6em;width:6px;height:6px;border-radius:50%;background:color-mix(in srgb,var(--sw-c) 65%,var(--selfp-bg))}
.selfp-swot .selfp-sw-list li.is-lit{font-weight:650}
.selfp-swot .selfp-sw-list li.is-lit::before{background:var(--sw-c);box-shadow:0 0 0 2.5px color-mix(in srgb,var(--sw-c) 30%,transparent)}
.selfp-swot .selfp-sw-note{display:block;font-size:12px;font-weight:500;color:var(--selfp-muted)}
.selfp-swot .selfp-sw-none{margin:0;font-size:12.5px;font-style:italic;color:var(--selfp-muted)}
.selfp-swot .selfp-sw-so{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media (max-width:520px){.selfp-swot .selfp-sw-grid{grid-template-columns:minmax(0,1fr)}}
@media print{.selfp-swot .selfp-sw-panel{break-inside:avoid}.selfp-swot .selfp-sw-panel,.selfp-swot .selfp-sw-list li::before,.selfp-swot .selfp-sw-so{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
