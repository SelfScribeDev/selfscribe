//! Finding a Chromium browser for `self pdf`: `--browser PATH`, else `$SELFSCRIBE_BROWSER`, else
//! Edge, Chrome, Chromium and Brave where they install themselves on Windows, macOS and Linux,
//! and by their names on PATH. Pure over what it is given, so tests use made-up paths.

use std::path::{Path, PathBuf};

use crate::error::CliError;

/// The variable that names the browser.
pub const ENV: &str = "SELFSCRIBE_BROWSER";

/// The systems whose usual install places are known.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum System {
    Windows,
    Mac,
    Linux,
}

impl System {
    /// The system this was built for.
    pub fn current() -> Self {
        if cfg!(windows) {
            System::Windows
        } else if cfg!(target_os = "macos") {
            System::Mac
        } else {
            System::Linux
        }
    }
}

/// Where the browsers usually are, best first: Edge, Chrome, Chromium, Brave. `env` reads an
/// environment variable.
pub fn candidates(system: System, env: &dyn Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let var = |name: &str| env(name).filter(|v| !v.trim().is_empty()).map(PathBuf::from);
    match system {
        System::Windows => {
            // Each browser: under Program Files (both of them) and the user's own programs.
            let roots: Vec<PathBuf> = ["ProgramFiles(x86)", "ProgramFiles", "ProgramW6432", "LOCALAPPDATA"]
                .iter()
                .filter_map(|n| var(n))
                .collect();
            for rel in [
                "Microsoft\\Edge\\Application\\msedge.exe",
                "Google\\Chrome\\Application\\chrome.exe",
                "Chromium\\Application\\chrome.exe",
                "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
            ] {
                for root in &roots {
                    out.push(root.join(rel));
                }
            }
            on_path(&mut out, env, ';', &["msedge.exe", "chrome.exe", "chromium.exe", "brave.exe"]);
        }
        System::Mac => {
            let home = var("HOME");
            for app in [
                "Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
                "Google Chrome.app/Contents/MacOS/Google Chrome",
                "Chromium.app/Contents/MacOS/Chromium",
                "Brave Browser.app/Contents/MacOS/Brave Browser",
            ] {
                out.push(Path::new("/Applications").join(app));
                if let Some(h) = &home {
                    out.push(h.join("Applications").join(app));
                }
            }
            on_path(&mut out, env, ':', &["microsoft-edge", "google-chrome", "chromium", "brave-browser"]);
        }
        System::Linux => {
            for p in [
                "/opt/microsoft/msedge/msedge",
                "/usr/bin/microsoft-edge",
                "/usr/bin/microsoft-edge-stable",
                "/opt/google/chrome/chrome",
                "/usr/bin/google-chrome",
                "/usr/bin/google-chrome-stable",
                "/usr/bin/chromium",
                "/usr/bin/chromium-browser",
                "/snap/bin/chromium",
                "/opt/brave.com/brave/brave",
                "/usr/bin/brave-browser",
            ] {
                out.push(PathBuf::from(p));
            }
            on_path(
                &mut out,
                env,
                ':',
                &[
                    "microsoft-edge",
                    "microsoft-edge-stable",
                    "google-chrome",
                    "google-chrome-stable",
                    "chromium",
                    "chromium-browser",
                    "brave-browser",
                ],
            );
        }
    }
    out
}

/// Adds each name in each folder of PATH, the names first.
fn on_path(out: &mut Vec<PathBuf>, env: &dyn Fn(&str) -> Option<String>, sep: char, names: &[&str]) {
    let Some(path) = env("PATH") else { return };
    for name in names {
        for dir in path.split(sep).map(str::trim).filter(|d| !d.is_empty()) {
            out.push(Path::new(dir).join(name));
        }
    }
}

/// The browser to print with: `given` (`--browser`), else the variable, else the first
/// candidate that `exists`.
pub fn find(
    given: Option<&str>,
    system: System,
    env: &dyn Fn(&str) -> Option<String>,
    exists: &dyn Fn(&Path) -> bool,
) -> Result<PathBuf, CliError> {
    for (named, how) in [(given.map(str::to_string), "--browser"), (env(ENV), ENV)] {
        if let Some(p) = named.filter(|p| !p.trim().is_empty()) {
            let path = PathBuf::from(p.trim());
            return if exists(&path) {
                Ok(path)
            } else {
                Err(CliError::Io(format!("{how} names '{}', which is not there", path.display())))
            };
        }
    }
    candidates(system, env).into_iter().find(|p| exists(p)).ok_or_else(|| {
        CliError::Io(format!(
            "no Chromium browser found (Edge, Chrome, Chromium or Brave): a PDF is printed by one. \
             Install one, or name it with --browser PATH or {ENV}"
        ))
    })
}

