//! A small BibTeX reader and TeX flattener (D88).

/// One entry: its key, fields (lower-case names, raw values with inner braces kept) and the
/// byte offset of its `@`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BibEntry {
    pub key: String,
    pub fields: Vec<(String, String)>,
    pub at: usize,
}

/// A problem in the file: byte offset and message.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct BibProblem {
    pub at: usize,
    pub message: String,
}

const MONTHS: [(&str, &str); 12] = [
    ("jan", "January"),
    ("feb", "February"),
    ("mar", "March"),
    ("apr", "April"),
    ("may", "May"),
    ("jun", "June"),
    ("jul", "July"),
    ("aug", "August"),
    ("sep", "September"),
    ("oct", "October"),
    ("nov", "November"),
    ("dec", "December"),
];

struct Reader<'t> {
    b: &'t [u8],
    s: &'t str,
    i: usize,
}

impl Reader<'_> {
    fn peek(&self) -> Option<u8> {
        self.b.get(self.i).copied()
    }

    fn ws(&mut self) {
        while self.peek().is_some_and(|c| c.is_ascii_whitespace()) {
            self.i += 1;
        }
    }

    fn ident(&mut self) -> String {
        let start = self.i;
        while self.peek().is_some_and(|c| !c.is_ascii_whitespace() && !b"{}(),=#\"@".contains(&c)) {
            self.i += 1;
        }
        self.s.get(start..self.i).unwrap_or("").to_string()
    }

    /// A braced value starting at `{`: its inner text (nested braces kept).
    fn braced(&mut self) -> Option<String> {
        let start = self.i + 1;
        let mut depth = 0usize;
        while let Some(c) = self.peek() {
            match c {
                b'{' => depth += 1,
                b'}' => {
                    depth = depth.saturating_sub(1);
                    if depth == 0 {
                        let v = self.s.get(start..self.i).unwrap_or("").to_string();
                        self.i += 1;
                        return Some(v);
                    }
                }
                b'\\' => self.i += 1,
                _ => {}
            }
            self.i += 1;
        }
        None
    }

    /// A quoted value starting at `"` (braces protect quotes inside).
    fn quoted(&mut self) -> Option<String> {
        let start = self.i + 1;
        self.i += 1;
        let mut depth = 0usize;
        while let Some(c) = self.peek() {
            match c {
                b'{' => depth += 1,
                b'}' => depth = depth.saturating_sub(1),
                b'"' if depth == 0 => {
                    let v = self.s.get(start..self.i).unwrap_or("").to_string();
                    self.i += 1;
                    return Some(v);
                }
                b'\\' => self.i += 1,
                _ => {}
            }
            self.i += 1;
        }
        None
    }

    /// A value: parts joined by `#`.
    fn value(&mut self, macros: &[(String, String)]) -> Option<String> {
        let mut out = String::new();
        loop {
            self.ws();
            match self.peek()? {
                b'{' => out.push_str(&self.braced()?),
                b'"' => out.push_str(&self.quoted()?),
                c if c.is_ascii_digit() => {
                    let start = self.i;
                    while self.peek().is_some_and(|c| c.is_ascii_digit()) {
                        self.i += 1;
                    }
                    out.push_str(self.s.get(start..self.i).unwrap_or(""));
                }
                _ => {
                    let name = self.ident().to_lowercase();
                    if name.is_empty() {
                        return None;
                    }
                    if let Some((_, v)) = macros.iter().find(|(k, _)| *k == name) {
                        out.push_str(v);
                    } else if let Some((_, m)) = MONTHS.iter().find(|(k, _)| *k == name) {
                        out.push_str(m);
                    }
                }
            }
            self.ws();
            if self.peek() == Some(b'#') {
                self.i += 1;
            } else {
                return Some(out);
            }
        }
    }

    /// `field = value` pairs up to the closing brace or parenthesis.
    fn fields(&mut self, close: u8, macros: &[(String, String)]) -> Option<Vec<(String, String)>> {
        let mut out = Vec::new();
        loop {
            self.ws();
            match self.peek()? {
                c if c == close => {
                    self.i += 1;
                    return Some(out);
                }
                b',' => {
                    self.i += 1;
                    continue;
                }
                _ => {}
            }
            let name = self.ident().to_lowercase();
            if name.is_empty() {
                return None;
            }
            self.ws();
            if self.peek()? != b'=' {
                return None;
            }
            self.i += 1;
            let v = self.value(macros)?;
            out.push((name, v));
        }
    }
}

