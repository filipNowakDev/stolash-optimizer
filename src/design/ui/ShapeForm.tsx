import { t, type Locale } from '../../i18n';
import { planeAxes, type CustomBoard, type Rect } from '../core/custom';
import {
  rectangleOutline,
  splitEdge,
  type Inset,
  type Side,
  type Vertex,
} from '../core/shape';
import { NumberInput } from './NumberInput';

interface Props {
  locale: Locale;
  board: CustomBoard;
  rect: Rect | undefined;
  onChange: (board: CustomBoard) => void;
}

/** The outline of a board, point by point. */
export function ShapeForm({ locale, board, rect, onChange }: Props) {
  const [u, w] = planeAxes(board.thicknessAxis);
  const { outline } = board;

  if (!outline) {
    const banded = (face: string) => board.banded.includes(face as never);
    return (
      <button
        type="button"
        className="btn col-span-2"
        onClick={() =>
          onChange({
            ...board,
            outline: rectangleOutline({
              uMin: banded(`-${u}`),
              uMax: banded(`+${u}`),
              wMin: banded(`-${w}`),
              wMax: banded(`+${w}`),
            }),
          })
        }
      >
        {t(locale, 'shape.start')}
      </button>
    );
  }

  const set = (index: number, vertex: Vertex) =>
    onChange({ ...board, outline: outline.map((v, i) => (i === index ? vertex : v)) });

  const coordinate = (index: number, key: 'u' | 'w') => {
    const axis = key === 'u' ? u : w;
    const inset: Inset = outline[index]![key];
    const label = `${t(locale, 'shape.point', { n: index + 1 })}, ${t(locale, `custom.axis.${axis}`)}`;
    const change = (next: Inset) => set(index, { ...outline[index]!, [key]: next });
    return (
      <>
        <label className="field">
          {label}
          <select
            className="input w-full"
            value={inset.side}
            onChange={(event) => change({ ...inset, side: event.target.value as Side })}
          >
            {(['min', 'max'] as const).map((side) => (
              <option key={side} value={side}>
                {t(locale, 'shape.fromEdge', { edge: t(locale, `custom.face.${axis}.${side}`) })}
              </option>
            ))}
          </select>
        </label>
        <NumberInput
          key={`${board.id}:${outline.length}:${index}:${key}:${inset.side}`}
          locale={locale}
          label={`${label}: ${t(locale, 'custom.mm')}`}
          value={inset.offset}
          onChange={(offset) => change({ ...inset, offset })}
        />
      </>
    );
  };

  return (
    <fieldset className="col-span-2 grid grid-cols-2 items-end gap-3">
      <legend className="mb-2 font-semibold">{t(locale, 'shape.title')}</legend>
      {outline.map((vertex, i) => (
        <div key={i} className="col-span-2 grid grid-cols-2 items-end gap-3 border-b border-slate-100 pb-3">
          {coordinate(i, 'u')}
          {coordinate(i, 'w')}
          <label className="check col-span-2">
            <input
              type="checkbox"
              checked={vertex.band}
              onChange={(event) => set(i, { ...vertex, band: event.target.checked })}
            />
            {t(locale, 'shape.band', { from: i + 1, to: ((i + 1) % outline.length) + 1 })}
          </label>
          <button
            type="button"
            className="btn"
            disabled={!rect}
            onClick={() =>
              onChange({ ...board, outline: splitEdge(outline, i, rect![u], rect![w]) })
            }
          >
            {t(locale, 'shape.add', { n: i + 1 })}
          </button>
          <button
            type="button"
            className="btn"
            disabled={outline.length <= 3}
            onClick={() => onChange({ ...board, outline: outline.filter((_, j) => j !== i) })}
          >
            {t(locale, 'shape.remove', { n: i + 1 })}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn col-span-2"
        onClick={() => {
          const { outline: _, ...rectangle } = board;
          onChange(rectangle);
        }}
      >
        {t(locale, 'shape.reset')}
      </button>
    </fieldset>
  );
}
