import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { approvePair, createDeviceLink, type PairApproval } from './api';
import { useT } from './i18n';
import { joinMessage } from './joinMessage';
import { LoadFailed } from './LoadFailed';
import { Button } from './ui/Button';
import { FIELD } from './ui/field';
import { useMinted } from './useMinted';

/**
 * The link that brings another of his devices in as HIM.
 *
 * Joining by name never reaches an existing dad (a second phone with the same
 * name is a second dad), so the only way to carry a profile across is from a
 * device that already is him. The link is good for ten minutes, once, and is
 * minted fresh each time the sheet opens.
 */
export function LinkDevice() {
  const { t } = useT();
  const { link, failed, again, field } = useMinted(createDeviceLink);
  const [copied, setCopied] = useState(false);
  const copiedFor = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(copiedFor.current), []);

  async function copy() {
    if (link === null) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      clearTimeout(copiedFor.current);
      copiedFor.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // The link stays on the screen, selectable.
    }
  }

  if (link === null && !failed) return <p className="text-muted">{t('link.making')}</p>;

  return (
    <div className="grid gap-3" data-testid="link-device">
      {link === null ? (
        <LoadFailed ask={again} says="link.failed" asks="link.making" />
      ) : (
        <>
          <p className="m-0 text-[1.0625rem]">{t('link.what')}</p>
          <label htmlFor="device-link" className="sr-only">
            {t('link.link')}
          </label>
          <input
            ref={field}
            id="device-link"
            readOnly
            value={link}
            data-testid="device-link"
            className={FIELD}
            onFocus={(e) => e.currentTarget.select()}
          />
          <div>
            <Button look="primary" size="lg" onClick={() => void copy()}>
              {copied ? (
                <Check size={18} aria-hidden="true" />
              ) : (
                <Copy size={18} aria-hidden="true" />
              )}
              {copied ? t('link.copied') : t('link.copy')}
            </Button>
          </div>
          <p className="m-0 text-base text-muted">{t('link.expires')}</p>
        </>
      )}
      {/* It needs no link: a failed one leaves it on the screen, and a retry
          leaves what he has typed in it. */}
      <LetIn />
    </div>
  );
}

/**
 * The other way round: the new device is showing a code (the home-screen app
 * cannot open the link above), and this one, which is already him, types it.
 */
function LetIn() {
  const { t, lang } = useT();
  const [code, setCode] = useState('');
  const [state, setState] = useState<PairApproval | { result: 'idle' | 'busy' }>({
    result: 'idle',
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (code.trim() === '') return;
    setState({ result: 'busy' });
    setState(await approvePair(code));
  }

  return (
    <form
      onSubmit={(e) => void submit(e)}
      className="grid gap-2 border-t border-line pt-4"
      data-testid="pair-approve"
    >
      <label htmlFor="pair-code-in" className="text-base text-muted">
        {t('link.code')}
      </label>
      <div className="flex gap-2">
        <input
          id="pair-code-in"
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setState({ result: 'idle' });
          }}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={12}
          className={`${FIELD} min-w-0 flex-1 uppercase tracking-widest`}
          data-testid="pair-code-in"
        />
        <Button type="submit" look="primary" size="lg" disabled={state.result === 'busy'}>
          {t('link.code_do')}
        </Button>
      </div>
      {state.result === 'ok' ? (
        <p className="m-0 text-base" role="status" data-testid="pair-done">
          {t('link.code_done')}
        </p>
      ) : state.result !== 'idle' && state.result !== 'busy' ? (
        <p className="m-0 text-base text-danger" role="alert">
          {state.result === 'too_many_attempts'
            ? joinMessage(t, lang, {
                error: 'too_many_attempts',
                retryAfterSeconds: state.retryAfterSeconds,
              })
            : t(state.result === 'bad_code' ? 'link.code_bad' : 'link.code_failed')}
        </p>
      ) : null}
    </form>
  );
}
