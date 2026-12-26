import { type ReactNode, useId, useMemo } from 'react';
import './envelope.css';
import { patternFrom } from './pattern.ts';

const FLAP_EDGE = 'M0 74L286 6q14-6 28 0L600 74';
const POCKET_EDGE = 'M0 74L282 128q18 4 36 0L600 74';
/** The pocket goes on under the text. The box cuts it where the text ends, and envelope.css goes on. */
const POCKET = `${POCKET_EDGE}V600H0Z`;
/** The flap is down, so its paper hides the inside. */
const CLOSED = 'M0 74H600V600H0Z';
const FOLDS = 'M0 214L236 119M600 214L364 119';

/** The tint printed inside a bank envelope is finer than the tiles of pattern.ts. */
const PATTERN_SCALE = 0.7;

type Props = {
  /** Null closes the envelope: there is no email in it. */
  fingerprint: string | null;
  children: ReactNode;
};

/** Lit from above, like everything else. */
export function Envelope({ fingerprint, children }: Props) {
  const id = useId();
  const pattern = useMemo(() => (fingerprint ? patternFrom(fingerprint) : null), [fingerprint]);
  const paper = pattern ? POCKET : CLOSED;
  const url = (name: string) => `url(#${id}${name})`;
  return (
    <div className="envelope" data-testid="envelope">
      <svg viewBox="0 0 600 600" aria-hidden="true">
        <defs>
          {pattern && (
            <pattern
              id={`${id}pattern`}
              width={pattern.width}
              height={pattern.height}
              patternUnits="userSpaceOnUse"
              patternTransform={`rotate(${pattern.rotation}) scale(${PATTERN_SCALE})`}
            >
              {pattern.paths.map(({ d, strokeWidth }) => (
                <path key={d} className="envelope-pattern" d={d} strokeWidth={strokeWidth} />
              ))}
            </pattern>
          )}
          <linearGradient id={`${id}inside`} x2="0" y2="1">
            <stop className="envelope-inside-top" />
            <stop className="envelope-inside-bottom" offset="1" />
          </linearGradient>
          <radialGradient
            id={`${id}light`}
            gradientUnits="userSpaceOnUse"
            cx="300"
            cy="-60"
            r="420"
          >
            <stop className="envelope-near" />
            <stop className="envelope-middle" offset="0.45" />
            <stop className="envelope-far" offset="1" />
          </radialGradient>
          {/* The clouds in the paper: noise turned into a faint shadow. */}
          <filter id={`${id}fibres`} x="0" y="0" width="1" height="1">
            <feTurbulence type="fractalNoise" baseFrequency=".035 .05" numOctaves="4" />
            <feColorMatrix values="0 0 0 0 .1  0 0 0 0 .08  0 0 0 0 .1  0 0 0 .55 -.17" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
        </defs>
        {pattern && (
          <>
            <path d={`${FLAP_EDGE}L300 150Z`} fill={url('inside')} />
            <path d={`${FLAP_EDGE}L300 150Z`} fill={url('pattern')} />
            <path className="envelope-flap-edge" d={FLAP_EDGE} />
          </>
        )}
        <path d={paper} fill={url('light')} />
        <path className="envelope-fibres" d={paper} filter={url('fibres')} />
        {pattern ? (
          <>
            <path className="envelope-pocket-edge" d={POCKET_EDGE} />
            <path className="envelope-folds" d={FOLDS} />
          </>
        ) : (
          <path className="envelope-flap-down" d={POCKET_EDGE} />
        )}
      </svg>
      <div className="envelope-body">{children}</div>
    </div>
  );
}
