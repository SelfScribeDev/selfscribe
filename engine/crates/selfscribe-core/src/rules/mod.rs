//! The rule language: kernel split, rule parsing, imports, compilation (01, 02, 05).
//!
//! Track A owns everything in this module except the type definitions in this file,
//! which are the contract shared with the body parser (Track B) and renderers (Track C).
//! Change them only by agreement, and note the change in the phase report.

use crate::ast::{Decoration, ImportRecord, RuleId, ScopeId, Settings, TargetKind};
use crate::diag::Diagnostic;
use crate::options::{Level, ParseOptions};
use crate::span::Span;

pub mod compile;
pub mod fmt;
pub mod kernel;
pub mod lex;
pub mod pattern;
pub mod style_words;

/// Where a rule matches (02 §2).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Where {
    Inline,
    Line,
    Block,
    Word,
}

impl Where {
    /// The keyword as written in rules.
    pub const fn as_str(self) -> &'static str {
        match self {
            Where::Inline => "inline",
            Where::Line => "line",
            Where::Block => "block",
            Where::Word => "word",
        }
    }

    /// Parses a WHERE keyword.
    pub fn parse(s: &str) -> Option<Where> {
        match s {
            "inline" => Some(Where::Inline),
            "line" => Some(Where::Line),
            "block" => Some(Where::Block),
            "word" => Some(Where::Word),
            _ => None,
        }
    }
}

/// One element of a compiled pattern (02 §3).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum PatElem {
    /// Literal text. Consecutive literal characters are merged into one element.
    /// Never contains a space inside a block segment (those become `OptWs`).
    Lit(String),
    /// Capture slot with its number, 1..=9 (D25).
    Slot(u8),
    /// Digit slot `_#`: one or more ASCII digits (D24). Not content; attributes may read the
    /// first one as `_#` (slot 0, D141).
    Digits,
    /// Inside block opening/closing segments only: one pattern space, matching zero or
    /// more spaces or tabs (D33).
    OptWs,
}

/// A compiled pattern.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Pattern {
    /// Whole pattern for inline/line/word; opening segment for block.
    pub open: Vec<PatElem>,
    /// Closing segment for block rules; empty otherwise.
    pub close: Vec<PatElem>,
    /// The pattern text as written (after whitespace collapse), for display and `fmt`.
    pub source: String,
    /// Priority length (D27).
    pub len: usize,
    /// The slot character in effect when the pattern was written.
    pub slot_char: char,
}

impl Pattern {
    /// Override sameness (02 §6): same literals and slot positions, slot numbers ignored.
    pub fn same_shape(&self, other: &Pattern) -> bool {
        fn eq(a: &[PatElem], b: &[PatElem]) -> bool {
            a.len() == b.len()
                && a.iter().zip(b).all(|(x, y)| match (x, y) {
                    (PatElem::Slot(_), PatElem::Slot(_)) => true,
                    _ => x == y,
                })
        }
        eq(&self.open, &other.open) && eq(&self.close, &other.close)
    }

    /// Slot numbers in pattern order (opening then closing segment).
    pub fn slots(&self) -> Vec<u8> {
        self.open
            .iter()
            .chain(self.close.iter())
            .filter_map(|e| if let PatElem::Slot(n) = e { Some(*n) } else { None })
            .collect()
    }

    /// Whether the pattern has a digit slot (its digits are slot 0 for attributes, D141).
    pub fn has_digits(&self) -> bool {
        self.open.iter().chain(self.close.iter()).any(|e| matches!(e, PatElem::Digits))
    }
}

/// Part of a quoted attribute value (D23).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum QPart {
    Lit(String),
    Slot(u8),
}

/// An attribute value as written in a rule (02 §4).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum AttrValue {
    /// `href=_2`
    Slot(u8),
    /// `title="x _1 y"`
    Quoted(Vec<QPart>),
    /// `rel=noopener`
    Bare(String),
}

/// `input=KIND` (D45).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum InputKind {
    Checkbox,
    Radio,
    Text,
}

impl InputKind {
    /// The HTML `type` value.
    pub const fn as_str(self) -> &'static str {
        match self {
            InputKind::Checkbox => "checkbox",
            InputKind::Radio => "radio",
            InputKind::Text => "text",
        }
    }
}

/// Rule modifiers (02 §4).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Modifiers {
    pub verbatim: bool,
    pub keep: bool,
    pub bound: bool,
    pub nest: bool,
    /// `group X`, X possibly with classes (`ul.tasks`).
    pub group: Option<String>,
    /// `split "S" T`: separator and piece target.
    pub split: Option<(String, String)>,
    /// `None`: no fold. `Some(None)`: bare `fold`. `Some(Some(n))`: `fold n`.
    pub fold: Option<Option<u8>>,
    /// `input=KIND [checked]`.
    pub input: Option<(InputKind, bool)>,
    /// `url`: the slots of a `word` rule take a whole URL, not one word (D141).
    pub url: bool,
}