/// Reads every entry of `text`, with the problems found.
pub fn parse(text: &str) -> (Vec<BibEntry>, Vec<BibProblem>) {
    let mut r = Reader { b: text.as_bytes(), s: text, i: 0 };
    let mut entries: Vec<BibEntry> = Vec::new();
    let mut problems = Vec::new();
    let mut macros: Vec<(String, String)> = Vec::new();
    while r.i < r.b.len() {
        // Text between entries is a comment.
        match text.get(r.i..).and_then(|rest| rest.find('@')) {
            Some(off) => r.i += off,
            None => break,
        }
        let at = r.i;
        r.i += 1;
        let kind = r.ident().to_lowercase();
        r.ws();
        let close = match r.peek() {
            Some(b'{') => b'}',
            Some(b'(') => b')',
            _ => {
                problems.push(BibProblem { at, message: "invalid BibTeX entry".into() });
                continue;
            }
        };
        r.i += 1;
        match kind.as_str() {
            "comment" | "preamble" => {
                r.i -= 1;
                if close == b'}' {
                    let _ = r.braced();
                } else {
                    skip_to(&mut r, b')');
                }
                continue;
            }
            "string" => {
                if let Some(f) = r.fields(close, &macros) {
                    macros.extend(f);
                } else {
                    problems.push(BibProblem { at, message: "invalid BibTeX entry".into() });
                    skip_to(&mut r, close);
                }
                continue;
            }
            _ => {}
        }
        r.ws();
        let key = r.ident();
        r.ws();
        let ok_key = !key.is_empty() && r.peek() == Some(b',');
        let fields = if ok_key {
            r.i += 1;
            r.fields(close, &macros)
        } else {
            None
        };
        if let Some(fields) = fields {
            if entries.iter().any(|e| e.key == key) {
                problems.push(BibProblem { at, message: format!("duplicate reference '{key}'") });
            } else {
                entries.push(BibEntry { key, fields, at });
            }
        } else {
            problems.push(BibProblem { at, message: "invalid BibTeX entry".into() });
            // Carry on at the next line that starts an entry.
            r.i = at + 1;
            match text.get(r.i..).and_then(|rest| rest.find("\n@")) {
                Some(off) => r.i += off + 1,
                None => r.i = r.b.len(),
            }
        }
    }
    (entries, problems)
}

fn skip_to(r: &mut Reader<'_>, close: u8) {
    while let Some(c) = r.peek() {
        r.i += 1;
        if c == close {
            return;
        }
    }
}

fn accent(cmd: char, letter: char) -> Option<char> {
    let table: &[(char, &str, &str)] = &[
        ('\'', "aeiouyAEIOUYcnszCNSZ", "áéíóúýÁÉÍÓÚÝćńśźĆŃŚŹ"),
        ('`', "aeiouAEIOU", "àèìòùÀÈÌÒÙ"),
        ('"', "aeiouyAEIOUY", "äëïöüÿÄËÏÖÜŸ"),
        ('^', "aeiouAEIOU", "âêîôûÂÊÎÔÛ"),
        ('~', "anoANO", "ãñõÃÑÕ"),
        ('c', "cCsS", "çÇşŞ"),
        ('v', "cszrnCSZRN", "čšžřňČŠŽŘŇ"),
        ('=', "aeiouAEIOU", "āēīōūĀĒĪŌŪ"),
    ];
    let (_, from, to) = table.iter().find(|(c, _, _)| *c == cmd)?;
    let i = from.chars().position(|c| c == letter)?;
    to.chars().nth(i)
}

