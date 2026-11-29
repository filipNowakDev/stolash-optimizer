// Each drawer of a compartment with its own height and kind, listed from the top.
import { useState } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';
import type { CustomBoard } from '../core/custom';
import type { Drawer, DrawerSize } from '../core/drawers';
import { DRAWER_TYPES } from '../core/drawerTypes';

interface Props {
  locale: Locale;
  /** As they are now, from the bottom up. */
  drawers: Drawer[];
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
  // Heights set by hand before stay typed; an emptied field shares again.
  const [typed, setTyped] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      drawers.flatMap((d, i) =>
        d.held ? [[i, formatNumber(locale, Math.round(d.height * 10) / 10, 1)]] : [],
      ),
    ),
  );
  const [types, setTypes] = useState<Record<number, string>>({});
  const [changed, setChanged] = useState(false);
  const total = height - (drawers.length - 1) * gap;
  const mm = (value: number) => formatNumber(locale, Math.round(value * 10) / 10, 1);

  const held = drawers.map((_, i) => (typed[i]?.trim() ? parseInput(typed[i]) : undefined));
  const readable = held.every((h) => h === undefined || (h !== null && h > 0));
  const sum = held.reduce<number>((all, h) => all + (h ?? 0), 0);
  const free = held.filter((h) => h === undefined).length;
  const share = free > 0 ? (total - sum) / free : 0;
  const next =
    changed && readable
      ? props.build(
          drawers.map((d, i): DrawerSize => ({ height: held[i] ?? null, type: types[i] ?? d.type })),
        )
      : boards;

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
                value={typed[i] ?? ''}
                // Not typed: what an equal share comes to.
                placeholder={mm(share)}
                onFocus={(event) => event.target.select()}
                onChange={(event) => {
                  setTyped({ ...typed, [i]: event.target.value });
                  setChanged(true);
                }}
              />
              <select
                className="input"
                aria-label={t(locale, 'drawers.kind', { n })}
                value={types[i] ?? drawer.type}
                onChange={(event) => {
                  setTypes({ ...types, [i]: event.target.value });
                  setChanged(true);
                }}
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
          {readable && free === 0 && Math.abs(sum - total) > 1
            ? t(locale, 'drawers.sum', { sum: mm(sum), total: mm(total) })
            : t(locale, 'fill.noFit')}
        </span>
      )}
    </form>
  );
}
