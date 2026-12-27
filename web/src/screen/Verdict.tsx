import type { Ref } from 'react';
import type { Strings } from '../i18n.ts';
import type { Level, Report } from '../report.ts';
import type { Failed } from '../state.ts';
import type { FailureReason } from '../worker/messages.ts';
import { Sign } from './Sign.tsx';
import './verdict.css';
import { shortName, visible } from './visible.ts';

/** The page moves the focus here when it opens a file, so that a screen reader says the title. */
type TitleRef = { titleRef?: Ref<HTMLHeadingElement> | undefined };

/** On the screen, the sign of the level takes the place of the full stop. */
function Title({ text, level, titleRef }: { text: string; level: Level } & TitleRef) {
  const words = text.replace(/\.$/, '').split(' ');
  const last = words.pop();
  return (
    <h2 ref={titleRef} tabIndex={-1}>
      <span aria-hidden="true">
        {words.join(' ')}{' '}
        <span className="last-word">
          {last}
          <Sign level={level} />
        </span>
      </span>
      <span className="for-screen-readers">{text}</span>
    </h2>
  );
}

type VerdictProps = {
  report: Report;
  strings: Strings;
  /** The focus goes to the title, so a screen reader must not read it a second time. */
  isFocused?: boolean;
} & TitleRef;

export function Verdict({ report, strings, isFocused = false, titleRef }: VerdictProps) {
  const { level, evidence } = report;
  const clues = evidence.length;
  // Without a suspicion, a weak piece stays in the list, and the screen says that this proves nothing.
  const main =
    level === 'nothing' ? undefined : evidence.find(({ id }) => id === report.main)?.finding;
  const hasFewClues = level === 'nothing' && clues > 0;
  const title = hasFewClues ? strings.fewClues.title : strings.title[level];
  const nothingWhy = hasFewClues ? strings.fewClues.why(clues) : strings.nothingWhy;
  return (
    <section
      className="verdict"
      data-testid="verdict"
      data-level={level}
      aria-live={isFocused ? 'off' : 'polite'}
    >
      <Title text={title} level={level} titleRef={titleRef} />
      <p className="why">{main ? visible(strings.why(main)) : nothingWhy}</p>
      <p className="act">{main ? visible(strings.act(main)) : strings.nothingAct}</p>
    </section>
  );
}

/** The failures where the reader has a file of another kind. */
const NEEDS_EML: readonly FailureReason[] = ['not-an-email', 'outlook-format'];

/** No sign here: a file that we cannot read is not good or bad news about an email. */
export function Failure({
  failed: { file, reason },
  strings,
  titleRef,
}: { failed: Failed; strings: Strings } & TitleRef) {
  const { title, why, act } = strings.failure[reason];
  return (
    <section className="verdict" data-testid="verdict" data-failure={reason}>
      <h2 ref={titleRef} tabIndex={-1}>
        {title}
      </h2>
      {/* Before the advice, which must stay last: the scene measures it. */}
      <code className="failed-file">{shortName(file)}</code>
      <p className="why">{why}</p>
      <p className="act">
        <span>{act}</span>
        {NEEDS_EML.includes(reason) && (
          <>
            {' '}
            <a href="#eml">{strings.links.eml}</a>
          </>
        )}
      </p>
    </section>
  );
}
