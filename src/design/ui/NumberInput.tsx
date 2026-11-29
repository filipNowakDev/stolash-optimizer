import { useState } from 'react';
import type { Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';

/** Unlike the settings fields, offsets may be negative. */
const parse = (text: string) => {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(clean) ? Number(clean) : null;
};

interface Props {
  locale: Locale;
  label: string;
  value: number;
  error?: string | null;
  onChange: (value: number) => void;
}

/** Keeps what is being typed; a number is passed on as soon as the text reads as one. */
export function NumberInput({ locale, label, value, error, onChange }: Props) {
  const [text, setText] = useState<string | null>(null);
  return (
    <label className="field">
      {label}
      <input
        inputMode="decimal"
        className="input w-full"
        aria-invalid={!!error || (text !== null && parse(text) === null)}
        value={text ?? formatNumber(locale, value)}
        onChange={(event) => {
          setText(event.target.value);
          const number = parse(event.target.value);
          if (number !== null) onChange(number);
        }}
        onBlur={() => setText(null)}
      />
      {error && <span className="font-normal text-red-700">{error}</span>}
    </label>
  );
}
