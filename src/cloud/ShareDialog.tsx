import { useCallback, useEffect, useState } from 'react';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../components/ui/dialog';
import { t, type Locale } from '../i18n';
import { AlreadyShared, NotSavedYet, type ShareRow, type Sharing } from './Cloud';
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

/** A composition has one link: on, with its address to copy, or off. */
function ShareDialog({
  locale,
  sharing,
  composition,
  onClose,
}: Props & { onClose: () => void }) {
  // Undefined while it is being read.
  const [link, setLink] = useState<ShareRow | null | undefined>(undefined);
  const [expiry, setExpiry] = useState<Expiry>('30');
  const [problem, setProblem] = useState<'share.offline' | 'share.failed' | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLink(await sharing.shareOf(composition.id));
    } catch (error) {
      console.error(error);
      setLink(null);
      setProblem('share.failed');
    }
  }, [sharing, composition.id]);
  useEffect(() => void load(), [load]);

  const date = (iso: string) => new Date(iso).toLocaleDateString(locale);
  const address = link ? shareUrl(link.token, here()) : '';

  const turnOn = async () => {
    setProblem(null);
    setBusy(true);
    try {
      await sharing.createShare(composition.id, expiry === 'never' ? null : Number(expiry));
      setCopied(false);
      await load();
    } catch (error) {
      // Switched on from somewhere else in the meantime: show that link.
      if (error instanceof AlreadyShared) await load();
      else {
        console.error(error);
        setProblem(error instanceof NotSavedYet ? 'share.offline' : 'share.failed');
      }
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    if (!link || !window.confirm(t(locale, 'share.confirmRevoke'))) return;
    setProblem(null);
    try {
      await sharing.revokeShare(link.id);
      await load();
    } catch (error) {
      console.error(error);
      setProblem('share.failed');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      // No clipboard here: the link is in its field, to select by hand.
      setCopied(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="w-[min(40rem,calc(100vw-2rem))]">
        <DialogTitle>{t(locale, 'share.title')}</DialogTitle>
        <DialogDescription>{t(locale, 'share.hint')}</DialogDescription>

        {problem && (
          <p role="alert" className="text-sm text-red-700">
            {t(locale, problem)}
          </p>
        )}

        {link === undefined ? null : link ? (
          <section aria-label={t(locale, 'share.links')} className="flex flex-col gap-2">
            <p role="status" className="font-medium">
              {t(locale, 'share.on')}
            </p>
            <input
              readOnly
              className="input w-full text-xs"
              aria-label={t(locale, 'share.copy')}
              value={address}
              onFocus={(event) => event.currentTarget.select()}
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="muted">
                {t(locale, 'share.created', { date: date(link.created_at) })} ·{' '}
                {link.expires_at
                  ? t(locale, 'share.until', { date: date(link.expires_at) })
                  : t(locale, 'share.noEnd')}
              </span>
              <button type="button" className="btn ml-auto" onClick={() => void copy()}>
                {copied ? t(locale, 'share.copied') : t(locale, 'share.copy')}
              </button>
              <button type="button" className="btn text-red-700" onClick={() => void turnOff()}>
                {t(locale, 'share.revoke')}
              </button>
            </div>
            <p className="muted">{t(locale, 'share.again')}</p>
          </section>
        ) : (
          <section aria-label={t(locale, 'share.links')} className="flex flex-col gap-3">
            <p role="status" className="font-medium">
              {t(locale, 'share.none')}
            </p>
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
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void turnOn()}
              >
                {t(locale, 'share.create')}
              </button>
            </div>
          </section>
        )}
        <DialogClose className="btn self-end">{t(locale, 'account.dismiss')}</DialogClose>
      </DialogContent>
    </Dialog>
  );
}
