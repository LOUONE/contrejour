import type { Strings } from '../i18n.ts';
import type { Report } from '../report.ts';
import './evidence.css';
import { visible } from './visible.ts';

type Props = {
  report: Report;
  strings: Strings;
  selected: string | null;
  onSelect: (evidence: string) => void;
  /** With the keyboard only. */
  onFocus: (evidence: string) => void;
};

export function EvidenceList({ report, strings, selected, onSelect, onFocus }: Props) {
  return (
    <section className="evidence" data-testid="evidence">
      <h2>{strings.evidence}</h2>
      {report.evidence.length === 0 && <p>{strings.noEvidence}</p>}
      {report.evidence.length > 0 && (
        <ul>
          {report.evidence.map(({ id, strength, finding }) => {
            const { text, value } = strings.describe(finding);
            return (
              <li key={id}>
                <button
                  type="button"
                  data-strength={strength}
                  aria-pressed={id === selected}
                  onClick={() => onSelect(id)}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible')) onFocus(id);
                  }}
                >
                  <span className="evidence-text">{visible(text)}</span>{' '}
                  {value && <code>{visible(value)}</code>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
