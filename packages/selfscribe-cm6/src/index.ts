// selfscribe-cm6: CodeMirror 6 extensions driven by the Selfscribe engine (06 §2).
//
// The parse driver (driver.ts) sends the text to the worker and applies results for the
// current text only. Everything shown is derived from the last result (state.ts):
// highlighting from the engine's decorations (no Lezer grammar), folding from its fold
// ranges, diagnostics through @codemirror/lint, and in hybrid mode rendered blocks
// (hybrid.ts). Between parses, all of it is mapped through the edits.

import type { EditorState, Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { codeFolding } from '@codemirror/language';
import type { WorkerResult } from 'selfscribe/worker';
import { type DriverStats, driverOf, driverPlugin } from './driver.js';
import { selfscribeFoldGutter, selfscribeFolding } from './fold.js';
import { type Mode, getMode, headingNumbersCompartment, headingNumbersFacet, hydrateFacet, modeCompartment, modeExtension } from './hybrid.js';
import { rulesBlockField, rulesBlockLines } from './rulesblock.js';
import { longRules } from './longrules.js';
import { coreField, resultField } from './state.js';
import { syntaxCompartment, syntaxExtension } from './syntax.js';
import { selfscribeTheme } from './theme.js';

/** Everything one parse produces, UTF-16 offsets (the `selfscribe/worker` result). */
export type EngineResult = WorkerResult;

export type { Mode } from './hybrid.js';
export type { Inspection } from './inspect.js';
export type { DriverStats } from './driver.js';
export type { HybridRange } from './hybrid.js';
export { inspectAt, overrideChain } from './inspect.js';
export { previewHtml, syncScroll, VirtualPreview } from './preview.js';
export type { PreviewBlock, PreviewContent, PreviewGeometry, PreviewLayout, VirtualPreviewOptions, Segment } from './preview.js';
export { selfscribeTheme } from './theme.js';
export { keepWidgets, resultField } from './state.js';
export { getMode, hybridRanges } from './hybrid.js';
// Show syntax and hydrated widgets (D75).
export type { Hydrate, WidgetKind } from './hybrid.js';
export { clearHydratedCache, syntaxShown } from './hybrid.js';
// Document styles (D79): heading numbers on hybrid widgets; view options (blank lines,
// whitespace, line endings, indentation guides).
export { setHeadingNumbers, headingNumbersFacet } from './hybrid.js';
export type { ViewOptions } from './visible.js';
export { collapseLongBlocks, DEFAULT_COLLAPSE, type CollapseOptions } from './collapse.js';
export { viewOptions, showBlankLines, showLineEndings, showWhitespace, indentGuides, NO_VIEW_OPTIONS } from './visible.js';
export type { Look } from './syntax.js';
export { setShowSyntax, getShowSyntax, lookOf } from './syntax.js';

// Editing experience (UX v2): rule-driven formatting, slash menu, smart lists, rules-block
// assistance, focus mode and typewriter scrolling.
export type { EditingOptions } from './editing.js';
export { selfscribeEditing, selfscribeCompletion, formatKeymap, isRuleShortcut, ruleShortcuts, wrapOnType, runFormat, runFormatById } from './editing.js';
export type { InlineFormat, FormatParam, Formatted } from './format.js';
export { inlineFormats, formatsOf, formatOf, buildWrap, findFormatted, isFormatActive, formatTransaction, applyFormat, formatForTyped, describeTarget, ruleColour, textColour } from './format.js';
export { formatToolbar, toolbarVisible, promptFormat, formatPromptEffect, keyLabel } from './toolbar.js';
export type { SlashItem, SlashCompletion, SampleRenderer, HostSlashCommand } from './slash.js';
export { slashItems, slashItemOf, slashContext, slashSource, openSlashMenu, insertSlashItem, sampleDocument } from './slash.js';
export type { ListLine } from './lists.js';
// Block tools (v1.4 W): turn into, duplicate, delete, move; the block handle gutter.
export type { TurnTarget } from './blocks.js';
export type { BlockSpan, OpenBlockMenu } from './handles.js';
export { blockHandles, blockAt } from './handles.js';
export { turnInto, turnIntoItems, turnText, lineContent, lineSpan, duplicateBlock, deleteBlock, moveBlock, moveBlockTo } from './blocks.js';
export { smartLists, renumberLists, renumberAround, listLine, nextPrefix, emptyRow, splitCells, listEnter, listBackspace, listIndent, cellMove, indentOf, isListRule, inVerbatimBlock } from './lists.js';
export type { RulesContext, AssistOptions, UseNames, WordCompletion } from './assist.js';
export { rulesAssist, rulesContext, completionsFor, rulesCompletionSource, rulesHover, wordAt, colourTokens, styleSpans, colourSwatches, errorLens, isFullFormLine, isPaletteLine, paletteValueIn, toHex, type ColourToken } from './assist.js';
// Palettes and the colour popover (D129).
export { makePalette, paletteDeclarations, type PaletteEdit } from './palette.js';
export { openColourPicker, closeColourPicker, type PickerOptions, type PickerSwatch } from './picker.js';
export { parseColour, suggestDark, hueName, toHexString, type Rgba } from './colour.js';
// The dictionary (v1.2 track H): every word, token, target, plugin, concept and mode, used by
// the hover cards, the editor's Help and the site. Also importable alone as `selfscribe-cm6/dictionary`.
export { topicAt } from './assist.js';
export type { Entry as DictionaryEntry, EntryKind, Example as DictionaryExample, Category as DictionaryCategory, CategoryId, InlineToken, SearchHit } from './dictionary.js';
export {
  DICTIONARY as dictionary,
  CATEGORIES as dictionaryCategories,
  ELEMENT_GROUPS,
  PLUGIN_NAMES as dictionaryPluginNames,
  entry as dictionaryEntry,
  entriesIn,
  elementTopic,
  targetTopic,
  inlineTokens,
  paragraphItems,
  plainText,
  search as searchDictionary,
  specParts,
} from './dictionary.js';
export type { Word } from './vocab.js';
export { lookup as lookupWord, describeTargetWord } from './vocab.js';
export { focusMode, typewriter, activeBlock } from './focus.js';
export type { RulesRange } from './rulesblock.js';
export { rulesBlockField, rulesBlock, findRulesBlock, inRulesBlock, inRulesBody, rulesBlockText } from './rulesblock.js';
export type { PatElem, ParsedPattern, CompiledRule, Match } from './pattern.js';
export { parsePattern, inferSlotChars, compileRules, isActive, matchElems, matchLineRule, slotSettings, validWith } from './pattern.js';
export type { IconName } from './icons.js';
export { iconSvg } from './icons.js';

// Quick fixes for engine diagnostics (v1.2 M): host-registered lint actions.
export type { DiagnosticActionProvider, EngineDiagnostic } from './lint.js';
export {
  engineDiagnosticOf,
  FIX_ALL_CLASS,
  hostDiagnostics,
  isFixAllLink,
  isTextFix,
  lintDiagnostics,
  registerDiagnosticActions,
  registerDiagnosticSource,
  setFixAllLink,
  textFix,
  type DiagnosticSource,
  type FixAllLink,
  type FixEdit,
  type TextFixAction,
} from './lint.js';

export interface SelfscribeConfig {
  /** Parses the editor text, normally through `selfscribe/worker`. Stale results are dropped. */
  parse: (source: string) => Promise<EngineResult>;
  /** Debounce in ms before a parse after an edit (06 §2: about 30). */
  debounce?: number;
  /** Initial mode; default `hybrid`. */
  mode?: Mode;
  /** Long rules-block lines show their ends with an ellipsis between (v1.5); default on. */
  shortenRules?: boolean;
  /** Called after each result is applied. */
  onResult?: (result: EngineResult, view: EditorView) => void;
  /** Include the fold gutter (default true; it also marks hybrid widgets). Folding itself is always on. */
  foldGutter?: boolean;
  /**
   * Runs client plugins inside hybrid widgets, like the preview (D75): pass `hydrate` from
   * `selfscribe/client`. Called on each widget's DOM when it is filled; a widget whose HTML is
   * unchanged keeps its hydrated DOM.
   */
  hydrate?: (el: HTMLElement) => void | Promise<unknown>;
  /** Start with syntax shown in hybrid mode (D75); `setShowSyntax` switches it. Default false. */
  showSyntax?: boolean;
  /** Start with numbers on heading widgets (`numbered` style, D79); `setHeadingNumbers` switches it. */
  headingNumbers?: boolean;
}

/** The bundle: parse sync, rule-driven highlighting, folding, diagnostics, hybrid widgets. */
export function selfscribe(config: SelfscribeConfig): Extension {
  return [
    resultField,
    coreField,
    rulesBlockField,
    rulesBlockLines,
    config.shortenRules === false ? [] : longRules,
    EditorView.decorations.from(coreField, (core) => core.highlight),
    selfscribeFolding,
    config.foldGutter === false ? codeFolding() : selfscribeFoldGutter(),
    modeCompartment.of(modeExtension(config.mode === 'source' ? 'source' : 'hybrid')),
    syntaxCompartment.of(syntaxExtension(config.showSyntax === true)),
    headingNumbersCompartment.of(headingNumbersFacet.of(config.headingNumbers === true)),
    config.hydrate ? hydrateFacet.of(config.hydrate) : [],
    driverPlugin(config),
    selfscribeTheme,
  ];
}

/** Switches between source and hybrid mode. */
export function setMode(view: EditorView, mode: Mode): void {
  if (modeCompartment.get(view.state) === undefined || getMode(view.state) === mode) return;
  view.dispatch({ effects: modeCompartment.reconfigure(modeExtension(mode)) });
}

/** Schedules a parse now (for example when an imported file changed). */
export function reparse(view: EditorView): void {
  driverOf(view)?.schedule(0);
}

/** The last applied result of `state`, if any. */
export function getResult(state: EditorState): EngineResult | null {
  return state.field(resultField, false) ?? null;
}

/** Parse counters of `view` (requested, applied, dropped, failed), if the extension is installed. */
export function parseStats(view: EditorView): DriverStats | null {
  const d = driverOf(view);
  return d ? { ...d.stats } : null;
}

export { rulesBehaviour, rulesBehaviourCompartment, setRulesBehaviour, getRulesBehaviour, rulesChipShown, rulesSummary, rulesChipOpen, type RulesBehaviour } from './rulesview.js';
export { ruleOrigin, madeByAt, caretOrigin, isQuietRule, ruleSourceName, plainRuleName, shortPattern, type MadeBy, type RuleOriginHit, type RuleOriginOptions } from './ruleorigin.js';
export { CSS_GUIDE, CSS_PROPERTIES, DOC_TOKENS, type CssGroup, type CssProperty, type CssValue } from './css-guide.js';
export { STYLE_DRAWINGS, STYLE_WORD_GROUPS, STYLE_WORD_LIST, styleWord, styleWordNames, type StyleWord } from './style-words.js';
export { longRules, cutOf } from './longrules.js';

export { plainMessage } from './plain.js';
export { setBlockDisposer, releaseBlock, EDITED_MARK, wasEdited } from './release.js';
export { pasteUrlTransaction, pastedUrl, isPictureUrl, nameFromUrl, imageRule, fillPattern } from './linkpaste.js';
export { ruleSpellingFixes, nearest, distance } from './rulefix.js';
