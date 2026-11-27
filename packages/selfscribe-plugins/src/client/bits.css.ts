/** `bits`: rows of a ruled strip, the numbers above each row, a key for the narrow fields. */
export const CSS = `
pre.selfp-bits{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-bits .selfp-bt-wrap{display:flex;flex-direction:column;gap:5px;max-width:760px;font:13px/1.25 var(--selfp-font);color:var(--selfp-fg)}
.selfp-bits .selfp-bt-row{display:flex;flex-direction:column;min-width:0}
.selfp-bits .selfp-bt-nums{position:relative;height:19px;font:500 11px/1 var(--selfp-font);color:var(--selfp-muted);font-variant-numeric:tabular-nums;background:repeating-linear-gradient(to right,color-mix(in srgb,var(--selfp-fg) 24%,transparent) 0 1px,transparent 1px calc(100% / var(--bt-n))) left bottom/100% 4px no-repeat}
.selfp-bits .selfp-bt-num{position:absolute;top:0;transform:translateX(-50%);white-space:nowrap}
.selfp-bits .selfp-bt-num.is-first{transform:none}
.selfp-bits .selfp-bt-num.is-last{transform:translateX(-100%)}
.selfp-bits .selfp-bt-row.is-skip .selfp-bt-nums{height:4px;background:none}
.selfp-bits .selfp-bt-strip{display:grid;grid-template-columns:repeat(var(--bt-n),minmax(0,1fr));padding-left:1px}
.selfp-bits .selfp-bt-field{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;min-height:42px;box-sizing:border-box;margin-left:-1px;padding:5px 2px;border:1px solid color-mix(in srgb,var(--bt-c) 45%,var(--selfp-border));background:color-mix(in srgb,var(--bt-c) 10%,var(--selfp-bg));text-align:center;overflow:hidden;overflow-wrap:anywhere;outline:0}
.selfp-bits .selfp-bt-field.is-start{border-top-left-radius:8px;border-bottom-left-radius:8px}
.selfp-bits .selfp-bt-field.is-end{border-top-right-radius:8px;border-bottom-right-radius:8px}
.selfp-bits .selfp-bt-field.is-open-left{border-left-style:dashed;border-top-left-radius:0;border-bottom-left-radius:0}
.selfp-bits .selfp-bt-field.is-open-right{border-right-style:dashed;border-top-right-radius:0;border-bottom-right-radius:0}
.selfp-bits .selfp-bt-field.is-variable{background:linear-gradient(to right,color-mix(in srgb,var(--bt-c) 10%,var(--selfp-bg)) 55%,var(--selfp-bg))}
.selfp-bits .selfp-bt-row.is-skip .selfp-bt-field{min-height:30px;border-style:dashed}
.selfp-bits .selfp-bt-field.is-lit{background:color-mix(in srgb,var(--bt-c) 26%,var(--selfp-bg));box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--bt-c) 75%,transparent)}
.selfp-bits .selfp-bt-field:focus-visible{box-shadow:inset 0 0 0 2px var(--selfp-accent)}
.selfp-bits .selfp-bt-name{font-weight:600;color:color-mix(in srgb,var(--bt-c) 70%,var(--selfp-fg));max-width:100%}
.selfp-bits .selfp-bt-field.is-lit .selfp-bt-name{font-weight:650}
.selfp-bits .selfp-bt-note{font-size:11.5px;line-height:1.3;color:var(--selfp-muted);max-width:100%}
.selfp-bits .selfp-bt-tag{display:none;font:650 12px/1 var(--selfp-font);color:color-mix(in srgb,var(--bt-c) 75%,var(--selfp-fg))}
.selfp-bits .selfp-bt-field.is-tagged .selfp-bt-name,.selfp-bits .selfp-bt-field.is-tagged .selfp-bt-note{display:none}
.selfp-bits .selfp-bt-field.is-tagged .selfp-bt-tag{display:block}
.selfp-bits .selfp-bt-key{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:9px;max-width:760px;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-bits .selfp-bt-keyitem{display:inline-flex;align-items:baseline;gap:6px;min-width:0}
.selfp-bits .selfp-bt-keyletter{font-weight:650;color:color-mix(in srgb,var(--bt-c) 75%,var(--selfp-fg))}
.selfp-bits .selfp-bt-keyname{font-weight:550}
.selfp-bits .selfp-bt-keynote{color:var(--selfp-muted)}
.selfp-bits .selfp-bt-key.is-phone,.selfp-bits .selfp-bt-keyitem.is-phone{display:none}
.selfp-bits .selfp-bt-foot{margin-top:6px;font:11.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
@media (max-width:520px){.selfp-bits .selfp-bt-num.is-crowd,.selfp-bits .selfp-bt-note.is-wide{display:none}.selfp-bits .selfp-bt-field.is-squeeze .selfp-bt-name,.selfp-bits .selfp-bt-field.is-squeeze .selfp-bt-note{display:none}.selfp-bits .selfp-bt-field.is-squeeze .selfp-bt-tag{display:block}.selfp-bits .selfp-bt-key.is-phone{display:flex}.selfp-bits .selfp-bt-keyitem.is-phone{display:inline-flex}}
@media print{.selfp-bits .selfp-bt-field{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
