// The page variables a document's `set currency` and `set dates` give its data views (D82). The
// engine's own page writes `€960`, but a table the browser draws over it reads the currency
// from its page, as in the app and the embed: so every preview's page carries them, on the
// built pages and in each live preview.

import { viewPageVars } from 'selfscribe-plugins/core';

type Settings = { values: readonly (readonly [string, string])[] } | null | undefined;

/** The variables for a document's settings: `--self-currency` and `--self-dates`, when it sets them. */
export function pageVars(settings: Settings): Record<string, string> {
  return viewPageVars((key) => {
    let found: string | null = null;
    for (const [k, v] of settings?.values ?? []) if (k === key) found = v.trim() || null;
    return found;
  });
}

/** The same as the text of a `style` attribute (to be escaped as one). */
export function pageVarsStyle(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([k, v]) => `${k}: ${v}`)
    .join('; ');
}

/** Puts them on a preview's page, taking away the ones an earlier render set and this one does not. */
export function applyPageVars(el: HTMLElement, vars: Record<string, string>): void {
  for (let i = el.style.length - 1; i >= 0; i--) {
    const name = el.style.item(i);
    if (name.startsWith('--self-') && !(name in vars)) el.style.removeProperty(name);
  }
  for (const [k, v] of Object.entries(vars)) if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v);
}
