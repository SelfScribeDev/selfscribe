//! Size and alignment written after a block's opening line (D125):
//! ```` ``` mermaid maxwidth:800px align:center ````. The words are taken off the line before
//! the block rules match it, so the rule sees ```` ``` mermaid ```` and its slots never
//! capture them; the block's element gets them as an inline style.

use crate::span::Span;

/// One `NAME:VALUE` (or `NAME=VALUE`) word at the end of an opening line.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct BlockOpt {
    pub name: &'static str,
    pub value: String,
    /// The word as written (`width:big`), for the warning.
    pub word: String,
    pub span: Span,
    /// The CSS it becomes, or `None` when the value is not one the option takes.
    pub css: Option<String>,
}

/// The option words at the end of `subj` (the opening line without its indentation) and the
/// line without them; `None` when the line does not end with one.
pub(crate) fn block_options(src: &str, subj: Span) -> Option<(Span, Vec<BlockOpt>)> {
    let line = src.get(subj.start..subj.end)?;
    let mut end = line.len();
    let mut opts = Vec::new();
    loop {
        let head = line.get(..end)?.trim_end_matches([' ', '\t']);
        let start = head.rfind([' ', '\t']).map_or(0, |i| i + 1);
        // The opening itself stays: a line of nothing but options is not a block's opening.
        if start == 0 {
            break;
        }
        let word = head.get(start..)?;
        let Some(opt) = parse(word, Span::new(subj.start + start, subj.start + head.len())) else { break };
        opts.push(opt);
        end = start;
    }
    if opts.is_empty() {
        return None;
    }
    opts.reverse();
    let kept = line.get(..end)?.trim_end_matches([' ', '\t']).len();
    Some((Span::new(subj.start, subj.start + kept), opts))
}

fn parse(word: &str, span: Span) -> Option<BlockOpt> {
    let at = word.find([':', '='])?;
    let (name, value) = (word.get(..at)?, word.get(at + 1..)?);
    let name = match name.to_ascii_lowercase().as_str() {
        "width" => "width",
        "maxwidth" | "max-width" => "max-width",
        "height" => "height",
        "maxheight" | "max-height" => "max-height",
        "align" => "align",
        _ => return None,
    };
    let css = if name == "align" {
        match value.to_ascii_lowercase().as_str() {
            "left" => Some("margin-left:0;margin-right:auto".to_string()),
            "center" | "centre" => Some("margin-left:auto;margin-right:auto".to_string()),
            "right" => Some("margin-left:auto;margin-right:0".to_string()),
            _ => None,
        }
    } else {
        length(value).map(|v| format!("{name}:{v}"))
    };
    Some(BlockOpt { name, value: value.to_string(), word: word.to_string(), span, css })
}

/// `800`, `800px`, `50%`, `40em`, `12.5rem`, `70ch`, `80vh`, `16cm`, or `full` (100%).
fn length(value: &str) -> Option<String> {
    let v = value.to_ascii_lowercase();
    if v == "full" {
        return Some("100%".to_string());
    }
    let digits = v.bytes().take_while(|b| b.is_ascii_digit() || *b == b'.').count();
    let (num, unit) = (v.get(..digits)?, v.get(digits..)?);
    let ok_num = !num.is_empty()
        && num.bytes().filter(|b| *b == b'.').count() <= 1
        && !num.starts_with('.')
        && !num.ends_with('.');
    if !ok_num {
        return None;
    }
    match unit {
        "" => Some(format!("{num}px")),
        "px" | "em" | "rem" | "ch" | "%" | "vw" | "vh" | "cm" | "mm" | "in" | "pt" => {
            Some(format!("{num}{unit}"))
        }
        _ => None,
    }
}

/// The inline style for `opts` (the valid ones), after an existing `style`.
pub(crate) fn style_of(existing: Option<&str>, opts: &[BlockOpt]) -> Option<String> {
    let parts: Vec<&str> = opts.iter().filter_map(|o| o.css.as_deref()).collect();
    if parts.is_empty() {
        return None;
    }
    let mut out = existing.map(|s| s.trim().trim_end_matches(';').to_string()).unwrap_or_default();
    for p in parts {
        if !out.is_empty() {
            out.push(';');
        }
        out.push_str(p);
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    type Words = Vec<(String, Option<String>)>;

    fn run(line: &str) -> Option<(String, Words)> {
        let (kept, opts) = block_options(line, Span::new(0, line.len()))?;
        Some((
            line.get(kept.start..kept.end).unwrap_or("").to_string(),
            opts.into_iter().map(|o| (o.name.to_string(), o.css)).collect(),
        ))
    }

    #[test]
    fn words_at_the_end_are_taken_off() {
        let (kept, opts) = run("``` mermaid maxwidth:800px align=center").unwrap();
        assert_eq!(kept, "``` mermaid");
        assert_eq!(
            opts,
            vec![
                ("max-width".to_string(), Some("max-width:800px".to_string())),
                ("align".to_string(), Some("margin-left:auto;margin-right:auto".to_string())),
            ]
        );
        assert_eq!(
            run("``` js width:50%").unwrap().1,
            vec![("width".to_string(), Some("width:50%".to_string()))]
        );
        assert_eq!(run("```\twidth=600").unwrap().0, "```");
        assert_eq!(
            run("``` chart height:20em  ").unwrap().1,
            vec![("height".to_string(), Some("height:20em".to_string()))]
        );
    }

    #[test]
    fn bad_values_are_kept_as_options_without_css() {
        let (kept, opts) = run("``` mermaid width:banana").unwrap();
        assert_eq!(kept, "``` mermaid");
        assert_eq!(opts, vec![("width".to_string(), None)]);
        assert_eq!(length("1.2.3"), None);
        assert_eq!(length(".5em"), None);
        assert_eq!(length("full"), Some("100%".to_string()));
    }

    #[test]
    fn no_options() {
        assert!(run("``` mermaid").is_none());
        assert!(run("width:800px").is_none());
        assert!(run("``` note: see below").is_none());
        // Only words at the very end count.
        assert!(run("``` width:800px mermaid").is_none());
    }

    #[test]
    fn style_joins_an_existing_one() {
        let (_, opts) = block_options("``` x width:3em", Span::new(0, 15)).unwrap();
        assert_eq!(style_of(Some("color: red;"), &opts).as_deref(), Some("color: red;width:3em"));
        assert_eq!(style_of(None, &opts).as_deref(), Some("width:3em"));
    }
}
