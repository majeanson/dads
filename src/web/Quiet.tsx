import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchQuiet, saveQuiet, type QuietPatch, type QuietState } from './api';
import { useT } from './i18n';
import { dueTimes, filledTimes, sameTimes, TYPED_MS, type Times } from './quietTimes';
import { segment, TRACK } from './Toggles';
import { Button } from './ui/Button';
import { cn } from './ui/cn';
import { FIELD } from './ui/field';
import { Fold } from './ui/Fold';
import { Switch } from './ui/Switch';
import type { Snooze } from '../shared/quiet';

/** What switching quiet hours on starts from: a night's sleep. */
const DEFAULT_WINDOW = { from: '22:00', to: '07:00' };

const PAUSES: { id: Snooze; key: 'quiet.pause_1h' | 'quiet.pause_8h' | 'quiet.pause_24h' }[] = [
  { id: '1h', key: 'quiet.pause_1h' },
  { id: '8h', key: 'quiet.pause_8h' },
  { id: '24h', key: 'quiet.pause_24h' },
];

/**
 * One save at a time, in the order he made them, or an older answer lands on
 * top of a newer one. Outside the component because closing the sheet saves
 * too, and opening it again must not read what that save is about to change.
 */
let lastSave: Promise<unknown> = Promise.resolve();

function saveInTurn(patch: QuietPatch): Promise<QuietState> {
  const mine = lastSave.then(() => saveQuiet(patch));
  lastSave = mine.catch(() => {});
  return mine;
}

/**
 * Not tonight (2026-10-29), modelled on Google Chat: a PAUSE that lasts an
 * hour, a night or a day, and a daily window of quiet hours.
 *
 * His, across every phone he has, so it lives with the reminder switch and is
 * only offered once that switch is on: there is nothing to quiet before then.
 * A fold, because Settings has no pixel to spare — and its label says what is
 * in force, so he can tell without opening it whether he is being left alone.
 * A quiet push is dropped, never saved up: the next one comes as usual.
 */
