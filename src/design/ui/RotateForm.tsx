import { t, type Locale } from '../../i18n';
import type { CustomBoard, CustomParams } from '../core/custom';
import { VIEW_NAMES, type ViewName } from '../core/rotate';
import { tiltBoard, turnBoard } from '../core/turn';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  params: CustomParams;
  boards: CustomBoard[];
  board: CustomBoard;
  onChange: (boards: CustomBoard[]) => void;
}

/** Quarter turns, and a tilt by any angle. */
export function RotateForm({ locale, params, boards, board, onChange }: Props) {
  const { tilt } = board;
  const set = (next: CustomBoard['tilt']) => onChange(tiltBoard(params, boards, board.id, next));

  return (
    <fieldset className="col-span-2 grid grid-cols-2 items-end gap-3">
      <legend className="mb-2 font-semibold">{t(locale, 'rotate.title')}</legend>
      <div className="col-span-2 flex flex-wrap gap-2">
        {VIEW_NAMES.map((view) => (
          <button
            key={view}
            type="button"
            className="btn"
            onClick={() => onChange(turnBoard(params, boards, board.id, view))}
          >
            {t(locale, `rotate.turn.${view}`)}
          </button>
        ))}
      </div>
      <label className="field">
        {t(locale, 'rotate.tilt')}
        <select
          className="input w-full"
          value={tilt?.view ?? ''}
          onChange={(event) => {
            const view = event.target.value as ViewName | '';
            set(view ? { view, angle: tilt?.angle ?? 45 } : undefined);
          }}
        >
          <option value="">{t(locale, 'rotate.straight')}</option>
          {VIEW_NAMES.map((view) => (
            <option key={view} value={view}>
              {t(locale, `sketch.${view}`)}
            </option>
          ))}
        </select>
      </label>
      {tilt && (
        <>
          <NumberInput
            key={`${board.id}:${tilt.view}`}
            locale={locale}
            label={t(locale, 'rotate.angle')}
            value={tilt.angle}
            onChange={(angle) => set({ ...tilt, angle })}
          />
          <p className="muted col-span-2">{t(locale, 'rotate.hint')}</p>
        </>
      )}
    </fieldset>
  );
}
