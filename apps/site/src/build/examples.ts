// The examples gallery's sources: `examples/*.self` (showcase documents) and
// `examples/rulebooks/*.self` (gallery rulebooks), read at build time. Metadata comes from the
// files themselves, exactly as the editor reads it (apps/editor/src/examples/index.ts):
// `set title`, and `# summary:` / `# category:` / `# tags:` / `# uses:` comment lines in the
// rules block; the plugins a document needs are the catalog plugin targets its rules name (D73).

import { readdir, readFile } from 'node:fs/promises';
import { canHighlight, catalog } from 'selfscribe-plugins';

export interface ExampleSource {
  id: string;
  title: string;
  summary: string;
  category: string;
  /** What it is (one of KINDS); a rulebook has the default, and its card does not show it. */
  kind: string;
  /** How much there is to it (one of LEVELS). */
  level: string;
  /** Who it is for (FOR), none to two. */
  for: string[];
  /** What it uses (USES), the most notable first. */
  uses: string[];
  plugins: string[];
  /** The lesson at the top of its rules block (docs/internal/EXAMPLES.md): `# Lesson:`, `# You learn:` and each `# Try this:`. */
  lesson: string;
  learn: string;
  tryThis: string[];
  text: string;
}

// The words of `# tags:` and `# uses:`, as the editor has them (EXAMPLE_KINDS and the rest in
// apps/editor/src/examples/index.ts; docs/internal/EXAMPLES.md defines each).
export const KINDS: readonly string[] = ['document', 'interactive', 'mini app', 'slides'];
export const LEVELS: readonly string[] = ['simple', 'advanced'];
export const FOR: readonly string[] = ['work', 'home', 'school', 'social', 'creative', 'ideas'];
export const USES: readonly string[] = ['table', 'cards', 'board', 'calendar', 'timeline', 'chart', 'totals', 'form', 'buttons', 'reminders', 'mail merge', 'print', 'maths', 'code', 'diagram', 'animation', 'music', 'pictures', 'map', 'lock', 'quiz', 'games', 'markup'];

/** A word as a label: its first letter capital ("mini app" is "Mini app"). */
export const tagLabel = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** The words of a `# tags:` or `# uses:` line, lower case. */
function tagWords(line: string | undefined): string[] {
  return (line ?? '')
    .split(',')
    .map((w) => w.trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean);
}

/** The gallery's categories in order, as the editor has them: a heading's label and a filter's. */
export const CATEGORIES: readonly { id: string; label: string; short: string }[] = [
  { id: 'money', label: 'Money', short: 'Money' },
  { id: 'plans', label: 'Plans and tasks', short: 'Plans' },
  { id: 'forms', label: 'Forms and records', short: 'Forms' },
  { id: 'writing', label: 'Writing and publishing', short: 'Writing' },
  { id: 'study', label: 'School and study', short: 'Study' },
  { id: 'diagrams', label: 'Diagrams and explainers', short: 'Diagrams' },
  { id: 'apps', label: 'Apps', short: 'Apps' },
  { id: 'fun', label: 'Music and games', short: 'Music and games' },
  { id: 'syntax', label: 'Your own syntax', short: 'Syntax' },
];

/** The gallery's order by category, each category's strongest first (the editor's GALLERY_ORDER). */
export const GALLERY_ORDER: Readonly<Record<string, readonly string[]>> = {
  money: ['budget', 'invoice', 'statements', 'sales-dashboard'],
  plans: ['task-board', 'boat-refit', 'roadmap', 'project-plan', 'regatta-weekend', 'meeting-minutes', 'incident-review', 'on-call-runbook'],
  forms: ['survey-form', 'workshop-record', 'certificates', 'letter', 'contacts'],
  writing: ['cv', 'harbour-gazette', 'board-report', 'ferry-report', 'ferry-talk', 'travel-journal', 'recipe', 'review-marks', 'formal-check', 'screenplay'],
  study: ['lab-report', 'research-paper', 'maths-notes', 'study-deck', 'netfilter-lesson'],
  diagrams: ['design-doc', 'animated-diagrams', 'flow-studio', 'own-shapes', 'uml-model', 'big-ideas', 'explainer-trails', 'idea-blocks', 'code-cookbook', 'html-widget'],
  apps: ['plant-care', 'world-cup-pool', 'habit-tracker', 'book-club', 'club-noticeboard', 'field-guide'],
  fun: ['song-sheet', 'folk-tune', 'chess-club', 'poker-night', 'tiny-adventure', 'group-chat'],
  syntax: ['tour', 'own-notation', 'changelog', 'forum-post', 'org-notes', 'wiki-page'],
};

/** Shown first and larger, in this order (the editor's FEATURED; the site has no folder examples). */
export const FEATURED: readonly string[] = ['task-board', 'budget', 'sales-dashboard', 'plant-care', 'harbour-gazette', 'ferry-talk'];

/** The categories before the examples were sorted by what people make with them. */
const EARLIER: Readonly<Record<string, string>> = { technical: 'diagrams', data: 'plans', creative: 'fun', experimental: 'fun' };

/** The category a file names; for one that still names an earlier one, where the gallery's order puts it. */
export function categoryOf(value: string | null, id: string): string {
  if (value && CATEGORIES.some((c) => c.id === value)) return value;
  const placed = CATEGORIES.find((c) => GALLERY_ORDER[c.id]?.includes(id));
  if (placed) return placed.id;
  return (value && EARLIER[value]) || 'writing';
}

