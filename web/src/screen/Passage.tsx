import type { ReactNode } from 'react';
import type { Strength } from '../report.ts';
import { visible } from './visible.ts';

/** What the passages of one copy of the sheet need to know. */
export type Passages = {
  lit: boolean;
  selected: string | null;
  focused: string | null;
  onSelect: (evidence: string) => void;
  onFocus: (evidence: string | null) => void;
};

type PassageProps = {
  passages: Passages;
  className: string;
  evidence: string | undefined;
  strength: Strength | undefined;
  /** False when a truth goes with this passage: the lamp then aims at the truth. */
  isSpot?: boolean;
  children: ReactNode;
};

/**
 * A piece of the email. With evidence, it is a button that selects this evidence.
 * The lit copy uses the same elements, so that both copies have the same layout.
 */
export function Passage(props: PassageProps) {
  const { passages, className, evidence, strength, isSpot = false, children } = props;
  if (!evidence) return <span className={`passage ${className}`}>{children}</span>;
  return (
    <button
      type="button"
      className={`passage ${className}`}
      tabIndex={passages.lit ? -1 : undefined}
      aria-pressed={evidence === passages.selected}
      data-spot={isSpot ? evidence : undefined}
      data-strength={strength}
      data-focused={evidence === passages.focused || undefined}
      onClick={() => passages.onSelect(evidence)}
      onFocus={(event) => {
        if (event.currentTarget.matches(':focus-visible')) passages.onFocus(evidence);
      }}
      onBlur={() => passages.onFocus(null)}
    >
      {children}
    </button>
  );
}

type TruthProps = {
  passages: Passages;
  label: string;
  host: string;
  evidence: string | undefined;
  strength: Strength | undefined;
};

/** What only the light shows. The front copy keeps its place empty, so nothing moves. */
export function Truth({ passages, label, host, evidence, strength }: TruthProps) {
  const text = (
    <>
      {label} <code>{visible(host)}</code>
    </>
  );
  return (
    <>
      <span className="truth" data-spot={evidence} data-strength={strength}>
        {text}
      </span>
      {/* The lamp is for the eyes. A screen reader always reads the truth. */}
      {!passages.lit && <span className="for-screen-readers">{text}</span>}
    </>
  );
}
