//! The plugin phase (D47) and the include host (D49, D66.4, D66.5).

use super::conditions;
use super::engine::{Engine, FileCtx};
use super::index::Index;
use super::parts;
use crate::ast::{ImportRecord, MadeBy, Node, NodeKind, ScopeId, TargetKind};
use crate::diag::{DiagSource, Severity};
use crate::limits::MAX_DEPTH;
use crate::options::Level;
use crate::options::ParseOptions;
use crate::paths::{self, ImportTarget};
use crate::plugin::{FileText, Peer, Plugin, PluginCtx, PluginHost, PluginOutput, Scratch};
use crate::rules::kernel;
use crate::span::Span;
use crate::templates;

/// What a running plugin may ask of the parser.
struct Host<'e, 'a, 'f, 's> {
    eng: &'e mut Engine<'a>,
    fx: &'f FileCtx<'s>,
    scope: ScopeId,
    depth: usize,
}

impl PluginHost for Host<'_, '_, '_, '_> {
    fn include(&mut self, path: &str, at: Span) -> Vec<Node> {
        self.eng.include(self.fx, path, at, self.scope, self.depth)
    }

    fn diagnostic(&mut self, severity: Severity, span: Span, message: String) {
        self.eng.diag(self.fx, severity, span, message);
    }

    fn peers(&self, target: &str) -> Vec<Peer> {
        self.eng.peers.iter().filter(|p| p.target == target).cloned().collect()
    }

    fn read_file(&mut self, path: &str) -> Option<FileText> {
        self.eng.read_file(self.fx, path)
    }

    fn diagnostic_in(&mut self, key: &str, text: &str, severity: Severity, span: Span, message: String) {
        let d = DiagSource::new(text, Some(key.to_string())).make(severity, span, message);
        self.eng.diags.push(d);
    }

    fn first_time(&mut self, key: &str) -> bool {
        if self.eng.seen.iter().any(|k| k == key) {
            return false;
        }
        self.eng.seen.push(key.to_string());
        true
    }

    fn tasks(&self, at: Span) -> (usize, usize) {
        section_tasks(&self.eng.tasks, &self.eng.heads, at.start)
    }

    fn define_term(&mut self, term: &str, title: &str) -> bool {
        if self.eng.terms.iter().any(|(t, _)| t == term) {
            return false;
        }
        self.eng.terms.push((term.to_string(), title.to_string()));
        true
    }

    fn scratch(&mut self) -> Option<&mut Scratch> {
        Some(&mut self.eng.plugin_scratch)
    }
}

/// `(done, total)` of the task controls in the section around byte `at` (D91).
fn section_tasks(tasks: &[(usize, bool)], heads: &[(usize, u8)], at: usize) -> (usize, usize) {
    let before = heads.iter().rev().find(|(start, _)| *start <= at);
    let (lo, hi) = match before {
        None => (0, usize::MAX),
        Some(&(start, level)) => {
            let next = heads.iter().find(|(s, l)| *s > at && *l <= level).map_or(usize::MAX, |(s, _)| *s);
            (start, next)
        }
    };
    let mut done = 0;
    let mut total = 0;
    for &(start, checked) in tasks {
        if start >= lo && start < hi {
            total += 1;
            if checked {
                done += 1;
            }
        }
    }
    (done, total)
}

/// Elements whose text is never searched for glossary terms (D90).
const NO_TERMS: &[&str] = &["a", "abbr", "code", "pre", "kbd", "samp", "dt", "script", "style"];

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

