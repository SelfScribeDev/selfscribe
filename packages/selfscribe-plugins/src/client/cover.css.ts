/** `cover`: the title in the document's heading font and colour, the subtitle lighter, a short accent rule, the details as a quiet grid of label and value, markings as small ruled labels; `centred` and `banner` arrangements. */
export const CSS = `
pre.selfp-cover{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-cover .selfp-cv-box{container-type:inline-size;max-width:760px;font-family:inherit;color:var(--selfp-fg)}
.selfp-cover .selfp-cv-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:10px 28px}
.selfp-cover .selfp-cv-names{flex:1 1 18em;min-width:0}
.selfp-cover .selfp-cv-title{margin:0;font-family:inherit;font-family:var(--doc-font-heading,inherit);font-size:30px;font-size:clamp(24px,5.4cqi,38px);font-weight:650;line-height:1.15;letter-spacing:-.01em;color:var(--selfp-heading,var(--selfp-fg));overflow-wrap:break-word;text-wrap:balance}
.selfp-cover .selfp-cv-sub{margin:8px 0 0;font-family:inherit;font-family:var(--doc-font-heading,inherit);font-size:17px;font-size:clamp(15px,2.8cqi,20px);font-weight:400;line-height:1.35;color:color-mix(in srgb,var(--selfp-heading,var(--selfp-fg)) 72%,var(--selfp-bg));overflow-wrap:break-word;text-wrap:balance}
.selfp-cover .selfp-cv-marks{display:flex;flex-wrap:wrap;gap:6px;padding-top:6px}
.selfp-cover .selfp-cv-mark{display:inline-block;padding:3px 9px 2px;border:1.25px solid currentColor;border-radius:4px;font:650 11px/1.3 var(--selfp-font);letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;color:color-mix(in srgb,var(--selfp-fg) 72%,var(--selfp-bg))}
.selfp-cover .selfp-cv-mark.is-guarded{color:var(--ui-danger,#d64545)}
.selfp-cover .selfp-cv-rule{display:block;width:56px;height:3px;margin:18px 0 16px;border-radius:2px;background:var(--selfp-accent)}
.selfp-cover .selfp-cv-details{display:grid;grid-template-columns:fit-content(12em) minmax(0,1fr);align-items:baseline;gap:6px 18px;margin:0;font-size:14px;line-height:1.4}
.selfp-cover .is-left.is-many .selfp-cv-details{grid-template-columns:fit-content(10em) minmax(0,1fr) fit-content(10em) minmax(0,1fr)}
.selfp-cover .is-left.is-many .selfp-cv-details dd{padding-right:14px}
.selfp-cover .selfp-cv-d{display:contents}
.selfp-cover .selfp-cv-details dt{font-size:12.5px;font-weight:500;color:var(--selfp-muted)}
.selfp-cover .selfp-cv-details dd{margin:0;font-weight:500;overflow-wrap:anywhere}
.selfp-cover .selfp-cv-note{font-size:12.5px;font-weight:400;color:var(--selfp-muted)}
.selfp-cover .selfp-cv-box.is-centred{display:flex;flex-direction:column;align-items:center;margin:0 auto;padding:56px 0 64px;text-align:center}
.selfp-cover .is-centred .selfp-cv-head{flex-direction:column-reverse;align-items:center;justify-content:center;gap:20px}
.selfp-cover .is-centred .selfp-cv-names{flex:none;max-width:100%}
.selfp-cover .is-centred .selfp-cv-title{font-size:34px;font-size:clamp(26px,6.4cqi,44px)}
.selfp-cover .is-centred .selfp-cv-sub{margin-top:12px}
.selfp-cover .is-centred .selfp-cv-marks{justify-content:center;padding:0}
.selfp-cover .is-centred .selfp-cv-rule{margin:24px auto 22px}
.selfp-cover .is-centred .selfp-cv-details{grid-template-columns:fit-content(14em) fit-content(22em);justify-content:center;text-align:left}
.selfp-cover .is-centred .selfp-cv-details dt{text-align:right}
.selfp-cover .is-banner .selfp-cv-head{padding:26px 28px 24px;border:1px solid color-mix(in srgb,var(--selfp-accent) 22%,transparent);border-radius:10px;background:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-bg))}
.selfp-cover .is-banner .selfp-cv-details{display:flex;flex-wrap:wrap;gap:12px 36px;padding:16px 28px 0}
.selfp-cover .is-banner .selfp-cv-d{display:flex;flex-direction:column;gap:1px;min-width:0;max-width:100%}
@media (max-width:520px){.selfp-cover .is-left.is-many .selfp-cv-details{grid-template-columns:fit-content(9em) minmax(0,1fr)}.selfp-cover .selfp-cv-box.is-centred{padding:36px 0 40px}.selfp-cover .is-banner .selfp-cv-head{padding:18px 18px 16px}.selfp-cover .is-banner .selfp-cv-details{gap:10px 24px;padding:14px 18px 0}.selfp-cover .is-centred .selfp-cv-details{grid-template-columns:fit-content(9em) minmax(0,1fr)}}
@media print{.selfp-cover .selfp-cv-box{break-inside:avoid}.selfp-cover .is-banner .selfp-cv-head,.selfp-cover .selfp-cv-rule,.selfp-cover .selfp-cv-mark{-webkit-print-color-adjust:exact;print-color-adjust:exact}.selfp-cover[data-cv-layout="centred"]:first-child{break-after:page;margin-top:0}.selfp-cover[data-cv-layout="centred"]:first-child .selfp-cv-box{min-height:85vh;justify-content:center;padding:0;max-width:none}}
`;
