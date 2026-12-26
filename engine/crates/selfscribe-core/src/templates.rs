//! Built-in rule sets from `templates/`, compiled in (05 §1, D17).

/// Names that `use NAME` resolves without the host resolver.
pub const BUILTIN_NAMES: &[&str] =
    &["markdown", "bbcode", "comments", "form", "plain", "workbook", "data", "drawings", "wording"];

/// The text of a built-in template.
pub fn builtin(name: &str) -> Option<&'static str> {
    match name {
        "markdown" => Some(include_str!("../../../../templates/markdown.self")),
        "bbcode" => Some(include_str!("../../../../templates/bbcode.self")),
        "comments" => Some(include_str!("../../../../templates/comments.self")),
        "form" => Some(include_str!("../../../../templates/form.self")),
        "plain" => Some(include_str!("../../../../templates/plain.self")),
        "workbook" => Some(include_str!("../../../../templates/workbook.self")),
        "data" => Some(include_str!("../../../../templates/data.self")),
        "drawings" => Some(include_str!("../../../../templates/drawings.self")),
        "wording" => Some(include_str!("../../../../templates/wording.self")),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_builtin_has_a_rules_block() {
        for name in BUILTIN_NAMES {
            let text = builtin(name).unwrap_or_default();
            assert!(text.starts_with("~~~ selfscribe"), "{name}");
        }
        assert!(builtin("nope").is_none());
    }
}
