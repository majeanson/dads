import { ArrowRight, Check, Eye } from 'lucide-react';
import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react';
import { join, type JoinFailure, type Session } from './api';
import { plural, useT, type Key, type T } from './i18n';
import { Logo } from './Logo';
import { NewRoom } from './NewRoom';
import { LangToggle } from './Toggles';
import { Button } from './ui/Button';
import { useFreshBuild } from './useFreshBuild';
import { PairDevice } from './PairDevice';
import { standalone } from './push';
import { FIELD } from './ui/field';

// Loaded when first wanted: a stranger who never asks for it never pays for it.
const Example = lazy(() => import('./Example').then((m) => ({ default: m.Example })));

// One message for a wrong code and for a code that belongs to no group: the
// door must not tell a stranger whether he is close.
const MESSAGES: Record<string, Key> = {
  bad_code: 'join.bad_code',
  missing_code: 'join.missing_code',
  missing_name: 'join.missing_name',
  name_too_long: 'join.name_too_long',
  unknown: 'join.unknown',
};

function message(t: T, lang: 'en' | 'fr', failure: JoinFailure): string {
  if (failure.error === 'too_many_attempts') {
    const minutes = Math.max(1, Math.ceil((failure.retryAfterSeconds ?? 60) / 60));
    return t(`join.too_many_${plural(lang, minutes)}`, { n: minutes });
  }
  return t(MESSAGES[failure.error] ?? 'join.unknown');
}

/**
 * The token out of /i/<token>, taken once and taken OFF the address bar.
 *
 * It is a credential. Leaving it in the URL puts it in the tab title, in a
 * screenshot of the door, and in whatever this browser syncs — for a link
 * whose whole job was to be used once and forgotten.
 */
function inviteFromUrl(): string {
  const match = /^\/i\/([A-Za-z0-9_-]{32,})$/.exec(location.pathname);
  if (!match) return '';
  history.replaceState(null, '', '/');
  return match[1] ?? '';
}

