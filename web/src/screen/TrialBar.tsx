import type { Strings } from '../i18n.ts';
import { FONT_SETS, LAMPS, type Options } from './options.ts';
import './trial-bar.css';

type Props = {
  options: Options;
  strings: Strings;
  onChange: (part: Partial<Options>) => void;
};

/** Only to compare the versions. To delete after the choice, with its CSS file. */
export function TrialBar({ options, strings, onChange }: Props) {
  return (
    <aside className="trial-bar" data-testid="trial-bar" aria-label={strings.trial}>
      <span aria-hidden="true">{strings.trial}</span>
      <Choice
        legend={strings.trialLamp}
        names={strings.trialLamps}
        values={LAMPS}
        value={options.lamp}
        onChange={(lamp) => onChange({ lamp })}
      />
      <Choice
        legend={strings.trialFonts}
        names={strings.trialFontNames}
        values={FONT_SETS}
        value={options.fonts}
        onChange={(fonts) => onChange({ fonts })}
      />
    </aside>
  );
}

type ChoiceProps<T extends string> = {
  legend: string;
  names: Record<T, string>;
  values: readonly T[];
  value: T;
  onChange: (value: T) => void;
};

function Choice<T extends string>({ legend, names, values, value, onChange }: ChoiceProps<T>) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      {values.map((choice) => (
        <label key={choice}>
          <input
            type="radio"
            name={values.join()}
            checked={choice === value}
            onChange={() => onChange(choice)}
          />
          {names[choice]}
        </label>
      ))}
    </fieldset>
  );
}
