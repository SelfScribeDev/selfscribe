//! AST JSON renderer (D52). Track C.
//!
//! Shape, keys in exactly this order:
//!
//! ```text
//! {"nodes":[..],"folds":[..],"diagnostics":[..],"settings":{..},"rules":[..],"imports":[..]}
//! element: {"kind":"element","target":"p","classes":[],"attrs":[["href","x"]],"children":[],
//!           "span":[0,5],"rule":3,"scope":null}
//! text:    {"kind":"text","text":"hi","span":[0,2]}
//! raw:     {"kind":"raw","html":"<pre>..</pre>","span":[0,9],"rule":4}
//! fold:    {"kind":"section","level":1,"span":[a,b]}
//! diagnostic: {"severity":"warning","message":"..","span":[a,b],"file":null,"line":1,"col":1}
//! settings: {"rules":"show","blanklines":"collapse","indent":2,"title":null,"project":"on",
//!            "values":[["key","value"]]}
//! rule: {"id","where","pattern","target","classes","attrs","content","modifiers","style",
//!        "name","scope","origin":{"file","line","col","level"},"overridden_by","disabled_at",
//!        "editor","doc"}
//! import: {"key":"a.self","level":"import","resolved":true}
//! ```
//!
//! Only when the document has them, two more keys follow `imports` (D129, D130):
//! `"palette":[{"name","value","dark","origin"}]` and `"classes":[{"name","style","origin"}]`.
//!
//! Spans are UTF-8 byte offsets (D53). `scope` is the scope's name, `null` for the default.

use std::fmt::Write as _;

use super::html::MAX_RENDER_DEPTH;
use crate::ast::{Document, Fold, ImportRecord, Node, NodeKind, ScopeId, Settings};
use crate::diag::Diagnostic;
use crate::json::{push_opt_str, push_str};
use crate::rules::{
    AttrValue, ClassStyle, EditorHints, Modifiers, Origin, PaletteEntry, QPart, Rule, RuleTable,
};
use crate::span::Span;

/// The document as JSON (D52).
pub fn render(doc: &Document) -> String {
    let mut out = String::with_capacity(256 + doc.source_len * 4);
    out.push_str("{\"nodes\":");
    push_list(&mut out, &doc.nodes, |out, n| push_node(out, n, &doc.table, 0));
    out.push_str(",\"folds\":");
    push_list(&mut out, &doc.folds, push_fold);
    out.push_str(",\"diagnostics\":");
    push_list(&mut out, &doc.diagnostics, push_diagnostic);
    out.push_str(",\"settings\":");
    push_settings(&mut out, &doc.settings);
    out.push_str(",\"rules\":");
    push_list(&mut out, &doc.table.rules, |out, r| push_rule(out, r, &doc.table));
    out.push_str(",\"imports\":");
    push_list(&mut out, &doc.imports, push_import);
    if !doc.table.palette.is_empty() {
        out.push_str(",\"palette\":");
        push_list(&mut out, &doc.table.palette, push_palette);
    }
    if !doc.table.classes.is_empty() {
        out.push_str(",\"classes\":");
        push_list(&mut out, &doc.table.classes, push_class);
    }
    out.push('}');
    out
}

fn push_palette(out: &mut String, e: &PaletteEntry) {
    out.push_str("{\"name\":");
    push_str(out, &e.name);
    out.push_str(",\"value\":");
    push_str(out, &e.value);
    out.push_str(",\"dark\":");
    push_opt_str(out, e.dark.as_deref());
    out.push_str(",\"origin\":");
    push_origin(out, &e.origin);
    out.push('}');
}

fn push_class(out: &mut String, c: &ClassStyle) {
    out.push_str("{\"name\":");
    push_str(out, &c.name);
    if !c.selector.is_empty() {
        out.push_str(",\"selector\":");
        push_str(out, &c.selector);
    }
    out.push_str(",\"style\":");
    push_list(out, &c.style, |out, d| push_str(out, d));
    out.push_str(",\"written\":");
    push_list(out, &c.style_src, |out, d| push_str(out, d));
    out.push_str(",\"origin\":");
    push_origin(out, &c.origin);
    out.push('}');
}

