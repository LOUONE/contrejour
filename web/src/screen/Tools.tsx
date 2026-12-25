import type { ExampleName } from '../examples.ts';
import type { Strings } from '../i18n.ts';
import { EMAILS, type Options } from './options.ts';
import './tools.css';

type Props = {
  options: Options;
  strings: Strings;
  onEmail: (email: ExampleName) => void;
  onLight: () => void;
};

/** The row above the sheet. On a phone, the CSS fixes the light button at the bottom. */
export function Tools({ options, strings, onEmail, onLight }: Props) {
  return (
    <div className="tools">
      <fieldset className="examples">
        <legend className="for-screen-readers">{strings.examples}</legend>
        {EMAILS.map((name) => (
          <button
            key={name}
            type="button"
            className="choice"
            aria-pressed={name === options.email}
            onClick={() => onEmail(name)}
          >
            {strings.exampleNames[name]}
          </button>
        ))}
      </fieldset>
      <button type="button" className="light-button" aria-keyshortcuts="L" onClick={onLight}>
        {options.allLit ? strings.layFlat : strings.holdToLight}
        <span aria-hidden="true">
          <kbd>L</kbd>
        </span>
      </button>
    </div>
  );
}
