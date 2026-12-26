//! Builders for hand-made ASTs and rule tables in renderer tests.

use crate::ast::{Document, MadeBy, Node, Settings, TargetKind};
use crate::options::Level;
use crate::rules::{Modifiers, Origin, Pattern, Rule, RuleTable, ScopeTable, Where};
use crate::span::Span;

/// A rule with defaults for everything but the given fields.
pub fn rule(id: u32, where_: &str, target: &str, file: &str, line: u32) -> Rule {
    Rule {
        id,
        where_: Where::parse(where_).unwrap_or(Where::Line),
        pattern: Pattern {
            open: Vec::new(),
            close: Vec::new(),
            source: String::new(),
            len: 0,
            slot_char: '_',
        },
        target: target.to_string(),
        classes: Vec::new(),
        tkind: TargetKind::Element,
        attrs: Vec::new(),
        content: Vec::new(),
        modifiers: Modifiers::default(),
        style: Vec::new(),
        style_src: Vec::new(),
        style_class: None,
        name: None,
        scope: 0,
        origin: Origin {
            file: file.to_string(),
            line,
            col: 1,
            level: if file.contains('.') { Level::Document } else { Level::Builtin },
        },
        overridden_by: None,
        disabled_at: None,
        editor: crate::rules::EditorHints::default(),
        doc: None,
        full_form: false,
        text: String::new(),
        rewrite: None,
        #[cfg(feature = "re")]
        regex: None,
    }
}

/// A styled rule: `style_class` is `as` name or `self-rN`.
pub fn styled(id: u32, file: &str, line: u32, class: Option<&str>, decls: &[&str]) -> Rule {
    let mut r = rule(id, "line", "p", file, line);
    r.style_class = Some(class.map_or_else(|| format!("self-r{id}"), str::to_string));
    r.name = class.map(str::to_string);
    r.style = decls.iter().map(|d| (*d).to_string()).collect();
    r.style_src = r.style.clone();
    r
}

/// An empty document holding `nodes`.
pub fn doc(nodes: Vec<Node>) -> Document {
    Document {
        nodes,
        folds: Vec::new(),
        diagnostics: Vec::new(),
        settings: Settings::default(),
        table: RuleTable { rules: Vec::new(), scopes: vec![ScopeTable::default()], ..RuleTable::default() },
        imports: Vec::new(),
        rules_span: None,
        extra_decorations: Vec::new(),
        marks: Vec::new(),
        source_len: 0,
    }
}

/// An empty document whose table holds `rules`.
pub fn doc_with_rules(rules: Vec<Rule>) -> Document {
    let mut d = doc(Vec::new());
    d.table.rules = rules;
    d
}

/// Span shorthand.
pub fn sp(a: usize, b: usize) -> Span {
    Span::new(a, b)
}

/// A text node.
pub fn t(s: &str) -> Node {
    Node::text(s, Span::default())
}

/// An element node made by `made_by` with `rule`, classes and children.
pub fn el(target: &str, made_by: MadeBy, rule: Option<u32>, classes: &[&str], children: Vec<Node>) -> Node {
    let mut n = Node::element(target, made_by, Span::default());
    n.rule = rule;
    n.classes = classes.iter().map(|c| (*c).to_string()).collect();
    n.children = children;
    n
}

/// Same as [`el`] with a target kind.
pub fn elk(
    target: &str,
    tkind: TargetKind,
    made_by: MadeBy,
    rule: Option<u32>,
    classes: &[&str],
    children: Vec<Node>,
) -> Node {
    let mut n = el(target, made_by, rule, classes, children);
    n.tkind = tkind;
    n
}

/// A paragraph of inline children.
pub fn p(children: Vec<Node>) -> Node {
    el("p", MadeBy::Paragraph, None, &[], children)
}

/// Adds attributes to a node.
pub fn with_attrs(mut n: Node, attrs: &[(&str, &str)]) -> Node {
    n.attrs = attrs.iter().map(|(k, v)| ((*k).into(), (*v).into())).collect();
    n
}

/// The input control a line rule with `input=KIND [checked]` produces (forms off).
pub fn input(kind: &str, checked: bool) -> Node {
    let mut attrs = vec![("type", kind)];
    if checked {
        attrs.push(("checked", ""));
    }
    attrs.push(("disabled", ""));
    with_attrs(el("input", MadeBy::Input, None, &[], Vec::new()), &attrs)
}

/// Reads a conformance fixture companion file, e.g. `("003-colour-comments", "html")`.
pub fn fixture(stem: &str, ext: &str) -> String {
    let path = format!("{}/../../../spec/conformance/{stem}.{ext}", env!("CARGO_MANIFEST_DIR"));
    std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}")).unwrap()
}

/// D57 normalisation: CRLF to LF, `>[ \t]*\n\s*<` to `><`, trim.
pub fn normalise(s: &str) -> String {
    let s = s.replace("\r\n", "\n");
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        out.push(c);
        i += 1;
        if c != '>' {
            continue;
        }
        let mut j = i;
        while j < chars.len() && (chars[j] == ' ' || chars[j] == '\t') {
            j += 1;
        }
        if j >= chars.len() || chars[j] != '\n' {
            continue;
        }
        let mut k = j;
        while k < chars.len() && chars[k].is_whitespace() {
            k += 1;
        }
        if k < chars.len() && chars[k] == '<' {
            i = k;
        }
    }
    out.trim().to_string()
}
