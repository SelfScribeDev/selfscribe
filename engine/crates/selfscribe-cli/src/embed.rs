//! Plugin blocks drawn in the browser (`--plugins`, `self pdf`). The engine marks a block of a
//! plugin it does not draw itself (a chart, a score, a diagram) and leaves it as text; the
//! embed's `hydrate.js` draws it in the page, as the app's export does before saving. The
//! embed folder holds that script and `plugins.txt`, the target names it draws, which the
//! engine is given so `-> chart` makes a block instead of an unknown target.
//!
//! The folder is `--plugins=DIR`, else `$SELFSCRIBE_EMBED`, else `selfscribe-embed` next to
//! the executable (the portable zip), else the embed package's build in a checkout of the
//! repository (`cargo run` from `engine/`).

use std::path::{Path, PathBuf};

use selfscribe_core::json::push_str;
use selfscribe_core::Document;

use crate::error::CliError;

/// The script that draws the blocks.
pub const SCRIPT: &str = "hydrate.js";
/// The target names it draws, one per line.
pub const TARGETS: &str = "plugins.txt";
/// The folder beside a page that holds its copy of the script.
pub const FOLDER: &str = "selfscribe-embed";
/// The variable that names the embed folder.
pub const ENV: &str = "SELFSCRIBE_EMBED";

/// An embed folder and what it draws.
#[derive(Clone, Debug)]
pub struct Embed {
    pub dir: PathBuf,
    /// Target names for the engine (`chart`, `music`, `grid`…).
    pub targets: Vec<String>,
}

fn has_script(dir: &Path) -> bool {
    dir.join(SCRIPT).is_file()
}

/// Finds the embed folder (see the module comment). `given` is `--plugins=DIR`, empty when bare.
pub fn find(given: Option<&str>) -> Result<Embed, CliError> {
    let env = std::env::var(ENV).ok();
    let exe = std::env::current_exe().ok();
    let dir = locate(given, env.as_deref(), exe.as_deref())?;
    load(&dir)
}

/// Where the embed folder is, from what was given and where the executable is.
pub fn locate(given: Option<&str>, env: Option<&str>, exe: Option<&Path>) -> Result<PathBuf, CliError> {
    let named = |dir: &str, how: &str| {
        let path = PathBuf::from(dir);
        if has_script(&path) {
            Ok(path)
        } else {
            Err(CliError::Io(format!(
                "{how} names '{dir}', which has no {SCRIPT}: give the selfscribe-embed folder"
            )))
        }
    };
    if let Some(dir) = given.filter(|d| !d.is_empty()) {
        return named(dir, "--plugins");
    }
    if let Some(dir) = env.filter(|d| !d.trim().is_empty()) {
        return named(dir, ENV);
    }
    let exe_dir = exe.and_then(Path::parent);
    let mut tried = Vec::new();
    if let Some(d) = exe_dir {
        tried.push(d.join(FOLDER));
        // `engine/target/{debug,release}/self` in a checkout: the embed package's own build.
        tried.push(d.join("../../../packages/selfscribe-embed/dist"));
    }
    if let Some(found) = tried.iter().find(|d| has_script(d)) {
        return Ok(found.clone());
    }
    let next_to =
        exe_dir.map_or_else(|| "the executable".to_string(), |d| d.join(FOLDER).display().to_string());
    Err(CliError::Io(format!(
        "cannot find the files that draw plugin blocks ({FOLDER}/{SCRIPT}, looked in {next_to}). \
         Unzip the whole package, or name the folder with --plugins=DIR or {ENV}"
    )))
}

/// Reads an embed folder's target names.
pub fn load(dir: &Path) -> Result<Embed, CliError> {
    let file = dir.join(TARGETS);
    let text = std::fs::read_to_string(&file).map_err(|e| CliError::io("read", &file, &e))?;
    Ok(Embed { dir: dir.to_path_buf(), targets: targets(&text) })
}

/// The names in a `plugins.txt`: one per line; blank lines and `#` comments are skipped.
pub fn targets(text: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for line in text.lines().map(str::trim) {
        if line.is_empty() || line.starts_with('#') || out.iter().any(|n| n == line) {
            continue;
        }
        out.push(line.to_string());
    }
    out
}

/// Copies the script into `selfscribe-embed/` beside `out` (unless the same file is there
/// already) and returns the address the page loads it from.
pub fn place(embed: &Embed, out: &Path) -> Result<String, CliError> {
    let parent = out.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or_else(|| Path::new("."));
    let folder = parent.join(FOLDER);
    let from = embed.dir.join(SCRIPT);
    let to = folder.join(SCRIPT);
    let same_file = match (std::fs::canonicalize(&from), std::fs::canonicalize(&to)) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    };
    if !same_file && !same_bytes(&from, &to) {
        std::fs::create_dir_all(&folder).map_err(|e| CliError::io("create", &folder, &e))?;
        std::fs::copy(&from, &to).map_err(|e| CliError::io("copy the plugin script to", &to, &e))?;
    }
    Ok(format!("{FOLDER}/{SCRIPT}"))
}

fn same_bytes(a: &Path, b: &Path) -> bool {
    let (Ok(ma), Ok(mb)) = (std::fs::metadata(a), std::fs::metadata(b)) else { return false };
    ma.len() == mb.len() && matches!((std::fs::read(a), std::fs::read(b)), (Ok(x), Ok(y)) if x == y)
}

