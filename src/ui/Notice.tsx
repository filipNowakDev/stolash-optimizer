// Says what a click just did to the cut lists, where it cannot be missed.
import { useEffect } from 'react';
import { t, type Locale } from '../i18n';

/** Long enough to read and to take it back. */
const SHOWN = 8000;

export interface NoticeText {
  text: string;
  /** Takes the change back. */
  undo?: () => void;
}

interface Props {
  locale: Locale;
  notice: NoticeText | null;
  onClose: () => void;
}

export function Notice({ locale, notice, onClose }: Props) {
  useEffect(() => {
    if (!notice) return;
    // Another message starts the time again.
    const timer = window.setTimeout(onClose, SHOWN);
    return () => window.clearTimeout(timer);
  }, [notice]); // eslint-disable-line react-hooks/exhaustive-deps

  // The region stays, so that a reader announces what is put into it.
  return (
    <div
      aria-live="polite"
      data-testid="notice"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3 print:hidden"
    >
      {notice && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-xl">
          <span aria-hidden="true">✓</span>
          <span>{notice.text}</span>
          {notice.undo && (
            <button
              type="button"
              className="cursor-pointer rounded px-2 py-1 font-semibold text-indigo-300 underline"
              onClick={() => {
                notice.undo!();
                onClose();
              }}
            >
              {t(locale, 'notice.undo')}
            </button>
          )}
          <button
            type="button"
            className="cursor-pointer rounded px-2 py-1"
            aria-label={t(locale, 'notice.close')}
            onClick={onClose}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
