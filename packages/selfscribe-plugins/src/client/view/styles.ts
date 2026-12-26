/**
 * The interactive views' stylesheet (theme tokens, like the other plugins), injected once per
 * document. The static engine output has its own base in `templates/styles.css`.
 */

// Starts with "selfscribe-plugins" so hosts that copy plugin styles (exports, thumbnails) find it.
export const VIEW_STYLE_ID = "selfscribe-plugins-view-css";

export const VIEW_CSS = `
.selfp-view{
  --v-fg:var(--doc-fg,currentColor);--v-muted:var(--doc-muted,color-mix(in srgb,currentColor 60%,transparent));
  --v-border:var(--doc-border,color-mix(in srgb,currentColor 16%,transparent));--v-bg:var(--doc-bg,Canvas);
  --v-panel:color-mix(in srgb,var(--v-bg) 96%,var(--v-fg));--v-head:var(--doc-table-head,color-mix(in srgb,var(--v-bg) 92%,var(--v-fg)));
  --v-accent:var(--ui-accent,var(--doc-link,#3b6fd8));--v-accent-fg:var(--ui-accent-fg,#fff);--v-soft:var(--ui-accent-soft,color-mix(in srgb,var(--v-accent) 14%,transparent));
  --v-danger:var(--ui-danger,#c62828);--v-font:var(--font-ui,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);
  --v-radius:var(--radius,8px);--v-row:34px;
  display:block;margin:1.2em 0;font:13.5px/1.45 var(--v-font);color:var(--v-fg)
}
.selfp-view *{box-sizing:border-box}
.selfp-view button,.selfp-view input,.selfp-view select{font:inherit;color:inherit}
.selfp-view :focus-visible{outline:2px solid var(--v-accent);outline-offset:1px}
.selfp-view .v-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-bottom:8px}
.selfp-view .v-actions{display:contents}
.selfp-view .v-more{position:relative;display:inline-flex}
.selfp-view .v-more-list{position:absolute;right:0;top:calc(100% + 4px);z-index:20;display:flex;flex-direction:column;gap:1px;min-width:11.5em;padding:4px;background:var(--v-bg);border:1px solid var(--v-border);border-radius:calc(var(--v-radius) + 2px);box-shadow:0 10px 28px -10px rgb(0 0 0/.3)}
.selfp-view .v-more-list[hidden]{display:none}
.selfp-view .v-more-list .v-btn{justify-content:flex-start;border:0;border-radius:6px;padding:7px 10px;background:none;font-size:13px}
.selfp-view .v-more-list .v-btn:hover,.selfp-view .v-more-list .v-btn:focus-visible{background:var(--v-panel)}
.selfp-view .v-more-btn[aria-expanded=true]{background:var(--v-panel)}
.selfp-view .v-more-list select.v-select{margin:2px 2px 4px;padding:6px 8px;font-size:13px;border-radius:8px}
.selfp-view .v-bar .v-break,.selfp-view .v-bar .v-kind-pick,.selfp-view .v-bar .v-search-btn{display:none}
.selfp-view .v-search-btn span{font-size:16px;line-height:1}
@media (max-width:640px){.selfp-view .v-bar .v-break{display:block;flex:1 0 100%;height:0}.selfp-view .v-bar .v-kinds{display:none}.selfp-view .v-bar .v-kind-pick{display:inline-block;flex:0 1 auto;min-width:0;max-width:45%}.selfp-view .v-bar .v-search-btn{display:inline-flex;justify-content:center;min-width:34px}.selfp-view .v-bar:not(.is-searching) .v-search{display:none}.selfp-view .v-bar.is-searching .v-kind-pick{display:none}.selfp-view .v-actions .v-search{flex:1 1 6em;min-width:6em;width:auto;max-width:none}.selfp-view .v-new{margin-left:auto}.selfp.selfp-view .v-g-tools{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}.selfp.selfp-view .v-g-tools::-webkit-scrollbar{display:none}.selfp.selfp-view .v-g-tools>*{flex:none}.selfp-view .v-gantt-scroll:has(>.v-gantt:not(.is-zoomed)){overflow-x:hidden}}
.selfp-view.is-tight .v-kinds{flex:1 0 100%;box-sizing:border-box}.selfp-view.is-tight .v-actions .v-search{flex:1 1 4.5em;min-width:4.5em;width:auto;max-width:none}.selfp-view.is-tight .v-new{margin-left:auto}
.selfp-view .v-title{font-weight:650;margin-right:2px}
.selfp-view .v-count{color:var(--v-muted);font-size:12px;margin-right:auto;font-variant-numeric:tabular-nums}
.selfp-view .v-kinds{display:inline-flex;max-width:100%;overflow-x:auto;scrollbar-width:none;border:1px solid var(--v-border);border-radius:999px;padding:2px;background:var(--v-panel)}
.selfp-view .v-kinds button{border:0;background:none;padding:3px 9px;border-radius:999px;cursor:pointer;flex:none;color:var(--v-muted);font-size:12px}
.selfp-view .v-kinds button[aria-pressed="true"]{background:var(--v-bg);color:var(--v-fg);box-shadow:0 1px 2px color-mix(in srgb,var(--v-fg) 15%,transparent)}
.selfp-view .v-kinds::-webkit-scrollbar{display:none}
/* The strip of kinds scrolls sideways with no bar: its edges fade where there is more to scroll to,
   and only there (none at its start, none at its end, none when everything fits). The strip's own
   scroll position sets the two fade lengths; browsers without scroll timelines keep the hard edge. */
@property --v-fade-a{syntax:"<length>";inherits:false;initial-value:0px}
@property --v-fade-b{syntax:"<length>";inherits:false;initial-value:0px}
@keyframes v-kinds-edges{0%{--v-fade-a:0px;--v-fade-b:26px}8%,92%{--v-fade-a:26px;--v-fade-b:26px}100%{--v-fade-a:26px;--v-fade-b:0px}}
@supports (animation-timeline:scroll()){.selfp-view .v-kinds{-webkit-mask:linear-gradient(to right,#0000,#000 var(--v-fade-a),#000 calc(100% - var(--v-fade-b)),#0000);mask:linear-gradient(to right,#0000,#000 var(--v-fade-a),#000 calc(100% - var(--v-fade-b)),#0000);animation:v-kinds-edges linear both;animation-timeline:scroll(self inline)}
.selfp-view .v-kinds:dir(rtl){-webkit-mask:linear-gradient(to left,#0000,#000 var(--v-fade-a),#000 calc(100% - var(--v-fade-b)),#0000);mask:linear-gradient(to left,#0000,#000 var(--v-fade-a),#000 calc(100% - var(--v-fade-b)),#0000)}}
@media (max-width:640px){.selfp-view .v-kinds{box-sizing:border-box;overscroll-behavior-x:contain}}
@media (max-width:640px) and (pointer:coarse){.selfp-view .v-kinds button,.selfp-view .v-actions .v-btn,.selfp-view .v-actions .v-search,.selfp-view .v-actions select.v-select,.selfp-view .v-kind-pick,.selfp-view .v-new{min-height:40px}.selfp-view .v-kinds button{min-width:40px}}
.selfp-view .v-btn{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--v-border);background:var(--v-bg);border-radius:999px;padding:4px 10px;cursor:pointer;font-size:12.5px;white-space:nowrap}
.selfp-view .v-btn:hover{background:var(--v-panel)}
.selfp-view .v-primary{background:var(--v-accent);border-color:transparent;color:var(--v-accent-fg)}
.selfp-view .v-primary:hover{background:color-mix(in srgb,var(--v-accent) 88%,#000)}
.selfp-view .v-search{border:1px solid var(--v-border);background:var(--v-bg);border-radius:999px;padding:4px 10px;flex:1 1 8em;min-width:6em;width:auto;max-width:14em;font-size:12.5px}
.selfp-view select.v-select{border:1px solid var(--v-border);background:var(--v-bg);border-radius:999px;padding:3px 8px;font-size:12.5px}
.selfp-view .v-chips{display:flex;flex-wrap:wrap;gap:6px;margin:-2px 0 8px}
.selfp-view .v-chip{display:inline-flex;align-items:center;gap:4px;border-radius:999px;background:var(--v-soft);padding:2px 4px 2px 10px;font-size:12px}
.selfp-view .v-chip button{border:0;background:none;cursor:pointer;border-radius:50%;width:18px;height:18px;line-height:1;padding:0;color:var(--v-muted)}
.selfp-view .v-chip button:hover{background:color-mix(in srgb,var(--v-fg) 10%,transparent);color:var(--v-fg)}
.selfp-view .v-filter{display:flex;gap:6px;align-items:center;margin:0 0 8px}
.selfp-view .v-filter input{flex:1;min-width:0;border:1px solid var(--v-border);border-radius:var(--v-radius);padding:5px 9px;background:var(--v-bg);font:12.5px var(--font-mono,ui-monospace,monospace)}
.selfp-view .v-error{color:var(--v-danger);font-size:12px}
.selfp-view .v-status{font-size:12px;color:var(--v-muted);min-height:1em}
.selfp-view .v-status.is-error{color:var(--v-danger)}
.selfp-view .v-scroll{border:1px solid var(--v-border);border-radius:var(--v-radius);overflow:auto;background:var(--v-bg)}
.selfp-view .v-scroll.is-virtual{max-height:min(70vh,640px)}
.selfp-view table.v-table.v-fixed{table-layout:fixed}
.selfp-view .v-scroll.is-virtual{contain:content}
@media print{.selfp-view .v-scroll{overflow:visible;max-height:none;contain:none}.selfp-view .v-table thead{display:table-header-group}.selfp-view .v-table tfoot{display:table-row-group}.selfp-view .v-table thead th,.selfp-view .v-table tfoot td{position:static}.selfp-view .v-table tr,.selfp-view .v-card,.selfp-view .v-item,.selfp-view .v-list>li{break-inside:avoid}.selfp-view .v-bar{break-after:avoid}}
.selfp-view .v-spacer-row[hidden]{display:none}
.selfp-view table.v-table{border-collapse:separate;border-spacing:0;width:100%;margin:0;font-size:13px}
.selfp-view .v-table th,.selfp-view .v-table td{border:0;border-bottom:1px solid var(--v-border);padding:0 10px;height:var(--v-row);text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:22em;vertical-align:middle}
.selfp-view .v-table tbody td{font-weight:400;background:none}
.selfp-view .v-table thead th{position:sticky;top:0;z-index:1;background:var(--v-head);font-weight:600;font-size:12px;color:var(--v-fg);cursor:pointer;user-select:none}
.selfp-view .v-table thead th .v-arrow{color:var(--v-accent);margin-left:4px}
.selfp-view{position:relative}
.selfp-view .v-linked{display:inline-flex;align-items:center;gap:2px}
.selfp-view .v-go{border:0;background:none;cursor:pointer;padding:0 3px;border-radius:4px;font-size:11px;line-height:1.5;color:var(--v-muted);opacity:0}
.selfp-view td:hover .v-go,.selfp-view .v-card:hover .v-go,.selfp-view li:hover .v-go,.selfp-view .v-go:focus-visible{opacity:1}
.selfp-view .v-peek{position:absolute;z-index:5;width:280px;max-width:calc(100% - 4px);box-sizing:border-box;padding:10px 12px;border:1px solid var(--v-border);border-radius:var(--v-radius);background:var(--v-bg);box-shadow:0 8px 28px color-mix(in srgb,var(--v-fg) 18%,transparent);font-size:12.5px;outline:none}
.selfp-view .v-peek-head{display:flex;align-items:baseline;gap:8px;margin-bottom:6px}
.selfp-view .v-peek-head strong{font-size:13.5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-view .v-peek-from{flex:1;color:var(--v-muted);white-space:nowrap}
.selfp-view .v-peek-x{border:0;background:none;cursor:pointer;color:var(--v-muted);font-size:15px;line-height:1;padding:0 4px;border-radius:4px}
.selfp-view .v-peek-x:hover{color:var(--v-fg);background:var(--v-panel)}
.selfp-view .v-peek-cells{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:0;max-height:240px;overflow:auto}
.selfp-view .v-peek-cells dt{color:var(--v-muted)}
.selfp-view .v-peek-cells dd{margin:0;min-width:0;overflow-wrap:anywhere}
.selfp-view .v-go:hover{color:var(--v-accent);background:color-mix(in srgb,var(--v-accent) 14%,transparent)}
.selfp-view .v-table thead th .v-req{color:var(--v-danger);margin-left:2px}
.selfp-view .v-col-menu{border:0;background:none;cursor:pointer;margin-left:4px;padding:0 3px;border-radius:4px;line-height:1.4;font-size:11px;color:var(--v-muted);opacity:.45}
.selfp-view .v-table thead th:hover .v-col-menu,.selfp-view .v-col-menu:focus-visible,.selfp-view .v-col-menu[aria-expanded="true"]{opacity:1;background:color-mix(in srgb,var(--v-fg) 9%,transparent)}
.selfp-view .v-col-menu.is-on{opacity:1;color:var(--v-accent)}
.selfp-view .v-menu{position:absolute;z-index:5;width:260px;max-width:calc(100% - 4px);box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--v-border);border-radius:var(--v-radius);background:var(--v-bg);box-shadow:0 8px 28px color-mix(in srgb,var(--v-fg) 18%,transparent);font-size:12.5px}
.selfp-view .v-menu-item{border:0;background:none;text-align:left;padding:5px 8px;border-radius:6px;cursor:pointer}
.selfp-view .v-menu-item:hover{background:var(--v-panel)}
.selfp-view .v-bar-menu{width:240px;gap:0;padding:4px}
.selfp-view .v-bar-menu .v-menu-item{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 10px;color:inherit;font:inherit}
.selfp-view .v-bar-menu .v-menu-item:focus-visible,.selfp-view .v-bar-menu .v-menu-item:focus{outline:none;background:var(--v-panel)}
.selfp-view .v-g-connect{position:absolute;right:10px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:var(--v-bg);box-shadow:0 0 0 2px var(--v-g-c,var(--v-accent));cursor:crosshair;opacity:0;transition:opacity .12s;z-index:2}
.selfp-view .v-g-bar:hover .v-g-connect,.selfp-view .v-g-bar:focus-visible .v-g-connect,.selfp-view .v-gantt.is-connecting .v-g-connect{opacity:1}
.selfp-view .v-g-connecting{position:absolute;left:0;top:0;pointer-events:none;overflow:visible;z-index:4}
.selfp-view .v-g-connecting path{fill:none;stroke:var(--v-accent);stroke-width:2;stroke-dasharray:5 4}
.selfp-view .v-gantt .is-drop{outline:2px solid var(--v-accent);outline-offset:2px}
@media (pointer:coarse){.selfp-view .v-g-connect{opacity:0;pointer-events:none;width:14px;height:14px;margin-top:-7px}.selfp-view .v-g-row.is-picked .v-g-connect,.selfp-view .v-gantt.is-connecting .v-g-connect{opacity:1;pointer-events:auto}}
.selfp-view .v-gantt .v-g-bar.is-phase{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--v-muted) 30%,var(--v-bg)) 0 6px,color-mix(in srgb,var(--v-muted) 20%,var(--v-bg)) 6px 12px);color:var(--v-fg);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--v-muted) 45%,transparent);cursor:default}
.selfp-view .v-g-phase-row .v-g-label{color:var(--v-muted)}
.selfp-view .v-menu-hint{color:var(--v-muted);font:11px/1 var(--v-mono,ui-monospace,monospace)}
.selfp-view .v-menu-sep{height:1px;margin:4px 6px;background:var(--v-border)}
.selfp-view .v-gantt .v-g-bar.is-chained::before{content:"";position:absolute;left:-1px;top:50%;width:5px;height:5px;margin-top:-2.5px;border-radius:50%;background:var(--v-bg);box-shadow:0 0 0 1.5px var(--v-g-c,var(--v-accent));z-index:1}
.selfp-view .v-menu-item[aria-pressed="true"]{color:var(--v-accent);font-weight:600}
.selfp-view .v-menu-find{border:1px solid var(--v-border);border-radius:999px;padding:4px 10px;background:var(--v-bg);font-size:12.5px}
.selfp-view .v-menu-values{display:flex;flex-direction:column;max-height:220px;overflow:auto;border-top:1px solid var(--v-border);border-bottom:1px solid var(--v-border);padding:4px 0}
.selfp-view .v-menu-value{display:flex;align-items:center;gap:7px;padding:3px 6px;border-radius:6px;cursor:pointer}
.selfp-view .v-menu-value[hidden]{display:none}
.selfp-view .v-menu-value:hover{background:var(--v-panel)}
.selfp-view .v-menu-value span:nth-child(2){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-view .v-menu-value .v-count{margin:0}
.selfp-view .v-menu-empty{color:var(--v-muted);font-style:italic}
.selfp-view .v-menu-actions{display:flex;gap:6px;align-items:center}
.selfp-view .v-menu-actions .v-spacer{flex:1}
.selfp-view .v-tag{font-size:11px;letter-spacing:.02em;border:1px solid var(--v-border);border-radius:999px;padding:2px 8px;color:var(--v-muted);white-space:nowrap;cursor:default}
.selfp-view .v-table .v-num{text-align:right;font-variant-numeric:tabular-nums}
.selfp-view .v-table .v-calc,.selfp-view input.v-calc{color:var(--v-muted);font-style:italic}
.selfp-view .v-table tbody tr:hover td{background:color-mix(in srgb,var(--v-accent) 5%,transparent)}
.selfp-view .v-table td[aria-selected="true"]{box-shadow:inset 0 0 0 2px var(--v-accent)}
.selfp-view .v-table td.v-editing{padding:0;overflow:visible}
.selfp-view .v-table td.v-editing input,.selfp-view .v-table td.v-editing select{width:100%;height:calc(var(--v-row) - 2px);border:2px solid var(--v-accent);border-radius:4px;padding:0 8px;background:var(--v-bg)}
.selfp-view .v-table td.v-act{width:34px;padding:0 4px;text-align:center}
.selfp-view .v-table tfoot td{position:sticky;bottom:0;background:var(--v-head);font-weight:600;font-size:12px}
.selfp-view .v-table tr.v-group th{background:var(--v-panel);text-align:left;font-size:12px;cursor:default;position:static}
.selfp-view .v-table tr.v-group th{padding-top:10px}
.selfp-view .v-group-name{font-weight:650;margin-right:8px}
.selfp-view .v-group-meta{color:var(--v-muted);font-weight:400}
.selfp-view .v-group-add{float:right;border:0;background:none;color:var(--v-accent,var(--ui-accent,#2f6feb));font:inherit;font-size:12px;font-weight:600;cursor:pointer;padding:0 4px}
.selfp-view .v-group-add:hover{text-decoration:underline}
.selfp-view .v-stars{display:inline-flex;gap:1px;white-space:nowrap;font-size:15px;line-height:1;cursor:pointer}
.selfp-view .v-star{color:color-mix(in srgb,var(--v-muted) 70%,transparent);transition:transform .08s}
.selfp-view .v-star.is-on{color:#e8a317}
.selfp-view td:hover .v-star:hover{transform:scale(1.18)}
.selfp-view .v-card .v-stars,.selfp-view .v-list .v-stars{cursor:default;font-size:13px}
.selfp-view input.v-switch{appearance:none;-webkit-appearance:none;position:relative;width:30px;height:17px;margin:0;border-radius:99px;background:color-mix(in srgb,var(--v-muted) 45%,transparent);cursor:pointer;vertical-align:middle;transition:background .15s}
.selfp-view input.v-switch::after{content:"";position:absolute;top:2px;left:2px;width:13px;height:13px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgb(0 0 0 / .25);transition:left .15s}
.selfp-view input.v-switch:checked{background:var(--v-accent,var(--ui-accent,#2f6feb))}
.selfp-view input.v-switch:checked::after{left:15px}
.selfp-view input.v-switch:disabled{cursor:default;opacity:.85}
.selfp-view .v-del{border:0;background:none;cursor:pointer;color:var(--v-muted);opacity:0;border-radius:4px;padding:2px 6px}
.selfp-view tr:hover .v-del,.selfp-view .v-del:focus-visible{opacity:1}
.selfp-view .v-del:hover{color:var(--v-danger);background:color-mix(in srgb,var(--v-danger) 10%,transparent)}
.selfp-view .v-bad{color:var(--v-danger);text-decoration:underline wavy color-mix(in srgb,var(--v-danger) 60%,transparent);text-underline-offset:3px}
.selfp-view .v-chip-v{display:inline-block;border-radius:999px;background:var(--v-soft);padding:0 8px;font-size:12px;line-height:20px;margin-right:4px}
.selfp-view .v-empty{color:var(--v-muted);padding:22px 14px;margin:4px 0;text-align:center;border:1px dashed var(--v-border);border-radius:var(--v-radius)}
.selfp-view .v-chart{position:relative}
.selfp-view .v-chart svg [tabindex]:focus-visible{outline:none;stroke:var(--v-fg);stroke-width:2}
.selfp-view .v-chart-value{min-height:1.45em;margin-top:4px;font-size:12px;color:var(--v-muted);font-variant-numeric:tabular-nums}
.selfp-view .v-foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:8px;font-size:12px;color:var(--v-muted)}
.selfp-view .v-pages{display:inline-flex;gap:4px;align-items:center}
.selfp-view .v-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
.selfp-view .v-card{display:block;width:100%;text-align:left;border:1px solid var(--v-border);border-radius:calc(var(--v-radius) + 2px);background:var(--v-bg);padding:10px 12px;cursor:pointer;box-shadow:0 1px 2px color-mix(in srgb,var(--v-fg) 6%,transparent)}
.selfp-view .v-card:hover{border-color:color-mix(in srgb,var(--v-accent) 45%,var(--v-border))}
.selfp-view .v-card-title{font-weight:600;margin:0 0 4px;overflow-wrap:anywhere}
.selfp-view .v-card dl{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;margin:0;font-size:12.5px}
.selfp-view .v-card dt{color:var(--v-muted)}
.selfp-view .v-card dd{margin:0;overflow-wrap:anywhere}
.selfp-view .v-board{display:flex;gap:10px;overflow-x:auto;padding-bottom:4px;align-items:flex-start}
.selfp-view .v-board.v-fade-r{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 56px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 56px),transparent)}
.selfp-view .v-board.v-fade-l{-webkit-mask-image:linear-gradient(to left,#000 calc(100% - 56px),transparent);mask-image:linear-gradient(to left,#000 calc(100% - 56px),transparent)}
.selfp-view .v-board.v-fade-l.v-fade-r{-webkit-mask-image:linear-gradient(to right,transparent,#000 56px,#000 calc(100% - 56px),transparent);mask-image:linear-gradient(to right,transparent,#000 56px,#000 calc(100% - 56px),transparent)}
.selfp-view .v-col{flex:0 0 250px;background:var(--v-panel);border:1px solid var(--v-border);border-radius:calc(var(--v-radius) + 2px);padding:8px;display:flex;flex-direction:column;gap:8px;min-height:90px}
.selfp-view .v-col.is-over{outline:2px dashed var(--v-accent);outline-offset:-3px}
.selfp-view .v-col-head{display:flex;justify-content:space-between;font-weight:600;font-size:12.5px;padding:2px 4px}
.selfp-view .v-col-head span{color:var(--v-muted);font-weight:500}
.selfp-view .v-col .v-card.is-dragging{opacity:.4}
.selfp-view .v-add{border:1px dashed var(--v-border);background:none;border-radius:var(--v-radius);padding:5px;cursor:pointer;color:var(--v-muted);font-size:12px}
.selfp-view .v-add:hover{color:var(--v-fg);border-color:var(--v-accent)}
.selfp-view .v-col-head{align-items:center;gap:6px;align-self:stretch}
.selfp-view .v-col-head .v-col-name{color:inherit;font-weight:600}
.selfp-view .v-col-name{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.selfp-view .v-col-head .v-count{font-variant-numeric:tabular-nums}
.selfp-view .v-col-head.is-over{color:var(--v-danger)}
.selfp-view .v-col-head .v-count.is-over{color:var(--v-danger);font-weight:650}
.selfp-view .v-col:has(>.v-col-head.is-over){border-color:color-mix(in srgb,var(--v-danger) 55%,var(--v-border))}
.selfp-view .v-col-fold{flex:none;width:auto;height:22px;display:inline-flex;align-items:center;justify-content:center;border:0;background:none;color:var(--v-muted);cursor:pointer;border-radius:4px;padding:0 5px;font:inherit;line-height:20px}
.selfp-view .v-col-fold:hover,.selfp-view .v-col-fold:focus-visible{color:var(--v-fg);background:var(--v-soft)}
.selfp-view .v-col.is-folded{flex:0 0 40px;min-height:90px;padding:8px 4px;align-items:center;overflow:hidden}
.selfp-view .v-col.is-folded .v-col-head{flex-direction:column-reverse;align-items:center;gap:8px;padding:0}
.selfp-view .v-col.is-folded .v-col-name{writing-mode:vertical-rl;white-space:nowrap;overflow:visible}
.selfp-view .v-col-shut{color:var(--v-muted);font-size:12px}
.selfp-view .v-card{touch-action:manipulation;-webkit-user-select:none;user-select:none}
.selfp-view .v-card.has-tone{border-left:4px solid var(--v-tone,var(--v-accent))}
.selfp-view .v-ghost{position:fixed;left:0;top:0;z-index:60;pointer-events:none;margin:0;opacity:.92;box-shadow:0 10px 24px rgb(0 0 0 / .22);rotate:1.5deg}
.selfp-view .v-drop-line{height:3px;border-radius:2px;background:var(--v-accent);margin:-3px 2px}
.selfp-view .v-board.is-dragging{cursor:grabbing}
.selfp-view .v-board.is-dragging .v-col.is-refused{opacity:.45;background:repeating-linear-gradient(135deg,var(--v-panel),var(--v-panel) 6px,var(--v-soft) 6px,var(--v-soft) 12px)}
.selfp-view .v-board.is-dragging .v-col.is-refused.is-over{outline:2px dashed var(--v-danger);outline-offset:-3px}
.selfp-view .v-board.has-lanes{display:flex;flex-direction:column;gap:10px}
.selfp-view .v-lane-cols{display:flex;gap:10px;align-items:stretch;min-width:max-content}
.selfp-view .v-lane-head,.selfp-view .v-lane-gap{flex:0 0 112px;display:flex;flex-direction:column;gap:2px;padding:8px 4px;font-weight:600;font-size:12.5px;overflow-wrap:anywhere}
.selfp-view .v-lane-head .v-count{color:var(--v-muted);font-weight:500}
.selfp-view .v-board-heads{align-items:flex-start}
.selfp-view .v-board-heads .v-col-top.is-folded .v-col-name{display:none}
.selfp-view .v-board-heads .v-col-top.is-folded .v-col-head{flex-direction:row;gap:2px}
.selfp-view .v-board-heads .v-col-top{min-height:0;padding:6px 8px}
.selfp-view .v-lane{border-top:1px solid var(--v-border);padding-top:10px}
@media (max-width:640px){.selfp-view .v-col{flex-basis:78vw}.selfp-view .v-lane-gap{display:none}.selfp-view .v-lane-cols:not(.v-board-heads){flex-wrap:wrap}.selfp-view .v-lane-head{flex:1 0 100%;flex-direction:row;align-items:baseline;gap:8px;padding:2px 2px 0;overflow-wrap:normal}.selfp-view .v-lane-head>span:first-child{position:sticky;left:0}}
.selfp-view .v-list{list-style:none;margin:0;padding:0;border:1px solid var(--v-border);border-radius:var(--v-radius)}
.selfp-view .v-list li{border-bottom:1px solid var(--v-border)}
.selfp-view .v-list li:last-child{border-bottom:0}
.selfp-view .v-list button{display:flex;gap:10px;align-items:baseline;width:100%;text-align:left;border:0;background:none;padding:7px 12px;cursor:pointer}
.selfp-view .v-list button:hover{background:var(--v-panel)}
.selfp-view .v-find{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
/* The bar's search box grows along its row (flex:1 1 8em). In this column that basis would be
   its height, 8em tall; here it is as tall as its text and padding. */
.selfp-view .v-find .v-search{flex:none;width:100%;max-width:none;box-sizing:border-box;min-height:40px;padding:8px 12px;border-radius:calc(var(--v-radius) + 2px)}
.selfp-view .v-tags{display:flex;flex-wrap:wrap;gap:6px}
.selfp-view .v-tag{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--v-border);background:var(--v-bg);color:var(--v-fg);border-radius:999px;padding:4px 11px;font:inherit;font-size:13px;cursor:pointer}
.selfp-view .v-tag span{color:var(--v-muted);font-size:11.5px}
.selfp-view .v-tag[aria-pressed="true"]{background:var(--v-accent);border-color:var(--v-accent);color:var(--v-accent-fg)}
.selfp-view .v-tag[aria-pressed="true"] span{color:inherit;opacity:.8}
.selfp-view .v-tag:focus-visible{outline:2px solid var(--v-accent);outline-offset:1px}
.selfp-view .v-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}
.selfp-view .v-stat{container-type:inline-size;display:flex;flex-direction:column;gap:2px;min-width:0;padding:14px 16px;border:1px solid var(--v-border);border-radius:calc(var(--v-radius) + 4px);background:var(--v-bg)}
.selfp-view .v-stat-figure{font-size:28px;font-size:clamp(15px,calc(100cqi / (var(--v-n,1) * .6)),28px);font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.selfp-view .v-stat-caption{color:var(--v-muted);font-size:12.5px}
.selfp-view .v-stat.has-ring{position:relative;padding-right:68px}
.selfp-view .v-stat-ring{position:absolute;top:50%;right:14px;width:44px;height:44px;margin-top:-22px;transform:rotate(-90deg)}
.selfp-view .v-stat-ring circle{fill:none;stroke-width:5}
.selfp-view .v-warn{text-decoration:underline dotted var(--v-warn,#b7791f);text-underline-offset:3px;cursor:help}
.selfp-view .is-warn .v-error{color:var(--v-warn,#b7791f)}
.selfp-view .v-stat-bars{display:block;width:84px;height:24px;margin-top:8px}
.selfp-view .v-stat-bar{fill:var(--v-accent);opacity:.45}
.selfp-view .v-stat-bar.is-full{opacity:1}
.selfp-view .v-stat-bar.is-none{fill:var(--v-soft);opacity:1}
.selfp-view .v-stat-ring-track{stroke:var(--v-soft)}
.selfp-view .v-stat-ring-fill{stroke:var(--v-accent);stroke-linecap:round}
.selfp-view tr.is-related>td{background:color-mix(in srgb,var(--v-accent) 6%,var(--v-bg))}
.selfp-view tr.is-related>td:first-child{box-shadow:inset 3px 0 0 color-mix(in srgb,var(--v-accent) 55%,transparent)}
.selfp-view .v-card.is-related{outline:1.5px dashed color-mix(in srgb,var(--v-accent) 60%,transparent);outline-offset:1px}
.selfp-view .v-g-row.is-related .v-g-bar,.selfp-view .v-g-row.is-related .v-g-milestone{outline:1.5px dashed var(--v-fg);outline-offset:1px}
.selfp-view .v-flow .selfp-fl-node.is-related .selfp-fl-body{stroke:var(--v-fg);stroke-width:2;stroke-dasharray:5 3}
.selfp-view tr.is-picked>td{background:color-mix(in srgb,var(--v-accent) 12%,var(--v-bg))}
.selfp-view .v-card.is-picked{outline:2px solid var(--v-accent);outline-offset:1px}
.selfp-view .v-g-row.is-picked{background:color-mix(in srgb,var(--v-accent) 8%,transparent)}
.selfp-view .v-g-row.is-picked .v-g-bar,.selfp-view .v-g-row.is-picked .v-g-milestone{outline:2px solid var(--v-fg);outline-offset:1px}
.selfp-view .v-g-row.is-picked .v-g-label{font-weight:650}
.selfp-view .v-g-tools{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;margin:0 0 8px;font-size:12px;color:var(--v-muted)}
.selfp-view .v-g-tools .v-seg{display:inline-flex;flex:none;width:auto;padding:2px;gap:2px;border:1px solid var(--v-border);border-radius:8px;background:var(--v-panel)}
.selfp-view .v-g-tools .v-seg button{flex:none;width:auto;min-width:0;height:24px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--v-muted);font:500 12px var(--v-font,inherit);cursor:pointer}
.selfp-view .v-g-tools .v-seg button[aria-pressed=true]{background:var(--v-bg);color:var(--v-fg);box-shadow:0 0 0 1px var(--v-border),0 1px 2px rgb(0 0 0/.08)}
.selfp-view .v-g-legend-item{display:inline-flex;align-items:center;gap:6px}
.selfp-view .v-g-key{width:10px;height:10px;border-radius:3px;background:var(--v-g-c)}
.selfp-view .v-g-key-arrow{width:16px;height:2px;background:var(--v-muted);position:relative}
.selfp-view .v-g-key-arrow::after{content:"";position:absolute;right:-1px;top:-3px;border:4px solid transparent;border-left:5px solid var(--v-muted);border-right:0}
.selfp-view .v-gantt .v-g-bar{background-color:var(--v-g-c,var(--v-accent))}
.selfp-view .v-gantt .v-g-milestone{background:var(--v-g-c,var(--v-accent))}
.selfp-view .v-g-progress{position:absolute;left:0;top:0;bottom:0;background:rgb(0 0 0/.18);pointer-events:none}
.selfp-view .v-g-progress+.v-g-text{position:relative}
.selfp-view .v-g-bar.is-late{box-shadow:0 0 0 2px var(--ui-danger,#e5484d)}
.selfp-view .v-gantt .v-g-bar.is-clash{background-image:repeating-linear-gradient(135deg,transparent 0 6px,rgb(255 255 255/.28) 6px 9px)}
.selfp-view .v-g-links{position:absolute;left:0;top:0;pointer-events:none;overflow:visible;z-index:1}
.selfp-view .v-g-link{fill:none;stroke:color-mix(in srgb,var(--v-fg) 38%,transparent);stroke-width:1.25;stroke-linejoin:round}
.selfp-view .v-g-link.is-late{stroke:var(--ui-danger,#e5484d);stroke-dasharray:4 3}
.selfp-view .v-g-bar.is-critical,.selfp-view .v-g-milestone.is-critical{box-shadow:0 0 0 2px var(--v-bg),0 0 0 3.5px var(--v-fg)}
.selfp-view .v-g-link.is-critical{stroke:var(--v-fg);stroke-width:2}
.selfp-view .v-g-slack{position:absolute;top:50%;height:6px;margin-top:-3px;border-radius:0 3px 3px 0;background:repeating-linear-gradient(90deg,color-mix(in srgb,var(--v-muted) 45%,transparent) 0 3px,transparent 3px 6px);pointer-events:auto}
.selfp-view .v-g-link.is-hot{stroke:var(--v-fg);stroke-width:2.2}
.selfp-view .v-g-head{fill:color-mix(in srgb,var(--v-fg) 55%,transparent)}
.selfp-view .v-g-head.is-late{fill:var(--ui-danger,#e5484d)}
.selfp-view .v-g-brush{cursor:col-resize}
.selfp-view .v-g-zoom-days .v-g-axis{min-height:46px}
.selfp-view .v-g-day{position:absolute;bottom:3px;text-align:center;font-size:10.5px;font-weight:500;font-variant-numeric:tabular-nums;color:var(--v-fg);pointer-events:none}
.selfp-view .v-g-day.is-weekend{color:var(--v-muted);opacity:.7}
.selfp-view .v-g-zoom-days .v-g-week{top:auto;height:16px}
.selfp-view .v-g-wk{position:absolute;bottom:3px;padding-left:4px;font-size:10.5px;font-weight:500;font-variant-numeric:tabular-nums;color:var(--v-muted);pointer-events:none}
.selfp-view .v-g-bar.is-bare .v-g-text{display:none}
.selfp-view .v-g-when,.selfp-view .v-g-waits{display:none}
@media (max-width:640px){
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row{grid-template-columns:minmax(0,1fr) auto;gap:0 10px}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row:not(.v-g-axis){min-height:0;padding:7px 0 6px}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row>.v-g-label{font-size:13px;font-weight:550;line-height:19px}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row>.v-g-when{display:block;font-size:12px;line-height:19px;color:var(--v-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row>.v-g-waits{display:block;grid-column:1/-1;font-size:11.5px;line-height:15px;color:var(--v-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row>.v-g-waits.is-late{color:var(--ui-danger,#e5484d)}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row>.v-g-track{grid-column:1/-1}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-axis>.v-g-label,.selfp-view .v-gantt:not(.is-zoomed) .v-g-load-row>.v-g-label{display:none}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row:not(.v-g-axis):not(.v-g-load-row)>.v-g-track{min-height:14px;margin:2px 0 1px}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row:not(.v-g-axis) .v-g-bar{top:1px;bottom:1px;border-radius:5px}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row:not(.v-g-axis){align-items:start}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-row.v-g-load-row{padding:0}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-links{display:none}
.selfp-view .v-gantt:not(.is-zoomed) .v-g-connect{display:none}
}
.selfp-view .v-g-has-window .v-g-track::after{content:"";position:absolute;top:0;bottom:0;left:var(--v-g-wa);width:var(--v-g-ww);background:color-mix(in srgb,var(--v-accent) 10%,transparent);border-inline:1px solid color-mix(in srgb,var(--v-accent) 45%,transparent);pointer-events:none}
.selfp-view .v-g-load-sum{font-size:11px;font-weight:500;text-transform:none;letter-spacing:0;color:var(--v-muted)}
.selfp-view .v-g-load-sum.is-over{color:var(--v-fg)}
.selfp-view .v-gantt .v-g-row.v-g-load-row{min-height:8px;margin-top:-4px;border-bottom:0}
.selfp-view .v-gantt .v-g-load-row .v-g-track{min-height:8px;align-self:center}
.selfp-view .v-gantt .v-g-load-row .v-g-load.is-over{top:1px}
.selfp-view .v-gantt .v-g-load-row .v-g-label{font-size:10px;line-height:14px;color:var(--v-muted);cursor:default;text-transform:uppercase;letter-spacing:.06em}
.selfp-view .v-g-load{position:absolute;top:4px;height:4px;border-radius:2px;background:color-mix(in srgb,var(--v-fg) 22%,transparent)}
.selfp-view .v-g-load.is-over{top:3px;height:6px;background:var(--ui-warning,#e8a03a)}
.selfp-view .v-flow{overflow:auto;padding:12px;border:1px solid var(--v-border);border-radius:var(--v-radius);background:var(--v-bg)}
.selfp-view .v-flow .selfp-fl-svg{max-width:none;margin:0 auto}
.selfp-view .v-flow .selfp-fl-node[data-row]{cursor:pointer}
.selfp-view .v-flow .selfp-fl-node.is-picked .selfp-fl-body{stroke:var(--v-fg);stroke-width:3}
.selfp-view .v-flow.is-joining .selfp-fl-node[data-row]{cursor:crosshair}
.selfp-view .v-flow.is-joining .selfp-fl-node[data-row]:hover .selfp-fl-body{stroke:var(--v-accent);stroke-width:3}
.selfp-view .v-flow-key{width:10px;height:10px;border-radius:3px;background:var(--v-muted)}
.selfp-view .v-flow-key.tone-accent{background:var(--ui-accent,var(--v-accent))}
.selfp-view .v-flow-key.tone-green{background:var(--ui-success,#2e9d5b)}
.selfp-view .v-flow-key.tone-orange{background:var(--ui-warning,#d9901a)}
.selfp-view .v-flow-key.tone-yellow{background:#d4a72c}
.selfp-view .v-flow-key.tone-purple{background:var(--syn-directive,#8e5cc2)}
.selfp-view .v-flow-key.tone-teal{background:var(--syn-style,#1f8a9e)}
.selfp-view .v-flow-key.tone-red{background:var(--ui-danger,#d64545)}
.selfp-view .v-flow-key.tone-grey{background:var(--v-muted)}
.selfp-view .v-g-tools .v-btn[aria-pressed=true]{background:color-mix(in srgb,var(--v-accent) 10%,var(--v-bg));border-color:color-mix(in srgb,var(--v-accent) 55%,var(--v-border))}
.selfp-view .v-g-notes{margin-top:8px;display:grid;gap:4px}
.selfp-view .v-g-note{margin:0;font-size:12.5px;color:var(--v-muted);display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.selfp-view .v-g-note.is-warn{color:var(--v-fg)}
.selfp-view .v-g-note.is-warn::before{content:"";flex:none;width:7px;height:7px;border-radius:50%;background:var(--ui-warning,#e8a03a)}
.selfp-view .v-ts{margin-top:10px;padding:10px 12px 12px;border:1px solid var(--v-border);border-radius:var(--v-radius);background:var(--v-bg)}
.selfp-view .v-ts-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;font-size:12.5px}
.selfp-view .v-ts-label{font-size:11px;font-weight:650;text-transform:uppercase;letter-spacing:.06em;color:var(--v-muted)}
.selfp-view .v-ts-read{font-variant-numeric:tabular-nums;color:var(--v-fg)}
.selfp-view .v-ts-gap{flex:1}
.selfp-view .v-ts-btn{display:grid;place-items:center;width:26px;height:26px;padding:0;border:1px solid var(--v-border);border-radius:7px;background:var(--v-bg);color:var(--v-fg);cursor:pointer}
.selfp-view .v-ts-btn:hover,.selfp-view .v-ts-chip:hover{background:var(--v-panel)}
.selfp-view .v-ts-chip{height:26px;padding:0 10px;border:1px solid var(--v-border);border-radius:7px;background:var(--v-bg);color:var(--v-fg);font:500 12px var(--v-font,inherit);cursor:pointer}
.selfp-view .v-ts-chip[aria-pressed=true]{background:var(--v-panel);color:var(--v-muted)}
.selfp-view .v-ts-track{--v-ts-lane:7px;position:relative;height:calc(22px + var(--v-ts-lanes) * var(--v-ts-lane) + 6px);border-radius:6px;background:var(--v-panel);cursor:crosshair;touch-action:none;user-select:none;outline:none}
.selfp-view .v-ts-track:focus-visible{box-shadow:0 0 0 2px var(--v-accent)}
.selfp-view .v-ts-axis{position:absolute;inset:0 0 auto 0;height:20px}
.selfp-view .v-ts-month{position:absolute;top:0;height:100%;padding:4px 0 0 5px;border-left:1px solid var(--v-border);font-size:10.5px;font-weight:600;color:var(--v-muted);white-space:nowrap;pointer-events:none}
.selfp-view .v-ts-bars{position:absolute;left:0;right:0;top:22px;bottom:4px}
.selfp-view .v-ts-bar{position:absolute;height:5px;border-radius:3px;background:var(--f);cursor:pointer}
.selfp-view .v-ts-bar.is-out{opacity:.25}
.selfp-view .v-ts-today{position:absolute;top:0;bottom:0;width:0;border-left:1.5px solid var(--ui-danger,#e5484d);pointer-events:none}
.selfp-view .v-ts-window{position:absolute;top:0;bottom:0;background:color-mix(in srgb,var(--v-accent) 16%,transparent);border:1.5px solid var(--v-accent);border-radius:5px;cursor:grab;box-sizing:border-box}
.selfp-view .v-ts-window[hidden]{display:none}
.selfp-view .v-ts-grip{position:absolute;top:0;bottom:0;width:9px;cursor:ew-resize}
.selfp-view .v-ts-grip.is-a{left:-5px}
.selfp-view .v-ts-grip.is-b{right:-5px}
.selfp-view .v-map-tools{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap;margin:0 0 8px}
.selfp-view .v-map-tools>.v-btn{flex:none}
.selfp-view .v-map-tools .v-btn[aria-pressed=true]{background:color-mix(in srgb,var(--v-accent) 10%,var(--v-bg));border-color:color-mix(in srgb,var(--v-accent) 55%,var(--v-border));color:var(--v-fg)}
.selfp-view .v-map-missing{font-size:12px;color:var(--v-muted)}
.selfp-view .v-map-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:12px;color:var(--v-muted);min-width:0}
.selfp-view .v-map-legend .v-legend{margin-top:0}
@media (max-width:560px){.selfp-view .v-map-tools{flex-wrap:nowrap}.selfp-view .v-map-legend,.selfp-view .v-map-legend .v-legend{flex:1 1 0;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;white-space:nowrap}.selfp-view .v-map-legend .v-legend-item{flex:none}.selfp-view .v-map-missing{flex:none}}
.selfp-view .v-map-key{display:inline-flex;align-items:center;gap:6px}
.selfp-view .v-map-key i{width:9px;height:9px;border-radius:50%;background:var(--f)}
.selfp-view .v-heat{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;max-width:420px}
.selfp-view .v-heat-dow{text-align:center;font-size:11px;color:var(--v-muted)}
.selfp-view .v-heat-day{display:flex;align-items:center;justify-content:center;aspect-ratio:1;border-radius:8px;font-size:12px;font-variant-numeric:tabular-nums;color:var(--v-muted);background:var(--v-panel)}
.selfp-view .v-heat-day.has{color:var(--v-fg);background:color-mix(in srgb,var(--v-accent) calc(var(--v-heat) * 1%),var(--v-bg))}
.selfp-view .v-heat-day.is-strong{color:var(--v-accent-fg)}
.selfp-view .v-heat-day.is-today{outline:2px solid var(--v-fg);outline-offset:-2px}
.selfp-view .v-heat-day.is-later{opacity:.35}
.selfp-view .v-list + .v-col-head,.selfp-view .v-cards + .v-col-head{margin-top:14px}
.selfp-view .v-col-head.is-done span{color:var(--v-accent);font-weight:650}
.selfp-view .v-ticks li{display:flex;align-items:stretch}
.selfp-view .v-ticks .v-tick{flex:1;min-width:0;align-items:center;gap:12px;min-height:48px;padding:8px 6px 8px 12px}
.selfp-view .v-ticks .v-tick:disabled{cursor:default}
.selfp-view .v-tick-box{flex:none;width:24px;height:24px;border:2px solid var(--v-border-strong,var(--v-muted));border-radius:8px;display:inline-flex;align-items:center;justify-content:center;transition:background .12s,border-color .12s}
.selfp-view .v-tick[aria-checked="true"] .v-tick-box{background:var(--v-accent);border-color:var(--v-accent)}
.selfp-view .v-tick[aria-checked="true"] .v-tick-box::after{content:"";width:11px;height:6px;margin-top:-2px;border-left:2.5px solid var(--v-accent-fg,#fff);border-bottom:2.5px solid var(--v-accent-fg,#fff);transform:rotate(-45deg)}
.selfp-view .v-tick-words{display:flex;flex-direction:column;min-width:0;gap:1px}
.selfp-view .v-tick-words strong{font-weight:600;overflow-wrap:anywhere}
.selfp-view .v-ticks li.is-on .v-tick-words strong{color:var(--v-muted);font-weight:500}
.selfp-view .v-ticks .v-tick-more{flex:none;width:40px;justify-content:center;align-items:center;padding:0;color:var(--v-muted);font-size:18px}
.selfp-view .v-tick:focus-visible,.selfp-view .v-tick-more:focus-visible{outline:2px solid var(--v-accent);outline-offset:-2px}
.selfp-view .v-runs{display:inline-flex;flex-wrap:wrap;gap:6px;align-items:center}
.selfp-view .v-runs .v-run{display:inline-flex;align-items:center;width:auto;border:1px solid color-mix(in srgb,var(--v-accent) 45%,var(--v-border));background:var(--v-bg);color:var(--v-accent);border-radius:999px;padding:3px 11px;font-size:12.5px;font-weight:550;white-space:nowrap;cursor:pointer}
.selfp-view .v-runs .v-run:hover{background:var(--v-soft)}
.selfp-view .v-runs .v-run:focus-visible{outline:2px solid var(--v-accent);outline-offset:1px}
.selfp-view .v-table td.v-runs-cell{width:1%;white-space:nowrap;text-align:right}
.selfp-view .v-card .v-runs{margin-top:8px}
.selfp-view .v-list li.has-runs{display:flex;align-items:center}
.selfp-view .v-list li.has-runs>button:first-child{flex:1;min-width:0}
.selfp-view .v-list li.has-runs>.v-runs{flex:none;padding:0 8px}
.selfp-view .v-meta{color:var(--v-muted);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-view .v-cal-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-bottom:6px}
.selfp-view .v-cal-head strong{min-width:9em}
.selfp-view .v-cal-jump{height:28px;border:1px solid var(--v-border);border-radius:6px;background:var(--v-bg);color:var(--v-fg);font:12.5px var(--v-font);padding:0 6px}
.selfp-view .v-cal-modes{display:inline-flex;flex:none;margin-left:auto;padding:2px;gap:2px;border:1px solid var(--v-border);border-radius:8px;background:var(--v-panel)}
.selfp-view .v-cal-modes button{flex:none;height:24px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--v-muted);font:500 12px var(--v-font);cursor:pointer}
.selfp-view .v-cal-modes button[aria-pressed=true]{background:var(--v-bg);color:var(--v-fg);box-shadow:0 0 0 1px var(--v-border),0 1px 2px rgb(0 0 0/.08)}
.selfp-view div.v-cal{-webkit-user-select:none;user-select:none;display:flex;flex-direction:column;border:1px solid var(--v-border);border-radius:var(--v-radius);overflow:hidden;--v-hour:44px}
.selfp-view .v-cal-dows{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));background:var(--v-head);border-bottom:1px solid var(--v-border)}
.selfp-view .v-cal-hours-view .v-cal-dows{grid-template-columns:52px repeat(var(--v-days),minmax(0,1fr))}
.selfp-view .v-dow{font-size:11.5px;font-weight:600;text-align:center;padding:4px 2px}
.selfp-view .v-dow.v-today{color:var(--v-accent)}
.selfp-view .v-cal-week{position:relative;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));grid-template-rows:22px repeat(var(--v-lanes,0),22px) minmax(14px,1fr);min-height:92px;border-bottom:1px solid var(--v-border)}
.selfp-view .v-cal-week:last-child{border-bottom:0}
.selfp-view .v-cal-day{grid-row:1/-1;border-right:1px solid var(--v-border);padding:3px 4px;min-width:0}
.selfp-view .v-cal-day:nth-child(7n){border-right:0}
.selfp-view .v-cal-day.v-out{background:var(--v-panel)}
.selfp-view .v-cal-day.is-addable{cursor:cell}
.selfp-view .v-cal-day.is-target,.selfp-view .v-cal-col.is-target{background:color-mix(in srgb,var(--v-accent) 12%,transparent)}
.selfp-view .v-cal-day.v-today .v-daynum{background:var(--v-accent);color:var(--v-accent-fg);border-radius:999px;padding:0 6px}
.selfp-view .v-daynum{font-size:11.5px;color:var(--v-muted)}
.selfp-view .v-event{position:relative;z-index:1;display:block;min-width:0;margin:1px 3px;text-align:left;border:0;border-radius:4px;background:color-mix(in srgb,var(--v-tone,var(--v-accent)) 18%,var(--v-bg));box-shadow:inset 3px 0 0 var(--v-tone,var(--v-accent));color:var(--v-fg);padding:1px 6px;font:12px/18px var(--v-font);cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;touch-action:none}
.selfp-view .v-event.is-span{background:color-mix(in srgb,var(--v-tone,var(--v-accent)) 30%,var(--v-bg))}
.selfp-view .v-event.is-open-l{border-top-left-radius:0;border-bottom-left-radius:0;margin-left:0;box-shadow:none}
.selfp-view .v-event.is-open-r{border-top-right-radius:0;border-bottom-right-radius:0;margin-right:0}
.selfp-view .v-event.is-dragging{opacity:.75;outline:2px dashed var(--v-accent);z-index:3}
.selfp-view .v-event.is-picked{outline:2px solid var(--v-accent);outline-offset:1px}
.selfp-view .v-event.has-look{--v-tone:var(--v-look)}
.selfp-view .v-cal-handle{position:absolute;right:0;top:0;bottom:0;width:7px;cursor:ew-resize}
.selfp-view .v-cal-handle.is-minutes{left:0;right:0;top:auto;width:auto;height:7px;cursor:ns-resize}
.selfp-view .v-cal-gutter{font-size:11px;color:var(--v-muted);text-align:right;padding:3px 6px}
.selfp-view .v-cal-allday{grid-template-columns:52px repeat(var(--v-days),minmax(0,1fr));min-height:30px}
.selfp-view .v-cal-allday .v-cal-gutter{grid-row:1/-1}
.selfp-view .v-cal-scroll{max-height:540px;overflow-y:auto}
.selfp-view .v-cal-hours{position:relative;display:grid;grid-template-columns:52px repeat(var(--v-days),minmax(0,1fr));height:calc(24 * var(--v-hour))}
.selfp-view .v-cal-times{position:relative}
.selfp-view .v-cal-times span{position:absolute;right:6px;top:calc(var(--v-at) * var(--v-hour));transform:translateY(-50%)}
.selfp-view .v-cal-times span:first-child{transform:none}
.selfp-view .v-cal-col{position:relative;border-left:1px solid var(--v-border);background:repeating-linear-gradient(to bottom,transparent 0,transparent calc(var(--v-hour) - 1px),var(--v-border) calc(var(--v-hour) - 1px),var(--v-border) var(--v-hour))}
.selfp-view .v-cal-col.v-today{background-color:color-mix(in srgb,var(--v-accent) 4%,transparent)}
.selfp-view .v-cal-col.is-addable{cursor:cell}
.selfp-view .v-event.is-timed{position:absolute;top:calc(var(--v-at) * var(--v-hour));height:calc(var(--v-len) * var(--v-hour));transform:translateY(calc(var(--v-shift,0) * var(--v-hour)));margin:0;box-sizing:border-box;white-space:normal;padding:2px 6px;border:1px solid var(--v-bg)}
.selfp-view .v-cal-now{position:absolute;top:calc(var(--v-at) * var(--v-hour));left:0;right:0;height:2px;background:var(--v-danger);z-index:2;pointer-events:none}
.selfp-view .v-cal-agenda{padding:4px 0}
.selfp-view .v-cal-agenda-day{display:flex;align-items:center;gap:8px;padding:8px 12px 4px;font-weight:650;font-size:12.5px;border-top:1px solid var(--v-border)}
.selfp-view .v-cal-agenda-day:first-child{border-top:0}
.selfp-view .v-cal-agenda-day.v-today{color:var(--v-accent)}
.selfp-view .v-cal-tag{font-size:11px;font-weight:600;padding:0 6px;border-radius:999px;background:var(--v-accent);color:var(--v-accent-fg)}
.selfp-view .v-cal-add{margin-left:auto;width:24px;height:24px;border:1px solid var(--v-border);border-radius:6px;background:var(--v-bg);color:var(--v-muted);cursor:pointer}
.selfp-view .v-event.v-cal-line{display:flex;gap:10px;margin:2px 12px;padding:6px 10px;font-size:13px;line-height:1.35;white-space:normal}
.selfp-view .v-cal-when{flex:0 0 auto;min-width:5.5em;color:var(--v-muted);font-variant-numeric:tabular-nums}
.selfp-view .v-cal-what{min-width:0;overflow-wrap:anywhere}
.selfp-view .v-rules-title{font-size:12.5px;font-weight:600}
.selfp-view .v-rules{display:flex;flex-direction:column;gap:6px;margin:0 0 10px;padding:10px 12px;border:1px solid var(--v-border);border-radius:var(--v-radius);background:var(--v-panel);font-size:12.5px}
.selfp-view .v-rule{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.selfp-view .v-rule code{font:12px var(--v-mono,ui-monospace,monospace)}
.selfp-view .v-rule.is-bad code{text-decoration:underline wavy var(--v-danger);text-underline-offset:3px}
.selfp-view .v-rule-why{color:var(--v-danger)}
.selfp-view .v-rule-del{margin-left:auto;min-width:0;padding:0 8px}
.selfp-view .v-rule-new{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.selfp-view .v-rule-new .v-input{width:9em}
.selfp-view .v-rule-cell{display:inline-flex;align-items:center;gap:4px;color:var(--v-muted)}
.selfp-view .v-legend{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.selfp-view .v-legend-item{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 9px;border:1px solid var(--v-border);border-radius:999px;background:var(--v-bg);color:var(--v-fg);font:12px var(--v-font);cursor:pointer}
.selfp-view .v-legend-item i{width:9px;height:9px;border-radius:3px;background:var(--v-tone)}
.selfp-view .v-legend-item span{color:var(--v-muted);font-size:11px}
.selfp-view .v-legend-item[aria-pressed=true]{border-color:var(--v-tone);box-shadow:inset 0 0 0 1px var(--v-tone)}
.selfp-view .v-legend-item.is-off{opacity:.5}
.selfp-view .v-legend-item:disabled{cursor:default}
.selfp-view .v-g-tools .v-legend{margin-top:0}
.selfp-view .has-look{--v-look-c:var(--v-look)}
.selfp-view tr.has-look>td:first-child{box-shadow:inset 3px 0 0 var(--v-look)}
.selfp-view tr.has-look>td{background:color-mix(in srgb,var(--v-look) 9%,var(--v-bg))}
.selfp-view td.has-look{color:var(--v-look);font-weight:600}
.selfp-view .v-card.has-look{border-left:4px solid var(--v-look);background:color-mix(in srgb,var(--v-look) 7%,var(--v-bg))}
.selfp-view .is-bold,.selfp-view .is-bold .v-card-title{font-weight:700}
.selfp-view .is-faded{opacity:.55}
.selfp-view .is-strike,.selfp-view .is-strike .v-card-title{text-decoration:line-through}
.selfp-view .v-mark{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;margin-right:5px;border-radius:50%;background:var(--v-look,var(--v-danger));color:#fff;font:700 10.5px/1 var(--v-font);vertical-align:1px}
@media (max-width:640px){.selfp-view .v-flow .selfp-fl-svg{max-width:100%;height:auto}}
@media (max-width:560px){.selfp-view .v-cal-head{flex-wrap:wrap;gap:6px}.selfp-view .v-cal-head strong{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.selfp-view .v-cal-jump{flex:none;width:38px;padding:0 4px;color:transparent}.selfp-view .v-cal-jump::-webkit-datetime-edit{display:none}.selfp-view .v-cal-jump::-webkit-calendar-picker-indicator{margin:0 auto;opacity:.8}.selfp-view .v-cal-modes{order:9;display:flex;width:100%;margin-left:0}.selfp-view .v-cal-modes button{flex:1}.selfp-view .v-cal-week{min-height:64px}.selfp-view .v-event{font-size:11px}}
.selfp-view .v-rule-new input[type=text]{box-sizing:border-box;width:11em;height:30px;padding:0 8px;border:1px solid var(--v-border);border-radius:6px;background:var(--v-bg);color:var(--v-fg);font:12.5px var(--v-font)}
.selfp-view .v-table td.is-bold,.selfp-view .v-table tr.is-bold>td{font-weight:700}
.selfp-view .v-table td.has-look{color:var(--v-look)}
.selfp-view .v-gantt-scroll{overflow-x:auto;border:1px solid var(--v-border);border-radius:var(--v-radius);background:var(--v-bg)}
.selfp-view .v-gantt{position:relative;min-width:560px;padding:4px 10px 8px;--v-g-label:minmax(8em,22%)}
@media (max-width:640px){.selfp-view .v-gantt{min-width:0;padding:4px 6px 8px;--v-g-label:minmax(5.5em,30%)}}
.selfp-view .v-gantt.is-zoomed{--v-g-label:11em}
.selfp-view .v-gantt.is-zoomed .v-g-row>.v-g-label,.selfp-view .v-gantt.is-zoomed .v-g-group>span:first-child{position:sticky;left:0;z-index:3;align-self:stretch;line-height:32px;margin-left:-10px;padding-left:10px;background:var(--v-bg);box-shadow:6px 0 6px -6px color-mix(in srgb,var(--v-fg) 25%,transparent)}
.selfp-view .v-gantt.is-zoomed .v-g-group>span:first-child{box-shadow:none}
@media (max-width:640px){.selfp-view .v-gantt.is-zoomed{--v-g-label:7.5em}}
.selfp-view .v-g-row{display:grid;grid-template-columns:var(--v-g-label) 1fr;align-items:center;gap:10px;min-height:32px;border-bottom:1px solid color-mix(in srgb,var(--v-border) 55%,transparent)}
.selfp-view .v-g-axis{position:sticky;top:0;z-index:2;min-height:30px;background:var(--v-bg);color:var(--v-muted);font-size:11.5px;font-weight:600;border-bottom:1px solid var(--v-border)}
.selfp-view .v-g-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;font:inherit;font-size:13px;color:inherit;background:none;border:0;padding:0;cursor:pointer}
.selfp-view .v-g-axis .v-g-label{cursor:default;font-size:11.5px;text-transform:uppercase;letter-spacing:.04em}
.selfp-view .v-g-track{position:relative;align-self:stretch;min-height:30px}
.selfp-view .v-g-month{position:absolute;top:0;bottom:0;padding:7px 0 0 5px;border-left:1px solid var(--v-border);white-space:nowrap}
.selfp-view .v-g-week{position:absolute;top:60%;bottom:0;border-left:1px dotted var(--v-border)}
.selfp-view .v-g-bar{position:absolute;top:6px;bottom:6px;min-width:8px;display:flex;align-items:center;border-radius:6px;background:var(--v-accent);color:var(--v-accent-fg);font-size:11.5px;font-weight:600;box-shadow:0 1px 2px rgb(0 0 0/.15);cursor:grab;touch-action:none;user-select:none;overflow:hidden}
.selfp-view .v-g-bar:hover,.selfp-view .v-g-bar:focus-visible{outline:2px solid color-mix(in srgb,var(--v-accent) 45%,transparent);outline-offset:1px}
.selfp-view .v-g-bar.is-dragging,.selfp-view .v-g-milestone.is-dragging{cursor:grabbing;opacity:.85;z-index:3}
.selfp-view .v-g-text{padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}
.selfp-view .v-g-help-row{display:flex;align-items:flex-start;gap:8px}
.selfp-view .v-g-help{flex:none;width:24px;height:24px;padding:0;justify-content:center;font-weight:600}
.selfp-view .v-g-help-text{margin:2px 0 0}
.selfp-view .v-g-help-text[hidden]{display:none}
.selfp-view .v-g-grip{position:absolute;top:0;bottom:0;width:8px;cursor:ew-resize}
.selfp-view .v-g-grip-a{left:0}
.selfp-view .v-g-grip-b{right:0}
.selfp-view .v-g-milestone{position:absolute;top:50%;width:13px;height:13px;translate:-50% -50%;rotate:45deg;border-radius:2px;background:var(--v-accent);box-shadow:0 1px 2px rgb(0 0 0/.2);cursor:grab;touch-action:none}
.selfp-view .v-g-group{display:flex;align-items:center;gap:8px;padding:10px 0 4px;font-size:12px;font-weight:700;color:var(--v-muted);text-transform:uppercase;letter-spacing:.04em}
.selfp-view .v-g-has-today .v-g-track{background:linear-gradient(to right,transparent calc(var(--v-g-today) - 1px),color-mix(in srgb,#e5484d 70%,transparent) calc(var(--v-g-today) - 1px),color-mix(in srgb,#e5484d 70%,transparent) calc(var(--v-g-today) + 1px),transparent calc(var(--v-g-today) + 1px))}
.selfp-view .v-hint{color:var(--v-muted);font-size:11.5px}
.selfp-view .v-empty{color:var(--v-muted);padding:12px 0}
.selfp-view .v-sheet{--f-r:max(0px,calc(var(--v-radius) - 2px));--f-h:34px;box-sizing:border-box;max-width:760px;border:1px solid var(--v-border);border-radius:calc(var(--v-radius) + 4px);background:var(--v-panel);padding:18px 20px 16px;margin-bottom:10px;box-shadow:0 1px 2px color-mix(in srgb,var(--v-fg) 6%,transparent)}
.selfp-view .v-sheet-head{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.selfp-view .v-sheet h4{margin:0 auto 0 0;font-size:15px;font-weight:650;letter-spacing:-.01em;color:var(--v-fg)}
.selfp-view .v-sheet-in{font-weight:400;color:var(--v-muted)}
.selfp-view .v-sheet select.v-select{height:30px;max-width:50%;border-radius:var(--f-r);padding:0 8px}
.selfp-view .v-fields{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px;align-items:start}
.selfp-view .v-field{display:flex;flex-direction:column;gap:5px;min-width:0;margin:0;padding:0;font-size:12px;color:var(--v-muted)}
.selfp-view .v-label{font-weight:550;line-height:1.3;color:color-mix(in srgb,var(--v-fg) 80%,transparent)}
.selfp-view .v-req{color:var(--v-danger)}
.selfp-view .v-field input:not([type=checkbox]),.selfp-view .v-field select{box-sizing:border-box;width:100%;height:var(--f-h);margin:0;border:1px solid var(--v-border);border-radius:var(--f-r);padding:0 10px;background:var(--v-bg);color:var(--v-fg);font:13.5px var(--v-font);transition:border-color .12s,box-shadow .12s}
.selfp-view .v-field input:not([type=checkbox]):hover,.selfp-view .v-field select:hover{border-color:color-mix(in srgb,var(--v-fg) 34%,transparent)}
.selfp-view .v-field input:not([type=checkbox]):focus,.selfp-view .v-field select:focus{outline:0;border-color:var(--v-accent);box-shadow:0 0 0 3px var(--v-soft)}
.selfp-view .v-field input[inputmode=decimal]{font-variant-numeric:tabular-nums}
.selfp-view .v-field.is-bad input:not([type=checkbox]){border-color:var(--v-danger)}
.selfp-view .v-field.is-bad input:not([type=checkbox]):focus{box-shadow:0 0 0 3px color-mix(in srgb,var(--v-danger) 18%,transparent)}
.selfp-view .v-field input::placeholder{color:color-mix(in srgb,var(--v-muted) 62%,transparent)}
.selfp-view .v-field .v-error:empty{display:none}
.selfp-view .v-help{font-size:11.5px;line-height:1.35}
.selfp-view .v-field input.v-calc{border-style:dashed;background:color-mix(in srgb,var(--v-fg) 4%,transparent);color:var(--v-fg);font-style:normal;font-variant-numeric:tabular-nums;cursor:default}
.selfp-view .v-field.is-calc input.v-calc{font-weight:650}
.selfp-view .v-field.is-calc .v-label::after{content:"calculated";margin-left:6px;font-size:10.5px;font-weight:400;color:var(--v-muted)}
.selfp-view .v-field.is-check{justify-content:center}
.selfp-view .v-check{display:flex;align-items:center;gap:8px;min-height:var(--f-h)}
.selfp-view .v-line:has(>.v-field:not(.is-check):not([hidden]))>.v-field.is-check{padding-top:21px}
.selfp-view .v-control{display:flex;position:relative;min-width:0}
.selfp-view .v-seg{display:flex;flex:1;gap:2px;box-sizing:border-box;min-width:0;height:var(--f-h);padding:2px;border:1px solid var(--v-border);border-radius:var(--f-r);background:var(--v-bg)}
.selfp-view .v-seg button{flex:1 0 auto;border:0;border-radius:max(0px,calc(var(--f-r) - 2px));padding:0 10px;background:none;color:var(--v-muted);font:12.5px var(--v-font);cursor:pointer;white-space:nowrap}
.selfp-view .v-line>.v-field:has(.v-seg){flex:1 0 auto}
.selfp-view .v-seg button:hover{color:var(--v-fg);background:color-mix(in srgb,var(--v-fg) 6%,transparent)}
.selfp-view .v-seg button.is-on{background:var(--v-soft);color:var(--v-fg);font-weight:650;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--v-accent) 50%,transparent)}
.selfp-view .v-rate{display:flex;align-items:center;gap:2px;height:var(--f-h)}
.selfp-view .v-rate button{width:24px;height:24px;border:0;padding:0;background:none;color:color-mix(in srgb,var(--v-muted) 42%,transparent);font-size:21px;line-height:1;cursor:pointer;transition:transform .08s}
.selfp-view .v-rate button:hover{transform:scale(1.15)}
.selfp-view .v-rate button.is-on{color:#e8a317}
.selfp-view .v-sig{display:grid;gap:4px;width:100%;max-width:440px}
.selfp-view .v-sig-paper{position:relative;border:1px solid var(--v-border);border-radius:calc(var(--v-radius) + 4px);background:var(--v-bg);overflow:hidden}
.selfp-view .v-sig-svg{display:block;width:100%;height:auto;touch-action:none;user-select:none;cursor:crosshair;outline:none}
.selfp-view .v-sig-paper:has(.v-sig-svg:focus-visible){outline:2px solid var(--v-accent);outline-offset:1px}
.selfp-view .v-sig-rule{fill:none;stroke:var(--v-muted);stroke-width:1.2;stroke-linecap:round}
.selfp-view .v-sig-rule.is-cross{stroke-width:1.6}
.selfp-view .v-sig-under{fill:var(--v-muted);font-family:var(--v-font)}
.selfp-view .v-sig-ink{stroke:var(--v-fg)}
.selfp-view .v-sig-hint{position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding-bottom:10.5%;color:var(--v-muted);font-size:13px;pointer-events:none}
.selfp-view .v-sig-hint[hidden]{display:none}
.selfp-view .v-sig-bar{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-height:26px}
.selfp-view .v-sig-said{flex:1;font-size:12px;color:var(--v-danger)}
.selfp-view .v-sig-clear,.selfp-view .v-sig-done{height:26px;padding:0 10px;border:1px solid var(--v-border);border-radius:var(--radius-sm,6px);background:var(--v-bg);font-size:12.5px;cursor:pointer}
.selfp-view .v-sig-clear[hidden]{display:none}
.selfp-view .v-sig-done{background:var(--v-accent);border-color:var(--v-accent);color:var(--v-accent-fg);font-weight:600}
.selfp-view td.v-editing .v-sig{min-width:260px}
.selfp-view .self-sig{display:inline-flex;flex-direction:column;align-items:flex-start;margin:0;line-height:1}
.selfp-view .self-sig-svg{display:block;width:112px;height:40px}
.selfp-view .self-sig-svg g{stroke-width:6}
.selfp-view .self-sig figcaption{font-size:11px;color:var(--v-muted);margin-top:1px}
.selfp-view .v-card .self-sig-svg{width:98px;height:35px}
.selfp-view .v-datebox input:not([type=checkbox]){padding-right:36px}
.selfp-view button.v-cal{position:absolute;right:3px;top:3px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;text-indent:0;width:28px;height:28px;border:0;border-radius:max(0px,calc(var(--f-r) - 2px));padding:0;background:none;color:var(--v-muted);cursor:pointer}
.selfp-view button.v-cal:hover{background:color-mix(in srgb,var(--v-fg) 8%,transparent);color:var(--v-fg)}
.selfp-view button.v-cal svg{display:block}
.selfp-view .v-field input.v-cal-native:not([type=checkbox]){position:absolute;right:0;top:100%;width:1px;height:1px;border:0;padding:0;opacity:0;pointer-events:none}
.selfp-view .v-linked{display:flex;flex-wrap:wrap;gap:2px 12px;font-size:11.5px;line-height:1.35;color:var(--v-fg)}
.selfp-view .v-linked:empty{display:none}
.selfp-view .v-linked-card{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:4px 14px;padding:8px 10px;border:1px solid var(--v-line);border-radius:8px;background:var(--v-soft);font-size:12px}
.selfp-view .v-linked-card span{display:flex;flex-direction:column}
.selfp-view .v-linked em{font-style:normal;color:var(--v-muted)}
.selfp-view .v-fields.is-laid{display:flex;flex-direction:column;align-items:stretch;gap:12px}
.selfp-view .v-line{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px 14px}
.selfp-view .v-line>.v-field{flex:1 1 150px}
.selfp-view .v-set{display:flex;flex-direction:column;gap:12px;min-width:0;margin:0;padding:0;border:0}
.selfp-view .v-set+.v-set,.selfp-view .v-line+.v-set{margin-top:8px}
.selfp-view .v-set>legend{display:block;box-sizing:border-box;width:100%;margin:0 0 12px;padding:0 0 7px;border-bottom:1px solid var(--v-border);font-size:11px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--v-muted)}
.selfp-view .v-field[hidden],.selfp-view .v-line[hidden],.selfp-view .v-set[hidden],.selfp-view .v-set>legend[hidden],.selfp-view .v-sheet .v-btn[hidden]{display:none}
.selfp-view .v-steps{display:flex;gap:6px;margin:0 0 18px;padding:0 0 14px;border-bottom:1px solid var(--v-border);overflow-x:auto;scrollbar-width:none}
.selfp-view .v-step{display:flex;flex:1 1 0;align-items:center;gap:8px;min-width:0;border:0;border-radius:var(--f-r);padding:6px 8px;background:none;color:var(--v-muted);font:13px var(--v-font);text-align:left;cursor:pointer}
.selfp-view .v-step:hover:not(:disabled){background:color-mix(in srgb,var(--v-fg) 6%,transparent)}
.selfp-view .v-step:disabled{cursor:default;opacity:.55}
.selfp-view .v-step-n{display:flex;flex:none;align-items:center;justify-content:center;width:22px;height:22px;border:1px solid var(--v-border);border-radius:50%;font-size:11.5px;font-weight:650;font-variant-numeric:tabular-nums}
.selfp-view .v-step-name{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.selfp-view .v-step[aria-selected=true]{color:var(--v-fg);font-weight:650}
.selfp-view .v-step[aria-selected=true] .v-step-n{border-color:var(--v-accent);background:var(--v-accent);color:var(--v-accent-fg)}
.selfp-view .v-step.is-done .v-step-n{border-color:transparent;background:var(--v-soft);color:var(--v-accent)}
.selfp-view .v-set.is-fold{gap:12px;border:1px solid var(--v-border);border-radius:var(--f-r);padding:0 14px 14px;background:color-mix(in srgb,var(--v-bg) 55%,transparent)}
.selfp-view .v-set.is-fold+.v-set.is-fold{margin-top:0}
.selfp-view .v-set.is-fold>legend{float:left;width:100%;margin:0;padding:0;border:0;letter-spacing:0;text-transform:none}
.selfp-view .v-set.is-fold>legend+*{clear:both}
.selfp-view .v-set.is-shut{padding-bottom:0}
.selfp-view .v-set.is-shut>:not(legend){display:none}
.selfp-view .v-fold{display:flex;align-items:center;gap:10px;box-sizing:border-box;width:calc(100% + 28px);margin:0 -14px;border:0;border-radius:var(--f-r);padding:11px 14px;background:none;color:var(--v-fg);font:13px var(--v-font);text-align:left;cursor:pointer}
.selfp-view .v-fold:hover{background:color-mix(in srgb,var(--v-fg) 5%,transparent)}
.selfp-view .v-fold-mark{flex:none;font-size:11px;color:var(--v-muted);transition:transform .12s}
.selfp-view .v-fold[aria-expanded=true] .v-fold-mark{transform:rotate(90deg)}
.selfp-view .v-fold-name{flex:none;font-weight:650}
.selfp-view .v-fold-summary{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:12px;color:var(--v-muted)}
.selfp-view .v-fold[aria-expanded=true] .v-fold-summary{visibility:hidden}
.selfp-view .v-fold-state{flex:none;font-size:11.5px;color:var(--v-muted)}
.selfp-view .v-fold-state.is-ok{color:var(--v-accent);font-weight:650}
.selfp-view .v-pick{flex:1}
.selfp-view .v-pick-btn{display:flex;align-items:center;gap:8px;box-sizing:border-box;flex:1;min-width:0;width:100%;height:var(--f-h);margin:0;border:1px solid var(--v-border);border-radius:var(--f-r);padding:0 8px 0 10px;background:var(--v-bg);color:var(--v-fg);font:13.5px var(--v-font);text-align:left;cursor:pointer;transition:border-color .12s,box-shadow .12s}
.selfp-view .v-pick-btn:hover{border-color:color-mix(in srgb,var(--v-fg) 34%,transparent)}
.selfp-view .v-pick-btn:focus,.selfp-view .v-pick-btn[aria-expanded=true]{outline:0;border-color:var(--v-accent);box-shadow:0 0 0 3px var(--v-soft)}
.selfp-view .v-pick-value{flex:0 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.selfp-view .v-pick-value.is-empty{color:color-mix(in srgb,var(--v-muted) 62%,transparent)}
.selfp-view .v-pick-more{flex:1 1 0;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:12px;color:var(--v-muted)}
.selfp-view .v-field>.v-pick .v-pick-more{visibility:hidden}
.selfp-view .v-pick-arrow{flex:none;font-size:11px;color:var(--v-muted)}
.selfp-view .v-pick-pop{position:absolute;z-index:30;top:calc(100% + 4px);left:0;box-sizing:border-box;width:max(100%,min(560px,calc(100vw - 48px)));max-width:560px;border:1px solid var(--v-border);border-radius:var(--v-radius);padding:6px;background:var(--v-bg);color:var(--v-fg);box-shadow:0 10px 30px color-mix(in srgb,#000 22%,transparent),0 2px 6px color-mix(in srgb,#000 12%,transparent)}
.selfp-view .v-pick-pop input.v-pick-search{box-sizing:border-box;width:100%;height:32px;margin:0 0 6px;border:1px solid var(--v-border);border-radius:var(--f-r);padding:0 10px;background:var(--v-panel);color:var(--v-fg);font:13.5px var(--v-font)}
.selfp-view .v-pick-pop input.v-pick-search:focus{outline:0;border-color:var(--v-accent);box-shadow:0 0 0 3px var(--v-soft)}
.selfp-view .v-pick-head,.selfp-view .v-pick-opt{display:grid;grid-template-columns:var(--v-pcols);gap:14px;align-items:center;padding:0 10px}
.selfp-view .v-pick-head{height:22px;font-size:11px;font-weight:550;letter-spacing:.02em;color:var(--v-muted)}
.selfp-view .v-pick-list{max-height:280px;overflow:auto}
.selfp-view .v-pick-opt{min-height:32px;border-radius:var(--f-r);font-size:13px;cursor:pointer}
.selfp-view .v-pick-opt>span{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:color-mix(in srgb,var(--v-fg) 78%,transparent)}
.selfp-view .v-pick-opt .v-pick-key{font-weight:600;color:var(--v-fg)}
.selfp-view .v-pick-pop .is-num{text-align:right;font-variant-numeric:tabular-nums}
.selfp-view .v-pick-opt:hover{background:color-mix(in srgb,var(--v-fg) 6%,transparent)}
.selfp-view .v-pick-opt.is-at{background:var(--v-soft)}
.selfp-view .v-pick-opt[aria-selected=true] .v-pick-key::after{content:"✓";margin-left:8px;color:var(--v-accent)}
.selfp-view .v-pick-opt.is-none>span{color:var(--v-muted);font-style:italic}
.selfp-view .v-pick-group{display:flex;align-items:baseline;gap:6px;padding:10px 10px 4px;font-size:11px;font-weight:650;letter-spacing:.07em;text-transform:uppercase;color:var(--v-muted)}
.selfp-view .v-pick-group>span{font-weight:400;letter-spacing:0}
.selfp-view .v-pick-empty{padding:12px 10px;font-size:12.5px;color:var(--v-muted)}
.selfp-view .v-cell .v-pick-btn{height:32px}
.selfp-view .v-item.is-new .v-pick-btn:not(:focus):not([aria-expanded=true]){border-style:dashed;background:none}
.selfp-view .v-table td.v-follows{color:var(--v-muted)}
.selfp-view .v-table td.v-datelink{white-space:nowrap}
.selfp-view .v-link-mark{display:inline-block;margin-left:6px;padding:0 5px;border-radius:4px;background:color-mix(in srgb,var(--v-accent) 10%,transparent);color:color-mix(in srgb,var(--v-accent) 80%,var(--v-fg));font:11px/1.6 var(--v-mono,ui-monospace,monospace);vertical-align:1px}
.selfp-view .v-table td.v-over{box-shadow:inset 2px 0 0 var(--v-accent)}
.selfp-view .v-cell{position:relative}
.selfp-view .v-cell.is-follow input::placeholder,.selfp-view .v-field:not(.is-over) .v-source~* input::placeholder{color:color-mix(in srgb,var(--v-fg) 62%,transparent)}
.selfp-view .v-cell.is-over input:not([type=checkbox]){border-color:color-mix(in srgb,var(--v-accent) 60%,var(--v-border));padding-left:26px}
.selfp-view .v-cell .v-reset{position:absolute;left:3px;top:3px;display:flex;flex:none;align-items:center;justify-content:center;width:22px;height:26px;border:0;border-radius:max(0px,calc(var(--f-r) - 2px));padding:0;background:none;color:var(--v-accent);font-size:14px;line-height:1;cursor:pointer}
.selfp-view .v-cell .v-reset[hidden]{display:none}
.selfp-view .v-cell .v-reset:hover{background:var(--v-soft)}
.selfp-view .v-source{font-size:11.5px;line-height:1.35;color:var(--v-muted)}
.selfp-view .v-field.is-over input:not([type=checkbox]){border-color:color-mix(in srgb,var(--v-accent) 60%,var(--v-border))}
.selfp-view .v-source .v-reset{border:0;padding:0;background:none;color:var(--v-accent);font:inherit;font-weight:600;cursor:pointer}
.selfp-view .v-source .v-reset:hover{text-decoration:underline}
.selfp-view .v-items{display:flex;flex-direction:column;gap:4px;min-width:0}
.selfp-view .v-items-head,.selfp-view .v-item,.selfp-view .v-items-foot{display:grid;grid-template-columns:var(--v-cols);gap:6px;align-items:center}
.selfp-view .v-items-head{padding:0 0 2px;font-size:11.5px;font-weight:550;color:color-mix(in srgb,var(--v-fg) 70%,transparent)}
.selfp-view .v-items .is-num{text-align:right}
.selfp-view .v-items-head .is-num{padding-right:10px}
.selfp-view .v-sheet{container-type:inline-size;container-name:vsheet}
@container vsheet (max-width:560px){
.selfp-view .v-items-head{display:none}
.selfp-view .v-item{grid-template-columns:1fr 1fr;gap:8px 10px;border:1px solid var(--v-border);border-radius:var(--f-r);padding:10px;background:color-mix(in srgb,var(--v-bg) 55%,transparent)}
.selfp-view .v-item.is-new{border-style:dashed;background:none}
.selfp-view .v-item.is-new:not(:focus-within){border:0;padding:0}
.selfp-view .v-item.is-new:not(:focus-within) .v-cell:not(.is-first){display:none}
.selfp-view .v-item.is-new:not(:focus-within) .v-cell::before{display:none}
.selfp-view .v-item .v-cell{flex-direction:column;gap:3px;min-width:0}
.selfp-view .v-item .v-cell::before{content:attr(data-label);font-size:11px;color:var(--v-muted);text-align:left}
.selfp-view .v-item .v-cell.is-first{grid-column:1 / -1}
.selfp-view .v-item .v-cell.is-num input{text-align:left}
.selfp-view .v-item .v-cell input.v-calc{border-color:var(--v-border);border-style:dashed;background:color-mix(in srgb,var(--v-fg) 4%,transparent)}
.selfp-view .v-item{position:relative}
.selfp-view .v-item .v-cell>*{flex:none}
.selfp-view .v-item>span:empty{display:none}
.selfp-view .v-cell .v-reset{top:auto;bottom:3px}
.selfp-view .v-items-foot{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:baseline}
.selfp-view .v-items-foot span:empty{display:none}
.selfp-view .v-items-foot .is-num{padding-right:0}
.selfp-view .v-items-foot .is-num::before{content:attr(data-label) " ";font-size:12px;font-weight:400;color:var(--v-muted)}
.selfp-view .v-step{flex:0 0 auto}
.selfp-view .v-step:not([aria-selected=true]) .v-step-name{display:none}
.selfp-view .v-step[aria-selected=true]{flex:1 1 0}
.selfp-view .v-sheet-head{flex-wrap:wrap}
.selfp-view .v-sheet select.v-select{max-width:100%}
.selfp-view .v-pick-pop{width:100%;max-width:none}
.selfp-view .v-pick-head{display:none}
.selfp-view .v-pick-opt{grid-template-columns:1fr auto;gap:2px 10px;padding:6px 10px}
.selfp-view .v-pick-opt .v-pick-key{grid-column:1 / -1}
.selfp-view .v-sheet-actions{flex-wrap:wrap}
}
.selfp-view .v-cell{display:flex;min-width:0}
.selfp-view .v-cell>*{flex:1;min-width:0}
.selfp-view .v-cell input:not([type=checkbox]),.selfp-view .v-cell select{box-sizing:border-box;width:100%;height:32px;margin:0;border:1px solid var(--v-border);border-radius:var(--f-r);padding:0 9px;background:var(--v-bg);color:var(--v-fg);font:13.5px var(--v-font);transition:border-color .12s,box-shadow .12s}
.selfp-view .v-cell input:not([type=checkbox]):hover,.selfp-view .v-cell select:hover{border-color:color-mix(in srgb,var(--v-fg) 34%,transparent)}
.selfp-view .v-cell input:not([type=checkbox]):focus,.selfp-view .v-cell select:focus{outline:0;border-color:var(--v-accent);box-shadow:0 0 0 3px var(--v-soft)}
.selfp-view .v-cell.is-num input{text-align:right;font-variant-numeric:tabular-nums}
.selfp-view .v-cell input.v-calc{border-color:transparent;background:none;color:var(--v-fg);font-style:normal;font-weight:600;cursor:default}
.selfp-view .v-cell input[type=checkbox]{flex:none;margin:0 auto}
.selfp-view .v-cell .v-rate{height:32px}
.selfp-view .v-cell .v-datebox input:not([type=checkbox]){padding-right:32px}
.selfp-view .v-cell button.v-cal{top:2px;right:2px}
.selfp-view .v-cell input.v-cal-native:not([type=checkbox]){position:absolute;right:0;top:100%;width:1px;height:1px;border:0;padding:0;opacity:0;pointer-events:none}
.selfp-view .v-item.is-new input:not([type=checkbox]):not(:focus),.selfp-view .v-item.is-new select:not(:focus){border-style:dashed;background:none}
.selfp-view .v-item.is-new:not(:focus-within){opacity:.8}
.selfp-view .v-item.is-new:not(:focus-within) .v-cell:not(.is-first){visibility:hidden}
.selfp-view .v-grip{align-self:stretch;display:flex;align-items:center;justify-content:center;border-radius:4px;color:var(--v-muted);font-size:11px;letter-spacing:-3px;line-height:1;cursor:grab;user-select:none;opacity:0;transition:opacity .12s}
.selfp-view .v-item:hover .v-grip,.selfp-view .v-item:focus-within .v-grip{opacity:.75}
.selfp-view .v-grip:hover{background:color-mix(in srgb,var(--v-fg) 8%,transparent);opacity:1}
.selfp-view .v-item.is-dragging{opacity:.4}
.selfp-view .v-item.is-drop{box-shadow:0 -2px 0 var(--v-accent)}
.selfp-view .v-item-tools{display:flex;justify-content:flex-end}
.selfp-view .v-item-copy{display:flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:var(--f-r);padding:0;background:none;color:var(--v-muted);cursor:pointer;opacity:0}
.selfp-view .v-item:hover .v-item-copy,.selfp-view .v-item:focus-within .v-item-copy{opacity:1}
.selfp-view .v-item-copy:hover{background:color-mix(in srgb,var(--v-fg) 8%,transparent);color:var(--v-fg)}
.selfp-view .v-items-groupname{border:0;border-radius:4px;margin:0 0 0 -4px;padding:1px 4px;background:none;color:inherit;font:inherit;cursor:text}
.selfp-view button.v-items-groupname:hover{background:color-mix(in srgb,var(--v-fg) 7%,transparent)}
.selfp-view .v-item-del{width:26px;height:26px;border:0;border-radius:var(--f-r);padding:0;background:none;color:var(--v-muted);font-size:17px;line-height:1;cursor:pointer;opacity:0}
.selfp-view .v-item:hover .v-item-del,.selfp-view .v-item:focus-within .v-item-del{opacity:1}
.selfp-view .v-item-del:hover{background:color-mix(in srgb,var(--v-danger) 12%,transparent);color:var(--v-danger)}
.selfp-view .v-items-group{display:flex;align-items:baseline;gap:8px;margin-top:10px;padding:0 0 2px;font-size:12.5px;font-weight:650;color:var(--v-fg)}
.selfp-view .v-items-count{font-size:11.5px;font-weight:400;color:var(--v-muted)}
.selfp-view .v-items-foot{margin-top:4px;padding-top:8px;border-top:1px solid var(--v-border);font-size:12px;color:var(--v-muted)}
.selfp-view .v-items-foot .is-num{padding-right:10px;font-size:13.5px;font-weight:650;font-variant-numeric:tabular-nums;color:var(--v-fg)}
.selfp-view .v-items-note{margin:0;padding:10px 12px;border:1px dashed var(--v-border);border-radius:var(--f-r);font-size:12.5px;color:var(--v-muted)}
.selfp-view .v-items-addgroup{align-self:flex-start;height:28px;margin-top:6px;border:0;border-radius:var(--f-r);padding:0 8px;margin-left:-8px;background:none;color:var(--v-muted);font:12.5px var(--v-font);cursor:pointer}
.selfp-view .v-items-addgroup:hover{background:color-mix(in srgb,var(--v-fg) 6%,transparent);color:var(--v-fg)}
.selfp-view input.v-items-newgroup{box-sizing:border-box;align-self:flex-start;width:240px;max-width:100%;height:30px;margin-top:6px;border:1px solid var(--v-border);border-radius:var(--f-r);padding:0 9px;background:var(--v-bg);color:var(--v-fg);font:12.5px var(--v-font)}
.selfp-view input.v-items-newgroup:focus{outline:0;border-style:solid;border-color:var(--v-accent);box-shadow:0 0 0 3px var(--v-soft)}
.selfp-view .v-sheet-actions{display:flex;align-items:center;gap:8px;margin-top:18px;padding-top:14px;border-top:1px solid var(--v-border)}
.selfp-view .v-sheet .v-btn{height:32px;padding:0 14px;border-radius:var(--f-r);font-size:13px;font-weight:550}
.selfp-view .v-sheet-actions .v-spacer{flex:1}
.selfp-view .v-items .v-items-group{padding-left:22px}
.selfp-view .v-items .v-items-addgroup{margin-left:14px}
.selfp-view .v-items input.v-items-newgroup{margin-left:22px}
.selfp-view .v-items input.v-items-newgroup.is-rename{width:200px;height:26px;margin:0 0 0 -4px;font-weight:650}
@container vsheet (max-width:560px){
.selfp-view .v-items .v-grip{display:none}
.selfp-view .v-items .v-items-group{padding-left:0}
.selfp-view .v-items .v-items-addgroup{margin-left:-8px}
.selfp-view .v-items input.v-items-newgroup{margin-left:0}
.selfp-view .v-items .v-item-tools{position:absolute;top:4px;right:4px}
.selfp-view .v-items .v-item-tools button{opacity:1}
}
.selfp-view .v-sheet .v-btn.v-quiet{border-color:transparent;padding:0 10px;margin-left:-10px;background:none;color:var(--v-muted);font-weight:500}
.selfp-view .v-sheet .v-btn.v-quiet+.v-btn.v-quiet{margin-left:0}
.selfp-view .v-sheet .v-btn.v-quiet.v-danger{color:color-mix(in srgb,var(--v-danger) 80%,var(--v-muted))}
.selfp-view .v-sheet .v-btn.v-quiet:hover{background:color-mix(in srgb,var(--v-fg) 6%,transparent);color:var(--v-fg)}
.selfp-view .v-sheet .v-btn.v-quiet.v-danger:hover{background:color-mix(in srgb,var(--v-danger) 10%,transparent);color:var(--v-danger)}
.selfp-view .v-danger{color:var(--v-danger)}
.selfp-view .v-readonly .v-del,.selfp-view .v-readonly .v-add{display:none}
@media (prefers-reduced-motion:no-preference){.selfp-view .v-card,.selfp-view .v-btn{transition:border-color .12s,background .12s}}
`;

/** Adds the stylesheet to the element's document, and to its shadow root when it has one. */
export function ensureViewStyles(el: Element): void {
  const doc = el.ownerDocument;
  const add = (parent: ParentNode & Node): void => {
    if (parent.querySelector?.(`style#${VIEW_STYLE_ID}`)) return;
    const style = doc.createElement("style");
    style.id = VIEW_STYLE_ID;
    style.setAttribute("data-selfscribe-plugins", "view");
    style.textContent = VIEW_CSS;
    parent.appendChild(style);
  };
  if (!doc.getElementById(VIEW_STYLE_ID)) add(doc.head ?? doc.documentElement);
  const root = el.getRootNode();
  if (root !== doc && (root as Node).nodeType === 11) add(root as ShadowRoot);
}
