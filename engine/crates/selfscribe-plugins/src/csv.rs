//! `csv` and `tsv`: a verbatim body to a real table (D49, D66.2).

use selfscribe_core::ast::MadeBy;
use selfscribe_core::plugin::{Plugin, PluginCtx, PluginOutput};
use selfscribe_core::Node;

/// Body split into non-empty lines, fields split on the delimiter with RFC 4180 quoting
/// inside a line. The first row is the header:
/// `<table><thead><tr><th>..</th></tr></thead><tbody><tr><td>..</td></tr>..</tbody></table>`,
/// `<tbody>` omitted when there is only a header. Cells are text, never parsed. The node's
/// classes and attributes go on the `<table>`; every produced node carries its span and rule.
pub struct Csv {
    name: &'static str,
    delimiter: char,
}

impl Csv {
    /// The comma-separated plugin, target `csv`.
    pub const fn comma() -> Self {
        Csv { name: "csv", delimiter: ',' }
    }

    /// The tab-separated plugin, target `tsv`.
    pub const fn tab() -> Self {
        Csv { name: "tsv", delimiter: '\t' }
    }
}

impl Plugin for Csv {
    fn name(&self) -> &str {
        self.name
    }

    fn render(&self, node: &Node, _ctx: &mut PluginCtx<'_>) -> PluginOutput {
        let body = node.text_content();
        let rows: Vec<Vec<String>> = body
            .split('\n')
            .map(|l| l.strip_suffix('\r').unwrap_or(l))
            .filter(|l| !l.trim().is_empty())
            .map(|l| parse_line(l, self.delimiter))
            .collect();
        PluginOutput::Nodes(vec![table(node, rows)])
    }
}

/// Splits one line into fields (D49, D66.2). A field whose text, after leading spaces,
/// starts with `"` is quoted: `""` inside is a quote, whitespace outside the quotes is
/// ignored, and anything else after the closing quote is kept literally. An unterminated
/// quote runs to the end of the line. Unquoted fields are trimmed.
pub fn parse_line(line: &str, delimiter: char) -> Vec<String> {
    let mut fields = Vec::new();
    let mut chars = line.chars().peekable();
    loop {
        while chars.peek().is_some_and(|&c| c != delimiter && (c == ' ' || c == '\t')) {
            chars.next();
        }
        let mut field = String::new();
        if chars.peek() == Some(&'"') {
            chars.next();
            while let Some(c) = chars.next() {
                if c == '"' {
                    if chars.peek() == Some(&'"') {
                        chars.next();
                        field.push('"');
                    } else {
                        break;
                    }
                } else {
                    field.push(c);
                }
            }
            let mut tail = String::new();
            while let Some(&c) = chars.peek() {
                if c == delimiter {
                    break;
                }
                tail.push(c);
                chars.next();
            }
            field.push_str(tail.trim());
        } else {
            while let Some(&c) = chars.peek() {
                if c == delimiter {
                    break;
                }
                field.push(c);
                chars.next();
            }
            field = field.trim().to_string();
        }
        fields.push(field);
        if chars.next().is_none() {
            return fields;
        }
    }
}

fn element(target: &str, like: &Node, children: Vec<Node>) -> Node {
    let mut n = Node::element(target, MadeBy::Other, like.span);
    n.rule = like.rule;
    n.scope = like.scope;
    n.children = children;
    n
}

fn row(cell: &str, like: &Node, fields: Vec<String>) -> Node {
    let cells = fields
        .into_iter()
        .map(|f| {
            let text = Node::text(f, like.span);
            element(cell, like, vec![text])
        })
        .collect();
    element("tr", like, cells)
}

fn table(node: &Node, rows: Vec<Vec<String>>) -> Node {
    let mut rows = rows.into_iter();
    let mut children = Vec::new();
    if let Some(header) = rows.next() {
        children.push(element("thead", node, vec![row("th", node, header)]));
    }
    let body: Vec<Node> = rows.map(|r| row("td", node, r)).collect();
    if !body.is_empty() {
        children.push(element("tbody", node, body));
    }
    let mut t = element("table", node, children);
    t.classes.clone_from(&node.classes);
    t.attrs.clone_from(&node.attrs);
    t
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{node, run};
    use selfscribe_core::render::html::render_node;
    use selfscribe_core::Span;

    fn html(plugin: &Csv, body: &str) -> String {
        let (out, _) = run(plugin, &node(plugin.name, MadeBy::Block, Span::new(3, 9), body), "");
        match out {
            PluginOutput::Nodes(nodes) => nodes.iter().map(render_node).collect(),
            other => format!("{other:?}"),
        }
    }

    #[test]
    fn quoting_and_trimming() {
        assert_eq!(parse_line("name, \"age, years\" ,note", ','), vec!["name", "age, years", "note"]);
        assert_eq!(parse_line("Ada,36,\"said \"\"hi\"\"\"", ','), vec!["Ada", "36", "said \"hi\""]);
        assert_eq!(parse_line("Bob , 7,", ','), vec!["Bob", "7", ""]);
        assert_eq!(parse_line("\"open, ended", ','), vec!["open, ended"]);
        assert_eq!(parse_line("\"a\" b,c", ','), vec!["ab", "c"]);
        assert_eq!(parse_line("a\t \"b\" \tc", '\t'), vec!["a", "b", "c"]);
        assert_eq!(parse_line("", ','), vec![""]);
    }

    #[test]
    fn tables() {
        assert_eq!(
            html(&Csv::comma(), "h1,h2\n\na,<b>\n"),
            "<table><thead><tr><th>h1</th><th>h2</th></tr></thead>\
             <tbody><tr><td>a</td><td>&lt;b&gt;</td></tr></tbody></table>"
        );
        assert_eq!(
            html(&Csv::tab(), "a\tb\r\n"),
            "<table><thead><tr><th>a</th><th>b</th></tr></thead></table>"
        );
        assert_eq!(html(&Csv::comma(), " \n"), "<table></table>");
    }

    #[test]
    fn produced_nodes_carry_span_rule_and_classes() {
        let mut n = node("csv", MadeBy::Block, Span::new(3, 9), "a\nb\n");
        n.classes = vec!["data".into()].into();
        let (PluginOutput::Nodes(nodes), _) = run(&Csv::comma(), &n, "") else { unreachable!() };
        let t = &nodes[0];
        assert_eq!(t.classes, vec!["data".to_string()]);
        let tbody = &t.children[1];
        let td = &tbody.children[0].children[0];
        assert_eq!((td.span, td.rule, tbody.target.as_str()), (Span::new(3, 9), Some(1), "tbody"));
        assert_eq!(td.children[0].span, Span::new(3, 9));
    }
}
