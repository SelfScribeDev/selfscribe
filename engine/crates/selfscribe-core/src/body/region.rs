//! Line walking: directives, blocks, line rules, paragraphs, nesting and depth
//! (D6, D7, D29-D34, D51, D55, D66).

use super::build::Grouper;
use super::engine::{Engine, FileCtx};
use super::index::CRule;
use super::matcher::{match_prefix, match_suffix, match_whole, Caps};
use super::opts::{block_options, style_of, BlockOpt};
use super::text::{directive, trim_span, Directive, LineCtx, LineRec};
use crate::ast::{Fold, FoldKind, MadeBy, Node, RuleId, ScopeId};
use crate::diag::Severity;
use crate::limits::MAX_DEPTH;
use crate::rules::Rule;
use crate::span::Span;

/// Closer/opener flags of one block rule over one region, computed on first use.
struct Flags {
    id: RuleId,
    /// Line matches the opening segment and not the closing one.
    open_prefix: Vec<u32>,
    /// Smallest closer index at or after `j`.
    next_close: Vec<Option<usize>>,
    /// Number of closers at or after `j`.
    close_after: Vec<u32>,
}

/// Result of trying the block rules on a line.
enum BlockTry {
    Built(Node, usize),
    Unclosed(RuleId),
    NoMatch,
}

/// Where a region is being parsed.
#[derive(Clone, Copy)]
struct At {
    depth: usize,
    scope: ScopeId,
}

/// The closing segment of a block pattern as written (D34).
pub(crate) fn closing_text(rule: &Rule) -> &str {
    let src = rule.pattern.source.as_str();
    match src.find(" ... ") {
        Some(i) => src.get(i + 5..).unwrap_or("").trim(),
        None => src,
    }
}

/// Index after the last line claimed by the line at `i`: following lines whose level is
/// greater, blank lines included, trailing blank lines excluded (D30, D51).
fn claim_end(lines: &[LineRec], i: usize) -> usize {
    let Some(level) = lines.get(i).map(|l| l.level) else { return i + 1 };
    let mut j = i + 1;
    let mut end = i + 1;
    while let Some(l) = lines.get(j) {
        j += 1;
        if l.blank {
            continue;
        }
        if l.level <= level {
            break;
        }
        end = j;
    }
    end
}

fn region(lines: &[LineRec], a: usize, b: usize) -> &[LineRec] {
    lines.get(a..b).unwrap_or(&[])
}

impl<'a> Engine<'a> {
    /// Parses a run of lines into sibling nodes, then groups them (D29). `depth` is the depth
    /// of the nodes created here (top level = 1, D55); `scope` is the scope in effect.
    pub(crate) fn parse_region(
        &mut self,
        fx: &FileCtx<'_>,
        lines: &[LineRec],
        depth: usize,
        scope: ScopeId,
    ) -> Vec<Node> {
        let mut out = Grouper::default();
        // Scopes opened inside this region; empty means the region's own scope.
        let mut scopes: Vec<ScopeId> = Vec::new();
        let mut para: Option<Node> = None;
        let mut flags: Vec<Flags> = Vec::new();
        let mut i = 0usize;
        while let Some(line) = lines.get(i) {
            if line.blank {
                self.flush(&mut para, &mut out);
                i += 1;
                continue;
            }
            let cur = scopes.last().copied().unwrap_or(scope);
            let at = At { depth, scope: cur };
            let subject = fx.src.get(line.indent_end..line.trim_end).unwrap_or("");
            if let Some(d) = subject.starts_with('@').then(|| directive(subject)).flatten() {
                self.flush(&mut para, &mut out);
                self.directive(fx, line, d, &mut scopes);
                i += 1;
                continue;
            }
            let lc = self.line_ctx(fx, line);
            if depth > MAX_DEPTH {
                self.warn_depth(fx, line.subject());
                self.para_line(fx, &lc, line, cur, &mut para);
                i += 1;
                continue;
            }
            match self.try_block(fx, lines, i, &lc, at, &mut flags) {
                BlockTry::Built(node, next) => {
                    self.flush(&mut para, &mut out);
                    self.group_push(&mut out, node);
                    i = next;
                    continue;
                }
                BlockTry::Unclosed(id) => {
                    self.flush(&mut para, &mut out);
                    let close = self.table.get(id).map_or("", closing_text);
                    let msg = format!("unclosed block: expected closing {close} for rule {id}");
                    self.diag(fx, Severity::Warning, line.subject(), msg);
                    self.para_line(fx, &lc, line, cur, &mut para);
                    self.flush(&mut para, &mut out);
                    i += 1;
                    continue;
                }
                BlockTry::NoMatch => {}
            }
            if let Some((node, next)) = self.try_line(fx, lines, i, &lc, at) {
                self.flush(&mut para, &mut out);
                self.group_push(&mut out, node);
                i = next;
                continue;
            }
            self.para_line(fx, &lc, line, cur, &mut para);
            i += 1;
        }
        self.flush(&mut para, &mut out);
        self.group_finish(out)
    }