/// One node and its subtree as JSON (the `nodes` entry format).
pub fn node_json(node: &Node, table: &RuleTable) -> String {
    let mut out = String::new();
    push_node(&mut out, node, table, 0);
    out
}

fn push_list<T>(out: &mut String, items: &[T], mut f: impl FnMut(&mut String, &T)) {
    out.push('[');
    for (i, item) in items.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        f(out, item);
    }
    out.push(']');
}

fn push_span(out: &mut String, span: Span) {
    let _ = write!(out, "[{},{}]", span.start, span.end);
}

fn push_opt_num(out: &mut String, n: Option<u32>) {
    match n {
        Some(n) => {
            let _ = write!(out, "{n}");
        }
        None => out.push_str("null"),
    }
}

fn push_bool(out: &mut String, b: bool) {
    out.push_str(if b { "true" } else { "false" });
}

fn push_strings(out: &mut String, items: &[String]) {
    push_list(out, items, |out, s| push_str(out, s));
}

fn scope_name(table: &RuleTable, scope: ScopeId) -> Option<&str> {
    table.scopes.get(scope as usize).and_then(|s| s.name.as_deref())
}

fn push_node(out: &mut String, node: &Node, table: &RuleTable, depth: usize) {
    match node.kind {
        NodeKind::Text => {
            out.push_str("{\"kind\":\"text\",\"text\":");
            push_str(out, &node.text);
            out.push_str(",\"span\":");
            push_span(out, node.span);
        }
        NodeKind::Raw => {
            out.push_str("{\"kind\":\"raw\",\"html\":");
            push_str(out, &node.text);
            out.push_str(",\"span\":");
            push_span(out, node.span);
            out.push_str(",\"rule\":");
            push_opt_num(out, node.rule);
        }
        NodeKind::Element => {
            out.push_str("{\"kind\":\"element\",\"target\":");
            push_str(out, &node.target);
            out.push_str(",\"classes\":");
            push_strings(out, &node.classes);
            out.push_str(",\"attrs\":");
            push_list(out, &node.attrs, |out, (k, v)| {
                out.push('[');
                push_str(out, k);
                out.push(',');
                push_str(out, v);
                out.push(']');
            });
            out.push_str(",\"children\":");
            if depth + 1 < MAX_RENDER_DEPTH {
                push_list(out, &node.children, |out, c| push_node(out, c, table, depth + 1));
            } else {
                out.push_str("[]");
            }
            out.push_str(",\"span\":");
            push_span(out, node.span);
            out.push_str(",\"rule\":");
            push_opt_num(out, node.rule);
            out.push_str(",\"scope\":");
            push_opt_str(out, scope_name(table, node.scope));
        }
    }
    out.push('}');
}

fn push_fold(out: &mut String, fold: &Fold) {
    out.push_str("{\"kind\":");
    push_str(out, fold.kind.as_str());
    let _ = write!(out, ",\"level\":{},\"span\":", fold.level);
    push_span(out, fold.span);
    out.push('}');
}

fn push_diagnostic(out: &mut String, d: &Diagnostic) {
    out.push_str("{\"severity\":");
    push_str(out, d.severity.as_str());
    out.push_str(",\"message\":");
    push_str(out, &d.message);
    out.push_str(",\"span\":");
    push_span(out, d.span);
    out.push_str(",\"file\":");
    push_opt_str(out, d.file.as_deref());
    let _ = write!(out, ",\"line\":{},\"col\":{}}}", d.line, d.col);
}

fn push_settings(out: &mut String, s: &Settings) {
    out.push_str("{\"rules\":");
    push_str(out, if s.rules_hide { "hide" } else { "show" });
    out.push_str(",\"blanklines\":");
    push_str(out, if s.blanklines_keep { "keep" } else { "collapse" });
    let _ = write!(out, ",\"indent\":{},\"title\":", s.indent);
    push_opt_str(out, s.title.as_deref());
    out.push_str(",\"project\":");
    push_str(out, if s.project_off { "off" } else { "on" });
    out.push_str(",\"values\":");
    push_list(out, &s.values, |out, (k, v)| {
        out.push('[');
        push_str(out, k);
        out.push(',');
        push_str(out, v);
        out.push(']');
    });
    out.push('}');
}

