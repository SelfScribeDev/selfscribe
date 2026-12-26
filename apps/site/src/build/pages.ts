// The site's pages. Every URL is relative and every page sits at the root of dist/, so the
// site works from any static host or subpath.

export type PageKind = 'home' | 'download' | 'donate' | 'markdown' | 'templates' | 'dictionary' | 'examples' | 'playground' | 'reader' | 'fonts';

export interface PageDef {
  id: string;
  /** Output file name in dist/. */
  file: string;
  /** Short name for the navigation. */
  nav: string;
  kind: PageKind;
  /** Source files, relative to the repository root (Markdown pages, and the guide's `.self` pages). */
  sources: string[];
  group: 'Start' | 'Guide' | 'Build' | 'Specification' | 'Reference' | 'Try' | 'Legal';
  description: string;
}

export const PAGES: readonly PageDef[] = [
  {
    id: 'home',
    file: 'index.html',
    nav: 'Overview',
    kind: 'home',
    sources: [],
    group: 'Start',
    description: 'Selfscribe: plain to write, rich to read. The format, the engine, the app, and how to build with them.',
  },
  {
    id: 'download',
    file: 'download.html',
    nav: 'Download',
    kind: 'download',
    sources: ['apps/site/content/download.md'],
    group: 'Start',
    description: 'Selfscribe for Windows, macOS, Linux and Android, the web app, and the engine on its own.',
  },
  {
    id: 'donate',
    file: 'donate.html',
    nav: 'Donate',
    kind: 'donate',
    sources: ['apps/site/content/donate.md'],
    group: 'Start',
    description: 'Selfscribe is free, with every feature in it. A donation helps pay for code signing and the domain.',
  },
  // The guide: Selfscribe documents (docs/guide/*.self), each using the guide's rulebook
  // (docs/guide/guide.self). They are rendered like the Markdown pages, with their rules.
  {
    id: 'guide-getting-started',
    file: 'guide-getting-started.html',
    nav: 'Start here',
    kind: 'markdown',
    sources: ['docs/guide/getting-started.self'],
    group: 'Guide',
    description: 'Five minutes from a blank page to a rule of your own.',
  },
  {
    id: 'guide-writing',
    file: 'guide-writing.html',
    nav: 'Writing',
    kind: 'markdown',
    sources: ['docs/guide/writing.self'],
    group: 'Guide',
    description: 'Markdown, links, pictures, tables, daily notes and the keys that save time.',
  },
  {
    id: 'guide-rules',
    file: 'guide-rules.html',
    nav: 'Rules',
    kind: 'markdown',
    sources: ['docs/guide/rules.self'],
    group: 'Guide',
    description: 'Marks of your own, colours, shared looks and the look of the page.',
  },
  {
    id: 'guide-data',
    file: 'guide-data.html',
    nav: 'Data',
    kind: 'markdown',
    sources: ['docs/guide/data.self'],
    group: 'Guide',
    description: 'Records in plain text as tables, boards, calendars, charts and forms.',
  },
  {
    id: 'guide-plugins',
    file: 'guide-plugins.html',
    nav: 'Charts and diagrams',
    kind: 'markdown',
    sources: ['docs/guide/plugins.self'],
    group: 'Guide',
    description: 'Charts, diagrams, maths and more, drawn from a few plain lines.',
  },
  {
    id: 'guide-pages-and-export',
    file: 'guide-pages-and-export.html',
    nav: 'Pages and export',
    kind: 'markdown',
    sources: ['docs/guide/pages-and-export.self'],
    group: 'Guide',
    description: 'Pages, slides, paper, PDF, Word, EPUB, websites and a copy for every row.',
  },
  {
    id: 'guide-folders',
    file: 'guide-folders.html',
    nav: 'Folders and sync',
    kind: 'markdown',
    sources: ['docs/guide/folders.self'],
    group: 'Guide',
    description: 'Folders, links and workbooks, your documents on every device, and writing together.',
  },
  {
    id: 'guide-automations',
    file: 'guide-automations.html',
    nav: 'Automations and apps',
    kind: 'markdown',
    sources: ['docs/guide/automations.self'],
    group: 'Guide',
    description: 'Fetch and send records, run steps when something happens, and show a folder as an app.',
  },
  {
    id: 'guide-command-line',
    file: 'guide-command-line.html',
    nav: 'Command line',
    kind: 'markdown',
    sources: ['docs/guide/command-line.self'],
    group: 'Guide',
    description: 'Web pages and PDFs from documents, without the app.',
  },
  {
    id: 'guide-faq',
    file: 'guide-faq.html',
    nav: 'Questions',
    kind: 'markdown',
    sources: ['docs/guide/faq.self'],
    group: 'Guide',
    description: 'Answers to the questions people ask first.',
  },
  {
    id: 'guide-reference',
    file: 'guide-reference.html',
    nav: 'Reference',
    kind: 'markdown',
    sources: ['docs/guide/reference.self'],
    group: 'Guide',
    description: 'Every word of the rules block, and the words the app uses, on one page.',
  },
  {
    id: 'integrate',
    file: 'integrate.html',
    nav: 'Embed the engine',
    kind: 'markdown',
    sources: ['docs/INTEGRATE.md'],
    group: 'Build',
    description: 'Render Selfscribe on a site, in an app, on a server or in a worker.',
  },
  {
    id: 'plugin-dev',
    file: 'plugins.html',
    nav: 'Write a plugin',
    kind: 'markdown',
    sources: ['docs/PLUGINS.md'],
    group: 'Build',
    description: 'Write a plugin: a block that draws something richer than text.',
  },
  {
    id: 'editors',
    file: 'editors.html',
    nav: 'Editors and tools',
    kind: 'markdown',
    sources: ['apps/site/content/editors.md'],
    group: 'Build',
    description: 'Selfscribe in VS Code, Obsidian and the command line: what works today and what is coming.',
  },
  {
    id: 'kernel',
    file: '01-kernel.html',
    nav: '01 Kernel',
    kind: 'markdown',
    sources: ['spec/01-kernel.md'],
    group: 'Specification',
    description: 'The fixed kernel: document shape, rules block lines, body tokens.',
  },
  {
    id: 'rules',
    file: '02-rules.html',
    nav: '02 Rule language',
    kind: 'markdown',
    sources: ['spec/02-rules.md'],
    group: 'Specification',
    description: 'The rule language: short form, WHERE, patterns, targets, modifiers, full form.',
  },
  {
    id: 'pipeline',
    file: '03-pipeline.html',
    nav: '03 Pipeline',
    kind: 'markdown',
    sources: ['spec/03-pipeline.md'],
    group: 'Specification',
    description: 'How the engine turns rules and text into an AST and outputs.',
  },
  {
    id: 'targets',
    file: '04-targets-plugins.html',
    nav: '04 Targets and plugins',
    kind: 'markdown',
    sources: ['spec/04-targets-plugins.md'],
    group: 'Specification',
    description: 'HTML targets, the plugin interface, built-in plugins, forms.',
  },
  {
    id: 'workbook',
    file: '05-workbook-project.html',
    nav: '05 Imports and workbooks',
    kind: 'markdown',
    sources: ['spec/05-workbook-project.md'],
    group: 'Specification',
    description: 'Imports, levels of rules, workbooks and projects.',
  },
  {
    id: 'editor',
    file: '06-editor.html',
    nav: '06 Editor',
    kind: 'markdown',
    sources: ['spec/06-editor.md'],
    group: 'Specification',
    description: 'The editor: modes, CodeMirror basis, inspector, wizard, files.',
  },
  {
    id: 'decisions',
    file: 'decisions.html',
    nav: 'Decisions',
    kind: 'markdown',
    sources: ['docs/01-DECISIONS.md'],
    group: 'Reference',
    description: 'Every ambiguity found in the spec, with the answer adopted.',
  },
  {
    id: 'conformance',
    file: 'conformance.html',
    nav: 'Conformance',
    kind: 'markdown',
    sources: ['spec/conformance/README.md', 'spec/conformance/INDEX.md'],
    group: 'Reference',
    description: 'The conformance suite and what each fixture checks.',
  },
  {
    id: 'templates',
    file: 'templates.html',
    nav: 'Rulebooks',
    kind: 'templates',
    sources: ['templates/'],
    group: 'Reference',
    description: 'The built-in rulebooks (use markdown, use data, ...), with a rendered sample of each.',
  },
  {
    id: 'dictionary',
    file: 'dictionary.html',
    nav: 'Dictionary',
    kind: 'dictionary',
    sources: ['packages/selfscribe-cm6/src/dictionary.ts'],
    group: 'Reference',
    description: 'Every word of the rules language, kernel syntax, target and plugin, with live examples.',
  },
  {
    id: 'examples',
    file: 'examples.html',
    nav: 'Examples',
    kind: 'examples',
    sources: ['examples/'],
    group: 'Try',
    description: 'Real documents that describe their own syntax, and rulebooks to reuse, rendered live.',
  },
  {
    id: 'fonts',
    file: 'fonts.html',
    nav: 'Fonts that draw',
    kind: 'fonts',
    sources: [],
    group: 'Try',
    description: 'Text that draws itself: thirty drawings made by fonts, and a font made from your own rules.',
  },
  {
    id: 'playground',
    file: 'playground.html',
    nav: 'Playground',
    kind: 'playground',
    sources: [],
    group: 'Try',
    description: 'Edit a Selfscribe document and see it render live.',
  },
  {
    id: 'read',
    file: 'read.html',
    nav: 'Read',
    kind: 'reader',
    sources: [],
    group: 'Try',
    description: 'Paste or drop a Selfscribe or Markdown document and read it as its page. Nothing is uploaded.',
  },
  {
    id: 'terms',
    file: 'terms.html',
    nav: 'Terms',
    kind: 'markdown',
    sources: ['apps/site/content/terms.md'],
    group: 'Legal',
    description: 'The terms of using Selfscribe and of a donation.',
  },
  {
    id: 'privacy',
    file: 'privacy.html',
    nav: 'Privacy',
    kind: 'markdown',
    sources: ['apps/site/content/privacy.md'],
    group: 'Legal',
    description: 'What the app and this site send, and what they keep. No accounts, no analytics.',
  },
  {
    id: 'licensing',
    file: 'licensing.html',
    nav: 'Licences',
    kind: 'markdown',
    sources: ['LICENSING.md'],
    group: 'Legal',
    description: 'The engine and packages are MIT; the app and this site are FSL-1.1-MIT.',
  },
];


