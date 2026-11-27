// Entry for the Examples page: everything the documentation pages do (theme toggle, copy
// buttons, cross-links), plus hydrating the rendered examples with the host plugin catalog, the
// same client plugins the editor uses (D73). Each example sits in a declarative shadow root;
// hydration runs inside it when it scrolls near the viewport. Nothing is fetched by a document:
// the plugins load their own libraries from this site's bundle, and embeds wait for a click (D74).

import './docs.ts';
import { hydrate, registerPlugin } from 'selfscribe/client';
import { catalog, readPlugin } from 'selfscribe-plugins';

function registerCatalog(): void {
  for (const info of catalog) {
    // Defaults, as a fresh editor has them; the site has no host services (LaTeX falls back).
    const { settings } = readPlugin(info, () => null);
    try {
      registerPlugin(info.create({ settings, host: {} }));
    } catch (error) {
      console.warn(`selfscribe: plugin '${info.name}' failed to start`, error);
    }
  }
}

function hydrateWhenNear(): void {
  const hosts = Array.from(document.querySelectorAll<HTMLElement>('.ex-rendered .preview-host'));
  const run = (host: HTMLElement): void => {
    const root = host.shadowRoot;
    if (!root || host.dataset['hydrated']) return;
    host.dataset['hydrated'] = 'pending';
    void hydrate(root).then(() => {
      host.dataset['hydrated'] = 'done';
    });
  };
  if (typeof IntersectionObserver !== 'function') {
    hosts.forEach(run);
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        run(e.target as HTMLElement);
      }
    },
    { rootMargin: '600px 0px' },
  );
  hosts.forEach((h) => io.observe(h));
}

/** What the gallery is narrowed to: a category (or the rulebooks), a kind, a level and a word of the Uses menu. */
interface Filter {
  category: string;
  kind: string | null;
  level: string | null;
  use: string | null;
}

/** A card's tags, from its attributes (examples-page.ts `exampleCard`); a rulebook has none. */
function tagsOf(card: HTMLElement): { category: string; kind: string | null; level: string | null; words: string[] } {
  const d = card.dataset;
  return { category: d['category'] ?? '', kind: d['kind'] ?? null, level: d['level'] ?? null, words: d['words'] ? d['words'].split('|') : [] };
}

/** Whether a card passes the filters, all but `skip` (to count what choosing it would give). */
function passes(card: HTMLElement, f: Filter, skip?: keyof Filter): boolean {
  const t = tagsOf(card);
  if (skip !== 'category' && f.category !== 'all' && t.category !== f.category) return false;
  if (skip !== 'kind' && f.kind && t.kind !== f.kind) return false;
  if (skip !== 'level' && f.level && t.level !== f.level) return false;
  if (skip !== 'use' && f.use && !t.words.includes(f.use)) return false;
  return true;
}

/**
 * The gallery's filters, together: the categories (one part, or the rulebooks, or every part),
 * then a kind, a level and the Uses menu, which narrow the cards inside the parts and leave out
 * the featured part. Every count says what choosing it would show, given the other filters.
 */
function setupFilters(): void {
  const categories = Array.from(document.querySelectorAll<HTMLButtonElement>('.ex-filters .ex-filter'));
  const toggles = Array.from(document.querySelectorAll<HTMLButtonElement>('.ex-tags .ex-tag'));
  const select = document.querySelector<HTMLSelectElement>('select[data-uses]');
  const clear = document.querySelector<HTMLButtonElement>('[data-clear]');
  const none = document.querySelector<HTMLElement>('[data-none]');
  const groups = Array.from(document.querySelectorAll<HTMLElement>('.ex-group[data-group]'));
  // Each card once: the featured part repeats some, and is shown only with no kind, level or use.
  const cards = Array.from(document.querySelectorAll<HTMLElement>('.ex-group:not([data-group="featured"]) .ex-card'));
  const f: Filter = { category: 'all', kind: null, level: null, use: null };

  const setCount = (el: Element | null, n: number): void => {
    const c = el?.querySelector('.ex-count');
    if (c) c.textContent = String(n);
  };
  const apply = (): void => {
    const tags = !!(f.kind || f.level || f.use);
    for (const b of categories) b.setAttribute('aria-pressed', String((b.dataset['filter'] ?? 'all') === f.category));
    for (const b of toggles) b.setAttribute('aria-pressed', String(f[b.dataset['tag'] as 'kind' | 'level'] === b.dataset['value']));
    if (clear) clear.hidden = !tags;
    // The cards, and the parts with something left in them.
    for (const g of groups) {
      const key = g.dataset['group'] ?? '';
      let shown = 0;
      for (const card of Array.from(g.querySelectorAll<HTMLElement>('.ex-card'))) {
        const ok = key === 'featured' ? !tags : passes(card, f);
        card.hidden = !ok;
        if (ok) shown++;
      }
      g.hidden = shown === 0 || (f.category !== 'all' && key !== f.category) || (key === 'featured' && (tags || f.category !== 'all'));
      if (key !== 'featured') setCount(g.querySelector('.ex-group-title'), shown);
    }
    if (none) none.hidden = groups.some((g) => !g.hidden);
    // What each choice would show.
    const all = cards.filter((c) => passes(c, f, 'category'));
    for (const b of categories) {
      const id = b.dataset['filter'] ?? 'all';
      setCount(b, id === 'all' ? all.filter((c) => c.dataset['category'] !== 'rulebook').length : all.filter((c) => c.dataset['category'] === id).length);
    }
    for (const b of toggles) {
      const tag = b.dataset['tag'] as 'kind' | 'level';
      const n = cards.filter((c) => passes(c, f, tag) && tagsOf(c)[tag] === b.dataset['value']).length;
      setCount(b, n);
      b.dataset['n'] = String(n);
    }
    if (select) {
      select.value = f.use ?? '';
      select.classList.toggle('ex-uses-on', !!f.use);
      for (const o of Array.from(select.options)) {
        if (!o.value) continue;
        const n = cards.filter((c) => passes(c, f, 'use') && tagsOf(c).words.includes(o.value)).length;
        const label = o.dataset['label'] ?? o.value;
        // The chosen one says its group, as the closed menu shows it ("Uses: Board", "For: Work").
        o.textContent = o.value === f.use ? `${(o.parentElement as HTMLOptGroupElement | null)?.label ?? 'Uses'}: ${label}` : `${label} (${n})`;
        o.disabled = n === 0 && o.value !== f.use;
      }
    }
  };

  for (const b of categories) {
    b.addEventListener('click', () => {
      f.category = b.dataset['filter'] ?? 'all';
      apply();
    });
  }
  for (const b of toggles) {
    b.addEventListener('click', () => {
      const tag = b.dataset['tag'] as 'kind' | 'level';
      const v = b.dataset['value'] ?? null;
      f[tag] = f[tag] === v ? null : v;
      apply();
    });
  }
  select?.addEventListener('change', () => {
    f.use = select.value || null;
    apply();
  });
  clear?.addEventListener('click', () => {
    f.kind = f.level = f.use = null;
    apply();
    // Clear goes away with the filters: the keyboard's place moves to the first toggle.
    toggles[0]?.focus();
  });
  document.querySelector('[data-reset]')?.addEventListener('click', () => {
    f.category = 'all';
    f.kind = f.level = f.use = null;
    apply();
  });
  apply();
}

registerCatalog();
hydrateWhenNear();
setupFilters();
