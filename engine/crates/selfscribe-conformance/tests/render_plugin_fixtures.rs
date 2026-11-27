//! Track C: plugin fixtures reproduced from hand-built ASTs.
//!
//! The body parser is built by another track, so these tests build the AST it will produce
//! (node table in docs/tracks/phase1-engine.md), run the real built-in plugins the way the
//! plugin phase does (D47), render, and compare with the fixture `.html` after D57
//! normalisation.
#![allow(clippy::unwrap_used, clippy::expect_used, clippy::indexing_slicing)]

use selfscribe_conformance::{fixtures_dir, normalise};
use selfscribe_core::ast::{MadeBy, Node, Settings, TargetKind};
use selfscribe_core::diag::Severity;
use selfscribe_core::plugin::{PluginCtx, PluginHost, PluginOutput};
use selfscribe_core::rules::{RuleTable, ScopeTable};
use selfscribe_core::{Document, Span};

use MadeBy::{Block, Group, Inline, Line, Paragraph};

#[derive(Default)]
struct Host {
    parts: Vec<(String, Vec<Node>)>,
    diagnostics: Vec<(Severity, Span, String)>,
}

impl PluginHost for Host {
    fn include(&mut self, path: &str, at: Span) -> Vec<Node> {
        let mut nodes =
            self.parts.iter().find(|(k, _)| k == path).map(|(_, v)| v.clone()).unwrap_or_default();
        for n in &mut nodes {
            stamp(n, at);
        }
        nodes
    }

    fn diagnostic(&mut self, severity: Severity, span: Span, message: String) {
        self.diagnostics.push((severity, span, message));
    }
}

fn stamp(n: &mut Node, at: Span) {
    n.span = at;
    for c in &mut n.children {
        stamp(c, at);
    }
}

struct Env {
    source: String,
    settings: Settings,
    host: Host,
}

impl Env {
    fn new(stem: &str) -> Self {
        let source = std::fs::read_to_string(fixtures_dir().join(format!("{stem}.self"))).unwrap();
        Env { source, settings: Settings::default(), host: Host::default() }
    }

    /// Span of the first occurrence of `needle` in the source.
    fn span_of(&self, needle: &str) -> Span {
        let start = self.source.find(needle).unwrap();
        Span::new(start, start + needle.len())
    }

    /// Replaces plugin nodes (recursively) the way the parser's plugin phase does.
    fn run_plugins(&mut self, nodes: Vec<Node>) -> Vec<Node> {
        let registry = selfscribe_plugins::builtins();
        let mut out = Vec::new();
        for mut node in nodes {
            if node.tkind != TargetKind::Plugin {
                let children = std::mem::take(&mut node.children);
                node.children = self.run_plugins(children);
                out.push(node);
                continue;
            }
            let plugin = registry.get(&node.target).unwrap();
            let mut ctx = PluginCtx {
                source: &self.source,
                settings: &self.settings,
                vars: &[],
                rule: None,
                made_by: node.made_by,
                host: &mut self.host,
            };
            match plugin.render(&node, &mut ctx) {
                PluginOutput::Raw(html) => out.push(Node::raw(html, node.span, node.rule)),
                PluginOutput::Text(text) if node.classes.is_empty() => out.push(Node::text(text, node.span)),
                PluginOutput::Text(text) => {
                    let mut span = Node::element("span", MadeBy::Other, node.span);
                    span.classes.clone_from(&node.classes);
                    span.rule = node.rule;
                    span.children.push(Node::text(text, node.span));
                    out.push(span);
                }
                PluginOutput::Nodes(nodes) => out.extend(nodes),
                PluginOutput::Nothing => {}
            }
        }
        out
    }

