import type { Level } from '../report.ts';
import './sign.css';

/** Colour never speaks alone: no entry, give way, or an empty ring. */
export function Sign({ level }: { level: Level }) {
  return (
    <svg className="sign" data-level={level} viewBox="0 0 32 32" aria-hidden="true">
      {level === 'alert' && (
        <>
          <circle className="sign-full" cx="16" cy="16" r="16" />
          <path className="sign-bar" d="M6 12.6h20v6.8H6Z" />
        </>
      )}
      {level === 'doubt' && <path className="sign-line" d="M3.5 5h25L16 27.5Z" />}
      {level === 'nothing' && <circle className="sign-line" cx="16" cy="16" r="13" />}
    </svg>
  );
}