/// Source-editor hints from full-form `editor` (D20). No effect on HTML.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct EditorHints {
    pub colour: Option<String>,
    pub icon: Option<String>,
    pub bold: bool,
    pub italic: bool,
    pub hide: bool,
    /// A keyboard shortcut (D122), written `Mod+Alt+Shift+KEY`.
    pub key: Option<String>,
}

/// A shortcut as a rule writes it (`Ctrl+B`, `cmd+shift+1`, `F5`) in the rule table's form
/// (`Mod+B`, `Mod+Shift+1`, `F5`), or `None` when it is not one (D122).
pub fn shortcut(s: &str) -> Option<String> {
    let parts: Vec<&str> = s.split('+').collect();
    let (key, mods) = parts.split_last()?;
    let (mut m, mut a, mut sh) = (false, false, false);
    for w in mods {
        let flag = match w.to_ascii_lowercase().as_str() {
            "ctrl" | "control" | "cmd" | "command" | "mod" | "meta" => &mut m,
            "alt" | "option" | "opt" => &mut a,
            "shift" => &mut sh,
            _ => return None,
        };
        if *flag {
            return None;
        }
        *flag = true;
    }
    const NAMED: [&str; 14] = [
        "Enter",
        "Space",
        "Up",
        "Down",
        "Left",
        "Right",
        "Home",
        "End",
        "PageUp",
        "PageDown",
        "Backspace",
        "Delete",
        "Insert",
        "Tab",
    ];
    let fkey = key.len() >= 2
        && key.len() <= 3
        && key.as_bytes().first().is_some_and(|b| b.eq_ignore_ascii_case(&b'f'))
        && key.get(1..).and_then(|n| n.parse::<u8>().ok()).is_some_and(|n| (1..=24).contains(&n));
    let name = if fkey {
        format!("F{}", key.get(1..).unwrap_or(""))
    } else if let Some(n) = NAMED.iter().find(|n| n.eq_ignore_ascii_case(key)) {
        (*n).to_string()
    } else {
        let mut chars = key.chars();
        match (chars.next(), chars.next()) {
            (Some(c), None) if c.is_ascii_graphic() && c != '+' => c.to_ascii_uppercase().to_string(),
            _ => return None,
        }
    };
    if !fkey && !m && !a {
        return None;
    }
    let mut out = String::new();
    for (on, w) in [(m, "Mod+"), (a, "Alt+"), (sh, "Shift+")] {
        if on {
            out.push_str(w);
        }
    }
    out.push_str(&name);
    Some(out)
}

/// Part of a rewrite template (D255): literal text, or a slot of the template's pattern
/// (`_1`..`_9`; 0 is the digit slot `_#`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TPart {
    Lit(String),
    Slot(u8),
}

/// One `line PATTERN -> TEMPLATE` of a rewrite (D255).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RewriteLine {
    /// Compiled like a `line` rule's pattern: anchored at both ends of the line, after its
    /// indentation.
    pub pattern: Pattern,
    pub template: Vec<TPart>,
}

/// What a `rewrite block` rule does to its body before the target reads it (D255): each
/// line a template matches becomes that template; other lines stay as written. `first`
/// and `last` lines are added once around the body.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Rewrite {
    /// In written order; the matcher tries them longest pattern first, a tie going to the
    /// later one, like line rules.
    pub lines: Vec<RewriteLine>,
    pub first: Vec<Vec<TPart>>,
    pub last: Vec<Vec<TPart>>,
}

/// Where a rule or directive was written.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Origin {
    /// File key: the document path, an import key, or a built-in template name.
    pub file: String,
    /// 1-based line of the rule (the `rule` line for full form).
    pub line: u32,
    /// 1-based column of the rule's first token.
    pub col: u32,
    pub level: Level,
}

