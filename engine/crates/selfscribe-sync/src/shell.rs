//! Places reached through a program the system already has: SFTP through OpenSSH's `sftp`
//! (Windows 10 and later, macOS and Linux ship it), FTP and FTPS through `curl`. No password
//! is ever put on a command line, where other programs could read it: `sftp` signs in with a
//! key, and `curl` is told its options on its standard input.

use crate::http::encode_path;
use crate::place::{safe_path, Entry, Place, PlaceError};
use std::fmt::Write as _;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

/// One line of a listing as `ls -l` writes it (`sftp`'s `ls -ln`, an FTP server's `LIST`):
/// whether it is a folder, its size, when it was changed (as written) and its name.
pub fn listed(line: &str) -> Option<(bool, u64, String, String)> {
    let kind = line.chars().next()?;
    if !matches!(kind, '-' | 'd') {
        return None;
    }
    // Eight fields, then the name with whatever spaces it has.
    let mut rest = line;
    let mut fields = Vec::with_capacity(8);
    for _ in 0..8 {
        rest = rest.trim_start();
        let end = rest.find(char::is_whitespace)?;
        fields.push(rest.get(..end)?);
        rest = rest.get(end..)?;
    }
    let name = rest.strip_prefix(' ').unwrap_or(rest).trim_end_matches(['\r', '\n']);
    if name.is_empty() || name == "." || name == ".." {
        return None;
    }
    let size = fields.get(4)?.parse().ok()?;
    let when = format!("{} {} {}", fields.get(5)?, fields.get(6)?, fields.get(7)?);
    Some((kind == 'd', size, when, name.to_string()))
}

/// A path as `sftp`'s batch file and `curl`'s options file take it: in double quotes, with
/// `\` before a quote or a backslash.
fn quoted(text: &str) -> String {
    format!("\"{}\"", text.replace('\\', "\\\\").replace('"', "\\\""))
}

/// Runs `program` with `args`, writes `input` to it, and gives what it wrote when it ended
/// well, or what it said and its exit code when it did not.
fn run(program: &Path, args: &[String], input: &str) -> Result<String, (Option<i32>, String)> {
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| (None, format!("{} could not be started: {e}", program.display())))?;
    if let Some(mut stdin) = child.stdin.take() {
        // A program that ended early has said why on its other side.
        let _ = stdin.write_all(input.as_bytes());
    }
    let out = child.wait_with_output().map_err(|e| (None, e.to_string()))?;
    if out.status.success() {
        Ok(String::from_utf8_lossy(&out.stdout).into_owned())
    } else {
        Err((out.status.code(), String::from_utf8_lossy(&out.stderr).trim().to_string()))
    }
}

/// A file of this process's own in the system's temporary folder, removed when dropped.
struct Scratch(PathBuf);

