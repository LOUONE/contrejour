import { useState } from 'react';
import type { Strings } from '../i18n.ts';
import type { Report } from '../report.ts';
import './letter.css';
import { Sheet } from './Sheet.tsx';
import type { LampControls } from './useLamp.ts';

type Props = {
  report: Report;
  strings: Strings;
  selected: string | null;
  onSelect: (evidence: string) => void;
  parts: LampControls['parts'];
};

/** The front sheet, and over it the lit copy, seen through the hole that the lamp moves. */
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

  return (
    <div className="stack" ref={parts.sheet} data-testid="sheet">
      <div className="halo" ref={parts.halo} />
      <article className="front">
        <Sheet report={report} strings={strings} passages={{ ...passages, lit: false }} />
      </article>
      <div className="clip" aria-hidden="true" inert>
        <div className="hole" ref={parts.hole} data-testid="light">
          <div className="lit" ref={parts.paper}>
            <Sheet report={report} strings={strings} passages={{ ...passages, lit: true }} />
          </div>
        </div>
      </div>
      <button type="button" className="handle" ref={parts.handle} aria-label={strings.moveLamp}>
        <svg viewBox="0 0 56 56" aria-hidden="true">
          <circle cx="28" cy="28" r="27" />
          <path d="M21 24l7-7 7 7M21 32l7 7 7-7" />
        </svg>
      </button>
    </div>
  );
}
