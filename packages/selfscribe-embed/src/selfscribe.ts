// Everything at once: `<self-tikz>`, `<self-flow>`, `<self-block type="…">` and `<self-doc>`.
// A page that only draws one kind loads less with that kind's own file (`tikz.js`, `flow.js`).

export { renderTikz, tikzSvg, type TikzOptions, type TikzSvg } from './tikz.js';
export { flowProblems, flowSvg, mountFlow } from './flow.js';
export { blockTypes, mountBlockOf, type BlockOptions } from './block.js';
export { renderDocument, type DocOptions, type MountedDoc } from './doc.js';
export type { Mounted, MountOptions } from './mount.js';
export type { SelfElement } from './element.js';
