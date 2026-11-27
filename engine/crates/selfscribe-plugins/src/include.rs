//! `include`: another file's body, parsed under the current scope (D49).

use selfscribe_core::ast::MadeBy;
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::Node;

/// Content is a path, resolved like `use` by the host (which also reports cycles and
/// unresolved paths, stamps the include line's span on every node, and rewrites the included
/// file's relative links and pictures to find the same files from the including one, and
/// chooses its `{{#if}}` text with the including document's values). A cut or unresolved
/// include renders nothing. From an inline or word rule: warning
/// `include needs a line or block rule` at the match, and the matched source text as text
/// (D66.14).
pub struct Include;

impl Plugin for Include {
    fn name(&self) -> &'static str {
        "include"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        if matches!(ctx.made_by, MadeBy::Inline | MadeBy::Word) {
            ctx.diagnostic(Severity::Warning, node.span, "include needs a line or block rule");
            return PluginOutput::Text(ctx.source_text(node.span).to_string());
        }
        let nodes = ctx.include(&crate::trimmed_content(node), node.span);
        if nodes.is_empty() {
            PluginOutput::Nothing
        } else {
            PluginOutput::Nodes(nodes)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{node, run, run_with, FakeHost};
    use selfscribe_core::ast::Settings;
    use selfscribe_core::Span;

    #[test]
    fn line_include_uses_host() {
        let part = vec![Node::text("x", Span::new(4, 20))];
        let mut host = FakeHost { parts: vec![("./a.self".into(), part.clone())], ..FakeHost::default() };
        let n = node("include", MadeBy::Line, Span::new(4, 20), " ./a.self ");
        let out = run_with(&Include, &n, "", &[], &Settings::default(), &mut host);
        assert_eq!(out, PluginOutput::Nodes(part));
        assert_eq!(host.includes, vec![("./a.self".to_string(), Span::new(4, 20))]);
        let n = node("include", MadeBy::Block, Span::new(0, 3), "missing.self");
        let (out, host) = run(&Include, &n, "");
        assert_eq!(out, PluginOutput::Nothing);
        assert_eq!(
            host.diagnostics,
            [] as [(selfscribe_core::Severity, selfscribe_core::Span, std::string::String); 0]
        );
    }

    #[test]
    fn inline_include_warns_and_keeps_source() {
        let src = "a {{inc x.self}} b";
        for made_by in [MadeBy::Inline, MadeBy::Word] {
            let n = node("include", made_by, Span::new(2, 16), "inc x.self");
            let (out, host) = run(&Include, &n, src);
            assert_eq!(out, PluginOutput::Text("{{inc x.self}}".into()));
            assert_eq!(host.includes, [] as [(std::string::String, selfscribe_core::Span); 0]);
            assert_eq!(
                host.diagnostics,
                vec![(Severity::Warning, Span::new(2, 16), "include needs a line or block rule".to_string())]
            );
        }
    }
}
