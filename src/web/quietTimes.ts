/**
 * When a time he is typing is ready to be saved.
 *
 * A time field fires a change for every digit, because its other half already
 * holds a value: 23:30 typed over 22:00 passes through 02:00. So what he types
 * is a draft, and these decide what becomes of it. Pure, for the tests.
 */

export interface Times {
  from: string;
  to: string;
}

/** How long he has to stop for before a time counts as typed. */
export const TYPED_MS = 800;

export const sameTimes = (a: Times, b: Times) => a.from === b.from && a.to === b.to;

/** The draft to send, or null: an empty end is mid-edit, a time already saved
 * is not a change. */
export function dueTimes(draft: Times | null, saved: Times): Times | null {
  if (draft === null || draft.from === '' || draft.to === '') return null;
  return sameTimes(draft, saved) ? null : draft;
}

/** The draft once he has left the field: an end left empty goes back. */
export function filledTimes(draft: Times, saved: Times): Times {
  return { from: draft.from || saved.from, to: draft.to || saved.to };
}
