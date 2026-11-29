// The size the boards of one material are sold in.
import { useState } from 'react';
import { t, type Locale } from '../i18n';
import { formatNumber, materialName } from './format';
import { parseInput } from './validate';

interface Props {
  locale: Locale;
  material: string;
  size: { length: number; width: number };
  /** Whether it was set for this material rather than taken as usual. */
  own: boolean;
  /** Null goes back to the usual size. */
  onChange: (size: { length: number; width: number } | null) => void;
}

export function BoardSizeInput({ locale, material, size, own, onChange }: Props) {
  const [text, setText] = useState<{ length?: string; width?: string }>({});
  const field = (side: 'length' | 'width') => (
    <input
      className="input w-20 py-0.5"
      inputMode="decimal"
      aria-label={`${t(locale, `materials.board.${side}`)}: ${materialName(locale, material)}`}
      value={text[side] ?? formatNumber(locale, size[side], 1)}
      onChange={(event) => setText({ ...text, [side]: event.target.value })}
      // Taken over on leaving, so that nothing is recalculated at every digit.
      onBlur={() => {
        const typed = text[side];
        setText({});
        if (typed === undefined) return;
        const value = parseInput(typed);
        if (value !== null && value > 0) onChange({ ...size, [side]: value });
      }}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
  return (
    <span className="flex items-center gap-1 text-sm">
      {t(locale, 'materials.board')}
      {field('length')}×{field('width')}mm
      {own && (
        <button type="button" className="btn py-0.5" onClick={() => onChange(null)}>
          {t(locale, 'materials.board.usual')}
        </button>
      )}
    </span>
  );
}
