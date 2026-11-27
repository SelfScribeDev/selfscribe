//! What a place is, as it is written down (D181): its kind and where it is. What must stay
//! secret (a password, a secret key, a passphrase) is never part of it; the app keeps those
//! in the system's keychain and hands them over when the place is opened.

use crate::drive::Drive;
use crate::git::Git;
use crate::place::{Folder, Place, PlaceError};
use crate::s3::S3;
use crate::sealed::{Sealed, ROUNDS};
use crate::shell::{Ftp, Sftp};
use crate::webdav::WebDav;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

/// Where a place is. Every field is safe to keep in a file beside the documents.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Where {
    /// Another folder: a second disk, a network share, a folder another program syncs.
    Folder { path: String },
    /// WebDAV: Nextcloud, ownCloud, a NAS. `secret`: the password.
    Webdav {
        url: String,
        #[serde(default)]
        user: String,
    },
    /// S3-compatible storage. `secret`: the secret access key.
    S3 {
        endpoint: String,
        #[serde(default)]
        region: String,
        bucket: String,
        #[serde(default)]
        prefix: String,
        key: String,
    },
    /// A server reached over SSH, with a key. No secret.
    Sftp {
        host: String,
        #[serde(default)]
        port: u16,
        #[serde(default)]
        user: String,
        #[serde(default)]
        path: String,
        #[serde(default)]
        key_file: String,
    },
    /// FTP, encrypted unless `plain`. `secret`: the password.
    Ftp {
        host: String,
        #[serde(default)]
        port: u16,
        #[serde(default)]
        user: String,
        #[serde(default)]
        path: String,
        #[serde(default)]
        plain: bool,
    },
    /// A folder of Google Drive. `secret`: the refresh token the sign-in gave.
    Drive {
        folder: String,
        client_id: String,
        #[serde(default)]
        client_secret: String,
    },
    /// A git repository (D252): GitHub, GitLab, any remote. No secret: git signs in as it
    /// does on this computer. `branch` empty: the remote's own default.
    Git {
        url: String,
        #[serde(default)]
        branch: String,
    },
}

/// One place of a folder, as its `.selfscribe/sync/places.json` lists it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Setup {
    /// Letters, digits and `-`: the name of its record's folder and of its keychain entries.
    pub id: String,
    /// What a person calls it.
    pub name: String,
    #[serde(flatten)]
    pub at: Where,
    /// Everything is encrypted before it leaves this computer (a passphrase is asked for).
    #[serde(default)]
    pub sealed: bool,
    /// Synced by the app itself: every so many minutes, and shortly after a save. 0: only
    /// when a person asks.
    #[serde(default, skip_serializing_if = "is_zero")]
    pub auto: u32,
}

#[allow(clippy::trivially_copy_pass_by_ref)]
fn is_zero(n: &u32) -> bool {
    *n == 0
}

impl Where {
    /// What a person reads for it: its kind and where, with no secret in it.
    pub fn label(&self) -> String {
        match self {
            Where::Folder { path } => format!("Folder {path}"),
            Where::Webdav { url, .. } => format!("WebDAV {url}"),
            Where::S3 { endpoint, bucket, prefix, .. } => format!(
                "S3 {bucket}{}{} at {endpoint}",
                if prefix.is_empty() { "" } else { "/" },
                prefix.trim_matches('/')
            ),
            Where::Sftp { host, user, path, .. } => format!(
                "SFTP {}{host}:{path}",
                if user.is_empty() { String::new() } else { format!("{user}@") }
            ),
            Where::Ftp { host, path, plain, .. } => format!(
                "{} {host}/{}",
                if *plain { "FTP (not encrypted)" } else { "FTPS" },
                path.trim_matches('/')
            ),
            Where::Drive { folder, .. } => format!("Google Drive folder {folder}"),
            Where::Git { url, branch } => format!(
                "Git {url}{}",
                if branch.is_empty() { String::new() } else { format!(", branch {branch}") }
            ),
        }
    }

