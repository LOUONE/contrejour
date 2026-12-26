import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Analyser } from '../analyser.ts';
import type { ExampleName } from '../examples.ts';
import { useRequests } from '../requests.ts';
import { firstState, MAX_OPENED, reduce } from '../state.ts';

/** A file is read in a few milliseconds. Only a slower one deserves a message. */
const SLOW_MS = 300;

/** The state of the screen, and the way to open files. */
export function useEmails(first: ExampleName, analyser: Promise<Analyser>) {
  const [state, dispatch] = useReducer(reduce, first, firstState);
  const lastId = useRef(0);
  const { since: requestsSince, add: addRequests } = useRequests();

  useEffect(() => {
    let isHere = true;
    analyser
      .then(({ started }) => started)
      .then(({ type }) => {
        // The tests wait for this.
        document.documentElement.dataset.engine = type;
        if (isHere && type === 'failed') dispatch({ type: 'cannot-read' });
      });
    return () => {
      isHere = false;
    };
  }, [analyser]);

  /** Shows the first file, and puts them all in the list. */
  const open = useCallback(
    async (files: readonly File[]) => {
      const kept = files.slice(0, MAX_OPENED).map((file) => ({ file, id: ++lastId.current }));
      if (!kept[0]) return;
      const openedAt = performance.now();
      dispatch({ type: 'reading', id: kept[0].id, skipped: files.length - kept.length });
      const ready = await analyser;
      // The core can still be on its way on a slow network. The time limit is for the analysis only.
      await ready.started;
      for (const { file, id } of kept) {
        const result = await ready.analyse(file);
        if (result.type === 'done') {
          const { report, ms, requests } = result;
          addRequests(requests);
          dispatch({ type: 'read', email: { id, name: file.name, report, ms, openedAt } });
        } else dispatch({ type: 'failed', id, file: file.name, reason: result.reason });
      }
    },
    [analyser, addRequests],
  );

  const isReading = state.view.step === 'reading';
  const [isSlow, setSlow] = useState(false);
  useEffect(() => {
    if (!isReading) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [isReading]);

  return { state, dispatch, open, isSlow, requestsSince };
}