export function Quiet() {
  const { t, lang } = useT();
  const [state, setState] = useState<QuietState | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // The times he is typing, until the server holds them.
  const [draft, setDraft] = useState<Times | null>(null);
  // The same, for a timer or an answer that lands some renders later.
  const live = useRef<{
    saved: Times;
    draft: Times | null;
    sending: Times | null;
    /** A time came due while another was out: look again when it lands. */
    again: boolean;
    timer?: ReturnType<typeof setTimeout>;
  }>({ saved: DEFAULT_WINDOW, draft: null, sending: null, again: false });

  /** What the server says is in force. */
  const hold = useCallback((next: QuietState) => {
    if (next.from !== null && next.to !== null) {
      live.current.saved = { from: next.from, to: next.to };
    }
    setState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    lastSave
      .then(fetchQuiet)
      .then((s) => !cancelled && hold(s))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hold]);

  // Nothing until the server has said what is in force: a fold that claims
  // "no quiet hours" before it knows would be the room asserting a fact it has
  // not been told.
  if (state === null) return null;

  const locale = lang === 'fr' ? 'fr-CA' : 'en-CA';
  const windowOn = state.from !== null && state.to !== null;

  function show(next: Times | null) {
    live.current.draft = next;
    setDraft(next);
  }

  /** The switch, a pause, Resume. */
  async function change(patch: QuietPatch) {
    const it = live.current;
    // A time still waiting is dropped: saved after this, it could switch the
    // window back on. One already on its way lands first.
    clearTimeout(it.timer);
    it.again = false;
    show('window' in patch ? null : it.sending);
    setBusy(true);
    setFailed(false);
    try {
      hold(await saveInTurn(patch));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function edit(next: Times) {
    show(next);
    clearTimeout(live.current.timer);
    live.current.timer = setTimeout(() => void saveTimes(), TYPED_MS);
  }

  async function saveTimes() {
    const it = live.current;
    clearTimeout(it.timer);
    if (it.sending) {
      it.again = true;
      return;
    }
    const next = dueTimes(it.draft, it.saved);
    if (next === null) {
      // Typed back to what is saved: nothing to send, and nothing failed.
      if (it.draft && sameTimes(it.draft, it.saved)) {
        show(null);
        setFailed(false);
      }
      return;
    }
    it.sending = next;
    setFailed(false);
    try {
      hold(await saveInTurn({ window: { ...next, tz: zone() } }));
      if (it.draft && sameTimes(it.draft, next)) show(null);
    } catch {
      // His time stays in the field, unless the switch has dropped it since.
      if (it.draft) setFailed(true);
    }
    it.sending = null;
    const again = it.again;
    it.again = false;
    // Only a newer time: the one that just failed waits for him.
    if (again && it.draft && !sameTimes(it.draft, next)) void saveTimes();
  }

  /** He left the field, or what holds it closed. */
  function leave() {
    const it = live.current;
    if (it.draft === null) return;
    show(filledTimes(it.draft, it.sending ?? it.saved));
    void saveTimes();
  }

  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const until = (ms: number) => {
    const at = new Date(ms);
    const sameDay = at.toDateString() === new Date().toDateString();
    return at.toLocaleString(locale, {
      ...(sameDay ? {} : { weekday: 'short' }),
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const label =
    state.snoozedUntil !== null
      ? t('quiet.paused_until', { time: until(state.snoozedUntil) })
      : windowOn
        ? t('quiet.window_label', { from: state.from ?? '', to: state.to ?? '' })
        : t('quiet.title');

  return (
    <Fold label={label} testId="quiet-open">
      <div className="grid gap-4 pb-3" data-testid="quiet">
        {state.snoozedUntil !== null ? (
          <div className="flex items-center justify-between gap-3">
            <p className="m-0 min-w-0 text-base" data-testid="quiet-paused">
              {t('quiet.paused_until', { time: until(state.snoozedUntil) })}
            </p>
            <Button
              look="plain"
              disabled={busy}
              onClick={() => void change({ snooze: null })}
              data-testid="quiet-resume"
            >
              {t('quiet.resume')}
            </Button>
          </div>
        ) : (
          <div className="grid gap-1.5">
            <p className="m-0 text-base text-muted">{t('quiet.pause')}</p>
            <div className={cn(TRACK, 'flex')} role="group" aria-label={t('quiet.pause')}>
              {PAUSES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  disabled={busy}
                  className={segment(false, 'flex-1 text-base font-semibold')}
                  onClick={() => void change({ snooze: p.id })}
                  data-testid={`quiet-pause-${p.id}`}
                >
                  {t(p.key)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid gap-2">
          <Switch
            label={t('quiet.window')}
            checked={windowOn}
            disabled={busy}
            onChange={(on) =>
              void change({
                window: on ? { ...DEFAULT_WINDOW, tz: zone() } : null,
              })
            }
            testId="quiet-window"
          />
          {windowOn ? (
            <TimeFields
              times={draft ?? { from: state.from ?? '', to: state.to ?? '' }}
              disabled={busy}
              onEdit={edit}
              onLeave={leave}
            />
          ) : null}
        </div>

        <p className="m-0 text-sm text-muted">{t('quiet.hint')}</p>
        {failed ? (
          <p className="error m-0 text-sm" role="alert">
            {t('quiet.failed')}
          </p>
        ) : null}
      </div>
    </Fold>
  );
}

/** The two ends of the window. `disabled` is for the switch and the pauses,
 * never their own save: a field that goes dead loses the keyboard. */
function TimeFields({
  times,
  disabled,
  onEdit,
  onLeave,
}: {
  times: Times;
  disabled: boolean;
  onEdit: (next: Times) => void;
  onLeave: () => void;
}) {
  const { t } = useT();
  // The fold, the leaf or the sheet closing takes the fields away without a
  // blur, and he is done then too.
  const left = useRef(onLeave);
  left.current = onLeave;
  useEffect(() => () => left.current(), []);

  return (
    <div className="grid grid-cols-2 gap-3">
      {(['from', 'to'] as const).map((end) => (
        <div key={end} className="grid gap-1.5">
          <label htmlFor={`quiet-${end}`} className="text-base text-muted">
            {t(end === 'from' ? 'quiet.from' : 'quiet.to')}
          </label>
          <input
            id={`quiet-${end}`}
            type="time"
            value={times[end]}
            disabled={disabled}
            onChange={(e) => onEdit({ ...times, [end]: e.target.value })}
            onBlur={onLeave}
            className={FIELD}
            data-testid={`quiet-${end}`}
          />
        </div>
      ))}
    </div>
  );
}