    /// Why the place cannot be used as written, or `None`.
    pub fn problem(&self) -> Option<String> {
        let web = |url: &str| -> Option<String> {
            let rest = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://"))?;
            (!rest.is_empty() && !rest.starts_with('/')).then(|| rest.to_string())
        };
        match self {
            Where::Folder { path } if path.trim().is_empty() => Some("Choose the folder.".into()),
            Where::Webdav { url, .. } if web(url).is_none() => {
                Some("The address starts with https:// (or http:// on your own network).".into())
            }
            Where::S3 { endpoint, bucket, key, .. } => {
                if web(endpoint).is_none() {
                    Some("The endpoint starts with https://.".into())
                } else if bucket.trim().is_empty() || key.trim().is_empty() {
                    Some("The bucket and the access key are needed.".into())
                } else {
                    None
                }
            }
            Where::Sftp { host, .. } | Where::Ftp { host, .. }
                if host.trim().is_empty() || host.contains(['/', ' ', '@']) =>
            {
                Some("The server's name, such as files.example.org, with nothing before or after it.".into())
            }
            Where::Drive { folder, client_id, .. }
                if folder.trim().is_empty() || client_id.trim().is_empty() =>
            {
                Some("The folder's id and the client id are needed.".into())
            }
            Where::Git { url, branch } => git_problem(url, branch),
            _ => None,
        }
    }

    /// Opens the place. `secret` is what its kind needs (see each kind); `passphrase` seals it.
    /// A git place keeps its repository in the system's temporary folder; the app gives it a
    /// folder of its own data with `open_in`.
    pub fn open(&self, secret: &str, passphrase: Option<&str>) -> Result<Box<dyn Place>, PlaceError> {
        self.open_in(secret, passphrase, &std::env::temp_dir().join("selfscribe-sync"))
    }

    /// As `open`, with `work`: a folder of the app's own for this place (its git repository).
    pub fn open_in(
        &self,
        secret: &str,
        passphrase: Option<&str>,
        work: &Path,
    ) -> Result<Box<dyn Place>, PlaceError> {
        if let Some(why) = self.problem() {
            return Err(PlaceError::Other(why));
        }
        if matches!(self, Where::Git { .. }) && passphrase.is_some() {
            return Err(PlaceError::Other("A git place cannot be sealed: its history would be of files no one can read. Add it again without sealing it.".into()));
        }
        let place: Box<dyn Place> = match self {
            Where::Folder { path } => Box::new(Folder::new(PathBuf::from(path))),
            Where::Webdav { url, user } => Box::new(WebDav::new(url, user, secret)),
            Where::S3 { endpoint, region, bucket, prefix, key } => {
                Box::new(S3::new(endpoint, region, bucket, prefix, key, secret))
            }
            Where::Sftp { host, port, user, path, key_file } => Box::new(Sftp::new(
                host,
                *port,
                user,
                path,
                (!key_file.is_empty()).then(|| PathBuf::from(key_file)),
            )),
            Where::Ftp { host, port, user, path, plain } => {
                Box::new(Ftp::new(host, *port, user, secret, path, !plain))
            }
            Where::Drive { folder, client_id, client_secret } => {
                Box::new(Drive::new(folder, client_id, client_secret, secret))
            }
            Where::Git { url, branch } => Box::new(Git::new(url, branch, work)),
        };
        match passphrase {
            Some(p) => Ok(Box::new(Sealed::open(place, p, ROUNDS)?)),
            None => Ok(place),
        }
    }
}

/// Why a git place's address or branch cannot be used, or `None`. An address names a server
/// (`https://`, `http://`, `ssh://`, `git://`, `git@host:path`) or a folder (a share, a disk);
/// never one of git's transports that run a program, and never something git would take
/// for one of its own options.
fn git_problem(url: &str, branch: &str) -> Option<String> {
    let url = url.trim();
    if url.is_empty() {
        return Some("The repository's address is needed, such as https://github.com/ana/notes.git or git@github.com:ana/notes.git.".into());
    }
    let low = url.to_lowercase();
    // `transport::address` asks git for a helper program by name (`ext::`, `fd::` and others).
    if url.starts_with('-') || url.chars().any(char::is_control) || low.contains("::") {
        return Some(
            "That is not the address of a repository: it starts with https://, ssh://, git@ or a folder."
                .into(),
        );
    }
    let b = branch.trim();
    let bad_branch = b.starts_with(['-', '/', '.'])
        || b.ends_with(['/', '.'])
        || b.to_ascii_lowercase().ends_with(".lock")
        || b.contains("..")
        || b.contains("//")
        || b.contains("@{")
        || b.chars().any(|c| {
            c.is_control() || c.is_whitespace() || matches!(c, '~' | '^' | ':' | '?' | '*' | '[' | '\\')
        });
    if !b.is_empty() && bad_branch {
        return Some("The branch's name is letters, digits, - _ . and /, such as main or notes/sync.".into());
    }
    None
}

