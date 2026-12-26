import type { Language, Strings } from '../i18n.ts';
import './header.css';
import { LANGUAGES } from './options.ts';

type Props = { lang: Language; strings: Strings; onLanguage: (lang: Language) => void };

/** A square sheet over a round sun, lighter where they overlap. index.html has the same drawing. */
function Mark() {
  return (
    <svg className="mark" viewBox="0 0 30 26" aria-hidden="true">
      <circle className="mark-sun" cx="19" cy="11" r="10" />
      <path className="mark-sheet" d="M1 6h19v19H1Z" />
      <path className="mark-through" d="M20 6v15A10 10 0 0 1 10.4 6Z" />
    </svg>
  );
}

export function Header({ lang, strings, onLanguage }: Props) {
  return (
    <header className="header">
      <h1>
        <Mark />
        Contrejour
      </h1>
      <p className="lead">{strings.lead}</p>
      <fieldset className="languages">
        <legend className="for-screen-readers">{strings.language}</legend>
        {LANGUAGES.map((code) => (
          <button
            key={code}
            type="button"
            className="choice"
            lang={code}
            aria-pressed={code === lang}
            onClick={() => onLanguage(code)}
          >
            {code.toUpperCase()}
          </button>
        ))}
      </fieldset>
    </header>
  );
}
