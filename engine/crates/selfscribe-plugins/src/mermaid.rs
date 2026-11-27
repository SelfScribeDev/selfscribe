//! `mermaid`: a static, readable marker for the client half to render (D49).

use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::{push_close_tag, push_escaped_text, push_open_tag};
use selfscribe_core::Node;

/// `<pre class="mermaid" data-self-plugin="mermaid">BODY</pre>`, body escaped. The node's
/// classes follow `mermaid` and its attributes precede `data-self-plugin` (D39 order).
pub struct Mermaid;

impl Plugin for Mermaid {
    fn name(&self) -> &'static str {
        "mermaid"
    }

    fn render(&self, node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let mut html = String::new();
        let classes = std::iter::once("mermaid").chain(node.classes.iter().map(String::as_str));
        push_open_tag(&mut html, "pre", classes, &node.attrs, &[("data-self-plugin", "mermaid")], false);
        push_escaped_text(&mut html, &node.text_content());
        push_close_tag(&mut html, "pre");
        PluginOutput::Raw(html)
    }

    fn reads_node_text(&self) -> bool {
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{node, run};
    use selfscribe_core::ast::MadeBy;
    use selfscribe_core::Span;

    #[test]
    fn escaped_body_and_classes() {
        let mut n = node("mermaid", MadeBy::Block, Span::new(0, 5), "a --> b & <c>\n");
        let (out, host) = run(&Mermaid, &n, "");
        assert_eq!(
            out,
            PluginOutput::Raw(
                "<pre class=\"mermaid\" data-self-plugin=\"mermaid\">a --&gt; b &amp; &lt;c&gt;\n</pre>"
                    .into()
            )
        );
        assert_eq!(
            host.diagnostics,
            [] as [(selfscribe_core::Severity, selfscribe_core::Span, std::string::String); 0]
        );
        n.classes = vec!["wide".into(), "mermaid".into()].into();
        n.attrs = vec![("title".into(), "\"x\"".into())].into();
        let (out, _) = run(&Mermaid, &n, "");
        assert_eq!(
            out,
            PluginOutput::Raw(
                "<pre class=\"mermaid wide\" title=\"&quot;x&quot;\" data-self-plugin=\"mermaid\">\
                 a --&gt; b &amp; &lt;c&gt;\n</pre>"
                    .into()
            )
        );
    }
}
