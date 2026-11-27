/* pricing: a card a plan, side by side; the rows of every card share one grid (subgrid) so names, prices and features line up across the cards. The recommended card is raised, edged in the accent and carries a ribbon; on a phone the cards stack with it first. */
export const CSS = `
pre.selfp-pricing{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp-pricing .selfp-pp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(176px,1fr));column-gap:14px;row-gap:0;max-width:min(100%,calc(var(--pp-n) * 300px));padding-top:4px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-pricing .selfp-pp-grid.has-pick{padding-top:18px}
.selfp-pricing .selfp-pp-plan{position:relative;display:grid;grid-row:span var(--pp-rows);grid-template-rows:subgrid;row-gap:0;align-content:start;min-width:0;margin:0 0 20px;padding:16px 16px 12px;border:1px solid var(--selfp-border);border-radius:11px;background:var(--selfp-bg)}
.selfp-pricing .selfp-pp-plan.is-pick{border-color:var(--selfp-accent);box-shadow:0 0 0 1px var(--selfp-accent),0 8px 20px -14px color-mix(in srgb,var(--selfp-accent) 70%,transparent);background:color-mix(in srgb,var(--selfp-accent) 4%,var(--selfp-bg));transform:translateY(-6px)}
.selfp-pricing .selfp-pp-ribbon{position:absolute;top:-11px;left:50%;transform:translateX(-50%);max-width:calc(100% - 24px);overflow:hidden;text-overflow:ellipsis;padding:3px 11px;border-radius:999px;background:var(--selfp-accent);color:var(--selfp-accent-fg,var(--selfp-bg));font:650 11px/1.4 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.selfp-pricing .selfp-pp-name{font-size:15px;font-weight:650;overflow-wrap:anywhere}
.selfp-pricing .is-pick .selfp-pp-name{color:var(--selfp-accent)}
.selfp-pricing .selfp-pp-for{margin-top:2px;font-size:12.5px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-pricing .selfp-pp-price{display:block;margin:10px 0 6px;padding-bottom:12px;border-bottom:1px solid var(--selfp-border);overflow-wrap:anywhere}
.selfp-pricing .selfp-pp-amount{font-size:28px;line-height:1.15;font-weight:650;font-variant-numeric:tabular-nums;letter-spacing:-.01em}
.selfp-pricing .selfp-pp-amount.is-words{font-size:19px;line-height:1.3}
.selfp-pricing .selfp-pp-small{font-size:12.5px;color:var(--selfp-muted)}
.selfp-pricing .selfp-pp-feats{display:contents;list-style:none;margin:0;padding:0}
.selfp-pricing .selfp-pp-feats li{display:flex;justify-content:space-between;align-items:baseline;gap:4px 12px;margin:0;padding:6px 0;border-bottom:1px solid color-mix(in srgb,var(--selfp-border) 70%,transparent)}
.selfp-pricing .selfp-pp-feats li:last-child{border-bottom:0}
.selfp-pricing .selfp-pp-feat{flex:0 1 auto;min-width:0;font-size:12.5px;color:var(--selfp-muted);overflow-wrap:anywhere}
.selfp-pricing .selfp-pp-val{flex:0 1 auto;min-width:0;text-align:right;font-weight:550;overflow-wrap:anywhere}
.selfp-pricing .selfp-pp-mark{flex:none;align-self:center;width:15px;height:15px}
.selfp-pricing .is-yes .selfp-pp-mark{background:var(--ui-success,#2e9d5b);-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 8.6l3.2 3.1L13 4.6' fill='none' stroke='%23000' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/15px no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3 8.6l3.2 3.1L13 4.6' fill='none' stroke='%23000' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/15px no-repeat}
.selfp-pricing .is-no .selfp-pp-mark{background:color-mix(in srgb,var(--selfp-fg) 30%,transparent);-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 8h7' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E") center/15px no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 8h7' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E") center/15px no-repeat}
.selfp-pricing .is-no .selfp-pp-feat{color:color-mix(in srgb,var(--selfp-muted) 70%,var(--selfp-bg))}
.selfp-pricing .is-lit .selfp-pp-feat{color:var(--selfp-fg);font-weight:650}
.selfp-pricing .is-lit .selfp-pp-val{color:var(--selfp-accent)}
.selfp-pricing .selfp-pp-note{margin:0;font:12.5px/1.45 var(--selfp-font);color:var(--selfp-muted)}
@media (max-width:520px){.selfp-pricing .selfp-pp-grid{grid-template-columns:minmax(0,1fr)}.selfp-pricing .selfp-pp-plan.is-pick{order:-1;transform:none}}
@media print{.selfp-pricing .selfp-pp-plan{break-inside:avoid}.selfp-pricing .selfp-pp-plan.is-pick,.selfp-pricing .selfp-pp-ribbon,.selfp-pricing .selfp-pp-mark{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;
