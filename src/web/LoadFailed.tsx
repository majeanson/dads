import { useState } from 'react';
import { useT } from './i18n';
import { Button } from './ui/Button';

/** "That didn't load", and a way to ask again. `ask` settles either way and
 * never rejects: whoever fetches decides what is shown next. */
export function LoadFailed({ ask }: { ask: () => Promise<void> }) {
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
      <p className="error m-0" role="alert">
        {t('q.failed')}
      </p>
      {/* Busy rather than disabled: a disabled button drops focus. */}
      <Button className="aria-busy:opacity-50" aria-busy={asking} onClick={() => void again()}>
        {t('app.retry')}
      </Button>
    </div>
  );
}
