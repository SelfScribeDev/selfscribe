// The download page: the latest release's files, found through GitHub's API, in their cards,
// with the reader's own system first. A file the latest release lacks comes from the newest
// release that has it, and says which. Without a release (or offline) the links go to the
// releases page, which the build already wrote.

interface Asset {
  name: string;
  size: number;
  browser_download_url: string;
}

interface Release {
  tag_name: string;
  name: string | null;
  published_at: string | null;
  html_url: string;
  assets: Asset[];
}

/** Which file each link takes, by its name. */
const KINDS: readonly [string, RegExp][] = [
  ['setup', /-setup\.exe$/i],
  ['msi', /\.msi$/i],
  ['portable', /-portable\.exe$/i],
  ['dmg', /\.dmg$/i],
  ['appimage', /\.AppImage$/i],
  ['deb', /\.deb$/i],
  ['rpm', /\.rpm$/i],
  ['apk', /\.apk$/i],
  ['web', /^selfscribe-web-.*\.zip$/i],
  ['wasm', /^selfscribe-wasm-.*\.zip$/i],
];

function mySystem(): string {
  const ua = `${(navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ?? ''} ${navigator.userAgent}`.toLowerCase();
  if (ua.includes('android')) return 'android';
  if (ua.includes('win')) return 'windows';
  if (ua.includes('mac') && !ua.includes('iphone') && !ua.includes('ipad')) return 'macos';
  if (ua.includes('linux')) return 'linux';
  return '';
}

/** The file most people on each system want: the one the big button offers. */
const PRIMARY: Record<string, { kind: string; label: string }> = {
  windows: { kind: 'setup', label: 'Download for Windows' },
  macos: { kind: 'dmg', label: 'Download for macOS' },
  linux: { kind: 'appimage', label: 'Download for Linux' },
  android: { kind: 'apk', label: 'Download for Android' },
};

const size = (n: number): string => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export async function setupDownloads(): Promise<void> {
  const box = document.querySelector<HTMLElement>('.downloads[data-repo]');
  if (!box) return;
  const mine = mySystem();
  const card = mine ? box.querySelector<HTMLElement>(`.dl-card[data-os="${mine}"]`) : null;
  if (card) {
    card.classList.add('dl-mine');
    card.parentElement?.prepend(card);
    const badge = document.createElement('span');
    badge.className = 'dl-badge';
    badge.textContent = 'Your system';
    card.prepend(badge);
  }
  const status = box.querySelector<HTMLElement>('[data-dl-status]');
  let none = false;
  try {
    const ask = async <T>(path: string): Promise<T> => {
      const res = await fetch(`https://api.github.com/repos/${box.dataset['repo'] ?? ''}/${path}`, { headers: { Accept: 'application/vnd.github+json' } });
      none = res.status === 404;
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as T;
    };
    const rel = await ask<Release>('releases/latest');
    const lacking: [HTMLElement, RegExp | undefined][] = [];
    for (const li of Array.from(box.querySelectorAll<HTMLElement>('li[data-kind]'))) {
      const re = KINDS.find(([k]) => k === li.dataset['kind'])?.[1];
      const asset = re ? rel.assets.find((a) => re.test(a.name)) : undefined;
      if (asset) fill(li, asset);
      else lacking.push([li, re]);
    }
    // One big button for the reader's system, with the version and size beside it.
    const primary = PRIMARY[mine];
    const main = box.querySelector<HTMLElement>('[data-dl-main]');
    const re = primary ? KINDS.find(([k]) => k === primary.kind)?.[1] : undefined;
    const asset = re ? rel.assets.find((a) => re.test(a.name)) : undefined;
    if (primary && main && asset) {
      const button = main.querySelector<HTMLAnchorElement>('[data-dl-primary]');
      const note = main.querySelector<HTMLElement>('[data-dl-primary-note]');
      if (button) {
        button.href = asset.browser_download_url;
        button.textContent = primary.label;
      }
      if (note) note.textContent = `${rel.name ?? rel.tag_name} · ${size(asset.size)} · other systems below`;
      main.hidden = false;
    }
    if (status) {
      const when = rel.published_at ? new Date(rel.published_at).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
      status.replaceChildren();
      const strong = document.createElement('strong');
      strong.textContent = rel.name ?? rel.tag_name;
      const link = document.createElement('a');
      link.href = rel.html_url;
      link.textContent = 'What changed';
      status.append(strong, `${when ? `, released ${when}` : ''}. `, link);
    }
    if (lacking.length > 0) {
      const all = await ask<(Release & { draft: boolean; prerelease: boolean })[]>('releases?per_page=10').catch(() => []);
      const out = all.filter((r) => !r.draft && !r.prerelease);
      for (const [li, re] of lacking) {
        const from = re ? out.find((r) => r.assets.some((a) => re.test(a.name))) : undefined;
        const asset = re ? from?.assets.find((a) => re.test(a.name)) : undefined;
        if (from && asset) fill(li, asset, from.tag_name);
        else li.hidden = true;
      }
    }
  } catch {
    if (status) status.textContent = `${none ? 'No release is out yet' : 'The latest version could not be looked up'}: the links lead to the releases page. Selfscribe already works in the browser.`;
  }
}

/** One link: its file, its size, and the version when it is not the latest. */
function fill(li: HTMLElement, asset: Asset, version = ''): void {
  const a = li.querySelector('a');
  if (a) a.href = asset.browser_download_url;
  const s = li.querySelector('.dl-size');
  if (s) s.textContent = `${version ? `${version} · ` : ''}${size(asset.size)}`;
}
