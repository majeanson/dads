import { useLayoutEffect } from 'react';
import { useT, LangProvider } from './i18n';
import { JoinScreen } from './JoinScreen';
import { Room } from './Room';
import { dropShell } from './shell';
import { Button } from './ui/Button';
import { useSession } from './useSession';

/** Door or room, in whichever of the two languages this dad reads. */
function Shell() {
  const { t } = useT();
  const { state, retry, retrying, signedIn, signOut, removedFrom } = useSession();

  // The first frame index.html painted comes down once there is something
  // to show instead — in a LAYOUT effect, so the door or the splash is on
  // the screen in the same frame the shell starts to go.
  const known = state.status !== 'loading';
  useLayoutEffect(() => {
    if (known) dropShell();
  }, [known]);

  if (state.status === 'loading') return <main className="quiet">…</main>;
  // A home-screen app has no reload button, so this screen carries its own.
  // Busy rather than disabled while it asks: a disabled button drops focus.
  if (state.status === 'error') {
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-start gap-5 px-5 pt-[calc(max(1rem,env(safe-area-inset-top))+var(--scrim,0px))] pb-8">
        <p role="alert" className="m-0 text-[1.0625rem] text-danger">
          {t('app.unreachable')}
        </p>
        <Button
          look="primary"
          size="lg"
          className="aria-busy:opacity-50"
          aria-busy={retrying}
          onClick={() => void retry()}
        >
          {t('app.retry')}
        </Button>
      </main>
    );
  }
  if (state.status === 'out') return <JoinScreen onJoined={signedIn} outOf={state.outOf} />;

  const room = state.session.group.name;
  return (
    <Room
      session={state.session}
      onSignOut={() => void signOut()}
      onRemoved={() => removedFrom(room)}
    />
  );
}

export function App() {
  return (
    <LangProvider>
      <Shell />
    </LangProvider>
  );
}