/// [`find`] on this computer.
pub fn find_here(given: Option<&str>) -> Result<PathBuf, CliError> {
    find(given, System::current(), &|name| std::env::var(name).ok(), &|p| p.is_file())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env_of(pairs: &'static [(&'static str, &'static str)]) -> impl Fn(&str) -> Option<String> {
        move |name| pairs.iter().find(|(k, _)| *k == name).map(|(_, v)| (*v).to_string())
    }

    #[test]
    fn windows_prefers_edge_then_chrome() {
        let env = env_of(&[
            ("ProgramFiles(x86)", "C:\\PF86"),
            ("ProgramFiles", "C:\\PF"),
            ("LOCALAPPDATA", "C:\\Users\\a\\AppData\\Local"),
            ("PATH", "C:\\bin;;C:\\tools"),
        ]);
        let list = candidates(System::Windows, &env);
        assert_eq!(
            list.first(),
            Some(&PathBuf::from("C:\\PF86").join("Microsoft\\Edge\\Application\\msedge.exe"))
        );
        let chrome =
            PathBuf::from("C:\\Users\\a\\AppData\\Local").join("Google\\Chrome\\Application\\chrome.exe");
        let pick = |have: Vec<PathBuf>| {
            find(None, System::Windows, &env, &move |p: &Path| have.iter().any(|h| h == p))
        };
        assert_eq!(pick(vec![chrome.clone()]).unwrap(), chrome);
        let brave = PathBuf::from("C:\\PF").join("BraveSoftware\\Brave-Browser\\Application\\brave.exe");
        assert_eq!(pick(vec![brave.clone(), chrome.clone()]).unwrap(), chrome);
        assert_eq!(pick(vec![brave.clone()]).unwrap(), brave);
        let on_path = Path::new("C:\\tools").join("chrome.exe");
        assert_eq!(pick(vec![on_path.clone()]).unwrap(), on_path);
        let none = pick(Vec::new());
        assert!(
            matches!(none, Err(CliError::Io(m)) if m.contains("no Chromium browser found") && m.contains(ENV))
        );
    }

    #[test]
    fn mac_and_linux_places() {
        let env = env_of(&[("HOME", "/Users/a"), ("PATH", "/usr/local/bin:/usr/bin")]);
        let mac = candidates(System::Mac, &env);
        assert_eq!(
            mac.first(),
            Some(&PathBuf::from("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"))
        );
        assert!(mac.contains(&PathBuf::from(
            "/Users/a/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
        )));
        let linux = candidates(System::Linux, &env);
        let chromium = PathBuf::from("/snap/bin/chromium");
        let found = find(None, System::Linux, &env, &|p: &Path| p == chromium.as_path()).unwrap();
        assert_eq!(found, chromium);
        assert!(linux.contains(&Path::new("/usr/local/bin").join("google-chrome")));
    }

    #[test]
    fn a_named_browser_must_be_there() {
        let env = env_of(&[(ENV, "/opt/mine/chrome"), ("PATH", "/usr/bin")]);
        let mine = PathBuf::from("/opt/mine/chrome");
        let yes = |p: &Path| p == Path::new("/opt/mine/chrome") || p == Path::new("/x/edge");
        assert_eq!(find(None, System::Linux, &env, &yes).unwrap(), mine);
        // --browser wins over the variable.
        assert_eq!(find(Some("/x/edge"), System::Linux, &env, &yes).unwrap(), PathBuf::from("/x/edge"));
        let no = |_: &Path| false;
        assert!(
            matches!(find(Some("/x/edge"), System::Linux, &env, &no), Err(CliError::Io(m)) if m.contains("--browser"))
        );
        assert!(matches!(find(None, System::Linux, &env, &no), Err(CliError::Io(m)) if m.contains(ENV)));
    }
}
