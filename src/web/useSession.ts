import { useCallback, useEffect, useRef, useState } from 'react';
import { claimDeviceLink, fetchSession, leave as leaveApi, type Session } from './api';
import { report } from './oops';

type State =
  | { status: 'loading' }
  | { status: 'out'; outOf?: string }
  | { status: 'in'; session: Session }
  | { status: 'error'; message: string };

/** How long an ask may go unanswered before the screen says so. */
const ANSWER_MS = 10_000;

export function useSession() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [retrying, setRetrying] = useState(false);
  // Refs, not state: two presses in one frame both read the old state.
  const asking = useRef(false);
  const mounted = useRef(false);
  const answered = useRef(false);
  const clock = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(clock.current);
    };
  }, []);

  /**
   * One ask, with a time limit of its own. Settles when it is answered, fails
   * or runs out of time, and never rejects. Running out aborts nothing: the
   * first answer to arrive, however late and from whichever ask, is the one
   * taken, and every other is ignored. One still on its way when he joins at
   * the door would otherwise put him back out.
   */
  const ask = useCallback(
    (onFailure?: (err: unknown) => void) =>
      new Promise<void>((settle) => {
        const unreachable = (message: string) => {
          if (mounted.current && !answered.current) setState({ status: 'error', message });
          settle();
        };
        const limit = setTimeout(() => unreachable('GET /api/me: no answer yet'), ANSWER_MS);
        clock.current = limit;
        fetchSession().then(
          (session) => {
            settle();
            if (!mounted.current || answered.current) return;
            answered.current = true;
            // The newest ask's, which may not be this one's.
            clearTimeout(clock.current);
            setState(session ? { status: 'in', session } : { status: 'out' });
          },
          (err: unknown) => {
            clearTimeout(limit);
            onFailure?.(err);
            unreachable(String(err));
          },
        );
      }),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    // A link from another of his devices, taken once and taken OFF the
    // address bar: it is a credential. Spent before the session is asked for,
    // so a phone that follows it lands inside as him. No time limit on it:
    // it is good once, so it is neither given up on nor sent twice.
    const link = /^#link=([A-Za-z0-9_-]{32,})$/.exec(location.hash)?.[1];
    if (link !== undefined) history.replaceState(null, '', location.pathname + location.search);
    void (
      link === undefined ? Promise.resolve(false) : claimDeviceLink(link).catch(() => false)
    ).then(() => {
      // A failure is reported; a slow answer is not one.
      if (!cancelled) return ask((err) => report('web.session', err));
    });
    return () => {
      cancelled = true;
    };
  }, [ask]);

  /**
   * Asks again, from the screen that says the house cannot be reached. Only
   * the session: a `#link=` was spent on the way in. The error stays up while
   * it asks, and a failure here is not reported — the first one was.
   */
  const retry = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    setRetrying(true);
    await ask();
    asking.current = false;
    if (mounted.current) setRetrying(false);
  }, [ask]);

  // The network coming back is worth one more ask without a press.
  const failed = state.status === 'error';
  useEffect(() => {
    if (!failed) return;
    const onOnline = () => void retry();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [failed, retry]);

  const signedIn = useCallback((session: Session) => setState({ status: 'in', session }), []);

  /** To the door, once the server has let him go. Rejects when it has not:
   * Settings says so. */
  const signOut = useCallback(async () => {
    await leaveApi();
    setState({ status: 'out' });
  }, []);

  /** The room closed his socket: he left it, or was taken out of it. */
  const removedFrom = useCallback((room: string) => setState({ status: 'out', outOf: room }), []);

  return { state, retry, retrying, signedIn, signOut, removedFrom };
}
