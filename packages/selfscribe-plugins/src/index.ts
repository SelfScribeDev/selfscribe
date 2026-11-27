/**
 * `selfscribe-plugins`: the host plugin catalog (D73), whole. Everything `core.ts` has, with
 * every plugin's description and examples in place from the start.
 *
 * A host that wants to start light imports `selfscribe-plugins/core` where it starts up (the
 * names, rules, settings and client halves are all there) and this module where plugins are
 * shown: importing it anywhere puts the texts in place for the whole page.
 */

import { setPluginTexts } from "./catalog.js";
import { TEXTS } from "./catalog-texts.js";

// Kept by bundlers although this package is otherwise free of side effects: package.json names this file.
setPluginTexts(TEXTS);

export * from "./core.js";
