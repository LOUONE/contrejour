import type { Strings } from '../i18n.ts';
import type { Block, Report, Segment } from '../report.ts';
import { formatDate } from './date.ts';
import { Passage, type Passages, Truth } from './Passage.tsx';
import './sheet.css';
import { visible } from './visible.ts';

type Props = { report: Report; strings: Strings; passages: Passages };

const hasText = (block: Block) =>
  block.type === 'paragraph' && block.segments.some(({ text }) => text.trim() !== '');

/** What to say when an email has no text. Null when it has some. */
function withoutText({ blocks, files }: Report['sheet'], strings: Strings): string | null {
  if (blocks.some(hasText)) return null;
  if (blocks.some(({ type }) => type === 'image')) return strings.onlyImages;
  return files?.length ? strings.onlyFiles : strings.empty;
}

function PaperClip() {
  return (
    <svg className="paper-clip" viewBox="0 0 16 20" aria-hidden="true">
      <path d="M4 6v8.5a4 4 0 0 0 8 0V4.5a2.7 2.7 0 0 0-5.4 0V14a1.3 1.3 0 0 0 2.6 0V6" />
    </svg>
  );
}

/** The email, as text only. A link is never an <a>, and an image is never loaded. */
export function Sheet({ report, strings, passages }: Props) {
  const { from, replyTo, subject, blocks, files = [], cut } = report.sheet;
  const date = formatDate(report.sheet.date, strings.code, new Date().getFullYear());
  const note = withoutText(report.sheet, strings);

  /** What Passage and Truth both need to know about a piece of evidence. */
  const about = (evidence: string | undefined) => ({
    passages,
    evidence,
    strength: report.evidence.find(({ id }) => id === evidence)?.strength,
  });

  function renderSegment({ text, leadsTo, evidence }: Segment, index: number) {
    if (leadsTo) {
      return (
        <span className="link" key={index}>
          <Passage {...about(evidence)} className="link-text">
            {visible(text)}
          </Passage>
          <Truth {...about(evidence)} label={strings.leadsTo} host={leadsTo} />
        </span>
      );
    }
    if (evidence) {
      return (
        <Passage {...about(evidence)} className="quote" isSpot key={index}>
          {visible(text)}
        </Passage>
      );
    }
    return visible(text);
  }

  function renderBlock(block: Block, index: number) {
    if (block.type === 'image') {
      return (
        <Passage {...about(block.evidence)} className="image" key={index}>
          <Truth {...about(block.evidence)} label={strings.wouldNotify} host={block.host} />
        </Passage>
      );
    }
    return <p key={index}>{block.segments.map(renderSegment)}</p>;
  }

  function renderFile({ name, evidence }: { name: string; evidence?: string }, index: number) {
    const finding = report.evidence.find(({ id }) => id === evidence)?.finding;
    const truth = finding?.kind === 'disguised-file' ? strings.really(finding.real) : null;
    return (
      <li key={index}>
        <PaperClip />
        <Passage {...about(evidence)} className="file-name" isSpot={!truth}>
          {name ? visible(name) : strings.noFileName}
        </Passage>
        {truth && <Truth {...about(evidence)} label={truth.label} host={truth.value} />}
      </li>
    );
  }

  const nobody = from.host ? strings.noName : strings.noSender;
  return (
    <div className="print">
      <div className="head">
        <Passage {...about(from.evidence)} className="from">
          {from.name ? visible(from.name) : nobody}
        </Passage>
        {date && <p className="date">{date}</p>}
        {from.host && <Truth {...about(from.evidence)} label={strings.sentFrom} host={from.host} />}
        {replyTo && (
          <Truth {...about(replyTo.evidence)} label={strings.replyGoesTo} host={replyTo.address} />
        )}
        <p className="subject" data-missing={!subject.trim() || undefined}>
          {subject.trim() ? visible(subject) : strings.noSubject}
        </p>
      </div>
      {blocks.map(renderBlock)}
      {note && <p className="note">{note}</p>}
      {cut && <p className="note">{strings.cut}</p>}
      {files.length > 0 && <ul className="files">{files.map(renderFile)}</ul>}
    </div>
  );
}
