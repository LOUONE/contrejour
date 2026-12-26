/**
 * What the engine tells the interface about one email. The Rust core builds the same shape, in
 * crates/core/src/report.rs, and tests on both sides compare them. The screen still shows the made-up
 * reports of examples.ts.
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
  /**
   * `shown` is the domain that the link names, or its text. Empty when the link is a picture. Weak when
   * the text of the link already shows this very address, strong otherwise.
   */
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
  /**
   * `2026-10-29T10:00:00+01:00`, or `Z` for a zero offset: the clock of the sender. Without an offset
   * when the email gives no zone that we know. Empty when there is no date, or an impossible one.
   */
  date: string;
  blocks: Block[];
  /**
   * The attached files, by name. Their content is never shown. At most 20, and a name may be empty.
   */
  files?: { name: string; evidence?: string }[];
  /** Something was too long, and its end is not here: the text, a name, or the list of files. */
  cut?: true;
};

/** For the technical details. The numbers are rounded. */
export type Details = {
  score: number;
  margin: number;
  /**
   * How much each feature of the model moved the margin, up or down. The strongest first, 12 at most.
   * Many small ones are missing, and so are the words that the email does not have.
   */
  contributions: Contribution[];
};

/** A piece of text of the email, as it is written there. */
export type TextFeature =
  /** A word, or two words in a row. */
  | 'text:word'
  /** A few characters in a row, inside one word. */
  | 'text:letters';

/**
 * `feature` is a name of ours, never a text of the email: `urls__url_count`, `headers__hdr_date_missing`.
 * The model reads every link as one same word, every address as another one, and every number as a zero.
 * The terms with one of them are added up in `text:link`, `text:address` and `text:number`.
 *
 * `term` comes from the email, like every other string: `{ feature: 'text:word', term: 'verify' }`.
 */
export type Contribution =
  | { feature: TextFeature; term: string; value: number }
  | { feature: string; term?: undefined; value: number };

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
  /** Missing in the made-up examples, or when the model does not fit the core. */
  details?: Details;
};
