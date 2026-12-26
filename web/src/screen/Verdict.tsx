import type { Strings } from '../i18n.ts';
import type { Level, Report } from '../report.ts';
import { Sign } from './Sign.tsx';
import './verdict.css';
import { visible } from './visible.ts';

/** On the screen, the sign of the level takes the place of the full stop. */
function Title({ text, level }: { text: string; level: Level }) {
  const words = text.replace(/\.$/, '').split(' ');
  const last = words.pop();
  return (
    <h2>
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

export function Verdict({ report, strings }: { report: Report; strings: Strings }) {
  // Without a suspicion, a weak piece stays in the list, and the screen says that this proves nothing.
  const main =
    report.level === 'nothing'
      ? undefined
      : report.evidence.find(({ id }) => id === report.main)?.finding;
  const why = main ? visible(strings.why(main)) : strings.nothingWhy;
  const act = main ? visible(strings.act(main)) : strings.nothingAct;
  return (
    <section className="verdict" data-testid="verdict" data-level={report.level} aria-live="polite">
      <Title text={strings.title[report.level]} level={report.level} />
      <p className="why">{why}</p>
      <p className="act">{act}</p>
    </section>
  );
}
