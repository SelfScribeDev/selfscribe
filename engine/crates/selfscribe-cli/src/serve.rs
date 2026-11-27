//! `self serve --stdio`: newline-delimited JSON over stdin/stdout.
//!
//! Request (one line): `{"id", "method": "parse"|"render", "params": {"source", "path"?,
//! "options"?}}`. Response (one line): `{"id","result"}` or `{"id","error":{"code","message"}}`.
//! `parse` returns the D52 AST JSON; `render` returns `{html, css, blocks, diagnostics}`.
//! Malformed lines get an error response (id `null` when it cannot be read) and the server
//! keeps serving. Blank lines are ignored. EOF ends the server with status 0.
//!
//! `path` is the document's key under the server's project root (default `document.self`);
//! imports resolve from disk under that root. `options` may set `forms`, `unsafe_html`,
//! `allow_re` (booleans), `vars` (object of strings) and `plugins` (array of names).

use std::io::{BufRead as _, Write as _};
use std::path::Path;

use selfscribe_core::Registry;

use crate::args::{self, Opt};
use crate::error::{CliError, EXIT_OK};
use crate::json_in::{self, Value};
use crate::output;
use crate::project::{self, DiskResolver, Host};

const OPTS: &[Opt] = &[Opt::flag("stdio"), Opt::value("root"), Opt::value("library")];

/// JSON-RPC style error codes.
const PARSE_ERROR: i32 = -32700;
const INVALID_REQUEST: i32 = -32600;
const METHOD_NOT_FOUND: i32 = -32601;
const INVALID_PARAMS: i32 = -32602;

/// `self serve`.
pub fn run(argv: &[String]) -> Result<i32, CliError> {
    let p = args::parse(argv, OPTS)?;
    if p.has("help") {
        output::write_stdout(crate::help::SERVE)?;
        return Ok(EXIT_OK);
    }
    if !p.has("stdio") {
        return Err(CliError::Usage("serve needs --stdio (the only transport)".into()));
    }
    if let Some(extra) = p.positionals.first() {
        return Err(CliError::Usage(format!("unexpected argument '{extra}'")));
    }
    project::set_library(p.value("library"));
    let root = project::server_root(p.value("root"))?;
    let registry = selfscribe_plugins::builtins();
    let stdin = std::io::stdin();
    let mut input = stdin.lock();
    let mut line = Vec::new();
    loop {
        line.clear();
        let n = input
            .read_until(b'\n', &mut line)
            .map_err(|e| CliError::Io(format!("cannot read stdin: {e}")))?;
        if n == 0 {
            return Ok(EXIT_OK);
        }
        let response = match std::str::from_utf8(&line) {
            Ok(text) if text.trim().is_empty() => continue,
            Ok(text) => handle(text, &root, &registry),
            Err(_) => error_response(&Value::Null, PARSE_ERROR, "request is not valid UTF-8"),
        };
        let mut out = std::io::stdout().lock();
        let written =
            out.write_all(response.as_bytes()).and_then(|()| out.write_all(b"\n")).and_then(|()| out.flush());
        if written.is_err() {
            // The client went away; nothing left to serve.
            return Ok(EXIT_OK);
        }
    }
}

/// Answers one request line.
pub fn handle(line: &str, root: &Path, registry: &Registry) -> String {
    let req = match json_in::parse(line.trim()) {
        Ok(v) => v,
        Err(e) => return error_response(&Value::Null, PARSE_ERROR, &format!("invalid JSON: {e}")),
    };
    if !matches!(req, Value::Obj(_)) {
        return error_response(&Value::Null, INVALID_REQUEST, "request must be an object");
    }
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    match answer(&req, root, registry) {
        Ok(result) => {
            let mut s = String::with_capacity(result.len() + 32);
            s.push_str("{\"id\":");
            id.write(&mut s);
            s.push_str(",\"result\":");
            s.push_str(&result);
            s.push('}');
            s
        }
        Err((code, message)) => error_response(&id, code, &message),
    }
}

fn error_response(id: &Value, code: i32, message: &str) -> String {
    let mut s = String::from("{\"id\":");
    id.write(&mut s);
    s.push_str(",\"error\":{\"code\":");
    s.push_str(&code.to_string());
    s.push_str(",\"message\":");
    selfscribe_core::json::push_str(&mut s, message);
    s.push_str("}}");
    s
}

type Failure = (i32, String);

fn invalid(message: &str) -> Failure {
    (INVALID_PARAMS, message.to_string())
}

