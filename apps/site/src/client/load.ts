// The page scripts' loader, inlined into every page's head (scripts/build.ts). The client is
// bundled as AMD chunks (vite.config.ts) rather than ES modules because a browser will not run
// module scripts from a page opened as a file: it treats file:// as a foreign origin. Classic
// scripts load from anywhere, so the site works the same from a web server and from disk, and the
// plugins' big libraries (Mermaid, KaTeX) still load only when a page needs them.
//
// A classic script with no imports. `__ssMain(entry)` loads the entry and every chunk it needs,
// then runs them once the page is parsed, as a module script would. Chunks call `__ssDefine`, a
// name of our own, so a library inside a chunk that looks for an AMD `define` does not find one.
// `__ssUrl` resolves a bundled file (a worker, the engine's WASM) next to the chunks.

(function () {
  type Factory = (...args: unknown[]) => unknown;
  interface Mod {
    url: string;
    deps: string[];
    factory: Factory | null;
    exports: Record<string, unknown>;
    /** 0 loaded, 1 running (met again only through a cycle), 2 done. */
    state: 0 | 1 | 2;
    loaded: Promise<Mod>;
  }
  type Require = ((ids: string[], ok: (...m: unknown[]) => void, fail?: (e: unknown) => void) => void) & { toUrl: (p: string) => string };

  const mods: Record<string, Mod> = {};
  let base = document.baseURI;
  const special = (d: string): boolean => d === 'require' || d === 'exports' || d === 'module';
  const resolve = (id: string, from: string): string => new URL(/\.js$/.test(id) ? id : `${id}.js`, from).href;

  function fetchOne(url: string): Promise<Mod> {
    const had = mods[url];
    if (had) return had.loaded;
    const m = { url, deps: [], factory: null, exports: {}, state: 0 } as unknown as Mod;
    mods[url] = m;
    m.loaded = new Promise<Mod>((ok, fail) => {
      const s = document.createElement('script');
      s.src = url;
      // The chunk has called __ssDefine by the time it has loaded.
      s.onload = () => ok(m);
      s.onerror = () => fail(new Error(`Could not load ${url}`));
      document.head.append(s);
    });
    return m.loaded;
  }

  /** Loads `url` and everything it imports, without running any of it. */
  function loadTree(url: string, seen: Record<string, true>): Promise<unknown> {
    if (seen[url]) return Promise.resolve();
    seen[url] = true;
    return fetchOne(url).then((m) => Promise.all(m.deps.filter((d) => !special(d)).map((d) => loadTree(resolve(d, url), seen))));
  }

  /** Runs a loaded chunk after what it imports; a chunk met again through a cycle gives what it has so far. */
  function run(m: Mod | undefined): Record<string, unknown> {
    if (!m) throw new Error('A chunk was not loaded');
    if (m.state) return m.exports;
    m.state = 1;
    const args = m.deps.map((d) => {
      if (d === 'exports') return m.exports;
      if (d === 'module') return { id: m.url, uri: m.url, exports: m.exports };
      if (d === 'require') return localRequire(m.url);
      return run(mods[resolve(d, m.url)]);
    });
    const out = m.factory ? m.factory(...args) : undefined;
    if (out !== undefined && !m.deps.includes('exports')) m.exports = out as Record<string, unknown>;
    m.state = 2;
    return m.exports;
  }

  /** A chunk's `require`: what its dynamic imports call. */
  function localRequire(from: string): Require {
    const req = ((ids, ok, fail) => {
      const urls = ids.map((id) => resolve(id, from));
      const seen: Record<string, true> = {};
      Promise.all(urls.map((u) => loadTree(u, seen)))
        .then(() => ok(...urls.map((u) => run(mods[u]))))
        .catch(
          fail ??
            ((e: unknown) => {
              console.error(e);
            }),
        );
    }) as Require;
    req.toUrl = (p) => resolve(p, from);
    return req;
  }

  const w = window as unknown as Record<string, unknown>;
  w['__ssDefine'] = (deps: string[] | Factory, factory?: Factory): void => {
    const script = document.currentScript as HTMLScriptElement | null;
    const m = script?.src ? mods[script.src] : undefined;
    if (!m) return;
    if (typeof deps === 'function') {
      m.factory = deps;
      return;
    }
    m.deps = deps;
    m.factory = factory ?? null;
  };
  w['__ssUrl'] = (p: string): string => new URL(p, base).href;
  w['__ssMain'] = (entry: string): void => {
    const url = new URL(entry, document.baseURI).href;
    base = url;
    const parsed = new Promise<void>((ok) => {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => ok(), { once: true });
      else ok();
    });
    loadTree(url, {})
      .then(() => parsed)
      .then(() => run(mods[url]))
      .catch((e: unknown) => {
        console.error(e);
      });
  };
})();
