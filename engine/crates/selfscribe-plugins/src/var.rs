//! `var`: a variable's value as text (D49).

use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::Node;

/// Content is the variable name (trimmed). Host `vars` first, then document settings and
/// variables (including `title`). Missing: empty text, no diagnostic.
pub struct Var;

impl Plugin for Var {
    fn name(&self) -> &'static str {
        "var"
    }

    fn render(&self, node: &Node, ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let name = crate::trimmed_content(node);
        PluginOutput::Text(ctx.var(&name).unwrap_or("").to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{node, run_with, FakeHost};
    use selfscribe_core::ast::{MadeBy, Settings};
    use selfscribe_core::Span;

    #[test]
    fn host_then_settings_then_empty() {
        let mut settings = Settings { title: Some("Doc".into()), ..Settings::default() };
        settings.set_value("name", "Ada");
        settings.set_value("city", "Paris");
        let vars = vec![("name".to_string(), "Grace".to_string())];
        let mut host = FakeHost::default();
        let mut get = |content: &str| {
            let n = node("var", MadeBy::Inline, Span::new(0, 8), content);
            run_with(&Var, &n, "", &vars, &settings, &mut host)
        };
        assert_eq!(get(" name "), PluginOutput::Text("Grace".into()));
        assert_eq!(get("city"), PluginOutput::Text("Paris".into()));
        assert_eq!(get("title"), PluginOutput::Text("Doc".into()));
        assert_eq!(get("missing"), PluginOutput::Text(String::new()));
        assert_eq!(
            host.diagnostics,
            [] as [(selfscribe_core::Severity, selfscribe_core::Span, std::string::String); 0]
        );
    }
}
