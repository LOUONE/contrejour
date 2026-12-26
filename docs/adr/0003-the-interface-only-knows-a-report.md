# 0003: The interface only knows a Report

Date: 2026-12-25. Status: accepted.

## Context

The main screen was built before the Rust core existed, and the two had to fit together later. The core
reads a file written by a possible attacker, and the interface speaks two languages.

## Choice

The core returns one object, a `Report` (`web/src/report.ts`), and the interface shows nothing else.

- **Facts, not sentences.** The core says `{ kind: 'link-to-ip', shown, host }`. The interface writes
  the sentence, in French or in English.
- **Text, never HTML.** The email arrives as blocks of text. A link is a text with the host it opens.
  An image is the host that would be contacted.
- **Positions by name.** Each piece of evidence has an id, and the text it is about carries the same
  id. The lamp uses it to find the passage.
- **The sheet shows what a mail client would show**, so the text of the HTML part when there is one.
  The model reads the plain text part instead, like mailguard. An email where the two parts say
  different things gets no evidence for it today.

## Refused

- Sentences written by the core. Each new language would need a new WASM.
- The HTML of the email in a sandboxed iframe. It would look more like the original, but one mistake
  in the sandbox or in the CSP would run the code of the attacker.
- Character offsets in the raw file. They break as soon as the text is decoded.

## Consequences

- The screen could be built and tested without the core, with made-up reports.
- The Rust types must match `report.ts`. A test reads the same reports with both.
- The sheet does not look exactly like the original email. Colours, tables and logos are lost.
