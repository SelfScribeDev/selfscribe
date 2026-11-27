//! Engine-half plugin interface (04 §2, D47).
//!
//! Plugins run at the end of `parse` as an AST transform. A document can only name a
//! plugin; the code is registered by the host.

use crate::ast::{MadeBy, Node, Settings};
use crate::diag::Severity;
use crate::rules::Rule;
use crate::span::Span;

/// What a plugin turns a node into.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PluginOutput {
    /// Replacement nodes. They keep the original node's span and rule if they have none.
    Nodes(Vec<Node>),
    /// Trusted HTML from host code.
    Raw(String),
    /// Plain text; wrapped in `<span class=..>` only if the rule has classes or a style (D46).
    Text(String),
    /// Render nothing.
    Nothing,
}

/// Another plugin node of the same file, as the plugin phase found it before it started
/// (D80): data blocks are found by views this way, wherever they are in the file.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Peer {
    pub target: String,
    pub span: Span,
    pub made_by: MadeBy,
    /// Checked attributes in output order.
    pub attrs: Vec<(String, String)>,
    /// Span of the node's verbatim content, when it has one text child (a block body).
    pub content: Option<Span>,
    /// The node's text content when it is not one text child (then `content` points at it;
    /// see [`Peer::text_in`]), so a plugin can read another node's words (D87).
    pub text: String,
}

impl Peer {
    /// The node's text content, read from `src` (the file's source) when it is one text child.
    pub fn text_in<'s>(&'s self, src: &'s str) -> &'s str {
        match self.content {
            Some(c) => src.get(c.start..c.end).unwrap_or(""),
            None => &self.text,
        }
    }

    /// Value of attribute `name`, if present.
    pub fn attr(&self, name: &str) -> Option<&str> {
        self.attrs.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str())
    }
}

/// A data file read for a plugin (D80): its canonical key and text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FileText {
    pub key: String,
    pub text: String,
}

/// Values plugins keep for the rest of one parse, such as a data block's table read once
/// for the block and every view of it. The host makes a new one for each parse, so nothing
/// outlives it. Keys are a plugin's own kind name and a number it derives (a hash).
#[derive(Default)]
pub struct Scratch {
    map: std::collections::HashMap<(&'static str, u64), std::rc::Rc<dyn std::any::Any>>,
}

impl Scratch {
    /// The value stored under `(kind, key)`, if it has type `T`.
    pub fn get<T: 'static>(&self, kind: &'static str, key: u64) -> Option<std::rc::Rc<T>> {
        self.map.get(&(kind, key)).cloned().and_then(|v| v.downcast::<T>().ok())
    }

    /// Stores `value` under `(kind, key)`, replacing what was there.
    pub fn put<T: 'static>(&mut self, kind: &'static str, key: u64, value: std::rc::Rc<T>) {
        self.map.insert((kind, key), value);
    }
}

impl std::fmt::Debug for Scratch {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Scratch({} values)", self.map.len())
    }
}

/// Services the engine offers a running plugin. Implemented by the body parser.
pub trait PluginHost {
    /// Resolves `path` like `use` (D17) and parses its body under the current scope.
    /// Emits cycle and resolution diagnostics itself; returns no nodes on failure.
    fn include(&mut self, path: &str, at: Span) -> Vec<Node>;
    /// Records a diagnostic at `span` in the file being processed.
    fn diagnostic(&mut self, severity: Severity, span: Span, message: String);
    /// Plugin nodes of the file being processed whose target is `target`, in document order.
    fn peers(&self, _target: &str) -> Vec<Peer> {
        Vec::new()
    }
    /// Reads a project file for a plugin (D80): `path` is joined with the current file's
    /// directory like `include` (no templates, no library names; remote only when allowed)
    /// and recorded in the document's imports. `None` when it cannot be read.
    fn read_file(&mut self, _path: &str) -> Option<FileText> {
        None
    }
    /// Records a diagnostic at `span` in another file (`key`, whose text is `text`).
    fn diagnostic_in(&mut self, _key: &str, _text: &str, _severity: Severity, _span: Span, _message: String) {
    }
    /// True the first time `key` is asked for during this parse (so a plugin reports
    /// something once when several nodes share it).
    fn first_time(&mut self, _key: &str) -> bool {
        true
    }
    /// Task controls (`input=checkbox`, D45) in the section of the node at `at` (D91):
    /// `(done, total)`.
    fn tasks(&self, _at: Span) -> (usize, usize) {
        (0, 0)
    }
    /// Defines a glossary term: its uses in the document's text become `<abbr>` (D90).
    /// Returns false when the term was already defined (the first definition wins).
    fn define_term(&mut self, _term: &str, _title: &str) -> bool {
        true
    }
    /// Scratch space that lasts for this parse only (`None` when the host keeps none).
    fn scratch(&mut self) -> Option<&mut Scratch> {
        None
    }
}

