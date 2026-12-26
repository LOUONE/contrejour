//! The survey, run like a person runs it, on made-up mail.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

/// A folder of its own for each test, deleted at the end.
struct Folder(PathBuf);

impl Folder {
    fn new(name: &str) -> Self {
        let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).unwrap();
        Self(path)
    }

    fn write(&self, name: &str, content: &[u8]) -> PathBuf {
        let path = self.0.join(name);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, content).unwrap();
        path
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn survey(arguments: &[&Path]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_contrejour-cli"))
        .arg("survey")
        .args(arguments)
        .output()
        .unwrap()
}

/// Everything that appears in the terminal, errors included.
fn printed(output: &Output) -> String {
    let text = [output.stdout.as_slice(), &output.stderr].concat();
    String::from_utf8(text).unwrap()
}

/// The number after `name`, in the first line that starts with it.
fn count(text: &str, name: &str) -> usize {
    let rest = text.lines().find_map(|line| line.strip_prefix(name));
    let number = rest.unwrap().split_whitespace().next().unwrap();
    number.parse().unwrap()
}

/// Nearly every word is unusual, so finding one in the output can only mean a leak.
fn trap(n: usize) -> String {
    format!(
        "From: \"PayPal Zyxwoman{n}\" <Qwertzuiop{n}@Vraxblorp{n}.example>\r\n\
         To: jklmnop{n}@grumfeld.example\r\n\
         Reply-To: wibblefax{n}@snorkwell.example\r\n\
         Subject: Flibbertigibbet{n} quokkadance\r\n\
         Date: Thu, 29 Oct 2026 10:00:00 +0200\r\n\
         Message-ID: <mumblecrust{n}@vraxblorp.example>\r\n\
         MIME-Version: 1.0\r\n\
         Content-Type: multipart/mixed; boundary=\"borborygmus{n}\"\r\n\r\n\
         --borborygmus{n}\r\nContent-Type: text/html\r\n\r\n\
         <p>Your skedaddle{n} is suspended. Please verify your password within 24 hours: \
         <a href='http://198.51.100.23/lollygag{n}'>www.taradiddle{n}.example</a></p>\r\n\
         --borborygmus{n}\r\nContent-Type: application/pdf\r\n\
         Content-Disposition: attachment; filename=\"gobbledygook{n}.pdf.exe\"\r\n\r\n\
         collywobbles{n}\r\n\
         --borborygmus{n}--\r\n"
    )
}

/// The words of a text that are long enough to be recognised.
fn words(text: &str) -> BTreeSet<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|word| word.chars().count() >= 5)
        .map(str::to_lowercase)
        .collect()
}

#[test]
fn nothing_of_the_mail_leaves_the_program() {
    let folder = Folder::new("quizzaciously");
    let mut inputs =
        vec!["quizzaciously discombobulate gardyloo flummox rigmarole 198.51.100.23".to_owned()];
    for n in 0..4 {
        let name = format!("kerfuffle{n}/bumfuzzle{n}.eml");
        folder.write(&name, trap(n).as_bytes());
        inputs.extend([name, trap(n)]);
    }
    // Files that go wrong, because an error is where a name slips out.
    let broken = [
        ("cattywampus.eml", &b""[..]),
        (
            "lickspittle.eml",
            b"snollygoster widdershins\n\nno header here",
        ),
        ("hullabaloo.eml", b"\xff\xfe\x00\x00 brouhaha \x80"),
        ("whippersnap.mbox", b"nincompoop ragamuffin\n"),
    ];
    for (name, content) in broken {
        folder.write(name, content);
        inputs.push(name.to_owned());
        inputs.push(String::from_utf8_lossy(content).into_owned());
    }

    let whole = survey(&[Path::new("--split"), &folder.0]);
    let missing = survey(&[&folder.0.join("discombobulate.eml")]);
    let other_file = folder.write("gardyloo/flummox.txt", b"");
    let nothing = survey(&[other_file.parent().unwrap()]);
    let wrong_option = survey(&[Path::new("--rigmarole"), &folder.0]);

    let text = printed(&whole);
    assert!(whole.status.success(), "{text}");
    assert_eq!(count(&text, "messages read:"), 4, "{text}");
    assert_eq!(count(&text, "could not be read:"), 4, "{text}");
    assert_eq!(printed(&missing), "path number 1 cannot be opened\n");
    assert_eq!(printed(&nothing), "there is no .eml or .mbox file there\n");
    for output in [&missing, &nothing, &wrong_option] {
        assert_eq!(output.status.code(), Some(1));
    }

    let mut secrets = words(&inputs.join(" "));
    // Two names of headers that are also words of ours: `reply-elsewhere` is a kind of evidence.
    secrets.remove("message");
    secrets.remove("reply");
    assert!(secrets.len() > 50 && secrets.contains("skedaddle3"));
    secrets.insert("198.51".to_owned());
    for output in [&whole, &missing, &nothing, &wrong_option] {
        let text = printed(output).to_lowercase();
        for secret in &secrets {
            assert!(!text.contains(secret), "{secret} leaves the program");
        }
    }
}

fn plain(sender: &str) -> String {
    format!("From: {sender}\nSubject: x\n\nHello\n")
}

#[test]
fn the_totals_are_right() {
    let folder = Folder::new("totals");
    folder.write("one.eml", trap(1).as_bytes());
    folder.write("deep/er/two.EML", plain("ana@a.example").as_bytes());
    folder.write("ignored.txt", trap(2).as_bytes());
    let from = "From x@xxx Thu Oct 29 10:00:00 +0000 2026\n";
    let html = "From: b@b.example\nContent-Type: text/html\n\n\
        <a href='http://198.51.100.23/'>Open</a>\n";
    let hello = plain("ana@a.example");
    let mbox = folder.write(
        "all.mbox",
        format!("{from}{hello}\n{from}{html}\n{from}{hello}\n").as_bytes(),
    );

    let text = printed(&survey(&[&folder.0]));
    assert_eq!(count(&text, "messages read:"), 5, "{text}");
    assert_eq!(count(&text, "could not be read:"), 0, "{text}");
    let levels = ["alert ", "doubt ", "nothing "].map(|level| count(&text, level));
    assert_eq!(levels, [2, 0, 3], "{text}");
    assert_eq!(count(&text, "link-to-ip"), 2, "{text}");
    assert_eq!(count(&text, "brand-mismatch"), 1, "{text}");
    assert!(!text.contains("HALF"));

    let read = |paths: &[&Path]| count(&printed(&survey(paths)), "messages read:");
    assert_eq!(read(&[&mbox]), 3);
    assert_eq!(read(&[&mbox, &mbox]), 6);
}

/// Every message of a sender goes to the same half, and the halves add up.
#[test]
fn the_halves_are_cut_by_sender() {
    let folder = Folder::new("halves");
    for n in 0..40 {
        // Ten senders with four messages each, half of them in capitals.
        let sender = format!("person{}@a.example", n % 10);
        let sender = if n < 20 {
            sender.to_uppercase()
        } else {
            sender
        };
        folder.write(&format!("{n}.eml"), plain(&sender).as_bytes());
    }
    let text = printed(&survey(&[&folder.0, Path::new("--split")]));
    let parts: Vec<&str> = text.split(" HALF OF THE SENDERS").collect();
    let [all, first, second] = parts[..] else {
        panic!("{text}");
    };
    let [all, first, second] = [all, first, second].map(|it| count(it, "messages read:"));
    assert_eq!((all, first + second), (40, 40));
    assert!(first > 0 && second > 0 && first % 4 == 0, "{first}");
}
