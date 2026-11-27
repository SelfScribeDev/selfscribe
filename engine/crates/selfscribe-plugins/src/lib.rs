//! Built-in engine-half plugins (04 §3, D49). Track C.
//!
//! Each plugin sits behind a cargo feature of the same name (`csv` covers `csv` and `tsv`).
//! Plugins run at the end of `parse` (D47); whatever HTML they return is trusted, so every
//! piece of document text they put into `Raw` output goes through the renderer's escaping.
#![forbid(unsafe_code)]
#![deny(
    clippy::indexing_slicing,
    clippy::string_slice,
    clippy::panic,
    clippy::unwrap_used,
    clippy::expect_used
)]
#![cfg_attr(test, allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing))]

#[cfg(feature = "cite")]
pub mod cite;
#[cfg(feature = "csv")]
pub mod csv;
#[cfg(feature = "data")]
pub mod data;
#[cfg(feature = "emoji")]
pub mod emoji;
#[cfg(feature = "emoji")]
pub mod emoji_table;
#[cfg(feature = "equation")]
pub mod equation;
#[cfg(feature = "glossary")]
pub mod glossary;
#[cfg(feature = "include")]
pub mod include;
#[cfg(feature = "math")]
pub mod math;
#[cfg(feature = "mermaid")]
pub mod mermaid;
#[cfg(feature = "notes")]
pub mod notes;
#[cfg(feature = "equation")]
pub mod numbered;
#[cfg(feature = "progress")]
pub mod progress;
#[cfg(feature = "var")]
pub mod var;

mod util;

#[cfg(test)]
pub(crate) mod testing;

use selfscribe_core::Registry;

/// A registry with every built-in plugin enabled by cargo features.
pub fn builtins() -> Registry {
    #[allow(unused_mut)] // with every feature off nothing is registered
    let mut r = Registry::new();
    #[cfg(feature = "emoji")]
    r.register(Box::new(emoji::Emoji));
    #[cfg(feature = "mermaid")]
    r.register(Box::new(mermaid::Mermaid));
    #[cfg(feature = "math")]
    r.register(Box::new(math::Math));
    #[cfg(feature = "csv")]
    {
        r.register(Box::new(csv::Csv::comma()));
        r.register(Box::new(csv::Csv::tab()));
    }
    #[cfg(feature = "var")]
    r.register(Box::new(var::Var));
    #[cfg(feature = "include")]
    r.register(Box::new(include::Include));
    #[cfg(feature = "data")]
    {
        r.register(Box::new(data::Data));
        r.register(Box::new(data::View));
    }
    #[cfg(feature = "notes")]
    {
        r.register(Box::new(notes::FootRef));
        r.register(Box::new(notes::Footnote));
    }
    #[cfg(feature = "cite")]
    {
        r.register(Box::new(cite::Citation));
        r.register(Box::new(cite::Bibliography));
    }
    #[cfg(feature = "equation")]
    {
        r.register(Box::new(equation::Equation));
        r.register(Box::new(equation::EqRef));
        r.register(Box::new(numbered::Numbered));
        r.register(Box::new(numbered::Ref));
    }
    #[cfg(feature = "glossary")]
    {
        r.register(Box::new(glossary::Glossary));
        r.register(Box::new(glossary::Abbreviation));
    }
    #[cfg(feature = "progress")]
    r.register(Box::new(progress::Progress));
    r
}

/// The node's text content with surrounding whitespace removed: the name or path slot.
pub fn trimmed_content(node: &selfscribe_core::Node) -> String {
    node.text_content().trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[cfg(all(
        feature = "emoji",
        feature = "mermaid",
        feature = "math",
        feature = "csv",
        feature = "var",
        feature = "include",
        feature = "data",
        feature = "notes",
        feature = "cite",
        feature = "equation",
        feature = "glossary",
        feature = "progress"
    ))]
    fn builtins_registers_every_default_feature() {
        let r = builtins();
        assert_eq!(
            r.names(),
            vec![
                "emoji",
                "mermaid",
                "math",
                "csv",
                "tsv",
                "var",
                "include",
                "data",
                "view",
                "footref",
                "footnote",
                "citation",
                "bibliography",
                "equation",
                "eqref",
                "numbered",
                "ref",
                "glossary",
                "abbreviation",
                "progress"
            ]
        );
    }

    #[test]
    fn trimmed_content_joins_and_trims() {
        let mut n = selfscribe_core::Node::element(
            "var",
            selfscribe_core::ast::MadeBy::Inline,
            selfscribe_core::Span::default(),
        );
        n.children.push(selfscribe_core::Node::text(" \tna", selfscribe_core::Span::default()));
        n.children.push(selfscribe_core::Node::text("me\n ", selfscribe_core::Span::default()));
        assert_eq!(trimmed_content(&n), "name");
    }
}
