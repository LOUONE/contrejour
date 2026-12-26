/**
 * What the engine tells the interface about one email. In phase 1 the reports are made up, see
 * examples.ts. In phase 3 the Rust core will build them, with this shape.
 *
 * Every string in a report except the ids comes from the email, so from a possible attacker. It is
 * shown as text, never as HTML, and a link is never clickable.
 */

/** There is no "safe" level, on purpose. */
export type Level = 'alert' | 'doubt' | 'nothing';

export type Strength = 'strong' | 'weak';

/** A fact, without a sentence: the interface writes the sentence in the reader's language. */
export type Finding =
  | { kind: 'brand-mismatch'; brand: string; address: string }
  | { kind: 'link-to-ip'; shown: string; host: string }
  | { kind: 'link-elsewhere'; shown: string; host: string }
  | { kind: 'deadline'; hours: number }
  | { kind: 'remote-image'; host: string };

export type Evidence = { id: string; strength: Strength; finding: Finding };

/** A run of text. `leadsTo` makes it a link, and holds the host it really opens. */
export type Segment = { text: string; leadsTo?: string; evidence?: string };

export type Block =
  | { type: 'paragraph'; segments: Segment[] }
  /** Never loaded. `host` is the server that would learn the email was opened. */
  | { type: 'image'; host: string; evidence?: string };

export type Sheet = {
  from: { name: string; host: string; evidence?: string };
  subject: string;
  date: string;
  blocks: Block[];
};

export type Report = {
  level: Level;
  /** The id of the evidence that explains the level best, or null when nothing was found. */
  main: string | null;
  /** The most useful first. */
  evidence: Evidence[];
  sheet: Sheet;
  /** 32 hexadecimal digits that depend on the email only. They draw the pattern of its envelope. */
  fingerprint: string;
};
