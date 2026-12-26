/**
 * Styles of the v1.3 track C plugins (D92): callouts, tabs, spoilers, timelines, events, media,
 * chess, and the cross-reference previews. Colours only through the theme tokens (with the
 * fallbacks of the base sheet), so every theme, light and dark, draws them.
 */

export const MORE_CSS = `
/* ------------------------------------------------ tones shared by callouts */
.selfp-tone-info{--selfp-tone:var(--ui-info,#2f80ed)}
.selfp-tone-success{--selfp-tone:var(--ui-success,#2e9d5b)}
.selfp-tone-accent{--selfp-tone:var(--syn-directive,#8250c4)}
.selfp-tone-warning{--selfp-tone:var(--ui-warning,#b7791f)}
.selfp-tone-danger{--selfp-tone:var(--ui-danger,#d64545)}
.selfp-tone-muted{--selfp-tone:var(--doc-muted,#6b7280)}

/* ------------------------------------------------ callout */
.selfp-callout{
  --selfp-fg:var(--doc-fg,currentColor);--selfp-border:var(--doc-border,color-mix(in srgb,currentColor 16%,transparent));--selfp-bg:var(--doc-bg,Canvas);
  display:block;margin:1.2em 0;padding:.75em 1em .8em 1em;border:1px solid color-mix(in srgb,var(--selfp-tone) 28%,var(--selfp-border));border-left:4px solid var(--selfp-tone);
  border-radius:calc(var(--radius,8px) + 2px);background:color-mix(in srgb,var(--selfp-tone) 7%,var(--selfp-bg));color:var(--selfp-fg);font-style:normal
}
blockquote.selfp-callout{margin-inline:0;color:var(--selfp-fg)}
.selfp-callout .selfp-callout-head{display:flex;align-items:center;gap:.5em;margin:0 0 .35em;padding:0;border:0;background:none;font:inherit;font-weight:650;color:var(--selfp-tone);text-align:start;width:100%}
.selfp-callout button.selfp-callout-head{cursor:pointer}
.selfp-callout button.selfp-callout-head:focus-visible{outline:2px solid var(--selfp-tone);outline-offset:2px;border-radius:4px}
.selfp-callout.selfp-callout-closed .selfp-callout-head{margin-bottom:0}
.selfp-callout .selfp-callout-icon{flex:none;width:1.15em;height:1.15em}
.selfp-callout .selfp-callout-title{flex:1;min-width:0}
.selfp-callout .selfp-callout-chevron{flex:none;width:1em;height:1em;opacity:.7;transition:transform .15s}
.selfp-callout.selfp-callout-closed .selfp-callout-chevron{transform:rotate(-90deg)}
.selfp-callout .selfp-callout-body>:first-child{margin-top:0}
.selfp-callout .selfp-callout-body>:last-child{margin-bottom:0}
.selfp-callout .selfp-callout-body p{color:inherit}

/* ------------------------------------------------ tabs */
.selfp-tabs.selfp{display:block;margin:1.2em 0;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 2px);background:var(--selfp-bg);overflow:hidden}
.selfp-tabs .selfp-tablist{display:flex;gap:2px;padding:0 6px;border-bottom:1px solid var(--selfp-border);background:var(--selfp-panel);overflow-x:auto;scrollbar-width:thin}
.selfp-tabs .selfp-tab{position:relative;flex:none;font:500 13px/1 var(--selfp-font);padding:10px 12px 11px;border:0;background:none;color:var(--selfp-muted);cursor:pointer;border-radius:6px 6px 0 0}
.selfp-tabs .selfp-tab:hover{color:var(--selfp-fg)}
.selfp-tabs .selfp-tab[aria-selected=true]{color:var(--selfp-fg);font-weight:600}
.selfp-tabs .selfp-tab[aria-selected=true]::after{content:"";position:absolute;left:8px;right:8px;bottom:-1px;height:2px;border-radius:2px;background:var(--selfp-accent)}
.selfp-tabs .selfp-tab:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:-2px}
.selfp-tabs .selfp-tabpanel{display:block;padding:.9em 1.1em}
.selfp-tabs .selfp-tabpanel[hidden]{display:none}
.selfp-tabs .selfp-tabpanel:focus-visible{outline:2px solid color-mix(in srgb,var(--selfp-accent) 55%,transparent);outline-offset:-2px}
.selfp-tabs .selfp-tabpanel>:first-child{margin-top:0}
.selfp-tabs .selfp-tabpanel>:last-child{margin-bottom:0}
.selfp-tabs .selfp-tabpanel>pre:only-child{margin:-.9em -1.1em;border-radius:0;border:0}

/* ------------------------------------------------ spoiler */
.selfp-spoiler{border-radius:4px;padding:0 .2em;background:color-mix(in srgb,var(--doc-fg,currentColor) 78%,transparent);color:transparent;cursor:pointer;transition:background .2s,color .2s;-webkit-box-decoration-break:clone;box-decoration-break:clone}
.selfp-spoiler *{visibility:hidden}
.selfp-spoiler:hover{background:color-mix(in srgb,var(--doc-fg,currentColor) 62%,transparent)}
.selfp-spoiler:focus-visible{outline:2px solid var(--ui-accent,#3b6fd8);outline-offset:1px}
.selfp-spoiler.selfp-spoiler-shown{background:color-mix(in srgb,var(--doc-fg,currentColor) 8%,transparent);color:inherit;cursor:auto}
.selfp-spoiler.selfp-spoiler-shown *{visibility:visible}
@media print{.selfp-spoiler{background:none;color:inherit}.selfp-spoiler *{visibility:visible}}

/* ------------------------------------------------ contents (toc) */
.selfp-toc{display:block;margin:1.2em 0;padding:0;white-space:normal;background:none;border:0;font:inherit;color:inherit}
.selfp-toc .selfp-toc-nav{padding:.7em 1.1em .8em;border:1px solid var(--doc-border,color-mix(in srgb,currentColor 14%,transparent));border-radius:calc(var(--radius,8px) + 2px)}
.selfp-toc .selfp-toc-title{margin:0 0 .35em;font-weight:650;font-size:.92em;letter-spacing:.02em;color:var(--doc-muted,inherit)}
.selfp-toc .selfp-toc-list{margin:0;padding-left:1.15em;list-style:none}
.selfp-toc .selfp-toc-nav>.selfp-toc-list{padding-left:0}
.selfp-toc li{margin:.15em 0}
.selfp-toc a{color:inherit;text-decoration:none}
.selfp-toc a:hover{color:var(--doc-link,inherit);text-decoration:underline}
.selfp-toc .selfp-toc-numbered .selfp-toc-list{counter-reset:selfp-toc}
.selfp-toc .selfp-toc-numbered li{counter-increment:selfp-toc}
.selfp-toc .selfp-toc-numbered li>a::before{content:counters(selfp-toc,".") ". ";font-variant-numeric:tabular-nums;color:var(--doc-muted,inherit)}
.selfp-toc .selfp-toc-empty{margin:0;font-size:.9em;color:var(--doc-muted,inherit)}
@media print{.selfp-toc .selfp-toc-nav{border:0;padding:0}.selfp-toc a{text-decoration:none}}

/* ------------------------------------------------ timeline */
.selfp-timeline .selfp-tl{margin:0;font-family:var(--selfp-font)}
.selfp-timeline .selfp-tl-title{font:650 15px/1.3 var(--selfp-font);color:var(--selfp-heading);margin:0 0 12px}
.selfp-timeline .selfp-tl-list{list-style:none;margin:0;padding:0 0 0 6px;position:relative}
.selfp-timeline .selfp-tl-list::before{content:"";position:absolute;left:12px;top:8px;bottom:8px;width:2px;border-radius:2px;background:var(--selfp-border)}
.selfp-timeline .selfp-tl-item{position:relative;display:flex;gap:14px;margin:0;padding:0 0 16px}
.selfp-timeline .selfp-tl-item:last-child{padding-bottom:0}
.selfp-timeline .selfp-tl-dot{flex:none;position:relative;z-index:1;width:14px;height:14px;margin-top:4px;border-radius:50%;background:var(--selfp-bg);border:2px solid var(--selfp-accent);box-sizing:border-box}
.selfp-timeline .selfp-tl-done .selfp-tl-dot{background:var(--selfp-accent)}
.selfp-timeline .selfp-tl-current .selfp-tl-dot{background:var(--selfp-accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--selfp-accent) 22%,transparent)}
.selfp-timeline .selfp-tl-planned .selfp-tl-dot{border-style:dashed;border-color:var(--selfp-muted)}
.selfp-timeline .selfp-tl-card{flex:1;min-width:0;position:relative}
.selfp-timeline .selfp-tl-date{display:block;font:600 11.5px/1.4 var(--selfp-font);letter-spacing:.04em;text-transform:uppercase;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-timeline .selfp-tl-head{font:600 14.5px/1.4 var(--selfp-font);color:var(--selfp-heading)}
.selfp-timeline .selfp-tl-details{font:13.5px/1.5 var(--selfp-font);color:var(--selfp-fg);margin-top:2px}
.selfp-timeline .selfp-tl-planned .selfp-tl-head,.selfp-timeline .selfp-tl-planned .selfp-tl-details{color:var(--selfp-muted)}
.selfp-timeline .selfp-tl-badge{display:inline-block;margin-top:4px;font:700 10px/1 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;padding:3px 7px;border-radius:999px;background:var(--selfp-accent);color:var(--selfp-accent-fg)}
@media (min-width:640px){
  .selfp-timeline .selfp-tl-alternate .selfp-tl-list{padding:0}
  .selfp-timeline .selfp-tl-alternate .selfp-tl-list::before{left:50%;transform:translateX(-1px)}
  .selfp-timeline .selfp-tl-alternate .selfp-tl-item{width:50%;box-sizing:border-box;padding-right:28px;flex-direction:row-reverse;text-align:right}
  .selfp-timeline .selfp-tl-alternate .selfp-tl-item:nth-child(even){margin-left:50%;padding:0 0 16px 28px;flex-direction:row;text-align:left}
  .selfp-timeline .selfp-tl-alternate .selfp-tl-dot{margin-right:-35px}
  .selfp-timeline .selfp-tl-alternate .selfp-tl-item:nth-child(even) .selfp-tl-dot{margin:4px 0 0 -35px}
}

/* ------------------------------------------------ events */
.selfp-events .selfp-ev-figure{margin:0;font-family:var(--selfp-font)}
.selfp-events .selfp-ev-caption{font:650 15px/1.3 var(--selfp-font);color:var(--selfp-heading);margin:0 0 8px}
.selfp-events .selfp-ev-month{font:700 11.5px/1 var(--selfp-font);letter-spacing:.08em;text-transform:uppercase;color:var(--selfp-muted);margin:16px 0 6px}
.selfp-events .selfp-ev-month:first-of-type{margin-top:4px}
.selfp-events .selfp-ev-list{list-style:none;margin:0;padding:0;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 2px);background:var(--selfp-panel);overflow:hidden}
.selfp-events .selfp-ev{display:flex;align-items:flex-start;gap:14px;margin:0;padding:10px 14px;border-top:1px solid var(--selfp-border)}
.selfp-events .selfp-ev:first-child{border-top:0}
.selfp-events .selfp-ev-day{flex:none;display:flex;flex-direction:column;align-items:center;width:40px;padding:4px 0;border-radius:8px;background:var(--selfp-bg);border:1px solid var(--selfp-border);line-height:1}
.selfp-events .selfp-ev-dow{font:700 9.5px/1.2 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;color:var(--selfp-accent)}
.selfp-events .selfp-ev-num{font:650 17px/1.2 var(--selfp-font);color:var(--selfp-heading);font-variant-numeric:tabular-nums}
.selfp-events .selfp-ev-body{flex:1;min-width:0;padding-top:2px}
.selfp-events .selfp-ev-title{font:600 14px/1.35 var(--selfp-font);color:var(--selfp-heading)}
.selfp-events .selfp-ev-meta{font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted);margin-top:2px}
.selfp-events .selfp-ev-tag{display:inline-block;margin-top:5px;font:700 10px/1 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;padding:3px 7px;border-radius:999px;background:color-mix(in srgb,var(--selfp-accent) 14%,transparent);color:var(--selfp-accent)}
.selfp-events .selfp-ev-today .selfp-ev-day,.selfp-events .selfp-ev-next .selfp-ev-day{background:var(--selfp-accent);border-color:var(--selfp-accent)}
.selfp-events .selfp-ev-today .selfp-ev-day *,.selfp-events .selfp-ev-next .selfp-ev-day *{color:var(--selfp-accent-fg)}
.selfp-events .selfp-ev-past{opacity:.55}
.selfp-events .selfp-ev-note,.selfp-events .selfp-ev-empty{font:12.5px/1.45 var(--selfp-font);color:var(--selfp-muted);margin:8px 0 0}
.selfp-events .selfp-ev-months{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.selfp-events .selfp-ev-grid{width:100%;border-collapse:separate;border-spacing:2px;table-layout:fixed;font:12px/1.3 var(--selfp-font);border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 2px);background:var(--selfp-panel);padding:6px;margin:0}
.selfp-events .selfp-ev-grid caption{font:650 13px/1.4 var(--selfp-font);color:var(--selfp-heading);text-align:start;padding:0 2px 6px}
.selfp-events .selfp-ev-grid th{font:700 9.5px/1 var(--selfp-font);letter-spacing:.05em;text-transform:uppercase;color:var(--selfp-muted);padding:4px 0;border:0;background:none}
.selfp-events .selfp-ev-grid td{vertical-align:top;height:44px;padding:3px;border:0;border-radius:6px;background:var(--selfp-bg);overflow:hidden}
.selfp-events .selfp-ev-grid td.selfp-ev-out{background:none}
.selfp-events .selfp-ev-grid td.selfp-ev-is-today{box-shadow:inset 0 0 0 2px var(--selfp-accent)}
.selfp-events .selfp-ev-n{display:block;font-weight:600;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-events .selfp-ev-chip{display:block;margin-top:2px;padding:1px 4px;border-radius:4px;background:color-mix(in srgb,var(--selfp-accent) 16%,transparent);color:var(--selfp-fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px}

/* ------------------------------------------------ media */
.selfp-media .selfp-media-figure{margin:0;display:flex;flex-direction:column;gap:6px}
.selfp-media video{display:block;width:100%;max-height:520px;border-radius:calc(var(--selfp-radius) + 2px);background:#000}
.selfp-media audio{display:block;width:100%}
.selfp-media .selfp-media-caption{font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}

/* ------------------------------------------------ chess */
.selfp-chess{--selfp-chess-light:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-bg));--selfp-chess-dark:color-mix(in srgb,var(--selfp-accent) 42%,var(--selfp-bg));--selfp-chess-hot:color-mix(in srgb,var(--ui-warning,#d9901a) 45%,transparent)}
.selfp-chess .selfp-chess-green{--selfp-chess-light:#eeeed2;--selfp-chess-dark:#769656;--selfp-chess-hot:rgba(246,246,105,.55)}
.selfp-chess .selfp-chess-brown{--selfp-chess-light:#f0d9b5;--selfp-chess-dark:#b58863;--selfp-chess-hot:rgba(205,210,106,.6)}
.selfp-chess .selfp-chess-blue{--selfp-chess-light:#dee3e6;--selfp-chess-dark:#8ca2ad;--selfp-chess-hot:rgba(155,199,0,.45)}
.selfp-chess .selfp-chess-figure{display:flex;flex-wrap:wrap;gap:16px 22px;align-items:flex-start;margin:0;padding:14px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);font-family:var(--selfp-font)}
.selfp-chess .selfp-chess-figure:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-chess .selfp-chess-boardbox{flex:0 1 360px;min-width:220px}
.selfp-chess .selfp-chess-board{display:block;width:100%;height:auto;border-radius:6px;overflow:hidden}
.selfp-chess .selfp-chess-light{fill:var(--selfp-chess-light)}
.selfp-chess .selfp-chess-dark{fill:var(--selfp-chess-dark)}
.selfp-chess rect.selfp-chess-last{fill:var(--selfp-chess-hot);fill-opacity:1}
.selfp-chess .selfp-chess-light.selfp-chess-last{fill:color-mix(in srgb,var(--selfp-chess-hot) 70%,var(--selfp-chess-light))}
.selfp-chess .selfp-chess-dark.selfp-chess-last{fill:color-mix(in srgb,var(--selfp-chess-hot) 70%,var(--selfp-chess-dark))}
.selfp-chess .selfp-chess-piece{font-size:35px;font-family:"Segoe UI Symbol","Noto Sans Symbols 2","Noto Sans Symbols","DejaVu Sans","Apple Symbols",serif;paint-order:stroke;stroke-linejoin:round;pointer-events:none}
.selfp-chess .selfp-chess-w{fill:#fbfbf8;stroke:#23262b;stroke-width:1.4px}
.selfp-chess .selfp-chess-b{fill:#1c1d21;stroke:#f5f5f0;stroke-width:.9px}
.selfp-chess .selfp-chess-coord{font:600 9px/1 var(--selfp-font);fill:var(--selfp-muted)}
.selfp-chess .selfp-chess-side{flex:1 1 200px;min-width:0;display:flex;flex-direction:column;gap:8px}
.selfp-chess .selfp-chess-title{font:650 15px/1.3 var(--selfp-font);color:var(--selfp-heading)}
.selfp-chess .selfp-chess-meta{font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted);margin-top:-4px}
.selfp-chess .selfp-chess-controls{display:flex;gap:4px}
.selfp-chess .selfp-chess-controls[hidden]{display:none}
.selfp-chess .selfp-chess-btn{display:grid;place-items:center;width:32px;height:28px;padding:0;border:1px solid var(--selfp-border);border-radius:7px;background:var(--selfp-bg);color:var(--selfp-fg);font:13px/1 var(--selfp-font);cursor:pointer}
.selfp-chess .selfp-chess-btn:hover:not([disabled]){border-color:var(--selfp-accent);color:var(--selfp-accent)}
.selfp-chess .selfp-chess-btn[disabled]{opacity:.4;cursor:default}
.selfp-chess .selfp-chess-btn:focus-visible,.selfp-chess .selfp-chess-move:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:1px}
.selfp-chess .selfp-chess-status{font:600 13px/1.3 var(--selfp-font);color:var(--selfp-fg);min-height:1.3em}
.selfp-chess .selfp-chess-moves{margin:0;padding:6px 8px 6px 2.6em;max-height:240px;overflow:auto;border:1px solid var(--selfp-border);border-radius:8px;background:var(--selfp-bg);font:13px/1.9 var(--selfp-mono);color:var(--selfp-muted)}
.selfp-chess .selfp-chess-pair{margin:0;padding:0}
.selfp-chess .selfp-chess-move{font:inherit;padding:1px 6px;margin-right:4px;border:0;border-radius:5px;background:none;color:var(--selfp-fg);cursor:pointer}
.selfp-chess .selfp-chess-move:hover{background:color-mix(in srgb,var(--selfp-accent) 12%,transparent)}
.selfp-chess .selfp-chess-move[aria-current=true]{background:var(--selfp-accent);color:var(--selfp-accent-fg)}
.selfp-chess .selfp-chess-comment{display:block;font:italic 12px/1.4 var(--selfp-font);color:var(--selfp-muted);padding:0 0 4px 6px}
.selfp-chess .selfp-chess-note{font:12.5px/1.4 var(--selfp-font);color:var(--selfp-warning);margin:0}
.selfp-chess .selfp-chess-result{font:700 13px/1 var(--selfp-mono);color:var(--selfp-heading)}

/* ------------------------------------------------ previews (footnotes, citations, equations) */
.selfp-peek{position:fixed;z-index:2147483000;max-width:420px;padding:9px 12px;border:1px solid var(--ui-border-strong,var(--selfp-border));border-radius:var(--selfp-radius);background:var(--ui-bg-elevated,var(--selfp-bg));color:var(--ui-fg,var(--selfp-fg));box-shadow:var(--ui-shadow,var(--selfp-shadow));font:13px/1.5 var(--selfp-font);pointer-events:auto}
.selfp-peek[hidden]{display:none}
.selfp-peek .selfp-peek-row+.selfp-peek-row{margin-top:6px;padding-top:6px;border-top:1px solid var(--selfp-border)}
.selfp-peek-equation .selfp-peek-tex{text-align:center;font-family:var(--selfp-mono);overflow-x:auto}
.selfp-peek-equation .selfp-peek-tex math{font-size:1.15em}
/* playing cards (v1.5 X16) */
.selfp-cards .selfp-cards-table{--selfp-card-w:3.2em;--selfp-card-red:#c62828;--selfp-card-black:#1d2025;--selfp-cards-bg:var(--selfp-panel);--selfp-cards-fg:var(--selfp-fg);display:flex;flex-direction:column;gap:14px;margin:0;padding:16px 18px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 6px);background:var(--selfp-cards-bg);color:var(--selfp-cards-fg);font-family:var(--selfp-font)}
.selfp-cards .selfp-cards-felt{--selfp-cards-bg:radial-gradient(ellipse at 50% 30%,#2f7a4f 0%,#1f5c3a 70%,#184a2f 100%);--selfp-cards-fg:#eef6f0;border-color:#143d27;box-shadow:inset 0 0 0 4px rgb(0 0 0 / .12),inset 0 2px 18px rgb(0 0 0 / .25)}
.selfp-cards .selfp-cards-four{--selfp-card-d:#1565c0;--selfp-card-c:#2e7d32}
.selfp-cards .selfp-cards-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px}
.selfp-cards .selfp-cards-title{font-weight:700;font-size:1.05em}
.selfp-cards .selfp-cards-pot{padding:2px 10px;border-radius:999px;font-size:.85em;font-weight:600;background:color-mix(in srgb,currentColor 14%,transparent)}
.selfp-cards .selfp-cards-steps{display:inline-flex;align-items:center;gap:6px;margin-left:auto}
.selfp-cards .selfp-cards-street{min-width:5.5em;text-align:center;font-size:.85em;font-weight:600;letter-spacing:.02em}
.selfp-cards .selfp-cards-btn{display:inline-grid;place-items:center;width:28px;height:28px;padding:0;border:1px solid color-mix(in srgb,currentColor 30%,transparent);border-radius:8px;background:color-mix(in srgb,currentColor 8%,transparent);color:inherit;font-size:11px;cursor:pointer}
.selfp-cards .selfp-cards-btn:disabled{opacity:.35;cursor:default}
.selfp-cards .selfp-cards-btn:hover:not(:disabled){background:color-mix(in srgb,currentColor 16%,transparent)}
.selfp-cards .selfp-cards-board{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 14px;padding:12px;border-radius:14px;background:color-mix(in srgb,currentColor 7%,transparent)}
.selfp-cards .selfp-cards-row{display:flex;gap:6px;flex-wrap:wrap}
.selfp-cards .selfp-cards-hands{display:grid;grid-template-columns:repeat(auto-fill,minmax(15em,1fr));gap:12px}
.selfp-cards .selfp-cards-hand{display:flex;flex-direction:column;gap:7px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,currentColor 6%,transparent);border:1px solid transparent;transition:border-color .2s,background-color .2s}
.selfp-cards .selfp-cards-hand.is-win{border-color:color-mix(in srgb,#f5c542 80%,transparent);background:color-mix(in srgb,#f5c542 16%,transparent)}
.selfp-cards .selfp-cards-hand.is-tie{border-color:color-mix(in srgb,#f5c542 50%,transparent)}
.selfp-cards .selfp-cards-hand.is-lose,.selfp-cards .selfp-cards-hand.is-bust{opacity:.62}
.selfp-cards .selfp-cards-name{font-weight:650;font-size:.92em}
.selfp-cards .selfp-cards-fan{gap:0}
.selfp-cards .selfp-cards-fan .selfp-card+.selfp-card{margin-left:calc(var(--selfp-card-w) * -.28)}
.selfp-cards .selfp-cards-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:.85em}
.selfp-cards .selfp-cards-score{font-weight:600}
.selfp-cards .selfp-cards-badge{padding:1px 8px;border-radius:999px;font-size:.8em;font-weight:700;background:#f5c542;color:#3a2a00;letter-spacing:.02em}
.selfp-cards .selfp-cards-note{opacity:.75}
.selfp-cards .selfp-cards-notes{margin:0;padding-left:1.2em;font-size:.9em;opacity:.9}
.selfp-cards .selfp-cards-bad{margin:0;font-size:.85em;color:var(--selfp-warning)}
.selfp-cards .selfp-card{position:relative;display:inline-block;flex:none;width:var(--selfp-card-w);aspect-ratio:5/7;border-radius:.34em;background:linear-gradient(160deg,#fff 0%,#f6f4ef 100%);color:var(--selfp-card-black);box-shadow:0 1px 1px rgb(0 0 0 / .18),0 3px 8px -2px rgb(0 0 0 / .28);font-family:Georgia,"Times New Roman",serif;line-height:1;user-select:none}
.selfp-cards .selfp-card-h,.selfp-cards .selfp-card-d{color:var(--selfp-card-red)}
.selfp-cards .selfp-cards-four .selfp-card-d{color:var(--selfp-card-d)}
.selfp-cards .selfp-cards-four .selfp-card-c{color:var(--selfp-card-c)}
.selfp-cards .selfp-card-corner{position:absolute;top:.22em;left:.26em;display:flex;flex-direction:column;align-items:center;font-size:.78em}
.selfp-cards .selfp-card-corner b{font-weight:700;letter-spacing:-.04em}
.selfp-cards .selfp-card-corner i{font-style:normal;font-size:.9em;margin-top:.05em}
.selfp-cards .selfp-card-corner-b{top:auto;left:auto;bottom:.22em;right:.26em;rotate:180deg}
.selfp-cards .selfp-card-pip{position:absolute;inset:0;display:grid;place-items:center;font-size:1.6em;font-weight:700}
.selfp-cards .selfp-card-back{background:repeating-linear-gradient(45deg,#b3263a 0 4px,#9a1f31 4px 8px);box-shadow:inset 0 0 0 .18em #fff,0 1px 1px rgb(0 0 0 / .18),0 3px 8px -2px rgb(0 0 0 / .28)}
.selfp-cards .selfp-card-best{translate:0 -.3em;box-shadow:0 0 0 2px #f5c542,0 6px 14px -4px rgb(0 0 0 / .4)}
.selfp-cards .selfp-card-dim{filter:saturate(.6) brightness(.9)}
.selfp-cards .selfp-cards-hidden .selfp-card-back{opacity:.55}
.selfp-cards .selfp-cards-table:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
@media (prefers-reduced-motion:no-preference){.selfp-cards .selfp-card{transition:translate .2s ease,box-shadow .2s ease}}
/* ------------------------------------------------ layout (documents side by side) */
.selfp-layout{display:block;margin:1.4em 0;padding:0;border:0;background:none;white-space:normal;font:inherit;color:inherit;overflow:visible}
.selfp-layout.selfp-layout-wide{--selfp-wide:max(100%,min(100cqw - 160px,1180px));width:var(--selfp-wide);max-width:none;margin-left:calc((100% - var(--selfp-wide)) / 2);margin-right:0}
.cm-content .selfp-layout.selfp-layout-wide{width:auto;margin-left:0}
.selfp-layout .selfp-layout-root{container-type:inline-size;font-family:var(--selfp-font)}
.selfp-layout .selfp-layout-caption{margin:0 0 .6em;font-size:.78em;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-layout .selfp-layout-grid{display:grid;align-items:stretch}
.selfp-layout .selfp-layout-cell{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:hidden}
/* A narrow cell keeps its buttons whole: icons only, the title shortened. */
.selfp-layout .selfp-layout-cell{container:selfp-cell/inline-size}
.selfp-layout .selfp-layout-head .selfp-btn{flex:none;white-space:nowrap}
@container selfp-cell (max-width:300px){.selfp-layout .selfp-layout-path{display:none}.selfp-layout .selfp-layout-title{flex:1;min-width:0}.selfp-layout .selfp-layout-head .selfp-btn{font-size:0;gap:0;padding-inline:.35em}.selfp-layout .selfp-layout-head .selfp-btn svg{font-size:initial;width:13px;height:13px}}
.selfp-layout .selfp-layout-head{display:flex;align-items:center;gap:.6em;padding:.55em .8em .55em 1em;font-size:.8em;line-height:1.3;border-bottom:1px solid var(--selfp-border)}
.selfp-layout .selfp-layout-title{font-weight:650;color:var(--selfp-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-layout .selfp-layout-path{flex:1;min-width:0;color:var(--selfp-muted);font-family:var(--font-mono,ui-monospace,monospace);font-size:.92em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-layout .selfp-layout-open,.selfp-layout .selfp-layout-edit{display:inline-flex;align-items:center;gap:.35em;height:1.9em;padding:0 .7em;font-size:.95em;opacity:.75}
.selfp-layout .selfp-layout-cell:hover :is(.selfp-layout-open,.selfp-layout-edit),.selfp-layout :is(.selfp-layout-open,.selfp-layout-edit):focus-visible{opacity:1}
.selfp-layout .selfp-layout-cell.is-editing .selfp-layout-edit{display:none}
.selfp-layout .selfp-layout-cell.is-editing .selfp-layout-body{display:flex;flex-direction:column;gap:.5em;padding:.6em}
.selfp-layout .selfp-layout-editor{flex:1;min-height:12em;width:100%;box-sizing:border-box;resize:vertical;padding:.7em .8em;border:1px solid var(--selfp-border);border-radius:var(--selfp-radius);background:var(--selfp-bg);color:var(--selfp-fg);font:.85em/1.55 var(--font-mono,ui-monospace,monospace);tab-size:2}
.selfp-layout .selfp-layout-editor:focus{outline:2px solid color-mix(in srgb,var(--selfp-accent) 55%,transparent);outline-offset:1px}
.selfp-layout .selfp-layout-editbar{display:flex;align-items:center;gap:.5em;font-size:.8em}
.selfp-layout .selfp-layout-hint{flex:1;min-width:0;color:var(--selfp-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.selfp-layout .selfp-layout-save{background:var(--selfp-accent);color:var(--selfp-accent-fg,#fff);border-color:var(--selfp-accent)}
.selfp-layout .selfp-layout-body{flex:1;min-height:0;overflow:auto;padding:.4em 1.25em 1em}
.selfp-layout .selfp-layout-doc{max-width:none;margin:0;padding:0;font-family:var(--doc-font,var(--font-prose,inherit));font-size:.94em}
.selfp-layout .selfp-layout-doc>:first-child{margin-top:.5em}
.selfp-layout .selfp-layout-doc>:last-child{margin-bottom:0}
.selfp-layout .selfp-layout-loading,.selfp-layout .selfp-layout-missing{margin:1em 0;color:var(--selfp-muted);font-size:.9em;font-family:var(--selfp-font)}
.selfp-layout .selfp-layout-note{margin:.5em 0 0;color:var(--selfp-muted);font-size:.8em}
.selfp-layout .selfp-layout-cards .selfp-layout-cell{border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-bg);box-shadow:0 1px 2px rgb(0 0 0 / .04),0 8px 24px -16px rgb(0 0 0 / .25)}
.selfp-layout .selfp-layout-cards .selfp-layout-head{background:var(--selfp-panel)}
.selfp-layout .selfp-layout-plain .selfp-layout-head{padding-left:0;border-bottom-style:dashed}
.selfp-layout .selfp-layout-plain .selfp-layout-body{padding-left:0;padding-right:0}
.selfp-layout .selfp-layout-split .selfp-layout-grid{border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);overflow:hidden;background:var(--selfp-bg)}
.selfp-layout .selfp-layout-split .selfp-layout-cell{box-shadow:-1px 0 0 var(--selfp-border),0 -1px 0 var(--selfp-border)}
.selfp-layout .selfp-layout-split .selfp-layout-head{background:var(--selfp-panel)}
.selfp-layout .selfp-layout-cell-missing{opacity:.75;border-style:dashed}
@container (max-width:460px){
  .selfp-layout .selfp-layout-grid{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:none!important;grid-template-rows:none!important;height:auto!important}
  .selfp-layout .selfp-layout-cell{grid-area:auto!important;max-height:70vh}
}
@media print{.selfp-layout :is(.selfp-layout-open,.selfp-layout-edit){display:none}.selfp-layout .selfp-layout-body{overflow:visible}.selfp-layout .selfp-layout-grid{height:auto!important}}
/* ------------------------------------------------ style (a document's own CSS) */
.selfp-style{display:flex;align-items:center;gap:.6em;margin:.8em 0;padding:.35em .5em .35em .7em;border:1px dashed var(--selfp-border);border-radius:var(--selfp-radius);background:none;white-space:normal;font:.8em/1.3 var(--selfp-font);color:var(--selfp-muted);overflow:visible}
.selfp-style .selfp-style-label{display:inline-flex;align-items:center;gap:.45em;flex:1;min-width:0}
.selfp-style .selfp-style-dropped{color:var(--ui-warning,#b7791f)}
.selfp-style .selfp-style-edit{height:1.9em;padding:0 .7em;font-size:.95em}
@media print{.selfp-style{display:none}}
/* ------------------------------------------------ flashcards */
.selfp-flashcards{display:block;margin:1.2em 0;padding:0;border:0;background:none;white-space:normal;font:inherit;color:inherit}
.selfp-flashcards .selfp-fc-root{display:flex;flex-direction:column;gap:10px;max-width:34em;font-family:var(--selfp-font)}
.selfp-flashcards .selfp-fc-head{display:flex;justify-content:space-between;font-size:.85em}
.selfp-flashcards .selfp-fc-title{font-weight:650}
.selfp-flashcards .selfp-fc-count{color:var(--selfp-muted)}
.selfp-flashcards .selfp-fc-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:9em;padding:22px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 8px);background:var(--selfp-panel);color:var(--selfp-fg);font:inherit;cursor:pointer;box-shadow:0 10px 28px -18px rgb(0 0 0 / .45);transition:transform .25s,background .2s}
.selfp-flashcards .selfp-fc-card:hover{transform:translateY(-2px)}
.selfp-flashcards .selfp-fc-card.is-flipped{background:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-panel));border-color:color-mix(in srgb,var(--selfp-accent) 40%,var(--selfp-border))}
.selfp-flashcards .selfp-fc-face{font-size:1.5em;font-weight:600;text-align:center;font-family:var(--doc-font,inherit)}
.selfp-flashcards .selfp-fc-hint{font-size:.8em;color:var(--selfp-muted)}
.selfp-flashcards .selfp-fc-bar{display:flex;gap:8px;justify-content:flex-end}
.selfp-flashcards .selfp-fc-shuffle{margin-right:auto}
.selfp-flashcards .selfp-fc-got{background:var(--selfp-accent);color:var(--selfp-accent-fg,#fff);border-color:var(--selfp-accent)}
.selfp-flashcards .selfp-fc-bar{flex-wrap:wrap}
.selfp-flashcards .is-review .selfp-fc-mode{margin-right:auto}
.selfp-flashcards .selfp-fc-card[aria-disabled=true]{cursor:default}
.selfp-flashcards .selfp-fc-grade{display:inline-flex;flex-direction:column;align-items:center;gap:3px;min-width:4.6em;padding:6px 10px;border-radius:var(--selfp-radius)}
.selfp-flashcards .selfp-fc-grade-next{font-weight:500;font-size:.85em;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-flashcards .selfp-fc-grade.is-again{border-color:color-mix(in srgb,var(--selfp-danger) 45%,var(--selfp-border))}
.selfp-flashcards .selfp-fc-grade.is-good{border-color:var(--selfp-accent)}
.selfp-flashcards .selfp-fc-grade.is-easy{border-color:color-mix(in srgb,var(--selfp-accent) 55%,var(--selfp-border))}
.selfp-flashcards .selfp-fc-grade:focus-visible,.selfp-flashcards .selfp-fc-card:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.selfp-flashcards .selfp-fc-card{transition:none}}
/* ------------------------------------------------ timer */
.selfp-timer{display:block;margin:1.2em 0;padding:0;border:0;background:none;white-space:normal;font:inherit;color:inherit}
.selfp-timer .selfp-timer-root{display:flex;flex-direction:column;gap:10px;max-width:30em;padding:16px 18px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 8px);background:var(--selfp-panel);font-family:var(--selfp-font);outline:none}
.selfp-timer .selfp-timer-root:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--selfp-accent) 55%,transparent)}
.selfp-timer .selfp-timer-head{display:flex;justify-content:space-between;font-size:.85em}
.selfp-timer .selfp-timer-title{font-weight:650}
.selfp-timer .selfp-timer-count{color:var(--selfp-muted)}
.selfp-timer .selfp-timer-face{display:flex;flex-direction:column;align-items:center;gap:6px;padding:6px 0 2px}
.selfp-timer .selfp-timer-phase{font-size:1em;font-weight:600;color:var(--selfp-muted)}
.selfp-timer .selfp-timer-time{font-size:3.2em;font-weight:650;line-height:1;font-variant-numeric:tabular-nums;letter-spacing:.02em;color:var(--selfp-fg)}
.selfp-timer .is-running .selfp-timer-phase{color:var(--selfp-accent)}
.selfp-timer .selfp-timer-bar{width:100%;height:6px;margin-top:6px;border-radius:99px;background:color-mix(in srgb,var(--selfp-fg) 10%,transparent);overflow:hidden}
.selfp-timer .selfp-timer-fill{height:100%;width:0;border-radius:inherit;background:var(--selfp-accent);transition:width .25s linear}
.selfp-timer .selfp-timer-bar-buttons{display:flex;gap:8px;justify-content:flex-end}
.selfp-timer .selfp-timer-start{min-width:6.5em;background:var(--selfp-accent);color:var(--selfp-accent-fg,#fff);border-color:var(--selfp-accent)}
.selfp-timer .selfp-timer-steps{display:flex;flex-wrap:wrap;gap:5px;margin:0;padding:0;list-style:none;font-size:.75em}
.selfp-timer .selfp-timer-step{padding:2px 8px;border:1px solid var(--selfp-border);border-radius:99px;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-timer .selfp-timer-step.is-past{opacity:.5;text-decoration:line-through}
.selfp-timer .selfp-timer-step.is-now{border-color:var(--selfp-accent);color:var(--selfp-fg);background:color-mix(in srgb,var(--selfp-accent) 12%,transparent)}
.selfp-timer .selfp-timer-note{margin:0;font-size:.8em;color:var(--selfp-muted)}
.selfp-timer .is-flash{animation:selfp-timer-flash 1.2s ease}
@keyframes selfp-timer-flash{0%,40%{background:color-mix(in srgb,var(--selfp-accent) 22%,var(--selfp-panel))}100%{background:var(--selfp-panel)}}
@media (prefers-reduced-motion:reduce){.selfp-timer .is-flash{animation:none}.selfp-timer .selfp-timer-fill{transition:none}}
/* ------------------------------------------------ lint (a style check) */
.selfp-lint{display:block;margin:1.2em 0;padding:0;border:0;background:none;white-space:normal;font:inherit;color:inherit}
.selfp-lint .selfp-lint-card{max-width:34em;padding:12px 14px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 6px);background:var(--selfp-panel);font:13px/1.45 var(--selfp-font)}
.selfp-lint .selfp-lint-head{display:flex;justify-content:space-between;gap:1em;margin-bottom:6px}
.selfp-lint .selfp-lint-title{font-weight:650}
.selfp-lint .selfp-lint-total{color:var(--selfp-muted)}
.selfp-lint .selfp-lint-list{margin:0;padding:0;list-style:none;display:grid;gap:2px}
.selfp-lint .selfp-lint-item{display:flex;align-items:center;justify-content:space-between;gap:8px}
.selfp-lint .selfp-lint-label{display:inline-flex;align-items:center;gap:7px;cursor:pointer}
.selfp-lint .selfp-lint-swatch{display:inline-block;min-width:1.8em;text-align:center;font-weight:600}
.selfp-lint .selfp-lint-count{min-width:2.4em;padding:1px 8px;border:1px solid var(--selfp-border);border-radius:99px;background:var(--selfp-bg);color:var(--selfp-fg);font:600 12px/1.4 var(--selfp-font);font-variant-numeric:tabular-nums;cursor:pointer}
.selfp-lint .selfp-lint-count:disabled{opacity:.5;cursor:default}
.selfp-lint .selfp-lint-note{margin:6px 0 0;color:var(--selfp-muted);font-size:12px}
.selfp-lint-hit.selfp-lint-underline,.selfp-lint-swatch.selfp-lint-underline{text-decoration:underline wavy var(--lint);text-decoration-thickness:1.5px;text-underline-offset:3px;text-decoration-skip-ink:none}
.selfp-lint-hit.selfp-lint-highlight,.selfp-lint-swatch.selfp-lint-highlight{background:color-mix(in srgb,var(--lint) 22%,transparent);border-radius:3px;box-shadow:0 0 0 1px color-mix(in srgb,var(--lint) 30%,transparent)}
.selfp-lint-hit.selfp-lint-colour,.selfp-lint-swatch.selfp-lint-colour{color:var(--lint);font-weight:650}
[data-lint-long]{box-shadow:-3px 0 0 color-mix(in srgb,var(--lint) 70%,transparent);background:color-mix(in srgb,var(--lint) 7%,transparent)}
.selfp-lint-flash{animation:selfp-lint-flash 1.2s ease}
@keyframes selfp-lint-flash{0%,35%{outline:3px solid var(--lint);outline-offset:2px}100%{outline:3px solid transparent;outline-offset:2px}}
@media print{.selfp-lint-hit{background:none!important;text-decoration:none!important;color:inherit!important;box-shadow:none!important}[data-lint-long]{box-shadow:none!important;background:none!important}}
/* ------------------------------------------------ mindmap */
.selfp-mindmap .selfp-mm-canvas{justify-content:flex-start;padding:18px 20px}
.selfp-mindmap .selfp-mm-svg{display:block;overflow:visible;font-family:var(--selfp-font)}
.selfp-mindmap .selfp-mm-b1{--selfp-mm:var(--selfp-accent)}
.selfp-mindmap .selfp-mm-b2{--selfp-mm:var(--ui-success,#2e9d5b)}
.selfp-mindmap .selfp-mm-b3{--selfp-mm:var(--ui-warning,#d9901a)}
.selfp-mindmap .selfp-mm-b4{--selfp-mm:var(--syn-directive,#8e5cc2)}
.selfp-mindmap .selfp-mm-b5{--selfp-mm:var(--syn-style,#1f8a9e)}
.selfp-mindmap .selfp-mm-b6{--selfp-mm:var(--ui-danger,#d64545)}
.selfp-mindmap .selfp-mm-edge{fill:none;stroke:color-mix(in srgb,var(--selfp-mm) 55%,var(--selfp-border));stroke-width:1.6}
.selfp-mindmap .selfp-mm-node{cursor:default;outline:none}
.selfp-mindmap .selfp-mm-node[role=button]{cursor:pointer}
.selfp-mindmap .selfp-mm-box{fill:color-mix(in srgb,var(--selfp-mm) 9%,var(--selfp-bg));stroke:color-mix(in srgb,var(--selfp-mm) 45%,var(--selfp-border));stroke-width:1}
.selfp-mindmap .selfp-mm-label{fill:var(--selfp-fg);font-size:12.5px}
.selfp-mindmap .selfp-mm-d0 .selfp-mm-box{fill:var(--selfp-accent);stroke:none}
.selfp-mindmap .selfp-mm-d0 .selfp-mm-label{fill:var(--selfp-accent-fg);font-size:14px;font-weight:650}
.selfp-mindmap .selfp-mm-d1 .selfp-mm-label{font-weight:600}
.selfp-mindmap .selfp-mm-d2 .selfp-mm-box{fill:var(--selfp-bg)}
.selfp-mindmap .selfp-mm-node[role=button]:hover .selfp-mm-box{stroke:var(--selfp-mm);stroke-width:1.5}
.selfp-mindmap .selfp-mm-node:focus-visible .selfp-mm-box{stroke:var(--selfp-accent);stroke-width:2.5}
.selfp-mindmap .selfp-mm-d0:focus-visible .selfp-mm-box{stroke:var(--selfp-fg)}
.selfp-mindmap .selfp-mm-badge{fill:var(--selfp-mm);stroke:var(--selfp-bg);stroke-width:1.5}
.selfp-mindmap .selfp-mm-d0 .selfp-mm-badge{fill:var(--selfp-fg)}
.selfp-mindmap .selfp-mm-badge-n{fill:var(--selfp-bg);font-size:9.5px;font-weight:700}
@media (prefers-reduced-motion:no-preference){.selfp-mindmap .selfp-mm-node{animation:selfp-mm-in .18s ease-out}}
@keyframes selfp-mm-in{from{opacity:.4}to{opacity:1}}
/* ------------------------------------------------ flow */
.selfp-flow .selfp-fl-svg{display:block;font-family:var(--selfp-font);--selfp-fl:var(--selfp-fg)}
.selfp-flow .selfp-fl-node{outline:none;--fl-fill:color-mix(in srgb,var(--selfp-fg) 3%,var(--selfp-bg));--fl-stroke:color-mix(in srgb,var(--selfp-accent) 55%,var(--selfp-border));--fl-head:color-mix(in srgb,var(--selfp-accent) 12%,var(--selfp-bg))}
.selfp-flow .is-plain .selfp-fl-node{--fl-fill:color-mix(in srgb,var(--selfp-fg) 5%,var(--selfp-bg));--fl-stroke:color-mix(in srgb,var(--selfp-fg) 50%,var(--selfp-bg));--fl-head:color-mix(in srgb,var(--selfp-fg) 9%,var(--selfp-bg))}
.selfp-flow .selfp-fl-accent{--selfp-fl:var(--selfp-accent)}
.selfp-flow .selfp-fl-green{--selfp-fl:var(--ui-success,#2e9d5b)}
.selfp-flow .selfp-fl-orange{--selfp-fl:var(--ui-warning,#d9901a)}
.selfp-flow .selfp-fl-yellow{--selfp-fl:color-mix(in srgb,var(--ui-warning,#d9901a) 45%,#e6c229)}
.selfp-flow .selfp-fl-purple{--selfp-fl:var(--syn-directive,#8e5cc2)}
.selfp-flow .selfp-fl-teal{--selfp-fl:var(--syn-style,#1f8a9e)}
.selfp-flow .selfp-fl-red{--selfp-fl:var(--ui-danger,#d64545)}
.selfp-flow .selfp-fl-grey{--selfp-fl:var(--selfp-muted)}
.selfp-flow .selfp-fl-node.is-tinted{--fl-fill:color-mix(in srgb,var(--selfp-fl) 14%,var(--selfp-bg));--fl-stroke:color-mix(in srgb,var(--selfp-fl) 68%,var(--selfp-bg));--fl-head:color-mix(in srgb,var(--selfp-fl) 26%,var(--selfp-bg))}
.selfp-flow .selfp-fl-node.is-record{cursor:pointer}
.selfp-flow .selfp-fl-node.is-picked .selfp-fl-body{stroke:var(--selfp-fg);stroke-width:2.6}
.selfp-flow .selfp-fl-node.is-related .selfp-fl-body{stroke:var(--selfp-fg);stroke-width:1.8;stroke-dasharray:5 3}
.selfp-flow .selfp-fl-record{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:8px 0 0;padding:8px 10px;border:1px solid var(--selfp-border);border-radius:var(--selfp-radius);background:var(--selfp-panel);font:13px/1.3 var(--selfp-font)}
.selfp-flow .selfp-fl-record[hidden]{display:none}
.selfp-flow .selfp-fl-record-title{font-weight:600;min-width:0;overflow-wrap:anywhere}
.selfp-flow .selfp-fl-record-none{color:var(--selfp-muted)}
.selfp-flow .selfp-fl-record-count{color:var(--selfp-muted)}
.selfp-flow .selfp-fl-record-note{flex:1 0 100%;color:var(--selfp-muted);font-size:12px}
.selfp-flow .selfp-fl-record-seg{display:inline-flex;flex-wrap:wrap;border:1px solid var(--selfp-border);border-radius:7px;overflow:hidden}
.selfp-flow .selfp-fl-record-btn{display:inline-flex;align-items:center;gap:6px;margin:0;padding:4px 10px;border:0;border-left:1px solid var(--selfp-border);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}
.selfp-flow .selfp-fl-record-btn:first-child{border-left:0}
.selfp-flow .selfp-fl-record-btn i{width:8px;height:8px;border-radius:50%;background:var(--tone,var(--selfp-muted))}
.selfp-flow .selfp-fl-record-btn:hover:not([disabled]){background:color-mix(in srgb,var(--selfp-fg) 6%,transparent)}
.selfp-flow .selfp-fl-record-btn[aria-pressed="true"]{background:color-mix(in srgb,var(--tone,var(--selfp-fg)) 14%,var(--selfp-bg));font-weight:600}
.selfp-flow .selfp-fl-record-btn:focus-visible,.selfp-flow .selfp-fl-record-open:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:-2px}
.selfp-flow .selfp-fl-record-open{margin-left:auto;padding:4px 10px;border:1px solid var(--selfp-border);border-radius:7px;background:var(--selfp-bg);color:inherit;font:inherit;font-size:12px;cursor:pointer}
.selfp-flow .selfp-fl-record-open:hover{background:color-mix(in srgb,var(--selfp-fg) 6%,var(--selfp-bg))}
.selfp-flow .selfp-fl-gbox{fill:color-mix(in srgb,var(--selfp-fl) 5%,transparent);stroke:color-mix(in srgb,var(--selfp-fl) 42%,var(--selfp-border));stroke-width:1.2;stroke-dasharray:6 4}
.selfp-flow .is-lane .selfp-fl-gbox{fill:color-mix(in srgb,var(--selfp-fl) 6%,transparent);stroke-dasharray:none}
.selfp-flow .selfp-fl-glabel{fill:color-mix(in srgb,var(--selfp-fl) 78%,var(--selfp-fg));font-size:12px;font-weight:650;letter-spacing:.02em}
.selfp-flow .selfp-fl-body{fill:var(--fl-fill);stroke:var(--fl-stroke);stroke-width:1.4;stroke-linejoin:round}
.selfp-flow .selfp-fl-body.is-hollow{fill:none}
.selfp-flow .selfp-fl-detail,.selfp-flow .selfp-fl-rule{fill:none;stroke:var(--fl-stroke);stroke-width:1.4;stroke-linecap:round}
.selfp-flow .selfp-fl-rule{stroke-width:1;opacity:.35}
.selfp-flow .selfp-fl-head{fill:var(--fl-head)}
.selfp-flow .selfp-fl-label{fill:var(--selfp-fg);font-size:13px}
.selfp-flow .selfp-fl-label.is-bold{font-weight:650}
.selfp-flow .selfp-fl-label.is-muted{fill:var(--selfp-muted);font-size:11px}
.selfp-flow .selfp-fl-label.is-small{font-size:12px}
.selfp-flow .selfp-fl-link{color:color-mix(in srgb,var(--selfp-fg) 68%,var(--selfp-bg))}
.selfp-flow .selfp-fl-link.is-tinted{color:color-mix(in srgb,var(--selfp-fl) 85%,var(--selfp-bg))}
.selfp-flow .selfp-fl-line{fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.selfp-flow .is-heavy .selfp-fl-line{stroke-width:2.8}
.selfp-flow .is-dashed .selfp-fl-line{stroke-dasharray:7 5}
.selfp-flow .is-dotted .selfp-fl-line{stroke-dasharray:1.5 4.5}
.selfp-flow .selfp-fl-arrow{stroke:currentColor;stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round}
.selfp-flow .selfp-fl-arrow.is-fill{fill:currentColor;stroke-width:1}
.selfp-flow .selfp-fl-arrow.is-stroke{fill:none}
.selfp-flow .selfp-fl-arrow.is-hollow{fill:var(--selfp-bg)}
.selfp-flow .selfp-fl-link-label rect{fill:var(--selfp-bg);stroke:var(--selfp-border);stroke-width:1}
.selfp-flow .selfp-fl-link-label.is-tinted rect{stroke:color-mix(in srgb,var(--selfp-fl) 45%,var(--selfp-border))}
.selfp-flow .has-hot .selfp-fl-link:not(.is-hot),.selfp-flow .has-hot .selfp-fl-link-label:not(.is-hot),.selfp-flow .has-hot .selfp-fl-node:not(.is-hot){opacity:.35}
.selfp-flow .selfp-fl-link.is-hot{color:var(--selfp-accent)}
.selfp-flow .selfp-fl-link.is-hot .selfp-fl-line{stroke-width:2.4}
.selfp-flow .selfp-fl-node.is-hot .selfp-fl-body{stroke:var(--selfp-accent)}
.selfp-flow .selfp-fl-node:focus-visible .selfp-fl-body{stroke:var(--selfp-accent);stroke-width:2.5}
.selfp-flow .selfp-fl-actor:focus-visible .selfp-fl-label,.selfp-flow .selfp-fl-text:focus-visible .selfp-fl-label{text-decoration:underline}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fl-link,.selfp-flow .selfp-fl-node,.selfp-flow .selfp-fl-link-label{transition:opacity .15s}}
.selfp-flow .selfp-fl-run{fill:none;stroke:var(--fl-run,var(--selfp-accent));stroke-width:3.4;stroke-linecap:round;stroke-dasharray:.1 11.9;pointer-events:none}
.selfp-flow .selfp-fl-link.is-tinted{--fl-run:var(--selfp-fl)}
.selfp-flow .is-heavy .selfp-fl-run{stroke-width:4.6}
.selfp-flow .is-moving .selfp-fl-line{opacity:.6}
@keyframes selfp-fl-run{to{stroke-dashoffset:-24}}
@media screen and (prefers-reduced-motion:no-preference){.selfp-flow .is-moving .selfp-fl-run{animation:selfp-fl-run .8s linear infinite}.selfp-flow .is-moving.is-slow .selfp-fl-run{animation-duration:1.8s}.selfp-flow .is-moving.is-fast .selfp-fl-run{animation-duration:.4s}.selfp-flow .is-moving.is-back .selfp-fl-run{animation-direction:reverse}}
.selfp-flow .selfp-fl-link.is-wire:not(.is-tinted):not(.is-hot){color:color-mix(in srgb,var(--selfp-fg) 80%,var(--selfp-bg))}
.selfp-flow .selfp-fl-part{--fl-sym:color-mix(in srgb,var(--selfp-fg) 80%,var(--selfp-bg))}
.selfp-flow .selfp-fl-part.is-tinted{--fl-sym:color-mix(in srgb,var(--selfp-fl) 88%,var(--selfp-fg))}
.selfp-flow .selfp-fl-sym{fill:none;stroke:var(--fl-sym);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.selfp-flow .selfp-fl-sym.is-body{fill:var(--selfp-bg)}
.selfp-flow .selfp-fl-sym.is-solid{fill:var(--fl-sym)}
.selfp-flow .selfp-fl-sym.is-plate{stroke-width:2.4;stroke-linecap:butt}
.selfp-flow .selfp-fl-sym.is-thick{stroke-width:5;stroke-linecap:butt}
.selfp-flow .selfp-fl-sym.is-glow{stroke:none;fill:none}
.selfp-flow .selfp-fl-sym-text{fill:var(--fl-sym);font-size:14px;font-weight:650}
.selfp-flow .selfp-fl-lamp.is-lit .is-glow{fill:color-mix(in srgb,var(--ui-warning,#d9901a) 30%,color-mix(in srgb,#ffd84a 45%,transparent))}
.selfp-flow .selfp-fl-lamp.is-lit .is-body{fill:color-mix(in srgb,var(--ui-warning,#d9901a) 35%,#ffd84a)}
.selfp-flow .selfp-fl-led.is-lit .is-glow{fill:color-mix(in srgb,var(--ui-danger,#d64545) 26%,transparent)}
.selfp-flow .selfp-fl-led.is-lit .is-body{fill:color-mix(in srgb,var(--ui-danger,#d64545) 75%,var(--selfp-bg))}
.selfp-flow .selfp-fl-led.is-lit.is-tinted .is-glow{fill:color-mix(in srgb,var(--selfp-fl) 26%,transparent)}
.selfp-flow .selfp-fl-led.is-lit.is-tinted .is-body{fill:color-mix(in srgb,var(--selfp-fl) 75%,var(--selfp-bg))}
.selfp-flow .selfp-fl-motor.is-lit .is-body{fill:color-mix(in srgb,var(--selfp-accent) 16%,var(--selfp-bg))}
.selfp-flow .selfp-fl-part.is-hot .selfp-fl-sym,.selfp-flow .selfp-fl-part:focus-visible .selfp-fl-sym{stroke:var(--selfp-accent)}
.selfp-flow .selfp-fl-part:focus-visible .selfp-fl-label{text-decoration:underline}
.selfp-flow .selfp-fl-svg.is-stepping .selfp-fl-node.is-now .selfp-fl-body{stroke:var(--selfp-accent);stroke-width:2.2}
.selfp-flow .selfp-fl-svg.is-stepping .selfp-fl-part.is-now .selfp-fl-sym{stroke:var(--selfp-accent)}
.selfp-flow .selfp-fl-svg.is-stepping .selfp-fl-link.is-now{color:var(--selfp-accent)}
.selfp-flow .selfp-fl-svg.is-stepping .is-later{opacity:0;visibility:hidden;pointer-events:none}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fl-svg.is-stepping [data-step]{transition:opacity .35s ease,visibility .35s}}
.selfp-flow .selfp-fl-steps{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px;margin-top:8px;padding:8px 12px 8px 8px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);font:13px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-flow .selfp-fl-step-buttons{display:flex;gap:4px;flex:none}
.selfp-flow .selfp-fl-step-btn{display:inline-grid;place-items:center;width:30px;height:30px;padding:0;border:1px solid var(--selfp-border);border-radius:999px;background:var(--selfp-bg);color:var(--selfp-fg);cursor:pointer}
.selfp-flow .selfp-fl-step-btn:hover:not([disabled]){background:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-bg));border-color:color-mix(in srgb,var(--selfp-accent) 45%,var(--selfp-border))}
.selfp-flow .selfp-fl-step-btn[disabled]{opacity:.4;cursor:default}
.selfp-flow .selfp-fl-step-btn.is-play,.selfp-flow .selfp-fl-step-btn.is-play:hover{background:var(--selfp-accent);border-color:transparent;color:var(--selfp-accent-fg)}
.selfp-flow .selfp-fl-step-btn .selfp-icon{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.selfp-flow .selfp-fl-step-btn .is-fill{fill:currentColor;stroke-width:1.5}
.selfp-flow .selfp-fl-step-btn:focus-visible,.selfp-flow .selfp-fl-step-pip:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-flow .selfp-fl-step-text{flex:1 1 12em;min-width:0;display:flex;flex-direction:column;gap:1px}
.selfp-flow .selfp-fl-step-count{font-size:11px;font-weight:650;letter-spacing:.04em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-flow .selfp-fl-step-caption{font-weight:550;color:var(--selfp-heading)}
.selfp-flow .selfp-fl-step-caption:empty{display:none}
.selfp-flow .selfp-fl-step-pips{display:flex;flex-wrap:wrap;gap:5px;flex:none;max-width:100%}
.selfp-flow .selfp-fl-step-pip{width:8px;height:8px;padding:0;border:0;border-radius:999px;background:color-mix(in srgb,var(--selfp-fg) 18%,transparent);cursor:pointer}
.selfp-flow .selfp-fl-step-pip.is-done{background:color-mix(in srgb,var(--selfp-accent) 45%,transparent)}
.selfp-flow .selfp-fl-step-pip.is-on{width:20px;background:var(--selfp-accent)}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fl-step-btn{transition:background .15s,border-color .15s}.selfp-flow .selfp-fl-step-pip{transition:width .2s,background .2s}}
@media print{.selfp-flow .selfp-fl-svg.is-stepping .is-later{opacity:1;visibility:visible}.selfp-flow .selfp-fl-steps{display:none}}
.selfp-flow .is-stopped .selfp-fl-run{display:none}
.selfp-flow .selfp-fl-part.is-control{cursor:pointer}
.selfp-flow .selfp-fl-part.is-control:hover .selfp-fl-sym{stroke:var(--selfp-accent)}
.selfp-flow .selfp-fl-part.is-control:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:3px;border-radius:4px}
.selfp-flow .selfp-fl-part.is-control.is-closed .selfp-fl-sym{stroke:color-mix(in srgb,var(--selfp-accent) 70%,var(--fl-sym))}
.selfp-flow .selfp-fl-node.is-start .selfp-fl-body{stroke-width:2.4}
.selfp-flow .is-machine .selfp-fl-node.is-current{--fl-fill:color-mix(in srgb,var(--selfp-accent) 22%,var(--selfp-bg));--fl-stroke:var(--selfp-accent)}
.selfp-flow .is-machine .selfp-fl-node.is-current .selfp-fl-body{stroke-width:2.6}
.selfp-flow .is-machine .selfp-fl-node.is-current .selfp-fl-label{font-weight:650}
.selfp-flow .is-machine .selfp-fl-link.is-option{color:var(--selfp-accent);cursor:pointer}
.selfp-flow .is-machine .selfp-fl-link.is-option .selfp-fl-line{stroke-width:2.6}
.selfp-flow .is-machine .selfp-fl-link-label.is-option{cursor:pointer}
.selfp-flow .is-machine .selfp-fl-link-label.is-option rect{stroke:var(--selfp-accent);fill:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-bg))}
.selfp-flow .selfp-fl-fire{fill:none;stroke:var(--selfp-accent);stroke-width:4;stroke-linecap:round;stroke-dasharray:1 1;pointer-events:none}
@keyframes selfp-fl-fire{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes selfp-fl-fire-back{from{stroke-dashoffset:-1}to{stroke-dashoffset:0}}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fl-fire{animation:selfp-fl-fire .45s ease-in-out both}.selfp-flow .selfp-fl-fire.is-back{animation-name:selfp-fl-fire-back}.selfp-flow .is-machine .selfp-fl-node{transition:opacity .15s,fill .2s}}
.selfp-flow .selfp-fl-machine{display:flex;flex-direction:column;gap:8px;margin-top:8px;padding:10px 12px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);font:13px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-flow .selfp-fl-m-head{display:flex;align-items:center;gap:10px}
.selfp-flow .selfp-fl-m-now{flex:1;min-width:0}
.selfp-flow .selfp-fl-m-key{font-size:11px;font-weight:650;letter-spacing:.04em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-flow .selfp-fl-m-state{font-weight:650;color:var(--selfp-heading)}
.selfp-flow .selfp-fl-m-events{display:flex;flex-wrap:wrap;gap:6px}
.selfp-flow .selfp-fl-m-event,.selfp-flow .selfp-fl-m-reset{font:600 12.5px/1 var(--selfp-font);padding:7px 12px;border-radius:999px;border:1px solid var(--selfp-border);background:var(--selfp-bg);color:var(--selfp-fg);cursor:pointer}
.selfp-flow .selfp-fl-m-event{background:var(--selfp-accent);border-color:transparent;color:var(--selfp-accent-fg)}
.selfp-flow .selfp-fl-m-event:hover:not([disabled]){filter:brightness(1.08)}
.selfp-flow .selfp-fl-m-reset:hover:not([disabled]){border-color:color-mix(in srgb,var(--selfp-accent) 45%,var(--selfp-border))}
.selfp-flow .selfp-fl-m-event[disabled],.selfp-flow .selfp-fl-m-reset[disabled]{opacity:.5;cursor:default}
.selfp-flow .selfp-fl-m-event:focus-visible,.selfp-flow .selfp-fl-m-reset:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-flow .selfp-fl-m-end{color:var(--selfp-muted);font-style:italic}
.selfp-flow .selfp-fl-m-trail{font-size:12px;color:var(--selfp-muted);overflow-wrap:anywhere}
@media print{.selfp-flow .selfp-fl-machine{display:none}}
/* A path shown (flow-path.ts): its boxes and links in its colour, the rest dimmed, one packet travelling it. */
.selfp-flow .selfp-fl-svg,.selfp-flow .selfp-fl-path-btn{--fl-path:var(--selfp-accent)}
.selfp-flow .is-path-green{--fl-path:var(--ui-success,#2e9d5b)}
.selfp-flow .is-path-orange{--fl-path:var(--ui-warning,#d9901a)}
.selfp-flow .is-path-yellow{--fl-path:color-mix(in srgb,var(--ui-warning,#d9901a) 45%,#e6c229)}
.selfp-flow .is-path-purple{--fl-path:var(--syn-directive,#8e5cc2)}
.selfp-flow .is-path-teal{--fl-path:var(--syn-style,#1f8a9e)}
.selfp-flow .is-path-red{--fl-path:var(--ui-danger,#d64545)}
.selfp-flow .is-path-grey{--fl-path:var(--selfp-muted)}
.selfp-flow .selfp-fl-node,.selfp-flow .selfp-fl-link,.selfp-flow .selfp-fl-link-label,.selfp-flow .selfp-fl-group{transition:opacity .22s ease}
.selfp-flow .has-path .selfp-fl-node:not(.is-on-path),.selfp-flow .has-path .selfp-fl-link:not(.is-on-path),.selfp-flow .has-path .selfp-fl-link-label:not(.is-on-path){opacity:.26}
.selfp-flow .has-path .selfp-fl-group:not(.is-on-path){opacity:.5}
.selfp-flow .has-path .selfp-fl-node.is-on-path{--fl-fill:color-mix(in srgb,var(--fl-path) 13%,var(--selfp-bg));--fl-stroke:color-mix(in srgb,var(--fl-path) 78%,var(--selfp-bg));color:color-mix(in srgb,var(--fl-path) 70%,var(--selfp-fg))}
.selfp-flow .has-path .selfp-fl-node.is-path-now{--fl-fill:color-mix(in srgb,var(--fl-path) 38%,var(--selfp-bg))}
.selfp-flow .has-path .selfp-fl-link.is-on-path{color:var(--fl-path)}
.selfp-flow .has-path .selfp-fl-link.is-on-path .selfp-fl-line{stroke-width:2.6}
.selfp-flow .selfp-fl-packet{fill:var(--fl-path);stroke:var(--selfp-bg);stroke-width:2.5;pointer-events:none;filter:drop-shadow(0 0 5px color-mix(in srgb,var(--fl-path) 70%,transparent))}
.selfp-flow .selfp-fl-paths{display:flex;align-items:center;flex-wrap:wrap;gap:6px 8px;margin-top:8px;padding:8px 12px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel);font:13px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-flow .selfp-fl-paths-label{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--selfp-muted);margin-right:2px}
.selfp-flow .selfp-fl-path-btn{display:inline-flex;align-items:center;gap:7px;padding:4px 11px 4px 9px;border:1px solid var(--selfp-border);border-radius:999px;background:var(--selfp-bg);color:var(--selfp-fg);font:inherit;cursor:pointer}
.selfp-flow .selfp-fl-path-btn:hover{border-color:color-mix(in srgb,var(--fl-path) 55%,var(--selfp-border))}
.selfp-flow .selfp-fl-path-btn[aria-pressed="true"]{background:color-mix(in srgb,var(--fl-path) 14%,var(--selfp-bg));border-color:color-mix(in srgb,var(--fl-path) 70%,var(--selfp-bg));font-weight:600}
.selfp-flow .selfp-fl-path-btn:focus-visible{outline:2px solid var(--fl-path);outline-offset:2px}
.selfp-flow .selfp-fl-path-dot{width:9px;height:9px;border-radius:50%;background:var(--fl-path);flex:none}
@media print{.selfp-flow .selfp-fl-paths,.selfp-flow .selfp-fl-packet{display:none}}
/* A shape of the writer's own (type … draw=) and what moves (motion=): the drawing turns, beats, blinks or floats; its text stays still. */
.selfp-flow .selfp-fl-own{overflow:visible}
.selfp-flow .selfp-fl-icon{fill:currentColor;stroke:none}
.selfp-flow .selfp-fl-node.is-moving .selfp-fl-drawn{transform-box:fill-box;transform-origin:center}
.selfp-flow .selfp-fl-node.is-motion-spin .selfp-fl-drawn{animation:selfp-fl-spin 2.6s linear infinite}
.selfp-flow .selfp-fl-node.is-motion-pulse .selfp-fl-drawn{animation:selfp-fl-pulse 1.5s ease-in-out infinite}
.selfp-flow .selfp-fl-node.is-motion-blink .selfp-fl-drawn{animation:selfp-fl-blink 1.1s steps(2,jump-none) infinite}
.selfp-flow .selfp-fl-node.is-motion-float .selfp-fl-drawn{animation:selfp-fl-float 2.8s ease-in-out infinite}
@keyframes selfp-fl-spin{to{transform:rotate(360deg)}}
@keyframes selfp-fl-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.09)}}
@keyframes selfp-fl-blink{0%{opacity:1}100%{opacity:.25}}
@keyframes selfp-fl-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@media (prefers-reduced-motion:reduce){.selfp-flow .selfp-fl-node.is-moving .selfp-fl-drawn{animation:none}}
@media print{.selfp-flow .selfp-fl-node.is-moving .selfp-fl-drawn{animation:none}}
/* trail: steps down a line, branches indented, side columns each as wide as its widest entry. */
.selfp-trail{font:inherit;margin:1em 0}
pre.selfp-trail{white-space:normal;background:none;border:0;padding:0;overflow:visible}
.selfp-trail .selfp-trail-list{display:grid;justify-content:start;column-gap:22px;align-items:baseline;line-height:24px}
.selfp-trail .selfp-trail-row,.selfp-trail .selfp-trail-lanes{display:contents}
.selfp-trail .selfp-trail-railbox{position:relative;align-self:stretch;min-height:24px}
.selfp-trail .selfp-trail-rail{position:absolute;left:0;top:0;height:100%;display:block;overflow:visible}
.selfp-trail .selfp-trail-line,.selfp-trail .selfp-trail-lane{stroke:color-mix(in srgb,var(--selfp-fg) 34%,transparent);stroke-width:1.5;fill:none}
.selfp-trail .selfp-trail-lane{stroke:color-mix(in srgb,var(--selfp-fg) 16%,transparent)}
.selfp-trail .selfp-trail-dot{fill:var(--selfp-fg);stroke:var(--selfp-bg);stroke-width:1.5}
.selfp-trail .selfp-trail-dot.is-decision{fill:var(--selfp-bg);stroke:var(--selfp-fg)}
.selfp-trail .selfp-trail-dot.is-todo{fill:var(--selfp-bg);stroke:color-mix(in srgb,var(--selfp-fg) 55%,transparent)}
.selfp-trail .selfp-trail-sign circle{fill:var(--selfp-bg);stroke:none}
.selfp-trail .selfp-trail-sign text{font:15px/1 var(--selfp-font);fill:var(--selfp-fg)}
.selfp-trail .selfp-trail-sign.is-number circle{stroke:color-mix(in srgb,var(--selfp-fg) 45%,transparent);stroke-width:1.2}
.selfp-trail .selfp-trail-sign.is-number text{font:650 9.5px/1 var(--selfp-font)}
.selfp-trail .selfp-trail-dot.is-done{fill:var(--ui-success,#2e9d5b)}
.selfp-trail .selfp-trail-dot.is-fail{fill:var(--ui-danger,#d64545)}
.selfp-trail .selfp-trail-dot.is-now{fill:var(--selfp-accent);stroke:color-mix(in srgb,var(--selfp-accent) 35%,transparent);stroke-width:5;paint-order:stroke}
.selfp-trail .selfp-trail-arrow{stroke:var(--selfp-fg);stroke-width:1.5}
.selfp-trail .selfp-trail-arrow.is-reply{stroke-dasharray:3 3;stroke:color-mix(in srgb,var(--selfp-fg) 60%,transparent)}
.selfp-trail .selfp-trail-head{fill:var(--selfp-fg)}
.selfp-trail .selfp-trail-text{font-weight:600;color:var(--selfp-fg);margin-left:-12px}
.selfp-trail .selfp-trail-text.is-todo{font-weight:400;color:color-mix(in srgb,var(--selfp-fg) 70%,transparent)}
.selfp-trail .selfp-trail-text.is-done{font-weight:400}
.selfp-trail .selfp-trail-text.is-fail{color:var(--ui-danger,#d64545)}
.selfp-trail .selfp-trail-tag{font:400 .8em/1 var(--selfp-font);color:var(--selfp-muted);margin-right:.6em}
.selfp-trail .selfp-trail-extra{font:.8em/24px var(--selfp-font);color:var(--selfp-muted);white-space:nowrap}
.selfp-trail .selfp-trail-extra.is-number{text-align:right;font-variant-numeric:tabular-nums}
.selfp-trail .selfp-trail-lanes{display:flex;grid-column:1;font:.72em/20px var(--selfp-font);color:var(--selfp-muted)}
.selfp-trail .selfp-trail-lanes span{flex:none;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.selfp-trail .selfp-trail-problem{margin:.5em 0 0;font:.8em/1.4 var(--selfp-font);color:var(--ui-danger,#d64545)}
/* anatomy: one line with its parts underlined, and a label for each stepping down from right to left. Every left: is in ch of the one monospace size. */
.selfp-anatomy{font:inherit;margin:1.2em 0}
pre.selfp-anatomy{white-space:normal;background:none;border:0;padding:0;overflow:visible}
.selfp-anatomy .selfp-an-box{overflow-x:auto;padding:2px 0 4px}
.selfp-anatomy .selfp-an-title{font:600 .82em/1.4 var(--selfp-font);color:var(--selfp-muted);margin-bottom:8px}
.selfp-anatomy .selfp-an-inner{display:inline-block;min-width:100%;font:500 15px/1.5 var(--selfp-mono,ui-monospace,SFMono-Regular,Menlo,Consolas,monospace)}
.selfp-anatomy .selfp-an-subject{white-space:pre;color:var(--selfp-fg);font-size:15px;line-height:30px}
.selfp-anatomy .selfp-an-part{color:var(--an-c);font-weight:600;padding-bottom:3px;border-bottom:2px solid var(--an-c);border-radius:1px;outline:0;cursor:default;transition:background .12s}
.selfp-anatomy .selfp-an-part.is-on,.selfp-anatomy .selfp-an-part:focus-visible{background:color-mix(in srgb,var(--an-c) 16%,transparent)}
.selfp-anatomy .selfp-an-rows{position:relative}
.selfp-anatomy .selfp-an-lead{position:absolute;top:0;width:12px;border-left:1.5px solid color-mix(in srgb,var(--an-c) 70%,transparent);border-bottom:1.5px solid color-mix(in srgb,var(--an-c) 70%,transparent);border-bottom-left-radius:7px;box-sizing:border-box;pointer-events:none}
.selfp-anatomy .selfp-an-label{position:absolute;height:28px;display:flex;align-items:center;padding-left:18px;white-space:nowrap}
.selfp-anatomy .selfp-an-words{font:13.5px/1.2 var(--selfp-font);color:var(--selfp-fg)}
.selfp-anatomy .selfp-an-name{font-weight:650;color:var(--an-c)}
.selfp-anatomy .selfp-an-note{margin-left:9px;color:var(--selfp-muted)}
.selfp-anatomy .selfp-an-inner.has-on .selfp-an-part:not(.is-on),.selfp-anatomy .selfp-an-inner.has-on .selfp-an-lead:not(.is-on),.selfp-anatomy .selfp-an-inner.has-on .selfp-an-label:not(.is-on){opacity:.38}
.selfp-anatomy .selfp-an-part,.selfp-anatomy .selfp-an-lead,.selfp-anatomy .selfp-an-label{transition:opacity .12s}
.selfp-anatomy .selfp-an-problem{margin:.5em 0 0;font:.8em/1.4 var(--selfp-font);color:var(--ui-danger,#d64545)}
@media print{.selfp-anatomy .selfp-an-box{overflow:visible}}
/* Shared by the small concept blocks (layers, nest, scale, versus): a caption and a problem line. */
pre.selfp-layers,pre.selfp-nest,pre.selfp-scale,pre.selfp-versus{white-space:normal;background:none;border:0;padding:0;overflow:visible;font:inherit;margin:1.2em 0}
.selfp .selfp-cap{font:600 .82em/1.4 var(--selfp-font);color:var(--selfp-muted);margin-bottom:8px}
@media print{.selfp-trail,.selfp-anatomy,.selfp-layers,.selfp-nest,.selfp-scale,.selfp-versus{break-inside:avoid;break-before:avoid}.selfp .selfp-cap{break-after:avoid}}
.selfp .selfp-problem{margin:.5em 0 0;font:.8em/1.4 var(--selfp-font);color:var(--ui-danger,#d64545)}
/* layers: bands from the top; name, tags and note in three columns every band shares. */
.selfp-layers .selfp-ly-box{display:grid;grid-template-columns:max-content minmax(0,1fr) max-content;row-gap:4px;font:14px/1.4 var(--selfp-font);color:var(--selfp-fg);max-width:720px}
.selfp-layers .selfp-ly-band{grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:center;column-gap:18px;padding:9px 14px 9px 12px;border-left:4px solid var(--ly-c);border-radius:4px 9px 9px 4px;background:color-mix(in srgb,var(--ly-c) 11%,var(--selfp-bg))}
.selfp-layers .selfp-ly-name{font-weight:650;color:color-mix(in srgb,var(--ly-c) 78%,var(--selfp-fg))}
.selfp-layers .selfp-ly-items{display:flex;flex-wrap:wrap;gap:5px 6px}
.selfp-layers .selfp-ly-item{padding:1px 9px;border:1px solid color-mix(in srgb,var(--ly-c) 42%,transparent);border-radius:999px;background:var(--selfp-bg);font-size:12.5px;white-space:nowrap}
.selfp-layers .selfp-ly-note{font-size:12.5px;color:var(--selfp-muted);text-align:right}
.selfp-layers .selfp-ly-band.is-lit{background:color-mix(in srgb,var(--ly-c) 24%,var(--selfp-bg));box-shadow:0 0 0 1.5px color-mix(in srgb,var(--ly-c) 70%,transparent)}
.selfp-layers .selfp-ly-box.is-pyramid{display:flex;flex-direction:column;align-items:center;gap:4px}
.selfp-layers .is-pyramid .selfp-ly-band{display:flex;flex-direction:column;align-items:center;text-align:center;gap:3px;width:var(--ly-w,100%);box-sizing:border-box;border-left:0;border-bottom:3px solid var(--ly-c);border-radius:9px 9px 4px 4px;padding:8px 12px}
.selfp-layers .is-pyramid .selfp-ly-items{justify-content:center}
.selfp-layers .is-pyramid .selfp-ly-note{text-align:center}
.selfp-layers .selfp-ly-items:empty,.selfp-layers .selfp-ly-note:empty{display:block}
.selfp-layers .is-pyramid .selfp-ly-items:empty,.selfp-layers .is-pyramid .selfp-ly-note:empty{display:none}
@media (max-width:520px){.selfp-layers .selfp-ly-box:not(.is-pyramid){grid-template-columns:minmax(0,1fr)}.selfp-layers .selfp-ly-box:not(.is-pyramid) .selfp-ly-band{row-gap:4px}.selfp-layers .selfp-ly-box:not(.is-pyramid) .selfp-ly-note{text-align:left}.selfp-layers .is-pyramid .selfp-ly-band{width:100%}}
/* nest: boxes inside boxes; a box's contents sit side by side and wrap. */
.selfp-nest .selfp-ns-root,.selfp-nest .selfp-ns-kids{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px}
.selfp-nest .selfp-ns-root{font:13.5px/1.35 var(--selfp-font);color:var(--selfp-fg);gap:10px}
.selfp-nest .selfp-ns-box{flex:1 1 auto;display:flex;flex-direction:column;gap:8px;padding:9px 10px 10px;border:1.5px solid color-mix(in srgb,var(--ns-c) 55%,transparent);border-radius:12px;background:color-mix(in srgb,var(--ns-c) 7%,var(--selfp-bg));min-width:0}
.selfp-nest .selfp-ns-box[data-depth="1"]{border-width:1px;border-radius:10px;background:color-mix(in srgb,var(--ns-c) 12%,var(--selfp-bg))}
.selfp-nest .selfp-ns-box[data-depth="2"],.selfp-nest .selfp-ns-box[data-depth="3"]{border-width:1px;border-style:dashed;border-radius:8px;background:color-mix(in srgb,var(--ns-c) 17%,var(--selfp-bg))}
.selfp-nest .selfp-ns-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.selfp-nest .selfp-ns-head .selfp-ns-name{font-weight:650;color:color-mix(in srgb,var(--ns-c) 75%,var(--selfp-fg))}
.selfp-nest .selfp-ns-box[data-depth="0"]>.selfp-ns-head .selfp-ns-name{font-size:11.5px;letter-spacing:.06em;text-transform:uppercase}
.selfp-nest .selfp-ns-note{font-size:12px;color:var(--selfp-muted)}
.selfp-nest .selfp-ns-leaf{flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;gap:1px;padding:6px 11px;border:1px solid color-mix(in srgb,var(--ns-c,var(--selfp-fg)) 30%,var(--selfp-border));border-radius:7px;background:var(--selfp-bg);min-width:0}
.selfp-nest .selfp-ns-leaf .selfp-ns-name{font-weight:550}
/* scale: a name, a track with a dot where the amount falls, and the amount as written. */
.selfp-scale .selfp-sc-grid{display:grid;grid-template-columns:max-content minmax(120px,1fr) max-content;column-gap:14px;align-items:center;font:13.5px/1.3 var(--selfp-font);color:var(--selfp-fg);max-width:760px}
.selfp-scale .selfp-sc-row{display:contents}
.selfp-scale .selfp-sc-axis{position:relative;height:20px}
.selfp-scale .selfp-sc-tick{position:absolute;top:0;transform:translateX(-50%);font-size:11px;color:var(--selfp-muted);white-space:nowrap;font-variant-numeric:tabular-nums}
.selfp-scale .selfp-sc-tick.is-first{transform:none}
.selfp-scale .selfp-sc-tick.is-last{transform:translateX(-100%)}
.selfp-scale .selfp-sc-track{position:relative;height:28px}
.selfp-scale .selfp-sc-line{position:absolute;top:0;bottom:0;width:1px;background:color-mix(in srgb,var(--selfp-fg) 10%,transparent)}
.selfp-scale .selfp-sc-bar{position:absolute;top:50%;height:3px;margin-top:-1.5px;border-radius:2px;background:color-mix(in srgb,var(--selfp-accent) 30%,transparent)}
.selfp-scale .selfp-sc-dot{position:absolute;top:50%;width:11px;height:11px;margin:-5.5px 0 0 -5.5px;border-radius:50%;background:var(--selfp-accent);box-shadow:0 0 0 2.5px var(--selfp-bg)}
.selfp-scale .selfp-sc-name{max-width:22em}
.selfp-scale .selfp-sc-said{font-size:12.5px;color:var(--selfp-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.selfp-scale .has-lit .selfp-sc-row:not(.is-lit) .selfp-sc-dot{background:color-mix(in srgb,var(--selfp-fg) 45%,var(--selfp-bg))}
.selfp-scale .has-lit .selfp-sc-row:not(.is-lit) .selfp-sc-bar{background:color-mix(in srgb,var(--selfp-fg) 14%,transparent)}
.selfp-scale .selfp-sc-row.is-lit .selfp-sc-name{font-weight:650}
.selfp-scale .selfp-sc-row.is-lit .selfp-sc-said{color:var(--selfp-accent);font-weight:600}
.selfp-scale .selfp-sc-foot{margin-top:6px;font:11.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
@media (max-width:520px){.selfp-scale .selfp-sc-grid{grid-template-columns:minmax(0,1fr) max-content;row-gap:0}.selfp-scale .selfp-sc-grid>span:empty{display:none}.selfp-scale .selfp-sc-axis,.selfp-scale .selfp-sc-track{grid-column:1/-1}.selfp-scale .selfp-sc-name{grid-row:auto;margin-top:8px}.selfp-scale .selfp-sc-track{order:0}}
/* versus: a plain table; the chosen column is tinted, and a cell's mark is a small sign before its words. */
.selfp-versus .selfp-vs-wrap{overflow-x:auto}
.selfp-versus .selfp-vs-table{border-collapse:separate;border-spacing:0;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-fg);width:auto;margin:0}
.selfp-versus .selfp-vs-table th,.selfp-versus .selfp-vs-table td{padding:8px 14px;text-align:left;vertical-align:top;border:0;border-bottom:1px solid var(--selfp-border);background:none}
.selfp-versus .selfp-vs-table thead th{font-weight:650;border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 28%,transparent);vertical-align:bottom;white-space:nowrap}
.selfp-versus .selfp-vs-table tbody th{font-weight:500;color:var(--selfp-muted);padding-left:2px;white-space:nowrap}
.selfp-versus .selfp-vs-table .selfp-vs-corner{border-bottom:2px solid color-mix(in srgb,var(--selfp-fg) 28%,transparent)}
.selfp-versus .selfp-vs-table tbody tr:last-child th,.selfp-versus .selfp-vs-table tbody tr:last-child td{border-bottom:0}
.selfp-versus .selfp-vs-table .is-chosen{background:color-mix(in srgb,var(--selfp-accent) 9%,transparent)}
.selfp-versus .selfp-vs-table thead .is-chosen{border-radius:9px 9px 0 0;border-bottom-color:var(--selfp-accent);color:var(--selfp-accent)}
.selfp-versus .selfp-vs-table td.is-chosen.is-last{border-radius:0 0 9px 9px}
.selfp-versus .selfp-vs-pick{display:block;font:600 10px/1.2 var(--selfp-font);letter-spacing:.07em;text-transform:uppercase;opacity:.8}
.selfp-versus .selfp-vs-mark{display:inline-block;width:15px;height:15px;margin:0 7px -2.5px 0;border-radius:50%;background:var(--vs-c);position:relative}
.selfp-versus .selfp-vs-mark::after{content:"";position:absolute;inset:0;background:#fff;-webkit-mask:var(--vs-i) center/9px 9px no-repeat;mask:var(--vs-i) center/9px 9px no-repeat}
.selfp-versus .is-good .selfp-vs-mark{--vs-c:var(--ui-success,#2e9d5b);--vs-i:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1.5 5.4l2.3 2.3 4.7-5' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")}
.selfp-versus .is-bad .selfp-vs-mark{--vs-c:var(--ui-danger,#d64545);--vs-i:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2 2l6 6M8 2l-6 6' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E")}
.selfp-versus .is-mixed .selfp-vs-mark{--vs-c:var(--ui-warning,#c98a1a);--vs-i:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M2 5h6' fill='none' stroke='%23000' stroke-width='1.8' stroke-linecap='round'/%3E%3C/svg%3E")}
.selfp-versus .selfp-vs-verdict{width:fit-content;max-width:100%;box-sizing:border-box;margin:10px 0 0;padding:8px 13px;border-left:3px solid var(--selfp-accent);border-radius:0 7px 7px 0;background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);font:13.5px/1.45 var(--selfp-font);color:var(--selfp-fg)}
@media print{.selfp-versus .selfp-vs-mark,.selfp-versus .is-chosen,.selfp-layers .selfp-ly-band,.selfp-nest .selfp-ns-box,.selfp-scale .selfp-sc-dot{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.selfp-flow .selfp-fl-keep-create{font:600 12.5px/1 var(--selfp-font);padding:7px 12px;border-radius:999px;border:1px solid transparent;background:var(--selfp-accent);color:var(--selfp-accent-fg);cursor:pointer}
.selfp-flow .selfp-fl-keep-create:hover:not([disabled]){filter:brightness(1.08)}
.selfp-flow .selfp-fl-keep-create[disabled]{opacity:.5;cursor:default}
.selfp-flow .selfp-fl-keep-create:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fl-keep-create{transition:filter .12s,opacity .12s}}
@media print{.selfp-flow .selfp-fl-keep-create{display:none}}
.selfp-flow .selfp-fle-note{padding:3px 8px;font:12px/18px var(--selfp-font);color:var(--selfp-muted)}
.selfp-flow .selfp-fle-guide{fill:none;stroke:var(--selfp-accent);stroke-width:1;stroke-dasharray:3 3;opacity:.75;pointer-events:none}
.selfp-flow .selfp-fle-keeps{display:flex;flex-wrap:wrap;gap:4px}
.selfp-flow .selfp-fle-keep{display:inline-flex;align-items:center;gap:2px;min-height:26px;padding:0 2px 0 9px;font:500 12px/1 var(--selfp-font);color:var(--selfp-fg);border:1px dashed color-mix(in srgb,var(--selfp-accent) 55%,var(--selfp-border));border-radius:var(--fle-small);background:color-mix(in srgb,var(--selfp-accent) 6%,var(--selfp-bg))}
.selfp-flow .selfp-fle-chip-x{min-width:22px;min-height:22px;padding:0;border:0;border-radius:var(--fle-small);background:none;color:var(--selfp-muted);font:600 14px/1 var(--selfp-font);cursor:pointer}
.selfp-flow .selfp-fle-chip-x:hover{color:var(--selfp-danger);background:color-mix(in srgb,var(--selfp-danger) 10%,transparent)}
.selfp-flow .selfp-fle-chip-x:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:1px}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fle-chip-x{transition:color .12s,background .12s}}
.selfp-flow .selfp-fle-host{position:relative}
.selfp-flow .selfp-fle-icon{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.selfp-flow .selfp-fle-enter{position:absolute;top:6px;right:6px;z-index:2;display:inline-flex;align-items:center;gap:5px;box-sizing:border-box;height:24px;padding:0 9px;font:400 calc(var(--size-ui,13px) * .885)/1 var(--selfp-font);color:var(--ui-fg,var(--selfp-fg));background:var(--ui-bg-elevated,var(--selfp-bg));border:1px solid var(--ui-border,var(--selfp-border));border-radius:var(--fle-small);box-shadow:var(--shadow-sm,var(--selfp-shadow));cursor:pointer;opacity:0}
.selfp-flow .selfp-fle-enter .selfp-fle-icon{width:13px;height:13px}
.selfp-flow .selfp-fle-host:hover .selfp-fle-enter,.selfp-flow .selfp-fle-host:focus-within .selfp-fle-enter{opacity:1}
.selfp-flow .selfp-fle-enter:hover{border-color:color-mix(in srgb,var(--selfp-accent) 50%,var(--selfp-border))}
@media (hover:none){.selfp-flow .selfp-fle-enter{opacity:1}}
.selfp-flow .selfp-fle-entry{margin-top:6px}
.selfp-flow .selfp-fle-entry .selfp-fle-enter{position:static;opacity:1}
.selfp-flow .selfp-fle{display:flex;flex-direction:column;gap:6px;font:13px/1.4 var(--selfp-font);color:var(--selfp-fg)}
.selfp-flow .selfp-fle-bar{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding:4px;border:1px solid var(--selfp-border);border-radius:var(--fle-box);background:var(--selfp-panel)}
.selfp-flow .selfp-fle-group,.selfp-flow .selfp-fle-strip{display:flex;flex-wrap:wrap;align-items:center;gap:2px;padding-right:6px;border-right:1px solid var(--selfp-border)}
.selfp.selfp-flow{--fle-control:var(--control,30px);--fle-box:var(--radius-lg,calc(var(--selfp-radius) + 4px));--fle-mid:var(--selfp-radius);--fle-small:var(--radius-sm,max(0px,calc(var(--selfp-radius) - 2px)));--fle-text:calc(var(--size-ui,13px) - .5px)}
.selfp-flow .selfp-fle-reel{display:contents}.selfp-flow .selfp-fle-group.is-end{margin-left:auto;padding-right:0;border-right:0}
.selfp-flow .selfp-fle-group:has(+ .is-end){border-right:0}
.selfp-flow .selfp-fle-tool.is-export{padding:0 10px;border-color:var(--selfp-border);background:var(--selfp-bg)}
.selfp-flow .selfp-fle-tool,.selfp-flow .selfp-fle-shape{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:var(--fle-control);min-height:var(--fle-control);padding:0 7px;border:1px solid transparent;border-radius:var(--fle-small);background:none;color:var(--selfp-fg);font:500 var(--fle-text)/1 var(--selfp-font);cursor:pointer}
.selfp-flow .selfp-fle-tool:hover:not([disabled]),.selfp-flow .selfp-fle-shape:hover{background:color-mix(in srgb,var(--selfp-accent) 9%,transparent);border-color:color-mix(in srgb,var(--selfp-accent) 30%,transparent)}
.selfp-flow .selfp-fle-tool[disabled]{opacity:.4;cursor:default}
.selfp-flow .selfp-fle-tool[aria-expanded=true]{background:color-mix(in srgb,var(--selfp-accent) 12%,transparent)}
.selfp-flow .selfp-fle-tool.is-done{padding:0 14px;background:var(--selfp-accent);color:var(--selfp-accent-fg);font-weight:600}
.selfp-flow .selfp-fle-tool.is-done:hover{background:var(--selfp-accent);filter:brightness(1.08)}
.selfp-flow .selfp-fle-tool:focus-visible,.selfp-flow .selfp-fle-shape:focus-visible,.selfp-flow .selfp-fle-enter:focus-visible,.selfp-flow .selfp-fle-chip button:focus-visible,.selfp-flow .selfp-fle-action:focus-visible,.selfp-flow .selfp-fle-field select:focus-visible,.selfp-flow .selfp-fle-check input:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-flow .selfp-fle-status{box-sizing:border-box;overflow:hidden;max-height:24px;padding:3px 8px;font:12px/18px var(--selfp-font);color:var(--selfp-muted);white-space:nowrap;text-overflow:ellipsis;text-align:left}
.selfp-flow .selfp-fle-status[hidden]{display:none}
.selfp-flow .selfp-fle-status.is-error{color:var(--selfp-danger)}
.selfp-flow .selfp-fle-status.is-going{opacity:0}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fle-status{animation:selfp-fle-strip .12s ease-out;transition:opacity .3s}}
.selfp-flow .selfp-fle-popover{position:absolute;top:100%;left:4px;z-index:5;display:flex;flex-wrap:wrap;gap:4px;width:max-content;max-width:calc(100% - 8px);margin-top:4px;padding:6px;background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--fle-mid);box-shadow:var(--selfp-shadow)}
.selfp-flow .selfp-fle-popover .selfp-fle-shape{border-color:var(--selfp-border)}
.selfp-flow .selfp-fle-steps{display:flex;flex-wrap:wrap;gap:6px}
.selfp-flow .selfp-fle-steps[hidden]{display:none}
.selfp-flow .selfp-fle-chip{display:inline-flex;align-items:center;gap:1px;padding:1px;border:1px solid var(--selfp-border);border-radius:var(--fle-small);background:var(--selfp-panel)}
.selfp-flow .selfp-fle-chip button{min-width:28px;min-height:28px;padding:0 9px;border:0;border-radius:var(--fle-small);background:none;color:var(--selfp-fg);font:500 12.5px/1 var(--selfp-font);cursor:pointer}
.selfp-flow .selfp-fle-chip button:hover:not([disabled]){background:color-mix(in srgb,var(--selfp-accent) 10%,transparent)}
.selfp-flow .selfp-fle-chip button[disabled]{opacity:.35;cursor:default}
.selfp-flow .selfp-fle-chip .is-remove:hover{color:var(--selfp-danger)}
.selfp-flow .selfp-fle-chip-input{min-height:28px;width:12em;padding:0 9px;font:500 12.5px var(--selfp-font);color:var(--selfp-fg);background:var(--selfp-bg);border:1.5px solid var(--selfp-accent);border-radius:var(--fle-small);outline:none}
.selfp-flow .selfp-fle-canvas{position:relative;overflow:hidden;height:360px;min-height:220px;border:1px solid var(--selfp-border);border-radius:var(--fle-box);background:var(--selfp-panel);touch-action:none;outline:none;user-select:none}
.selfp-flow .selfp-fle-canvas:focus-visible{border-color:var(--selfp-accent);box-shadow:inset 0 0 0 1px var(--selfp-accent)}
.selfp-flow .selfp-fle-canvas.is-drop{border-color:var(--selfp-accent);background:color-mix(in srgb,var(--selfp-accent) 4%,var(--selfp-panel))}
.selfp-flow .selfp-fle-stage{position:absolute;left:0;top:0;transform-origin:0 0}
.selfp-flow .selfp-fle-stage>svg{display:block;max-width:none;overflow:visible}
.selfp-flow .is-editing .selfp-fl-run{animation:none}
.selfp-flow .is-editing .selfp-fl-node{cursor:grab;outline:none}
.selfp-flow .is-editing .selfp-fl-link,.selfp-flow .is-editing .selfp-fl-link-label{cursor:pointer;outline:none}
.selfp-flow .selfp-fle-hitline{fill:none;stroke:transparent;stroke-width:18;pointer-events:stroke}
.selfp-flow .is-editing .selfp-fl-node:focus-visible .selfp-fl-body,.selfp-flow .is-editing .selfp-fl-node.is-selected .selfp-fl-body{stroke:var(--selfp-accent)}
.selfp-flow .is-editing .selfp-fl-part:focus-visible .selfp-fl-sym,.selfp-flow .is-editing .selfp-fl-part.is-selected .selfp-fl-sym{stroke:var(--selfp-accent)}
.selfp-flow .is-editing .selfp-fl-link.is-selected,.selfp-flow .is-editing .selfp-fl-link:focus-visible{color:var(--selfp-accent)}
.selfp-flow .is-editing .selfp-fl-link.is-selected .selfp-fl-line,.selfp-flow .is-editing .selfp-fl-link:focus-visible .selfp-fl-line{stroke-width:2.8}
.selfp-flow .is-editing .selfp-fl-link-label.is-selected rect{stroke:var(--selfp-accent);stroke-width:1.5}
.selfp-flow .is-editing .selfp-fl-group.is-selected .selfp-fl-gbox{stroke:var(--selfp-accent);stroke-dasharray:none}
.selfp-flow .selfp-fle-sel{fill:none;stroke:var(--selfp-accent);stroke-width:1.5;stroke-dasharray:4 3;pointer-events:none}
.selfp-flow .selfp-fle-handle{cursor:crosshair}
.selfp-flow .selfp-fle-handle-hit{fill:transparent}
.selfp-flow .selfp-fle-handle-dot{fill:var(--selfp-bg);stroke:var(--selfp-accent);stroke-width:1.6}
.selfp-flow .selfp-fle-handle:hover .selfp-fle-handle-dot{fill:var(--selfp-accent)}
.selfp-flow .selfp-fle-marquee{fill:color-mix(in srgb,var(--selfp-accent) 8%,transparent);stroke:var(--selfp-accent);stroke-width:1;stroke-dasharray:4 3;pointer-events:none}
.selfp-flow .selfp-fle-preview{fill:none;stroke:var(--selfp-accent);stroke-width:2;stroke-dasharray:6 4;stroke-linecap:round;pointer-events:none}
.selfp-flow .selfp-fle-target{fill:color-mix(in srgb,var(--selfp-accent) 6%,transparent);stroke:var(--selfp-accent);stroke-width:2;pointer-events:none}
.selfp-flow .selfp-fle-text{position:absolute;z-index:4;box-sizing:border-box;min-height:32px;max-width:calc(100% - 8px);padding:4px 9px;font:13px var(--selfp-font);color:var(--selfp-fg);background:var(--selfp-bg);border:1.5px solid var(--selfp-accent);border-radius:var(--fle-small);box-shadow:var(--selfp-shadow);outline:none}
.selfp-flow .selfp-fle-inspector{flex:1 0 100%;box-sizing:border-box;display:flex;align-items:center;gap:8px;min-width:0;max-height:200px;padding:5px 4px 1px;border-top:1px solid var(--selfp-border);font-size:var(--fle-text);overflow:hidden}
.selfp-flow .selfp-fle-props{flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px}
.selfp-flow .selfp-fle-inspector>.selfp-fle-action.is-delete{flex:none;margin-left:auto}
.selfp-flow .selfp-fle-name{max-width:14em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650;color:var(--selfp-heading)}
.selfp-flow .selfp-fle-field{display:inline-flex;align-items:center;gap:5px;color:var(--selfp-muted)}
.selfp-flow .selfp-fle-field select{max-width:11em;min-height:var(--control,28px);padding:2px 6px;font:inherit;color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--fle-small)}
.selfp-flow .selfp-fle-swatches{display:inline-flex;flex-wrap:wrap;align-items:center}
.selfp-flow .selfp-fle-swatch{position:relative;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:none;cursor:pointer}
.selfp-flow .selfp-fle-swatch::before{content:"";position:absolute;inset:6px;border-radius:50%;background:var(--selfp-fl);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--selfp-fg) 18%,transparent)}
.selfp-flow .selfp-fle-swatch.is-none::before{background:linear-gradient(135deg,transparent 45%,var(--selfp-muted) 45% 55%,transparent 55%),var(--selfp-bg)}
.selfp-flow .selfp-fle-swatch[aria-pressed=true]::after{content:"";position:absolute;inset:2px;border-radius:50%;border:2px solid var(--selfp-accent)}
.selfp-flow .selfp-fle-swatch:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:0}
.selfp-flow .selfp-fle-action{display:inline-flex;align-items:center;gap:5px;min-height:var(--control,28px);padding:0 10px;font:600 calc(var(--size-ui,13px) - 1px)/1 var(--selfp-font);color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--fle-small);cursor:pointer}
.selfp-flow .selfp-fle-action.is-toggle[aria-pressed=true]{color:var(--selfp-accent);border-color:color-mix(in srgb,var(--selfp-accent) 55%,var(--selfp-border));background:color-mix(in srgb,var(--selfp-accent) 10%,var(--selfp-bg))}
.selfp-flow .selfp-fle-action.is-delete{color:var(--selfp-danger)}
.selfp-flow .selfp-fle-icon.is-shape{width:20px;height:20px}
.selfp-flow .selfp-fle-icon.is-shape path{vector-effect:non-scaling-stroke;stroke-width:1.5}
.selfp-flow .selfp-fle-icon.is-shape .is-solid{fill:currentColor}
.selfp-flow .selfp-fle-icon.is-shape .is-thick{stroke-width:3}
.selfp-flow .selfp-fle-icon.is-shape .is-letter{fill:currentColor;stroke:none;font:600 11px var(--selfp-font)}
.selfp-flow .selfp-fle-popover .selfp-fle-shape{gap:6px;padding:0 9px}
.selfp-flow .selfp-fle-action:hover{border-color:color-mix(in srgb,var(--selfp-accent) 45%,var(--selfp-border))}
.selfp-flow .selfp-fle-inspector.is-closing{max-height:0;padding-top:0;padding-bottom:0;opacity:0;border-top-color:transparent}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fle-enter{transition:opacity .12s,border-color .12s}.selfp-flow .selfp-fle-tool,.selfp-flow .selfp-fle-shape,.selfp-flow .selfp-fle-chip button,.selfp-flow .selfp-fle-action{transition:background .12s,border-color .12s,filter .12s}.selfp-flow .selfp-fle-handle-dot{transition:fill .12s}.selfp-flow .selfp-fle-popover{animation:selfp-fle-in .12s ease-out}.selfp-flow .selfp-fle-inspector{animation:selfp-fle-strip .12s ease-out;transition:max-height .12s ease-in,padding .12s ease-in,opacity .12s ease-in}.selfp-flow .selfp-fle-canvas{transition:height .12s ease-out}}
.selfp-flow .selfp-fle.is-full{box-sizing:border-box;background:var(--selfp-bg);padding:8px;border-radius:var(--fle-box)}
.selfp-flow .selfp-fle.is-over{position:fixed;z-index:60;box-shadow:0 12px 40px -12px color-mix(in srgb,var(--selfp-fg) 35%,transparent);border:1px solid var(--selfp-border)}
.selfp-flow .selfp-fle.is-over.is-window{inset:8px}
.selfp-flow .selfp-fle.is-file{width:100%;min-height:420px;padding:0}
.selfp-flow .selfp-fle-body{flex:1;min-height:0;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px}
.selfp-flow .selfp-fle.is-full .selfp-fle-canvas{height:auto!important;min-height:0}
.selfp-flow .selfp-fle-rail,.selfp-flow .selfp-fle-panel{display:flex;flex-direction:column;min-height:0;width:220px;border:1px solid var(--selfp-border);border-radius:var(--fle-box);background:var(--selfp-panel);overflow:hidden}
.selfp-flow .selfp-fle-panel{width:250px}
.selfp-flow .selfp-fle-rail.is-shut,.selfp-flow .selfp-fle-panel.is-shut{width:40px}
.selfp-flow .is-shut .selfp-fle-rail-body,.selfp-flow .is-shut .selfp-fle-panel-body,.selfp-flow .is-shut .selfp-fle-fold span{display:none}
.selfp-flow .selfp-fle-fold{display:flex;align-items:center;gap:7px;min-height:calc(var(--fle-control) + 4px);padding:0 11px;border:0;border-bottom:1px solid var(--selfp-border);background:none;color:var(--selfp-heading);font:650 12.5px/1 var(--selfp-font);cursor:pointer;text-align:left}
.selfp-flow .selfp-fle-fold:hover{background:color-mix(in srgb,var(--selfp-accent) 7%,transparent)}
.selfp-flow .selfp-fle-rail-body,.selfp-flow .selfp-fle-panel-body{flex:1;min-height:0;overflow:auto;padding:8px}
.selfp-flow .selfp-fle-search{box-sizing:border-box;width:100%;min-height:var(--fle-control);margin-bottom:8px;padding:4px 9px;font:12.5px var(--selfp-font);color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--fle-small)}
.selfp-flow .selfp-fle-lib-title{margin:8px 2px 4px;font:650 11px/1 var(--selfp-font);letter-spacing:.04em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-flow .selfp-fle-libitem{display:flex;align-items:center;gap:8px;width:100%;min-height:var(--fle-control);padding:0 8px;border:1px solid transparent;border-radius:var(--fle-small);background:none;color:var(--selfp-fg);font:12.5px/1.2 var(--selfp-font);text-align:left;cursor:grab}
.selfp-flow .selfp-fle-libitem:hover{background:color-mix(in srgb,var(--selfp-accent) 8%,transparent);border-color:color-mix(in srgb,var(--selfp-accent) 25%,transparent)}
.selfp-flow .selfp-fle-libitem[hidden],.selfp-flow .selfp-fle-lib-group[hidden]{display:none}
.selfp-flow .selfp-fle-sec{border-bottom:1px solid var(--selfp-border);padding-bottom:6px;margin-bottom:6px}
.selfp-flow .selfp-fle-sec-head{display:flex;align-items:center;width:100%;min-height:28px;padding:0 2px;border:0;background:none;color:var(--selfp-muted);font:650 11px/1 var(--selfp-font);letter-spacing:.04em;text-transform:uppercase;cursor:pointer}
.selfp-flow .selfp-fle-sec-head::after{content:"";margin-left:auto;width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:rotate(45deg)}
.selfp-flow .selfp-fle-sec.is-folded .selfp-fle-sec-head::after{transform:rotate(-45deg)}
.selfp-flow .selfp-fle-sec.is-folded .selfp-fle-sec-body{display:none}
.selfp-flow .selfp-fle-oitem,.selfp-flow .selfp-fle-vitem{display:flex;align-items:center;gap:6px;width:100%;min-height:28px;padding:0 8px;border:0;border-radius:var(--fle-small);background:none;color:var(--selfp-fg);font:12.5px/1.2 var(--selfp-font);text-align:left;cursor:pointer;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.selfp-flow .selfp-fle-oitem.is-group{font-weight:650}
.selfp-flow .selfp-fle-oitem.is-link{color:var(--selfp-muted)}
.selfp-flow .selfp-fle-oitem:hover,.selfp-flow .selfp-fle-vitem:hover{background:color-mix(in srgb,var(--selfp-accent) 7%,transparent)}
.selfp-flow .selfp-fle-oitem.is-selected,.selfp-flow .selfp-fle-vitem.is-selected{background:color-mix(in srgb,var(--selfp-accent) 14%,transparent);color:var(--selfp-heading)}
.selfp-flow .selfp-fle-vitem small{margin-left:auto;color:var(--selfp-muted);font-size:11px}
.selfp-flow .selfp-fle-row{display:flex;align-items:center;gap:2px}
.selfp-flow .selfp-fle-mini{flex:none;width:28px;height:28px;padding:0;border:0;border-radius:var(--fle-small);background:none;color:var(--selfp-muted);font:16px/1 var(--selfp-font);cursor:pointer}
.selfp-flow .selfp-fle-mini:hover{color:var(--selfp-danger);background:color-mix(in srgb,var(--selfp-danger) 8%,transparent)}
.selfp-flow .selfp-fle-quiet{margin:4px 2px;font-size:12px;color:var(--selfp-muted)}
.selfp-flow .selfp-fle-steps.is-list{flex-direction:column;align-items:stretch}
.selfp-flow .selfp-fle-steps.is-list .selfp-fle-chip{border-radius:var(--fle-small)}
.selfp-flow .selfp-fle-steps.is-list .selfp-fle-chip-name{flex:1;text-align:left}
.selfp-flow .selfp-fle-oitem:focus-visible,.selfp-flow .selfp-fle-vitem:focus-visible,.selfp-flow .selfp-fle-libitem:focus-visible,.selfp-flow .selfp-fle-fold:focus-visible,.selfp-flow .selfp-fle-sec-head:focus-visible,.selfp-flow .selfp-fle-mini:focus-visible,.selfp-flow .selfp-fle-starter:focus-visible,.selfp-flow .selfp-fle-menuitem:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:-2px}
.selfp-flow .selfp-fle-view-frame{fill:none;stroke:color-mix(in srgb,var(--selfp-accent) 70%,var(--selfp-border));stroke-width:1.5;stroke-dasharray:7 5;pointer-events:stroke;cursor:move}
.selfp-flow .selfp-fle-view-tab{fill:color-mix(in srgb,var(--selfp-accent) 14%,var(--selfp-bg));stroke:color-mix(in srgb,var(--selfp-accent) 50%,var(--selfp-border));stroke-width:1;cursor:move}
.selfp-flow .selfp-fle-view-name{fill:var(--selfp-heading);font:600 12px var(--selfp-font);pointer-events:none}
.selfp-flow .selfp-fle-view.is-selected .selfp-fle-view-frame{stroke:var(--selfp-accent);stroke-dasharray:none;stroke-width:2}
.selfp-flow .selfp-fle-corner{cursor:nwse-resize}
.selfp-flow .selfp-fle-corner.is-ne,.selfp-flow .selfp-fle-corner.is-sw{cursor:nesw-resize}
.selfp-flow .selfp-fle-corner-hit{fill:transparent}
.selfp-flow .selfp-fle-corner-dot{fill:var(--selfp-bg);stroke:var(--selfp-accent);stroke-width:1.5}
.selfp-flow .selfp-fle-repeat{cursor:ew-resize}
.selfp-flow .selfp-fle-repeat.is-y{cursor:ns-resize}
.selfp-flow .selfp-fle-repeat-hit{fill:transparent}
.selfp-flow .selfp-fle-repeat-dot{fill:var(--selfp-accent);stroke:var(--selfp-bg);stroke-width:1.5}
.selfp-flow .selfp-fle-repeat-plus{fill:none;stroke:var(--selfp-bg);stroke-width:1.6;stroke-linecap:round}
.selfp-flow .selfp-fle-repeat-count{font:600 12px var(--selfp-font);fill:var(--selfp-accent);paint-order:stroke;stroke:var(--selfp-bg);stroke-width:3px}
.selfp-flow .selfp-fle-empty{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:20px;text-align:center;font-family:var(--selfp-font)}
.selfp-flow .selfp-fle-empty h3{margin:0;font:650 17px/1.3 var(--selfp-font);color:var(--selfp-heading)}
.selfp-flow .selfp-fle-empty p{max-width:30em;margin:0;font-size:13px;color:var(--selfp-muted)}
.selfp-flow .selfp-fle-starters{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:6px}
.selfp-flow .selfp-fle-starter{min-height:36px;padding:0 16px;border:1px solid var(--selfp-border);border-radius:var(--fle-small);background:var(--selfp-bg);color:var(--selfp-fg);font:600 13px/1 var(--selfp-font);cursor:pointer}
.selfp-flow .selfp-fle-starter:hover{border-color:var(--selfp-accent);color:var(--selfp-accent)}
.selfp-flow .selfp-fle-menu,.selfp-flow .selfp-fle-help{position:absolute;z-index:5;box-sizing:border-box;max-width:calc(100% - 8px);padding:4px;background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--fle-mid);box-shadow:var(--selfp-shadow);font:13px/1.3 var(--selfp-font)}
.selfp-flow .selfp-fle-menu{min-width:170px;display:flex;flex-direction:column}
.selfp-flow .selfp-fle-menuitem{min-height:var(--fle-control);padding:0 10px;border:0;border-radius:var(--fle-small);background:none;color:var(--selfp-fg);font:inherit;text-align:left;cursor:pointer}
.selfp-flow .selfp-fle-menuitem:hover,.selfp-flow .selfp-fle-menuitem:focus{background:color-mix(in srgb,var(--selfp-accent) 10%,transparent)}
.selfp-flow .selfp-fle-menuitem.is-delete{color:var(--selfp-danger)}
.selfp-flow .selfp-fle-help{top:8px;right:8px;width:340px;max-height:calc(100% - 16px);overflow:auto;padding:10px 12px}
.selfp-flow .selfp-fle-help-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;color:var(--selfp-heading)}
.selfp-flow .selfp-fle-help dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0;font-size:12.5px}
.selfp-flow .selfp-fle-help dt{font-weight:600;color:var(--selfp-heading)}
.selfp-flow .selfp-fle-help dd{margin:0;color:var(--selfp-muted)}
.selfp-flow .selfp-fle-group.is-align{border-right:0;padding-right:0}
.selfp-flow .selfp-fle-viewbar,.selfp-flow .selfp-fle-map{position:absolute;bottom:8px;z-index:3;background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--fle-mid);box-shadow:0 4px 14px -6px color-mix(in srgb,var(--selfp-fg) 40%,transparent)}
.selfp-flow .selfp-fle-viewbar{left:8px;display:flex;align-items:center;gap:1px;padding:2px}
.selfp-flow .selfp-fle:not(.is-full) .selfp-fle-tool.is-export .selfp-fle-tool-text{display:none}
.selfp-flow .selfp-fle:not(.is-full) .selfp-fle-viewbar{opacity:0}
.selfp-flow .selfp-fle:not(.is-full) .selfp-fle-canvas:is(:hover,:focus-within) .selfp-fle-viewbar{opacity:1}
@media (hover:none){.selfp-flow .selfp-fle:not(.is-full) .selfp-fle-viewbar{opacity:1}}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fle-viewbar{transition:opacity .12s}}
.selfp-flow .selfp-fle-vb{display:inline-flex;align-items:center;justify-content:center;min-width:var(--fle-control);height:var(--fle-control);padding:0 6px;border:0;border-radius:var(--fle-small);background:none;color:var(--selfp-fg);font:600 12px/1 var(--selfp-font);font-variant-numeric:tabular-nums;cursor:pointer}
.selfp-flow .selfp-fle-vb.is-level{min-width:50px;color:var(--selfp-muted)}
.selfp-flow .selfp-fle-vb:hover{background:color-mix(in srgb,var(--selfp-accent) 9%,transparent);color:var(--selfp-fg)}
.selfp-flow .selfp-fle-vb:focus-visible,.selfp-flow .selfp-fle-map:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:-2px}
.selfp-flow .selfp-fle-map{right:8px;padding:4px;line-height:0;cursor:pointer;touch-action:none}
.selfp-flow .selfp-fle-map>svg{display:block;max-width:none}
.selfp-flow .selfp-fle-map-node{fill:color-mix(in srgb,var(--selfp-fg) 30%,transparent)}
.selfp-flow .selfp-fle-map-frame{fill:color-mix(in srgb,var(--selfp-accent) 14%,transparent);stroke:var(--selfp-accent);stroke-width:1.5;vector-effect:non-scaling-stroke}
.selfp-flow .selfp-fl-svg.is-window{max-width:100%;height:auto}
.selfp-flow .selfp-fl-whole{display:inline-flex;align-items:center;min-height:28px;margin-top:6px;padding:0 10px;font:600 12px/1 var(--selfp-font);color:var(--selfp-muted);background:none;border:1px solid var(--selfp-border);border-radius:999px;cursor:pointer}
.selfp-flow .selfp-fl-whole:hover,.selfp-flow .selfp-fl-whole[aria-pressed=true]{color:var(--selfp-accent);border-color:color-mix(in srgb,var(--selfp-accent) 45%,var(--selfp-border))}
.selfp-flow .selfp-fl-whole:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:1px}
@media print{.selfp-flow .selfp-fl-whole{display:none}}
@media (max-width:760px){.selfp-flow .selfp-fle-rail:not(.is-shut),.selfp-flow .selfp-fle-panel:not(.is-shut){width:180px}}
@media (max-width:620px),(max-height:500px) and (max-width:960px){
.selfp-flow .selfp-fle-bar :is(.selfp-fle-group:not(.is-block),.selfp-fle-strip)>.selfp-fle-tool:has(svg):not(.is-full) .selfp-fle-tool-text{display:none}
.selfp-flow .selfp-fle-tool.is-done{padding:0 10px}
.selfp-flow .selfp-fle:not(.is-full) :is(.selfp-fle-reel,.selfp-fle-inspector,.selfp-fle-tool.is-help){display:none}
.selfp-flow .selfp-fle:not(.is-full) .selfp-fle-bar{flex-wrap:nowrap}
.selfp-flow .selfp-fle:not(.is-full) .selfp-fle-bar>.selfp-fle-group{flex:none;flex-wrap:nowrap}
.selfp-flow .selfp-fle-tool.is-full{padding:0 10px;border-color:var(--selfp-border);background:var(--selfp-bg);white-space:nowrap}
.selfp-flow .selfp-fle-bar>.selfp-fle-group:has(+ .is-end){margin-left:auto}
.selfp-flow .selfp-fle-bar>.selfp-fle-group.is-end{margin-left:0}
.selfp-flow .selfp-fle-reel{order:1;flex:1 0 100%;display:flex;align-items:center;gap:6px;min-width:0;padding-top:4px;border-top:1px solid var(--selfp-border);overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none}
.selfp-flow .selfp-fle-reel::-webkit-scrollbar{display:none}
.selfp-flow .selfp-fle-reel>*{flex:none;flex-wrap:nowrap}
.selfp-flow .selfp-fle-reel>:last-child{padding-right:0;border-right:0}
.selfp-flow .selfp-fle-inspector{order:2}
.selfp-flow .selfp-fle.is-full{position:relative;display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;grid-template-rows:auto auto auto auto minmax(0,1fr) auto auto;gap:0;padding:0;--fle-control:40px}
.selfp-flow .selfp-fle.is-over{position:fixed;inset:0!important;width:auto!important;height:auto!important;z-index:1000;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);border:0;border-radius:0;box-shadow:none}
.selfp-flow .selfp-fle.is-file{min-height:0}
.selfp-flow .selfp-fle.is-full>.selfp-fle-note{grid-row:3;grid-column:1/-1;margin:0 8px 6px}
.selfp-flow .selfp-fle.is-full .selfp-fle-reel>.selfp-fle-group:not(.is-zoom)>.selfp-fle-tool:has(.selfp-fle-tool-text){flex-direction:column;gap:3px;min-width:54px;padding:0 6px}
.selfp-flow .selfp-fle.is-full .selfp-fle-reel>.selfp-fle-group:not(.is-zoom)>.selfp-fle-tool .selfp-fle-tool-text{display:block!important;font:500 10px/1 var(--selfp-font);color:var(--selfp-muted);white-space:nowrap}
.selfp-flow .selfp-fle.is-full :is(.selfp-fle-text,.selfp-fle-search,.selfp-fle-value,.selfp-fle-field select,.selfp-fle-chip input){font-size:16px}
.selfp-flow .selfp-fle.is-full .selfp-fle-help dl{grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:8px 12px;font-size:13.5px}
.selfp-flow .selfp-fle-enter{opacity:1}
.selfp-flow .selfp-fle.is-full .selfp-fle-bar{display:contents}
.selfp-flow .selfp-fle.is-full .selfp-fle-bar>.selfp-fle-group{grid-row:1;margin:0;padding:6px 4px;border-right:0}
.selfp-flow .selfp-fle.is-full .selfp-fle-bar>.selfp-fle-group:has(.is-done){grid-column:1;padding-left:8px}
.selfp-flow .selfp-fle.is-full .selfp-fle-bar>.selfp-fle-group:has(.is-undo){grid-column:2}
.selfp-flow .selfp-fle.is-full .selfp-fle-bar>.selfp-fle-group:has(.is-help){grid-column:3;justify-self:end}
.selfp-flow .selfp-fle.is-full .selfp-fle-bar>.selfp-fle-group.is-end{grid-column:4;padding-right:8px}
.selfp-flow .selfp-fle.is-full .selfp-fle-bar>.selfp-fle-group.is-block{grid-row:2;grid-column:1/-1;padding:0 12px 6px}
.selfp-flow .selfp-fle.is-full>.selfp-fle-status{grid-row:4;grid-column:1/-1}
.selfp-flow .selfp-fle.is-full>.selfp-fle-body{grid-row:5;grid-column:1/-1}
.selfp-flow .selfp-fle.is-full .selfp-fle-canvas{border-width:1px 0;border-radius:0}
.selfp-flow .selfp-fle.is-full .selfp-fle-inspector{grid-row:6;grid-column:1/-1;max-height:none;overflow:hidden;padding:6px 8px 6px 12px;border-top:0;border-bottom:1px solid var(--selfp-border);align-items:center;gap:6px}
.selfp-flow .selfp-fle.is-full .selfp-fle-props{flex-wrap:nowrap;gap:8px;padding-right:28px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 28px),transparent)}
.selfp-flow .selfp-fle.is-full .selfp-fle-props::-webkit-scrollbar{display:none}
.selfp-flow .selfp-fle.is-full .selfp-fle-props>*{flex:none;flex-wrap:nowrap;white-space:nowrap}
.selfp-flow .selfp-fle.is-full .selfp-fle-props>.selfp-fle-name{max-width:9em}
.selfp-flow .selfp-fle.is-full .selfp-fle-props select{max-width:7.5em}
.selfp-flow .selfp-fle.is-full .selfp-fle-props .selfp-fle-swatch{width:34px;height:34px}
.selfp-flow .selfp-fle.is-full .selfp-fle-reel{grid-row:7;grid-column:1/-1;padding:6px 36px 6px 8px;border-top:0;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 36px),transparent)}
.selfp-flow .selfp-fle-host:has(>.selfp-fle-enter){padding-top:34px}
.selfp-flow .selfp-fle-host>.selfp-fle-enter{top:2px;left:0;right:auto;height:28px}
.selfp-flow .selfp-fle.is-full>.selfp-fle-popover{position:absolute;top:auto;left:8px;right:8px;bottom:calc(60px + env(safe-area-inset-bottom,0px));z-index:6;width:auto;max-width:none;max-height:50%;overflow:auto;margin:0}
.selfp-flow .selfp-fle.is-full>.selfp-fle-popover .selfp-fle-shape{flex:1 1 44%;justify-content:flex-start}
.selfp-flow .selfp-fle.is-full .selfp-fle-body{position:relative;grid-template-columns:minmax(0,1fr)}
.selfp-flow .selfp-fle.is-full .selfp-fle-body>.selfp-fle-canvas{grid-area:1/1}
.selfp-flow .selfp-fle.is-full :is(.selfp-fle-rail,.selfp-fle-panel){position:absolute;top:6px;z-index:3;max-height:calc(100% - 68px);max-width:calc(100% - 12px);box-shadow:0 4px 14px -6px color-mix(in srgb,var(--selfp-fg) 40%,transparent)}
.selfp-flow .selfp-fle.is-full .selfp-fle-rail{left:6px}
.selfp-flow .selfp-fle.is-full .selfp-fle-panel{right:6px}
.selfp-flow .selfp-fle.is-full :is(.selfp-fle-rail,.selfp-fle-panel).is-shut .selfp-fle-fold{border-bottom:0}
.selfp-flow .selfp-fle-help{max-width:calc(100% - 16px);box-sizing:border-box}
}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fle-rail,.selfp-flow .selfp-fle-panel{transition:width .12s ease-out}.selfp-flow .selfp-fle-menu,.selfp-flow .selfp-fle-help,.selfp-flow .selfp-fle-empty{animation:selfp-fle-in .12s ease-out}}
.selfp-flow .selfp-fle [hidden]{display:none!important}
.selfp-flow .selfp-fl-svg.is-gliding .selfp-fl-links,.selfp-flow .selfp-fl-svg.is-gliding .selfp-fl-labels,.selfp-flow .selfp-fl-svg.is-gliding .selfp-fl-groups{opacity:0}
@media (prefers-reduced-motion:no-preference){.selfp-flow .selfp-fl-links,.selfp-flow .selfp-fl-labels,.selfp-flow .selfp-fl-groups{transition:opacity .2s ease-out}}
.selfp-flow .selfp-fle-group.is-state{padding:0 8px 0 10px;border-radius:var(--fle-small);background:color-mix(in srgb,var(--selfp-accent) 10%,transparent);border-right:0}
.selfp-flow .selfp-fle-group.is-state .selfp-fle-crumb strong{color:var(--selfp-accent)}
.selfp-flow .selfp-fle-thumb{flex:none;width:40px;height:28px;padding:2px;border:1px solid var(--selfp-border);border-radius:var(--fle-small);background:var(--selfp-bg);pointer-events:none}
.selfp-flow .selfp-fle-libitem.is-block{min-height:40px}
.selfp-flow .selfp-fle-group.is-block{gap:8px;padding-right:8px}
.selfp-flow .selfp-fle-crumb{font-size:var(--fle-text);color:var(--selfp-muted);white-space:nowrap}
.selfp-flow .selfp-fle-crumb strong{color:var(--selfp-heading)}
.selfp-flow .selfp-fle-value{box-sizing:border-box;width:8em;min-height:var(--control,28px);padding:2px 7px;font:inherit;color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--fle-small)}
.selfp-flow .selfp-fle-value:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:1px}
.selfp-flow .selfp-fle-value.is-number{width:4.5em}
.selfp-flow .selfp-fl-showing .selfp-fl-svg.is-cropped{width:100%;height:auto;max-width:100%}
.selfp-flow .selfp-fl-showing-wait{border:1px dashed var(--selfp-border);border-radius:var(--fle-box);background:var(--selfp-panel)}
.selfp-flow .selfp-fle-entry.is-hidden{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:6px 10px;font:12.5px/1.4 var(--selfp-font);color:var(--selfp-muted);border:1px dashed var(--selfp-border);border-radius:var(--fle-mid)}
@keyframes selfp-fle-in{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}
@keyframes selfp-fle-strip{from{max-height:0;padding-top:0;padding-bottom:0;opacity:0}to{max-height:200px;opacity:1}}
@media print{.selfp-flow .selfp-fle-enter,.selfp-flow .selfp-fle-bar,.selfp-flow .selfp-fle-steps,.selfp-flow .selfp-fle-overlay,.selfp-flow .selfp-fle-text{display:none}.selfp-flow .selfp-fle-canvas{height:auto;border:0}}
/* ------------------------------------------------ spark, until and meter: inside a sentence */
.selfp.selfp-spark[data-self-plugin],.selfp.selfp-until[data-self-plugin],.selfp.selfp-meter[data-self-plugin]{display:inline-flex;align-items:center;margin:0;vertical-align:-.15em;white-space:nowrap}
.selfp-spark{position:relative;color:var(--selfp-accent);border-radius:3px;outline:none}
.selfp-spark:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--selfp-accent) 55%,transparent)}
.selfp-spark .selfp-spark-svg{display:block;overflow:visible}
.selfp-spark .selfp-spark-line{fill:none;stroke:currentColor;stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round}
.selfp-spark .selfp-spark-area{fill:color-mix(in srgb,currentColor 14%,transparent)}
.selfp-spark .selfp-spark-dot{fill:var(--selfp-bg);stroke:currentColor;stroke-width:1.2}
.selfp-spark .selfp-spark-dot.is-max{fill:currentColor}
.selfp-spark .selfp-spark-bar{fill:color-mix(in srgb,currentColor 55%,transparent)}
.selfp-spark .selfp-spark-bar.is-max{fill:currentColor}
.selfp-spark .selfp-spark-bar.is-at{fill:var(--selfp-fg)}
.selfp-spark .selfp-spark-cursor{fill:var(--selfp-fg);stroke:var(--selfp-bg);stroke-width:1;opacity:0}
.selfp-spark.is-reading .selfp-spark-cursor{opacity:1}
.selfp-spark .selfp-spark-tip{position:absolute;bottom:calc(100% + 5px);transform:translateX(-50%);padding:2px 6px;border-radius:5px;background:var(--selfp-fg);color:var(--selfp-bg);font:600 11px/1.3 var(--selfp-font);font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;opacity:0;z-index:2}
.selfp-spark.is-reading .selfp-spark-tip{opacity:1}
.selfp-until{gap:.3em;padding:0 .45em;border-radius:999px;background:color-mix(in srgb,var(--selfp-accent) 11%,transparent);font-variant-numeric:tabular-nums;line-height:1.45;cursor:help}
.selfp-until .selfp-until-label{font-weight:600}
.selfp-until .selfp-until-when{color:var(--selfp-accent);font-weight:600}
.selfp-until[data-when=today]{background:var(--selfp-accent);color:var(--selfp-accent-fg)}
.selfp-until[data-when=today] .selfp-until-when{color:inherit}
.selfp-until[data-when=past]{background:color-mix(in srgb,var(--selfp-fg) 7%,transparent)}
.selfp-until[data-when=past] .selfp-until-when{color:inherit;opacity:.75;font-weight:500}
.selfp-meter{gap:.4em;font-variant-numeric:tabular-nums}
.selfp-meter .selfp-meter-track{display:inline-block;width:4.5em;height:.5em;border-radius:99px;background:color-mix(in srgb,var(--selfp-fg) 12%,transparent);overflow:hidden}
.selfp-meter .selfp-meter-fill{display:block;height:100%;border-radius:inherit;background:var(--selfp-accent)}
.selfp-meter[data-full] .selfp-meter-fill{background:var(--ui-success,#2e9d5b)}
.selfp-meter .selfp-meter-text{font-size:.9em;color:var(--selfp-muted)}
@media print{.selfp-spark .selfp-spark-tip{display:none}.selfp-until{background:none}}
/* ------------------------------------------------ poll */
.selfp-poll .selfp-poll-root{max-width:34em;margin:0;padding:14px 16px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 6px);background:var(--selfp-panel);font-family:var(--selfp-font)}
.selfp-poll .selfp-poll-q{font-weight:650;font-size:1.02em;color:var(--selfp-heading);margin:0 0 10px}
.selfp-poll .selfp-poll-list{display:grid;gap:6px;margin:0;padding:0;list-style:none}
.selfp-poll .selfp-poll-list li{margin:0;padding:0}
.selfp-poll .selfp-poll-opt{position:relative;display:flex;align-items:center;gap:10px;width:100%;min-height:2.2em;padding:6px 12px;border:1px solid var(--selfp-border);border-radius:var(--selfp-radius);background:var(--selfp-bg);color:var(--selfp-fg);font:inherit;font-size:.92em;text-align:start;overflow:hidden;box-sizing:border-box}
.selfp-poll button.selfp-poll-opt{cursor:pointer}
.selfp-poll button.selfp-poll-opt:hover{border-color:color-mix(in srgb,var(--selfp-accent) 55%,var(--selfp-border))}
.selfp-poll button.selfp-poll-opt:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-poll .selfp-poll-fill{position:absolute;inset:0 auto 0 0;background:color-mix(in srgb,var(--selfp-accent) 16%,transparent)}
.selfp-poll .is-top .selfp-poll-fill{background:color-mix(in srgb,var(--selfp-accent) 30%,transparent)}
.selfp-poll .selfp-poll-text{position:relative;flex:1;min-width:0}
.selfp-poll .is-top .selfp-poll-text{font-weight:600}
.selfp-poll .selfp-poll-n{position:relative;flex:none;color:var(--selfp-muted);font-size:.9em;font-variant-numeric:tabular-nums}
.selfp-poll .is-mine{border-color:var(--selfp-accent)}
.selfp-poll .selfp-poll-mine{position:relative;flex:none;font-size:.8em;font-weight:600;color:var(--selfp-fg)}
.selfp-poll .selfp-poll-mine::before{content:"✓ "}
.selfp-poll .selfp-poll-foot{margin:10px 0 0;font-size:.8em;color:var(--selfp-muted)}
@media (prefers-reduced-motion:no-preference){.selfp-poll .selfp-poll-fill{transition:width .3s ease}}
/* ------------------------------------------------ heatmap */
.selfp-heatmap .selfp-hm{margin:0;font-family:var(--selfp-font);max-width:100%}
.selfp-heatmap .selfp-hm-title{font-weight:650;margin:0 0 8px;color:var(--selfp-heading)}
.selfp-heatmap .selfp-hm-scroll{overflow-x:auto;padding:2px}
.selfp-heatmap .selfp-hm-svg{display:block;outline:none;border-radius:4px}
.selfp-heatmap .selfp-hm-svg:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--selfp-accent) 55%,transparent)}
.selfp-heatmap .selfp-hm-labels{fill:var(--selfp-muted);font-size:9px}
.selfp-heatmap .selfp-hm-l0{--selfp-hm:color-mix(in srgb,var(--selfp-fg) 7%,transparent)}
.selfp-heatmap .selfp-hm-l1{--selfp-hm:color-mix(in srgb,var(--selfp-accent) 28%,var(--selfp-bg))}
.selfp-heatmap .selfp-hm-l2{--selfp-hm:color-mix(in srgb,var(--selfp-accent) 50%,var(--selfp-bg))}
.selfp-heatmap .selfp-hm-l3{--selfp-hm:color-mix(in srgb,var(--selfp-accent) 74%,var(--selfp-bg))}
.selfp-heatmap .selfp-hm-l4{--selfp-hm:var(--selfp-accent)}
.selfp-heatmap .selfp-hm-cell{fill:var(--selfp-hm)}
.selfp-heatmap .selfp-hm-cell.is-out{opacity:.35}
.selfp-heatmap .selfp-hm-cell:hover,.selfp-heatmap .selfp-hm-cell.is-at{stroke:var(--selfp-fg);stroke-width:1.5}
.selfp-heatmap .selfp-hm-foot{display:flex;justify-content:space-between;align-items:center;gap:1em;margin-top:6px;font-size:.78em;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-heatmap .selfp-hm-legend{display:inline-flex;align-items:center;gap:3px}
.selfp-heatmap .selfp-hm-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;background:var(--selfp-hm)}
/* ------------------------------------------------ habit: a row of days per habit, a tick for today */
.selfp-habit .selfp-habit-root{margin:0;max-width:100%;font-family:var(--selfp-font)}
.selfp-habit .selfp-habit-title{font-weight:650;margin:0 0 8px;color:var(--selfp-heading)}
.selfp-habit .selfp-habit-list{display:grid;grid-template-columns:auto auto minmax(0,max-content) auto;align-items:center;gap:6px 10px;margin:0;padding:0;list-style:none}
.selfp-habit .selfp-habit-row{display:contents}
.selfp-habit .selfp-habit-tick{display:inline-grid;place-items:center;width:22px;height:22px;padding:0;border:1.5px solid color-mix(in srgb,var(--selfp-accent) 60%,var(--selfp-border));border-radius:6px;background:var(--selfp-bg);color:var(--selfp-accent-fg);font:700 13px/1 var(--selfp-font);box-sizing:border-box}
.selfp-habit button.selfp-habit-tick{cursor:pointer}
.selfp-habit button.selfp-habit-tick:hover{background:color-mix(in srgb,var(--selfp-accent) 14%,var(--selfp-bg))}
.selfp-habit .selfp-habit-tick[aria-pressed=true],.selfp-habit .selfp-habit-tick[data-done]{background:var(--selfp-accent);border-color:var(--selfp-accent)}
.selfp-habit .selfp-habit-tick:focus-visible,.selfp-habit .selfp-habit-days:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-habit .selfp-habit-name{font-weight:600;font-size:.95em;white-space:nowrap}
.selfp-habit .selfp-habit-scroll{overflow-x:auto;padding:2px}
.selfp-habit .selfp-habit-days{display:block;border-radius:3px}
.selfp-habit .selfp-habit-day{fill:color-mix(in srgb,var(--selfp-fg) 8%,transparent)}
.selfp-habit .selfp-habit-day.is-done{fill:var(--selfp-accent)}
.selfp-habit .selfp-habit-day.is-today{stroke:var(--selfp-fg);stroke-width:1.2;stroke-dasharray:2 1.5}
.selfp-habit .selfp-habit-day:hover,.selfp-habit .selfp-habit-day.is-at{stroke:var(--selfp-fg);stroke-width:1.6;stroke-dasharray:none}
.selfp-habit .selfp-habit-streak{display:inline-flex;gap:.6em;align-items:baseline;white-space:nowrap;font-size:.85em;font-variant-numeric:tabular-nums;color:var(--selfp-muted)}
.selfp-habit .selfp-habit-now.is-on{color:var(--selfp-accent);font-weight:650}
.selfp-habit .selfp-habit-read{margin-top:8px;min-height:1.3em;font-size:.78em;color:var(--selfp-muted)}
@media (prefers-reduced-motion:no-preference){.selfp-habit .selfp-habit-tick{transition:background-color .15s}}
/* ------------------------------------------------ dice: a die button in a sentence */
.selfp.selfp-dice[data-self-plugin]{display:inline-flex;margin:0;vertical-align:baseline;white-space:nowrap}
.selfp-dice .selfp-dice-btn{display:inline-flex;align-items:center;gap:.35em;padding:0 .5em;border:1px solid color-mix(in srgb,var(--selfp-accent) 40%,var(--selfp-border));border-radius:999px;background:color-mix(in srgb,var(--selfp-accent) 9%,var(--selfp-bg));color:inherit;font:inherit;line-height:1.45;cursor:pointer;font-variant-numeric:tabular-nums}
.selfp-dice .selfp-dice-btn:hover{border-color:var(--selfp-accent)}
.selfp-dice .selfp-dice-btn:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-dice .selfp-dice-icon{flex:none;color:var(--selfp-accent)}
.selfp-dice .selfp-dice-label{font-weight:600}
.selfp-dice .selfp-dice-notation{color:var(--selfp-muted);font-size:.9em}
.selfp-dice .selfp-dice-value:empty{display:none}
.selfp-dice .selfp-dice-value{min-width:1.4em;padding:0 .35em;border-radius:5px;background:var(--selfp-accent);color:var(--selfp-accent-fg);font-weight:700;text-align:center}
.selfp-dice.is-rolling .selfp-dice-value{opacity:.75}
@media (prefers-reduced-motion:no-preference){.selfp-dice.is-rolling .selfp-dice-icon{animation:selfp-dice-tumble .45s linear}}
@keyframes selfp-dice-tumble{to{transform:rotate(360deg)}}
@media print{.selfp-dice .selfp-dice-btn{border:0;background:none}}
/* ------------------------------------------------ pick */
.selfp-pick .selfp-pick-root{max-width:34em;margin:0;padding:14px 16px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 6px);background:var(--selfp-panel);font-family:var(--selfp-font)}
.selfp-pick .selfp-pick-title{font-weight:650;color:var(--selfp-heading);margin:0 0 10px}
.selfp-pick .selfp-pick-list{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.selfp-pick .selfp-pick-opt{margin:0;padding:5px 12px;border:1px solid var(--selfp-border);border-radius:999px;background:var(--selfp-bg);font-size:.92em}
.selfp-pick .selfp-pick-opt.is-on{border-color:var(--selfp-accent);background:color-mix(in srgb,var(--selfp-accent) 18%,var(--selfp-bg))}
.selfp-pick .selfp-pick-opt.is-picked{border-color:var(--selfp-accent);background:var(--selfp-accent);color:var(--selfp-accent-fg);font-weight:650}
.selfp-pick .is-shuffling .selfp-pick-opt:not(.is-on){opacity:.7}
.selfp-pick .selfp-pick-foot{display:flex;align-items:center;gap:12px;margin-top:12px}
.selfp-pick .selfp-pick-btn{padding:5px 14px;border:1px solid var(--selfp-accent);border-radius:var(--selfp-radius);background:var(--selfp-accent);color:var(--selfp-accent-fg);font:inherit;font-size:.9em;font-weight:600;cursor:pointer}
.selfp-pick .selfp-pick-btn:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:2px}
.selfp-pick .selfp-pick-read{font-size:.85em;color:var(--selfp-muted)}
@media (prefers-reduced-motion:no-preference){.selfp-pick .selfp-pick-opt{transition:background-color .08s,border-color .08s}}
/* ------------------------------------------------ tikz */
.selfp-tikz .selfp-tikz-canvas{color:var(--selfp-fg)}
.selfp-tikz .selfp-tikz-svg{display:block;overflow:visible;color:inherit}
.selfp-tikz .selfp-tikz-note{margin:6px 2px 0;font:12px/1.4 var(--selfp-font);color:var(--selfp-muted)}
/* ------------------------------------------------ calc: sums in plain lines, results after the = */
.selfp-calc:not([kind=inline]){display:block;margin:1em 0;padding:0;border:0;background:none;white-space:normal;font:inherit;color:inherit}
.selfp-calc .selfp-calc-root{margin:0;max-width:40em;padding:10px 14px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel)}
.selfp-calc .selfp-calc-title{font-weight:650;color:var(--selfp-heading);margin:0 0 6px;font-family:var(--selfp-font)}
.selfp-calc .selfp-calc-lines{font:14px/1.7 var(--selfp-mono);font-variant-numeric:tabular-nums}
.selfp-calc .selfp-calc-line{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 .5em;min-height:1.7em;white-space:pre-wrap}
.selfp-calc .selfp-calc-line.is-comment,.selfp-calc .selfp-calc-line.is-text{color:var(--selfp-muted)}
.selfp-calc .selfp-calc-eq{color:var(--selfp-muted)}
.selfp-calc .selfp-calc-result{font-weight:700;color:var(--selfp-accent)}
.selfp-calc .selfp-calc-line.is-input{align-items:center;gap:0 .8em;min-height:2.3em;font-family:var(--selfp-font);border-radius:var(--selfp-radius);margin:0 -.5em;padding:0 .5em;transition:background .15s}
.selfp-calc .selfp-calc-line.is-giving{background:color-mix(in srgb,var(--selfp-accent) 10%,transparent)}
.selfp-calc .selfp-calc-name{flex:0 0 9em;overflow-wrap:anywhere}
.selfp-calc .selfp-calc-box{box-sizing:border-box;width:9em;margin:0;padding:.15em .5em;font:inherit;font-family:var(--selfp-mono);font-variant-numeric:tabular-nums;text-align:right;color:var(--selfp-fg);background:var(--selfp-bg);border:1px solid var(--selfp-border);border-radius:var(--selfp-radius)}
.selfp-calc .selfp-calc-box:focus-visible,.selfp-calc .selfp-calc-result.is-pulled:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:1px}
.selfp-calc .selfp-calc-slider{flex:1 1 8em;min-width:6em;height:20px;margin:0;appearance:none;background:none;cursor:pointer;touch-action:pan-y}
.selfp-calc .selfp-calc-slider::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(to right,var(--selfp-accent) var(--at,0%),var(--selfp-border) var(--at,0%))}
.selfp-calc .selfp-calc-slider::-moz-range-track{height:4px;border-radius:2px;background:var(--selfp-border)}
.selfp-calc .selfp-calc-slider::-moz-range-progress{height:4px;border-radius:2px;background:var(--selfp-accent)}
.selfp-calc .selfp-calc-slider::-webkit-slider-thumb{appearance:none;width:16px;height:16px;margin-top:-6px;border:2px solid var(--selfp-accent);border-radius:50%;background:var(--selfp-bg)}
.selfp-calc .selfp-calc-slider::-moz-range-thumb{box-sizing:border-box;width:16px;height:16px;border:2px solid var(--selfp-accent);border-radius:50%;background:var(--selfp-bg)}
.selfp-calc .selfp-calc-tick{display:inline-flex;align-items:center;gap:.6em;cursor:pointer}
.selfp-calc .selfp-calc-tick input{width:16px;height:16px;margin:0;accent-color:var(--selfp-accent)}
.selfp-calc .selfp-calc-result.is-pulled{padding:0 .35em;margin-left:-.35em;border-radius:4px;cursor:ew-resize;touch-action:none;user-select:none;-webkit-user-select:none;background:linear-gradient(currentColor,currentColor) .35em 100%/calc(100% - .7em) 1px no-repeat}
.selfp-calc .selfp-calc-result.is-pulled:hover,.selfp-calc .selfp-calc-result.is-held{background-color:color-mix(in srgb,var(--selfp-accent) 14%,transparent)}
.selfp-calc .selfp-calc-say{margin:6px 0 0;font:13px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-calc .selfp-calc-say:empty{display:none}
.selfp-calc .selfp-calc-note{font-family:var(--selfp-font);font-size:.85em;font-style:italic;color:var(--selfp-muted)}
.selfp.selfp-calc[kind=inline]{display:inline;margin:0;padding:0;border:0;background:none;font:inherit;white-space:nowrap}
.selfp-calc .selfp-calc-inline{padding:0 .3em;border-radius:4px;background:color-mix(in srgb,var(--selfp-accent) 11%,transparent);font-weight:650;font-variant-numeric:tabular-nums}
.selfp-calc[data-error] .selfp-calc-inline{background:none;font-weight:inherit;text-decoration:underline dotted var(--selfp-muted)}
@media print{.selfp-calc .selfp-calc-root{border:0;padding:0;background:none}.selfp-calc .selfp-calc-slider{display:none}.selfp-calc .selfp-calc-box{border:0;padding:0;background:none}}
/* ------------------------------------------------ secret: an encrypted block, locked or open */
.selfp.selfp-secret{white-space:normal}
.selfp-secret .selfp-secret-root{margin:0;padding:10px 14px 12px;border:1px solid var(--selfp-border);border-radius:calc(var(--selfp-radius) + 4px);background:var(--selfp-panel)}
.selfp-secret .selfp-secret-root[data-state=locked]{border-style:dashed}
.selfp-secret .selfp-secret-head{display:flex;align-items:center;gap:8px;min-height:28px;font:13.5px/1.4 var(--selfp-font);color:var(--selfp-muted)}
.selfp-secret .selfp-secret-icon{flex:none;color:var(--selfp-accent)}
.selfp-secret .selfp-secret-status{flex:1;min-width:0}
.selfp-secret .selfp-secret-tools{display:flex;gap:6px}
.selfp-secret .selfp-secret-form{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.selfp-secret .selfp-secret-form[hidden]{display:none}
.selfp-secret .selfp-secret-pass{flex:1 1 14em;min-width:0;max-width:22em;padding:4px 8px;border:1px solid var(--selfp-border);border-radius:var(--selfp-radius);background:var(--selfp-bg);color:var(--selfp-fg);font:13.5px var(--selfp-font)}
.selfp-secret .selfp-secret-pass:focus-visible,.selfp-secret .selfp-secret-btn:focus-visible{outline:2px solid var(--selfp-accent);outline-offset:1px}
.selfp-secret .selfp-secret-btn{padding:3px 12px;border:1px solid var(--selfp-border);border-radius:var(--selfp-radius);background:var(--selfp-bg);color:var(--selfp-fg);font:600 12.5px/1.5 var(--selfp-font);cursor:pointer}
.selfp-secret .selfp-secret-btn.selfp-secret-primary{border-color:var(--selfp-accent);background:var(--selfp-accent);color:var(--selfp-accent-fg)}
.selfp-secret .selfp-secret-btn[disabled]{opacity:.6;cursor:default}
.selfp-secret .selfp-secret-error{margin:6px 0 0;font:13px/1.4 var(--selfp-font);color:var(--selfp-danger)}
.selfp-secret .selfp-secret-error:empty{display:none}
.selfp-secret .selfp-secret-root:not([data-state=locked]) .selfp-secret-body{margin-top:10px}
@media print{.selfp-secret .selfp-secret-form,.selfp-secret .selfp-secret-tools{display:none}}
`;
