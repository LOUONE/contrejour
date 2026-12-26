import type { Strings } from '../i18n.ts';
import './light-button.css';

type Props = { allLit: boolean; strings: Strings; onLight: () => void };

/** Spreads the light over the whole sheet, or takes it back. On a phone it floats near the thumb. */
export function LightButton({ allLit, strings, onLight }: Props) {
  return (
    <button type="button" className="light-button" aria-keyshortcuts="L" onClick={onLight}>
      {allLit ? strings.layFlat : strings.holdToLight}
      <span aria-hidden="true">
        <kbd>L</kbd>
      </span>
    </button>
  );
}
