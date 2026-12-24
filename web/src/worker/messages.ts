// The messages between the page and the worker. Both sides import this file, types only.

/** What Rust returns, see crates/core/src/summary.rs. */
export type Summary = {
  from_name: string | null;
  from_address: string | null;
  subject: string | null;
  text_chars: number;
  html_chars: number;
  parts: number;
  attachments: Attachment[];
  bytes: number;
};

export type Attachment = {
  name: string | null;
  declared_type: string | null;
  size: number;
};

export type AnalyseRequest = {
  type: 'analyse';
  /** Transferred, not copied: the page can no longer read it once sent. */
  bytes: ArrayBuffer;
  /** Browsers round their timers, so a short parse is only measurable when repeated. */
  repeat: number;
};

export type FailureReason = 'too-large' | 'timeout' | 'unreadable' | 'wasm-unavailable';

export type Ready = { type: 'ready'; initMs: number };
/** `parseMs` is the average of the repeated parses. */
export type Done = { type: 'done'; summary: Summary; parseMs: number };
export type Failed = { type: 'failed'; reason: FailureReason };

export type WorkerResponse = Ready | Done | Failed;
