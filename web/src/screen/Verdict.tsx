import type { Strings } from '../i18n.ts';
import type { Level, Report } from '../report.ts';
import './verdict.css';
import { visible } from './visible.ts';

/** Colour never speaks alone: no entry, give way, or an empty ring. */
function Shape({ level }: { level: Level }) {
  return (
    <svg className="shape" viewBox="0 0 48 48" aria-hidden="true">
      {level === 'alert' && (
        <>
          <circle cx="24" cy="24" r="22" fill="currentColor" />
          <rect className="shape-bar" x="11" y="19.5" width="26" height="9" />
        </>
      )}
      {level === 'doubt' && <path className="shape-line" d="M6 9h36L24 41Z" />}
      {level === 'nothing' && <circle className="shape-line" cx="24" cy="24" r="19" />}
    </svg>
  );
}

export function Verdict({ report, strings }: { report: Report; strings: Strings }) {
  const main = report.evidence.find(({ id }) => id === report.main)?.finding;
  const why = main ? visible(strings.why(main)) : strings.nothingWhy;
  const act = main ? visible(strings.act(main)) : strings.nothingAct;
  return (
    <section className="verdict" data-testid="verdict" data-level={report.level} aria-live="polite">
      <Shape level={report.level} />
      <h2>{strings.title[report.level]}</h2>
      <p className="why">{why}</p>
      <p className="act">{act}</p>
    </section>
  );
}
