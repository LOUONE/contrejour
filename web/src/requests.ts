import { useCallback, useEffect, useState } from 'react';

/** A data: or a blob: URL is already in the page, so nothing goes over the network. */
export const usesTheNetwork = (url: string): boolean => !/^(data|blob):/i.test(url);

/**
 * The counter of requests. It counts everything that the browser reports in the page, whatever the
 * way: a script, a picture, a font, a call to fetch. The worker has its own list, so it sends a number
 * with each answer, and add() takes it.
 */
export function useRequests() {
  /** When each request started, with the clock of performance.now(). */
  const [starts, setStarts] = useState<readonly number[]>([]);

  useEffect(() => {
    // Each entry comes here once, even when the list of the browser is full.
    const observer = new PerformanceObserver((list) => {
      const found = list.getEntries().filter(({ name }) => usesTheNetwork(name));
      if (found.length > 0) {
        setStarts((before) => [...before, ...found.map(({ startTime }) => startTime)]);
      }
    });
    observer.observe({ type: 'resource' });
    return () => observer.disconnect();
  }, []);

  /** Adds requests that the worker made just before now. */
  const add = useCallback((count: number) => {
    if (count === 0) return;
    const now = performance.now();
    setStarts((before) => [...before, ...Array<number>(count).fill(now)]);
  }, []);

  const since = (time: number) => starts.filter((start) => start >= time).length;
  return { since, add };
}
