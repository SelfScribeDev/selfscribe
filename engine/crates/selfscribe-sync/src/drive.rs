//! A folder of Google Drive, through Drive's own API (v3). The app signs the person in once
//! (in the browser) and keeps the refresh token that gives; this place trades it for a
//! short-lived access token whenever it needs one.
//!
//! Drive names files by id, and lets two files of a folder have one name. A listing maps
//! paths to ids; of two files with one name the first is the file, the others are left alone.
//! Google's own documents (Docs, Sheets) have no content to copy and are left out. A file
//! removed here goes to Drive's trash.

use crate::http::{encode, expect, send, Answer};
use crate::place::{safe_path, Entry, Place, PlaceError};
use serde_json::Value;
use std::collections::HashMap;
use std::time::{Duration, Instant};

const FOLDER: &str = "application/vnd.google-apps.folder";

pub struct Drive {
    /// The id of the folder to sync with (the last part of its address in the browser).
    root: String,
    client_id: String,
    client_secret: String,
    refresh: String,
    /// Where the API and the token exchange are (another address in tests).
    pub api: String,
    pub token_url: String,
    token: Option<(String, Instant)>,
    /// Path to id, for files and (with a `/` at the end) for folders.
    ids: HashMap<String, String>,
    listed: bool,
}

impl Drive {
    pub fn new(root: &str, client_id: &str, client_secret: &str, refresh: &str) -> Drive {
        Drive {
            root: root.to_string(),
            client_id: client_id.to_string(),
            client_secret: client_secret.to_string(),
            refresh: refresh.to_string(),
            api: "https://www.googleapis.com".into(),
            token_url: "https://oauth2.googleapis.com/token".into(),
            token: None,
            ids: HashMap::new(),
            listed: false,
        }
    }

    fn bearer(&mut self) -> Result<String, PlaceError> {
        if let Some((t, until)) = &self.token {
            if Instant::now() < *until {
                return Ok(format!("Bearer {t}"));
            }
        }
        if self.refresh.is_empty() {
            return Err(PlaceError::Auth("not signed in to Google".into()));
        }
        let form = format!(
            "client_id={}&client_secret={}&refresh_token={}&grant_type=refresh_token",
            encode(&self.client_id),
            encode(&self.client_secret),
            encode(&self.refresh)
        );
        let answer = send(
            "POST",
            &self.token_url,
            &[("Content-Type", "application/x-www-form-urlencoded")],
            Some(form.as_bytes()),
        )?;
        // Google answers 400 to a refresh token it no longer takes: that is a sign-in to redo.
        if answer.status == 400 {
            return Err(PlaceError::Auth("Google no longer takes this sign-in: sign in again".into()));
        }
        let answer = expect(answer, &[200], "signing in to Google")?;
        let json: Value = serde_json::from_slice(&answer.body)
            .map_err(|e| PlaceError::Other(format!("Google's sign-in answer does not read: {e}")))?;
        let token = json
            .get("access_token")
            .and_then(Value::as_str)
            .ok_or_else(|| PlaceError::Auth("Google gave no access".into()))?
            .to_string();
        let lasts = json.get("expires_in").and_then(Value::as_u64).unwrap_or(3600);
        // A minute early, so a token is never used in its last seconds.
        self.token = Some((token.clone(), Instant::now() + Duration::from_secs(lasts.saturating_sub(60))));
        Ok(format!("Bearer {token}"))
    }

    fn ask(
        &mut self,
        method: &str,
        url: &str,
        content_type: Option<&str>,
        body: Option<&[u8]>,
    ) -> Result<Answer, PlaceError> {
        let bearer = self.bearer()?;
        let mut headers = vec![("Authorization", bearer.as_str())];
        if let Some(t) = content_type {
            headers.push(("Content-Type", t));
        }
        let answer = send(method, url, &headers, body)?;
        // An access token Google took back before its time: one more with a new one.
        if answer.status == 401 {
            self.token = None;
            let bearer = self.bearer()?;
            let mut headers = vec![("Authorization", bearer.as_str())];
            if let Some(t) = content_type {
                headers.push(("Content-Type", t));
            }
            return send(method, url, &headers, body);
        }
        Ok(answer)
    }

    fn json(answer: &Answer) -> Result<Value, PlaceError> {
        serde_json::from_slice(&answer.body)
            .map_err(|e| PlaceError::Other(format!("Drive's answer does not read: {e}")))
    }

    fn ensure_listed(&mut self) -> Result<(), PlaceError> {
        if !self.listed {
            self.list()?;
        }
        Ok(())
    }

    /// The id of the folder `dir` (a relative path, empty for the root), made if it is not there.
    fn folder_id(&mut self, dir: &str) -> Result<String, PlaceError> {
        if dir.is_empty() {
            return Ok(self.root.clone());
        }
        if let Some(id) = self.ids.get(&format!("{dir}/")) {
            return Ok(id.clone());
        }
        let (above, name) = dir.rsplit_once('/').map_or(("", dir), |(a, n)| (a, n));
        let parent = self.folder_id(above)?;
        let body = serde_json::json!({ "name": name, "mimeType": FOLDER, "parents": [parent] }).to_string();
        let url = format!("{}/drive/v3/files?fields=id", self.api);
        let answer = expect(
            self.ask("POST", &url, Some("application/json"), Some(body.as_bytes()))?,
            &[200, 201],
            &format!("making the folder {dir}"),
        )?;
        let id = Self::json(&answer)?
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| PlaceError::Other("Drive made a folder and gave no id".into()))?
            .to_string();
        self.ids.insert(format!("{dir}/"), id.clone());
        Ok(id)
    }
}

