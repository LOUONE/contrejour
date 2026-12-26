/** Long enough for a phone that loses its network in a tunnel. */
export const SILENCE_MS = 20_000;
const CHECK_MS = 1_000;

/** Changes each time a piece of the file arrives. The data blocks are the last thing in it. */
const received = () => {
  const last = document.body.lastElementChild;
  return `${last?.id} ${last?.textContent?.length}`;
};

/**
 * The script of the page runs before the end of the file, and the engine is in what still has to
 * arrive. This waits for the end, or for a long silence: when the connection is lost, Chromium and
 * WebKit say nothing, and the file stays unfinished for ever.
 */
export const wholeFile = (): Promise<void> =>
  new Promise((done) => {
    let before = received();
    let silence = 0;
    const timer = setInterval(() => {
      const now = received();
      silence = now === before ? silence + CHECK_MS : 0;
      before = now;
      if (silence >= SILENCE_MS) finish();
    }, CHECK_MS);
    const finish = () => {
      clearInterval(timer);
      done();
    };
    document.addEventListener('DOMContentLoaded', finish);
  });
