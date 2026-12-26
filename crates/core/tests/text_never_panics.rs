//! The text side on hostile input: no panic, and a time that grows with the length only.

use std::fmt::Write;
use std::time::{Duration, Instant};

use contrejour_core::email::Email;
use contrejour_core::html::read_html;
use contrejour_core::links::{dedupe, urls_in_html, urls_in_text};
use contrejour_core::{lexicon, scrub};
use proptest::collection::vec;
use proptest::prelude::*;

/// Every public function of the text side, on the same text.
fn read_everything(text: &str) {
    let _ = read_html(text);
    let _ = dedupe([urls_in_text(text), urls_in_html(text)].concat());
    for (text_body, html_body) in [(text, ""), ("", text)] {
        let email = Email {
            subject: text.to_owned(),
            text_body: text_body.to_owned(),
            html_body: html_body.to_owned(),
            to: vec![text.to_owned(), format!("{text}@a.test")],
            ..Email::default()
        };
        for (name, value) in lexicon::features(&email) {
            assert!(value.is_finite() && value >= 0.0, "{name} is {value}");
        }
        let _ = scrub::scrubbed_text(&email);
    }
}

fn piece() -> impl Strategy<Value = String> {
    let known = prop::sample::select(vec![
        "<",
        "</",
        ">",
        "/>",
        "<a href=",
        "<a href='",
        "\"",
        "'",
        "=",
        " ",
        "<!--",
        "-->",
        "--!>",
        "<![CDATA[",
        "<title>",
        "</title>",
        "<script",
        "&",
        "&#",
        "&#x",
        "&am",
        ";",
        "&notit",
        "\u{e9}",
        "\u{130}",
        "\u{17f}",
        "\u{1f600}",
        "\u{345}",
        "@",
        ".",
        "a@b.c",
        "http://",
        "www.",
        "jose",
        ".org",
        "within ",
        "24",
        "h",
        "pin",
        "log",
        "\u{df}",
        "1",
        "_",
        "-",
    ])
    .prop_map(str::to_owned);
    prop_oneof![4 => known, 1 => any::<String>()]
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2_000))]

    #[test]
    fn on_any_text(text in any::<String>()) {
        read_everything(&text);
    }

    #[test]
    fn on_shuffled_pieces(pieces in vec(piece(), 0..40)) {
        read_everything(&pieces.concat());
    }
}

/// 100 KB of the same piece, after something that may change how it is read. Without optimisation,
/// each text takes well under a second. A function that starts again from each character would need
/// minutes.
#[test]
fn long_hostile_texts_are_fast() {
    const LENGTH: usize = 100_000;
    let repeated = [
        "<",
        "</",
        "<a",
        "<a ",
        "<a href='",
        "<a href= '",
        "<a x='",
        "<a>",
        "<!--",
        "<!---->",
        "<!-- >",
        "<![CDATA[",
        "<!",
        "<?",
        "<title>",
        "<title></",
        "</title ",
        "&",
        "&#",
        "&#1",
        "&a",
        "&notin",
        "a@",
        "a@b",
        "a@b.",
        "a.",
        ".",
        "-",
        "@",
        "a",
        "1",
        "_",
        " ",
        "http",
        "http://",
        "www.",
        "www. ",
        "jose.",
        "jose.ab",
        "jose ",
        "log ",
        "within 24 ",
        "a=",
        "='",
        " =",
        "/",
        "\u{345}",
        "\u{e9}",
    ];
    let openings = [
        "<a href=x>",
        "<a ",
        "<a b=\"",
        "<script>",
        "<title>",
        "&",
        "&#",
    ];
    let mut slow = String::new();
    let mut time = |start: &str, piece: &str, read: fn(&str)| {
        let text = start.to_owned() + &piece.repeat(LENGTH / piece.len());
        let clock = Instant::now();
        read(&text);
        if clock.elapsed() > Duration::from_secs(5) {
            writeln!(slow, "{start:?} then {piece:?}: {:?}", clock.elapsed()).unwrap();
        }
    };
    for piece in repeated {
        time("", piece, read_everything);
        for start in openings {
            time(start, piece, |text| drop(read_html(text)));
        }
    }
    assert!(slow.is_empty(), "{slow}");
}

/// 100 KB hide a loop that only compares or searches bytes, because the processor does it very fast.
/// `strip_suffix` once per attribute was such a loop: 2 MB took most of a minute, and now takes a
/// fraction of a second.
///
/// The test compares two lengths, so the speed of the machine does not matter. A text 8 times longer
/// takes about 8 times longer. With a loop inside a loop, it takes 64 times longer.
#[test]
fn many_small_steps_in_a_longer_text() {
    for (start, piece) in [
        ("<a ", "x "),
        ("", "<!---->"),
        ("", "www.a "),
        ("", "&amp;"),
    ] {
        let time = |length: usize| {
            let text = start.to_owned() + &piece.repeat(length / piece.len());
            let clock = Instant::now();
            let _ = urls_in_html(&text);
            clock.elapsed()
        };
        let short = time(250_000);
        let long = time(2_000_000);
        assert!(long < short * 24, "{piece:?}: {short:?}, then {long:?}");
    }
}
