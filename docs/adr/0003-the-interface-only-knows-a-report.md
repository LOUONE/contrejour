# 0003: The interface only knows a Report

Date: 2026-12-25. Status: accepted.

## Context

Phase 1 builds the main screen before the Rust core exists. The two must fit together in phase 4. The
core reads a file written by a possible attacker, and the interface speaks two languages.

## Choice

The core returns one object, a `Report` (`web/src/report.ts`), and the interface shows nothing else.

- **Facts, not sentences.** The core says `{ kind: 'link-to-ip', shown, host }`. The interface writes
  the sentence, in French or in English.
- **Text, never HTML.** The email arrives as blocks of text. A link is a text with the host it opens.
  An image is the host that would be contacted.
- **Positions by name.** Each piece of evidence has an id, and the text it is about carries the same
  id. The lamp uses it to find the passage.
- **The sheet shows what a mail client would show**, so the text of the HTML part when there is one.
  mailguard reads the plain text part instead. When the two differ, that is worth a piece of evidence:
  phase 3 decides how.

## Refused

- Sentences written by the core. Each new language would need a new WASM.
- The HTML of the email in a sandboxed iframe. It would look more like the original, but one mistake
  in the sandbox or in the CSP would run the code of the attacker.
- Character offsets in the raw file. They break as soon as the text is decoded.

## Consequences

- The screen can be built and tested without the core, with made-up reports.
- In phase 3 the Rust types must match `report.ts`. A test will read real reports with both.
- The sheet does not look exactly like the original email. Colours, tables and logos are lost.
