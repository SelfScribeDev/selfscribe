/* formula: the formula set large with each name in its colour, a card a value with a field, and the result under them. */
export const CSS = `
pre.selfp-formula{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-formula .selfp-fml-root{display:flex;flex-direction:column;gap:12px;font:14px/1.4 var(--selfp-font);color:var(--selfp-fg);max-width:720px}
.selfp-formula .selfp-fml-box{display:flex;flex-direction:column;gap:12px;padding:14px 16px;border:1px solid var(--selfp-border);border-radius:12px;background:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg))}
.selfp-formula .selfp-fml-eq{font:500 21px/1.5 var(--selfp-font);color:var(--selfp-fg);overflow-wrap:anywhere}
.selfp-formula .selfp-fml-name{font-weight:650;color:color-mix(in srgb,var(--fml-c) 80%,var(--selfp-fg))}
.selfp-formula .selfp-fml-op{font-weight:400;color:var(--selfp-muted)}
.selfp-formula .selfp-fml-num{font-variant-numeric:tabular-nums}
.selfp-formula .selfp-fml-eq sup{font-size:.62em;line-height:0;margin-left:1px}
.selfp-formula .selfp-fml-terms{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.selfp-formula .selfp-fml-term{display:flex;flex-direction:column;gap:4px;min-width:0;padding:8px 10px 9px;border-top:3px solid var(--fml-c);border-radius:9px;background:color-mix(in srgb,var(--fml-c) 8%,var(--selfp-bg))}
.selfp-formula .selfp-fml-term.is-lit{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--fml-c) 70%,transparent)}
.selfp-formula .selfp-fml-term.is-given{background:none;border:1px dashed color-mix(in srgb,var(--fml-c) 45%,var(--selfp-border));border-top:3px solid color-mix(in srgb,var(--fml-c) 45%,transparent)}
.selfp-formula .selfp-fml-term.is-missing .selfp-fml-note{color:var(--ui-danger,#d64545)}
.selfp-formula .selfp-fml-tname{font:650 12.5px/1.3 var(--selfp-font);color:color-mix(in srgb,var(--fml-c) 80%,var(--selfp-fg));overflow-wrap:anywhere}
.selfp-formula .selfp-fml-field{display:flex;align-items:center;gap:5px;min-width:0}
.selfp-formula .selfp-fml-field input{flex:1 1 auto;width:100%;min-width:3.5em;box-sizing:border-box;margin:0;padding:4px 7px;font:500 14px/1.3 var(--selfp-font);font-variant-numeric:tabular-nums;color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:7px}
.selfp-formula .selfp-fml-field input:focus-visible{outline:2px solid var(--fml-c);outline-offset:1px}
.selfp-formula .selfp-fml-term.is-changed input{border-color:var(--fml-c);background:color-mix(in srgb,var(--fml-c) 6%,var(--selfp-bg))}
.selfp-formula .selfp-fml-unit{flex:0 1 auto;max-width:55%;font-size:13px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-formula .selfp-fml-note{font-size:12px;line-height:1.35;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-formula .selfp-fml-said{font:600 14px/1.6 var(--selfp-font);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.selfp-formula .selfp-fml-out{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;padding-top:10px;border-top:1px solid var(--selfp-border)}
.selfp-formula .selfp-fml-out .selfp-fml-name{font-size:15px}
.selfp-formula .selfp-fml-val{min-width:0;font:650 26px/1.2 var(--selfp-font);font-variant-numeric:tabular-nums;color:var(--selfp-fg);overflow-wrap:anywhere}
.selfp-formula .selfp-fml-reset{align-self:flex-start;padding:6px 12px;font:600 12px/1 var(--selfp-font);color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:999px;cursor:pointer}
.selfp-formula .selfp-fml-reset[disabled]{opacity:.45;cursor:default}
.selfp-formula .selfp-fml-reset:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
@media (max-width:520px){.selfp-formula .selfp-fml-box{padding:12px}.selfp-formula .selfp-fml-eq{font-size:18px}.selfp-formula .selfp-fml-terms{grid-template-columns:repeat(auto-fill,minmax(128px,1fr))}.selfp-formula .selfp-fml-val{font-size:22px}}
@media print{.selfp-formula .selfp-fml-reset{display:none}.selfp-formula .selfp-fml-term,.selfp-formula .selfp-fml-box{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
