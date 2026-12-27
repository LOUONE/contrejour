import type { Strings } from '../i18n.ts';
import type { Contribution, Details as TechnicalDetails } from '../report.ts';
import { HIGH, LOW } from '../thresholds.ts';
import './details.css';
import { visible } from './visible.ts';

/** The core sends twice as many. The next ones weigh little. */
const SHOWN = 6;

type Props = {
  details: TechnicalDetails;
  strings: Strings;
  /** How long the core took, in milliseconds. Null for an example: it was read at build time. */
  ms: number | null;
};

/** The names of the features, in the language of the reader. */
const nameOf = ({ feature }: Contribution, { features }: Strings['details']): string =>
  (features as Record<string, string>)[feature] ?? feature;

/** What the model thinks, for the curious. Closed, because the verdict does not come from here. */
export function Details({ details, strings, ms }: Props) {
  const texts = strings.details;
  const strongest = details.contributions.slice(0, SHOWN);
  const longest = Math.max(...strongest.map(({ value }) => Math.abs(value)));
  return (
    <details className="technical" data-testid="details">
      <summary>{texts.title}</summary>
      <p>
        {texts.score(details.score, LOW, HIGH)} {texts.neverEnough}
      </p>
      {strongest.length > 0 && (
        <>
          <h3>{texts.weights}</h3>
          <p className="directions" aria-hidden="true">
            <span>{texts.away}</span>
            <span>{texts.towards}</span>
          </p>
          <ul>
            {strongest.map((contribution, index) => {
              const { term, value } = contribution;
              const width = (100 * Math.abs(value)) / longest;
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: two terms can read the same, and the list never moves.
                <li key={index}>
                  {nameOf(contribution, texts)} {term && <code>{visible(term)}</code>}
                  <span className="for-screen-readers">
                    , {value > 0 ? texts.towards : texts.away}, {texts.weight(Math.abs(value))}
                  </span>
                  <svg viewBox="-100 0 200 5" preserveAspectRatio="none" aria-hidden="true">
                    <path className="axis" d="M-100 2.5H100M0 0V5" />
                    <rect x={value > 0 ? 0 : -width} width={width} height="5" />
                  </svg>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p>{ms === null ? texts.readAtBuild : texts.readIn(ms)}</p>
    </details>
  );
}
