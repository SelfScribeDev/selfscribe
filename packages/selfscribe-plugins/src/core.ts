/**
 * `selfscribe-plugins/core`: the host plugin catalog (D73) without its long texts. Each entry
 * describes a client plugin (what it draws, the rules a document adds, settings, requirements)
 * and creates its client half for `registerPlugin` from `selfscribe/client`. Libraries are
 * optional peers, imported lazily on the first marked element; nothing here fetches from the
 * network except `embed` after the user's consent (D74).
 *
 * A plugin's `description` is empty and its `examples` are the first one's title alone until
 * the texts are in place: `await loadPluginTexts()`, or import `selfscribe-plugins` itself,
 * which has them from the start.
 */

import { hasPluginTexts, setPluginTexts } from "./catalog.js";

export { hasPluginTexts, setPluginTexts, type PluginTexts } from "./catalog.js";

let loading: Promise<void> | null = null;

/** Fetches every plugin's description and examples and puts them in place; once. */
export function loadPluginTexts(): Promise<void> {
  if (hasPluginTexts()) return Promise.resolve();
  loading ??= import("./catalog-texts.js").then((m) => setPluginTexts(m.TEXTS));
  return loading;
}

export {
  calc,
  callout,
  catalog,
  addPlugin,
  removePlugin,
  isBuiltinPlugin,
  chart,
  chess,
  citation,
  DATA_RULES,
  embed,
  emoji,
  equation,
  events,
  numbered,
  footnote,
  glossary,
  graphviz,
  highlight,
  html,
  latex,
  map,
  math,
  media,
  mermaid,
  meter,
  trail,
  anatomy,
  layers,
  nest,
  scale,
  versus,
  conceptBlocks,
  mindmap,
  flow,
  tikz,
  music,
  poll,
  progress,
  qr,
  heatmap,
  habit,
  dice,
  pick,
  spark,
  sketch,
  sources,
  until,
  spoiler,
  secret,
  tabs,
  timeline,
  toc,
  uml,
  view,
} from "./catalog.js";
export { drawContents, headingEntries, parseToc, type TocOptions } from "./client/toc.js";
export { canHighlight, highlightHtml, parseInfo as parseCodeInfo, blockLabel as codeLabel } from "./client/highlight/index.js";
export { HIGHLIGHT_CSS } from "./client/highlight/styles.js";
export { AUDIO as AUDIO_FILE, VIDEO as VIDEO_FILE } from "./client/media.js";
export { createViewClient, payloadOf, shownTable } from "./client/view/view.js";
export { CURRENCY_VAR, currencyVars, viewPageVars } from "./client/view/numbers.js";
export { DATES_VAR, datesVars, sayDate } from "./client/view/dateshow.js";
export { calendarOf, hasCalendar, type Calendar } from "./client/view/ics.js";
export * as viewModel from "./client/view/model.js";
// Flows that run (D234): the editor reads a flow's steps and tests them with the columns' language.
export { parseFlow, type FlowDiagram, type FlowNode, type FlowLink } from "./client/flow-parse.js";
export { parseCalc, calcValue } from "./client/view/calc.js";
export * as viewEdits from "./client/view/edits.js";export { formatSetting, parseSetting, readPlugin, settingKey } from "./settings.js";
export { parseLayout, sectionOf, type Layout, type LayoutCell } from "./client/layout-parse.js";
export { scopeCss, scopeSelector, type ScopedCss } from "./client/css-scope.js";
export { calcChanged, calcReader, docsIn, linkedNumbers, linkKey, provideCalcDocs, type CalcDoc, type CalcFrozen, type CalcHost } from "./client/calc-doc.js";
export { FIELDS_ATTR, fillFields, fillText, setFields } from "./client/fields.js";
export * as secretFormat from "./client/secret-format.js";
export { forgetAll as forgetSecretKeys, forgetKey as forgetSecretKey, rememberedKey as rememberedSecretKey } from "./client/secret-keys.js";
export type {
  CreateContext,
  LatexRequest,
  LatexResult,
  LatexStatus,
  LoadedDocument,
  PluginCategory,
  PluginExample,
  PluginHost,
  PluginInfo,
  PluginSetting,
  PluginSettings,
} from "./types.js";

import { catalog } from "./catalog.js";
import type { PluginInfo } from "./types.js";

/** The catalog entry named `name`. */
export function pluginInfo(name: string): PluginInfo | undefined {
  return catalog.find((p) => p.name === name);
}

/** Every catalog name, in display order. */
export const PLUGIN_NAMES: readonly string[] = catalog.map((p) => p.name);

/** Every target name the catalog draws: each plugin's own and its aliases (D245: `grid`). */
export const PLUGIN_TARGETS: readonly string[] = catalog.flatMap((p) => [p.name, ...(p.aliases ?? [])]);
export { definePlugin, pluginFromModule, registerPlugins, type PluginModule } from "./module.js";
