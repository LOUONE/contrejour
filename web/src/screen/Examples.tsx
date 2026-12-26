import type { ExampleName } from '../examples.ts';
import type { Strings } from '../i18n.ts';
import { EMAILS } from './options.ts';

type Props = {
  /** Null when a file is on the sheet. */
  email: ExampleName | null;
  strings: Strings;
  canRead: boolean;
  onEmail: (email: ExampleName) => void;
  /** Opens the file picker. */
  onOpen: () => void;
};

/** On a wide screen, header.css puts this row in the header. */
export function Examples({ email, strings, canRead, onEmail, onOpen }: Props) {
  return (
    <div className="examples">
      <fieldset>
        <legend className="for-screen-readers">{strings.examples}</legend>
        {EMAILS.map((name) => (
          <button
            key={name}
            type="button"
            className="choice"
            aria-pressed={name === email}
            onClick={() => onEmail(name)}
          >
            {strings.exampleNames[name]}
          </button>
        ))}
      </fieldset>
      <button type="button" className="open-yours" disabled={!canRead} onClick={onOpen}>
        {strings.openYours}
      </button>
    </div>
  );
}
