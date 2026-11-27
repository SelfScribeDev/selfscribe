// The thank-you page (D266): Stripe sends a donor here with `?session=cs_…`. The key service
// (tools/supporter-keys) checks with Stripe that the session is paid and answers with its
// supporter key, the same key every time, so this page's address shows it again later.

interface Answer {
  key?: string;
  name?: string;
  error?: string;
}

export async function setupThanks(): Promise<void> {
  const box = document.querySelector<HTMLElement>('.thanks-key[data-keys]');
  if (!box) return;
  const status = box.querySelector<HTMLElement>('[data-thanks-status]');
  const say = (text: string): void => {
    if (status) status.textContent = text;
  };
  const session = new URLSearchParams(location.search).get('session') ?? '';
  if (!/^cs_(?:test|live)_[A-Za-z0-9]+$/.test(session)) {
    say('This page shows your supporter key after a donation. Open the address you kept after donating, or reply to your receipt from Stripe for it.');
    return;
  }
  let answer: Answer;
  let ok: boolean;
  try {
    const res = await fetch(`${box.dataset['keys'] ?? ''}/key?session=${encodeURIComponent(session)}`, { cache: 'no-store' });
    ok = res.ok;
    answer = (await res.json()) as Answer;
  } catch {
    say('The key service could not be reached. Check your connection, then reload this page.');
    return;
  }
  const key = answer.key;
  if (!ok || !key) {
    say(answer.error ?? 'Your key could not be fetched just now. Reload this page in a minute.');
    return;
  }
  const got = box.querySelector<HTMLElement>('[data-thanks-got]');
  const code = box.querySelector<HTMLElement>('[data-thanks-key]');
  const name = box.querySelector<HTMLElement>('[data-thanks-name]');
  const copy = box.querySelector<HTMLButtonElement>('[data-thanks-copy]');
  const open = box.querySelector<HTMLAnchorElement>('[data-thanks-open]');
  if (code) code.textContent = key;
  if (name) name.textContent = answer.name ? `Thank you, ${answer.name}. Here is your supporter key:` : 'Thank you. Here is your supporter key:';
  // The app answers selfscriber:// links on Windows once it has run (D143).
  if (open) open.href = `selfscriber://activate/${encodeURIComponent(key)}`;
  copy?.addEventListener('click', () => {
    void navigator.clipboard.writeText(key).then(
      () => {
        copy.textContent = 'Copied';
        window.setTimeout(() => (copy.textContent = 'Copy the key'), 1600);
      },
      () => {
        // No clipboard here: select the key, so Ctrl+C copies it.
        if (code) window.getSelection()?.selectAllChildren(code);
        copy.textContent = 'Press Ctrl+C to copy';
      },
    );
  });
  say('');
  if (status) status.hidden = true;
  if (got) got.hidden = false;
}
