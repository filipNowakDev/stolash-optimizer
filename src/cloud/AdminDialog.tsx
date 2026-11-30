import { useCallback, useEffect, useState } from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/ui/dialog';
import { t, type Locale } from '../i18n';
import type { AccountRow, Cloud } from './Cloud';

interface Props {
  locale: Locale;
  cloud: Cloud;
  onClose: () => void;
}

/** The list of accounts, behind a second factor. It shows accounts, never their projects. */
export function AdminDialog({ locale, cloud, onClose }: Props) {
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [factor, setFactor] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setAccounts(await cloud.listAccounts());
    } catch {
      // No second factor yet in this session.
      setAccounts(null);
      setFactor(await cloud.factor().catch(() => null));
    }
  }, [cloud]);
  useEffect(() => void load(), [load]);

  const verify = async () => {
    setFailed(false);
    try {
      await cloud.verify(setup?.id ?? factor!, code.trim());
      setCode('');
      setSetup(null);
      await load();
    } catch {
      setFailed(true);
    }
  };

  const change = async (id: string, status: AccountRow['status']) => {
    await cloud.setStatus(id, status).catch(console.error);
    await load();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle>{t(locale, 'admin.title')}</DialogTitle>
        <DialogDescription>{t(locale, 'admin.hint')}</DialogDescription>
        {accounts ? (
          <ul className="flex flex-col gap-2">
            {accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate">
                  {a.email} <span className="muted">· {t(locale, `admin.${a.status}`)}</span>
                </span>
                {a.status !== 'approved' && (
                  <button type="button" className="btn" onClick={() => void change(a.id, 'approved')}>
                    {t(locale, 'admin.approve')}
                  </button>
                )}
                {a.status !== 'suspended' && (
                  <button type="button" className="btn" onClick={() => void change(a.id, 'suspended')}>
                    {t(locale, 'admin.suspend')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col gap-2">
            <p>{t(locale, 'admin.secondFactor')}</p>
            {!factor && !setup && (
              <button
                type="button"
                className="btn"
                onClick={() => void cloud.enrol().then(setSetup).catch(console.error)}
              >
                {t(locale, 'admin.enrol')}
              </button>
            )}
            {setup && (
              <>
                <p className="muted">{t(locale, 'admin.enrolHint')}</p>
                <img src={setup.qr} alt="" className="h-40 w-40" />
                <code className="break-all text-sm">{setup.secret}</code>
              </>
            )}
            {(factor || setup) && (
              <label className="flex flex-col gap-1">
                {t(locale, 'admin.code')}
                <input
                  className="input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
            )}
            {(factor || setup) && (
              <button type="button" className="btn" onClick={() => void verify()}>
                {t(locale, 'admin.verify')}
              </button>
            )}
            {failed && (
              <p role="alert" className="text-sm text-red-700">
                {t(locale, 'admin.failed')}
              </p>
            )}
          </div>
        )}
        <DialogClose className="btn self-end">{t(locale, 'account.dismiss')}</DialogClose>
      </DialogContent>
    </Dialog>
  );
}
