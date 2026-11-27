//! Expanding a `rewrite block` rule's body into its target's language (D255).
//!
//! Each body line a template's pattern matches becomes that template, its own indentation
//! kept; any other line stays as written; `first` and `last` lines go around the body. The
//! result is the block's text for its target and is never read by rules again, so rewrites
//! cannot loop. One line in gives one line out, which makes the line map exact.

use super::index::CElem;
use super::matcher::{match_whole, Caps};
use super::text::{LineCtx, LineRec};
use crate::limits::MAX_REWRITE_BYTES;
use crate::rules::{PatElem, Rewrite, TPart};
use crate::span::Span;

/// A rewritten body: the text, and for each of its lines the body line it came from
/// (1-based, 0 for a `first` or `last` line), space-separated (`data-self-rewrite`).
pub(crate) struct Expanded {
    pub text: String,
    pub map: String,
}

fn celems(elems: &[PatElem]) -> Vec<CElem<'_>> {
    elems
        .iter()
        .filter_map(|e| match e {
            PatElem::Lit(s) if s.is_empty() => None,
            PatElem::Lit(s) => Some(CElem::Lit { id: 0, text: s.as_str(), run: false }),
            PatElem::Slot(n) => Some(CElem::Slot(*n)),
            PatElem::Digits => Some(CElem::Digits),
            PatElem::OptWs => Some(CElem::OptWs),
        })
        .collect()
}

/// A template filled from a match of its pattern on the line in `src`; slot text is trimmed
/// of spaces and tabs.
fn fill(out: &mut String, template: &[TPart], src: &str, caps: Option<&Caps>) {
    for p in template {
        match p {
            TPart::Lit(s) => out.push_str(s),
            TPart::Slot(n) => {
                if let Some(s) = caps.and_then(|c| c.slot(*n)) {
                    out.push_str(
                        src.get(s.start..s.end).unwrap_or("").trim_matches(|c| c == ' ' || c == '\t'),
                    );
                }
            }
        }
    }
}