impl Scratch {
    fn new() -> Scratch {
        use std::sync::atomic::{AtomicU64, Ordering};
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.subsec_nanos());
        Scratch(std::env::temp_dir().join(format!(
            "selfscribe-sync-{}-{}-{nanos}.part",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        )))
    }
    /// With `/` between its parts, as both programs take it on every system.
    fn text(&self) -> String {
        self.0.to_string_lossy().replace('\\', "/")
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

// ------------------------------------------------------------------ SFTP

/// A folder on a server reached over SSH: a VPS, a NAS, a hosting account. Signs in with a
/// key (the one named, or the ones `ssh` already uses); a password cannot be given to
/// `sftp` without a person typing it.
pub struct Sftp {
    pub host: String,
    pub port: u16,
    pub user: String,
    /// The folder on the server, with no `/` at its end.
    pub root: String,
    /// A private key file; `None` uses what `ssh` is set up with (its agent, `~/.ssh`).
    pub key: Option<PathBuf>,
    /// The `sftp` program.
    pub program: PathBuf,
    /// An `sftp-server` program on this computer to speak to directly, with no SSH and no
    /// network between (`sftp -D`). For trying the place against the real protocol where
    /// there is no server to sign in to; the app never sets it.
    pub direct: Option<PathBuf>,
    /// The place's own folder has been made, or was there, in this run.
    rooted: bool,
}

impl Sftp {
    pub fn new(host: &str, port: u16, user: &str, root: &str, key: Option<PathBuf>) -> Sftp {
        Sftp {
            host: host.to_string(),
            port: if port == 0 { 22 } else { port },
            user: user.to_string(),
            root: root.trim_end_matches('/').to_string(),
            key,
            program: PathBuf::from("sftp"),
            direct: None,
            rooted: false,
        }
    }

    fn remote(&self, path: &str) -> String {
        if path.is_empty() {
            if self.root.is_empty() {
                ".".into()
            } else {
                self.root.clone()
            }
        } else if self.root.is_empty() {
            path.to_string()
        } else {
            format!("{}/{path}", self.root)
        }
    }

    /// The arguments every run takes: never ask a person anything, take a new server's key
    /// once and hold it to it after, give up on a server that does not answer.
    pub fn args(&self) -> Vec<String> {
        if let Some(server) = &self.direct {
            return vec![
                "-q".into(),
                "-b".into(),
                "-".into(),
                "-D".into(),
                server.to_string_lossy().into_owned(),
            ];
        }
        let mut a: Vec<String> = [
            "-q",
            "-b",
            "-",
            "-oBatchMode=yes",
            "-oStrictHostKeyChecking=accept-new",
            "-oConnectTimeout=20",
            "-oServerAliveInterval=15",
        ]
        .iter()
        .map(|s| (*s).to_string())
        .collect();
        a.push(format!("-P{}", self.port));
        if let Some(k) = &self.key {
            a.push("-i".into());
            a.push(k.to_string_lossy().into_owned());
        }
        a.push(if self.user.is_empty() { self.host.clone() } else { format!("{}@{}", self.user, self.host) });
        a
    }

    fn batch(&self, commands: &str) -> Result<String, PlaceError> {
        run(&self.program, &self.args(), commands).map_err(|(code, said)| {
            // The program itself did not run: never to be taken for an empty folder.
            if code.is_none() {
                return PlaceError::Other(said);
            }
            let low = said.to_lowercase();
            if low.contains("permission denied")
                || low.contains("authentication")
                || low.contains("host key verification failed")
            {
                PlaceError::Auth(said)
            } else if low.contains("no such file") || low.contains("not found") {
                PlaceError::NotFound(said)
            } else if low.contains("could not resolve")
                || low.contains("timed out")
                || low.contains("connection refused")
                || low.contains("unreachable")
                || low.contains("connection closed")
                || low.contains("connection reset")
            {
                PlaceError::Offline(said)
            } else {
                PlaceError::Other(if said.is_empty() { "sftp ended with an error".into() } else { said })
            }
        })
    }

    /// The commands that make the place's own folder, level by level. Each is allowed to
    /// fail (`-`): a level that is there already, or one above that is not ours to make.
    pub fn root_batch(&self) -> String {
        let mut batch = String::new();
        let lead = if self.root.starts_with('/') { "/" } else { "" };
        let parts: Vec<&str> =
            self.root.split('/').filter(|p| !p.is_empty() && *p != "." && *p != "~").collect();
        let home = if self.root.starts_with("~/") { "~/" } else { "" };
        for depth in 1..=parts.len() {
            let dir = parts.get(..depth).map(|p| p.join("/")).unwrap_or_default();
            let _ = writeln!(batch, "-mkdir {}", quoted(&format!("{lead}{home}{dir}")));
        }
        batch
    }

    /// The commands that write `local` to `path`: the folders above it, the file under
    /// another name, then that name changed to the file's own, so a reader on the server
    /// never sees half of it.
    pub fn write_batch(&self, path: &str, local: &str) -> String {
        let mut batch = String::new();
        let parts: Vec<&str> = path.split('/').collect();
        for depth in 1..parts.len() {
            // `-`: a folder that is there already is not an error.
            let dir = parts.get(..depth).map(|p| p.join("/")).unwrap_or_default();
            let _ = writeln!(batch, "-mkdir {}", quoted(&self.remote(&dir)));
        }
        let to = self.remote(path);
        let part = format!("{to}.~part");
        let _ = write!(
            batch,
            "put {} {}\n-rm {}\nrename {} {}\nls -ln {}\n",
            quoted(local),
            quoted(&part),
            quoted(&to),
            quoted(&part),
            quoted(&to),
            quoted(&to)
        );
        batch
    }
}

impl Place for Sftp {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        let mut out = Vec::new();
        let mut level = vec![String::new()];
        let mut depth = 0;
        // One run of `sftp` per level of folders, each listing every folder of that level.
        while !level.is_empty() {
            depth += 1;
            if depth > 40 {
                return Err(PlaceError::Other("the folders on the server are more than 40 deep".into()));
            }
            let batch = level.iter().fold(String::new(), |mut b, d| {
                let _ = writeln!(b, "ls -ln {}", quoted(&self.remote(d)));
                b
            });
            let said = match self.batch(&batch) {
                Ok(s) => s,
                // The folder is not there yet: nothing in it.
                Err(PlaceError::NotFound(_)) if depth == 1 => return Ok(out),
                Err(e) => return Err(e),
            };
            let mut next = Vec::new();
            let mut dir = 0usize;
            let mut first = true;
            for line in said.lines() {
                // Each command is echoed before what it lists.
                if line.starts_with("sftp> ") {
                    if !first {
                        dir += 1;
                    }
                    first = false;
                    continue;
                }
                let Some((is_dir, size, when, name)) = listed(line) else { continue };
                // `ls` of a folder names what is in it by its last part, or by its whole path.
                let name = name.rsplit('/').next().unwrap_or(&name).to_string();
                let parent = level.get(dir).cloned().unwrap_or_default();
                let path = if parent.is_empty() { name } else { format!("{parent}/{name}") };
                if !safe_path(&path) {
                    continue;
                }
                if is_dir {
                    next.push(path);
                } else {
                    out.push(Entry { path, size, tag: format!("{size}-{when}") });
                }
            }
            level = next;
        }
        Ok(out)
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        let scratch = Scratch::new();
        self.batch(&format!("get {} {}\n", quoted(&self.remote(path)), quoted(&scratch.text())))?;
        std::fs::read(&scratch.0).map_err(|e| PlaceError::Other(format!("{path}: {e}")))
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        let scratch = Scratch::new();
        std::fs::write(&scratch.0, data)
            .map_err(|e| PlaceError::Other(format!("{}: {e}", scratch.0.display())))?;
        // The first write of a run makes the place's own folder, if it is not there (found
        // against a real `sftp-server`: a new folder's first sync could write nothing).
        let mut batch = if self.rooted { String::new() } else { self.root_batch() };
        batch.push_str(&self.write_batch(path, &scratch.text()));
        let said = self.batch(&batch)?;
        self.rooted = true;
        let tag = said
            .lines()
            .filter_map(listed)
            .next_back()
            .map_or_else(|| format!("{}-", data.len()), |(_, size, when, _)| format!("{size}-{when}"));
        Ok(Entry { path: path.to_string(), size: data.len() as u64, tag })
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        match self.batch(&format!("rm {}\n", quoted(&self.remote(path)))) {
            Ok(_) | Err(PlaceError::NotFound(_)) => Ok(()),
            Err(e) => Err(e),
        }
    }
}

