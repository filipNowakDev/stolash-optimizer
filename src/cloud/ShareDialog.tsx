import { useCallback, useEffect, useState } from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/ui/dialog';
import { t, type Locale } from '../i18n';
import { NotSavedYet, type ShareRow, type Sharing } from './Cloud';
import { shareUrl } from './share';

interface Props {
  locale: Locale;
  sharing: Sharing;
  composition: { id: string; name: string };
}

type Expiry = '7' | '30' | 'never';

const here = () => ({ origin: window.location.origin, pathname: window.location.pathname });

/** The button in the composition's toolbar, and the dialog it opens. */
export function ShareButton({ locale, sharing, composition }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn self-start" onClick={() => setOpen(true)}>
        {t(locale, 'share.button')}
      </button>
      {open && (
        <ShareDialog
          locale={locale}
          sharing={sharing}
          composition={composition}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ShareDialog({
  locale,
  sharing,
  composition,
  onClose,
}: Props & { onClose: () => void }) {
  const [links, setLinks] = useState<ShareRow[] | null>(null);
  const [expiry, setExpiry] = useState<Expiry>('30');
  const [problem, setProblem] = useState<'share.offline' | 'share.failed' | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLinks(await sharing.shares(composition.id));
    } catch (error) {
      console.error(error);
      setLinks([]);
      setProblem('share.failed');
    }
  }, [sharing, composition.id]);
  useEffect(() => void load(), [load]);

  const date = (iso: string) => new Date(iso).toLocaleDateString(locale);

  const create = async () => {
    setProblem(null);
    setBusy(true);
    try {
      await sharing.createShare(composition.id, expiry === 'never' ? null : Number(expiry));
      await load();
    } catch (error) {
      console.error(error);
      setProblem(error instanceof NotSavedYet ? 'share.offline' : 'share.failed');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    if (!window.confirm(t(locale, 'share.confirmRevoke'))) return;
    setProblem(null);
    try {
      await sharing.revokeShare(id);
      await load();
    } catch (error) {
      console.error(error);
      setProblem('share.failed');
    }
  };

  const copy = async (link: ShareRow) => {
    try {
      await navigator.clipboard.writeText(shareUrl(link.token, here()));
      setCopied(link.id);
    } catch {
      // No clipboard here: the link is in its field, to select by hand.
      setCopied(null);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(40rem,calc(100vw-2rem))]">
        <DialogTitle>{t(locale, 'share.title')}</DialogTitle>
        <DialogDescription>{t(locale, 'share.hint')}</DialogDescription>

        <div className="flex flex-wrap items-end gap-2">
          <label className="field">
            {t(locale, 'share.expires')}
            <select
              className="input"
              value={expiry}
              onChange={(event) => setExpiry(event.target.value as Expiry)}
            >
              {(['7', '30', 'never'] as const).map((id) => (
                <option key={id} value={id}>
                  {t(locale, `share.expiry.${id}`)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void create()}>
            {t(locale, 'share.create')}
          </button>
        </div>
        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {t(locale, problem)}
          </p>
        )}

        <h3 className="font-semibold">{t(locale, 'share.links')}</h3>
        {links && links.length === 0 && <p className="muted">{t(locale, 'share.none')}</p>}
        <ul className="flex flex-col gap-3" aria-label={t(locale, 'share.links')}>
          {links?.map((link) => (
            <li key={link.id} className="flex flex-col gap-1 border-b border-slate-200 pb-3">
              <input
                readOnly
                className="input w-full text-xs"
                aria-label={t(locale, 'share.copy')}
                value={shareUrl(link.token, here())}
                onFocus={(event) => event.currentTarget.select()}
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className="muted">
                  {t(locale, 'share.created', { date: date(link.created_at) })} ·{' '}
                  {link.expires_at
                    ? t(locale, 'share.until', { date: date(link.expires_at) })
                    : t(locale, 'share.noEnd')}
                </span>
                <button type="button" className="btn ml-auto" onClick={() => void copy(link)}>
                  {copied === link.id ? t(locale, 'share.copied') : t(locale, 'share.copy')}
                </button>
                <button type="button" className="btn text-red-700" onClick={() => void revoke(link.id)}>
                  {t(locale, 'share.revoke')}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <DialogClose className="btn self-end">{t(locale, 'account.dismiss')}</DialogClose>
      </DialogContent>
    </Dialog>
  );
}
