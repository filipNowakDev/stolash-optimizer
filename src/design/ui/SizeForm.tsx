// One dimension of a compartment, typed in millimetres.
import { useState } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';

interface Props {
  locale: Locale;
  label: string;
  action: string;
  value: number;
  /** What would happen, or null when that size cannot be had. */
  build: (size: number) => object | null;
  onApply: (size: number) => void;
}

export function SizeForm({ locale, label, action, value, build, onApply }: Props) {
  const [text, setText] = useState(formatNumber(locale, value, 1));
  const size = parseInput(text);
  const changed = size !== null && Math.abs(size - value) > 0.05;
  const possible = changed && build(size) !== null;

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (possible) onApply(size);
      }}
    >
      <label className="flex items-center gap-2">
        {label}
        <input
          type="text"
          inputMode="decimal"
          className="input w-20"
          value={text}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <button type="submit" className="btn" aria-label={action} disabled={!possible}>
        {t(locale, 'fill.set')}
      </button>
      {changed && !possible && <span className="text-red-700">{t(locale, 'fill.noFit')}</span>}
    </form>
  );
}