    fn check(&mut self, stem: &str, nodes: Vec<Node>) {
        let nodes = self.run_plugins(nodes);
        let doc = Document {
            nodes,
            folds: Vec::new(),
            diagnostics: Vec::new(),
            settings: self.settings.clone(),
            table: RuleTable {
                rules: Vec::new(),
                scopes: vec![ScopeTable::default()],
                ..RuleTable::default()
            },
            imports: Vec::new(),
            rules_span: None,
            extra_decorations: Vec::new(),
            marks: Vec::new(),
            source_len: self.source.len(),
        };
        let html = selfscribe_core::render_html(&doc).html;
        let expected = std::fs::read_to_string(fixtures_dir().join(format!("{stem}.html"))).unwrap();
        assert_eq!(normalise(&html), normalise(&expected), "{stem}");
    }
}

fn t(s: &str) -> Node {
    Node::text(s, Span::default())
}

fn el(target: &str, made_by: MadeBy, rule: Option<u32>, classes: &[&str], children: Vec<Node>) -> Node {
    let mut n = Node::element(target, made_by, Span::default());
    n.rule = rule;
    n.classes = classes.iter().map(|c| (*c).to_string()).collect();
    n.children = children;
    n
}

fn p(children: Vec<Node>) -> Node {
    el("p", Paragraph, None, &[], children)
}

/// A plugin node as the parser leaves it before the plugin phase.
fn plugin(target: &str, made_by: MadeBy, rule: u32, span: Span, classes: &[&str], content: &str) -> Node {
    let mut n = el(target, made_by, Some(rule), classes, vec![Node::text(content, span)]);
    n.tkind = TargetKind::Plugin;
    n.span = span;
    n
}

fn hidden(made_by: MadeBy, rule: u32, content: &str) -> Node {
    let mut n = el("hidden", made_by, Some(rule), &[], vec![t(content)]);
    n.tkind = TargetKind::Hidden;
    n
}

fn input(kind: &str) -> Node {
    let mut n = el("input", MadeBy::Input, None, &[], Vec::new());
    n.attrs = vec![("type".into(), kind.into()), ("disabled".into(), "".into())].into();
    n
}

#[test]
fn f065_block_single_line() {
    let mut env = Env::new("065-block-single-line");
    let s = Span::default();
    env.check(
        "065-block-single-line",
        vec![
            p(vec![t("a <!-- not a block --> b")]),
            hidden(Block, 1, "hidden note"),
            plugin("math", Block, 2, s, &[], "x^2 < y"),
            plugin("math", Block, 2, s, &[], "\\frac{1}{2}\n"),
        ],
    );
}

#[test]
fn f067_block_longest_opener() {
    let mut env = Env::new("067-block-longest-opener");
    let mut code = el("code", Block, Some(1), &[], vec![t("x\n")]);
    code.attrs = vec![("lang".into(), "js".into())].into();
    env.check(
        "067-block-longest-opener",
        vec![plugin("mermaid", Block, 2, Span::default(), &[], "graph TD; A-->B\n"), code],
    );
}

#[test]
fn f083_use_form() {
    let mut env = Env::new("083-use-form");
    env.settings.set_value("name", "Ada");
    let name = env.span_of("{{name}}");
    env.check(
        "083-use-form",
        vec![
            el("h1", Line, Some(3), &[], vec![t("Sign up")]),
            el("label", Line, Some(30), &[], vec![input("text"), t("Your name")]),
            el("label", Line, Some(31), &[], vec![input("checkbox"), t("Subscribe")]),
            el("label", Line, Some(32), &[], vec![input("radio"), t("Maybe")]),
            p(vec![
                t("Hello "),
                plugin("var", Inline, 33, name, &[], "name"),
                t(", "),
                el("em", Inline, Some(20), &[], vec![t("welcome")]),
            ]),
            p(vec![t("[ ] outside scope")]),
        ],
    );
}

