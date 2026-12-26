import type { ExampleName } from './examples.ts';
import type { Report } from './report.ts';
import type { FailureReason } from './worker/messages.ts';

/** What the screen shows, and the emails opened since the page was. It lives in memory only. */

/** The list of the session stops here. Opening many files at once stops here too. */
export const MAX_OPENED = 20;

export type OpenedEmail = {
  id: number;
  /** The name of the file. It comes from the disk of the reader, or from an attacker. */
  name: string;
  report: Report;
  /** How long the core took, in milliseconds. */
  ms: number;
  /** When the reader gave the file, with the clock of performance.now(). */
  openedAt: number;
};

export type Shown = {
  step: 'shown';
  /** The report of an example depends on the language, so it is not here. */
  source: { kind: 'example'; name: ExampleName } | { kind: 'file'; email: OpenedEmail };
};

export type Failed = { step: 'failed'; file: string; reason: FailureReason };

/** `before` stays on the sheet meanwhile. `id` tells the answer we wait for from the older ones. */
export type Reading = { step: 'reading'; id: number; before: Shown | Failed };

export type View = Shown | Reading | Failed;

export type State = {
  view: View;
  /** The newest first. */
  opened: readonly OpenedEmail[];
  /** How many of the last files are not in the list, without another message about them. */
  skipped: number;
  /** False when this browser could not start the core. */
  canRead: boolean;
};

export type Action =
  | { type: 'show-example'; name: ExampleName }
  | { type: 'show-opened'; id: number }
  /** `skipped` counts the files over the limit. */
  | { type: 'reading'; id: number; skipped: number }
  | { type: 'read'; email: OpenedEmail }
  | { type: 'failed'; id: number; file: string; reason: FailureReason }
  | { type: 'cannot-read' };

export const firstState = (name: ExampleName): State => ({
  view: { step: 'shown', source: { kind: 'example', name } },
  opened: [],
  skipped: 0,
  canRead: true,
});

/** What is on the sheet: while a file is read, still the one before. */
export const onSheet = ({ view }: State): Shown | Failed =>
  view.step === 'reading' ? view.before : view;

const isAwaited = ({ view }: State, id: number) => view.step === 'reading' && view.id === id;

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'show-example':
      return {
        ...state,
        view: { step: 'shown', source: { kind: 'example', name: action.name } },
      };

    case 'show-opened': {
      const email = state.opened.find(({ id }) => id === action.id);
      return email ? { ...state, view: { step: 'shown', source: { kind: 'file', email } } } : state;
    }

    // The last file wins, so an older one that is still being read only goes to the list.
    case 'reading':
      return {
        ...state,
        view: { step: 'reading', id: action.id, before: onSheet(state) },
        skipped: action.skipped,
      };

    case 'read': {
      const { email } = action;
      return {
        ...state,
        view: isAwaited(state, email.id)
          ? { step: 'shown', source: { kind: 'file', email } }
          : state.view,
        opened: [email, ...state.opened].slice(0, MAX_OPENED),
        canRead: true,
      };
    }

    case 'failed': {
      const { id, file, reason } = action;
      const canRead = state.canRead && reason !== 'wasm-unavailable';
      return isAwaited(state, id)
        ? { ...state, canRead, view: { step: 'failed', file, reason } }
        : { ...state, canRead, skipped: state.skipped + 1 };
    }

    case 'cannot-read':
      return { ...state, canRead: false };
  }
}
