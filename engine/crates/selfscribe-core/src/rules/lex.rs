//! Tokenising rule-block lines: comments, `->`, quotes, `{ css }` (D11, D12). Track A.
//!
//! A rule-block line is split into whitespace-delimited tokens. `\` always takes the next
//! character into the current token (so `\ ` is an escaped space and `\->` is not the
//! separator). Where quotes and braces are *tracked* (after the `->` of a short-form rule,
//! and in full-form key values other than `match` and `re`), a `"..."` run and a `{ ... }`
//! block stay inside one token even if they contain spaces, and a `#` inside them never
//! starts a comment. A trailing comment starts at a `#` token preceded by two or more
//! whitespace characters, unless it is the first token after the keyword (D12).

/// One token of a line: byte offsets into that line.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Tok {
    pub start: usize,
    pub end: usize,
}

impl Tok {
    /// The token's text in `line`.
    pub fn text(self, line: &str) -> &str {
        line.get(self.start..self.end).unwrap_or("")
    }
}

/// Where quotes and braces group text into one token.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Track {
    /// Never (patterns, directives).
    Never,
    /// After the first `->` token (short-form rules).
    AfterArrow,
    /// From the start (full-form key values).
    Always,
}

/// A lexed line.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Lexed {
    /// Tokens before the trailing comment.
    pub toks: Vec<Tok>,
    /// Byte offset of the `#` that starts a trailing comment.
    pub comment: Option<usize>,
    /// Index in `toks` of the first `->` token (only with [`Track::AfterArrow`]).
    pub arrow: Option<usize>,
}

impl Lexed {
    /// The text of token `i`, or `""`.
    pub fn text<'a>(&self, line: &'a str, i: usize) -> &'a str {
        self.toks.get(i).map_or("", |t| t.text(line))
    }

    /// Raw text from the start of token `i` to the comment or end of line, trimmed at the end.
    pub fn rest<'a>(&self, line: &'a str, i: usize) -> &'a str {
        let Some(t) = self.toks.get(i) else { return "" };
        let end = self.comment.unwrap_or(line.len());
        line.get(t.start..end).unwrap_or("").trim_end_matches(is_ws)
    }
}

/// Space or tab.
pub fn is_ws(c: char) -> bool {
    c == ' ' || c == '\t'
}

/// True if the line has only spaces and tabs.
pub fn is_blank(line: &str) -> bool {
    line.chars().all(is_ws)
}

/// True if the first non-blank character is `#` (D12).
pub fn is_comment_line(line: &str) -> bool {
    line.trim_start_matches(is_ws).starts_with('#')
}

/// True if the line starts with a space or tab.
pub fn is_indented(line: &str) -> bool {
    line.starts_with(is_ws)
}

fn char_at(s: &str, pos: usize) -> Option<char> {
    s.get(pos..).and_then(|r| r.chars().next())
}

/// End of a plain token starting at `start`.
fn scan_word(line: &str, start: usize, tracking: bool) -> usize {
    let mut pos = start;
    let mut in_quote = false;
    while let Some(c) = char_at(line, pos) {
        if !in_quote && is_ws(c) {
            break;
        }
        pos += c.len_utf8();
        if c == '\\' {
            if let Some(n) = char_at(line, pos) {
                pos += n.len_utf8();
            }
        } else if tracking && c == '"' {
            in_quote = !in_quote;
        }
    }
    pos
}

/// End of a `{ ... }` token starting at `start` (just after the closing brace).
fn scan_braces(line: &str, start: usize) -> usize {
    let mut pos = start + 1;
    let mut quote: Option<char> = None;
    while let Some(c) = char_at(line, pos) {
        pos += c.len_utf8();
        match quote {
            Some(q) => {
                if c == q {
                    quote = None;
                }
            }
            None => match c {
                '"' | '\'' => quote = Some(c),
                '}' => return pos,
                _ => {}
            },
        }
    }
    line.len()
}

/// Splits a rule-block line into tokens and finds its trailing comment (D11, D12).
pub fn lex(line: &str, track: Track) -> Lexed {
    let mut out = Lexed::default();
    let mut tracking = track == Track::Always;
    let mut pos = 0usize;
    let mut gap = 0usize;
    loop {
        while let Some(c) = char_at(line, pos).filter(|c| is_ws(*c)) {
            gap += 1;
            pos += c.len_utf8();
        }
        let Some(c) = char_at(line, pos) else { break };
        if c == '#' && out.toks.len() >= 2 && gap >= 2 && char_at(line, pos + 1).map_or(true, is_ws) {
            out.comment = Some(pos);
            break;
        }
        let end = if tracking && c == '{' { scan_braces(line, pos) } else { scan_word(line, pos, tracking) };
        let tok = Tok { start: pos, end };
        out.toks.push(tok);
        if track == Track::AfterArrow && out.arrow.is_none() && tok.text(line) == "->" {
            out.arrow = Some(out.toks.len() - 1);
            tracking = true;
        }
        pos = end.max(pos + c.len_utf8());
        gap = 0;
    }
    out
}

/// Splits already-collapsed text into words on unescaped spaces and tabs (no comments,
/// no quote tracking). Used for pattern text.
pub fn words(text: &str) -> Vec<Tok> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    loop {
        while let Some(c) = char_at(text, pos).filter(|c| is_ws(*c)) {
            pos += c.len_utf8();
        }
        let Some(c) = char_at(text, pos) else { break };
        let end = scan_word(text, pos, false);
        out.push(Tok { start: pos, end });
        pos = end.max(pos + c.len_utf8());
    }
    out
}