export function JoinScreen({
  onJoined,
  outOf,
}: {
  onJoined: (session: Session) => void;
  /** The room he was just taken out of, to say so at the door he lands on. */
  outOf?: string;
}) {
  const { t, lang } = useT();
  /** Dropped when the link turns out dead: the door then becomes the ordinary
   * one, word field and all, so he is never left with no way to type the word. */
  const [invite, setInvite] = useState(inviteFromUrl);
  /** The door has two sides now: walking in, and opening one. A dad who was
   * sent a link is never shown the second — he has already been let in by
   * whoever sent it, and a form for making his own would be an odd answer. */
  const [making, setMaking] = useState(false);
  /** Already a dad here, on another device: ask to be let in as him. */
  const [pairing, setPairing] = useState(false);
  /** The example room is open. */
  const [example, setExample] = useState(false);
  const inApp = useMemo(() => standalone(), []);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  // The door too, held back while he is typing into it.
  useFreshBuild(() => code !== '' || name !== '');
  const [error, setError] = useState<string | null>(null);
  /** The error is about his dead link: said above the form, since it explains
   * the word field that has just appeared there. */
  const [linkDead, setLinkDead] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setLinkDead(false);
    try {
      const result = await join(code, name, invite || undefined);
      if (result.ok) onJoined(result.session);
      else if (invite && result.failure.error === 'bad_code') {
        // The server answers a dead link exactly as it answers a wrong word,
        // so nothing leaks. Only this screen knows it sent a link and no word.
        setInvite('');
        setLinkDead(true);
        setError(t('join.link_dead'));
      } else setError(message(t, lang, result.failure));
    } catch {
      setError(t('join.unknown'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="relative mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-8">
      {/* The one thing a stranger at the door can change, in the corner where
          a language switch lives on every site he has ever used. The theme
          follows his phone and needs no asking; the language does. */}
      <div className="absolute top-[calc(max(1rem,env(safe-area-inset-top))+var(--scrim,0px))] right-5">
        <LangToggle compact />
      </div>

      {/* The app's own face, at the door, putting its glasses on as he
          arrives. A stranger who has been handed a code should recognise where
          he has landed — and the first thing the app does should be a small
          welcome rather than a form. */}
      {pairing ? (
        <>
          <DoorMark />
          <PairDevice onJoined={onJoined} onBack={() => setPairing(false)} />
        </>
      ) : making ? (
        <>
          <DoorMark />
          <NewRoom onMade={onJoined} onBack={() => setMaking(false)} />
        </>
      ) : (
        <>
          {/* Lower at a larger text size (2026-11-01): the language switch in
              the corner grows with the words, and at the largest it came down
              over the end of "dads" on a 390px phone. */}
          <div className="mb-2 flex items-center gap-4 [[data-text]_&]:mt-6">
            <DoorMark />
            <h1 className="display m-0 text-5xl">dads</h1>
          </div>
          {/* What this is, in one line, for everybody at the door: a man
              who followed a link has been asked in, but not told to what. */}
          <p className="mt-2 mb-4 text-[1.0625rem] text-muted" data-testid="door-lede">
            {t('join.lede')}
            {invite ? ` ${t('join.invited')}` : null}
          </p>
          {/* What is on the other side, for somebody who has not seen it: the
              three things the app does, in the order a night goes. Without it
              the door was a login form and the only way to learn what was
              behind it was to open a room. */}
          <ul
            className="m-0 mb-6 grid list-none gap-1 p-0 text-[0.9375rem] text-muted"
            data-testid="door-peek"
          >
            {(['join.peek_1', 'join.peek_2', 'join.peek_3'] as const).map((key) => (
              <li key={key} className="flex gap-2">
                <Check size={16} aria-hidden="true" className="mt-[3px] shrink-0 text-accent" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
          {/* An example, for the man who wants to see before he types: invented
              dads, text in the page, nothing fetched. */}
          <Button
            look="quiet"
            className="-mt-4 mb-4 justify-start px-0"
            onClick={() => setExample(true)}
            data-testid="door-example"
          >
            <Eye size={18} aria-hidden="true" />
            {t('ex.link')}
          </Button>
          {example ? (
            <Suspense fallback={null}>
              <Example onClose={() => setExample(false)} />
            </Suspense>
          ) : null}
          {/* Said once, here: he was in a room a moment ago and now he is at
              the door, and the screen should not leave him guessing why. */}
          {outOf ? (
            <p className="mb-6 text-[1.0625rem]" role="status" data-testid="door-out">
              {t('join.out', { room: outOf })}
            </p>
          ) : null}

          {/* The home-screen app starts as a stranger: whoever added it to his
              phone is almost always a dad who is already in, in Safari. The way
              in as himself is the first thing on the screen, not a quiet button
              under a form that makes a SECOND dad of him. */}
          {inApp && !invite ? (
            <div
              className="mb-6 grid gap-3 rounded-[var(--radius-card)] border border-edge p-4"
              data-testid="pair-nudge"
            >
              <p className="m-0 text-base">{t('pair.nudge')}</p>
              <Button
                look="primary"
                size="lg"
                onClick={() => setPairing(true)}
                className="justify-center"
                data-testid="pair-start"
              >
                {t('pair.start')}
              </Button>
            </div>
          ) : null}

          {error && linkDead ? (
            <p className="mb-4 text-[1.0625rem] text-danger" role="alert" data-testid="link-dead">
              {error}
            </p>
          ) : null}

          <form onSubmit={submit} className="grid grid-cols-1 gap-4">
            {/* A dad who followed a link has already been let in by whoever sent
            it. Asking him for the passphrase as well would be asking him to
            prove it twice. */}
            {invite ? null : (
              <div className="grid gap-1.5">
                <label htmlFor="code" className="text-base text-muted">
                  {t('join.code')}
                </label>
                <input
                  id="code"
                  name="code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  className={FIELD}
                  // The only thing anyone comes here to do.
                  autoFocus
                />
              </div>
            )}

            <div className="grid gap-1.5">
              <label htmlFor="name" className="text-base text-muted">
                {t('join.name')}
              </label>
              <input
                id="name"
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="given-name"
                autoCapitalize="words"
                enterKeyHint="go"
                maxLength={32}
                className={FIELD}
                autoFocus={invite !== ''}
              />
            </div>

            <Button
              type="submit"
              look="primary"
              size="lg"
              disabled={busy}
              className="mt-1 justify-center"
            >
              {busy ? t('join.opening') : t('join.come_in')}
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </form>

          {error && !linkDead ? (
            <p className="mt-4 text-[1.0625rem] text-danger" role="alert">
              {error}
            </p>
          ) : null}

          {/* Under the one question this screen exists to ask, never beside it:
          nearly everybody who lands here was sent a word by a friend. A man
          who followed an invite link is not offered it at all — he is already
          being let into somebody's room. */}
          {inApp && !invite ? null : (
            <Button
              look="quiet"
              size="lg"
              onClick={() => setPairing(true)}
              className="mt-4 justify-center"
              data-testid="pair-start"
            >
              {t('pair.start')}
            </Button>
          )}
          {invite ? null : (
            <Button
              look="quiet"
              size="lg"
              onClick={() => setMaking(true)}
              className="mt-4 justify-center"
              data-testid="start-room"
            >
              {t('new.start')}
            </Button>
          )}
        </>
      )}
    </main>
  );
}

/** The mark on its square, as on the home screen icon, drawn live. */
function DoorMark() {
  return (
    <span className="motion-pop mb-3 inline-grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent">
      <Logo size={48} hole="var(--accent)" motion="on" />
    </span>
  );
}
