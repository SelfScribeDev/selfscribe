//! A fake plugin host for unit tests.
// Each helper is used only by some plugins, and plugins are feature-gated.
#![allow(dead_code)]

use selfscribe_core::ast::{MadeBy, Node, Settings};
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Plugin, PluginCtx, PluginHost, PluginOutput};
use selfscribe_core::Span;

/// Records includes and diagnostics; `include` returns `parts` for a known path.
#[derive(Default)]
pub struct FakeHost {
    pub parts: Vec<(String, Vec<Node>)>,
    pub includes: Vec<(String, Span)>,
    pub diagnostics: Vec<(Severity, Span, String)>,
}

impl PluginHost for FakeHost {
    fn include(&mut self, path: &str, at: Span) -> Vec<Node> {
        self.includes.push((path.to_string(), at));
        self.parts.iter().find(|(k, _)| k == path).map(|(_, v)| v.clone()).unwrap_or_default()
    }

    fn diagnostic(&mut self, severity: Severity, span: Span, message: String) {
        self.diagnostics.push((severity, span, message));
    }
}

/// Runs `plugin` on `node` with the given source, host data and settings.
pub fn run_with(
    plugin: &dyn Plugin,
    node: &Node,
    source: &str,
    vars: &[(String, String)],
    settings: &Settings,
    host: &mut FakeHost,
) -> PluginOutput {
    let mut ctx = PluginCtx { source, settings, vars, rule: None, made_by: node.made_by, host };
    plugin.render(node, &mut ctx)
}

/// Runs `plugin` on `node` with no vars and default settings.
pub fn run(plugin: &dyn Plugin, node: &Node, source: &str) -> (PluginOutput, FakeHost) {
    let mut host = FakeHost::default();
    let out = run_with(plugin, node, source, &[], &Settings::default(), &mut host);
    (out, host)
}

/// A node as the parser produces it for `target`: one text child holding `content`.
pub fn node(target: &str, made_by: MadeBy, span: Span, content: &str) -> Node {
    let mut n = Node::element(target, made_by, span);
    n.rule = Some(1);
    n.children.push(Node::text(content, span));
    n
}
