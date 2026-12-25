import type { Strings } from '../i18n.ts';
import type { Block, Report, Segment } from '../report.ts';
import { Passage, type Passages, Truth } from './Passage.tsx';
import './sheet.css';
import { visible } from './visible.ts';

type Props = { report: Report; strings: Strings; passages: Passages };

/** The email, as text only. A link is never an <a>, and an image is never loaded. */
export function Sheet({ report, strings, passages }: Props) {
  const { from, subject, date, blocks } = report.sheet;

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

  return (
    <div className="print">
      <div className="head">
        <Passage {...about(from.evidence)} className="from">
          {visible(from.name)}
        </Passage>
        <p className="date">{visible(date)}</p>
        <Truth {...about(from.evidence)} label={strings.sentFrom} host={from.host} />
        <p className="subject">{visible(subject)}</p>
      </div>
      {blocks.map(renderBlock)}
    </div>
  );
}