    fn flush(&self, para: &mut Option<Node>, out: &mut Grouper<'a>) {
        if let Some(p) = para.take() {
            self.group_push(out, p);
        }
    }

    /// `@scope NAME` / `@end` (D6, D7). Scopes are flat: the pushed id is the named scope's
    /// own table, which already contains the default rules (D37).
    fn directive(&mut self, fx: &FileCtx<'_>, line: &LineRec, d: Directive<'_>, scopes: &mut Vec<ScopeId>) {
        let span = line.subject();
        if fx.main {
            self.directives.push(span);
        }
        match d {
            Directive::Scope(name) => {
                let table = self.table;
                let id = table
                    .scope_by_name(name)
                    .filter(|&id| table.scopes.get(id as usize).is_some_and(|s| s.declared));
                if id.is_none() {
                    self.diag(fx, Severity::Warning, span, format!("unknown scope '{name}'"));
                }
                scopes.push(id.unwrap_or(0));
            }
            Directive::End => {
                if !scopes.is_empty() {
                    scopes.pop();
                } else {
                    self.diag(fx, Severity::Warning, span, "@end without @scope");
                }
            }
        }
    }

    /// Adds a plain line to the open paragraph, or starts one (D31, D66.7).
    fn para_line(
        &mut self,
        fx: &FileCtx<'_>,
        lc: &LineCtx<'_>,
        line: &LineRec,
        scope: ScopeId,
        para: &mut Option<Node>,
    ) {
        let subj = line.subject();
        let p = if let Some(p) = para {
            let join = Span::new(p.span.end, subj.start);
            // `set linebreaks keep` (D123): the line ends where it was written.
            p.children.push(if self.settings.linebreaks_keep() {
                Node::element("br", MadeBy::Break, join)
            } else {
                Node::text("\n", join)
            });
            p
        } else {
            let mut p = Node::element("p", MadeBy::Paragraph, subj);
            p.scope = scope;
            para.insert(p)
        };
        self.scan(fx, lc, subj, 0, scope, &mut p.children);
        p.span.end = subj.end;
    }

