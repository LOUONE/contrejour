//! The date of a message. A port of `parsedate_to_datetime`, in `email/_parseaddr.py`.
//!
//! The model only asks if there is a date that can be read. The text is for the reader.

use crate::chars::split_spaces;

const MONTHS: [&str; 12] = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
];
const DAYS: [&str; 7] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

/// `Thu, 29 Oct 2026 10:00:00 +0200` gives `2026-10-29T10:00:00+02:00`, like the JSON of Python.
pub(super) fn to_iso(date: &str) -> Option<String> {
    let [day, month, year, time, zone] = fields(date)?;
    // `29 Oct` or `Oct 29`.
    let (day, month) = match month_number(month) {
        Some(month) => (day, month),
        None => (month, month_number(day)?),
    };
    let day = day.strip_suffix(',').unwrap_or(day);
    // The year and the time can be the wrong way round, and so can the year and the zone.
    let (year, time) = match year.find(':') {
        Some(at) if at > 0 => (time, year),
        _ => (year, time),
    };
    let year = year.strip_suffix(',').unwrap_or(year);
    let starts_with_digit = year.chars().next()?.is_numeric();
    let (year, zone) = if starts_with_digit {
        (year, zone)
    } else {
        (zone, year)
    };
    let [hour, minute, second] = clock(time.strip_suffix(',').unwrap_or(time))?;
    let year = match integer(year)? {
        year if year > 68 && year < 100 => year + 1900,
        year if year < 100 => year + 2000,
        year => year,
    };
    let day = integer(day)?;
    let is_valid = (1..=9999).contains(&year)
        && (1..=days_in(month, year)).contains(&day)
        && (0..24).contains(&hour)
        && (0..60).contains(&minute)
        && (0..60).contains(&second);
    let zone = offset(zone)?;
    is_valid
        .then(|| format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}{zone}"))
}

/// Day, month, year, time and zone, as they are written. The name of the day is left out.
fn fields(date: &str) -> Option<[&str; 5]> {
    let mut words: Vec<&str> = split_spaces(date).collect();
    let first = *words.first()?;
    if first.ends_with(',') || DAYS.contains(&first.to_lowercase().as_str()) {
        words.remove(0);
    } else if let Some((_, after)) = first.rsplit_once(',')
        && let Some(first) = words.first_mut()
    {
        *first = after;
    }
    // `29-Oct-26 10:00:00 GMT`, an old way to write it.
    if let [date, time, zone] = words[..]
        && let [day, month, year] = date.split('-').collect::<Vec<_>>()[..]
    {
        words = vec![day, month, year, time, zone];
    }
    // `10:00:00+0200`, without a space.
    if let [day, month, year, time] = words[..] {
        let sign = time.find('+').or_else(|| time.find('-'));
        let (time, zone) = match sign {
            Some(at) if at > 0 => time.split_at_checked(at)?,
            _ => (time, ""),
        };
        words = vec![day, month, year, time, zone];
    }
    let fields: [&str; 5] = words.get(..5)?.try_into().ok()?;
    let [day, month, year, ..] = fields;
    (!day.is_empty() && !month.is_empty() && !year.is_empty()).then_some(fields)
}

/// From 1. `oct` and `october` both work, and nothing in between.
fn month_number(name: &str) -> Option<i64> {
    let name = name.to_lowercase();
    let is_it = |month: &&str| name == **month || Some(name.as_str()) == month.get(..3);
    (1..)
        .zip(MONTHS.iter())
        .find(|(_, it)| is_it(it))
        .map(|(number, _)| number)
}

/// Hours, minutes and seconds. `10.30` works too.
fn clock(time: &str) -> Option<[i64; 3]> {
    let separator = if time.contains(':') { ':' } else { '.' };
    let numbers: Vec<Option<i64>> = time.split(separator).map(integer).collect();
    match numbers[..] {
        [hour, minute] => Some([hour?, minute?, 0]),
        [hour, minute, second] => Some([hour?, minute?, second?]),
        _ => None,
    }
}

/// The zone as `Z` or `+02:00`. Empty when the zone is unknown, `None` when it is impossible.
fn offset(zone: &str) -> Option<String> {
    let zone = zone.to_uppercase();
    let number = match zone.as_str() {
        "UT" | "UTC" | "GMT" | "Z" => 0,
        "AST" | "EDT" => -400,
        "ADT" => -300,
        "EST" | "CDT" => -500,
        "CST" | "MDT" => -600,
        "MST" | "PDT" => -700,
        "PST" => -800,
        _ => match integer(&zone) {
            Some(0) if zone.starts_with('-') => return Some(String::new()),
            Some(number) => number,
            None => return Some(String::new()),
        },
    };
    let sign = if number < 0 { '-' } else { '+' };
    let number = number.abs();
    let minutes = number / 100 * 60 + number % 100;
    match minutes {
        0 => Some("Z".to_owned()),
        1..1440 => Some(format!("{sign}{:02}:{:02}", minutes / 60, minutes % 60)),
        _ => None,
    }
}

fn days_in(month: i64, year: i64) -> i64 {
    match month {
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    }
}

/// `int(text)` in Python: a sign is allowed, and `1_000`. A huge number stays huge.
fn integer(text: &str) -> Option<i64> {
    let (sign, digits) = match text.strip_prefix('-') {
        Some(digits) => (-1, digits),
        None => (1, text.strip_prefix('+').unwrap_or(text)),
    };
    let mut number: i64 = 0;
    for group in digits.split('_') {
        if group.is_empty() {
            return None;
        }
        for c in group.chars() {
            let digit = i64::from(c.to_digit(10)?);
            number = number.saturating_mul(10).saturating_add(digit).min(1 << 40);
        }
    }
    Some(sign * number)
}