/// Marks terms in the text under `nodes` (D90).
fn mark_in(eng: &Engine<'_>, src: &str, nodes: &mut [Node], terms: &[&(String, String)]) {
    for n in nodes.iter_mut() {
        if n.kind != NodeKind::Element || NO_TERMS.contains(&n.target.as_str()) {
            continue;
        }
        if n.rule.and_then(|id| eng.rule_by_id(id)).is_some_and(|r| r.modifiers.verbatim) {
            continue;
        }
        if !n.children.iter().any(|c| c.kind == NodeKind::Text) {
            mark_in(eng, src, &mut n.children, terms);
            continue;
        }
        let kids = std::mem::take(&mut n.children);
        let mut out = Vec::with_capacity(kids.len());
        for mut c in kids {
            if c.kind == NodeKind::Text {
                split_terms(src, c, terms, &mut out);
            } else {
                if c.kind == NodeKind::Element {
                    mark_in(eng, src, std::slice::from_mut(&mut c), terms);
                }
                out.push(c);
            }
        }
        n.children = out;
    }
}

/// Splits one text node at the terms it contains (the longest term wins at a position).
fn split_terms(src: &str, node: Node, terms: &[&(String, String)], out: &mut Vec<Node>) {
    let text = node.text.as_str();
    // Exact spans only when the text is its source unchanged.
    let exact = src.get(node.span.start..node.span.end) == Some(text);
    let base = node.span;
    let piece = |a: usize, b: usize| if exact { Span::new(base.start + a, base.start + b) } else { base };
    let mut found: Vec<(usize, usize, &str)> = Vec::new();
    let mut prev: Option<char> = None;
    let mut i = 0;
    while let Some(rest) = text.get(i..) {
        let Some(c) = rest.chars().next() else { break };
        if !prev.is_some_and(is_word) {
            let hit = terms.iter().find(|(t, _)| {
                rest.starts_with(t.as_str())
                    && !rest.get(t.len()..).and_then(|r| r.chars().next()).is_some_and(is_word)
            });
            if let Some((t, title)) = hit {
                found.push((i, i + t.len(), title.as_str()));
                prev = t.chars().last();
                i += t.len();
                continue;
            }
        }
        prev = Some(c);
        i += c.len_utf8();
    }
    if found.is_empty() {
        out.push(node);
        return;
    }
    let mut last = 0;
    for (a, b, title) in found {
        if a > last {
            out.push(Node::text(text.get(last..a).unwrap_or(""), piece(last, a)));
        }
        let mut abbr = Node::element("abbr", MadeBy::Other, piece(a, b));
        abbr.scope = node.scope;
        abbr.classes.push("self-term".to_string());
        abbr.attrs.push(("title".into(), title.into()));
        abbr.children.push(Node::text(text.get(a..b).unwrap_or(""), piece(a, b)));
        out.push(abbr);
        last = b;
    }
    if last < text.len() {
        out.push(Node::text(text.get(last..).unwrap_or(""), piece(last, text.len())));
    }
}

/// Every engine-half plugin node under `nodes`, in document order (D80).
fn collect_peers(nodes: &[Node], out: &mut Vec<Peer>) {
    for n in nodes {
        if n.kind != NodeKind::Element {
            continue;
        }
        if n.tkind == TargetKind::Plugin {
            // A rewritten block's text is not its source (D255): it is copied, never read by span.
            let rewritten = n.attr("data-self-rewrite").is_some();
            let content = match n.children.as_slice() {
                [only] if only.kind == NodeKind::Text && !rewritten => Some(only.span),
                _ => None,
            };
            // A single text child is read through `content`; other content is copied (D87).
            let text = if content.is_some() { String::new() } else { n.text_content() };
            out.push(Peer {
                target: n.target.to_string(),
                span: n.span,
                made_by: n.made_by,
                attrs: n.attrs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect(),
                content,
                text,
            });
        }
        collect_peers(&n.children, out);
    }
}

/// Sets every span in the subtree to `at` (D49: included nodes carry the
/// include line's span).
fn rewrite(node: &mut Node, at: Span) {
    node.span = at;
    for c in &mut node.children {
        rewrite(c, at);
    }
}

/// Gives nodes whose span lies outside `span` the original node's span.
fn adopt_span(node: &mut Node, span: Span) {
    if !span.contains(node.span) {
        node.span = span;
    }
    for c in &mut node.children {
        adopt_span(c, span);
    }
}

