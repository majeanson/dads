import { ChevronDown, ChevronRight, LogIn, LogOut, MicOff, Phone } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isChampion, type CallMember } from '../shared/protocol';
import { fetchPresence, type PresenceEvent } from './api';
import { Face } from './Face';
import { useT } from './i18n';
import { LoadFailed } from './LoadFailed';
import { useChampions } from './members';
import { Profile } from './Profile';

/** Long enough to be free, short enough that a leave lands while you look. */
const REFRESH_MS = 5_000;

function when(ts: number, locale: string): string {
  const day = new Date(ts);
  const today = new Date();
  const sameDay = day.toDateString() === today.toDateString();
  const time = day.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  return sameDay
    ? time
    : `${day.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}, ${time}`;
}

/**
 * Who is here, and who has been.
 *
 * Coming and going used to be a line in the conversation, which meant that in
 * a group of five on phones the room mostly talked about itself. It is not
 * nothing, though — knowing your mate looked in at eleven and you missed him
 * is worth something — so it lives here, behind the count in the header, where
 * you find it by asking rather than by scrolling past it. And behind one more
 * tap: the roster answers the question that opened the sheet, and the log is
 * for the man who wants to know more.
 *
 * The call is read here too. Who is on it, and who has his microphone off,
 * used to be a line of names under the call buttons; that row is worth more
 * as conversation, and a muted man and a quiet one look the same from the far
 * end of a peer connection, so the room has to say which somewhere.
 */
export function Here({
  roster,
  everyone,
  call,
  start = null,
}: {
  roster: {
    memberId: string;
    name: string;
    you: boolean;
  }[];
  /** Everyone in the room, present or not: a profile is for them all. */
  everyone: { memberId: string; name: string; you: boolean }[];
  call: CallMember[];
  /** Open on this dad's profile rather than the roster: his name on a line
   * was tapped. Back from it is the roster, like any other profile. */
  start?: string | null;
}) {
  const { t, lang } = useT();
  const [profile, setProfile] = useState<string | null>(start);
  const locale = lang === 'fr' ? 'fr-CA' : 'en-CA';
  const [events, setEvents] = useState<PresenceEvent[] | null | 'loading'>('loading');
  const [showLog, setShowLog] = useState(false);
  const onCall = new Map(call.map((m) => [m.memberId, m]));
  const champions = useChampions();
  const crowned = (memberId: string) => isChampion(champions, memberId, Date.now());

  // Read again while it is open, because this is the one view whose whole
  // subject is people arriving and going. A dad leaves the room the moment his
  // socket does, but the row saying so is written when the 15-second grace
  // runs out — so a list fetched once is a list that misses the leave you were
  // watching for.
  const read = useCallback(
    () =>
      fetchPresence().then(setEvents, () =>
        setEvents((prev) => (prev === 'loading' ? null : prev)),
      ),
    [],
  );
  useEffect(() => {
    void read();
    const timer = setInterval(() => void read(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [read]);

  // "Try again" goes when the log comes, and the focus with it. Put it on the
  // row the log hangs from, unless he has moved on: lost focus is on the page
  // or the sheet, and both contain the row.
  const comings = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  const unread = events === null;
  useLayoutEffect(() => {
    if (unread || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement?.contains(comings.current)) comings.current?.focus();
  }, [unread]);

  function again() {
    pressed.current = true;
    return read();
  }

  if (profile !== null) {
    return (
      <Profile
        key={profile}
        memberId={profile}
        you={everyone.some((m) => m.memberId === profile && m.you)}
        onBack={() => setProfile(null)}
      />
    );
  }

  const away = everyone.filter((m) => !roster.some((r) => r.memberId === m.memberId));

  return (
    <div data-testid="here">
      {roster.length === 0 ? (
        <p className="text-[1.0625rem] text-muted">{t('here.nobody')}</p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label={t('here.title')}>
          {roster.map((m) => {
            const c = onCall.get(m.memberId);
            return (
              <li
                key={m.memberId}
                data-testid="roster-entry"
                data-on-call={c ? 'yes' : undefined}
                className="inline-flex items-center gap-2.5 rounded-full border border-line bg-paper py-1.5 pr-4 pl-1.5 text-base"
              >
                {/* His face, or his colour and his glasses. The dot went with it: a list
                    titled "Who's here" did not need a mark on every row
                    saying each of them was here. */}
                <button
                  type="button"
                  className="inline-flex min-h-8 cursor-pointer items-center gap-2.5 border-0 bg-transparent p-0 text-inherit"
                  onClick={() => setProfile(m.memberId)}
                  data-testid="roster-profile"
                >
                  <Face memberId={m.memberId} size={32} />
                  {m.name}
                  {m.you ? t('here.you') : ''}
                </button>
                {/* The gold pair says it on the face; this says it to a
                    screen reader, for whom the face is decoration. */}
                {crowned(m.memberId) ? <span className="sr-only">{t('here.champion')}</span> : null}
                {c ? (
                  <span className="inline-flex items-center gap-1 text-muted">
                    {c.muted ? (
                      <MicOff size={16} aria-hidden="true" className="text-danger" />
                    ) : (
                      <Phone size={16} aria-hidden="true" className="text-accent" />
                    )}
                    <span className="sr-only">
                      {t('here.on_call')}
                      {c.muted ? `, ${t('here.muted')}` : ''}
                    </span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {away.length === 0 ? null : (
        <>
          <h2 className="mt-6 mb-2 text-[1.0625rem] font-semibold text-muted">
            {t('here.others')}
          </h2>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0" data-testid="roster-away">
            {away.map((m) => (
              <li key={m.memberId}>
                <button
                  type="button"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-full border border-line bg-paper py-1.5 pr-4 pl-1.5 text-base text-inherit opacity-60"
                  onClick={() => setProfile(m.memberId)}
                  data-testid="away-profile"
                >
                  <Face memberId={m.memberId} size={32} />
                  {m.name}
                  {m.you ? t('here.you') : ''}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-6 mb-2 text-[1.0625rem] font-semibold text-muted">
        <button
          ref={comings}
          type="button"
          className="inline-flex min-h-11 cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-inherit"
          aria-expanded={showLog}
          onClick={() => setShowLog((v) => !v)}
          data-testid="comings"
        >
          {showLog ? (
            <ChevronDown size={18} aria-hidden="true" />
          ) : (
            <ChevronRight size={18} aria-hidden="true" />
          )}
          {t('here.comings')}
        </button>
      </h2>
      {!showLog ? null : events === 'loading' ? (
        <p className="text-muted">…</p>
      ) : events === null ? (
        <LoadFailed ask={again} says="here.failed" />
      ) : events.length === 0 ? (
        <p className="text-muted">{t('here.nothing')}</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {events.map((e) => (
            <li
              key={`${e.at}-${e.name}-${e.kind}`}
              data-testid="coming"
              className="flex items-center gap-3 border-b border-line py-3 text-[1.0625rem] last:border-0"
            >
              {e.kind === 'in' ? (
                <LogIn size={18} aria-hidden="true" className="shrink-0 text-accent" />
              ) : (
                <LogOut size={18} aria-hidden="true" className="shrink-0 text-muted" />
              )}
              <span className="flex-1">
                {t(e.kind === 'in' ? 'here.came_in' : 'here.left', { name: e.name })}
              </span>
              <time className="text-sm text-muted tabular-nums">{when(e.at, locale)}</time>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
