//! The AST and the parsed document (03 §2, D52).

use crate::diag::Diagnostic;
use crate::few::Few;
use crate::options::Level;
use crate::rules::RuleTable;
use crate::span::Span;
use crate::sstr::Str;

/// 1-based position of a rule in the document's single compiled table (D28).
pub type RuleId = u32;
/// Index into `RuleTable::scopes`; 0 is the default scope.
pub type ScopeId = u32;

/// Element, text, or trusted HTML produced by a plugin.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum NodeKind {
    Element,
    Text,
    Raw,
}

/// What produced a node. The HTML renderer needs it (block `code` is `pre>code`,
/// unknown inline targets are `span`, block math is `div`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MadeBy {
    /// Merged plain lines (D31).
    Paragraph,
    /// A `line` rule.
    Line,
    /// A `block` rule.
    Block,
    /// An `inline` rule.
    Inline,
    /// A `word` rule.
    Word,
    /// A `group X` wrapper (D29).
    Group,
    /// A `<br>` from `blanklines keep` (D54).
    Break,
    /// The control prepended by `input=` (D45).
    Input,
    /// A piece produced by `split` (D29).
    Cell,
    /// Output of a plugin, or a text node.
    Other,
}

/// How a target name resolved (04 §1, D44).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TargetKind {
    /// Allowlisted HTML element.
    Element,
    /// Reserved `hidden`: renders nothing.
    Hidden,
    /// Reserved `text`: renders children without a wrapper.
    Text,
    /// Engine-half plugin; replaced during the plugin phase.
    Plugin,
    /// Plugin registered only in JS; rendered as a generic `data-self-plugin` marker (D48).
    External,
    /// Unknown or refused: `self-unknown` wrapper.
    Unknown,
}

/// One AST node. Spans are byte offsets into the original source and cover the whole subtree.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Node {
    pub kind: NodeKind,
    /// Element or plugin name; `p` for paragraphs; empty for text and raw nodes.
    pub target: Str,
    pub tkind: TargetKind,
    pub made_by: MadeBy,
    /// Final class list without engine classes: target classes, `class=` words, style class.
    pub classes: Few<String>,
    /// Final, checked attributes in output order (without `class`).
    pub attrs: Few<(Str, Str)>,
    pub children: Vec<Node>,
    /// Text for `Text` nodes, HTML for `Raw` nodes, empty otherwise.
    pub text: Str,
    pub span: Span,
    pub rule: Option<RuleId>,
    pub scope: ScopeId,
}

impl Node {
    /// An element node with no rule.
    pub fn element(target: impl Into<Str>, made_by: MadeBy, span: Span) -> Self {
        Node {
            kind: NodeKind::Element,
            target: target.into(),
            tkind: TargetKind::Element,
            made_by,
            classes: Few::new(),
            attrs: Few::new(),
            children: Vec::new(),
            text: Str::new(),
            span,
            rule: None,
            scope: 0,
        }
    }

    /// A text node.
    pub fn text(text: impl Into<Str>, span: Span) -> Self {
        Node {
            kind: NodeKind::Text,
            target: Str::new(),
            tkind: TargetKind::Element,
            made_by: MadeBy::Other,
            classes: Few::new(),
            attrs: Few::new(),
            children: Vec::new(),
            text: text.into(),
            span,
            rule: None,
            scope: 0,
        }
    }

    /// A raw (trusted HTML) node.
    pub fn raw(html: impl Into<Str>, span: Span, rule: Option<RuleId>) -> Self {
        Node {
            kind: NodeKind::Raw,
            target: Str::new(),
            tkind: TargetKind::Element,
            made_by: MadeBy::Other,
            classes: Few::new(),
            attrs: Few::new(),
            children: Vec::new(),
            text: html.into(),
            span,
            rule,
            scope: 0,
        }
    }

    /// Concatenated text of all descendant text nodes.
    pub fn text_content(&self) -> String {
        let mut out = String::new();
        self.push_text(&mut out);
        out
    }