    fn line_matches(fx: &FileCtx<'_>, line: &LineRec, elems: &[super::index::CElem<'_>]) -> bool {
        if line.blank {
            return false;
        }
        // Cheap reject before building a line context: the first literal byte must match.
        if let Some(super::index::CElem::Lit { text, .. }) = elems.first() {
            if fx.src.as_bytes().get(line.indent_end) != text.as_bytes().first() {
                return false;
            }
        }
        let lc = LineCtx::new(fx.src, line.span, line.backslash, 0, false);
        match_whole(elems, &lc, line.subject()).is_some()
    }

    /// `line_matches` for an opening line, which may end with size words (D125).
    fn open_matches(fx: &FileCtx<'_>, line: &LineRec, elems: &[super::index::CElem<'_>]) -> bool {
        if Self::line_matches(fx, line, elems) {
            return true;
        }
        let Some((kept, _)) = (!line.blank).then(|| block_options(fx.src, line.subject())).flatten() else {
            return false;
        };
        let lc = LineCtx::new(fx.src, line.span, line.backslash, 0, false);
        match_whole(elems, &lc, kept).is_some()
    }

    /// Gives a block the size words of its opening line (D125); a value an option does not
    /// take is a warning.
    fn apply_options(&mut self, fx: &FileCtx<'_>, node: &mut Node, opts: &[BlockOpt]) {
        for o in opts.iter().filter(|o| o.css.is_none()) {
            self.diag(fx, Severity::Warning, o.span, format!("invalid size word '{}'", o.word));
        }
        let existing =
            node.attrs.iter().find(|(k, _)| k.as_str() == "style").map(|(_, v)| v.as_str().to_string());
        if let Some(style) = style_of(existing.as_deref(), opts) {
            node.attrs.retain(|(k, _)| k.as_str() != "style");
            node.attrs.push(("style".into(), style.into()));
        }
    }

    fn flags_for<'f>(
        fx: &FileCtx<'_>,
        lines: &[LineRec],
        cr: &CRule<'_>,
        cache: &'f mut Vec<Flags>,
    ) -> Option<&'f Flags> {
        let id = cr.rule.id;
        if !cache.iter().any(|f| f.id == id) {
            let n = lines.len();
            let mut open_prefix = vec![0u32; n + 1];
            let mut next_close = vec![None; n + 1];
            let mut close_after = vec![0u32; n + 1];
            let mut close = vec![false; n];
            for (j, line) in lines.iter().enumerate() {
                let c = Self::line_matches(fx, line, &cr.close);
                let o = !c && !cr.rule.modifiers.verbatim && Self::open_matches(fx, line, &cr.open);
                if let Some(x) = close.get_mut(j) {
                    *x = c;
                }
                let prev = open_prefix.get(j).copied().unwrap_or(0);
                if let Some(x) = open_prefix.get_mut(j + 1) {
                    *x = prev + u32::from(o);
                }
            }
            for j in (0..n).rev() {
                let c = close.get(j).copied().unwrap_or(false);
                let nc = if c { Some(j) } else { next_close.get(j + 1).copied().flatten() };
                let ca = close_after.get(j + 1).copied().unwrap_or(0) + u32::from(c);
                if let Some(x) = next_close.get_mut(j) {
                    *x = nc;
                }
                if let Some(x) = close_after.get_mut(j) {
                    *x = ca;
                }
            }
            cache.push(Flags { id, open_prefix, next_close, close_after });
        }
        cache.iter().find(|f| f.id == id)
    }

    /// The closer of the block opened at line `i` (D33): the first closing line for verbatim
    /// rules; for others, nested openers of the same rule are counted and a line matching the
    /// closing segment is always a closer.
    fn find_closer(
        fx: &FileCtx<'_>,
        lines: &[LineRec],
        i: usize,
        cr: &CRule<'_>,
        cache: &mut Vec<Flags>,
    ) -> Option<usize> {
        let f = Self::flags_for(fx, lines, cr, cache)?;
        if cr.rule.modifiers.verbatim {
            return f.next_close.get(i + 1).copied().flatten();
        }
        let mut depth = 1u32;
        let mut j = i + 1;
        loop {
            if f.close_after.get(j).copied().unwrap_or(0) < depth {
                return None;
            }
            let c = f.next_close.get(j).copied().flatten()?;
            let opens =
                f.open_prefix.get(c).copied().unwrap_or(0) - f.open_prefix.get(j).copied().unwrap_or(0);
            depth = depth.saturating_add(opens) - 1;
            if depth == 0 {
                return Some(c);
            }
            j = c + 1;
        }
    }

    /// Tries the block rules on line `i`, longest first; an opener only wins if its closer is
    /// found (D33). An all-literal rule also matches its single-line form.
    fn try_block(
        &mut self,
        fx: &FileCtx<'_>,
        lines: &[LineRec],
        i: usize,
        lc: &LineCtx<'_>,
        at: At,
        cache: &mut Vec<Flags>,
    ) -> BlockTry {
        let Some(line) = lines.get(i) else { return BlockTry::NoMatch };
        let subj = line.subject();
        let Some(first) = lc.byte(subj.start) else { return BlockTry::NoMatch };
        let idx = self.idx;
        let mut unclosed = None;
        // Size words at the end of the line (D125) are not part of what the rules match.
        let opts = block_options(fx.src, subj);
        for &id in idx.scope(at.scope).block.get(first) {
            let Some(cr) = idx.rule(id) else { continue };
            let with_opts = opts
                .as_ref()
                .and_then(|(kept, o)| match_whole(&cr.open, lc, *kept).map(|c| (c, o.as_slice())));
            if let Some((caps, words)) =
                with_opts.or_else(|| match_whole(&cr.open, lc, subj).map(|c| (c, &[][..])))
            {
                if let Some(j) = Self::find_closer(fx, lines, i, cr, cache) {
                    let mut node = self.build_block(fx, lines, (i, j), cr, &caps, lc, at);
                    if !words.is_empty() {
                        self.apply_options(fx, &mut node, words);
                    }
                    return BlockTry::Built(node, j + 1);
                }
                unclosed = unclosed.or(Some(id));
                continue;
            }
            if cr.all_literal() {
                if let Some(node) = self.single_line(fx, line, cr, lc, at) {
                    return BlockTry::Built(node, i + 1);
                }
            }
        }
        unclosed.map_or(BlockTry::NoMatch, BlockTry::Unclosed)
    }

    /// The one-line form `<!-- note -->` of an all-literal block rule (D33).
    fn single_line(
        &mut self,
        fx: &FileCtx<'_>,
        line: &LineRec,
        cr: &CRule<'_>,
        lc: &LineCtx<'_>,
        at: At,
    ) -> Option<Node> {
        let subj = line.subject();
        let (open_end, open_lits) = match_prefix(&cr.open, lc, subj)?;
        let (close_start, close_lits) = match_suffix(&cr.close, lc, subj)?;
        if close_start <= open_end {
            return None;
        }
        let rule = cr.rule;
        let body = trim_span(fx.src, Span::new(open_end, close_start));
        let mut node = self.rule_node(fx, rule, MadeBy::Block, subj, at.scope, &Default::default());
        if let Some((kind, checked)) = rule.modifiers.input {
            node.children.push(self.input_node(kind, checked, subj.start, at.scope));
        }
        let keep = rule.modifiers.keep;
        if rule.modifiers.verbatim {
            let s = if keep { subj } else { body };
            let mut text = lc.str(s.start, s.end).to_string();
            if let Some(rw) = rule.rewrite.as_deref() {
                let one = LineRec {
                    idx: line.idx,
                    span: body,
                    indent_end: body.start,
                    trim_end: body.end,
                    level: 0,
                    blank: body.is_empty(),
                    backslash: false,
                };
                if let Some(e) = self.rewritten(fx, rw, &[one], "", subj) {
                    text = e.text.strip_suffix('\n').unwrap_or(&e.text).to_string();
                    node.attrs.push(("data-self-rewrite".into(), e.map.into()));
                }
            }
            node.children.push(Node::text(text, s));
        } else {
            if keep {
                self.push_text(lc, subj.start, body.start, &mut node.children);
            }
            let synthetic = LineRec {
                idx: line.idx,
                span: body,
                indent_end: body.start,
                trim_end: body.end,
                level: 0,
                blank: body.is_empty(),
                backslash: line.backslash,
            };
            let kids = self.parse_region(fx, &[synthetic], at.depth + 1, at.scope);
            node.children.extend(kids);
            if keep {
                self.push_text(lc, body.end, subj.end, &mut node.children);
            }
        }
        if !keep {
            self.mark(fx, rule.id, open_lits);
            self.mark(fx, rule.id, close_lits);
        }
        self.section_header(fx, rule, line.idx);
        Some(node)
    }

    /// A rewrite rule's body in its target's language (D255); `None`, with a warning at
    /// `at`, when it would be too long, and the block is then read as written.
    fn rewritten(
        &mut self,
        fx: &FileCtx<'_>,
        rw: &crate::rules::Rewrite,
        body: &[LineRec],
        prefix: &str,
        at: Span,
    ) -> Option<super::rewrite::Expanded> {
        let e = super::rewrite::expand(rw, fx.src, body, prefix);
        if e.is_none() {
            let msg = format!(
                "this block rewritten is longer than {} KiB, so it is read as written",
                crate::limits::MAX_REWRITE_BYTES / 1024
            );
            self.diag(fx, Severity::Warning, at, msg);
        }
        e
    }

    fn section_header(&mut self, fx: &FileCtx<'_>, rule: &Rule, line_idx: usize) {
        if let (true, Some(Some(n))) = (fx.main, rule.modifiers.fold) {
            self.sections.push((line_idx, n));
        }
    }

    /// Builds a block node from opener `i` to closer `j` (D33).
    #[allow(clippy::too_many_arguments)]
    fn build_block(
        &mut self,
        fx: &FileCtx<'_>,
        lines: &[LineRec],
        (i, j): (usize, usize),
        cr: &CRule<'_>,
        open_caps: &Caps,
        lc: &LineCtx<'_>,
        at: At,
    ) -> Node {
        let rule = cr.rule;
        let (Some(opener), Some(closer)) = (lines.get(i).copied(), lines.get(j).copied()) else {
            return Node::element(rule.target.as_str(), MadeBy::Block, Span::empty(0));
        };
        let mut vals = self.slot_values(lc, cr, open_caps, true);
        if cr.attr_slots != 0 {
            let lc_close = self.line_ctx(fx, &closer);
            if let Some(close_caps) = match_whole(&cr.close, &lc_close, closer.subject()) {
                let cv = self.slot_values(&lc_close, cr, &close_caps, true);
                for (v, c) in vals.iter_mut().zip(cv) {
                    if v.is_none() {
                        *v = c;
                    }
                }
            }
        }
        let span = Span::new(opener.indent_end, closer.trim_end);
        let mut node = self.rule_node(fx, rule, MadeBy::Block, span, at.scope, &vals);
        if let Some((kind, checked)) = rule.modifiers.input {
            node.children.push(self.input_node(kind, checked, span.start, at.scope));
        }
        let keep = rule.modifiers.keep;
        let body = region(lines, i + 1, j);
        if rule.modifiers.verbatim {
            let prefix = fx.src.get(opener.span.start..opener.indent_end).unwrap_or("");
            let mut text = String::new();
            if keep {
                text.push_str(fx.src.get(opener.indent_end..opener.trim_end).unwrap_or(""));
                text.push('\n');
            }
            for l in body {
                let s = fx.src.get(l.span.start..l.span.end).unwrap_or("");
                text.push_str(s.strip_prefix(prefix).unwrap_or(s));
                text.push('\n');
            }
            if keep {
                text.push_str(fx.src.get(closer.indent_end..closer.trim_end).unwrap_or(""));
            }
            let tspan = match (body.first(), body.last()) {
                (Some(a), Some(b)) => Span::new(a.span.start, b.span.end),
                _ => Span::empty(closer.span.start),
            };
            if let Some(rw) = rule.rewrite.as_deref() {
                if let Some(e) = self.rewritten(fx, rw, body, prefix, opener.subject()) {
                    text = e.text;
                    node.attrs.push(("data-self-rewrite".into(), e.map.into()));
                }
            }
            node.children.push(Node::text(text, tspan));
        } else {
            if keep {
                let s = opener.subject();
                node.children.push(Node::text(fx.src.get(s.start..s.end).unwrap_or(""), s));
            }
            let kids = self.parse_region(fx, body, at.depth + 1, at.scope);
            node.children.extend(kids);
            if keep {
                let s = closer.subject();
                node.children.push(Node::text(fx.src.get(s.start..s.end).unwrap_or(""), s));
            }
        }
        if !keep {
            self.mark(fx, rule.id, [opener.subject(), closer.subject()]);
        }
        if fx.main && rule.modifiers.fold == Some(None) {
            self.folds.push(Fold {
                kind: FoldKind::Block,
                level: 0,
                span: Span::new(opener.span.end, closer.span.end),
            });
        }
        self.section_header(fx, rule, opener.idx);
        node
    }

    /// Tries the line rules on line `i`, in priority order (D32).
    fn try_line(
        &mut self,
        fx: &FileCtx<'_>,
        lines: &[LineRec],
        i: usize,
        lc: &LineCtx<'_>,
        at: At,
    ) -> Option<(Node, usize)> {
        let line = lines.get(i)?;
        let subj = line.subject();
        let first = lc.byte(subj.start)?;
        let idx = self.idx;
        for &id in idx.scope(at.scope).line.get(first) {
            let Some(cr) = idx.rule(id) else { continue };
            if let Some(caps) = line_match(cr, lc, subj) {
                return Some(self.build_line(fx, lines, i, cr, &caps, lc, at));
            }
        }
        None
    }

    /// Builds a line node; `nest` claims the more-indented following lines (D30).
    #[allow(clippy::too_many_arguments)]
    fn build_line(
        &mut self,
        fx: &FileCtx<'_>,
        lines: &[LineRec],
        i: usize,
        cr: &CRule<'_>,
        caps: &Caps,
        lc: &LineCtx<'_>,
        at: At,
    ) -> (Node, usize) {
        let rule = cr.rule;
        let Some(line) = lines.get(i).copied() else {
            return (Node::element(rule.target.as_str(), MadeBy::Line, Span::empty(0)), i + 1);
        };
        let subj = line.subject();
        let vals = self.slot_values(lc, cr, caps, true);
        let mut node = self.rule_node(fx, rule, MadeBy::Line, subj, at.scope, &vals);
        if let Some((kind, checked)) = rule.modifiers.input {
            node.children.push(self.input_node(kind, checked, subj.start, at.scope));
        }
        let m = &rule.modifiers;
        let content = rule.content.iter().filter_map(|&n| caps.slot(n)).map(|s| trim_span(fx.src, s));
        if let Some((sep, t)) = &m.split {
            for s in content {
                self.split_cells(fx, lc, rule, s, (sep, t), at.scope, &mut node.children);
            }
        } else if m.keep {
            if m.verbatim {
                node.children.push(Node::text(lc.str(subj.start, subj.end), subj));
            } else {
                let mut slots: Vec<Span> = caps.slots.iter().flatten().copied().collect();
                slots.sort_by_key(|s| s.start);
                let mut cursor = subj.start;
                for s in slots {
                    if s.start < cursor {
                        continue;
                    }
                    self.push_text(lc, cursor, s.start, &mut node.children);
                    self.scan(fx, lc, s, 0, at.scope, &mut node.children);
                    cursor = s.end;
                }
                self.push_text(lc, cursor, subj.end, &mut node.children);
            }
        } else {
            for s in content {
                if m.verbatim {
                    if !s.is_empty() {
                        node.children.push(Node::text(lc.str(s.start, s.end), s));
                    }
                } else {
                    self.scan(fx, lc, s, 0, at.scope, &mut node.children);
                }
            }
        }
        if !m.keep {
            self.mark(fx, rule.id, caps.lits.iter());
        }
        let claimed = if m.nest || m.fold == Some(None) { claim_end(lines, i) } else { i + 1 };
        let mut next = i + 1;
        if m.nest {
            let kids = self.parse_region(fx, region(lines, i + 1, claimed), at.depth + 1, at.scope);
            for k in &kids {
                node.span = node.span.cover(k.span);
            }
            node.children.extend(kids);
            next = claimed;
        }
        if fx.main && m.fold == Some(None) && claimed > i + 1 {
            if let Some(last) = lines.get(claimed - 1) {
                self.folds.push(Fold {
                    kind: FoldKind::Children,
                    level: 0,
                    span: Span::new(line.span.end, last.span.end),
                });
            }
        }
        self.section_header(fx, rule, line.idx);
        (node, next)
    }
}

