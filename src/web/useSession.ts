import { useCallback, useEffect, useRef, useState } from 'react';
import { claimDeviceLink, fetchSession, leave as leaveApi, type Session } from './api';
import { report } from './oops';

type State =
  | { status: 'loading' }
  | { status: 'out'; outOf?: string }
  | { status: 'in'; session: Session }
  | { status: 'error'; message: string };

export function useSession() {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    // A link from another of his devices, taken once and taken OFF the
    // address bar: it is a credential. Spent before the session is asked for,
    // so a phone that follows it lands inside as him.
    const link = /^#link=([A-Za-z0-9_-]{32,})$/.exec(location.hash)?.[1];
    if (link !== undefined) history.replaceState(null, '', location.pathname + location.search);
    (link === undefined ? Promise.resolve(false) : claimDeviceLink(link).catch(() => false))
      .then(() => fetchSession())
      .then((session) => {
        if (cancelled) return;
        setState(session ? { status: 'in', session } : { status: 'out' });
      })
      .catch((err: unknown) => {
        report('web.session', err);
        if (!cancelled) setState({ status: 'error', message: String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [retrying, setRetrying] = useState(false);
  // Refs, not state: two presses in one frame both read the old state.
  const asking = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * Asks again, from the screen that says the house cannot be reached. Only
   * the session: a `#link=` was spent on the way in. The error stays up while
   * it asks, and a failure here is not reported — the first one was.
   */
  const retry = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    setRetrying(true);
    try {
      const session = await fetchSession();
      if (mounted.current) setState(session ? { status: 'in', session } : { status: 'out' });
    } catch (err) {
      if (mounted.current) setState({ status: 'error', message: String(err) });
    } finally {
      asking.current = false;
      if (mounted.current) setRetrying(false);
    }
  }, []);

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