/// The texts of `toks` joined by one space: the whitespace collapse of D11.
pub fn join(line: &str, toks: &[Tok]) -> String {
    let mut out = String::new();
    for (i, t) in toks.iter().enumerate() {
        if i > 0 {
            out.push(' ');
        }
        out.push_str(t.text(line));
    }
    out
}

/// Reads a `"..."` string: `\"` and `\\` are the only escapes (D11). Text without a leading
/// quote is returned unchanged. An unterminated string runs to the end.
pub fn unquote(s: &str) -> String {
    let Some(body) = s.strip_prefix('"') else { return s.to_string() };
    let mut out = String::with_capacity(body.len());
    let mut chars = body.chars();
    while let Some(c) = chars.next() {
        match c {
            '\\' => match chars.next() {
                Some(n @ ('"' | '\\')) => out.push(n),
                Some(n) => {
                    out.push('\\');
                    out.push(n);
                }
                None => out.push('\\'),
            },
            '"' => break,
            c => out.push(c),
        }
    }
    out
}

/// Writes `s` as a `"..."` string, escaping `"` and `\`.
pub fn quote(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for c in s.chars() {
        if c == '"' || c == '\\' {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn texts(line: &str, lx: &Lexed) -> Vec<String> {
        lx.toks.iter().map(|t| t.text(line).to_string()).collect()
    }

    #[test]
    fn splits_pattern_and_out() {
        let line = "line    // ! _   -> p.critical   { color: crimson;  x: 1 }  as critical";
        let lx = lex(line, Track::AfterArrow);
        assert_eq!(
            texts(line, &lx),
            vec!["line", "//", "!", "_", "->", "p.critical", "{ color: crimson;  x: 1 }", "as", "critical"]
        );
        assert_eq!(lx.arrow, Some(4));
        assert_eq!(lx.comment, None);
    }

    #[test]
    fn escaped_arrow_and_space() {
        let line = r"inline  <\-_\->  -> em";
        let lx = lex(line, Track::AfterArrow);
        assert_eq!(texts(line, &lx), vec!["inline", r"<\-_\->", "->", "em"]);
        assert_eq!(lx.arrow, Some(2));
        let line = r"line a\ \ b _ -> p";
        let lx = lex(line, Track::AfterArrow);
        assert_eq!(texts(line, &lx), vec!["line", r"a\ \ b", "_", "->", "p"]);
    }

    #[test]
    fn comments() {
        let line = "line    # _      -> h1                  # heading rule";
        let lx = lex(line, Track::AfterArrow);
        assert_eq!(texts(line, &lx), vec!["line", "#", "_", "->", "h1"]);
        assert_eq!(line.get(lx.comment.unwrap()..), Some("# heading rule"));
        let line = "line    // _     -> p.c  { color: #fee }   # css hash";
        let lx = lex(line, Track::AfterArrow);
        assert_eq!(lx.text(line, 5), "{ color: #fee }");
        assert_eq!(lx.toks.len(), 6);
        assert!(lx.comment.is_some());
        let line = r#"inline  [_]    -> span  title="a  # not a comment""#;
        let lx = lex(line, Track::AfterArrow);
        assert_eq!(lx.comment, None);
        assert_eq!(lx.text(line, 4), r#"title="a  # not a comment""#);
        // One space before `#`: not a comment. `#x`: not a comment.
        let lx = lex("off a # b  #x", Track::Never);
        assert_eq!(lx.toks.len(), 5);
        assert_eq!(lx.comment, None);
        let lx = lex("set title x  #", Track::Never);
        assert_eq!(lx.toks.len(), 3);
        assert_eq!(lx.comment, Some(13));
    }

    #[test]
    fn rest_and_join() {
        let line = "set  title  My  Doc   # c";
        let lx = lex(line, Track::Never);
        assert_eq!(lx.rest(line, 2), "My  Doc");
        assert_eq!(join(line, lx.toks.get(2..).unwrap()), "My Doc");
        assert_eq!(lx.rest(line, 9), "");
    }

    #[test]
    fn quoting() {
        assert_eq!(unquote(r#""a \"b\" \\ \n""#), r#"a "b" \ \n"#);
        assert_eq!(unquote("bare"), "bare");
        assert_eq!(unquote("\"open"), "open");
        assert_eq!(quote(r#"a"\"#), r#""a\"\\""#);
        assert_eq!(unquote(&quote("x \" \\ y")), "x \" \\ y");
    }

    #[test]
    fn words_split_on_unescaped_space() {
        let t = r"``` _ ... ```";
        let w: Vec<_> = words(t).iter().map(|x| x.text(t)).collect();
        assert_eq!(w, vec!["```", "_", "...", "```"]);
        let t = r"a\ b c";
        assert_eq!(words(t).len(), 2);
    }

    #[test]
    fn line_predicates() {
        assert!(is_blank(" \t"));
        assert!(is_comment_line("   # x"));
        assert!(is_indented("\tx"));
        assert!(!is_indented("x"));
    }

    #[test]
    fn never_panics_on_odd_input() {
        for s in ["\\", "{", "\"", "->", "a -> {", "a -> \"x", "é\\", "x  #", "# #  #"] {
            let _ = lex(s, Track::AfterArrow);
            let _ = lex(s, Track::Always);
            let _ = words(s);
        }
    }
}