/// A compiled rule. Its id is its position in `RuleTable::rules` plus one.
#[derive(Clone, Debug)]
pub struct Rule {
    pub id: RuleId,
    pub where_: Where,
    pub pattern: Pattern,
    /// Target name without classes.
    pub target: String,
    /// Target classes (`p.a.b` gives `a`, `b`).
    pub classes: Vec<String>,
    pub tkind: TargetKind,
    /// Allowed attributes in written order (disallowed ones already dropped with a
    /// diagnostic). A `class` attribute stays here; the body parser merges it (D39).
    pub attrs: Vec<(String, AttrValue)>,
    /// Slot numbers that form the content, in order (D22). Computed by the compiler.
    pub content: Vec<u8>,
    pub modifiers: Modifiers,
    /// Safe CSS declarations, trimmed (D41, D42), with style words expanded (D275).
    pub style: Vec<String>,
    /// The `{ }` block's parts as written: declarations and style words (D275). What the
    /// formatter writes back, so converting a rule keeps its words.
    pub style_src: Vec<String>,
    /// The style class if the rule has a `{ }` block (D41).
    pub style_class: Option<String>,
    /// `as NAME` / `rule NAME`.
    pub name: Option<String>,
    pub scope: ScopeId,
    pub origin: Origin,
    /// Set when a later rule with the same WHERE and pattern replaced this one.
    pub overridden_by: Option<RuleId>,
    /// Set when an `off` disabled this rule in its own scope.
    pub disabled_at: Option<Origin>,
    pub editor: EditorHints,
    pub doc: Option<String>,
    /// Written in full form.
    pub full_form: bool,
    /// The rule's source text as written (one line, or the full-form block).
    pub text: String,
    /// A `rewrite block` rule's templates (D255); `None` for every other rule.
    pub rewrite: Option<Box<Rewrite>>,
    /// Full-form `re` (D63); `None` for literal patterns.
    #[cfg(feature = "re")]
    pub regex: Option<regex_lite::Regex>,
}

impl Rule {
    /// True if neither overridden nor disabled in its own scope.
    pub fn is_active(&self) -> bool {
        self.overridden_by.is_none() && self.disabled_at.is_none()
    }
}

/// The active rules of one scope, each list sorted by priority: pattern length
/// descending, then id descending (D27, D35).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ScopeTable {
    /// `None` for the default scope.
    pub name: Option<String>,
    /// True if any rule was declared in this scope (unknown-scope warning, D6).
    pub declared: bool,
    pub block: Vec<RuleId>,
    pub line: Vec<RuleId>,
    /// Inline and word rules together.
    pub inline: Vec<RuleId>,
}

/// One `palette` entry (D129): a named CSS value, and its value on dark pages.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PaletteEntry {
    /// Lower-case letters, digits and `-`, starting with a letter; used as `var(--name)`.
    pub name: String,
    /// The value, checked like a declaration (D42).
    pub value: String,
    /// The value on dark pages: a colour (emitted through `light-dark()`).
    pub dark: Option<String>,
    pub origin: Origin,
}

/// One `class NAME { css }` line (D130): CSS for every element with class NAME.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ClassStyle {
    pub name: String,
    /// What follows `.NAME` in the selector (D130 addendum): pseudos and one descendant or
    /// child element, as emitted (`::after`, ` h3`, ` > p:first-child`); empty for the class.
    pub selector: String,
    /// Safe declarations, trimmed (D42), with style words expanded (D275).
    pub style: Vec<String>,
    /// The parts as written (D275).
    pub style_src: Vec<String>,
    pub origin: Origin,
}

/// Every compiled rule plus the per-scope active lists (02 §6, 03 §1).
#[derive(Clone, Debug, Default)]
pub struct RuleTable {
    /// All rules in id order, including overridden and disabled ones.
    pub rules: Vec<Rule>,
    /// Index 0 is the default scope.
    pub scopes: Vec<ScopeTable>,
    /// The palette in first-definition order; a later entry of a name replaced the earlier
    /// one in place (D129).
    pub palette: Vec<PaletteEntry>,
    /// Class styles in first-definition order, replaced in place like the palette (D130).
    pub classes: Vec<ClassStyle>,
}

impl RuleTable {
    /// The rule with this id.
    pub fn get(&self, id: RuleId) -> Option<&Rule> {
        self.rules.get((id as usize).checked_sub(1)?)
    }

    /// The scope id for a name, if any rule or `scope` line mentioned it.
    pub fn scope_by_name(&self, name: &str) -> Option<ScopeId> {
        self.scopes.iter().position(|s| s.name.as_deref() == Some(name)).map(|i| i as ScopeId)
    }

    /// The scope table for an id, falling back to the default scope.
    pub fn scope(&self, id: ScopeId) -> Option<&ScopeTable> {
        self.scopes.get(id as usize).or_else(|| self.scopes.first())
    }
}

/// Output of the rules phase, handed to the body parser.
#[derive(Clone, Debug, Default)]
pub struct Compiled {
    pub table: RuleTable,
    pub settings: Settings,
    /// Rules-phase diagnostics, in processing order (D56).
    pub diagnostics: Vec<Diagnostic>,
    pub imports: Vec<ImportRecord>,
    /// Byte offset where the body starts (0 if there is no rules block).
    pub body_start: usize,
    /// Span of the rules block including both fences.
    pub rules_span: Option<Span>,
    /// `kind: rules` decorations for the rules block (D50).
    pub rules_decorations: Vec<Decoration>,
}

/// Runs the kernel split and the rules phase for the main document (03 §1 stages 1-3).
pub fn compile_document(source: &str, options: &ParseOptions<'_>) -> Compiled {
    compile::compile_document(source, options)
}