// ------------------------------------------------------------------ FTP and FTPS

/// A folder on an FTP server. With `secure` the connection is encrypted (FTPS) and the
/// server's certificate checked; without it, the password and the files cross the network
/// for anyone on it to read, so it is for a server on one's own network only.
pub struct Ftp {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub password: String,
    /// The folder on the server, with no `/` at either end.
    pub root: String,
    pub secure: bool,
    /// The `curl` program.
    pub program: PathBuf,
}

impl Ftp {
    pub fn new(host: &str, port: u16, user: &str, password: &str, root: &str, secure: bool) -> Ftp {
        Ftp {
            host: host.to_string(),
            port: if port == 0 { 21 } else { port },
            user: user.to_string(),
            password: password.to_string(),
            root: root.trim_matches('/').to_string(),
            secure,
            program: PathBuf::from("curl"),
        }
    }

    fn url(&self, path: &str, folder: bool) -> String {
        let full = [self.root.as_str(), path]
            .iter()
            .filter(|p| !p.is_empty())
            .map(|p| encode_path(p))
            .collect::<Vec<_>>()
            .join("/");
        format!(
            "ftp://{}:{}/{}{}",
            self.host,
            self.port,
            full,
            if folder && !full.is_empty() { "/" } else { "" }
        )
    }

