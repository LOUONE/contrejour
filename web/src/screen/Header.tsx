import type { Language, Strings } from '../i18n.ts';
import { LANGUAGES } from './options.ts';

type Props = { lang: Language; strings: Strings; onLanguage: (lang: Language) => void };

export function Header({ lang, strings, onLanguage }: Props) {
  return (
    <header className="header">
      <h1>
        Contre<span>jour</span>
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
