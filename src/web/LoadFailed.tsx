import { useState } from 'react';
import type { Key } from '../shared/dictionary';
import { useT } from './i18n';
import { Button } from './ui/Button';

/** "That didn't load", and a way to ask again. `ask` settles either way and
 * never rejects: whoever fetches decides what is shown next. A sheet with a
 * sentence of its own passes it, and one to show while it is asking. */
export function LoadFailed({
  ask,
  says = 'q.failed',
  asks,
}: {
  ask: () => Promise<void>;
  says?: Key;
  asks?: Key;
}) {
  const { t } = useT();
  const [asking, setAsking] = useState(false);

  async function again() {
    if (asking) return;
    setAsking(true);
    await ask();
    setAsking(false);
  }

  return (
    <div className="grid justify-items-start gap-2">
      {asking && asks ? (
        <p key="asks" className="m-0 text-muted" role="status">
          {t(asks)}
        </p>
      ) : (
        <p key="says" className="error m-0" role="alert">
          {t(says)}
        </p>
      )}
      {/* Busy rather than disabled: a disabled button drops focus. */}
      <Button className="aria-busy:opacity-50" aria-busy={asking} onClick={() => void again()}>
        {t('app.retry')}
      </Button>
    </div>
  );
}
