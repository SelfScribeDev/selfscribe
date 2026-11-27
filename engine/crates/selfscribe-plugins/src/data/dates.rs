//! Date arithmetic (D119, D120): amounts of days, weeks, months, years and working days, the
//! filter's `today+2w`, and the days off that working days skip. Days are counted from
//! 1970-01-01 (`days_from_civil`). The client has the same functions (`dates.ts`) and the two
//! meet in `spec/conformance/data/vectors.json`.

use super::filter::civil_from_days;
use super::types::{days_from_civil, days_in_month};

/// The unit of an amount.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Unit {
    Day,
    Week,
    Month,
    Year,
    WorkDay,
}

/// A number of units: `3`, `3d`, `2w`, `1m`, `1y`, `10wd`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Amount {
    pub n: i64,
    pub unit: Unit,
}

/// An amount: one to six digits, then `d` (the default), `w`, `m`, `y` or `wd`, any case.
pub fn parse_amount(s: &str) -> Option<Amount> {
    let digits = s.bytes().take_while(u8::is_ascii_digit).count();
    if digits == 0 || digits > 6 {
        return None;
    }
    let n: i64 = s.get(..digits)?.parse().ok()?;
    let unit = match s.get(digits..)?.to_ascii_lowercase().as_str() {
        "" | "d" => Unit::Day,
        "w" => Unit::Week,
        "m" => Unit::Month,
        "y" => Unit::Year,
        "wd" => Unit::WorkDay,
        _ => return None,
    };
    Some(Amount { n, unit })
}

/// `today`, `today+AMOUNT`, `today-AMOUNT` (D81, D119): the sign and the amount.
pub fn relative(v: &str) -> Option<(i64, Amount)> {
    let rest = v.strip_prefix("today")?;
    if rest.is_empty() {
        return Some((1, Amount { n: 0, unit: Unit::Day }));
    }
    let sign = match rest.as_bytes().first() {
        Some(b'+') => 1,
        Some(b'-') => -1,
        _ => return None,
    };
    parse_amount(rest.get(1..)?).map(|a| (sign, a))
}

/// Whether a day is off: a Saturday, a Sunday, or one of `off` (sorted day numbers).
pub fn is_off(day: i64, off: &[i64]) -> bool {
    // 1970-01-01 was a Thursday; 0 is Monday.
    (day + 3).rem_euclid(7) >= 5 || off.binary_search(&day).is_ok()
}

/// `day` moved by `sign` times `a`; `None` outside the years 1 to 9999.
pub fn shift(day: i64, sign: i64, a: Amount, off: &[i64]) -> Option<i64> {
    let n = sign * a.n;
    let out = match a.unit {
        Unit::Day => day + n,
        Unit::Week => day + 7 * n,
        Unit::Month => add_months(day, n)?,
        Unit::Year => add_months(day, 12 * n)?,
        Unit::WorkDay => work_days(day, n, off),
    };
    let (y, _, _) = civil_from_days(out);
    (1..=9999).contains(&y).then_some(out)
}

/// Months later (or earlier), keeping the day or falling back to the month's last day.
fn add_months(day: i64, n: i64) -> Option<i64> {
    let (y, m, d) = civil_from_days(day);
    let total = i64::from(y) * 12 + i64::from(m) - 1 + n;
    let y2 = i32::try_from(total.div_euclid(12)).ok()?;
    if !(1..=9999).contains(&y2) {
        return None;
    }
    let m2 = u32::try_from(total.rem_euclid(12) + 1).ok()?;
    Some(days_from_civil(y2, m2, d.min(days_in_month(y2, m2))))
}

/// N working days on (or back); 0 is the day itself, or the next working day after a day off.
fn work_days(mut day: i64, n: i64, off: &[i64]) -> i64 {
    if n == 0 {
        // A long holiday table cannot hold more than a few thousand days in a row.
        for _ in 0..4000 {
            if !is_off(day, off) {
                break;
            }
            day += 1;
        }
        return day;
    }
    let step = n.signum();
    let mut left = n.abs();
    let mut guard = left * 7 + 4000;
    while left > 0 && guard > 0 {
        day += step;
        guard -= 1;
        if !is_off(day, off) {
            left -= 1;
        }
    }
    day
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(y: i32, m: u32, d: u32) -> i64 {
        days_from_civil(y, m, d)
    }

    #[test]
    fn amounts() {
        assert_eq!(parse_amount("3"), Some(Amount { n: 3, unit: Unit::Day }));
        assert_eq!(parse_amount("10WD"), Some(Amount { n: 10, unit: Unit::WorkDay }));
        assert_eq!(parse_amount("2w"), Some(Amount { n: 2, unit: Unit::Week }));
        assert_eq!(parse_amount("w"), None);
        assert_eq!(parse_amount("1234567"), None);
        assert_eq!(parse_amount("2x"), None);
        assert_eq!(relative("today"), Some((1, Amount { n: 0, unit: Unit::Day })));
        assert_eq!(relative("today-1m"), Some((-1, Amount { n: 1, unit: Unit::Month })));
        assert_eq!(relative("todays"), None);
        assert_eq!(relative("today+"), None);
    }

    #[test]
    fn shifting() {
        let jan31 = day(2026, 1, 31);
        assert_eq!(shift(jan31, 1, Amount { n: 1, unit: Unit::Month }, &[]), Some(day(2026, 2, 28)));
        assert_eq!(
            shift(day(2024, 2, 29), 1, Amount { n: 1, unit: Unit::Year }, &[]),
            Some(day(2025, 2, 28))
        );
        assert_eq!(shift(jan31, -1, Amount { n: 3, unit: Unit::Week }, &[]), Some(day(2026, 1, 10)));
        // Friday 2026-09-11 + 1 working day is Monday; + 10 is two weeks on.
        let fri = day(2026, 9, 11);
        assert_eq!(shift(fri, 1, Amount { n: 1, unit: Unit::WorkDay }, &[]), Some(day(2026, 9, 14)));
        assert_eq!(shift(fri, 1, Amount { n: 10, unit: Unit::WorkDay }, &[]), Some(day(2026, 9, 25)));
        assert_eq!(shift(fri, -1, Amount { n: 5, unit: Unit::WorkDay }, &[]), Some(day(2026, 9, 4)));
        // A holiday on the Monday pushes it to Tuesday; 0wd from a Saturday is the working day after.
        assert_eq!(
            shift(fri, 1, Amount { n: 1, unit: Unit::WorkDay }, &[day(2026, 9, 14)]),
            Some(day(2026, 9, 15))
        );
        assert_eq!(
            shift(day(2026, 9, 12), 1, Amount { n: 0, unit: Unit::WorkDay }, &[]),
            Some(day(2026, 9, 14))
        );
        assert_eq!(shift(day(9999, 12, 1), 1, Amount { n: 1, unit: Unit::Month }, &[]), None);
    }
}
