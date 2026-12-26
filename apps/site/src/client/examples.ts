// Entry for the Examples page: everything the documentation pages do (theme toggle, copy
// buttons, cross-links), plus hydrating the rendered examples with the host plugin catalog, the
// same client plugins the editor uses (D73). Each example sits in a declarative shadow root;
// hydration runs inside it when it scrolls near the viewport. Nothing is fetched by a document:
// the plugins load their own libraries from this site's bundle, and embeds wait for a click (D74).

import './docs.ts';
import { hydrate, registerPlugin } from 'selfscribe/client';
import { catalog, readPlugin } from 'selfscribe-plugins';
import { exampleText, fileJumps, liveExample } from './live-example.ts';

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
  // An example's own page answers clicks that write to the file (a vote, a switch); the
  // gallery's small pictures stay still.
  const text = exampleText();
  const run = (host: HTMLElement): void => {
    const root = host.shadowRoot;
    if (!root || host.dataset['hydrated']) return;
    host.dataset['hydrated'] = 'pending';
    const edits = text !== null && host.closest('.ex-page') ? liveExample(host, text) : undefined;
    void hydrate(root, edits ? { edits } : {}).then(() => {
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

/** What the gallery is narrowed to: a category (or the rulebooks), and one choice of the menu (`kind:…`, `level:…`, `word:…`). */
interface Filter {
  category: string;
  narrow: string | null;
}

/** Whether a card has the menu's choice (examples-page.ts `exampleCard` puts the tags on it). */
function hasTag(card: HTMLElement, choice: string): boolean {
  const at = choice.indexOf(':');
  const tag = choice.slice(0, at);
  const value = choice.slice(at + 1);
  const d = card.dataset;
  if (tag === 'kind') return d['kind'] === value;
  if (tag === 'level') return d['level'] === value;
  return (d['words'] ?? '').split('|').includes(value);
}

/**
 * The gallery's filters: a category shows its part (or the rulebooks, or every part), and the
 * menu narrows the cards inside the parts and leaves out the featured part. Each choice in the
 * menu counts what it would show in the category chosen.
 */
function setupFilters(): void {
  const categories = Array.from(document.querySelectorAll<HTMLButtonElement>('.ex-filters .ex-filter'));
  const select = document.querySelector<HTMLSelectElement>('select[data-narrow]');
  const none = document.querySelector<HTMLElement>('[data-none]');
  const groups = Array.from(document.querySelectorAll<HTMLElement>('.ex-group[data-group]'));
  // Each card once: the featured part repeats some.
  const cards = Array.from(document.querySelectorAll<HTMLElement>('.ex-group:not([data-group="featured"]) .ex-card'));
  const f: Filter = { category: 'all', narrow: null };
  const inCategory = (c: HTMLElement): boolean => (f.category === 'all' ? c.dataset['category'] !== 'rulebook' : c.dataset['category'] === f.category);

  const apply = (): void => {
    for (const b of categories) b.setAttribute('aria-pressed', String((b.dataset['filter'] ?? 'all') === f.category));
    for (const g of groups) {
      const key = g.dataset['group'] ?? '';
      let shown = 0;
      for (const card of Array.from(g.querySelectorAll<HTMLElement>('.ex-card'))) {
        const ok = key === 'featured' || !f.narrow || hasTag(card, f.narrow);
        card.hidden = !ok;
        if (ok) shown++;
      }
      g.hidden = shown === 0 || (f.category !== 'all' && key !== f.category) || (key === 'featured' && (!!f.narrow || f.category !== 'all'));
    }
    if (none) none.hidden = groups.some((g) => !g.hidden);
    if (select) {
      select.value = f.narrow ?? '';
      select.classList.toggle('ex-narrow-on', !!f.narrow);
      for (const o of Array.from(select.options)) {
        if (!o.value) continue;
        const n = cards.filter((c) => inCategory(c) && hasTag(c, o.value)).length;
        const label = o.dataset['label'] ?? o.value;
        o.textContent = o.value === f.narrow ? label : `${label} (${n})`;
        o.disabled = n === 0 && o.value !== f.narrow;
      }
    }
  };

  // Picked while scrolled down, the shorter gallery would leave the reader at the footer: back
  // to its top, just under the filter bar that stays on screen.
  const toTop = (): void => {
    const shelf = document.querySelector<HTMLElement>('.ex-shelf');
    if (!shelf) return;
    const under = document.querySelector('.ex-bar')?.getBoundingClientRect().bottom ?? 0;
    const top = shelf.getBoundingClientRect().top;
    if (top < under) window.scrollTo({ top: top + window.scrollY - under - 8 });
  };
  for (const b of categories) {
    b.addEventListener('click', () => {
      f.category = b.dataset['filter'] ?? 'all';
      apply();
      toTop();
    });
  }
  select?.addEventListener('change', () => {
    f.narrow = select.value || null;
    apply();
    toTop();
  });
  document.querySelector('[data-reset]')?.addEventListener('click', () => {
    f.category = 'all';
    f.narrow = null;
    apply();
  });
  apply();
}

registerCatalog();
hydrateWhenNear();
setupFilters();
fileJumps();
