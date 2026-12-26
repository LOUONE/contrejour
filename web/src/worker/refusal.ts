import type { Refusal } from './messages.ts';

/** The headers that mail programs write. One of them is enough. */
const KNOWN_HEADERS = new Set(
  `from sender to cc bcc reply-to subject date message-id in-reply-to references return-path received
  delivered-to mime-version content-type content-transfer-encoding dkim-signature
  authentication-results list-id list-unsubscribe`.split(/\s+/),
);

/** The headers come first, so there is no need to read a whole film. */
const HEAD_BYTES = 256 * 1024;

/** How Outlook files start. Old Word and Excel files start the same way. */
const OUTLOOK = [0xd0, 0xcf, 0x11, 0xe0];

/**
 * Says why a file is not an email, or null when it can be one.
 *
 * The core reads any bytes, and would find nothing wrong with a photo. The rule: an email starts with
 * lines like `Name: value`, and one of the names is known. The first line of another kind ends the
 * headers, as in the core.
 */
export function refusal(bytes: Uint8Array, fileName: string): Refusal | null {
  if (OUTLOOK.every((byte, i) => bytes[i] === byte) && /\.msg$/i.test(fileName)) {
    return 'outlook-format';
  }
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, HEAD_BYTES));
  for (const [i, line] of head.split(/\r\n|\r|\n/).entries()) {
    // A long header goes on after a space. A mailbox starts with a line like "From camille Mon Jan 4".
    if (i > 0 && /^[ \t]/.test(line)) continue;
    if (i === 0 && line.startsWith('From ')) continue;
    const name = /^([!-9;-~]+)[ \t]*:/.exec(line)?.[1];
    if (!name) break;
    if (KNOWN_HEADERS.has(name.toLowerCase())) return null;
  }
  return 'not-an-email';
}
