import { Fragment } from 'react';
import { visible } from './visible.ts';

/** After an @, a dot or a hyphen, inside an address. */
const BREAKS = /(?<=[^\s@.-][@.-])(?=[^\s@.-])/u;

/**
 * An address, a host or the name of a file, in monospace. When it is too long for its line, it breaks
 * where a reader expects it, and only then inside a word.
 */
export function Address({ children }: { children: string }) {
  return (
    <code>
      {visible(children)
        .split(BREAKS)
        .map((part, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the parts never move.
          <Fragment key={index}>
            {index > 0 && <wbr />}
            {part}
          </Fragment>
        ))}
    </code>
  );
}
