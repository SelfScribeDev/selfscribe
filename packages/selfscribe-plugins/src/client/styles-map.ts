/**
 * Styles of maps (D219): the `map` block and the `as map` data view share the map itself
 * (`.selfp-map-view`). Theme tokens only; the street pictures are filtered for dark themes.
 */

export const MAP_CSS = `
/* ------------------------------------------------ map */
.selfp-map-root{margin:0;font-family:var(--selfp-font);color:var(--selfp-fg)}
.selfp-map-head{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;margin:0 0 8px}
.selfp-map-title{font-weight:650;font-size:1.05em;color:var(--selfp-heading,var(--selfp-fg))}
.selfp-map-title[hidden]{display:none}
.selfp-map-tools{display:flex;flex-wrap:wrap;align-items:center;gap:2px;margin-left:auto;padding:2px;border:1px solid var(--selfp-border);border-radius:8px;background:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg))}
.selfp-map-view .selfp-map-label.is-crowded{opacity:0;transition:opacity .12s}
.selfp-map-view .selfp-map-f:hover .selfp-map-label.is-crowded,.selfp-map-view .selfp-map-f:focus-within .selfp-map-label.is-crowded{opacity:1}
.selfp-map-find{position:relative;display:flex;align-items:center;flex:0 1 210px;min-width:140px;height:30px;margin-left:auto;padding:0 8px;border:1px solid var(--selfp-border);border-radius:8px;background:var(--selfp-bg)}
.selfp-map-find+.selfp-map-tools{margin-left:0;max-width:100%;min-width:0}
.selfp-map-find-in::-webkit-search-cancel-button{display:none}
.selfp-map-find:focus-within{border-color:color-mix(in srgb,var(--selfp-accent) 60%,var(--selfp-border))}
.selfp-map-find-glyph{flex:none;width:14px;height:14px;color:var(--selfp-muted)}
.selfp-map-find .selfp-map-find-in{flex:1;min-width:0;height:100%;margin:0 0 0 6px;padding:0;border:0;border-radius:0;box-shadow:none;outline:none;background:transparent;-webkit-appearance:none;appearance:none;color:inherit;font:13px/1 var(--selfp-font)}
.selfp-map-find-list{position:absolute;z-index:20;top:calc(100% + 4px);right:0;width:280px;max-width:calc(100vw - 32px);box-sizing:border-box;padding:4px;border:1px solid var(--selfp-border);border-radius:8px;background:var(--selfp-bg);box-shadow:0 8px 24px color-mix(in srgb,var(--selfp-fg) 16%,transparent)}
.selfp-map-find-list[hidden]{display:none}
.selfp-map-find-row{display:flex;align-items:center;border-radius:6px}
.selfp-map-find-row.is-on,.selfp-map-find-row:hover{background:color-mix(in srgb,var(--selfp-fg) 6%,transparent)}
.selfp-map-find-go{flex:1;display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0;padding:6px 8px;border:0;background:none;color:inherit;font:13px/1.2 var(--selfp-font);text-align:left;cursor:pointer}
.selfp-map-find-where{color:var(--selfp-muted);font-size:11.5px;white-space:nowrap}
.selfp-map-find-add{display:inline-flex;align-items:center;gap:4px;margin-right:4px;padding:3px 7px;border:1px solid var(--selfp-border);border-radius:6px;background:var(--selfp-bg);color:var(--selfp-muted);font:500 11.5px/1 var(--selfp-font);cursor:pointer}
.selfp-map-find-add:hover{color:var(--selfp-fg)}
.selfp-map-find-add .selfp-icon{width:12px;height:12px}
.selfp-map-tool{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 9px;border:0;border-radius:6px;background:transparent;color:var(--selfp-muted);font:500 12.5px/1 var(--selfp-font);cursor:pointer}
.selfp-map-tool:hover{color:var(--selfp-fg);background:color-mix(in srgb,var(--selfp-fg) 7%,transparent)}
.selfp-map-tool[aria-pressed=true]{color:var(--selfp-fg);background:var(--selfp-bg);box-shadow:0 0 0 1px var(--selfp-border),0 1px 2px rgb(0 0 0/.08)}
.selfp-map-tool[aria-pressed=true] .selfp-map-glyph{color:var(--selfp-accent)}
.selfp-map-tool:focus-visible,.selfp-map-btn:focus-visible,.selfp-map-chip:focus-visible,.selfp-map-sw:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-map-glyph{flex:none;width:14px;height:14px}
.selfp-map-sep{width:1px;height:16px;margin:0 3px;background:var(--selfp-border)}
.selfp-map-view{position:relative;overflow:hidden;border:1px solid var(--selfp-border);border-radius:calc(var(--radius,8px) + 4px);
  background:color-mix(in srgb,var(--selfp-accent) 5%,var(--selfp-bg));touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;outline:none;isolation:isolate}
.selfp-map-view:focus-visible{box-shadow:0 0 0 2px var(--selfp-accent)}
.selfp-map-view.is-panning{cursor:grabbing}
.selfp-map-view[data-tool=pin],.selfp-map-view[data-tool=route],.selfp-map-view[data-tool=area],.selfp-map-view[data-tool=circle]{cursor:crosshair}
.selfp-map-view.is-drop{box-shadow:inset 0 0 0 3px var(--selfp-accent)}
.selfp-map-tiles{position:absolute;inset:0;z-index:0}
.selfp-map-tile{position:absolute;left:0;top:0;max-width:none;opacity:0;transform-origin:0 0;pointer-events:none;image-rendering:auto}
.selfp-map-tile.is-in{opacity:1}
.selfp-map-tile.is-bad{visibility:hidden}
@media (prefers-reduced-motion:no-preference){.selfp-map-tile{transition:opacity .2s}}
.selfp-map-svg{position:absolute;inset:0;z-index:1;overflow:visible;pointer-events:none}
.selfp-map-grid line{stroke:color-mix(in srgb,var(--selfp-fg) 9%,transparent);stroke-width:1}
.selfp-map-f{pointer-events:auto;cursor:pointer}
.selfp-map-f.is-dim{opacity:.22}
.selfp-map-f.is-dim .selfp-map-label{display:none}
@media (prefers-reduced-motion:no-preference){.selfp-map-f{transition:opacity .18s}}
.selfp-map-route.is-path .selfp-map-line{stroke-width:3;stroke-dasharray:1 7;stroke-linecap:round}
.selfp-map-route.is-path .selfp-map-casing{stroke-width:5;opacity:.5}
.selfp-map-arrow{fill:var(--f);stroke:var(--selfp-bg);stroke-width:1.2;stroke-linejoin:round;pointer-events:none}
.selfp-map-pin-body{fill:var(--f);stroke:#fff;stroke-width:1.6;filter:drop-shadow(0 1px 1.5px rgb(0 0 0/.35))}
.selfp-map-ring{fill:color-mix(in srgb,var(--f) 18%,transparent);stroke:var(--f);stroke-width:1.5;stroke-dasharray:3 3}
.selfp-map-pin-dot{fill:#fff;pointer-events:none}
.selfp-map-pin.is-selected .selfp-map-pin-body{stroke:var(--selfp-fg);stroke-width:2}
.selfp-map-pin:hover .selfp-map-pin-body{transform:scale(1.08);transform-origin:0 0}
.selfp-map-label{font:600 11.5px/1 var(--selfp-font);fill:var(--selfp-fg);paint-order:stroke;stroke:var(--selfp-bg);stroke-width:3.5px;stroke-linejoin:round}
.selfp-map-label.is-mid{text-anchor:middle;dominant-baseline:middle}
.selfp-map-label.is-left{text-anchor:end}
.selfp-map-casing{fill:none;stroke:var(--selfp-bg);stroke-width:7;stroke-linecap:round;stroke-linejoin:round;opacity:.85}
.selfp-map-line{fill:none;stroke:var(--f);stroke-width:4;stroke-linecap:round;stroke-linejoin:round}
.selfp-map-hit{fill:none;stroke:transparent;stroke-width:16}
.selfp-map-route.is-selected .selfp-map-line{stroke-width:5}
.selfp-map-end{fill:var(--selfp-bg);stroke:var(--f);stroke-width:2.5}
.selfp-map-end.is-last{fill:var(--f);stroke:var(--selfp-bg);stroke-width:2}
.selfp-map-outline .selfp-map-fill{fill:color-mix(in srgb,var(--f) 42%,transparent);stroke:var(--f);stroke-width:1.2;stroke-linejoin:round;fill-rule:evenodd}
.selfp-map-outline.is-shaded .selfp-map-fill{fill:color-mix(in srgb,var(--f) var(--s,70%),var(--selfp-bg));fill-opacity:.8;stroke:color-mix(in srgb,var(--f) 45%,var(--selfp-bg))}
.selfp-map-outline.is-selected .selfp-map-fill{stroke-width:2.4}
.selfp-map-packs{margin-top:8px;display:flex;flex-direction:column;gap:6px;font-size:.82em;line-height:1.35;color:var(--selfp-muted)}
.selfp-map-packs[hidden]{display:none}
.selfp-map-pack{display:flex;align-items:center;gap:10px}
.selfp-map-pack span{flex:1;min-width:0}
.selfp-map-packs button{flex:none;height:24px;padding:0 10px;border:1px solid var(--selfp-border);border-radius:6px;background:var(--selfp-bg);color:var(--selfp-fg);font:600 12px var(--selfp-font);cursor:pointer}
.selfp-map-packs button:hover{border-color:var(--selfp-accent);color:var(--selfp-accent)}
.selfp-map-packs button:disabled{opacity:.6;cursor:default}
.selfp-map-scale{display:inline-flex;align-items:center;gap:6px}
.selfp-map-scale i{display:inline-block;width:72px;height:8px;border-radius:2px;background:linear-gradient(to right,var(--a),var(--b))}
.selfp-map-area .selfp-map-fill,.selfp-map-circle .selfp-map-fill{fill:color-mix(in srgb,var(--f) 22%,transparent);stroke:var(--f);stroke-width:2.5;stroke-linejoin:round}
.selfp-map-area.is-selected .selfp-map-fill,.selfp-map-circle.is-selected .selfp-map-fill{fill:color-mix(in srgb,var(--f) 32%,transparent);stroke-width:3}
.selfp-map-center{fill:var(--f)}
.selfp-map-handle{fill:#fff;stroke:var(--f);stroke-width:2.5;cursor:move}
.selfp-map-handle.is-fixed{fill:var(--f);cursor:pointer}
.selfp-map-mid{fill:color-mix(in srgb,var(--f) 35%,#fff);stroke:var(--f);stroke-width:1.5;opacity:.85;cursor:copy}
.selfp-map-mid:hover{opacity:1}
.selfp-map-draft path{fill:none;stroke:var(--selfp-accent);stroke-width:3;stroke-dasharray:6 5;stroke-linecap:round}
.selfp-map-draft.is-area path{fill:color-mix(in srgb,var(--selfp-accent) 14%,transparent)}
.selfp-map-draft circle{fill:#fff;stroke:var(--selfp-accent);stroke-width:2.5}
.selfp-map-view.is-dragging .selfp-map-f{cursor:grabbing}
.selfp-map-zoom{position:absolute;z-index:3;top:10px;right:10px;display:flex;flex-direction:column;border-radius:10px;overflow:hidden;box-shadow:0 1px 4px rgb(0 0 0/.18);border:1px solid var(--selfp-border)}
.selfp-map-btn{display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-bottom:1px solid var(--selfp-border);background:var(--selfp-bg);color:var(--selfp-fg);cursor:pointer}
.selfp-map-btn .selfp-icon{width:15px;height:15px}
.selfp-map-btn:last-child{border-bottom:0}
.selfp-map-btn:hover{background:color-mix(in srgb,var(--selfp-fg) 7%,var(--selfp-bg))}
.selfp-map-scale{position:absolute;z-index:3;left:10px;bottom:8px;height:16px;border:2px solid color-mix(in srgb,var(--selfp-fg) 70%,transparent);border-top:0;font:600 10.5px/14px var(--selfp-font);text-align:center;color:var(--selfp-fg);background:color-mix(in srgb,var(--selfp-bg) 72%,transparent);pointer-events:none;box-sizing:border-box}
.selfp-map-attrib{position:absolute;z-index:3;right:0;bottom:0;padding:1px 6px;font:10.5px/1.5 var(--selfp-font);background:color-mix(in srgb,var(--selfp-bg) 80%,transparent);border-top-left-radius:6px}
.selfp-map-attrib:empty{display:none}
.selfp-map-attrib a{color:var(--selfp-muted);text-decoration:none}
.selfp-map-attrib a:hover{text-decoration:underline}
.selfp-map-view::after{content:"Ctrl + scroll to zoom, or click the map first";position:absolute;inset:0;z-index:4;display:grid;place-items:center;font:600 14px var(--selfp-font);color:#fff;background:rgb(0 0 0/.42);opacity:0;pointer-events:none;transition:opacity .2s}
.selfp-map-view.is-hinting::after{opacity:1}
.selfp-map-view{container-type:inline-size}
.selfp-map-consent{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;margin:6px 0 0;font-size:12px;line-height:1.3;color:var(--selfp-muted);cursor:default}
.selfp-map-consent[hidden]{display:none}
.selfp-map-consent-btn{flex:none;height:28px;padding:0 12px;border:1px solid var(--selfp-border);border-radius:999px;background:var(--selfp-bg);color:var(--selfp-fg);font:600 12px var(--selfp-font);box-shadow:0 1px 3px rgb(0 0 0/.12);cursor:pointer}
.selfp-map-consent-btn:hover{border-color:var(--selfp-accent);color:var(--selfp-accent)}
.selfp-map-consent-btn{box-shadow:none}
.selfp-map-card{position:absolute;z-index:5;left:0;top:0;padding:12px 12px 10px;border:1px solid var(--selfp-border);border-radius:12px;background:var(--selfp-bg);box-shadow:0 8px 28px rgb(0 0 0/.18),0 1px 3px rgb(0 0 0/.12);cursor:default;user-select:text;-webkit-user-select:text;box-sizing:border-box}
.selfp-map-card[hidden]{display:none}
.selfp-map-card-close{position:absolute;top:6px;right:6px;width:24px;height:24px;border:0;border-radius:6px;background:none;color:var(--selfp-muted);font-size:17px;line-height:1;cursor:pointer}
.selfp-map-card-close:hover{background:color-mix(in srgb,var(--selfp-fg) 8%,transparent)}
.selfp-map-card-title{display:flex;align-items:center;gap:8px;padding-right:22px;font-weight:650;line-height:1.3}
.selfp-map-swatch{flex:none;width:10px;height:10px;border-radius:50%;background:var(--f)}
.selfp-map-card-note{margin:6px 0 0;font-size:.88em;line-height:1.45;color:var(--selfp-fg)}
.selfp-map-card-facts{display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:8px 0 0;font-size:12px}
.selfp-map-card-facts dt{color:var(--selfp-muted)}
.selfp-map-card-facts dd{margin:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.selfp-map-card-actions{display:flex;align-items:center;gap:6px;margin-top:10px;flex-wrap:wrap}
.selfp-map-card-btn{height:26px;padding:0 10px;border:1px solid var(--selfp-border);border-radius:7px;background:var(--selfp-bg);color:inherit;font:500 12px var(--selfp-font);cursor:pointer}
.selfp-map-card-btn.is-danger{color:var(--ui-danger,#d64545)}
.selfp-map-link{margin-left:auto;font-size:12px;color:var(--selfp-accent);text-decoration:none}
.selfp-map-link:hover{text-decoration:underline}
.selfp-map-inspect{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:8px;padding:8px 10px;border:1px solid var(--selfp-border);border-radius:10px;background:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg))}
.selfp-map-inspect[hidden]{display:none}
.selfp-map-in-kind{font:600 11px var(--selfp-font);text-transform:uppercase;letter-spacing:.06em;color:var(--selfp-muted)}
.selfp-map-inspect input{height:28px;padding:0 8px;border:1px solid var(--selfp-border);border-radius:7px;background:var(--selfp-bg);color:inherit;font:13px var(--selfp-font);min-width:0}
.selfp-map-in-name{flex:1 1 160px;font-weight:600}
.selfp-map-in-note{flex:2 1 200px}
.selfp-map-inspect input:focus{outline:2px solid var(--selfp-accent);outline-offset:-1px}
.selfp-map-swatches{display:flex;gap:4px}
.selfp-map-sw{width:18px;height:18px;padding:0;border:2px solid var(--selfp-bg);border-radius:50%;background:var(--f);box-shadow:0 0 0 1px var(--selfp-border);cursor:pointer}
.selfp-map-sw.is-auto{background:linear-gradient(135deg,transparent 45%,var(--selfp-muted) 45% 55%,transparent 55%),var(--selfp-bg)}
.selfp-map-sw[aria-checked=true]{box-shadow:0 0 0 2px var(--selfp-fg)}
.selfp-map-in-del{height:28px;padding:0 10px;border:1px solid var(--selfp-border);border-radius:7px;background:var(--selfp-bg);color:var(--ui-danger,#d64545);font:500 12.5px var(--selfp-font);cursor:pointer}
.selfp-map-foot{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin-top:8px;font-size:.82em;color:var(--selfp-muted)}
.selfp-map-sum{font-variant-numeric:tabular-nums}
.selfp-map-legend{display:flex;flex-wrap:wrap;gap:4px}
.selfp-map-chip{display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 9px;border:1px solid var(--selfp-border);border-radius:999px;background:var(--selfp-bg);color:var(--selfp-fg);font:500 12px var(--selfp-font);cursor:pointer;max-width:16em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-map-chip:hover{border-color:var(--f)}
.selfp-map-chip i{flex:none;width:8px;height:8px;border-radius:50%;background:var(--f)}
.selfp-map-chip.is-route i{width:12px;height:3px;border-radius:2px}
.selfp-map-chip.is-area i,.selfp-map-chip.is-circle i{border-radius:2px;background:color-mix(in srgb,var(--f) 40%,transparent);box-shadow:inset 0 0 0 1.5px var(--f)}
.selfp-map-chip.is-layer i{width:10px;height:10px;border-radius:3px;background:none;box-shadow:inset 0 0 0 1.5px var(--selfp-muted);background-image:radial-gradient(circle,var(--selfp-muted) 1.2px,transparent 1.6px);background-size:5px 5px}
.selfp-map-problems{margin-top:8px;padding:6px 10px;border-radius:8px;font-size:.82em;background:color-mix(in srgb,var(--ui-warning,#b7791f) 12%,var(--selfp-bg));color:var(--selfp-fg)}
.selfp-map-problems[hidden]{display:none}
.selfp-map-problem{display:block;margin-top:2px}
.selfp-map-status{min-height:1.2em;margin-top:4px;font-size:.78em;color:var(--selfp-muted)}
.selfp-map-status.is-bad{color:var(--ui-danger,#d64545)}
.selfp-map-status:empty{display:none}
.selfp-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;
