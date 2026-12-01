// What one board of a material costs, where it differs from the usual price.
import { useState } from 'react';
import { t, type Locale } from '../i18n';
import { formatMoney, materialName } from './format';
import { parseInput } from './validate';

interface Props {
  locale: Locale;
  material: string;
  /** The usual price, which an empty field falls back to. */
  usual: number;
  /** The price set for this material, if there is one. */
  own: number | undefined;
  /** Undefined goes back to the usual price. */
  onChange: (price: number | undefined) => void;
}

export function BoardPriceInput({ locale, material, usual, own, onChange }: Props) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="flex items-center gap-1 text-sm">
      {t(locale, 'materials.boardPrice')}
      <input
        className="input w-24 py-0.5"
        inputMode="decimal"
        aria-label={`${t(locale, 'materials.boardPrice')}: ${materialName(locale, material)}`}
        placeholder={formatMoney(locale, usual)}
        value={text ?? (own === undefined ? '' : formatMoney(locale, own))}
        onChange={(event) => setText(event.target.value)}
        // Taken over on leaving, so that nothing is recalculated at every digit.
        onBlur={() => {
          const typed = text;
          setText(null);
          if (typed === null) return;
          if (typed.trim() === '') return onChange(undefined);
          const value = parseInput(typed);
          if (value !== null) onChange(value);
        }}
        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
      />
    </label>
  );
}
