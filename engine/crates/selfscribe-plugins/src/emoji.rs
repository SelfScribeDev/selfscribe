//! `emoji`: a shortcode to its character (D49).

use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::Node;

use crate::emoji_table::lookup;

/// Content is a short name (trimmed); output is the emoji from the bundled table, or the
/// matched source text unchanged if the name is unknown. Plain text either way (D46).
pub struct Emoji;

impl Plugin for Emoji {
    fn name(&self) -> &'static str {
        "emoji"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        match lookup(&crate::trimmed_content(node)) {
            Some(e) => PluginOutput::Text(e.to_string()),
            None => PluginOutput::Text(ctx.source_text(node.span).to_string()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::emoji_table::EMOJI;
    use crate::testing::{node, run};
    use selfscribe_core::ast::MadeBy;
    use selfscribe_core::Span;

    #[test]
    fn required_names() {
        let required = [
            ("smile", "\u{1F604}"),
            ("heart", "\u{2764}\u{FE0F}"),
            ("+1", "\u{1F44D}"),
            ("rocket", "\u{1F680}"),
            ("tada", "\u{1F389}"),
            ("warning", "\u{26A0}\u{FE0F}"),
        ];
        for (name, e) in required {
            assert_eq!(lookup(name), Some(e), "{name}");
        }
        assert!(EMOJI.len() >= 150, "{}", EMOJI.len());
    }

    #[test]
    fn table_is_sorted_and_unique() {
        for pair in EMOJI.windows(2) {
            assert!(pair[0].0 < pair[1].0, "{} !< {}", pair[0].0, pair[1].0);
        }
    }

    #[test]
    fn known_and_unknown() {
        let src = ":smile: : tada : :nope:";
        let (out, _) = run(&Emoji, &node("emoji", MadeBy::Inline, Span::new(0, 7), "smile"), src);
        assert_eq!(out, PluginOutput::Text("\u{1F604}".into()));
        let (out, _) = run(&Emoji, &node("emoji", MadeBy::Inline, Span::new(8, 16), " tada "), src);
        assert_eq!(out, PluginOutput::Text("\u{1F389}".into()));
        let (out, _) = run(&Emoji, &node("emoji", MadeBy::Inline, Span::new(17, 23), "nope"), src);
        assert_eq!(out, PluginOutput::Text(":nope:".into()));
    }
}