/// Context handed to [`Plugin::render`].
pub struct PluginCtx<'a> {
    /// Source text of the file the node came from.
    pub source: &'a str,
    pub settings: &'a Settings,
    /// Host data (`ParseOptions::vars`).
    pub vars: &'a [(String, String)],
    /// The rule that produced the node.
    pub rule: Option<&'a Rule>,
    /// Whether the node came from a block, line or inline rule.
    pub made_by: MadeBy,
    pub host: &'a mut dyn PluginHost,
}

impl PluginCtx<'_> {
    /// See [`PluginHost::include`].
    pub fn include(&mut self, path: &str, at: Span) -> Vec<Node> {
        self.host.include(path, at)
    }

    /// See [`PluginHost::diagnostic`].
    pub fn diagnostic(&mut self, severity: Severity, span: Span, message: impl Into<String>) {
        self.host.diagnostic(severity, span, message.into());
    }

    /// See [`PluginHost::scratch`].
    pub fn scratch(&mut self) -> Option<&mut Scratch> {
        self.host.scratch()
    }

    /// See [`PluginHost::peers`].
    pub fn peers(&self, target: &str) -> Vec<Peer> {
        self.host.peers(target)
    }

    /// See [`PluginHost::read_file`].
    pub fn read_file(&mut self, path: &str) -> Option<FileText> {
        self.host.read_file(path)
    }

    /// See [`PluginHost::diagnostic_in`].
    pub fn diagnostic_in(
        &mut self,
        key: &str,
        text: &str,
        severity: Severity,
        span: Span,
        message: impl Into<String>,
    ) {
        self.host.diagnostic_in(key, text, severity, span, message.into());
    }

    /// See [`PluginHost::first_time`].
    pub fn first_time(&mut self, key: &str) -> bool {
        self.host.first_time(key)
    }

    /// See [`PluginHost::tasks`].
    pub fn tasks(&self, at: Span) -> (usize, usize) {
        self.host.tasks(at)
    }

    /// See [`PluginHost::define_term`].
    pub fn define_term(&mut self, term: &str, title: &str) -> bool {
        self.host.define_term(term, title)
    }

    /// The source text under `span`, or empty if out of range.
    pub fn source_text(&self, span: Span) -> &str {
        self.source.get(span.start..span.end).unwrap_or("")
    }

    /// Looks up a variable: host data first, then document settings (D49).
    pub fn var(&self, name: &str) -> Option<&str> {
        self.vars.iter().find(|(k, _)| k == name).map(|(_, v)| v.as_str()).or_else(|| self.settings.get(name))
    }
}

/// Host code that renders one target.
pub trait Plugin {
    /// The target name documents use.
    fn name(&self) -> &str;
    /// Transforms a node whose target is this plugin. The node's content is its children;
    /// for verbatim rules that is a single text node with the raw body.
    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput;
    /// True when the plugin reads its content from the node (`text_content`), never from the
    /// source by span: only then can a `rewrite block` rule feed it rewritten text (D255).
    fn reads_node_text(&self) -> bool {
        false
    }
}

/// The set of engine-half plugins available to a parse.
#[derive(Default)]
pub struct Registry {
    plugins: Vec<Box<dyn Plugin>>,
}

impl Registry {
    /// An empty registry.
    pub fn new() -> Self {
        Registry::default()
    }

    /// Adds a plugin; a later plugin with the same name wins.
    pub fn register(&mut self, plugin: Box<dyn Plugin>) {
        self.plugins.retain(|p| p.name() != plugin.name());
        self.plugins.push(plugin);
    }

    /// The plugin named `name`.
    pub fn get(&self, name: &str) -> Option<&dyn Plugin> {
        self.plugins.iter().find(|p| p.name() == name).map(AsRef::as_ref)
    }

    /// Registered names, in registration order.
    pub fn names(&self) -> Vec<&str> {
        self.plugins.iter().map(|p| p.name()).collect()
    }
}

impl std::fmt::Debug for Registry {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_list().entries(self.names()).finish()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Echo;
    impl Plugin for Echo {
        fn name(&self) -> &'static str {
            "echo"
        }
        fn render(&self, node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
            PluginOutput::Text(node.text_content())
        }
    }

    #[test]
    fn registry_replaces_same_name() {
        let mut r = Registry::new();
        r.register(Box::new(Echo));
        r.register(Box::new(Echo));
        assert_eq!(r.names(), vec!["echo"]);
        assert!(r.get("echo").is_some());
        assert!(r.get("nope").is_none());
    }
}
