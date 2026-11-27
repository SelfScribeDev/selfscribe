// `selfscribe`: the edge-safe entry (no Node-only imports). `init` must be given the module
// (bytes, a `Response`, a URL or a compiled module) where the default fetch from next to
// the glue does not work; `selfscribe/node` loads it from disk.

export { init, initialized, parse, parseAsync, render_html, render_tree, render_ast, render_text, renderHtml, renderTree, renderAst, renderText, renderToHtml, scopeRuleCss, settingOf, decorations, fmt, Document, type HtmlDocument, type ParseAsyncOptions, type RenderToHtmlOptions } from './core.js';
export { toUtf16, Utf16Map } from './utf16.js';
export type {
  Block,
  Decoration,
  Diagnostic,
  Fold,
  ImportRecord,
  ClassStyle,
  PaletteEntry,
  Level,
  Origin,
  ParseOptions,
  RenderResult,
  ElementTree,
  TreeNode,
  TreeElement,
  Rule,
  Settings,
  Severity,
  WasmSource,
} from './types.js';
export * from './client/index.js';
