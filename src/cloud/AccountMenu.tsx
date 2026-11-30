import { useState } from 'react';
import { t, type Locale } from '../i18n';
import { AdminDialog } from './AdminDialog';
import type { Cloud, CloudState } from './Cloud';

interface Props {
  locale: Locale;
  cloud: Cloud;
  state: CloudState;
}

/** Sign-in, sign-out and the state of saving, in the header. */
export function AccountMenu({ locale, cloud, state }: Props) {
  const [admin, setAdmin] = useState(false);
  const [failed, setFailed] = useState(false);

  if (state.account === 'loading') return <span className="muted">{t(locale, 'account.loading')}</span>;

  if (state.account === 'guest')
    return (
      <>
        <button
          type="button"
          className="btn"
          title={t(locale, 'account.guestHint')}
          onClick={() => {
            setFailed(false);
            cloud.signIn().catch((error) => {
              console.error(error);
              setFailed(true);
            });
          }}
        >
          {t(locale, 'account.signIn')}
        </button>
        {failed && (
          <span role="alert" className="text-sm text-red-700">
            {t(locale, 'account.error')}
          </span>
        )}
      </>
    );

  const status =
    state.account === 'approved'
      ? t(locale, `sync.${state.sync === 'idle' ? 'saved' : state.sync}`)
      : t(locale, `account.${state.account}`);

  return (
    <div className="flex items-center gap-2">
      <span
        role="status"
        title={t(locale, 'account.signedInAs', { email: state.email ?? '' })}
        className={`muted max-w-[16rem] truncate ${state.sync === 'offline' ? 'text-amber-700' : ''}`}
      >
        {status}
      </span>
      {state.admin && (
        <button type="button" className="btn" onClick={() => setAdmin(true)}>
          {t(locale, 'admin.open')}
        </button>
      )}
      <button type="button" className="btn" onClick={() => void cloud.signOut().catch(console.error)}>
        {t(locale, 'account.signOut')}
      </button>
      {admin && <AdminDialog locale={locale} cloud={cloud} onClose={() => setAdmin(false)} />}
    </div>
  );
}
