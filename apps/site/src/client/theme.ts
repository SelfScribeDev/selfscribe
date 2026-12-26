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

/** A menu of the top bar's sections and Download, for a page with no page list. */
function quickMenu(): HTMLElement {
  const nav = document.createElement('nav');
  nav.className = 'quick-menu';
  nav.id = 'site-menu';
  nav.setAttribute('aria-label', 'Sections');
  for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('.topnav a, .topbar .top-link'))) {
    const link = a.cloneNode(true) as HTMLAnchorElement;
    // Without the top bar's classes, which a narrow screen hides.
    link.removeAttribute('data-fold');
    link.removeAttribute('class');
    nav.append(link);
  }
  document.body.append(nav);
  return nav;
}

/** The page list as a menu on narrow screens: the top bar's button opens and closes it. */
export function setupMenu(): void {
  const button = document.getElementById('menu-toggle');
  if (!button) return;
  // Pages without a page list (the front page, the playground, the gallery) get a short menu of
  // the sections: the top bar's own links, which fold away on a narrow screen.
  const menu = document.getElementById('site-menu') ?? quickMenu();
  const set = (open: boolean): void => {
    document.body.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', String(open));
  };
  button.addEventListener('click', () => set(!document.body.classList.contains('menu-open')));
  menu.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest('a')) set(false);
  });
  // A click outside the short menu closes it (the page list covers the page, so it needs none).
  if (menu.classList.contains('quick-menu')) {
    document.addEventListener('click', (e) => {
      const t = e.target as Node | null;
      if (document.body.classList.contains('menu-open') && t && !menu.contains(t) && !button.contains(t)) set(false);
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('menu-open')) {
      set(false);
      button.focus();
    }
  });
}
