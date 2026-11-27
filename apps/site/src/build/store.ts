// Where people donate and where they get their supporter key (D266), in one place. Both are
// public addresses, set once when the Stripe Payment Link and the key service exist
// (docs/RELEASING.md). The app's donate button goes to the pricing page, so it follows too.

/**
 * The Stripe Payment Link (Managed Payments, $29 suggested). Its "after payment" page is
 * `https://selfscribe.dev/thanks.html?session={CHECKOUT_SESSION_ID}`. Empty until it exists:
 * the pricing page's Donate button then goes to the download page, and the build warns.
 */
export const CHECKOUT_URL = '';

/** The supporter key service (tools/supporter-keys), which the thank-you page asks for the key. */
export const KEYS_URL = 'https://keys.selfscribe.dev';
