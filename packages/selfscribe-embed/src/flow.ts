// Flow diagrams in any page: boxes and arrows from a few lines of text, with steps to play,
// switches to click, and the app's own editor when the page lets its reader change them.
//
//   <script type="module" src="…/flow.js"></script>
//   <self-flow>
//     node a "Order" :start
//     node b "In stock?" :decision
//     a -> b
//   </self-flow>
//
// `<self-flow editable>` adds an Edit button; `<self-flow editor>` is the full editor, filling
// the tag (give it a height). Both send a `change` event with the new text.

import { createFlowClient, parseFlow, renderFlow } from 'selfscribe-plugins/flow';
import { defineElement } from './element.js';
import { mountBlock, type Mounted, type MountOptions } from './mount.js';

export type { Mounted, MountOptions } from './mount.js';
export type { SelfElement } from './element.js';

/** Flow text in, an SVG element out, nothing added to the page: the picture alone, no controls. */
export function flowSvg(source: string): SVGElement {
  return renderFlow(document, parseFlow(source).diagram);
}

/** What is wrong with a flow text: one entry per problem, with its line; empty when it is fine. */
export function flowProblems(source: string): { line: number; message: string }[] {
  return parseFlow(source).errors.map((e) => ({ line: e.line, message: e.message }));
}

/**
 * Draws a flow diagram inside `target` as the app shows it. With `editable`, the reader can
 * change it by hand; with `whole` as well, `target` (which needs a height) becomes the full
 * editor. `onChange` gets the new text after every change.
 */
export function mountFlow(target: Element, source: string, options: MountOptions = {}): Mounted {
  return mountBlock(createFlowClient(), target, source, options);
}

defineElement('self-flow', {
  attributes: ['editable', 'editor'],
  plugin: () => createFlowClient(),
});
