/* sources: a citation stays part of its sentence, in the page's own type, its number a quiet link; the list is the page's prose too, numbers hung in a column, back-links small after each entry. */
export const CSS = `
span.selfp.selfp-sources[data-self-plugin]{display:inline;margin:0;white-space:normal}
.selfp-sources a.selfp-src-ref{color:var(--doc-link,var(--selfp-accent));text-decoration:none;border-radius:3px}
.selfp-sources a.selfp-src-ref:hover{text-decoration:underline;text-underline-offset:2px}
.selfp-sources a.selfp-src-ref:target{background:color-mix(in srgb,var(--selfp-accent) 22%,transparent);box-shadow:0 0 0 2px color-mix(in srgb,var(--selfp-accent) 22%,transparent)}
.selfp-sources .selfp-src-bad{color:var(--ui-danger,#d64545);text-decoration:underline wavy color-mix(in srgb,var(--ui-danger,#d64545) 70%,transparent);text-underline-offset:3px;cursor:help}
.selfp-sources .selfp-src-sup{font-size:.72em;line-height:0;vertical-align:super}
div.selfp.selfp-sources[data-self-plugin]{margin:.8em 0 1.4em;font:inherit;color:inherit}
.selfp-sources .selfp-src-title{margin:0 0 .5em;font:650 .78em/1.4 var(--selfp-font);letter-spacing:.06em;text-transform:uppercase;color:var(--selfp-muted)}
.selfp-sources .selfp-src-list{list-style:none;margin:0;padding:0;font-size:.93em;line-height:1.5;text-align:left;hyphens:manual}
.selfp-sources .selfp-src-entry{display:grid;grid-template-columns:2.3em minmax(0,1fr);column-gap:.45em;margin:0 0 .5em;padding:.15em .3em .15em 0;border-radius:5px;transition:background .3s}
.selfp-sources .selfp-src-list.is-superscript .selfp-src-entry{grid-template-columns:1.6em minmax(0,1fr)}
.selfp-sources .selfp-src-list.is-author-year .selfp-src-entry{display:block;padding-left:1.8em;text-indent:-1.8em}
.selfp-sources .selfp-src-entry:target{background:color-mix(in srgb,var(--selfp-accent) 11%,transparent)}
.selfp-sources .selfp-src-num{text-align:right;color:var(--selfp-muted);font-variant-numeric:tabular-nums}
.selfp-sources .selfp-src-text{min-width:0;overflow-wrap:anywhere}
.selfp-sources .selfp-src-text a{color:var(--doc-link,var(--selfp-accent))}
.selfp-sources .selfp-src-back{white-space:nowrap;font-size:.85em;color:var(--selfp-muted);text-indent:0}
.selfp-sources .selfp-src-back a{color:var(--selfp-muted);text-decoration:none;padding:0 .15em;border-radius:3px}
.selfp-sources .selfp-src-back a:hover{color:var(--doc-link,var(--selfp-accent));text-decoration:underline}
.selfp-sources .selfp-src-entry.is-uncited{color:color-mix(in srgb,var(--selfp-fg) 72%,var(--selfp-bg))}
.selfp-sources .selfp-src-note{font-size:.85em;font-style:italic;color:var(--selfp-muted)}
.selfp-sources .selfp-src-empty{margin:0;font-style:italic;color:var(--selfp-muted)}
@media print{.selfp-sources.selfp-src-block{break-inside:auto}.selfp-sources .selfp-src-entry{break-inside:avoid}.selfp-sources .selfp-src-back{display:none}.selfp-sources a.selfp-src-ref,.selfp-sources .selfp-src-text a{color:inherit}}
`;