/// An attribute value as it is written in a rule: `_2`, `"a _1"`, `noopener`.
fn attr_value_text(v: &AttrValue, slot: char) -> String {
    match v {
        AttrValue::Slot(0) => format!("{slot}#"),
        AttrValue::Slot(n) => format!("{slot}{n}"),
        AttrValue::Bare(s) => s.clone(),
        AttrValue::Quoted(parts) => {
            let mut s = String::from("\"");
            for part in parts {
                match part {
                    QPart::Lit(l) => {
                        for c in l.chars() {
                            if c == '"' || c == '\\' {
                                s.push('\\');
                            }
                            s.push(c);
                        }
                    }
                    QPart::Slot(0) => {
                        let _ = write!(s, "{slot}#");
                    }
                    QPart::Slot(n) => {
                        let _ = write!(s, "{slot}{n}");
                    }
                }
            }
            s.push('"');
            s
        }
    }
}

fn push_origin(out: &mut String, o: &Origin) {
    out.push_str("{\"file\":");
    push_str(out, &o.file);
    let _ = write!(out, ",\"line\":{},\"col\":{},\"level\":", o.line, o.col);
    push_str(out, o.level.as_str());
    out.push('}');
}

fn push_modifiers(out: &mut String, m: &Modifiers) {
    out.push_str("{\"verbatim\":");
    push_bool(out, m.verbatim);
    out.push_str(",\"keep\":");
    push_bool(out, m.keep);
    out.push_str(",\"bound\":");
    push_bool(out, m.bound);
    out.push_str(",\"nest\":");
    push_bool(out, m.nest);
    out.push_str(",\"group\":");
    push_opt_str(out, m.group.as_deref());
    out.push_str(",\"split\":");
    match &m.split {
        Some((sep, target)) => {
            out.push_str("{\"sep\":");
            push_str(out, sep);
            out.push_str(",\"target\":");
            push_str(out, target);
            out.push('}');
        }
        None => out.push_str("null"),
    }
    out.push_str(",\"fold\":");
    match m.fold {
        None => out.push_str("null"),
        Some(level) => {
            let _ = write!(out, "{}", level.unwrap_or(0));
        }
    }
    out.push_str(",\"input\":");
    match m.input {
        Some((kind, checked)) => {
            out.push_str("{\"kind\":");
            push_str(out, kind.as_str());
            out.push_str(",\"checked\":");
            push_bool(out, checked);
            out.push('}');
        }
        None => out.push_str("null"),
    }
    out.push_str(",\"url\":");
    push_bool(out, m.url);
    out.push('}');
}

fn push_editor(out: &mut String, e: &EditorHints) {
    out.push_str("{\"colour\":");
    push_opt_str(out, e.colour.as_deref());
    out.push_str(",\"icon\":");
    push_opt_str(out, e.icon.as_deref());
    out.push_str(",\"bold\":");
    push_bool(out, e.bold);
    out.push_str(",\"italic\":");
    push_bool(out, e.italic);
    out.push_str(",\"hide\":");
    push_bool(out, e.hide);
    out.push_str(",\"key\":");
    push_opt_str(out, e.key.as_deref());
    out.push('}');
}

fn push_rule(out: &mut String, r: &Rule, table: &RuleTable) {
    let _ = write!(out, "{{\"id\":{},\"where\":", r.id);
    push_str(out, r.where_.as_str());
    out.push_str(",\"pattern\":");
    push_str(out, &r.pattern.source);
    out.push_str(",\"target\":");
    push_str(out, &r.target);
    out.push_str(",\"classes\":");
    push_strings(out, &r.classes);
    out.push_str(",\"attrs\":");
    push_list(out, &r.attrs, |out, (k, v)| {
        out.push('[');
        push_str(out, k);
        out.push(',');
        push_str(out, &attr_value_text(v, r.pattern.slot_char));
        out.push(']');
    });
    out.push_str(",\"content\":");
    push_list(out, &r.content, |out, n| {
        let _ = write!(out, "{n}");
    });
    out.push_str(",\"modifiers\":");
    push_modifiers(out, &r.modifiers);
    out.push_str(",\"style\":");
    match &r.style_class {
        Some(class) => {
            out.push_str("{\"class\":");
            push_str(out, class);
            out.push_str(",\"decls\":");
            push_strings(out, &r.style);
            // As written: style words and declarations (D275).
            out.push_str(",\"written\":");
            push_strings(out, &r.style_src);
            out.push('}');
        }
        None => out.push_str("null"),
    }
    out.push_str(",\"name\":");
    push_opt_str(out, r.name.as_deref());
    out.push_str(",\"scope\":");
    push_opt_str(out, scope_name(table, r.scope));
    out.push_str(",\"origin\":");
    push_origin(out, &r.origin);
    out.push_str(",\"overridden_by\":");
    push_opt_num(out, r.overridden_by);
    out.push_str(",\"disabled_at\":");
    match &r.disabled_at {
        Some(o) => push_origin(out, o),
        None => out.push_str("null"),
    }
    out.push_str(",\"editor\":");
    push_editor(out, &r.editor);
    out.push_str(",\"doc\":");
    push_opt_str(out, r.doc.as_deref());
    out.push('}');
}

