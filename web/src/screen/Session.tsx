import type { Strings } from '../i18n.ts';
import type { OpenedEmail } from '../state.ts';
import './session.css';
import { Sign } from './Sign.tsx';
import { shortName, visible } from './visible.ts';

type Props = {
  opened: readonly OpenedEmail[];
  /** The id of the email on the sheet, when it is one of these. */
  shown: number | null;
  strings: Strings;
  onShow: (id: number) => void;
};

/** The files opened since the page was. Nothing is stored. */
export function Session({ opened, shown, strings, onShow }: Props) {
  if (opened.length === 0) return null;
  return (
    <section className="session" data-testid="session">
      <h2>{strings.session}</h2>
      <ul>
        {opened.map(({ id, name, report }) => (
          <li key={id}>
            <button type="button" aria-pressed={id === shown} onClick={() => onShow(id)}>
              <Sign level={report.level} />
              <span className="for-screen-readers">{strings.level[report.level]}, </span>
              <span className="session-name">
                {report.sheet.subject.trim() ? visible(report.sheet.subject) : shortName(name)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p>{strings.sessionNote}</p>
    </section>
  );
}
