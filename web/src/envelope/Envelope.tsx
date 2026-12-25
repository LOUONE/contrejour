import { type ReactNode, useId, useMemo } from 'react';
import './envelope.css';
import { patternFrom } from './pattern.ts';

const INSIDE = 'M0 160 L296 8 Q310 1 324 8 L620 160 L310 222Z';
const POCKET = 'M0 160 L300 211 Q310 213 320 211 L620 160 V226 H0Z';

export function Envelope({ fingerprint, children }: { fingerprint: string; children: ReactNode }) {
  const id = useId();
  const pattern = useMemo(() => patternFrom(fingerprint), [fingerprint]);
  return (
    <div className="envelope" data-testid="envelope">
      <svg viewBox="0 0 620 226" width="100%" aria-hidden="true">
        <defs>
          <pattern
            id={id}
            width={pattern.width}
            height={pattern.height}
            patternUnits="userSpaceOnUse"
            patternTransform={`rotate(${pattern.rotation})`}
            fill="none"
            stroke="currentColor"
          >
            {pattern.paths.map(({ d, strokeWidth }) => (
              <path key={d} d={d} strokeWidth={strokeWidth} />
            ))}
          </pattern>
        </defs>
        <path className="envelope-inside" d={INSIDE} />
        <path d={INSIDE} fill={`url(#${id})`} />
        <path className="envelope-pocket" d={POCKET} />
      </svg>
      <div className="envelope-body">{children}</div>
    </div>
  );
}