#[test]
fn f085_emoji() {
    let mut env = Env::new("085-emoji");
    let spans: Vec<Span> =
        [":smile:", ":heart:", ":+1:", ":nope:", ";rocket;"].iter().map(|s| env.span_of(s)).collect();
    env.check(
        "085-emoji",
        vec![p(vec![
            plugin("emoji", Inline, 1, spans[0], &[], "smile"),
            t(" "),
            plugin("emoji", Inline, 1, spans[1], &[], "heart"),
            t(" "),
            plugin("emoji", Inline, 1, spans[2], &[], "+1"),
            t(" "),
            plugin("emoji", Inline, 1, spans[3], &[], "nope"),
            t(" "),
            plugin("emoji", Inline, 2, spans[4], &["big", "self-r2"], "rocket"),
        ])],
    );
    assert_eq!(
        env.host.diagnostics,
        [] as [(selfscribe_core::Severity, selfscribe_core::Span, std::string::String); 0]
    );
}

#[test]
fn f086_mermaid_math() {
    let mut env = Env::new("086-mermaid-math");
    let s = Span::default();
    env.check(
        "086-mermaid-math",
        vec![
            plugin("mermaid", Block, 1, s, &[], "a --> b & <c>\n"),
            p(vec![t("Inline "), plugin("math", Inline, 2, s, &[], "x < y"), t(" here.")]),
            plugin("math", Block, 3, s, &[], "E = mc^2\n"),
        ],
    );
}

#[test]
fn f087_csv_tsv() {
    let mut env = Env::new("087-csv-tsv");
    let s = Span::default();
    env.check(
        "087-csv-tsv",
        vec![
            plugin(
                "csv",
                Block,
                1,
                s,
                &[],
                "name, \"age, years\" ,note\nAda,36,\"said \"\"hi\"\"\"\n\nBob , 7,\n",
            ),
            plugin("tsv", Block, 2, s, &[], "a\tb\n"),
        ],
    );
}

#[test]
fn f088_include() {
    let mut env = Env::new("088-include");
    let li = |children: Vec<Node>| el("li", Line, Some(2), &[], children);
    let part = vec![el(
        "ul",
        Group,
        None,
        &[],
        // The part's own `inline *_* -> strong` (rule 4, after the document's three) reads it (D263).
        vec![li(vec![el("strong", Inline, Some(4), &[], vec![t("one")])]), li(vec![t("two")])],
    )];
    // The nested self-include is cut by the host (cycle), leaving only `x`.
    let this = vec![p(vec![t("x")])];
    env.host.parts = vec![("./088-include.part.self".into(), part), ("./088-include.self.self".into(), this)];
    let line = |path: &str| {
        let needle = format!("!include {path}");
        let span = env.span_of(&needle);
        plugin("include", Line, 1, span, &[], path)
    };
    let nodes = vec![
        p(vec![t("before")]),
        line("./088-include.part.self"),
        line("./088-include.self.self"),
        line("./missing.self"),
        p(vec![t("after")]),
    ];
    env.check("088-include", nodes);
}

#[test]
fn f100_include_inline_and_scope() {
    let mut env = Env::new("100-include-inline-and-scope");
    let path = "./100-include-inline-and-scope.part.self";
    // The part, parsed under scope `s` (where `*_*` is `b`).
    env.host.parts = vec![(path.into(), vec![p(vec![el("b", Inline, Some(5), &[], vec![t("p")])])])];
    let line = env.span_of(&format!("!include {path}"));
    let inline = env.span_of(&format!("{{{{inc {path}}}}}"));
    env.check(
        "100-include-inline-and-scope",
        vec![
            plugin("include", Line, 1, line, &[], path),
            p(vec![t("x "), plugin("include", Inline, 2, inline, &[], path), t(" y")]),
        ],
    );
    let (line_no, col) = {
        let index = selfscribe_core::span::LineIndex::new(&env.source);
        index.line_col(&env.source, env.host.diagnostics[0].1.start)
    };
    let d: Vec<String> =
        env.host.diagnostics.iter().map(|(s, _, m)| format!("{} {line_no}:{col} {m}", s.as_str())).collect();
    let expected =
        std::fs::read_to_string(fixtures_dir().join("100-include-inline-and-scope.diag.txt")).unwrap();
    assert_eq!(d, expected.lines().filter(|l| !l.trim().is_empty()).collect::<Vec<_>>());
}
