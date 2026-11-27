// Optional peers (package.json peerDependenciesMeta). They are imported lazily and their
// shape is checked at run time (peer.ts), so the package typechecks and builds whether or
// not they are installed.
declare module "mermaid";
declare module "katex";
