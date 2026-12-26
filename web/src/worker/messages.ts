// The messages between the page and the worker. Both sides import this file, types only.

import type { Report } from '../report.ts';

/** The first message. The worker has no way to load these by itself. */
export type StartRequest = {
  type: 'start';
  /** model.json, as text. */
  model: string;
  /** vocab.bin, in base64. */
  vocabulary: string;
};

export type AnalyseRequest = {
  type: 'analyse';
  /** Transferred, not copied: the page can no longer read it once sent. */
  bytes: ArrayBuffer;
  /** The name of the file. It only helps to say what a file is when it is not an email. */
  name: string;
};

/** The file is something else. The worker is well, and goes on. */
export type Refusal = 'not-an-email' | 'outlook-format';

export type FailureReason = 'too-large' | 'timeout' | 'unreadable' | 'wasm-unavailable' | Refusal;

export type Ready = { type: 'ready'; initMs: number };
/**
 * `ms` is the time of the analysis, measured in the worker. `requests` is how many resources the
 * worker asked for since it received the email.
 */
export type Done = { type: 'done'; report: Report; ms: number; requests: number };
export type Failed = { type: 'failed'; reason: FailureReason };

export type WorkerResponse = Ready | Done | Failed;
