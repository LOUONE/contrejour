/**
 * What the engine tells the interface about one email. The Rust core builds the same shape, in
 * crates/core/src/report.rs, and tests on both sides compare them.
 *
 * Every string in a report except the ids comes from the email, so from a possible attacker. It is
 * shown as text, never as HTML, and a link is never clickable.
 */

/** There is no "safe" level, on purpose. */
export type Level = 'alert' | 'doubt' | 'nothing';

export type Strength = 'strong' | 'weak';

/** What an email asks for. */
export type Secret = 'password' | 'card' | 'code' | 'identity';

/**
 * A fact, without a sentence: the interface writes the sentence in the reader's language.
 * The most useful kind comes first.
 */
export type Finding =
  | { kind: 'brand-mismatch'; brand: string; address: string }
  /** `shown` is the domain that the link names, or its text. Empty when the link is a picture. */
  | { kind: 'link-to-ip'; shown: string; host: string }
  /** `decoy` stands before the `@` of the link. */
  | { kind: 'link-with-decoy'; decoy: string; host: string }
  /** `shown` and `real` are extensions, like `pdf` and `exe`. `name` may be empty. */
  | { kind: 'disguised-file'; name: string; shown: string; real: string }
  | { kind: 'link-elsewhere'; shown: string; host: string }
  | { kind: 'unverified-sender' }
  | { kind: 'asks-secrets'; what: Secret }
  | { kind: 'deadline'; hours: number }
  | { kind: 'reply-elsewhere'; address: string }
  | { kind: 'known-wording' }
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
  /** Only when a reply would go to another address than the sender's. */
  replyTo?: { address: string; evidence?: string };
  subject: string;
  /** ISO 8601 with an offset, or empty. */
  date: string;
  blocks: Block[];
  /** The attached files, by name. Their content is never read. */
  files?: { name: string; evidence?: string }[];
  /** The email was too long, and its end is not here. */
  cut?: true;
};

/** For the technical details. The numbers are rounded. */
export type Details = {
  score: number;
  margin: number;
  /** The strongest first. How much each feature of the model moved the margin, up or down. */
  contributions: { feature: string; value: number }[];
};

export type Report = {
  level: Level;
  /**
   * The id of the most useful evidence, or null when the list is empty. At the level `nothing`, the
   * verdict does not use it.
   */
  main: string | null;
  /** The most useful first. */
  evidence: Evidence[];
  sheet: Sheet;
  /** 32 hexadecimal digits that depend on the email only. They draw the pattern of its envelope. */
  fingerprint: string;
  /** Missing when the model does not fit the core. */
  details?: Details;
};
