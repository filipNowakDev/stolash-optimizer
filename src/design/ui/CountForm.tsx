// How many to put in a compartment, typed. Nought takes them out.
import { useState } from 'react';
import { t, type Locale } from '../../i18n';
import type { CustomBoard } from '../core/custom';

interface Props {
  locale: Locale;
  label: string;
  /** The name of the button, which only reads "Set". */
  action: string;
  current: number;
  /** The boards with that many, or the same boards when they do not fit. */
  build: (count: number) => CustomBoard[];
  boards: CustomBoard[];
  onApply: (boards: CustomBoard[]) => void;
}

export function CountForm({ locale, label, action, current, build, boards, onApply }: Props) {
  const [text, setText] = useState(String(current));
  const count = /^\d{1,2}$/.test(text.trim()) ? Number(text) : null;
  const next = count === null ? boards : build(count);
  const refused = count !== null && next === boards && count !== current;

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (next !== boards) onApply(next);
      }}
    >
      <input
        type="text"
        inputMode="numeric"
        className="input w-16"
        aria-label={label}
        value={text}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setText(event.target.value)}
      />
      <button type="submit" className="btn" aria-label={action} disabled={next === boards}>
        {t(locale, 'fill.set')}
      </button>
      {refused && <span className="text-red-700">{t(locale, 'fill.noFit')}</span>}
    </form>
  );
}
