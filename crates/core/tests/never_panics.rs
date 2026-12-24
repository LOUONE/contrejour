//! Property tests: proptest invents inputs, like Hypothesis in Python.
//! A panic anywhere in the parser fails the test, and proptest then shrinks the input.

use contrejour_core::summarise;
use proptest::collection::vec;
use proptest::prelude::*;

const HEADER: &[u8] = b"From: A <a@b.example>\r\nSubject: =?UTF-8?Q?=C3=A9?=\r\n\
    Content-Type: multipart/mixed; boundary=b\r\n\r\n";

/// Random bytes almost never contain a valid boundary, so we also mix in real pieces of email.
fn piece() -> impl Strategy<Value = Vec<u8>> {
    let known = prop::sample::select(vec![
        &b"--b\r\n"[..],
        b"--b--\r\n",
        b"\r\n",
        b"\n",
        b"Content-Type: text/plain; charset=utf-7\r\n",
        b"Content-Type: text/html; charset=iso-8859-1\r\n",
        b"Content-Type: multipart/alternative; boundary=b\r\n",
        b"Content-Type: message/rfc822\r\n",
        b"Content-Transfer-Encoding: base64\r\n",
        b"Content-Transfer-Encoding: quoted-printable\r\n",
        b"Content-Disposition: attachment; filename*0*=utf-8''%C3",
        b"From: =?utf-8?B?",
        b"<p>=\r\n",
    ])
    .prop_map(<[u8]>::to_vec);
    prop_oneof![3 => known, 1 => vec(any::<u8>(), 0..40)]
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2_000))]

    #[test]
    fn on_any_bytes(raw in vec(any::<u8>(), 0..2_000)) {
        prop_assert_eq!(summarise(&raw).bytes, raw.len());
    }

    #[test]
    fn on_any_bytes_after_a_header(body in vec(any::<u8>(), 0..2_000)) {
        let raw = [HEADER, &body].concat();
        prop_assert_eq!(summarise(&raw).bytes, raw.len());
    }

    #[test]
    fn on_shuffled_pieces_of_email(pieces in vec(piece(), 0..40)) {
        let raw = [HEADER, &pieces.concat()].concat();
        prop_assert_eq!(summarise(&raw).bytes, raw.len());
    }
}