/** A card's line in full, or cut at the last whole word before `max` characters (as the editor's cards). */
export function cardLine(summary: string, max = 120): string {
  const text = summary.trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, '')}…`;
}

/** Every catalog plugin name: the site renders examples with all of them available. */
// Every target the catalog draws: each plugin's own name and the ones it is written with (D245: `grid`).
export const PLUGIN_NAMES: readonly string[] = catalog.flatMap((p) => [p.name, ...(p.aliases ?? [])]);

export function pluginTitle(name: string): string {
  return catalog.find((p) => p.name === name)?.title ?? name;
}

const RULES_BLOCK = /^\s*~~~[ \t]+selfscribe[ \t]*\r?\n([\s\S]*?)^~~~[ \t]*(?:\r?\n|$)/im;

/** The rules block's lines, or `''`. */
export function rulesBlockOf(text: string): string {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const m = RULES_BLOCK.exec(t);
  return m && m.index === 0 ? (m[1] ?? '') : '';
}

/** The body after the rules block. */
export function bodyOf(text: string): string {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const m = RULES_BLOCK.exec(t);
  return m && m.index === 0 ? t.slice(m[0].length) : t;
}

export function describeSource(id: string, text: string): ExampleSource {
  const rules = rulesBlockOf(text);
  const title = /^[ \t]*set[ \t]+title[ \t]+(.+?)[ \t]*$/m.exec(rules)?.[1] ?? id;
  const summary = /^[ \t]*#[ \t]*summary:[ \t]*(.+?)[ \t]*$/im.exec(rules)?.[1] ?? '';
  const category = categoryOf(/^[ \t]*#[ \t]*category:[ \t]*([a-z]+)[ \t]*$/im.exec(rules)?.[1] ?? null, id);
  const tags = tagWords(/^[ \t]*#[ \t]*tags:[ \t]*(.+?)[ \t]*$/im.exec(rules)?.[1]);
  const kind = tags.find((w) => KINDS.includes(w)) ?? 'document';
  const level = tags.find((w) => LEVELS.includes(w)) ?? 'simple';
  const who = tags.filter((w) => FOR.includes(w)).slice(0, 2);
  const uses = tagWords(/^[ \t]*#[ \t]*uses:[ \t]*(.+?)[ \t]*$/im.exec(rules)?.[1])
    .filter((w) => USES.includes(w))
    .slice(0, 4);
  const plugins: string[] = [];
  for (const line of rules.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    // The built-in `data` rulebook names the `view` target (D80).
    if (/^\s*use\s+data\s*$/.test(line) && PLUGIN_NAMES.includes('view') && !plugins.includes('view')) plugins.push('view');
    const target = /(?:^|\s)->\s+([A-Za-z][\w-]*)/.exec(line)?.[1] ?? /^\s+out\s+([A-Za-z][\w-]*)/.exec(line)?.[1];
    if (target && PLUGIN_NAMES.includes(target) && !plugins.includes(target)) plugins.push(target);
  }
  // Plugins with no rule of their own (D84, D87), as the editor's gallery reads them.
  const body = text.slice(text.indexOf(rules) + rules.length);
  const markdownish = rules === '' || /^\s*use\s+(markdown|data)\s*$/m.test(rules);
  const fenced = [...body.matchAll(/^[ \t]*(?:`{3,}|~{3,})[ \t]*([A-Za-z][\w+#-]*)/gm)].some((m) => canHighlight(m[1] ?? ''));
  if (markdownish && fenced && PLUGIN_NAMES.includes('highlight') && !plugins.includes('highlight')) plugins.push('highlight');
  if (markdownish && /^\[\^[^\]\s]+\]:/m.test(body) && PLUGIN_NAMES.includes('footnote') && !plugins.includes('footnote')) plugins.push('footnote');
  const comment = (key: string): string[] => [...rules.matchAll(new RegExp(`^[ \\t]*#[ \\t]*${key}:[ \\t]*(.+?)[ \\t]*$`, 'gim'))].map((m) => m[1] ?? '');
  const lesson = comment('lesson')[0] ?? '';
  const learn = comment('you learn')[0] ?? '';
  return { id, title, summary, category, kind, level, for: who, uses, plugins, lesson, learn, tryThis: comment('try this'), text };
}

/** Same order as the editor's gallery: the tour first, then category by category. */
const ORDER: readonly string[] = ['tour', ...CATEGORIES.flatMap((c) => (GALLERY_ORDER[c.id] ?? []).filter((id) => id !== 'tour'))];

async function readDir(dir: URL): Promise<{ id: string; text: string }[]> {
  const names = (await readdir(dir)).filter((n) => n.endsWith('.self')).sort();
  return Promise.all(names.map(async (n) => ({ id: n.slice(0, -5), text: await readFile(new URL(n, dir), 'utf8') })));
}

/** The showcase documents in gallery order. */
export async function readExamples(repo: URL): Promise<ExampleSource[]> {
  const rank = (id: string) => (ORDER.includes(id) ? ORDER.indexOf(id) : ORDER.length);
  const files = await readDir(new URL('examples/', repo));
  return files.map((f) => describeSource(f.id, f.text)).sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
}

/** The gallery rulebooks by title. */
export async function readRulebooks(repo: URL): Promise<ExampleSource[]> {
  const files = await readDir(new URL('examples/rulebooks/', repo));
  return files.map((f) => describeSource(f.id, f.text)).sort((a, b) => a.title.localeCompare(b.title));
}
