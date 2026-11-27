//! A WebDAV place: Nextcloud, ownCloud, most NAS boxes, any web server with DAV switched on.

use crate::http::{decode, elements, encode_path, expect, send, text};
use crate::place::{safe_path, Entry, Place, PlaceError};
use base64::Engine as _;

pub struct WebDav {
    /// The folder's URL, ending in `/`.
    base: String,
    auth: Option<String>,
}

const PROPFIND: &str = r#"<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getetag/><d:getcontentlength/><d:getlastmodified/></d:prop></d:propfind>"#;

impl WebDav {
    /// `url` is the folder to sync with. `user` empty: no sign-in is sent.
    pub fn new(url: &str, user: &str, password: &str) -> WebDav {
        let base = if url.ends_with('/') { url.to_string() } else { format!("{url}/") };
        let auth = (!user.is_empty()).then(|| {
            format!(
                "Basic {}",
                base64::engine::general_purpose::STANDARD.encode(format!("{user}:{password}"))
            )
        });
        WebDav { base, auth }
    }

    fn headers<'a>(&'a self, more: &[(&'a str, &'a str)]) -> Vec<(&'a str, &'a str)> {
        let mut h: Vec<(&str, &str)> = more.to_vec();
        if let Some(a) = &self.auth {
            h.push(("Authorization", a.as_str()));
        }
        h
    }

    fn url(&self, path: &str) -> String {
        format!("{}{}", self.base, encode_path(path))
    }

    /// The path part of the base URL, decoded: what every `href` of a listing starts with.
    fn base_path(&self) -> String {
        let after_scheme = self.base.split_once("://").map_or(self.base.as_str(), |(_, r)| r);
        let path = after_scheme.find('/').and_then(|i| after_scheme.get(i..)).unwrap_or("/");
        decode(path).unwrap_or_else(|| path.to_string())
    }

    /// One folder's own files, and the folders in it (relative paths, no trailing `/`).
    fn folder(&self, dir: &str) -> Result<(Vec<Entry>, Vec<String>), PlaceError> {
        let url = if dir.is_empty() { self.base.clone() } else { format!("{}/", self.url(dir)) };
        let answer = send(
            "PROPFIND",
            &url,
            &self.headers(&[("Depth", "1"), ("Content-Type", "application/xml")]),
            Some(PROPFIND.as_bytes()),
        )?;
        let answer = expect(answer, &[207, 200], "listing the folder")?;
        let xml = String::from_utf8_lossy(&answer.body);
        let root = self.base_path();
        let (mut files, mut dirs) = (Vec::new(), Vec::new());
        for item in elements(&xml, "response") {
            let Some(href) = text(item, "href") else { continue };
            // An href is a path or a whole URL; either way its path is what counts.
            let href_path = href
                .split_once("://")
                .map_or(href.as_str(), |(_, r)| r.find('/').and_then(|i| r.get(i..)).unwrap_or("/"));
            let Some(full) = decode(href_path) else { continue };
            let Some(rel) = full.strip_prefix(root.as_str()) else { continue };
            let is_dir = !elements(item, "collection").is_empty();
            let rel = rel.trim_end_matches('/');
            if rel.is_empty() || rel == dir || !safe_path(rel) {
                continue;
            }
            if is_dir {
                dirs.push(rel.to_string());
                continue;
            }
            let size = text(item, "getcontentlength").and_then(|s| s.parse().ok()).unwrap_or(0);
            files.push(Entry {
                path: rel.to_string(),
                size,
                tag: tag_of(text(item, "getetag"), text(item, "getlastmodified"), size),
            });
        }
        Ok((files, dirs))
    }
}

/// An ETag where the server gives one; else when it was changed and how long it is.
fn tag_of(etag: Option<String>, modified: Option<String>, size: u64) -> String {
    match etag.filter(|e| !e.is_empty()) {
        Some(e) => e,
        None => format!("{}-{size}", modified.unwrap_or_default()),
    }
}

impl Place for WebDav {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        // Folder by folder: many servers refuse a listing of everything at once.
        let mut out = Vec::new();
        let mut todo = vec![String::new()];
        let mut seen = 0usize;
        while let Some(dir) = todo.pop() {
            seen += 1;
            if seen > 20_000 {
                return Err(PlaceError::Other("the place has more than 20 000 folders".into()));
            }
            let (files, dirs) = self.folder(&dir)?;
            out.extend(files);
            todo.extend(dirs);
        }
        Ok(out)
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        let answer = send("GET", &self.url(path), &self.headers(&[]), None)?;
        Ok(expect(answer, &[200], path)?.body)
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        let url = self.url(path);
        let mut answer =
            send("PUT", &url, &self.headers(&[("Content-Type", "application/octet-stream")]), Some(data))?;
        // No folder to put it in yet: make the folders above it, outermost first.
        if matches!(answer.status, 403 | 404 | 409) {
            let parts: Vec<&str> = path.split('/').collect();
            for depth in 1..parts.len() {
                let dir = parts.get(..depth).map(|p| p.join("/")).unwrap_or_default();
                let made = send("MKCOL", &format!("{}/", self.url(&dir)), &self.headers(&[]), None)?;
                // 405: it is there already.
                expect(made, &[201, 200, 204, 405, 301], &format!("making the folder {dir}"))?;
            }
            answer = send(
                "PUT",
                &url,
                &self.headers(&[("Content-Type", "application/octet-stream")]),
                Some(data),
            )?;
        }
        let answer = expect(answer, &[200, 201, 204], path)?;
        // What it is now: the PUT's own ETag where the server sends one, else asked for.
        if let Some(etag) = answer.header("etag").filter(|e| !e.is_empty()) {
            return Ok(Entry { path: path.to_string(), size: data.len() as u64, tag: etag.to_string() });
        }
        let head = send(
            "PROPFIND",
            &url,
            &self.headers(&[("Depth", "0"), ("Content-Type", "application/xml")]),
            Some(PROPFIND.as_bytes()),
        )?;
        let head = expect(head, &[207, 200], path)?;
        let xml = String::from_utf8_lossy(&head.body);
        Ok(Entry {
            path: path.to_string(),
            size: data.len() as u64,
            tag: tag_of(text(&xml, "getetag"), text(&xml, "getlastmodified"), data.len() as u64),
        })
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        let answer = send("DELETE", &self.url(path), &self.headers(&[]), None)?;
        expect(answer, &[200, 202, 204, 404], path).map(|_| ())
    }
}
