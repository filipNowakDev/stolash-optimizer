// Each drawer of a compartment with its own height and kind, listed from the top.
import { useState } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';
import type { CustomBoard } from '../core/custom';
import type { DrawerSize } from '../core/drawers';
import { DRAWER_TYPES } from '../core/drawerTypes';

interface Props {
  locale: Locale;
  /** As they are now, from the bottom up. */
  drawers: DrawerSize[];
  /** What the fronts and the gaps between them add up to. */
  height: number;
  gap: number;
  /** Behind a door, so that only kinds made for that are offered. */
  internal: boolean;
  boards: CustomBoard[];
  /** The boards with those drawers, or the same boards when they cannot be had. */
  build: (sizes: DrawerSize[]) => CustomBoard[];
  onApply: (boards: CustomBoard[]) => void;
}

export function DrawerSizes(props: Props) {
  const { locale, drawers, height, gap, internal, boards } = props;
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [types, setTypes] = useState<Record<number, string>>({});
  const total = height - (drawers.length - 1) * gap;
  const mm = (value: number) => formatNumber(locale, Math.round(value * 10) / 10, 1);

  // The lowest drawer left alone takes up what the others leave.
  const rest = drawers.findIndex((_, i) => typed[i] === undefined);
  const given = drawers.map((drawer, i) =>
    typed[i] === undefined ? drawer.height : parseInput(typed[i]),
  );
  if (rest >= 0 && given.every((h, i) => i === rest || h !== null))
    given[rest] = total - given.reduce<number>((sum, h, i) => (i === rest ? sum : sum + h!), 0);

  const changed = Object.keys(typed).length > 0 || Object.keys(types).length > 0;
  const readable = given.every((h) => h !== null && h > 0);
  const next =
    changed && readable
      ? props.build(drawers.map((d, i) => ({ height: given[i]!, type: types[i] ?? d.type })))
      : boards;
  const sum = given.reduce<number>((all, h) => all + (h ?? 0), 0);

  return (
    <form
      aria-label={t(locale, 'drawers.sizes')}
      className="flex flex-col items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (next !== boards) props.onApply(next);
      }}
    >
      {drawers
        .map((drawer, i) => {
          const n = drawers.length - i;
          return (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <span className="w-24">{t(locale, 'drawers.number', { n })}</span>
              <input
                type="text"
                inputMode="decimal"
                className="input w-24"
                aria-label={t(locale, 'drawers.height', { n })}
                value={typed[i] ?? (given[i] === null ? '' : mm(given[i]!))}
                onFocus={(event) => event.target.select()}
                onChange={(event) => setTyped({ ...typed, [i]: event.target.value })}
              />
              <select
                className="input"
                aria-label={t(locale, 'drawers.kind', { n })}
                value={types[i] ?? drawer.type}
                onChange={(event) => setTypes({ ...types, [i]: event.target.value })}
              >
                {DRAWER_TYPES.filter((type) => !internal || type.internal).map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name ?? t(locale, 'fill.system.board')}
                  </option>
                ))}
              </select>
            </div>
          );
        })
        .reverse()}
      <span className="muted">{t(locale, 'drawers.hint', { total: mm(total) })}</span>
      <button type="submit" className="btn" disabled={next === boards}>
        {t(locale, 'drawers.apply')}
      </button>
      {changed && next === boards && (
        <span className="text-red-700">
          {readable && Math.abs(sum - total) > 1
            ? t(locale, 'drawers.sum', { sum: mm(sum), total: mm(total) })
            : t(locale, 'fill.noFit')}
        </span>
      )}
    </form>
  );
}
