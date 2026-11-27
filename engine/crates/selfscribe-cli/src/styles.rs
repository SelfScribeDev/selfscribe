//! Document styles (D79, 04 §6): `set style WORD ...` gives a standalone page a look. The
//! engine only stores the variable; the CLI reads it, wraps the page as
//! `.self-page.self-s-WORD > .self-doc` and inlines the shared stylesheet `templates/styles.css`.
//! The word logic matches `selfscribe/styles` (`styleWords`) in the JS package.

use selfscribe_core::Document;

/// The shared document styles stylesheet.
pub const STYLES_CSS: &str = include_str!("../../../../templates/styles.css");

/// Every style word (the JS catalog `STYLES`, same order).
pub const WORDS: &[&str] = &[
    "paper",
    "newspaper",
    "academic",
    "dark",
    "light",
    "wide",
    "compact",
    "serif",
    "sans",
    "mono",
    "justified",
    "numbered",
    "dropcap",
    "columns",
];

/// Groups where the last word written wins.
pub const EXCLUSIVE: &[&[&str]] = &[&["dark", "light", "paper"], &["serif", "sans", "mono"]];

/// The words in effect for a `set style` value: known words only (case-insensitive, split on
/// spaces and commas), `none` drops what came before it, one word per exclusive group (the
/// last), no repeats, written order otherwise.
pub fn words(value: &str) -> Vec<&'static str> {
    let mut out: Vec<&'static str> = Vec::new();
    for raw in value.split(|c: char| c.is_whitespace() || c == ',').filter(|w| !w.is_empty()) {
        let lower = raw.to_ascii_lowercase();
        if lower == "none" {
            out.clear();
            continue;
        }
        let Some(&word) = WORDS.iter().find(|w| **w == lower) else { continue };
        let group: &[&str] = EXCLUSIVE.iter().copied().find(|g| g.contains(&word)).unwrap_or(&[]);
        out.retain(|w| *w != word && !group.contains(w));
        out.push(word);
    }
    out
}

/// The style words of a parsed document (its `set style`, imports included, D15).
pub fn of_document(doc: &Document) -> Vec<&'static str> {
    doc.settings.values.iter().rev().find(|(k, _)| k == "style").map(|(_, v)| words(v)).unwrap_or_default()
}

/// `self-page self-base self-s-dark self-s-wide` for a standalone page's `<body>`.
pub fn body_class(words: &[&str]) -> String {
    let mut class = String::from("self-page self-base");
    for w in words {
        class.push_str(" self-s-");
        class.push_str(w);
    }
    class
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn words_like_the_js_package() {
        assert_eq!(words("Dark  wide,numbered"), ["dark", "wide", "numbered"]);
        assert_eq!(words("wide sparkly wide"), ["wide"]);
        assert_eq!(words("dark wide light"), ["wide", "light"]);
        assert_eq!(words("serif sans mono"), ["mono"]);
        assert_eq!(words("paper dark"), ["dark"]);
        assert_eq!(words("dark wide none compact"), ["compact"]);
        assert_eq!(words(""), [] as [&str; 0]);
        assert_eq!(words("none"), [] as [&str; 0]);
    }

    #[test]
    fn the_stylesheet_has_exactly_these_words() {
        let mut found: Vec<&str> = Vec::new();
        let mut rest = STYLES_CSS;
        while let Some(i) = rest.find(".self-s-") {
            rest = &rest[i + ".self-s-".len()..];
            let end = rest.find(|c: char| !c.is_ascii_lowercase()).unwrap_or(rest.len());
            let w = &rest[..end];
            if !w.is_empty() && !found.contains(&w) {
                found.push(w);
            }
        }
        found.sort_unstable();
        let mut known = WORDS.to_vec();
        known.sort_unstable();
        assert_eq!(found, known);
    }

    #[test]
    fn body_classes() {
        assert_eq!(body_class(&["dark", "wide"]), "self-page self-base self-s-dark self-s-wide");
    }
}
