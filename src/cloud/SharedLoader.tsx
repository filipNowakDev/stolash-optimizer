import type { SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { detectLocale, t, type Locale, type MessageId } from '../i18n';
import type { ProjectStore } from '../store/ProjectStore';
import { App } from '../ui/App';
import { fetchShared, type Shared } from './sharedComposition';

interface Props {
  token: string;
  /** Null in a build without the cloud. */
  db: Pick<SupabaseClient, 'rpc'> | null;
  store: ProjectStore;
}

type State = { is: 'loading' } | { is: 'failed'; message: MessageId } | { is: 'ready'; shared: Shared };

/** What a read-only link opens: the one composition, or the reason it did not come. */
export function SharedLoader({ token, db, store }: Props) {
  const [locale] = useState<Locale>(() => store.loadLocale() ?? detectLocale(navigator.language));
  const [state, setState] = useState<State>(
    db ? { is: 'loading' } : { is: 'failed', message: 'shared.noCloud' },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!db) return;
    let current = true;
    setState({ is: 'loading' });
    fetchShared(db, token).then(
      (shared) => {
        if (!current) return;
        setState(shared ? { is: 'ready', shared } : { is: 'failed', message: 'shared.notFound' });
      },
      (error) => {
        console.error(error);
        if (current) setState({ is: 'failed', message: 'shared.error' });
      },
    );
    return () => {
      current = false;
    };
  }, [db, token, attempt]);

  // Another link pasted into the address bar of the open page.
  useEffect(() => {
    const again = () => window.location.reload();
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, []);

  if (state.is === 'ready')
    return <App store={store} library={state.shared.library} shared />;

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold tracking-tight">{t(locale, 'app.title')}</h1>
      {state.is === 'loading' ? (
        <p role="status" className="muted">
          {t(locale, 'shared.loading')}
        </p>
      ) : (
        <>
          <p role="alert">{t(locale, state.message)}</p>
          {state.message === 'shared.error' && (
            <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
              {t(locale, 'shared.retry')}
            </button>
          )}
          <a className="btn" href={window.location.pathname}>
            {t(locale, 'shared.openApp')}
          </a>
        </>
      )}
    </main>
  );
}