    /// The options `curl` reads from its standard input: the sign-in among them, so that it
    /// is on no command line.
    pub fn options(&self, more: &[String]) -> String {
        let mut o = String::from("silent\nshow-error\nconnect-timeout = 20\nmax-time = 600\n");
        if !self.user.is_empty() {
            let _ = writeln!(o, "user = {}", quoted(&format!("{}:{}", self.user, self.password)));
        }
        if self.secure {
            o.push_str("ssl-reqd\n");
        }
        for line in more {
            o.push_str(line);
            o.push('\n');
        }
        o
    }

    fn curl(&self, more: &[String]) -> Result<String, PlaceError> {
        run(&self.program, &["-K".to_string(), "-".to_string()], &self.options(more)).map_err(
            |(code, said)| {
                let said = if said.is_empty() {
                    format!("curl ended with code {}", code.unwrap_or(-1))
                } else {
                    said
                };
                match code {
                    // 67: the server refused the sign-in.
                    Some(67) => PlaceError::Auth(said),
                    // 9: the server would not go into the folder. With a sign-in that was taken,
                    // that is a folder that is not there (found with a server run in the tests:
                    // the first sync into a new folder was reported as a sign-in refused).
                    Some(9 | 19 | 78) => PlaceError::NotFound(said),
                    Some(5 | 6 | 7 | 12 | 28 | 35 | 52 | 55 | 56) => PlaceError::Offline(said),
                    _ => PlaceError::Other(said),
                }
            },
        )
    }
}

impl Place for Ftp {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        let mut out = Vec::new();
        let mut todo = vec![String::new()];
        let mut seen = 0usize;
        while let Some(dir) = todo.pop() {
            seen += 1;
            if seen > 20_000 {
                return Err(PlaceError::Other("the server has more than 20 000 folders".into()));
            }
            let said = match self.curl(&[format!("url = {}", quoted(&self.url(&dir, true)))]) {
                Ok(s) => s,
                // The folder is not there yet: nothing in it.
                Err(PlaceError::NotFound(_)) if dir.is_empty() => return Ok(out),
                Err(e) => return Err(e),
            };
            for line in said.lines() {
                let Some((is_dir, size, when, name)) = listed(line) else { continue };
                let path = if dir.is_empty() { name } else { format!("{dir}/{name}") };
                if !safe_path(&path) {
                    continue;
                }
                if is_dir {
                    todo.push(path);
                } else {
                    out.push(Entry { path, size, tag: format!("{size}-{when}") });
                }
            }
        }
        Ok(out)
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        let scratch = Scratch::new();
        self.curl(&[
            format!("url = {}", quoted(&self.url(path, false))),
            format!("output = {}", quoted(&scratch.text())),
        ])?;
        std::fs::read(&scratch.0).map_err(|e| PlaceError::Other(format!("{path}: {e}")))
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        let scratch = Scratch::new();
        std::fs::write(&scratch.0, data)
            .map_err(|e| PlaceError::Other(format!("{}: {e}", scratch.0.display())))?;
        self.curl(&[
            format!("url = {}", quoted(&self.url(path, false))),
            format!("upload-file = {}", quoted(&scratch.text())),
            "ftp-create-dirs".to_string(),
        ])?;
        // What the server now says of it: the listing of its folder.
        let dir = path.rsplit_once('/').map_or("", |(d, _)| d);
        let name = path.rsplit('/').next().unwrap_or(path);
        let said = self.curl(&[format!("url = {}", quoted(&self.url(dir, true)))]).unwrap_or_default();
        let tag = said
            .lines()
            .filter_map(listed)
            .find(|(_, _, _, n)| n == name)
            .map_or_else(|| format!("{}-", data.len()), |(_, size, when, _)| format!("{size}-{when}"));
        Ok(Entry { path: path.to_string(), size: data.len() as u64, tag })
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        let full = [self.root.as_str(), path]
            .iter()
            .filter(|p| !p.is_empty())
            .copied()
            .collect::<Vec<_>>()
            .join("/");
        // The command is sent on a connection to the server's top folder, whose listing is thrown away.
        let result = self.curl(&[
            format!("url = {}", quoted(&format!("ftp://{}:{}/", self.host, self.port))),
            format!("quote = {}", quoted(&format!("DELE /{full}"))),
            "list-only".to_string(),
            "output = \"-\"".to_string(),
        ]);
        match result {
            Ok(_) | Err(PlaceError::NotFound(_)) => Ok(()),
            // 550: the file is not there.
            Err(PlaceError::Other(m)) if m.contains("550") => Ok(()),
            Err(e) => Err(e),
        }
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn a_listing_line_is_read_whatever_its_name_holds() {
        assert_eq!(
            listed("-rw-r--r--    1 1000     1000         1234 Nov 17 10:22 a b.self"),
            Some((false, 1234, "Nov 17 10:22".into(), "a b.self".into()))
        );
        assert_eq!(
            listed("drwxr-xr-x    2 0        0            4096 Jan  3  2025 notes"),
            Some((true, 4096, "Jan 3 2025".into(), "notes".into()))
        );
        assert_eq!(
            listed("-rw-r--r-- 1 ana staff 9 Nov 17 10:22  two  spaces.md").unwrap().3,
            " two  spaces.md"
        );
        for skip in [
            "total 12",
            "drwxr-xr-x 2 0 0 4096 Jan 3 2025 .",
            "drwxr-xr-x 2 0 0 4096 Jan 3 2025 ..",
            "lrwxrwxrwx 1 0 0 4 Jan 3 2025 link -> x",
            "sftp> ls -ln \"x\"",
            "",
        ] {
            assert_eq!(listed(skip), None, "{skip}");
        }
    }

