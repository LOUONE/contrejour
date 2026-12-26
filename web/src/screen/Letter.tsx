import { useState } from 'react';
import type { Strings } from '../i18n.ts';
import type { Report } from '../report.ts';
import './letter.css';
import { Sheet } from './Sheet.tsx';
import type { LampControls } from './useLamp.ts';

type Props = {
  /** Null leaves the paper empty. */
  report: Report | null;
  strings: Strings;
  selected: string | null;
  onSelect: (evidence: string) => void;
  parts: LampControls['parts'];
};

/**
 * Three layers: the paper, which the scene draws, then the text, then a second copy of the text where
 * only the truths have ink. You see this copy through the round hole that the lamp moves.
 */
export function Letter({ report, strings, selected, onSelect, parts }: Props) {
  // The lit copy covers the front one, so it must draw the focus ring in its place.
  const [focused, setFocused] = useState<string | null>(null);

  const passages = {
    selected,
    focused,
    onSelect,
    onFocus(evidence: string | null) {
      setFocused(evidence);
      if (evidence) onSelect(evidence);
    },
  };

  const print = (lit: boolean) =>
    report ? (
      <Sheet report={report} strings={strings} passages={{ ...passages, lit }} />
    ) : (
      <div className="print blank" />
    );

  return (
    <div className="stack" ref={parts.sheet} data-testid="sheet">
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is not focusable without a tabindex. */}
      <canvas className="paper" ref={parts.paper} aria-hidden="true" />
      <article className="front">{print(false)}</article>
      <div className="clip" aria-hidden="true" inert>
        <div className="hole" ref={parts.hole} data-testid="light">
          <div className="lit" ref={parts.lit}>
            {print(true)}
          </div>
        </div>
      </div>
      <button type="button" className="handle" ref={parts.handle} aria-label={strings.moveSun}>
        <svg viewBox="0 0 56 56" aria-hidden="true">
          <circle cx="28" cy="28" r="15" />
          <path d="M23 8l5-5 5 5M23 48l5 5 5-5M8 23l-5 5 5 5M48 23l5 5-5 5" />
        </svg>
      </button>
    </div>
  );
}
