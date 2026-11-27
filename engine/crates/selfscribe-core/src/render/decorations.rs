//! Editor decorations (D50). Track C.

use crate::ast::{DecoKind, Decoration, Document, Node, NodeKind};
use crate::span::Span;

/// Decorations, optionally limited to those intersecting `range` (byte offsets `from..to`).
///
/// - `node` / `self-t-TARGET`: every element node produced by a rule;
/// - `node` / `self-t-TARGET` also for raw plugin output that has a rule (the rule's target);
/// - `mark` / `self-mark`: every dropped delimiter range in `doc.marks`;
/// - everything in `doc.extra_decorations` (rules-block tokens, escapes, directives).
///
/// Sorted by start ascending, then end descending; ties keep document order (a parent
/// before its children, a node before its marks).
pub fn collect(doc: &Document, range: Option<(usize, usize)>) -> Vec<Decoration> {
    let filter = range.map(|(from, to)| Span::new(from, to));
    let keep = |span: Span| match filter {
        Some(f) => f.intersects(span),
        None => true,
    };
    let mut out = Vec::new();
    // Iterative pre-order walk: no recursion, so any AST depth is safe.
    let mut stack: Vec<&Node> = doc.nodes.iter().rev().collect();
    while let Some(node) = stack.pop() {
        let target = match node.kind {
            NodeKind::Element => node.target.as_str(),
            NodeKind::Raw => node.rule.and_then(|id| doc.table.get(id)).map_or("", |r| r.target.as_str()),
            NodeKind::Text => continue,
        };
        if let Some(rule) = node.rule.filter(|_| !target.is_empty()) {
            if keep(node.span) {
                out.push(Decoration {
                    span: node.span,
                    class: format!("self-t-{target}"),
                    rule: Some(rule),
                    kind: DecoKind::Node,
                });
            }
        }
        stack.extend(node.children.iter().rev());
    }
    out.extend(doc.marks.iter().filter(|(s, _)| keep(*s)).map(|&(span, rule)| Decoration {
        span,
        class: "self-mark".into(),
        rule: Some(rule),
        kind: DecoKind::Mark,
    }));
    out.extend(doc.extra_decorations.iter().filter(|d| keep(d.span)).cloned());
    out.sort_by(|a, b| a.span.start.cmp(&b.span.start).then(b.span.end.cmp(&a.span.end)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ast::MadeBy;
    use crate::render::test_util::{doc, sp};

    fn deco(d: &Decoration) -> (usize, usize, &str, Option<u32>, DecoKind) {
        (d.span.start, d.span.end, d.class.as_str(), d.rule, d.kind)
    }

    fn sample() -> Document {
        // "// ! **a** b" with a rules-block token before it.
        let mut line = Node::element("p", MadeBy::Line, sp(20, 32));
        line.rule = Some(1);
        let mut strong = Node::element("strong", MadeBy::Inline, sp(25, 30));
        strong.rule = Some(2);
        strong.children.push(Node::text("a", sp(27, 28)));
        line.children.push(Node::text("x", sp(24, 25)));
        line.children.push(strong);
        let para = Node::element("p", MadeBy::Paragraph, sp(33, 40));
        let mut d = doc(vec![line, para]);
        d.marks = vec![(sp(20, 24), 1), (sp(25, 27), 2), (sp(28, 30), 2)];
        d.extra_decorations.push(Decoration {
            span: sp(0, 6),
            class: "self-rb-fence".into(),
            rule: None,
            kind: DecoKind::Rules,
        });
        d.extra_decorations.push(Decoration {
            span: sp(20, 32),
            class: "self-escape".into(),
            rule: None,
            kind: DecoKind::Mark,
        });
        d
    }

    #[test]
    fn ordering() {
        let d = sample();
        let got = collect(&d, None);
        let got: Vec<_> = got.iter().map(deco).collect();
        assert_eq!(
            got,
            vec![
                (0, 6, "self-rb-fence", None, DecoKind::Rules),
                (20, 32, "self-t-p", Some(1), DecoKind::Node),
                (20, 32, "self-escape", None, DecoKind::Mark),
                (20, 24, "self-mark", Some(1), DecoKind::Mark),
                (25, 30, "self-t-strong", Some(2), DecoKind::Node),
                (25, 27, "self-mark", Some(2), DecoKind::Mark),
                (28, 30, "self-mark", Some(2), DecoKind::Mark),
            ]
        );
    }

    #[test]
    fn range_filter_keeps_intersecting() {
        let d = sample();
        let got: Vec<_> = collect(&d, Some((27, 28))).iter().map(|d| d.class.clone()).collect();
        assert_eq!(got, vec!["self-t-p", "self-escape", "self-t-strong"]);
        let got: Vec<_> = collect(&d, Some((24, 26))).iter().map(deco).map(|x| (x.0, x.1)).collect();
        assert_eq!(got, vec![(20, 32), (20, 32), (25, 30), (25, 27)]);
        assert!(collect(&d, Some((6, 20))).is_empty());
        assert_eq!(collect(&d, Some((3, 3))).len(), 1);
    }
}
