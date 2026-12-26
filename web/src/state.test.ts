import { describe, expect, it } from 'vitest';
import { examples } from './examples.ts';
import {
  type Action,
  firstState,
  MAX_OPENED,
  type OpenedEmail,
  onSheet,
  reduce,
  type State,
} from './state.ts';

const start = firstState('paypal');
const run = (actions: Action[], from: State = start) => actions.reduce(reduce, from);

const email = (id: number): OpenedEmail => ({
  id,
  name: `${id}.eml`,
  report: examples.en.colleague,
  ms: 6,
  openedAt: 0,
});
const reading = (id: number, skipped = 0): Action => ({ type: 'reading', id, skipped });
const read = (id: number): Action => ({ type: 'read', email: email(id) });
const failed = (id: number): Action => ({
  type: 'failed',
  id,
  file: `${id}.pdf`,
  reason: 'not-an-email',
});
const shown = (id: number) => ({ step: 'shown', source: { kind: 'file', email: email(id) } });
const ids = ({ opened }: State) => opened.map(({ id }) => id);

describe('reduce', () => {
  it('keeps the email before on the sheet while a file is read', () => {
    const state = run([reading(1)]);
    expect(state.view.step).toBe('reading');
    expect(onSheet(state)).toBe(start.view);
    // Even with a second file.
    expect(onSheet(run([reading(2)], state))).toBe(start.view);
  });

  it('shows the email once it is read, and puts it in the list', () => {
    const state = run([reading(1), read(1)]);
    expect(state.view).toEqual(shown(1));
    expect(ids(state)).toEqual([1]);
  });

  it('shows the last file, whatever the order of the answers', () => {
    for (const answers of [
      [read(1), read(2)],
      [read(2), read(1)],
    ]) {
      const state = run([reading(1), reading(2), ...answers]);
      expect(state.view).toEqual(shown(2));
      expect(ids(state).sort()).toEqual([1, 2]);
    }
  });

  it('shows the first of several files, and lists them all', () => {
    const state = run([reading(1), read(1), read(2), read(3)]);
    expect(state.view).toEqual(shown(1));
    expect(ids(state)).toEqual([3, 2, 1]);
  });

  it('does not take the screen back from an example', () => {
    const state = run([reading(1), { type: 'show-example', name: 'parcel' }, read(1)]);
    expect(state.view).toEqual({
      step: 'shown',
      source: { kind: 'example', name: 'parcel' },
    });
    expect(ids(state)).toEqual([1]);
  });

  it('shows a failure without an email, and the next file replaces it', () => {
    const state = run([reading(1), failed(1)]);
    expect(state.view).toEqual({ step: 'failed', file: '1.pdf', reason: 'not-an-email' });
    expect(state).toMatchObject({ opened: [], skipped: 0, canRead: true });
    expect(onSheet(run([reading(2)], state))).toBe(state.view);
    expect(run([reading(2), read(2)], state).view).toEqual(shown(2));
  });

  it('counts the files that are not in the list, until the next opening', () => {
    const state = run([reading(1, 3), read(1), failed(2)]);
    expect(state.view).toEqual(shown(1));
    expect(state.skipped).toBe(4);
    expect(run([reading(5)], state).skipped).toBe(0);
  });

  it(`keeps the ${MAX_OPENED} newest`, () => {
    const all = Array.from({ length: MAX_OPENED + 5 }, (_, i) => read(i));
    const state = run([reading(0), ...all]);
    expect(ids(state)).toHaveLength(MAX_OPENED);
    expect(ids(state)[0]).toBe(MAX_OPENED + 4);
    // The one on the sheet left the list, and stays on the sheet.
    expect(state.view).toEqual(shown(0));
  });

  it('shows an email of the list again', () => {
    const state = run([reading(1), read(1), read(2)]);
    expect(run([{ type: 'show-opened', id: 2 }], state).view).toEqual(shown(2));
    expect(run([{ type: 'show-opened', id: 9 }], state)).toBe(state);
  });

  it('remembers that the browser cannot read, until it can', () => {
    const state = run([{ type: 'cannot-read' }]);
    expect(state.canRead).toBe(false);
    expect(state.view).toBe(start.view);
    expect(run([reading(1), read(1)], state).canRead).toBe(true);
    const refused: Action = { type: 'failed', id: 1, file: 'a.eml', reason: 'wasm-unavailable' };
    expect(run([reading(1), refused]).canRead).toBe(false);
  });
});