/// Rewrites the body lines `body` of a block whose opening line is indented by `prefix`.
/// `None` when the result would pass [`MAX_REWRITE_BYTES`].
pub(crate) fn expand(rw: &Rewrite, src: &str, body: &[LineRec], prefix: &str) -> Option<Expanded> {
    // Longest pattern first; a tie goes to the template written later, like line rules.
    let mut order: Vec<(usize, Vec<CElem<'_>>)> =
        rw.lines.iter().enumerate().map(|(i, l)| (i, celems(&l.pattern.open))).collect();
    order.sort_by(|(a, _), (b, _)| {
        let la = rw.lines.get(*a).map_or(0, |l| l.pattern.len);
        let lb = rw.lines.get(*b).map_or(0, |l| l.pattern.len);
        lb.cmp(&la).then(b.cmp(a))
    });
    let mut text = String::new();
    let mut map: Vec<String> = Vec::new();
    for t in &rw.first {
        fill(&mut text, t, src, None);
        text.push('\n');
        map.push("0".into());
    }
    for (k, l) in body.iter().enumerate() {
        let raw = src.get(l.span.start..l.span.end).unwrap_or("");
        let from = if raw.starts_with(prefix) { l.span.start + prefix.len() } else { l.span.start };
        let mut done = false;
        if !l.blank {
            // Backslashes are plain text in a verbatim body: no escape mask.
            let lc = LineCtx::new(src, l.span, false, 0, false);
            let subj = Span::new(l.indent_end, l.trim_end);
            let hit = order.iter().find_map(|(i, elems)| match_whole(elems, &lc, subj).map(|c| (*i, c)));
            if let Some((i, caps)) = hit {
                if let Some(line) = rw.lines.get(i) {
                    text.push_str(src.get(from..l.indent_end.max(from)).unwrap_or(""));
                    fill(&mut text, &line.template, src, Some(&caps));
                    done = true;
                }
            }
        }
        if !done {
            text.push_str(src.get(from..l.span.end).unwrap_or(""));
        }
        text.push('\n');
        map.push((k + 1).to_string());
        if text.len() > MAX_REWRITE_BYTES {
            return None;
        }
    }
    for t in &rw.last {
        fill(&mut text, t, src, None);
        text.push('\n');
        map.push("0".into());
    }
    (text.len() <= MAX_REWRITE_BYTES).then(|| Expanded { text, map: map.join(" ") })
}

#[cfg(test)]
mod tests {
    use crate::ast::{DecoKind, Document, Node, NodeKind, TargetKind};
    use crate::options::ParseOptions;
    use crate::span::Span;

    const PIPELINE: &str = "rewrite block ``` pipeline ... ``` -> flow\n  line  _1 > _2   ->  _1 -> _2 moving\n  line  _1: _2    ->  node _1 \"_2\" :service\n  first           ->  set direction=LR\n";

    fn parse_with(src: &str, files: &[(&str, &str)]) -> Document {
        let map: std::collections::HashMap<String, String> =
            files.iter().map(|&(k, v)| (k.to_string(), v.to_string())).collect();
        let resolver = move |key: &str| -> Option<String> { map.get(key).cloned() };
        let reg = super::super::testkit::registry();
        let options = ParseOptions {
            path: "t.self".into(),
            resolver: Some(&resolver),
            plugins: Some(&reg),
            external_plugins: vec!["flow".into()],
            ..ParseOptions::default()
        };
        crate::parse(src, &options)
    }

    fn parse(src: &str) -> Document {
        parse_with(src, &[])
    }

    fn diags(d: &Document) -> Vec<String> {
        d.diagnostics.iter().map(crate::Diagnostic::to_fixture_line).collect()
    }

    fn find<'n>(nodes: &'n [Node], target: &str) -> Option<&'n Node> {
        nodes
            .iter()
            .find_map(|n| if n.target.as_str() == target { Some(n) } else { find(&n.children, target) })
    }

    fn body_text(n: &Node) -> String {
        assert!(
            matches!(n.children.as_slice(), [t] if t.kind == NodeKind::Text),
            "not one text child: {n:?}"
        );
        n.text_content()
    }

    #[test]
    fn friendly_flow_notation() {
        let body = "``` pipeline\napi: Booking\ndb: Sailings\napi > db\n```\n";
        let src = format!("~~~ selfscribe\n{PIPELINE}~~~\n{body}");
        let d = parse(&src);
        assert_eq!(diags(&d), Vec::<String>::new());
        let n = find(&d.nodes, "flow").expect("a flow node");
        assert_eq!(n.tkind, TargetKind::External);
        assert_eq!(
            body_text(n),
            "set direction=LR\nnode api \"Booking\" :service\nnode db \"Sailings\" :service\napi -> db moving\n"
        );
        assert_eq!(n.attr("data-self-rewrite"), Some("0 1 2 3"));
        // Spans still point at what was written: the whole block, and its body.
        let start = src.rfind("``` pipeline").unwrap();
        assert_eq!(n.span, Span::new(start, src.len() - 1));
        let b0 = src.find("api: Booking").unwrap();
        assert_eq!(n.children[0].span, Span::new(b0, src.find("api > db").unwrap() + "api > db".len()));
        let html = crate::render_html(&d).html;
        assert!(html.contains("data-self-rewrite=\"0 1 2 3\""), "{html}");
        assert!(html.contains("api -&gt; db moving"), "{html}");
    }

    #[test]
    fn unmatched_lines_pass_through_and_indentation_stays() {
        let rules = "use markdown\nrewrite block ``` steps ... ``` -> pre\n  line  _ then _  ->  _1 => _2\n  line  _ then _ then _  ->  _1 => _2 => _3\n  line  _1: _2  ->  short\n  line  _2: _1  ->  later wins\n  last  ->  end";
        let src = format!("~~~ selfscribe\n{rules}\n~~~\n  ``` steps\n  a then b\n    a then b then c\n  # a comment\n\n  x: y\n  ```\n");
        let d = parse(&src);
        assert_eq!(diags(&d), Vec::<String>::new());
        let n = find(&d.nodes, "pre").expect("pre");
        assert_eq!(body_text(n), "a => b\n  a => b => c\n# a comment\n\nlater wins\nend\n");
        assert_eq!(n.attr("data-self-rewrite"), Some("1 2 3 4 5 0"));
    }

    #[test]
    fn latex_template_with_another_slot_character() {
        let rules = "set slot @\nrewrite block $$ ... $$ -> math\n  line  @ over @  ->  \\frac{@1}{@2} x_1";
        let src = format!("~~~ selfscribe\n{rules}\n~~~\n$$\na over b\n\\alpha_1\n$$\n");
        let d = parse(&src);
        assert_eq!(diags(&d), Vec::<String>::new());
        let html = crate::render_html(&d).html;
        assert!(html.contains("\\frac{a}{b} x_1\n\\alpha_1"), "{html}");
    }

    #[test]
    fn one_line_form() {
        let rules = "rewrite block <<< ... >>> -> pre\n  line  _ to _  ->  _1 -> _2";
        let d = parse(&format!("~~~ selfscribe\n{rules}\n~~~\n<<< a to b >>>\n"));
        assert_eq!(diags(&d), Vec::<String>::new());
        let n = find(&d.nodes, "pre").expect("pre");
        assert_eq!(body_text(n), "a -> b");
        assert_eq!(n.attr("data-self-rewrite"), Some("1"));
    }

    #[test]
    fn mistakes_are_problems_on_their_lines() {
        let rules = "rewrite line x _ -> p\nrewrite block ``` a ... ``` -> pre keep\n  line -> x\n  first _ -> y\n  middle -> z\n  line q _ -> _2 and _#\n  line r\nrewrite block ``` b ... ``` -> footnote\n  line _ -> _1";
        let d = parse(&format!("~~~ selfscribe\n{rules}\n~~~\n"));
        assert_eq!(
            diags(&d),
            vec![
                "error 2:1 rewrite works on block rules: write rewrite block PATTERN -> TARGET",
                "warning 3:1 keep has no effect on a rewrite",
                "error 4:3 empty pattern",
                "error 5:3 'first' takes no pattern: write first -> TEXT",
                "error 6:3 unknown rewrite line 'middle': write line, first or last",
                "warning 7:3 slot _2 not in pattern",
                "warning 7:3 slot _# not in pattern",
                "error 8:3 missing '->' in rewrite line",
                "error 9:1 'footnote' reads its block as written, so a rewrite cannot feed it",
            ]
        );
        assert_eq!(d.table.rules.len(), 1);
    }

    #[test]
    fn shared_through_use_and_replaced_by_the_document() {
        let book = format!("~~~ selfscribe\n{PIPELINE}~~~\n");
        let body = "``` pipeline\napi > db\n```\n";
        let d = parse_with(
            &format!("~~~ selfscribe\nuse notation.self\n~~~\n{body}"),
            &[("notation.self", &book)],
        );
        assert_eq!(diags(&d), Vec::<String>::new());
        assert_eq!(body_text(find(&d.nodes, "flow").unwrap()), "set direction=LR\napi -> db moving\n");
        let mine =
            "use notation.self\nrewrite block ``` pipeline ... ``` -> flow\n  line  _1 > _2  ->  _1 --> _2";
        let d = parse_with(&format!("~~~ selfscribe\n{mine}\n~~~\n{body}"), &[("notation.self", &book)]);
        assert_eq!(body_text(find(&d.nodes, "flow").unwrap()), "api --> db\n");
        assert!(d.table.rules.first().is_some_and(|r| r.overridden_by == Some(2)));
    }

    #[test]
    fn output_is_bounded() {
        let many = "_1".repeat(200);
        let rules = format!("rewrite block ``` big ... ``` -> pre\n  line  _  ->  {many}");
        let line = "x".repeat(1000);
        let body = std::iter::repeat(line.as_str()).take(8).collect::<Vec<_>>().join("\n");
        let d = parse(&format!("~~~ selfscribe\n{rules}\n~~~\n``` big\n{body}\n```\n"));
        assert_eq!(
            diags(&d),
            vec!["warning 5:1 this block rewritten is longer than 1024 KiB, so it is read as written"]
        );
        let n = find(&d.nodes, "pre").unwrap();
        assert_eq!(body_text(n), format!("{body}\n"));
        assert!(n.attr("data-self-rewrite").is_none());
    }

    #[test]
    fn rules_block_is_decorated_and_left_as_written_by_convert() {
        let src = format!("~~~ selfscribe\n{PIPELINE}~~~\n");
        let d = parse(&src);
        let classes: Vec<(String, String)> = crate::decorations(&d, None)
            .iter()
            .filter(|x| x.kind == DecoKind::Rules)
            .map(|x| (src.get(x.span.start..x.span.end).unwrap_or("").to_string(), x.class.clone()))
            .collect();
        for (a, b) in [
            ("rewrite", "self-rb-keyword"),
            ("block", "self-rb-keyword"),
            ("flow", "self-rb-target"),
            ("line", "self-rb-modifier"),
            ("first", "self-rb-modifier"),
            ("_1 > _2", "self-rb-pattern"),
            ("_1 -> _2 moving", "self-rb-attr"),
            ("set direction=LR", "self-rb-attr"),
        ] {
            let want = (a.to_string(), b.to_string());
            assert!(classes.contains(&want), "{want:?} in {classes:?}");
        }
        assert_eq!(crate::rules::fmt::convert_block(&src, true), src);
    }
}