fn push_import(out: &mut String, i: &ImportRecord) {
    out.push_str("{\"key\":");
    push_str(out, &i.key);
    out.push_str(",\"level\":");
    push_str(out, i.level.as_str());
    out.push_str(",\"resolved\":");
    push_bool(out, i.resolved);
    out.push('}');
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ast::{FoldKind, MadeBy};
    use crate::diag::Severity;
    use crate::options::Level;
    use crate::render::test_util::{doc, sp, styled};
    use crate::rules::{InputKind, ScopeTable};

    #[test]
    fn small_document_exact() {
        // ~~~ selfscribe / line ! _ -> p.x { color: red } / scope s / inline [_](_) -> a href=_2 "t _1" / ~~~
        let mut para = Node::element("p", MadeBy::Line, sp(40, 50));
        para.classes = vec!["x".into(), "self-r1".into()].into();
        para.rule = Some(1);
        let mut link = Node::element("a", MadeBy::Inline, sp(42, 50));
        link.rule = Some(2);
        link.scope = 1;
        link.attrs = vec![("href".into(), "u\"".into())].into();
        link.children.push(Node::text("hi\n", sp(43, 45)));
        para.children.push(link);
        let mut d = doc(vec![para, Node::raw("<b>&</b>", sp(51, 60), Some(3))]);
        d.folds.push(Fold { kind: FoldKind::Rules, level: 0, span: sp(6, 38) });
        d.diagnostics.push(Diagnostic {
            severity: Severity::Warning,
            message: "unknown target 'x'".into(),
            span: sp(7, 8),
            file: Some("b.self".into()),
            line: 2,
            col: 1,
        });
        d.settings.title = Some("T".into());
        d.settings.values = vec![("title".into(), "T".into()), ("name".into(), "Ada".into())];
        d.table.scopes.push(ScopeTable { name: Some("s".into()), declared: true, ..ScopeTable::default() });
        let mut r1 = styled(1, "doc.self", 2, None, &["color: red"]);
        r1.pattern.source = "! _".into();
        r1.classes = vec!["x".into()];
        r1.content = vec![1];
        r1.modifiers.group = Some("ul.t".into());
        r1.modifiers.fold = Some(None);
        r1.modifiers.input = Some((InputKind::Checkbox, true));
        r1.modifiers.split = Some(("|".into(), "td".into()));
        let mut r2 = crate::render::test_util::rule(2, "inline", "a", "doc.self", 4);
        r2.pattern.source = "[_](_)".into();
        r2.scope = 1;
        r2.attrs = vec![
            ("href".into(), AttrValue::Slot(2)),
            ("title".into(), AttrValue::Quoted(vec![QPart::Lit("t \"".into()), QPart::Slot(1)])),
            ("rel".into(), AttrValue::Bare("no".into())),
        ];
        r2.overridden_by = Some(3);
        r2.disabled_at = Some(Origin { file: "doc.self".into(), line: 5, col: 1, level: Level::Document });
        r2.editor.colour = Some("red".into());
        r2.editor.bold = true;
        r2.doc = Some("Link".into());
        r2.name = Some("lnk".into());
        d.table.rules = vec![r1, r2];
        d.imports.push(ImportRecord { key: "b.self".into(), level: Level::Import, resolved: false });
        let expected = concat!(
            "{\"nodes\":[",
            "{\"kind\":\"element\",\"target\":\"p\",\"classes\":[\"x\",\"self-r1\"],\"attrs\":[],\"children\":[",
            "{\"kind\":\"element\",\"target\":\"a\",\"classes\":[],\"attrs\":[[\"href\",\"u\\\"\"]],\"children\":[",
            "{\"kind\":\"text\",\"text\":\"hi\\n\",\"span\":[43,45]}",
            "],\"span\":[42,50],\"rule\":2,\"scope\":\"s\"}",
            "],\"span\":[40,50],\"rule\":1,\"scope\":null},",
            "{\"kind\":\"raw\",\"html\":\"<b>&</b>\",\"span\":[51,60],\"rule\":3}",
            "],\"folds\":[{\"kind\":\"rules\",\"level\":0,\"span\":[6,38]}],",
            "\"diagnostics\":[{\"severity\":\"warning\",\"message\":\"unknown target 'x'\",\"span\":[7,8],",
            "\"file\":\"b.self\",\"line\":2,\"col\":1}],",
            "\"settings\":{\"rules\":\"show\",\"blanklines\":\"collapse\",\"indent\":2,\"title\":\"T\",",
            "\"project\":\"on\",\"values\":[[\"title\",\"T\"],[\"name\",\"Ada\"]]},",
            "\"rules\":[",
            "{\"id\":1,\"where\":\"line\",\"pattern\":\"! _\",\"target\":\"p\",\"classes\":[\"x\"],\"attrs\":[],",
            "\"content\":[1],\"modifiers\":{\"verbatim\":false,\"keep\":false,\"bound\":false,\"nest\":false,",
            "\"group\":\"ul.t\",\"split\":{\"sep\":\"|\",\"target\":\"td\"},\"fold\":0,",
            "\"input\":{\"kind\":\"checkbox\",\"checked\":true},\"url\":false},",
            "\"style\":{\"class\":\"self-r1\",\"decls\":[\"color: red\"],\"written\":[\"color: red\"]},\"name\":null,\"scope\":null,",
            "\"origin\":{\"file\":\"doc.self\",\"line\":2,\"col\":1,\"level\":\"document\"},",
            "\"overridden_by\":null,\"disabled_at\":null,",
            "\"editor\":{\"colour\":null,\"icon\":null,\"bold\":false,\"italic\":false,\"hide\":false,\"key\":null},\"doc\":null},",
            "{\"id\":2,\"where\":\"inline\",\"pattern\":\"[_](_)\",\"target\":\"a\",\"classes\":[],",
            "\"attrs\":[[\"href\",\"_2\"],[\"title\",\"\\\"t \\\\\\\"_1\\\"\"],[\"rel\",\"no\"]],",
            "\"content\":[],\"modifiers\":{\"verbatim\":false,\"keep\":false,\"bound\":false,\"nest\":false,",
            "\"group\":null,\"split\":null,\"fold\":null,\"input\":null,\"url\":false},",
            "\"style\":null,\"name\":\"lnk\",\"scope\":\"s\",",
            "\"origin\":{\"file\":\"doc.self\",\"line\":4,\"col\":1,\"level\":\"document\"},",
            "\"overridden_by\":3,\"disabled_at\":{\"file\":\"doc.self\",\"line\":5,\"col\":1,\"level\":\"document\"},",
            "\"editor\":{\"colour\":\"red\",\"icon\":null,\"bold\":true,\"italic\":false,\"hide\":false,\"key\":null},",
            "\"doc\":\"Link\"}",
            "],\"imports\":[{\"key\":\"b.self\",\"level\":\"import\",\"resolved\":false}]}"
        );
        assert_eq!(render(&d), expected);
    }

    #[test]
    fn empty_document_and_single_node() {
        let d = doc(Vec::new());
        assert_eq!(
            render(&d),
            "{\"nodes\":[],\"folds\":[],\"diagnostics\":[],\"settings\":{\"rules\":\"show\",\
             \"blanklines\":\"collapse\",\"indent\":2,\"title\":null,\"project\":\"on\",\"values\":[]},\
             \"rules\":[],\"imports\":[]}"
        );
        assert_eq!(
            node_json(&Node::text("a", sp(0, 1)), &d.table),
            "{\"kind\":\"text\",\"text\":\"a\",\"span\":[0,1]}"
        );
    }
}
