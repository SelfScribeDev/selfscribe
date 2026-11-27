// Light and dark: the system preference unless the reader chose one (stored locally). The
// choice is `data-theme` on <html>; a tiny inline script in <head> applies it before paint.

const KEY = 'self-site-theme';
const EVENT = 'self-theme';

const media = (): MediaQueryList | null =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

export function isDark(): boolean {
  const t = document.documentElement.getAttribute('data-theme');
  if (t === 'dark' || t === 'light') return t === 'dark';
  return media()?.matches ?? false;
}

/** Calls `cb` whenever the effective theme changes (toggle or system). */
export function onThemeChange(cb: (dark: boolean) => void): void {
  document.addEventListener(EVENT, () => cb(isDark()));
  media()?.addEventListener('change', () => cb(isDark()));
}

export function setupThemeToggle(): void {
  const button = document.getElementById('theme-toggle');
  if (!button) return;
  const sync = () => button.setAttribute('aria-pressed', String(isDark()));
  sync();
  button.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // storage blocked: the choice lasts for this page only
    }
    sync();
    document.dispatchEvent(new Event(EVENT));
  });
  media()?.addEventListener('change', sync);
}

/** The page list as a menu on narrow screens: the top bar's button opens and closes it. */
export function setupMenu(): void {
  const button = document.getElementById('menu-toggle');
  const menu = document.getElementById('site-menu');
  if (!button) return;
  if (!menu) {
    // Pages without a page list (the front page, the playground) send the button to the guide.
    button.addEventListener('click', () => location.assign('guide-getting-started.html'));
    return;
  }
  const set = (open: boolean): void => {
    document.body.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => set(!document.body.classList.contains('menu-open')));
  menu.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest('a')) set(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('menu-open')) {
      set(false);
      button.focus();
    }
  });
}
