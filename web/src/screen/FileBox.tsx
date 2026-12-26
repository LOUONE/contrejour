import type { ReactNode, RefObject } from 'react';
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
  /** The hidden input. The screen has a second button for it. */
  picker: RefObject<HTMLInputElement | null>;
  onFiles: (files: File[]) => void;
  children: ReactNode;
};

/** The envelope, where you open a file. A file can be dropped anywhere on the page. */
export function FileBox(props: Props) {
  const { fingerprint, strings, canRead, status, picker, onFiles, children } = props;
  const dragging = useFileDrag(onFiles);
  const label = canRead ? strings.openFile : strings.cannotOpen;

  return (
    <div className="file-box" data-ready={dragging || undefined}>
      <Envelope fingerprint={fingerprint}>
        <div className="file-row">
          <div className="file-open">
            <button
              type="button"
              className="open-file"
              disabled={!canRead}
              onClick={() => picker.current?.click()}
            >
              {dragging ? strings.dropHere : label}
            </button>
            <a href="#eml">{strings.whereIsTheFile}</a>
          </div>
          <input
            ref={picker}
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