/// True for an id that is safe as a folder's name and a keychain entry's.
pub fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 40
        && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        && !id.starts_with('-')
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn a_place_is_written_down_without_its_secret() {
        let s = Setup {
            id: "nas".into(),
            name: "The NAS".into(),
            at: Where::Webdav { url: "https://nas.local/dav/notes".into(), user: "ana".into() },
            sealed: true,
            auto: 0,
        };
        let text = serde_json::to_string(&s).unwrap();
        assert_eq!(
            text,
            r#"{"id":"nas","name":"The NAS","kind":"webdav","url":"https://nas.local/dav/notes","user":"ana","sealed":true}"#
        );
        assert_eq!(serde_json::from_str::<Setup>(&text).unwrap(), s);
        // What was not written takes its usual value.
        let short: Setup =
            serde_json::from_str(r#"{"id":"vps","name":"VPS","kind":"sftp","host":"vps.example"}"#).unwrap();
        assert_eq!(
            short.at,
            Where::Sftp {
                host: "vps.example".into(),
                port: 0,
                user: String::new(),
                path: String::new(),
                key_file: String::new()
            }
        );
        assert!(!short.sealed);
        assert_eq!(short.auto, 0);
        // A place that syncs by itself says how often.
        let auto = Setup { auto: 15, ..s };
        assert!(serde_json::to_string(&auto).unwrap().ends_with(r#""sealed":true,"auto":15}"#));
        assert_eq!(serde_json::from_str::<Setup>(&serde_json::to_string(&auto).unwrap()).unwrap().auto, 15);
    }

    #[test]
    fn what_cannot_work_is_said_before_it_is_tried() {
        assert!(Where::Webdav { url: "nas.local/dav".into(), user: String::new() }.problem().is_some());
        assert!(Where::S3 {
            endpoint: "https://x".into(),
            region: String::new(),
            bucket: String::new(),
            prefix: String::new(),
            key: "k".into()
        }
        .problem()
        .is_some());
        assert!(Where::Sftp {
            host: "ana@vps".into(),
            port: 0,
            user: String::new(),
            path: String::new(),
            key_file: String::new()
        }
        .problem()
        .is_some());
        assert!(Where::Ftp {
            host: "ftp.example.org".into(),
            port: 0,
            user: "a".into(),
            path: "/x".into(),
            plain: false
        }
        .problem()
        .is_none());
        assert_eq!(
            Where::Ftp { host: "nas".into(), port: 0, user: String::new(), path: "/x/".into(), plain: true }
                .label(),
            "FTP (not encrypted) nas/x"
        );
        assert!(valid_id("my-nas-2") && !valid_id("My NAS") && !valid_id("../x") && !valid_id(""));
    }

    #[test]
    fn a_git_place_is_its_address_and_its_branch_and_is_never_sealed() {
        let s: Setup = serde_json::from_str(
            r#"{"id":"gh","name":"GitHub","kind":"git","url":"git@github.com:ana/notes.git"}"#,
        )
        .unwrap();
        assert_eq!(s.at, Where::Git { url: "git@github.com:ana/notes.git".into(), branch: String::new() });
        assert_eq!(s.at.label(), "Git git@github.com:ana/notes.git");
        assert_eq!(
            Where::Git { url: "https://gitlab.com/a/b.git".into(), branch: "notes/sync".into() }.label(),
            "Git https://gitlab.com/a/b.git, branch notes/sync"
        );
        for ok in [
            "https://github.com/ana/notes.git",
            "ssh://git@host:2222/srv/notes.git",
            "git@github.com:ana/notes.git",
            "D:/Shared/notes.git",
            "//nas/share/notes.git",
        ] {
            assert_eq!(Where::Git { url: ok.into(), branch: "main".into() }.problem(), None, "{ok}");
        }
        for bad in ["", "  ", "-uhack", "ext::sh -c touch% /tmp/x", "fd::17", "https://x\ny"] {
            assert!(Where::Git { url: bad.into(), branch: String::new() }.problem().is_some(), "{bad:?}");
        }
        for bad in ["-x", "a..b", "a b", "x.lock", "a:b", "/main", "main/", "a@{1}"] {
            assert!(
                Where::Git { url: "https://x/y.git".into(), branch: bad.into() }.problem().is_some(),
                "{bad:?}"
            );
        }
        assert!(
            matches!(Where::Git { url: "https://x/y.git".into(), branch: String::new() }.open("", Some("a passphrase")), Err(PlaceError::Other(m)) if m.starts_with("A git place cannot be sealed"))
        );
    }
}
