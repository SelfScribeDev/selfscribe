//! `math`: a static marker for the client half (KaTeX or similar) to typeset (D49).

use selfscribe_core::ast::MadeBy;
use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::render::html::{push_close_tag, push_escaped_text, push_open_tag};
use selfscribe_core::Node;

/// From an inline or word rule: `<span class="self-math" data-self-plugin="math">TEXT</span>`.
/// Otherwise: `<div class="self-math self-math-display" data-self-plugin="math">BODY</div>` with
/// the body trimmed. Text is escaped; the node's classes follow the engine classes.
pub struct Math;

impl Plugin for Math {
    fn name(&self) -> &'static str {
        "math"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let text = node.text_content();
        let (tag, engine, body): (&str, &[&str], &str) = match ctx.made_by {
            MadeBy::Inline | MadeBy::Word => ("span", &["self-math"], &text),
            _ => ("div", &["self-math", "self-math-display"], text.trim()),
        };
        let classes = engine.iter().copied().chain(node.classes.iter().map(String::as_str));
        let mut html = String::new();
        push_open_tag(&mut html, tag, classes, &node.attrs, &[("data-self-plugin", "math")], false);
        push_escaped_text(&mut html, body);
        push_close_tag(&mut html, tag);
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
    use selfscribe_core::Span;

    #[test]
    fn inline_and_display() {
        let (out, _) = run(&Math, &node("math", MadeBy::Inline, Span::new(0, 7), "x < y"), "");
        assert_eq!(
            out,
            PluginOutput::Raw("<span class=\"self-math\" data-self-plugin=\"math\">x &lt; y</span>".into())
        );
        let mut n = node("math", MadeBy::Block, Span::new(0, 7), "\nE = mc^2\n\n");
        n.classes = vec!["eq".into()].into();
        let (out, _) = run(&Math, &n, "");
        assert_eq!(
            out,
            PluginOutput::Raw(
                "<div class=\"self-math self-math-display eq\" data-self-plugin=\"math\">E = mc^2</div>"
                    .into()
            )
        );
    }
}
