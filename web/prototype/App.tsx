import { type ChangeEvent, type ReactNode, useEffect, useState } from 'react';
import type { Analyser } from '../src/analyser.ts';
import type { Attachment, Done, FailureReason, Summary } from '../src/worker/messages.ts';
import { EXAMPLE_EMAIL } from './example.ts';
import {
  EXAMPLE_RUNS,
  failures,
  formatBytes,
  formatCount,
  formatMs,
  formatShortMs,
  strings,
} from './strings.ts';

/**
 * iOS greys out .eml files when no installed app declares that type. The last entry means "any
 * file": the user can pick the email, and the engine deals with the rest.
 */
const ACCEPTED_FILES = '.eml,message/rfc822,application/octet-stream';

type Startup = { totalMs: number; initMs: number };
type Reading = { result: Done; runs: number };

export function App({ analyser }: { analyser: Analyser }) {
  const [startup, setStartup] = useState<Startup | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [failure, setFailure] = useState<FailureReason | null>(null);

  useEffect(() => {
    analyser.started.then((result) => {
      if (result.type === 'failed') setFailure(result.reason);
      // performance.now() counts from the start of the navigation.
      else setStartup({ totalMs: performance.now(), initMs: result.initMs });
    });
  }, [analyser]);

  async function analyse(email: Blob, runs: number) {
    const result = await analyser.analyse(email, runs);
    setReading(result.type === 'done' ? { result, runs } : null);
    setFailure(result.type === 'failed' ? result.reason : null);
  }

  function analyseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) analyse(file, 1);
  }

  return (
    <main>
      <h1>{strings.title}</h1>
      <p>{strings.intro}</p>

      <button type="button" onClick={() => analyse(new Blob([EXAMPLE_EMAIL]), EXAMPLE_RUNS)}>
        {strings.analyseExample}
      </button>
      <label htmlFor="file">{strings.chooseFile}</label>
      <input id="file" type="file" accept={ACCEPTED_FILES} onChange={analyseFile} />

      <section className="result" aria-live="polite">
        <h2>{strings.resultTitle}</h2>
        {failure && <p>{failures[failure]}</p>}
        {reading && <SummaryList summary={reading.result.summary} />}
        {!failure && !reading && <p className="secondary">{strings.noResult}</p>}
      </section>

      <section>
        <h2>{strings.metricsTitle}</h2>
        <dl>
          <Row label={strings.startup}>{startup ? formatMs(startup.totalMs) : strings.pending}</Row>
          <Row label={strings.wasmInit}>
            {startup ? formatShortMs(startup.initMs) : strings.pending}
          </Row>
          <Row label={reading?.runs === 1 ? strings.parseOnce : strings.parseAverage}>
            {reading ? formatShortMs(reading.result.parseMs) : strings.pending}
          </Row>
          <Row label={strings.browser}>{navigator.userAgent}</Row>
        </dl>
      </section>
    </main>
  );
}

/** The email is untrusted. React escapes these strings, so they can only appear as text. */
function SummaryList({ summary }: { summary: Summary }) {
  return (
    <dl>
      <Row label={strings.senderName}>{summary.from_name ?? strings.absent}</Row>
      <Row label={strings.senderAddress}>{summary.from_address ?? strings.absent}</Row>
      <Row label={strings.subject}>{summary.subject ?? strings.absent}</Row>
      <Row label={strings.textChars}>{formatCount(summary.text_chars)}</Row>
      <Row label={strings.htmlChars}>{formatCount(summary.html_chars)}</Row>
      <Row label={strings.parts}>{formatCount(summary.parts)}</Row>
      <Row label={strings.attachments}>{describeAttachments(summary.attachments)}</Row>
      <Row label={strings.size}>{formatBytes(summary.bytes)}</Row>
    </dl>
  );
}

function describeAttachments(attachments: Attachment[]): string {
  if (attachments.length === 0) return strings.noAttachment;
  return attachments
    .map(({ name, size }) => `${name ?? strings.unnamedAttachment} (${formatBytes(size)})`)
    .join(', ');
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
