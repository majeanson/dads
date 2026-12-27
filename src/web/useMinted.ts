import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * A link asked for when its sheet opens, and asked for again when that fails.
 *
 * `mint` must be stable: a new one (the language changed) is a new link. Only
 * the newest attempt is listened to, and none once the sheet has closed.
 * `field` goes on the input that shows the link.
 */
export function useMinted(mint: () => Promise<{ url: string }>) {
  const [link, setLink] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const newest = useRef<symbol | null>(null);
  const pressed = useRef(false);

  const attempt = useCallback(async () => {
    const mine = Symbol();
    newest.current = mine;
    try {
      const { url } = await mint();
      if (mine !== newest.current) return;
      setLink(url);
      setFailed(false);
    } catch {
      if (mine === newest.current) setFailed(true);
    }
  }, [mint]);

  useEffect(() => {
    setLink(null);
    setFailed(false);
    void attempt();
    return () => {
      newest.current = null;
    };
  }, [attempt]);

  // The button he pressed goes when the link comes, and the focus with it. Put
  // it on the link, unless he has moved on to something else in the meantime:
  // lost focus is on the page or the sheet, and both contain the field.
  useLayoutEffect(() => {
    if (link === null || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement?.contains(field.current)) field.current?.focus();
  }, [link]);

  const again = useCallback(() => {
    pressed.current = true;
    return attempt();
  }, [attempt]);

  return { link, failed, again, field };
}
