//! Stage 5: renderers, pure functions of the AST (03 §3). Track C owns this module.

pub mod css;
pub mod decorations;
pub mod html;
pub mod json;
pub mod text;
pub mod tree;

#[cfg(test)]
mod fixtures;
#[cfg(test)]
mod rule_style_tests;
#[cfg(test)]
pub(crate) mod test_util;

use crate::span::Span;

/// Result of [`crate::render_html`] (03 §5, D65).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct HtmlOutput {
    /// Body HTML: every rendering top-level node followed by `\n`.
    pub html: String,
    /// The `<style>` contents (D41), without the `<style>` tags.
    pub css: String,
    /// Each rendering top-level node's span and HTML, for hybrid mode.
    pub blocks: Vec<(Span, String)>,
}
