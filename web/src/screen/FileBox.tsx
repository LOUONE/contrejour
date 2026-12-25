import { useCallback, useRef, useState } from 'react';
import { Envelope } from '../envelope/Envelope.tsx';
import type { Strings } from '../i18n.ts';
import './file-box.css';
import { useFileDrag } from './useFileDrag.ts';

/** iOS does not know .eml files: without the last type, it does not let you choose them. */
const ACCEPT = '.eml,message/rfc822,application/octet-stream';

/** The envelope, where you open a file. This mockup never reads it, it only says so. */
export function FileBox({ fingerprint, strings }: { fingerprint: string; strings: Strings }) {
  const input = useRef<HTMLInputElement>(null);
  const [tried, setTried] = useState(false);
  const sayNotYet = useCallback(() => setTried(true), []);
  const dragging = useFileDrag(sayNotYet);

  return (
    <div className="file-box" data-ready={dragging || undefined}>
      <Envelope fingerprint={fingerprint}>
        <div className="file-row">
          <button type="button" className="open-file" onClick={() => input.current?.click()}>
            {dragging ? strings.dropHere : strings.openFile}
          </button>
          <input
            ref={input}
            type="file"
            hidden
            accept={ACCEPT}
            onChange={(event) => {
              event.currentTarget.value = ''; // So that the same file can be chosen again.
              sayNotYet();
            }}
          />
          <p role="status">{tried ? strings.notYet : strings.privacy}</p>
        </div>
      </Envelope>
    </div>
  );
}