    #[test]
    fn sftp_never_asks_and_never_shows_a_half_written_file() {
        let s = Sftp::new("vps.example", 0, "ana", "/srv/notes/", Some(PathBuf::from("C:/keys/id_ed25519")));
        let args = s.args();
        assert!(args.contains(&"-oBatchMode=yes".to_string()) && args.contains(&"-P22".to_string()));
        assert_eq!(args.last().unwrap(), "ana@vps.example");
        assert_eq!(
            s.write_batch("a/b c/d \"x\".self", "C:/tmp/f.part"),
            "-mkdir \"/srv/notes/a\"\n-mkdir \"/srv/notes/a/b c\"\nput \"C:/tmp/f.part\" \"/srv/notes/a/b c/d \\\"x\\\".self.~part\"\n-rm \"/srv/notes/a/b c/d \\\"x\\\".self\"\nrename \"/srv/notes/a/b c/d \\\"x\\\".self.~part\" \"/srv/notes/a/b c/d \\\"x\\\".self\"\nls -ln \"/srv/notes/a/b c/d \\\"x\\\".self\"\n"
        );
    }

    #[test]
    fn ftp_keeps_the_password_off_the_command_line_and_encodes_the_path() {
        let f = Ftp::new("nas.local", 0, "ana", "p\"w", "/share/notes/", true);
        assert_eq!(f.url("a b/é.self", false), "ftp://nas.local:21/share/notes/a%20b/%C3%A9.self");
        assert_eq!(f.url("", true), "ftp://nas.local:21/share/notes/");
        let o = f.options(&["url = \"x\"".into()]);
        assert!(
            o.contains("user = \"ana:p\\\"w\"\n") && o.contains("ssl-reqd\n") && o.ends_with("url = \"x\"\n"),
            "{o}"
        );
        assert!(!Ftp::new("nas.local", 2121, "", "", "", false).options(&[]).contains("ssl-reqd"));
    }

    #[test]
    fn a_program_that_is_not_there_is_said_plainly() {
        let mut s = Sftp::new("h", 22, "u", "", None);
        s.program = PathBuf::from("no-such-sftp-program-here");
        match s.list() {
            Err(PlaceError::Other(m)) => assert!(m.contains("could not be started"), "{m}"),
            other => panic!("{other:?}"),
        }
    }
}
