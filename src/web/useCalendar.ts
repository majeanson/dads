import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * What a shared calendar shows: read on opening, and again on every `pulse`
 * from the room.
 *
 * The calendar is everyone's, so a failed re-read leaves what is on the screen
 * rather than replacing it with a wrong empty one, and says nothing. `failed`
 * therefore only means something while `state` is still null.
 *
 * "Your rooms", the pictures and a dad's profile read through this too, with a
 * pulse that never moves, and the recommendations with the room's. What is on
 * the screen outlives a new `read`: a filter or another dad needs a `key`.
 */
export function useCalendar<S>(read: () => Promise<S>, pulse: number) {
  const [state, setState] = useState<S | null>(null);
  const [failed, setFailed] = useState(false);
  // Reads are numbered: a slow one never lands on top of a newer one.
  const asked = useRef(0);
  const shown = useRef(0);
  const mounted = useRef(false);

  const ask = useCallback(async () => {
    const mine = ++asked.current;
    try {
      const next = await read();
      if (!mounted.current || mine < shown.current) return;
      shown.current = mine;
      setState(next);
      setFailed(false);
    } catch {
      // With a newer read still out, that one decides.
      if (mounted.current && mine === asked.current) setFailed(true);
    }
  }, [read]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => void ask(), [ask, pulse]);

  return { state, setState, failed, ask };
}
