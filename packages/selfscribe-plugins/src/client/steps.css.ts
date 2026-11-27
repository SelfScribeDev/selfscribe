/** `steps`: numbered discs joined by a line, a name and what happens under each. Down the page by default (a phone, or more than five stages), across it on a wider page. */
export const CSS = `
pre.selfp-steps{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-steps .selfp-stp-list{display:flex;flex-direction:column;max-width:900px;margin:0;padding:0;list-style:none;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-steps .selfp-stp-stage{--stp-line:color-mix(in srgb,var(--selfp-fg) 22%,var(--selfp-bg));display:grid;grid-template-columns:28px minmax(0,1fr);grid-template-areas:"rail name" "rail time" "rail what";grid-template-rows:auto auto 1fr;column-gap:12px;margin:0;padding:0 0 16px}
.selfp-steps .selfp-stp-stage.is-last{padding-bottom:0}
.selfp-steps .selfp-stp-rail{grid-area:rail;position:relative;display:flex;justify-content:center;align-items:flex-start;min-height:26px}
.selfp-steps .selfp-stp-rail::before,.selfp-steps .selfp-stp-rail::after{content:"";position:absolute;left:50%;width:2px;margin-left:-1px;background:var(--stp-line)}
.selfp-steps .selfp-stp-rail::before{top:0;height:13px}
.selfp-steps .selfp-stp-rail::after{top:13px;bottom:-16px}
.selfp-steps .is-first .selfp-stp-rail::before,.selfp-steps .is-last .selfp-stp-rail::after{display:none}
.selfp-steps .in-on .selfp-stp-rail::before,.selfp-steps .out-on .selfp-stp-rail::after{background:var(--selfp-accent)}
.selfp-steps .selfp-stp-disc{position:relative;z-index:1;box-sizing:border-box;display:flex;align-items:center;justify-content:center;width:26px;height:26px;border:2px solid var(--selfp-accent);border-radius:50%;background:var(--selfp-bg);color:var(--selfp-accent);font-size:12px;font-weight:650;font-variant-numeric:tabular-nums}
.selfp-steps .selfp-stp-name{grid-area:name;padding-top:3px;font-weight:650;overflow-wrap:anywhere}
.selfp-steps .selfp-stp-time{grid-area:time;font-size:11.5px;font-weight:500;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-steps .selfp-stp-what{grid-area:what;margin-top:2px;font-size:13px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-steps .is-done .selfp-stp-disc{background:var(--selfp-accent)}
.selfp-steps .is-done .selfp-stp-n{display:none}
.selfp-steps .is-done .selfp-stp-disc::after{content:"";width:12px;height:12px;background:var(--selfp-accent-fg,var(--selfp-bg));-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/12px 12px no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/12px 12px no-repeat}
.selfp-steps .is-now .selfp-stp-disc{background:color-mix(in srgb,var(--selfp-accent) 14%,var(--selfp-bg));box-shadow:0 0 0 4px color-mix(in srgb,var(--selfp-accent) 22%,transparent)}
.selfp-steps .is-now .selfp-stp-name{color:var(--selfp-accent)}
.selfp-steps .is-todo .selfp-stp-disc{border-width:1.5px;border-color:color-mix(in srgb,var(--selfp-fg) 28%,var(--selfp-bg));color:var(--selfp-muted)}
.selfp-steps .is-todo .selfp-stp-name{font-weight:600;color:color-mix(in srgb,var(--selfp-fg) 72%,var(--selfp-bg))}
.selfp-steps .is-plain{--stp-line:color-mix(in srgb,var(--selfp-accent) 45%,var(--selfp-bg))}
@media (min-width:521px){.selfp-steps .selfp-stp-list:not(.is-down){display:grid;grid-template-columns:repeat(var(--stp-n,4),minmax(0,1fr))}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-stage{display:flex;flex-direction:column;align-items:center;padding:0 8px;text-align:center}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-time{min-height:1.4em;margin-bottom:4px}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-rail{align-self:stretch;align-items:center;min-height:0;margin-bottom:8px}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-rail::before,.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-rail::after{top:50%;bottom:auto;width:auto;height:2px;margin:-1px 0 0}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-rail::before{left:-8px;right:50%}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-rail::after{left:50%;right:-8px}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-name{padding-top:0}.selfp-steps .selfp-stp-list:not(.is-down) .selfp-stp-what{margin-top:3px}}
@media print{.selfp-steps .selfp-stp-disc,.selfp-steps .selfp-stp-rail{-webkit-print-color-adjust:exact;print-color-adjust:exact}.selfp-steps .selfp-stp-stage{break-inside:avoid}}
`;
