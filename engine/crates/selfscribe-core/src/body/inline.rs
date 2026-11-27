//! The inline pass (D35, D36, D38, D55): one left-to-right scan per line of text.

use super::engine::{Engine, FileCtx};
use super::index::{CElem, CRule, ScopeIdx};
use super::matcher::{digits_end, find_digit, url_slot_end, word_slot_end, Caps};
use super::text::{is_word_char, utf8_len, LineCtx};
use crate::ast::{MadeBy, Node, RuleId, ScopeId};
use crate::limits::MAX_INLINE_DEPTH;
use crate::rules::Where;
use crate::span::Span;

/// A successful inline match starting at the scan position.
#[derive(Debug)]
pub(crate) struct Hit {
    pub id: RuleId,
    pub end: usize,
    pub caps: Caps,
}

impl Engine<'_> {
    /// First unescaped occurrence of interned literal `id` at or after `from` on this line.
    fn next_occ(&mut self, lc: &LineCtx<'_>, id: u32, text: &str, from: usize) -> Option<usize> {
        let entry = self.occ.get_mut(id as usize)?;
        if entry.gen != lc.gen {
            entry.gen = lc.gen;
            entry.hint = 0;
            entry.list.clear();
            let bytes = lc.src.as_bytes();
            let first = *text.as_bytes().first()?;
            let mut p = lc.base;
            while p + text.len() <= lc.end {
                let Some(rest) = bytes.get(p..lc.end) else { break };
                let Some(i) = rest.iter().position(|&b| b == first) else { break };
                let at = p + i;
                if lc.lit_at(at, text, lc.end) {
                    entry.list.push(at);
                }
                p = at + 1;
            }
        }
        // Queries mostly move forward along the line: start from the last answer.
        let list = &entry.list;
        let mut i = entry.hint.min(list.len());
        if i > 0 && list.get(i - 1).is_some_and(|&o| o >= from) {
            i = list.get(..i).map_or(0, |l| l.partition_point(|&o| o < from));
        } else {
            let mut steps = 0;
            while steps < 8 && list.get(i).is_some_and(|&o| o < from) {
                i += 1;
                steps += 1;
            }
            if list.get(i).is_some_and(|&o| o < from) {
                i += list.get(i..).map_or(0, |l| l.partition_point(|&o| o < from));
            }
        }
        entry.hint = i;
        entry.list.get(i).copied()
    }

    /// End of the run of copies of the character starting at `at` (D35 run alignment).
    fn run_end(&mut self, lc: &LineCtx<'_>, at: usize) -> usize {
        if self.run_gen != lc.gen {
            self.run_gen = lc.gen;
            let text = lc.str(lc.base, lc.end);
            self.run.clear();
            self.run.resize(text.len(), 0);
            let mut next: Option<(char, u32)> = None; // char after, and its run end
            for (i, c) in text.char_indices().rev() {
                let after = (i + c.len_utf8()) as u32;
                let end = match next {
                    Some((nc, ne)) if nc == c => ne,
                    _ => after,
                };
                if let Some(slot) = self.run.get_mut(i) {
                    *slot = end;
                }
                next = Some((c, end));
            }
        }
        at.checked_sub(lc.base).and_then(|i| self.run.get(i)).map_or(at, |&e| lc.base + e as usize)
    }

    /// Matches an inline pattern at `p`, never past `limit` (D35 steps 3-4).
    fn match_inline(&mut self, lc: &LineCtx<'_>, elems: &[CElem<'_>], p: usize, limit: usize) -> Option<Hit> {
        let mut caps = Caps::default();
        self.scratch.clear();
        let mut pos = p;
        let mut pending: Option<(u8, usize)> = None;
        for e in elems {
            match *e {
                CElem::Lit { id, text, run } => {
                    let at = if let Some((n, s)) = pending.take() {
                        let mut at = self.next_occ(lc, id, text, pos)?;
                        if at + text.len() > limit {
                            return None;
                        }
                        if run {
                            let re = self.run_end(lc, at).min(limit);
                            if re >= at + text.len() {
                                at = re - text.len();
                            }
                        }
                        caps.set(n, Span::new(s, at));
                        at
                    } else {
                        if !lc.lit_at(pos, text, limit) {
                            return None;
                        }
                        pos
                    };
                    self.scratch.push(Span::new(at, at + text.len()));
                    pos = at + text.len();
                }
                CElem::Slot(n) => {
                    if let Some((m, s)) = pending {
                        caps.set(m, Span::empty(s));
                    }
                    pending = Some((n, pos));
                }
                CElem::Digits => {
                    let start = match pending.take() {
                        Some((n, s)) => {
                            let d = find_digit(lc, pos, limit)?;
                            caps.set(n, Span::new(s, d));
                            d
                        }
                        None => pos,
                    };
                    let end = digits_end(lc, start, limit);
                    if end == start {
                        return None;
                    }
                    // The first digit slot is slot 0, for attributes that read it (D141).
                    if caps.slot(0).is_none() {
                        caps.set(0, Span::new(start, end));
                    }
                    self.scratch.push(Span::new(start, end));
                    pos = end;
                }
                CElem::OptWs => {
                    if pending.is_none() {
                        while pos < limit && matches!(lc.byte(pos), Some(b' ' | b'\t')) {
                            pos += 1;
                        }
                    }
                }
            }
        }
        if let Some((n, s)) = pending {
            caps.set(n, Span::new(s, limit));
            pos = limit;
        }
        (pos > p).then_some(Hit { id: 0, end: pos, caps })
    }

    /// Matches a `word` pattern with one-word slots at `p` (D133): literals in place, each
    /// slot one word, never past `limit`.
    fn match_word(
        &mut self,
        lc: &LineCtx<'_>,
        elems: &[CElem<'_>],
        p: usize,
        limit: usize,
        url: bool,
    ) -> Option<Hit> {
        let mut caps = Caps::default();
        self.scratch.clear();
        let mut pos = p;
        for (k, e) in elems.iter().enumerate() {
            match *e {
                CElem::Lit { text, .. } => {
                    if !lc.lit_at(pos, text, limit) {
                        return None;
                    }
                    self.scratch.push(Span::new(pos, pos + text.len()));
                    pos += text.len();
                }
                CElem::Slot(n) => {
                    let next = match elems.get(k + 1) {
                        Some(CElem::Lit { text, .. }) => Some(*text),
                        _ => None,
                    };
                    let end = if url {
                        url_slot_end(lc, pos, limit, next)?
                    } else {
                        word_slot_end(lc, pos, limit, next)?
                    };
                    caps.set(n, Span::new(pos, end));
                    pos = end;
                }
                CElem::Digits | CElem::OptWs => return None,
            }
        }
        (pos > p).then_some(Hit { id: 0, end: pos, caps })
    }

    /// Content-slot, `bound` and word-boundary checks on a found match (D35, D36).
    fn accept(cr: &CRule<'_>, lc: &LineCtx<'_>, p: usize, hit: &Hit) -> bool {
        let rule = cr.rule;
        if rule.content.iter().any(|&n| hit.caps.slot(n).is_some_and(Span::is_empty)) {
            return false;
        }
        let before = lc.char_before(p).is_some_and(is_word_char);
        let after = lc.char_at(hit.end).is_some_and(is_word_char);
        if rule.where_ == Where::Word {
            let token = lc.str(p, hit.end);
            // A slotted word rule always needs a boundary before it, so `@_` skips
            // `email@host` (D133).
            let first = cr.word_slots || token.chars().next().is_some_and(is_word_char);
            let last = token.chars().next_back().is_some_and(is_word_char);
            if (first && before) || (last && after) {
                return false;
            }
        }
        !(rule.modifiers.bound && (before || after))
    }

    fn try_rule(&mut self, lc: &LineCtx<'_>, id: RuleId, p: usize, limit: usize) -> Option<Hit> {
        let idx = self.idx;
        let cr = idx.rule(id)?;
        if cr.is_re || (self.in_link > 0 && cr.rule.target.as_str() == "a") {
            return None;
        }
        let mut hit = if cr.word_slots {
            self.match_word(lc, &cr.open, p, limit, cr.rule.modifiers.url)?
        } else {
            self.match_inline(lc, &cr.open, p, limit)?
        };
        hit.id = id;
        if !Self::accept(cr, lc, p, &hit) {
            return None;
        }
        Some(hit)
    }

    /// The winning candidate at `p`: leftmost start is the scan itself; at one start the
    /// longest pattern, then the last defined (D35 steps 1-2).
    fn try_at(
        &mut self,
        lc: &LineCtx<'_>,
        sc: &ScopeIdx,
        cands: &[RuleId],
        p: usize,
        limit: usize,
    ) -> Option<Hit> {
        #[cfg(feature = "re")]
        let best_re = self.best_regex_at(lc, sc, p, limit);
        #[cfg(not(feature = "re"))]
        let _ = sc;
        for &id in cands {
            #[cfg(feature = "re")]
            if let Some((len, rid, _)) = &best_re {
                let clen = self.idx.rule(id).map_or(0, |c| c.rule.pattern.len);
                if (*len, *rid) > (clen, id) {
                    self.scratch.clear();
                    return best_re.map(|(_, _, h)| h);
                }
            }
            if let Some(hit) = self.try_rule(lc, id, p, limit) {
                return Some(hit);
            }
        }
        #[cfg(feature = "re")]
        if let Some((_, _, h)) = best_re {
            self.scratch.clear();
            return Some(h);
        }
        None
    }

    /// Scans `range` of one line for inline and word rules and appends the resulting nodes
    /// to `out` (D35). `depth` is the inline recursion depth (D55).
    pub(crate) fn scan(
        &mut self,
        fx: &FileCtx<'_>,
        lc: &LineCtx<'_>,
        range: Span,
        depth: usize,
        scope: ScopeId,
        out: &mut Vec<Node>,
    ) {
        if range.is_empty() {
            return;
        }
        if depth >= MAX_INLINE_DEPTH {
            self.warn_inline_depth(fx, range);
            self.push_text(lc, range.start, range.end, out);
            return;
        }
        let idx = self.idx;
        let sc = idx.scope(scope);
        let has_re = !sc.re_inline.is_empty();
        let bytes = lc.src.as_bytes();
        let mut p = range.start;
        let mut text_start = p;
        while p < range.end {
            if !has_re {
                // skip bytes no rule can start with
                while p < range.end && bytes.get(p).is_some_and(|&b| !sc.hot(b)) {
                    p += 1;
                }
            }
            let Some(b) = lc.byte(p).filter(|_| p < range.end) else { break };
            if lc.mask_at(p) != 0 || !lc.src.is_char_boundary(p) {
                p += 1;
                continue;
            }
            let cands = sc.inline.get(b);
            if !cands.is_empty() || has_re {
                if let Some(hit) = self.try_at(lc, sc, cands, p, range.end) {
                    self.push_text(lc, text_start, p, out);
                    let end = hit.end;
                    let node = self.build_inline(fx, lc, p, &hit, depth, scope);
                    out.push(node);
                    p = end;
                    text_start = p;
                    continue;
                }
            }
            p += utf8_len(b);
        }
        self.push_text(lc, text_start, range.end, out);
    }

    /// Appends the escape-processed text of `[a, b)` as a text node.
    pub(crate) fn push_text(&mut self, lc: &LineCtx<'_>, a: usize, b: usize, out: &mut Vec<Node>) {
        if a < b {
            let text = lc.unescape_str(a, b, &mut self.escapes);
            out.push(Node::text(text, Span::new(a, b)));
        }
    }

    /// Scans a match's content slot one level deeper. A slot covering the whole match (only
    /// possible for `re` rules) would match itself again, so it is plain text.
    fn content(
        &mut self,
        fx: &FileCtx<'_>,
        lc: &LineCtx<'_>,
        (slot, whole): (Span, Span),
        depth: usize,
        scope: ScopeId,
        out: &mut Vec<Node>,
    ) {
        if slot == whole {
            self.push_text(lc, slot.start, slot.end, out);
        } else {
            self.scan(fx, lc, slot, depth + 1, scope, out);
        }
    }

    /// Builds the node for an inline or word match (D35, D38). Inside a link, rules that
    /// make links do not apply: a URL used as a link's text stays text (D141).
    fn build_inline(
        &mut self,
        fx: &FileCtx<'_>,
        lc: &LineCtx<'_>,
        p: usize,
        hit: &Hit,
        depth: usize,
        scope: ScopeId,
    ) -> Node {
        let link = self.idx.rule(hit.id).is_some_and(|cr| cr.rule.target.as_str() == "a");
        self.in_link += u32::from(link);
        let node = self.build_inline_node(fx, lc, p, hit, depth, scope);
        self.in_link -= u32::from(link);
        node
    }

    fn build_inline_node(
        &mut self,
        fx: &FileCtx<'_>,
        lc: &LineCtx<'_>,
        p: usize,
        hit: &Hit,
        depth: usize,
        scope: ScopeId,
    ) -> Node {
        let idx = self.idx;
        let span = Span::new(p, hit.end);
        let Some(cr) = idx.rule(hit.id) else {
            return Node::text(lc.str(p, hit.end), span);
        };
        let rule = cr.rule;
        // `scratch` holds the winning match's literal ranges; record them before recursing
        // into content (which reuses the buffer).
        if !rule.modifiers.keep && (rule.where_ != Where::Word || cr.word_slots) && fx.main {
            let id = rule.id;
            self.marks.extend(self.scratch.iter().map(|&s| (s, id)));
        }
        self.scratch.clear();
        let made_by = if rule.where_ == Where::Word { MadeBy::Word } else { MadeBy::Inline };
        let vals = self.slot_values(lc, cr, &hit.caps, false);
        let mut node = self.rule_node(fx, rule, made_by, span, scope, &vals);
        if let Some((kind, checked)) = rule.modifiers.input {
            node.children.push(self.input_node(kind, checked, p, scope));
        }
        if rule.where_ == Where::Word && !cr.word_slots {
            node.children.push(Node::text(lc.str(p, hit.end), span));
            return node;
        }
        // A word slot holds one word: its text is not scanned for further rules (D133).
        let verbatim = rule.modifiers.verbatim || cr.word_slots;
        if rule.modifiers.keep {
            if verbatim {
                node.children.push(Node::text(lc.str(p, hit.end), span));
                return node;
            }
            let mut slots: Vec<Span> = hit.caps.slots.iter().flatten().copied().collect();
            slots.sort_by_key(|s| s.start);
            let mut cursor = p;
            for s in slots {
                if s.start < cursor {
                    continue;
                }
                self.push_text(lc, cursor, s.start, &mut node.children);
                self.content(fx, lc, (s, span), depth, scope, &mut node.children);
                cursor = s.end;
            }
            self.push_text(lc, cursor, hit.end, &mut node.children);
            return node;
        }
        for &n in &rule.content {
            let Some(s) = hit.caps.slot(n) else { continue };
            if verbatim {
                if !s.is_empty() {
                    node.children.push(Node::text(lc.str(s.start, s.end), s));
                }
            } else {
                self.content(fx, lc, (s, span), depth, scope, &mut node.children);
            }
        }
        node
    }

    /// The longest regex match at `p` among the scope's inline `re` rules (D63):
    /// `(length, id, hit)`.
    #[cfg(feature = "re")]
    fn best_regex_at(
        &mut self,
        lc: &LineCtx<'_>,
        sc: &ScopeIdx,
        p: usize,
        limit: usize,
    ) -> Option<(usize, RuleId, Hit)> {
        let mut best: Option<(usize, RuleId, Hit)> = None;
        for &id in &sc.re_inline {
            let Some(hit) = self.regex_at(lc, id, p, limit) else { continue };
            let len = hit.end - p;
            if best.as_ref().map_or(true, |(bl, bid, _)| (len, id) > (*bl, *bid)) {
                best = Some((len, id, hit));
            }
        }
        best
    }

    #[cfg(feature = "re")]
    fn regex_at(&mut self, lc: &LineCtx<'_>, id: RuleId, p: usize, limit: usize) -> Option<Hit> {
        let idx = self.idx;
        let cr = idx.rule(id)?;
        let re = cr.rule.regex.as_ref()?;
        let entry = self.re_cache.entry(id).or_default();
        let valid = entry.gen == lc.gen
            && entry.limit == limit
            && entry.from <= p
            && entry.found.as_ref().map_or(true, |f| f.0 >= p);
        if !valid {
            entry.gen = lc.gen;
            entry.limit = limit;
            entry.from = p;
            entry.found = None;
            let hay = lc.src.get(lc.base..limit)?;
            let mut from = p - lc.base;
            while from <= hay.len() {
                let Some(c) = re.captures_at(hay, from) else { break };
                let Some(m) = c.get(0) else { break };
                let start = lc.base + m.start();
                if m.end() > m.start() && lc.mask_at(start) == 0 {
                    let groups = (0..10)
                        .map(|i| {
                            if i == 0 {
                                None
                            } else {
                                c.get(i).map(|g| Span::new(lc.base + g.start(), lc.base + g.end()))
                            }
                        })
                        .collect();
                    entry.found = Some((start, lc.base + m.end(), groups));
                    break;
                }
                from =
                    m.start() + hay.get(m.start()..).and_then(|s| s.chars().next()).map_or(1, char::len_utf8);
            }
        }
        let (start, end, groups) = entry.found.as_ref()?;
        if *start != p {
            return None;
        }
        let mut caps = Caps::default();
        for (n, g) in groups.iter().enumerate() {
            if let Some(g) = g {
                caps.set(n as u8, *g);
            }
        }
        let hit = Hit { id, end: *end, caps };
        Self::accept(cr, lc, p, &hit).then_some(hit)
    }
}