/// TeX text as plain text (D88).
pub fn flatten(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    let at = |i: usize| chars.get(i).copied();
    while let Some(c) = at(i) {
        match c {
            '{' | '}' => i += 1,
            '~' => {
                out.push(' ');
                i += 1;
            }
            '-' if at(i + 1) == Some('-') => {
                if at(i + 2) == Some('-') {
                    out.push('—');
                    i += 3;
                } else {
                    out.push('–');
                    i += 2;
                }
            }
            '\\' => {
                let Some(next) = at(i + 1) else {
                    i += 1;
                    continue;
                };
                if "&%$_#{}".contains(next) {
                    out.push(next);
                    i += 2;
                } else if "'`\"^~=".contains(next)
                    || ((next == 'c' || next == 'v') && !at(i + 2).is_some_and(char::is_alphabetic))
                {
                    // An accent on the next letter, possibly braced: \'e \'{e} \c{c} \c c
                    let mut j = i + 2;
                    while at(j) == Some(' ') && next.is_alphabetic() {
                        j += 1;
                    }
                    let braced = at(j) == Some('{');
                    let letter_at = if braced { j + 1 } else { j };
                    match at(letter_at).and_then(|l| accent(next, l).map(|a| (a, l))) {
                        Some((a, _)) => {
                            out.push(a);
                            i = letter_at + 1;
                            if braced && at(i) == Some('}') {
                                i += 1;
                            }
                        }
                        None => i += 2,
                    }
                } else if next.is_alphabetic() {
                    let mut j = i + 1;
                    let mut name = String::new();
                    while let Some(l) = at(j).filter(|l| l.is_alphabetic()) {
                        name.push(l);
                        j += 1;
                    }
                    let letter = match name.as_str() {
                        "ss" => Some("ß"),
                        "o" => Some("ø"),
                        "O" => Some("Ø"),
                        "aa" => Some("å"),
                        "AA" => Some("Å"),
                        "ae" => Some("æ"),
                        "AE" => Some("Æ"),
                        "l" => Some("ł"),
                        "L" => Some("Ł"),
                        _ => None,
                    };
                    if let Some(l) = letter {
                        out.push_str(l);
                    }
                    // A command word ends at a space it eats, or before a brace group it keeps.
                    if at(j) == Some(' ') && letter.is_some() {
                        j += 1;
                    }
                    i = j;
                } else {
                    i += 2;
                }
            }
            c => {
                out.push(c);
                i += 1;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flattens_tex() {
        assert_eq!(flatten("Notes on the {Analytical Engine}"), "Notes on the Analytical Engine");
        assert_eq!(flatten("Vol.~1 --- pages 3--4"), "Vol. 1 — pages 3–4");
        assert_eq!(
            flatten(r#"G{\"o}del and \'{E}cole, \c{c}a, \ss{}e \& co"#),
            "Gödel and École, ça, ße & co"
        );
        assert_eq!(flatten(r"\textit{Italic} text"), "Italic text");
    }

    #[test]
    fn reads_entries() {
        let text = "@string{p = \"Pub\"}\n@book{a, title = {T {x}}, publisher = p # \" Ltd\", year = 1999, month = jan}\n@misc{a, title={dup}}\n@article{b, title = {oops}\n";
        let (e, p) = parse(text);
        assert_eq!(e.len(), 1);
        assert_eq!(e[0].key, "a");
        assert_eq!(
            e[0].fields,
            vec![
                ("title".into(), "T {x}".into()),
                ("publisher".into(), "Pub Ltd".into()),
                ("year".into(), "1999".into()),
                ("month".into(), "January".into())
            ]
        );
        assert_eq!(
            p.iter().map(|x| x.message.as_str()).collect::<Vec<_>>(),
            vec!["duplicate reference 'a'", "invalid BibTeX entry"]
        );
    }
}
