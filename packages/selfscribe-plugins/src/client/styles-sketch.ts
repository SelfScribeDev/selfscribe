/**
 * Styles of the `sketch` plugin (D248): the picture, the tools over it, and a signature's
 * line. The phone rules use the same sizes as the diagram editor's (`styles-more.ts`).
 */

export const SKETCH_CSS = `
.selfp-sketch .selfp-sk{margin:0;position:relative}
.selfp-sketch .selfp-sk-ink{--sk:var(--selfp-fg)}
.selfp-sketch .selfp-sk-red{--sk:#d64545}
.selfp-sketch .selfp-sk-orange{--sk:#d9822b}
.selfp-sketch .selfp-sk-yellow{--sk:#c99a16}
.selfp-sketch .selfp-sk-green{--sk:#2e9d5b}
.selfp-sketch .selfp-sk-blue{--sk:#2f80ed}
.selfp-sketch .selfp-sk-purple{--sk:#8250c4}
.selfp-sketch .selfp-sk-grey{--sk:var(--selfp-muted)}
.selfp-sketch .selfp-sk-paperwrap,.selfp-sketch .selfp-ske-canvas{position:relative;display:flex;justify-content:center;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);overflow:hidden}
.selfp-sketch .selfp-sk-svg{display:block;max-width:100%;height:auto;font-family:var(--selfp-font)}
.selfp-sketch .selfp-sk-stroke{fill:none;stroke:var(--sk);stroke-linecap:round;stroke-linejoin:round}
.selfp-sketch .selfp-sk-shape{fill:color-mix(in srgb,var(--sk) 9%,transparent);stroke:var(--sk);stroke-linejoin:round}
.selfp-sketch .selfp-sk-paper{fill:color-mix(in srgb,var(--sk) 26%,var(--selfp-bg));stroke:color-mix(in srgb,var(--sk) 45%,var(--selfp-border));stroke-width:1;filter:drop-shadow(0 2px 3px rgb(0 0 0 / .14))}
.selfp-sketch .selfp-sk-words{fill:var(--selfp-fg);stroke:none}
.selfp-sketch .is-text .selfp-sk-words{fill:var(--sk);font-weight:600}
.selfp-sketch .selfp-sk-rule{fill:none;stroke:var(--selfp-muted);stroke-width:1.2;stroke-linecap:round}
.selfp-sketch .selfp-sk-rule.is-cross{stroke-width:1.6}
.selfp-sketch .selfp-sk-under{fill:var(--selfp-muted);font-family:var(--selfp-font)}
.selfp-sketch .selfp-sk.is-signature{max-width:440px}
.selfp-sketch .selfp-ske{display:flex;flex-direction:column;gap:6px;font:13px/1.4 var(--selfp-font);color:var(--selfp-fg);--ske-control:var(--control,30px)}
.selfp-sketch .selfp-ske-hint{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--selfp-muted);font:13px var(--selfp-font);pointer-events:none}
.selfp-sketch .is-signature .selfp-ske-hint{align-items:flex-end;padding-bottom:44px;box-sizing:border-box}
.selfp-sketch .selfp-ske-enter{position:absolute;top:6px;right:8px;display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;font:500 12px/1 var(--selfp-font);color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--radius-sm,6px);box-shadow:var(--selfp-shadow);cursor:pointer;opacity:0}
.selfp-sketch .selfp-ske:hover .selfp-ske-enter,.selfp-sketch .selfp-ske-enter:focus-visible{opacity:1}
@media (hover:none){.selfp-sketch .selfp-ske-enter{opacity:1}}
.selfp-sketch .selfp-ske-enter .selfp-ske-icon{width:13px;height:13px}
.selfp-sketch .selfp-sk-svg.is-live{touch-action:none;user-select:none;outline:none;cursor:crosshair}
.selfp-sketch .selfp-sk-svg.is-live[data-tool=select]{cursor:default}
.selfp-sketch .selfp-sk-svg.is-live[data-tool=text],.selfp-sketch .selfp-sk-svg.is-live[data-tool=note]{cursor:text}
.selfp-sketch .selfp-sk-svg.is-live[data-tool=select] .selfp-sk-item{cursor:move}
.selfp-sketch .selfp-ske.is-editing .selfp-ske-canvas{border-color:color-mix(in srgb,var(--selfp-accent) 55%,var(--selfp-border));border-radius:calc(var(--selfp-radius) + 4px) calc(var(--selfp-radius) + 4px) 0 0}
.selfp-sketch .selfp-ske-canvas:has(.selfp-sk-svg:focus-visible){outline:2px solid var(--selfp-accent);outline-offset:1px}
.selfp-sketch .selfp-ske-frame{fill:none;stroke:var(--selfp-accent);stroke-width:1.5;stroke-dasharray:5 4;vector-effect:non-scaling-stroke;pointer-events:none}
.selfp-sketch .selfp-ske-preview{opacity:.75;pointer-events:none}
.selfp-sketch .selfp-ske-bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:4px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel)}
.selfp-sketch .selfp-ske-top,.selfp-sketch .selfp-ske-group{display:flex;align-items:center;gap:2px}
.selfp-sketch .selfp-ske-reel{display:contents}
.selfp-sketch .selfp-ske-group{padding-left:8px;border-left:1px solid var(--selfp-border)}
.selfp-sketch .selfp-ske-tool{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:var(--ske-control);height:var(--ske-control);padding:0 6px;border:1px solid transparent;border-radius:var(--radius-sm,6px);background:none;color:var(--selfp-fg);font:500 12.5px/1 var(--selfp-font);cursor:pointer}
.selfp-sketch .selfp-ske-tool:hover:not([disabled]){background:color-mix(in srgb,var(--selfp-accent) 9%,transparent)}
.selfp-sketch .selfp-ske-tool[disabled]{opacity:.4;cursor:default}
.selfp-sketch .selfp-ske-tool[aria-pressed=true]{background:color-mix(in srgb,var(--selfp-accent) 14%,transparent);border-color:color-mix(in srgb,var(--selfp-accent) 45%,transparent);color:var(--selfp-accent)}
.selfp-sketch .selfp-ske-tool.is-done{padding:0 14px;background:var(--selfp-accent);color:var(--selfp-accent-fg);font-weight:600}
.selfp-sketch .selfp-ske-tool.is-clear{padding:0 10px;border-color:var(--selfp-border);background:var(--selfp-bg)}
.selfp-sketch .selfp-ske-group .selfp-ske-word{display:none}
.selfp-sketch .selfp-ske-swatch{position:relative;width:26px;height:26px;padding:0;border:0;border-radius:50%;background:none;cursor:pointer}
.selfp-sketch .selfp-ske-swatch::before{content:"";position:absolute;inset:5px;border-radius:50%;background:var(--sk);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--selfp-fg) 18%,transparent)}
.selfp-sketch .selfp-ske-swatch[aria-pressed=true]::after{content:"";position:absolute;inset:1px;border-radius:50%;border:2px solid var(--selfp-accent)}
.selfp-sketch .selfp-ske-width{display:inline-flex;align-items:center;justify-content:center;width:var(--ske-control);height:var(--ske-control);padding:0;border:1px solid transparent;border-radius:var(--radius-sm,6px);background:none;cursor:pointer}
.selfp-sketch .selfp-ske-width>span{display:block;width:16px;border-radius:99px;background:var(--selfp-fg)}
.selfp-sketch .selfp-ske-width[aria-pressed=true]{background:color-mix(in srgb,var(--selfp-accent) 14%,transparent);border-color:color-mix(in srgb,var(--selfp-accent) 45%,transparent)}
.selfp-sketch :is(.selfp-ske-tool,.selfp-ske-swatch,.selfp-ske-width,.selfp-ske-enter):focus-visible{outline:2px solid var(--selfp-accent);outline-offset:1px}
.selfp-sketch .selfp-ske-grow{height:12px;margin-top:-6px;border:1px solid color-mix(in srgb,var(--selfp-accent) 55%,var(--selfp-border));border-top:0;border-radius:0 0 calc(var(--selfp-radius) + 4px) calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);cursor:ns-resize;touch-action:none}
.selfp-sketch .selfp-ske-grow::after{content:"";display:block;width:36px;height:3px;margin:4px auto 0;border-radius:99px;background:var(--selfp-border)}
.selfp-sketch .selfp-ske-status{padding:2px 8px;font-size:12px;color:var(--selfp-muted)}
.selfp-sketch .selfp-ske-status.is-error{color:var(--selfp-danger)}
.selfp-sketch .selfp-ske-under{display:flex;justify-content:flex-end;min-height:0}
.selfp-sketch .selfp-ske-text{position:absolute;z-index:2;box-sizing:border-box;min-height:32px;padding:5px 8px;font:14px/1.35 var(--selfp-font);color:var(--selfp-fg);background:var(--selfp-bg);border:1.5px solid var(--selfp-accent);border-radius:var(--radius-sm,6px);box-shadow:var(--selfp-shadow);outline:none;resize:none}
.selfp-sketch [hidden]{display:none!important}
@media (max-width:620px),(max-height:500px) and (max-width:960px){
.selfp-sketch .selfp-ske.is-screen{position:fixed;inset:0;z-index:1000;display:grid;grid-template-rows:auto auto minmax(0,1fr) auto;gap:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);background:var(--selfp-bg);--ske-control:40px}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-bar{display:contents}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-top{grid-row:1;padding:6px 8px;gap:4px}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-top .is-delete{margin-left:auto}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-status{grid-row:2}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-canvas{grid-row:3;align-items:center;border-width:1px 0;border-radius:0}
.selfp-sketch .selfp-ske.is-screen .selfp-sk-svg{max-height:100%;width:auto;background:var(--selfp-bg);box-shadow:0 0 0 1px var(--selfp-border),0 6px 20px -10px rgb(0 0 0 / .3)}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-grow{display:none}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-reel{grid-row:4;display:flex;align-items:center;gap:8px;padding:6px 36px 6px 8px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent)}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-reel::-webkit-scrollbar{display:none}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-reel>*{flex:none}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-reel>:first-child{padding-left:0;border-left:0}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-swatch{width:36px;height:36px}
.selfp-sketch .selfp-ske.is-screen .selfp-ske-text{font-size:16px}
.selfp-sketch .selfp-ske-enter{opacity:1;top:0;left:0;right:auto;height:28px}
.selfp-sketch .selfp-ske:has(>.selfp-ske-enter){position:relative;padding-top:34px}
}
@media print{.selfp-sketch .selfp-ske-enter,.selfp-sketch .selfp-ske-bar,.selfp-sketch .selfp-ske-grow,.selfp-sketch .selfp-ske-under,.selfp-sketch .selfp-ske-hint{display:none}}
`;