    fn push_text(&self, out: &mut String) {
        match self.kind {
            NodeKind::Text => out.push_str(&self.text),
            NodeKind::Raw => {}
            NodeKind::Element => {
                for c in &self.children {
                    c.push_text(out);
                }
            }
        }
    }

    /// Value of attribute `name`, if present.
    pub fn attr(&self, name: &str) -> Option<&str> {
        self.attrs.iter().find(|(k, _)| k.as_str() == name).map(|(_, v)| v.as_str())
    }
}

/// Kind of fold range (D51).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FoldKind {
    Section,
    Children,
    Block,
    Rules,
    /// A named region or a `# ----` section of the rules block (D124).
    Region,
}

impl FoldKind {
    /// Lowercase name used in JSON and `.folds.txt`.
    pub const fn as_str(self) -> &'static str {
        match self {
            FoldKind::Section => "section",
            FoldKind::Children => "children",
            FoldKind::Block => "block",
            FoldKind::Rules => "rules",
            FoldKind::Region => "region",
        }
    }
}

/// A foldable range for the editor gutter. `span.start` is the end of the header line.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Fold {
    pub kind: FoldKind,
    /// `fold N` level; 0 for non-section folds.
    pub level: u8,
    pub span: Span,
}

/// Kind of editor decoration (D50).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DecoKind {
    Node,
    Mark,
    Rules,
}

impl DecoKind {
    /// Lowercase name used in JSON.
    pub const fn as_str(self) -> &'static str {
        match self {
            DecoKind::Node => "node",
            DecoKind::Mark => "mark",
            DecoKind::Rules => "rules",
        }
    }
}

/// One editor decoration: a class over a span, derived from rules (D50).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Decoration {
    pub span: Span,
    pub class: String,
    pub rule: Option<RuleId>,
    pub kind: DecoKind,
}

/// Document settings in effect after imports (01 §2, D15).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Settings {
    pub rules_hide: bool,
    pub blanklines_keep: bool,
    /// Spaces per nesting level.
    pub indent: u32,
    pub title: Option<String>,
    pub project_off: bool,
    /// Every `set KEY VALUE` in effect (kernel keys included), first-set order, later values win.
    pub values: Vec<(String, String)>,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            rules_hide: false,
            blanklines_keep: false,
            indent: 2,
            title: None,
            project_off: false,
            values: Vec::new(),
        }
    }
}

impl Settings {
    /// The value of `key`, if set.
    pub fn get(&self, key: &str) -> Option<&str> {
        if key == "title" {
            return self.title.as_deref();
        }
        self.values.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
    }

    /// Sets `key` to `value`, keeping its original position.
    /// `set linebreaks keep` (D123): a line break inside a paragraph stays a break.
    pub fn linebreaks_keep(&self) -> bool {
        self.values.iter().any(|(k, v)| k == "linebreaks" && v == "keep")
    }

    pub fn set_value(&mut self, key: &str, value: &str) {
        if let Some(slot) = self.values.iter_mut().find(|(k, _)| k == key) {
            slot.1 = value.to_string();
        } else {
            self.values.push((key.to_string(), value.to_string()));
        }
    }
}

/// A file the resolver was asked for (03 §2).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ImportRecord {
    pub key: String,
    pub level: Level,
    pub resolved: bool,
}

/// The result of [`crate::parse`].
#[derive(Clone, Debug)]
pub struct Document {
    pub nodes: Vec<Node>,
    pub folds: Vec<Fold>,
    pub diagnostics: Vec<Diagnostic>,
    pub settings: Settings,
    pub table: RuleTable,
    pub imports: Vec<ImportRecord>,
    /// Span of the rules block including fences, if the document has one.
    pub rules_span: Option<Span>,
    /// Decorations not attached to nodes: rules-block tokens, escapes, directives.
    pub extra_decorations: Vec<Decoration>,
    /// Dropped delimiter ranges of main-document matches and the rule that matched, for
    /// `self-mark` decorations (D50). Kept here rather than on nodes to keep nodes small.
    pub marks: Vec<(Span, RuleId)>,
    /// Length of the source in bytes.
    pub source_len: usize,
}
