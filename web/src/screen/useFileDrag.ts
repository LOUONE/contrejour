import { useEffect, useState } from 'react';

/** Longer than the time between two dragover events, which is 350 ms in Firefox. */
const GONE_AFTER = 450;

/**
 * Lets files be dropped anywhere on the page. Returns true while a file is held over it.
 *
 * dragover repeats as long as the file is over the page. Waiting for it to stop is simpler than
 * counting dragenter and dragleave on every child, and it cannot flicker.
 */
export function useFileDrag(onDrop: (files: File[]) => void): boolean {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    let timer = 0;

    window.addEventListener(
      'dragover',
      (event) => {
        event.preventDefault(); // Without this, the browser opens the file.
        if (!event.dataTransfer?.types.includes('Files')) return;
        setDragging(true);
        clearTimeout(timer);
        timer = window.setTimeout(() => setDragging(false), GONE_AFTER);
      },
      { signal },
    );
    window.addEventListener(
      'drop',
      (event) => {
        event.preventDefault();
        clearTimeout(timer);
        setDragging(false);
        const files = [...(event.dataTransfer?.files ?? [])];
        if (files.length > 0) onDrop(files);
      },
      { signal },
    );
    return () => {
      listeners.abort();
      clearTimeout(timer);
    };
  }, [onDrop]);

  return dragging;
}
