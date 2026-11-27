// The donate page (donate.html). Selfscribe is free, every feature of it; a donation helps pay
// for code signing and the domain. The donation link lives here, in one place, and the app's
// Help › Donate… opens the page.

import { escapeAttr } from './html.ts';

/**
 * The donation link (a Stripe Payment Link), or empty while donations are not open. Empty, the
 * page says donations open soon and shows no button.
 */
export const DONATE_URL = '';

/** The page's Donate button, or the line that says donations open soon. */
export function donateBox(url: string = DONATE_URL): string {
  if (!url) return '<p class="donate-soon" data-donate-soon>Donations open soon.</p>';
  return `<p class="donate"><a class="cta cta-primary" href="${escapeAttr(url)}" rel="noopener" data-donate>Donate <span aria-hidden="true">→</span></a></p>`;
}

/** Pages the donate page took the place of; their old addresses lead to it. */
export const DONATE_REPLACES: readonly string[] = ['pricing', 'costs', 'refunds', 'thanks'];

/** The `_redirects` lines (Cloudflare Pages, Netlify) that send those addresses to donate.html. */
export function donateRedirects(): string {
  return DONATE_REPLACES.flatMap((name) => [`/${name}.html /donate.html 301`, `/${name} /donate.html 301`])
    .map((line) => `${line}\n`)
    .join('');
}
