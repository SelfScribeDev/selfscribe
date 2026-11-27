/* org: a card a post, an elbow line down from each head to a bar over its reports; each department takes a tone and the head of all is neutral. The SVG keeps its own size and scrolls sideways; on a phone the indented list under it shows instead. */
export const CSS = `
pre.selfp-org{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-org .selfp-og-wrap{overflow-x:auto;overflow-y:hidden;padding:2px 0 6px}
.selfp-org .selfp-og-svg{display:block;max-width:none;overflow:visible;font-family:var(--selfp-font)}
.selfp-org .selfp-og-link{fill:none;stroke:color-mix(in srgb,var(--selfp-fg) 34%,transparent);stroke-width:1.4}
.selfp-org .selfp-og-card{fill:color-mix(in srgb,var(--og-c) 7%,var(--selfp-bg));stroke:color-mix(in srgb,var(--og-c) 42%,transparent);stroke-width:1.2}
.selfp-org .selfp-og-name{font:650 13px var(--selfp-font);fill:var(--selfp-fg)}
.selfp-org .selfp-og-role{font:500 11.5px var(--selfp-font);fill:var(--selfp-muted)}
.selfp-org .is-vacant .selfp-og-card{fill:var(--selfp-bg);stroke:color-mix(in srgb,var(--selfp-fg) 42%,transparent);stroke-dasharray:4 3}
.selfp-org .is-vacant .selfp-og-name{fill:var(--selfp-muted);font-weight:550}
.selfp-org .is-lit .selfp-og-card{fill:color-mix(in srgb,var(--selfp-accent) 12%,var(--selfp-bg));stroke:var(--selfp-accent);stroke-width:2}
.selfp-org .is-lit .selfp-og-name{fill:var(--selfp-accent)}
.selfp-org .selfp-og-post{outline:none}
.selfp-org .selfp-og-post:focus-visible .selfp-og-card{stroke:var(--selfp-accent);stroke-width:2.5}
.selfp-org .selfp-og-list,.selfp-org .selfp-og-list ul{list-style:none;margin:0;padding:0}
.selfp-org .selfp-og-list{display:none;font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg)}
.selfp-org .selfp-og-list li{margin:0;padding:3px 0}
.selfp-org .selfp-og-list ul{margin-left:14px}
.selfp-org .selfp-og-list ul>li{position:relative;padding-left:16px}
.selfp-org .selfp-og-list ul>li::before{content:"";position:absolute;left:0;top:0;bottom:0;border-left:1.5px solid color-mix(in srgb,var(--selfp-fg) 30%,transparent)}
.selfp-org .selfp-og-list ul>li:last-child::before{bottom:auto;height:18px}
.selfp-org .selfp-og-list ul>li::after{content:"";position:absolute;left:0;top:18px;width:12px;border-top:1.5px solid color-mix(in srgb,var(--selfp-fg) 30%,transparent)}
.selfp-org .selfp-og-item{display:block;width:fit-content;max-width:100%;box-sizing:border-box;padding:5px 10px;border:1px solid var(--selfp-border);border-radius:7px;background:var(--selfp-bg);overflow-wrap:anywhere}
.selfp-org .selfp-og-item b{font-weight:650}
.selfp-org .selfp-og-lrole{font-size:12px;color:var(--selfp-muted)}
.selfp-org .selfp-og-item.is-lit{border-color:var(--selfp-accent);background:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-bg))}
.selfp-org .selfp-og-item.is-lit b{color:var(--selfp-accent)}
.selfp-org .selfp-og-item.is-vacant{border-style:dashed;border-color:color-mix(in srgb,var(--selfp-fg) 40%,transparent)}
.selfp-org .selfp-og-item.is-vacant b{font-weight:550;color:var(--selfp-muted)}
@media (max-width:520px){.selfp-org .selfp-og-wrap{display:none}.selfp-org .selfp-og-list{display:block}}
@media print{.selfp-org .selfp-og-wrap{display:block;overflow:visible}.selfp-org .selfp-og-list{display:none}.selfp-org .selfp-og-svg{max-width:100%;height:auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
