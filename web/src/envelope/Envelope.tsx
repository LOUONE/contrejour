import { type ReactNode, useId, useMemo } from 'react';
import './envelope.css';
import { patternFrom } from './pattern.ts';

const FLAP_EDGE = 'M0 74L286 6q14-6 28 0L600 74';
const POCKET_EDGE = 'M0 74L282 128q18 4 36 0L600 74';
/** The pocket goes on under the text. The box cuts it where the text ends. */
const POCKET = `${POCKET_EDGE}V600H0Z`;
const FOLDS = 'M0 214L236 119M600 214L364 119';

/** The tint printed inside a bank envelope is finer than the tiles of pattern.ts. */
const PATTERN_SCALE = 0.7;

/** Lit from above, like everything else. */
export function Envelope({ fingerprint, children }: { fingerprint: string; children: ReactNode }) {
  const id = useId();
  const pattern = useMemo(() => patternFrom(fingerprint), [fingerprint]);
  const url = (name: string) => `url(#${id}${name})`;
  return (
    <div className="envelope" data-testid="envelope">
      <svg viewBox="0 0 600 600" aria-hidden="true">
        <defs>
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
        <path d={`${FLAP_EDGE}L300 150Z`} fill={url('inside')} />
        <path d={`${FLAP_EDGE}L300 150Z`} fill={url('pattern')} />
        <path className="envelope-flap-edge" d={FLAP_EDGE} />
        <path d={POCKET} fill={url('light')} />
        <path className="envelope-fibres" d={POCKET} filter={url('fibres')} />
        <path className="envelope-pocket-edge" d={POCKET_EDGE} />
        <path className="envelope-folds" d={FOLDS} />
      </svg>
      <div className="envelope-body">{children}</div>
    </div>
  );
}