impl<'a> Engine<'a> {
    /// True if children of `n` are one level deeper (nest and block ancestors, D55).
    fn adds_depth(&self, n: &Node) -> bool {
        match n.made_by {
            MadeBy::Block => true,
            MadeBy::Line => n.rule.and_then(|id| self.table.get(id)).is_some_and(|r| r.modifiers.nest),
            _ => false,
        }
    }

    /// The registered engine-half plugin for `n`, if `n` is a plugin node.
    fn plugin_for(&self, n: &Node) -> Option<&'a dyn Plugin> {
        if n.kind != NodeKind::Element || n.tkind != TargetKind::Plugin {
            return None;
        }
        let options: &'a ParseOptions<'a> = self.options;
        options.plugins?.get(&n.target)
    }

    fn plugin_children(&mut self, fx: &FileCtx<'_>, n: &mut Node, depth: usize) {
        if n.kind == NodeKind::Element && !n.children.is_empty() {
            let d = if self.adds_depth(n) { depth + 1 } else { depth };
            let mut kids = std::mem::take(&mut n.children);
            self.run_plugins(fx, &mut kids, d);
            n.children = kids;
        }
    }

    /// Replaces every engine-half plugin node with the plugin's output, children first, in
    /// document order (D47). `depth` is the depth of `nodes`. Lists without plugin nodes are
    /// left in place.
    pub(crate) fn run_plugins(&mut self, fx: &FileCtx<'_>, nodes: &mut Vec<Node>, depth: usize) {
        let mut i = 0;
        while let Some(n) = nodes.get_mut(i) {
            self.plugin_children(fx, n, depth);
            if self.plugin_for(n).is_some() {
                let rest = nodes.split_off(i);
                for (k, mut n) in rest.into_iter().enumerate() {
                    if k > 0 {
                        self.plugin_children(fx, &mut n, depth);
                    }
                    match self.plugin_for(&n) {
                        Some(plugin) => self.apply(fx, plugin, n, depth, nodes),
                        None => nodes.push(n),
                    }
                }
                return;
            }
            i += 1;
        }
    }

    /// Runs the plugins of one file's nodes (the main document or an included file), with that
    /// file's plugin nodes available as peers (D80).
    pub(crate) fn run_file_plugins(&mut self, fx: &FileCtx<'_>, nodes: &mut Vec<Node>, depth: usize) {
        let mut peers = Vec::new();
        collect_peers(nodes, &mut peers);
        let mut tasks = Vec::new();
        let mut heads = Vec::new();
        if peers.iter().any(|p| p.target == "progress") {
            self.collect_tasks(nodes, &mut tasks, &mut heads);
        }
        let saved = std::mem::replace(&mut self.peers, peers);
        let saved_tasks = std::mem::replace(&mut self.tasks, tasks);
        let saved_heads = std::mem::replace(&mut self.heads, heads);
        self.run_plugins(fx, nodes, depth);
        self.peers = saved;
        self.tasks = saved_tasks;
        self.heads = saved_heads;
    }

    /// Task controls and `fold N` section headers under `nodes`, in document order (D91).
    fn collect_tasks(&self, nodes: &[Node], tasks: &mut Vec<(usize, bool)>, heads: &mut Vec<(usize, u8)>) {
        for n in nodes {
            if n.kind != NodeKind::Element {
                continue;
            }
            if n.made_by == MadeBy::Input {
                if n.attrs.iter().any(|(k, v)| k.as_str() == "type" && v.as_str() == "checkbox") {
                    let checked = n.attrs.iter().any(|(k, _)| k.as_str() == "checked");
                    tasks.push((n.span.start, checked));
                }
                continue;
            }
            let fold = n.rule.and_then(|id| self.table.get(id)).and_then(|r| r.modifiers.fold);
            if let Some(Some(level)) = fold {
                if !matches!(n.made_by, MadeBy::Inline | MadeBy::Word) {
                    heads.push((n.span.start, level));
                }
            }
            self.collect_tasks(&n.children, tasks, heads);
        }
    }

    /// Marks every use of a defined glossary term in the text (D90). Runs once, on the main
    /// document after its plugins (includes expanded).
    pub(crate) fn mark_terms(&self, src: &str, nodes: &mut [Node]) {
        if self.terms.is_empty() {
            return;
        }
        let mut terms: Vec<&(String, String)> = self.terms.iter().filter(|(t, _)| !t.is_empty()).collect();
        terms.sort_by_key(|t| std::cmp::Reverse(t.0.len()));
        mark_in(self, src, nodes, &terms);
    }

    /// Reads a data file for a plugin (D80): like `include` (D17, D49) without templates or
    /// library names; recorded in the imports.
    fn read_file(&mut self, fx: &FileCtx<'_>, path: &str) -> Option<FileText> {
        let written = path.trim();
        if written.is_empty() {
            return None;
        }
        let key = if written.contains("://") {
            if !self.options.allow_remote {
                return None;
            }
            written.to_string()
        } else if fx.key.starts_with(paths::LIBRARY_PREFIX) {
            return None;
        } else {
            paths::join(&fx.key, written)
        };
        let text = self.options.resolver.and_then(|r| r.resolve(&key));
        self.record_import(&key, text.is_some());
        text.map(|text| FileText { key, text })
    }

    /// Runs one plugin and appends its output to `out` (D46, D47).
    fn apply(&mut self, fx: &FileCtx<'_>, plugin: &dyn Plugin, n: Node, depth: usize, out: &mut Vec<Node>) {
        let options: &'a ParseOptions<'a> = self.options;
        let settings = self.settings;
        let rule = n.rule.and_then(|id| self.table.get(id));
        let output = {
            let mut host = Host { eng: self, fx, scope: n.scope, depth };
            let mut ctx = PluginCtx {
                source: fx.src,
                settings,
                vars: &options.vars,
                rule,
                made_by: n.made_by,
                host: &mut host,
            };
            plugin.render(&n, &mut ctx)
        };
        match output {
            PluginOutput::Nodes(v) => {
                for mut o in v {
                    adopt_span(&mut o, n.span);
                    if o.rule.is_none() && o.made_by == MadeBy::Other && o.kind != NodeKind::Text {
                        o.rule = n.rule;
                    }
                    out.push(o);
                }
            }
            PluginOutput::Raw(html) => {
                let mut r = Node::raw(html, n.span, n.rule);
                r.scope = n.scope;
                out.push(r);
            }
            PluginOutput::Text(text) => {
                if n.classes.is_empty() {
                    out.push(Node::text(text, n.span));
                } else {
                    let mut w = Node::element("span", MadeBy::Other, n.span);
                    w.rule = n.rule;
                    w.scope = n.scope;
                    w.children.push(Node::text(text, n.span));
                    w.classes = n.classes;
                    out.push(w);
                }
            }
            PluginOutput::Nothing => {}
        }
    }

    fn record_import(&mut self, key: &str, resolved: bool) {
        if !self.imports.iter().any(|r| r.key == key) {
            self.imports.push(ImportRecord { key: key.to_string(), level: Level::Import, resolved });
        }
    }

    /// Loads `path` like `use` (D17) and parses its body under `scope` (D49). Diagnostics
    /// for the include itself go to the including file at `at`; those raised inside the
    /// included body carry its key (D66.5). Every resulting node carries `at`.
    pub(crate) fn include(
        &mut self,
        fx: &FileCtx<'_>,
        path: &str,
        at: Span,
        scope: ScopeId,
        depth: usize,
    ) -> Vec<Node> {
        let written = path.trim();
        let unresolved = format!("cannot resolve include '{written}'");
        let (key, builtin) = match paths::classify(written, &fx.key) {
            ImportTarget::Path(k) => (k, None),
            ImportTarget::Builtin(name) => {
                let text = templates::builtin(&name);
                (name, text)
            }
            ImportTarget::Library(name) => (paths::library_key(&name), None),
            ImportTarget::Remote(url) if self.options.allow_remote => (url, None),
            ImportTarget::Remote(_) | ImportTarget::UnknownBuiltin(_) | ImportTarget::Unresolvable(_) => {
                self.diag(fx, Severity::Error, at, unresolved);
                return Vec::new();
            }
        };
        if let Some(first) = self.stack.iter().position(|k| *k == key) {
            let mut chain: Vec<&str> = self.stack.iter().skip(first).map(String::as_str).collect();
            chain.push(&key);
            let msg = format!("include cycle: {}", chain.join(" -> "));
            self.diag(fx, Severity::Warning, at, msg);
            return Vec::new();
        }
        if depth + 1 > MAX_DEPTH {
            self.warn_depth(fx, at);
            return Vec::new();
        }
        let text = if let Some(t) = builtin {
            Some(t.to_string())
        } else {
            let text = self.options.resolver.and_then(|r| r.resolve(&key));
            self.record_import(&key, text.is_some());
            text
        };
        let Some(text) = text else {
            self.diag(fx, Severity::Error, at, unresolved);
            return Vec::new();
        };
        let split = kernel::split(&text);
        let mut nodes = if split.has_block() {
            // Its own rules read its own body (D263).
            let mut part = parts::layer(
                self.table,
                self.settings,
                &mut self.added,
                &self.view,
                &text,
                &key,
                self.options,
            );
            let view = std::mem::take(&mut part.view);
            // A rulebook both files use reports its problems once.
            for d in part.diagnostics {
                if !self.diags.contains(&d) && !self.added.known.contains(&d) {
                    self.diags.push(d);
                }
            }
            for rec in part.imports {
                if !self.imports.iter().any(|r| r.key == rec.key) {
                    self.imports.push(rec);
                }
            }
            let idx = Index::new(&part.table);
            let mut sub = Engine::new(&part.table, &part.settings, self.options, &idx);
            sub.view = view;
            self.swap_parse_state(&mut sub);
            let nodes = sub.read_included(&text, split.body_start, &key, scope, depth);
            self.swap_parse_state(&mut sub);
            nodes
        } else {
            self.read_included(&text, kernel::bom_len(&text), &key, scope, depth)
        };
        for n in &mut nodes {
            rebase_links(n, &key, &fx.key);
            rewrite(n, at);
        }
        nodes
    }

    /// Parses the body of the included file `key` (text `text`, body from byte `start`) and
    /// runs its plugins, with this parser's rules.
    fn read_included(
        &mut self,
        text: &str,
        start: usize,
        key: &str,
        scope: ScopeId,
        depth: usize,
    ) -> Vec<Node> {
        // The included body's `{{#if}}` text is chosen with the values its `{{name}}` fields
        // are filled with (D137).
        let chosen = if conditions::opted_in(self.table) {
            let values = conditions::Values { host: &self.options.vars, settings: self.settings };
            conditions::choose(text, start, &values, true)
        } else {
            None
        };
        let body = chosen.as_deref().unwrap_or(text);
        let sub = FileCtx::new(body, key.to_string(), false, start, self.settings.indent).written(text);
        self.stack.push(key.to_string());
        let mut nodes = self.parse_region(&sub, &sub.lines, depth + 1, scope);
        self.run_file_plugins(&sub, &mut nodes, depth + 1);
        self.stack.pop();
        nodes
    }
}

/// Rewrites the relative addresses (`href`, `src`, …) of nodes made from the file `from` so
/// they find the same files from the folder of `to`, the file that includes it: an included
/// file's links and pictures are written from where it is. A nested include's nodes were
/// rewritten for their includer already, so each step goes one file up.
fn rebase_links(node: &mut Node, from: &str, to: &str) {
    if node.kind == NodeKind::Element {
        for (name, value) in node.attrs.iter_mut() {
            if crate::safety::is_url_attr(name.as_str()) {
                if let Some(new) = paths::rebase(value.as_str(), from, to) {
                    *value = new.into();
                }
            }
        }
    }
    for c in &mut node.children {
        rebase_links(c, from, to);
    }
}
