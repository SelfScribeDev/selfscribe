//! A three-way merge of text by lines (D181): what two sides each changed since the version
//! they both had, put together. Where both changed the same lines differently there is no
//! merge, and the caller keeps both versions.

/// At most this many cells in the table a comparison fills (lines of one side times lines
/// of the other): a longer pair is not merged.
const MAX_CELLS: usize = 6_000_000;

/// The lines of `text`, each with its line break.
fn lines(text: &str) -> Vec<&str> {
    text.split_inclusive('\n').collect()
}

/// The longest run of lines `a` and `b` share, in order: for each line of `a`, the line of
/// `b` it is, or `None`. `None` for the whole when the pair is too long to compare.
fn matches(a: &[&str], b: &[&str]) -> Option<Vec<Option<usize>>> {
    // What both start and end with needs no table.
    let head = a.iter().zip(b).take_while(|(x, y)| x == y).count();
    let tail = a.iter().skip(head).rev().zip(b.iter().skip(head).rev()).take_while(|(x, y)| x == y).count();
    let (n, m) = (a.len() - head - tail, b.len() - head - tail);
    if n.checked_mul(m)? > MAX_CELLS {
        return None;
    }
    let mid_a = a.get(head..head + n)?;
    let mid_b = b.get(head..head + m)?;
    // table[i][j]: the longest shared run of mid_a[i..] and mid_b[j..].
    let width = m + 1;
    let mut table = vec![0u32; (n + 1) * width];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            let here = if mid_a.get(i) == mid_b.get(j) {
                table.get((i + 1) * width + j + 1).copied().unwrap_or(0) + 1
            } else {
                table
                    .get((i + 1) * width + j)
                    .copied()
                    .unwrap_or(0)
                    .max(table.get(i * width + j + 1).copied().unwrap_or(0))
            };
            if let Some(cell) = table.get_mut(i * width + j) {
                *cell = here;
            }
        }
    }
    let mut out: Vec<Option<usize>> = vec![None; a.len()];
    for (k, slot) in out.iter_mut().enumerate().take(head) {
        *slot = Some(k);
    }
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if mid_a.get(i) == mid_b.get(j) {
            if let Some(slot) = out.get_mut(head + i) {
                *slot = Some(head + j);
            }
            i += 1;
            j += 1;
        } else if table.get((i + 1) * width + j).copied().unwrap_or(0)
            >= table.get(i * width + j + 1).copied().unwrap_or(0)
        {
            i += 1;
        } else {
            j += 1;
        }
    }
    for k in 0..tail {
        if let Some(slot) = out.get_mut(a.len() - tail + k) {
            *slot = Some(b.len() - tail + k);
        }
    }
    Some(out)
}

/// `ours` and `theirs` merged over the version both came from. `None` when both changed
/// the same lines in different ways, or the texts are too long to compare.
pub fn merge3(base: &str, ours: &str, theirs: &str) -> Option<String> {
    if ours == theirs || theirs == base {
        return Some(ours.to_string());
    }
    if ours == base {
        return Some(theirs.to_string());
    }
    let (b, o, t) = (lines(base), lines(ours), lines(theirs));
    let in_ours = matches(&b, &o)?;
    let in_theirs = matches(&b, &t)?;
    let mut out = String::with_capacity(ours.len().max(theirs.len()));
    // Between two lines that all three have, each side's lines are a change or the base's own.
    let (mut at_b, mut at_o, mut at_t) = (0, 0, 0);
    for (i, line) in b.iter().enumerate() {
        let (Some(Some(x)), Some(Some(y))) = (in_ours.get(i), in_theirs.get(i)) else { continue };
        settle(b.get(at_b..i)?, o.get(at_o..*x)?, t.get(at_t..*y)?, &mut out)?;
        out.push_str(line);
        (at_b, at_o, at_t) = (i + 1, x + 1, y + 1);
    }
    settle(b.get(at_b..)?, o.get(at_o..)?, t.get(at_t..)?, &mut out)?;
    Some(out)
}

/// One stretch between lines all three have: the side that changed it wins; both changing
/// it the same way is one change; both changing it differently is no merge.
fn settle(was: &[&str], mine: &[&str], yours: &[&str], out: &mut String) -> Option<()> {
    let take = if mine == was {
        yours
    } else if yours == was || mine == yours {
        mine
    } else {
        return None;
    };
    for line in take {
        out.push_str(line);
    }
    Some(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;

    #[test]
    fn changes_in_different_places_join() {
        let base = "one\ntwo\nthree\nfour\nfive\n";
        let ours = "one\nTWO\nthree\nfour\nfive\n";
        let theirs = "one\ntwo\nthree\nfour\nfive\nsix\n";
        assert_eq!(merge3(base, ours, theirs).unwrap(), "one\nTWO\nthree\nfour\nfive\nsix\n");
        assert_eq!(merge3(base, theirs, ours).unwrap(), "one\nTWO\nthree\nfour\nfive\nsix\n");
    }

    #[test]
    fn one_side_alone_wins_and_the_same_change_is_one_change() {
        let base = "a\nb\nc\n";
        assert_eq!(merge3(base, base, "a\nc\n").unwrap(), "a\nc\n");
        assert_eq!(merge3(base, "a\nB\nc\n", base).unwrap(), "a\nB\nc\n");
        assert_eq!(merge3(base, "a\nB\nc\n", "a\nB\nc\n").unwrap(), "a\nB\nc\n");
        // A line taken out by one and lines added elsewhere by the other.
        assert_eq!(merge3("a\nb\nc\nd\n", "a\nc\nd\n", "a\nb\nc\nd\ne\n").unwrap(), "a\nc\nd\ne\n");
    }

    #[test]
    fn the_same_lines_changed_two_ways_do_not_merge() {
        assert_eq!(merge3("a\nb\nc\n", "a\nX\nc\n", "a\nY\nc\n"), None);
        // One deletes the line the other changes.
        assert_eq!(merge3("a\nb\nc\n", "a\nc\n", "a\nB\nc\n"), None);
        // Both add at the same spot, differently.
        assert_eq!(merge3("a\n", "a\nx\n", "a\ny\n"), None);
    }

    #[test]
    fn records_of_a_table_merge_line_by_line() {
        let base = "```data tasks\ntask, done\nWater, no\nBook, no\n```\n";
        let ours = "```data tasks\ntask, done\nWater, yes\nBook, no\n```\n";
        let theirs = "```data tasks\ntask, done\nWater, no\nBook, no\nRenew, no\n```\n";
        assert_eq!(
            merge3(base, ours, theirs).unwrap(),
            "```data tasks\ntask, done\nWater, yes\nBook, no\nRenew, no\n```\n"
        );
    }

    #[test]
    fn line_endings_and_a_missing_last_break_are_kept() {
        assert_eq!(merge3("a\r\nb\r\n", "a\r\nb\r\nc", "A\r\nb\r\n").unwrap(), "A\r\nb\r\nc");
        assert_eq!(merge3("", "x\n", "").unwrap(), "x\n");
        assert_eq!(merge3("", "x\n", "x\n").unwrap(), "x\n");
    }
}