fn answer(req: &Value, root: &Path, registry: &Registry) -> Result<String, Failure> {
    let method = req
        .get("method")
        .and_then(Value::as_str)
        .ok_or_else(|| (INVALID_REQUEST, "missing string 'method'".to_string()))?;
    if method != "parse" && method != "render" {
        return Err((METHOD_NOT_FOUND, format!("unknown method '{method}' (parse or render)")));
    }
    let Some(params @ Value::Obj(_)) = req.get("params") else {
        return Err(invalid("'params' must be an object"));
    };
    let source = params
        .get("source")
        .and_then(Value::as_str)
        .ok_or_else(|| invalid("'params.source' must be a string"))?;
    let path = match params.get("path") {
        None | Some(Value::Null) => "document.self",
        Some(Value::Str(p)) => p.as_str(),
        Some(_) => return Err(invalid("'params.path' must be a string")),
    };
    let key = path.trim_start_matches('/');
    if project::key_path(root, key).is_none() {
        return Err(invalid("'params.path' must be a relative path inside the project, without '..'"));
    }
    let host = match params.get("options") {
        None | Some(Value::Null) => Host::default(),
        Some(o @ Value::Obj(_)) => host_options(o)?,
        Some(_) => return Err(invalid("'params.options' must be an object")),
    };
    let resolver = DiskResolver::new(root);
    let options = project::options(root, key, &resolver, registry, &host);
    let doc = selfscribe_core::parse(source, &options);
    Ok(if method == "parse" {
        selfscribe_core::render_ast(&doc)
    } else {
        output::render_result_json(&selfscribe_core::render_html(&doc), &doc)
    })
}

fn host_options(o: &Value) -> Result<Host, Failure> {
    let flag = |name: &str| match o.get(name) {
        None | Some(Value::Null) => Ok(false),
        Some(Value::Bool(b)) => Ok(*b),
        Some(_) => Err(invalid(&format!("'options.{name}' must be a boolean"))),
    };
    let mut host = Host {
        forms: flag("forms")?,
        unsafe_html: flag("unsafe_html")?,
        allow_re: flag("allow_re")?,
        ..Host::default()
    };
    match o.get("vars") {
        None | Some(Value::Null) => {}
        Some(Value::Obj(members)) => {
            for (k, v) in members {
                let v = v.as_str().ok_or_else(|| invalid("'options.vars' values must be strings"))?;
                host.vars.push((k.clone(), v.to_string()));
            }
        }
        Some(_) => return Err(invalid("'options.vars' must be an object")),
    }
    match o.get("plugins") {
        None | Some(Value::Null) => {}
        Some(Value::Arr(items)) => {
            for item in items {
                let name = item.as_str().ok_or_else(|| invalid("'options.plugins' must be strings"))?;
                host.external_plugins.push(name.to_string());
            }
        }
        Some(_) => return Err(invalid("'options.plugins' must be an array")),
    }
    Ok(host)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ask(line: &str) -> String {
        handle(line, Path::new("."), &selfscribe_plugins::builtins())
    }

    #[test]
    fn requests_and_errors() {
        let r = ask(r#"{"id":1,"method":"render","params":{"source":"*a*"}}"#);
        assert!(
            r.starts_with(
                r#"{"id":1,"result":{"html":"<p><em>a</em></p>\n","css":"","blocks":[{"span":[0,3]"#
            ),
            "{r}"
        );
        let r = ask(r#"{"id":"x","method":"parse","params":{"source":"hi"}}"#);
        assert!(r.starts_with(r#"{"id":"x","result":{"nodes":[{"kind":"element","target":"p""#), "{r}");
        assert_eq!(
            ask("{nope"),
            r#"{"id":null,"error":{"code":-32700,"message":"invalid JSON: expected a string key at byte 1"}}"#
        );
        assert!(ask("[1]").contains("-32600"));
        assert!(ask(r#"{"id":2,"method":"x","params":{}}"#).starts_with(r#"{"id":2,"error":{"code":-32601"#));
        assert!(ask(r#"{"id":3,"method":"parse","params":{}}"#).contains("-32602"));
        assert!(
            ask(r#"{"id":4,"method":"parse","params":{"source":"x","path":"../a.self"}}"#).contains("-32602")
        );
        assert!(ask(r#"{"id":5,"method":"parse","params":{"source":"x","options":{"forms":1}}}"#)
            .contains("-32602"));
    }

    #[test]
    fn host_options_apply() {
        let src = r#"{"id":1,"method":"render","params":{"source":"~~~ selfscribe\ninline {_} -> var\n~~~\n{who}","options":{"vars":{"who":"Ada"}}}}"#;
        assert!(ask(src).contains(r#""html":"<p>Ada</p>\n""#), "{}", ask(src));
    }
}