/**
 * Guide pages that were folded into others, and the page that holds their content now. Their
 * old addresses lead there (`_redirects`), so links from elsewhere keep working.
 */
export const GUIDE_REPLACES: Readonly<Record<string, string>> = {
  'guide-how-to': 'guide-writing',
  'guide-unsaved-work': 'guide-writing',
  'guide-cookbook': 'guide-rules',
  'guide-styling': 'guide-rules',
  'guide-sync': 'guide-folders',
  'guide-together': 'guide-folders',
  'guide-apps': 'guide-automations',
  'guide-glossary': 'guide-reference',
};

/** The `_redirects` lines (Cloudflare Pages, Netlify) that send those addresses to their pages. */
export function guideRedirects(): string {
  return Object.entries(GUIDE_REPLACES)
    .flatMap(([old, now]) => [`/${old}.html /${now}.html 301`, `/${old} /${now}.html 301`])
    .map((line) => `${line}\n`)
    .join('');
}

/** The page a repository Markdown file became (its first source), for links between pages. */
export const PAGE_OF_SOURCE: ReadonlyMap<string, string> = new Map(PAGES.flatMap((p) => (p.kind === 'markdown' || p.kind === 'home' || p.kind === 'download' || p.kind === 'donate' ?p.sources.slice(0, 1).map((s) => [s, p.file] as [string, string]) : [])));
