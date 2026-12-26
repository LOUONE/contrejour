import { type ReactNode, useRef } from 'react';
import { Envelope } from '../envelope/Envelope.tsx';
import type { Strings } from '../i18n.ts';
import './file-box.css';
import { useFileDrag } from './useFileDrag.ts';

/** iOS does not know .eml files: without the last type, it does not let you choose them. */
const ACCEPT = '.eml,message/rfc822,application/octet-stream';

type Props = {
  /** Null closes the envelope. */
  fingerprint: string | null;
  strings: Strings;
  canRead: boolean;
  /** The line under the button. */
  status: string;
  onFiles: (files: File[]) => void;
  children: ReactNode;
};

/** The envelope, where you open a file. A file can be dropped anywhere on the page. */
export function FileBox({ fingerprint, strings, canRead, status, onFiles, children }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const dragging = useFileDrag(onFiles);
  const label = canRead ? strings.openFile : strings.cannotOpen;

  return (
    <div className="file-box" data-ready={dragging || undefined}>
      <Envelope fingerprint={fingerprint}>
        <div className="file-row">
          <button
            type="button"
            className="open-file"
            disabled={!canRead}
            onClick={() => input.current?.click()}
          >
            {dragging ? strings.dropHere : label}
          </button>
          <input
            ref={input}
            type="file"
            hidden
            accept={ACCEPT}
            onChange={(event) => {
              const files = [...(event.currentTarget.files ?? [])];
              event.currentTarget.value = ''; // So that the same file can be chosen again.
              onFiles(files);
            }}
          />
          <p role="status">{status}</p>
        </div>
        {children}
      </Envelope>
    </div>
  );
}