/// The page's script tag.
pub fn script_tag(src: &str) -> String {
    format!("<script src=\"{}\" defer></script>\n", crate::output::escape_html(src))
}

/// The document's `set` values for the script, as JSON in the page: a block's `{{name}}` and a
/// view's money and dates follow them, as in the app. `wait_ms` is how long it waits for slow
/// blocks (`self pdf --wait`).
pub fn settings_script(doc: &Document, wait_ms: Option<u64>) -> String {
    let mut json = String::from("{");
    if let Some(ms) = wait_ms {
        json.push_str("\"wait\":");
        json.push_str(&ms.to_string());
        json.push(',');
    }
    json.push_str("\"values\":[");
    for (i, (k, v)) in doc.settings.values.iter().enumerate() {
        if i > 0 {
            json.push(',');
        }
        json.push('[');
        push_str(&mut json, k);
        json.push(',');
        push_str(&mut json, v);
        json.push(']');
    }
    json.push_str("]}");
    // `<` only occurs inside strings, where `\u003c` means the same: no text of the document
    // can close the element early.
    let json = json.replace('<', "\\u003c");
    format!("<script type=\"application/json\" id=\"selfscribe-settings\">{json}</script>\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("selfscribe-embed-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn target_names() {
        assert_eq!(targets("# heading\nchart\n\n  music \nchart\r\ngrid\n"), ["chart", "music", "grid"]);
        assert!(targets("").is_empty());
    }

    #[test]
    fn where_the_folder_is() {
        let d = scratch("locate");
        let embed = d.join("bin").join(FOLDER);
        std::fs::create_dir_all(&embed).unwrap();
        std::fs::write(embed.join(SCRIPT), "// drawn").unwrap();
        let exe = d.join("bin").join("self.exe");
        let other = d.join("other");
        std::fs::create_dir_all(&other).unwrap();
        let other_s = other.to_string_lossy().into_owned();
        let embed_s = embed.to_string_lossy().into_owned();
        // Next to the executable.
        assert_eq!(locate(None, None, Some(&exe)).unwrap(), embed);
        assert_eq!(locate(Some(""), Some("  "), Some(&exe)).unwrap(), embed);
        // A named folder must have the script; the option wins over the variable.
        assert!(
            matches!(locate(Some(&other_s), None, Some(&exe)), Err(CliError::Io(m)) if m.contains("--plugins"))
        );
        assert!(matches!(locate(None, Some(&other_s), Some(&exe)), Err(CliError::Io(m)) if m.contains(ENV)));
        assert_eq!(locate(Some(&embed_s), Some(&other_s), None).unwrap(), PathBuf::from(&embed_s));
        assert_eq!(locate(None, Some(&embed_s), None).unwrap(), PathBuf::from(&embed_s));
        // Nowhere: the message says where it looked and what to do.
        let lost = other.join("self.exe");
        assert!(
            matches!(locate(None, None, Some(&lost)), Err(CliError::Io(m)) if m.contains("--plugins=DIR"))
        );
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn the_script_is_copied_beside_the_page_once() {
        let d = scratch("place");
        let src = d.join("embed");
        std::fs::create_dir_all(&src).unwrap();
        std::fs::write(src.join(SCRIPT), "// v1").unwrap();
        std::fs::write(src.join(TARGETS), "chart\n").unwrap();
        let embed = load(&src).unwrap();
        assert_eq!(embed.targets, ["chart"]);
        let out = d.join("site").join("page.html");
        std::fs::create_dir_all(out.parent().unwrap()).unwrap();
        assert_eq!(place(&embed, &out).unwrap(), "selfscribe-embed/hydrate.js");
        let copied = d.join("site").join(FOLDER).join(SCRIPT);
        assert_eq!(std::fs::read_to_string(&copied).unwrap(), "// v1");
        std::fs::write(src.join(SCRIPT), "// v2, longer").unwrap();
        place(&embed, &out).unwrap();
        assert_eq!(std::fs::read_to_string(&copied).unwrap(), "// v2, longer");
        // A page written into the embed folder's own parent leaves the script as it is.
        let embed_here = load(&src).unwrap();
        let beside = d.join("page.html");
        std::fs::rename(&src, d.join(FOLDER)).unwrap();
        let embed_here = Embed { dir: d.join(FOLDER), ..embed_here };
        place(&embed_here, &beside).unwrap();
        assert_eq!(std::fs::read_to_string(d.join(FOLDER).join(SCRIPT)).unwrap(), "// v2, longer");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn settings_cannot_close_their_script() {
        let opts = selfscribe_core::ParseOptions::default();
        let doc = selfscribe_core::parse(
            "~~~ selfscribe\nset title A </script><b> & \"q\"\nset currency €\n~~~\nx\n",
            &opts,
        );
        let s = settings_script(&doc, None);
        assert!(
            s.starts_with("<script type=\"application/json\" id=\"selfscribe-settings\">{\"values\":["),
            "{s}"
        );
        assert!(s.contains("[\"currency\",\"€\"]"), "{s}");
        assert!(s.contains("A \\u003c/script>\\u003cb> & \\\"q\\\""), "{s}");
        assert_eq!(s.matches("</script>").count(), 1, "{s}");
        assert!(settings_script(&doc, Some(45000)).contains("{\"wait\":45000,\"values\":["));
    }
}
