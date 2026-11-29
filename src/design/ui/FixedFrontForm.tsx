// A door over part of an opening, a fixed front over the rest.
import { useState } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';
import type { CustomBoard } from '../core/custom';
import type { FixedFront } from '../core/fixedFront';

interface Props {
  locale: Locale;
  /** The width of the opening, to propose half of. */
  opening: number;
  /** The boards with that arrangement, or the same boards when it cannot be had. */
  build: (spec: FixedFront) => CustomBoard[];
  boards: CustomBoard[];
  onApply: (boards: CustomBoard[]) => void;
}

export function FixedFrontForm({ locale, opening, build, boards, onApply }: Props) {
  const [side, setSide] = useState<FixedFront['side']>('right');
  const [hungOn, setHungOn] = useState<FixedFront['hungOn']>('fixed');
  const [text, setText] = useState(formatNumber(locale, Math.round(opening / 2), 1));
  const width = parseInput(text);
  const next = width === null ? boards : build({ side, width, hungOn });

  return (
    <form
      aria-label={t(locale, 'fixed.title')}
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (next !== boards) onApply(next);
      }}
    >
      <select
        className="input"
        aria-label={t(locale, 'fixed.side')}
        value={side}
        onChange={(event) => setSide(event.target.value as FixedFront['side'])}
      >
        <option value="right">{t(locale, 'fixed.side.right')}</option>
        <option value="left">{t(locale, 'fixed.side.left')}</option>
      </select>
      <input
        type="text"
        inputMode="decimal"
        className="input w-20"
        aria-label={t(locale, 'fixed.width')}
        title={t(locale, 'fixed.width')}
        value={text}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setText(event.target.value)}
      />
      <select
        className="input"
        aria-label={t(locale, 'fixed.hung')}
        value={hungOn}
        onChange={(event) => setHungOn(event.target.value as FixedFront['hungOn'])}
      >
        <option value="fixed">{t(locale, 'fixed.hung.fixed')}</option>
        <option value="side">{t(locale, 'fixed.hung.side')}</option>
      </select>
      <button type="submit" className="btn" disabled={next === boards}>
        {t(locale, 'fixed.add')}
      </button>
      {next === boards && <span className="text-red-700">{t(locale, 'fill.noFit')}</span>}
    </form>
  );
}
