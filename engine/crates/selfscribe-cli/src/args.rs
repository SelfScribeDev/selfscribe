//! Hand-written argument parsing (no clap: the binary stays small).
//!
//! Accepts `--name`, `--name value`, `--name=value`, `-x`, `-x value`, `-` as a positional
//! (stdin) and `--` to end options. Every command also accepts `-h` / `--help`.

use crate::error::CliError;

/// One option a command accepts.
#[derive(Clone, Copy, Debug)]
pub struct Opt {
    /// Long name without dashes (`css`).
    pub long: &'static str,
    /// Optional one-letter alias (`o` for `-o`).
    pub short: Option<char>,
    /// Whether the option takes a value.
    pub value: bool,
}

impl Opt {
    /// A flag without a value.
    pub const fn flag(long: &'static str) -> Self {
        Opt { long, short: None, value: false }
    }

    /// An option with a value.
    pub const fn value(long: &'static str) -> Self {
        Opt { long, short: None, value: true }
    }

    /// Adds a one-letter alias.
    pub const fn short(self, c: char) -> Self {
        Opt { short: Some(c), ..self }
    }
}

/// Parsed command line of one command.
#[derive(Debug, Default)]
pub struct Parsed {
    opts: Vec<(&'static str, String)>,
    /// Positional arguments in order (`-` included).
    pub positionals: Vec<String>,
}

impl Parsed {
    /// True if the flag or option was given at least once.
    pub fn has(&self, long: &str) -> bool {
        self.opts.iter().any(|(k, _)| *k == long)
    }

    /// The last value given for an option.
    pub fn value(&self, long: &str) -> Option<&str> {
        self.opts.iter().rev().find(|(k, _)| *k == long).map(|(_, v)| v.as_str())
    }
}

const HELP: Opt = Opt { long: "help", short: Some('h'), value: false };

/// Parses `args` (the words after the command name) against `spec`.
pub fn parse(args: &[String], spec: &[Opt]) -> Result<Parsed, CliError> {
    let find_long = |name: &str| spec.iter().chain(std::iter::once(&HELP)).find(|o| o.long == name).copied();
    let find_short =
        |c: char| spec.iter().chain(std::iter::once(&HELP)).find(|o| o.short == Some(c)).copied();
    let mut out = Parsed::default();
    let mut it = args.iter();
    while let Some(arg) = it.next() {
        if arg == "--" {
            out.positionals.extend(it.by_ref().cloned());
            break;
        }
        let (opt, inline, shown) = if let Some(body) = arg.strip_prefix("--") {
            let (name, inline) = match body.split_once('=') {
                Some((n, v)) => (n, Some(v.to_string())),
                None => (body, None),
            };
            (find_long(name), inline, format!("--{name}"))
        } else if arg.len() > 1 && arg.starts_with('-') {
            let mut chars = arg.chars().skip(1);
            let c = chars.next().unwrap_or('-');
            let rest: String = chars.collect();
            let inline = if rest.is_empty() { None } else { Some(rest) };
            (find_short(c), inline, format!("-{c}"))
        } else {
            out.positionals.push(arg.clone());
            continue;
        };
        let Some(opt) = opt else {
            return Err(CliError::Usage(format!("unknown option '{shown}'")));
        };
        if opt.value {
            let value = match inline {
                Some(v) => v,
                None => {
                    it.next().cloned().ok_or_else(|| CliError::Usage(format!("{shown} needs a value")))?
                }
            };
            out.opts.push((opt.long, value));
        } else if inline.is_some() {
            return Err(CliError::Usage(format!("{shown} takes no value")));
        } else {
            out.opts.push((opt.long, String::new()));
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn words(s: &str) -> Vec<String> {
        s.split_whitespace().map(str::to_string).collect()
    }

    const SPEC: &[Opt] = &[Opt::value("css"), Opt::value("output").short('o'), Opt::flag("strict")];

    #[test]
    fn forms() {
        let p = parse(&words("a.self --css=none -o out.html --strict - -- --x"), SPEC).unwrap();
        assert_eq!(p.value("css"), Some("none"));
        assert_eq!(p.value("output"), Some("out.html"));
        assert!(p.has("strict"));
        assert_eq!(p.positionals, vec!["a.self", "-", "--x"]);
        let p = parse(&words("--css inline -oout.html -h"), SPEC).unwrap();
        assert_eq!(p.value("css"), Some("inline"));
        assert_eq!(p.value("output"), Some("out.html"));
        assert!(p.has("help"));
    }

    #[test]
    fn errors() {
        assert!(matches!(parse(&words("--nope"), SPEC), Err(CliError::Usage(_))));
        assert!(matches!(parse(&words("--css"), SPEC), Err(CliError::Usage(_))));
        assert!(matches!(parse(&words("--strict=1"), SPEC), Err(CliError::Usage(_))));
        assert!(matches!(parse(&words("-z"), SPEC), Err(CliError::Usage(_))));
    }
}