/// What Drive says a file is: its checksum where it has one, else when it was changed.
fn tag_of(file: &Value) -> String {
    file.get("md5Checksum")
        .and_then(Value::as_str)
        .or_else(|| file.get("modifiedTime").and_then(Value::as_str))
        .unwrap_or("")
        .to_string()
}

impl Place for Drive {
    fn list(&mut self) -> Result<Vec<Entry>, PlaceError> {
        let mut out = Vec::new();
        let mut ids = HashMap::new();
        let mut todo = vec![(String::new(), self.root.clone())];
        let mut seen = 0usize;
        while let Some((dir, id)) = todo.pop() {
            seen += 1;
            if seen > 20_000 {
                return Err(PlaceError::Other("the Drive folder has more than 20 000 folders".into()));
            }
            let mut page: Option<String> = None;
            loop {
                let q = format!(
                    "'{}' in parents and trashed = false",
                    id.replace('\\', "\\\\").replace('\'', "\\'")
                );
                let mut url = format!(
                    "{}/drive/v3/files?q={}&fields={}&pageSize=1000",
                    self.api,
                    encode(&q),
                    encode("nextPageToken,files(id,name,mimeType,md5Checksum,size,modifiedTime)")
                );
                if let Some(p) = &page {
                    url.push_str("&pageToken=");
                    url.push_str(&encode(p));
                }
                let answer = expect(self.ask("GET", &url, None, None)?, &[200], "listing the Drive folder")?;
                let json = Self::json(&answer)?;
                for file in json.get("files").and_then(Value::as_array).map_or(&[][..], Vec::as_slice) {
                    let (Some(name), Some(fid)) =
                        (file.get("name").and_then(Value::as_str), file.get("id").and_then(Value::as_str))
                    else {
                        continue;
                    };
                    let path = if dir.is_empty() { name.to_string() } else { format!("{dir}/{name}") };
                    if !safe_path(&path) {
                        continue;
                    }
                    let kind = file.get("mimeType").and_then(Value::as_str).unwrap_or("");
                    if kind == FOLDER {
                        // Of two folders with one name, the first is the folder.
                        if let std::collections::hash_map::Entry::Vacant(e) = ids.entry(format!("{path}/")) {
                            e.insert(fid.to_string());
                            todo.push((path, fid.to_string()));
                        }
                    } else if !kind.starts_with("application/vnd.google-apps.") && !ids.contains_key(&path) {
                        ids.insert(path.clone(), fid.to_string());
                        let size = file
                            .get("size")
                            .and_then(Value::as_str)
                            .and_then(|s| s.parse().ok())
                            .unwrap_or(0);
                        out.push(Entry { path, size, tag: tag_of(file) });
                    }
                }
                page = json.get("nextPageToken").and_then(Value::as_str).map(str::to_string);
                if page.is_none() {
                    break;
                }
            }
        }
        self.ids = ids;
        self.listed = true;
        Ok(out)
    }

    fn read(&mut self, path: &str) -> Result<Vec<u8>, PlaceError> {
        self.ensure_listed()?;
        let id = self.ids.get(path).cloned().ok_or_else(|| PlaceError::NotFound(path.to_string()))?;
        let url = format!("{}/drive/v3/files/{}?alt=media", self.api, encode(&id));
        Ok(expect(self.ask("GET", &url, None, None)?, &[200], path)?.body)
    }

    fn write(&mut self, path: &str, data: &[u8]) -> Result<Entry, PlaceError> {
        self.ensure_listed()?;
        let fields = encode("id,md5Checksum,modifiedTime");
        let answer = if let Some(id) = self.ids.get(path).cloned() {
            let url = format!(
                "{}/upload/drive/v3/files/{}?uploadType=media&fields={fields}",
                self.api,
                encode(&id)
            );
            self.ask("PATCH", &url, Some("application/octet-stream"), Some(data))?
        } else {
            let (dir, name) = path.rsplit_once('/').map_or(("", path), |(d, n)| (d, n));
            let parent = self.folder_id(dir)?;
            // The file's name and folder, then its content, as one request.
            let boundary = "selfscribe-sync-part-7f3a9c";
            let meta = serde_json::json!({ "name": name, "parents": [parent] }).to_string();
            let mut body = format!("--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n").into_bytes();
            body.extend_from_slice(data);
            body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());
            let url = format!("{}/upload/drive/v3/files?uploadType=multipart&fields={fields}", self.api);
            self.ask("POST", &url, Some(&format!("multipart/related; boundary={boundary}")), Some(&body))?
        };
        let answer = expect(answer, &[200, 201], path)?;
        let json = Self::json(&answer)?;
        if let Some(id) = json.get("id").and_then(Value::as_str) {
            self.ids.insert(path.to_string(), id.to_string());
        }
        Ok(Entry { path: path.to_string(), size: data.len() as u64, tag: tag_of(&json) })
    }

    fn remove(&mut self, path: &str) -> Result<(), PlaceError> {
        self.ensure_listed()?;
        let Some(id) = self.ids.remove(path) else { return Ok(()) };
        // To Drive's trash: a removal that was a mistake can be taken back there.
        let url = format!("{}/drive/v3/files/{}", self.api, encode(&id));
        expect(
            self.ask("PATCH", &url, Some("application/json"), Some(br#"{"trashed":true}"#))?,
            &[200, 204, 404],
            path,
        )
        .map(|_| ())
    }
}