/// Matches a line rule: literal patterns by D32, `re` rules must match the whole subject.
fn line_match(cr: &CRule<'_>, lc: &LineCtx<'_>, subj: Span) -> Option<Caps> {
    if cr.is_re {
        return regex_line(cr, lc, subj);
    }
    match_whole(&cr.open, lc, subj)
}

#[cfg(feature = "re")]
fn regex_line(cr: &CRule<'_>, lc: &LineCtx<'_>, subj: Span) -> Option<Caps> {
    let re = cr.rule.regex.as_ref()?;
    let hay = lc.str(subj.start, subj.end);
    let c = re.captures(hay)?;
    let m = c.get(0)?;
    if m.start() != 0 || m.end() != hay.len() {
        return None;
    }
    let mut caps = Caps::default();
    for n in 1..10u8 {
        if let Some(g) = c.get(n as usize) {
            caps.set(n, Span::new(subj.start + g.start(), subj.start + g.end()));
        }
    }
    Some(caps)
}

#[cfg(not(feature = "re"))]
fn regex_line(_cr: &CRule<'_>, _lc: &LineCtx<'_>, _subj: Span) -> Option<Caps> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::body::text::build_lines;

    #[test]
    fn claims_more_indented_lines() {
        let src = "- a\n  b\n\n  c\n\nd\n";
        let lines = build_lines(src, 0, 2);
        assert_eq!(claim_end(&lines, 0), 4);
        assert_eq!(claim_end(&lines, 3), 4);
        assert_eq!(claim_end(&lines, 5), 6);
    }
}
