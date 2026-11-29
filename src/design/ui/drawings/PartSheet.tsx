// One element with its holes, dimensioned from the lower left corner.
import { t, type Locale } from '../../../i18n';
import { formatNumber } from '../../../ui/format';
import type { Element, PartHole } from '../../core/elements';
import { Across, Sheet, SHEET, TEXT, THICK, THIN, TitleBlock, Up } from './dimensions';

/** The room the board itself is drawn in. */
const AREA = { left: 26, top: 14, width: 150, height: 112 };
const ROWS = 34;

const unique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/** The milled part of a front: its outline, grooves and size. */
function Milled(props: {
  area: NonNullable<Element['milled']>;
  x: (value: number) => number;
  y: (value: number) => number;
  mm: (value: number) => string;
}) {
  const { area, x, y, mm } = props;
  const { pitch, along } = area;
  const grooves: number[] = [];
  if (area.pattern !== 'frame')
    for (let at = pitch / 2; at < (along ? area.width : area.length); at += pitch) grooves.push(at);
  const [left, right] = [x(area.x), x(area.x + area.length)];
  const [top, bottom] = [y(area.y + area.width), y(area.y)];
  return (
    <g strokeDasharray={area.seen ? undefined : '1.5 1'}>
      <rect x={left} y={top} width={right - left} height={bottom - top} {...THIN} />
      {grooves.map((at) =>
        along ? (
          <line key={at} x1={left} x2={right} y1={y(area.y + at)} y2={y(area.y + at)} {...THIN} />
        ) : (
          <line key={at} y1={top} y2={bottom} x1={x(area.x + at)} x2={x(area.x + at)} {...THIN} />
        ),
      )}
      <text x={(left + right) / 2} y={(top + bottom) / 2} textAnchor="middle" fontWeight="bold">
        {mm(area.length)} × {mm(area.width)}
        {area.pattern !== 'frame' && ` / ${mm(pitch)}`}
      </text>
    </g>
  );
}

export function PartSheet({ locale, element, box }: { locale: Locale; element: Element; box: string }) {
  const mm = (value: number) => formatNumber(locale, value, 1);
  const { length, width, holes, marks, banded } = element;
  const scale = Math.min(AREA.width / length, AREA.height / width);
  const x = (value: number) => AREA.left + value * scale;
  // The board's own y runs up, the sheet's down.
  const y = (value: number) => AREA.top + (width - value) * scale;
  const bottom = y(0);
  const title = `${element.number}. ${element.name}`;

  // Positions to dimension: along the length and up the width.
  const flat = holes.filter((h) => h.where === 'face' || h.where === 'back');
  const across = unique([
    ...flat.map((h) => h.x),
    ...holes.filter((h) => h.where === 'bottom' || h.where === 'top').map((h) => h.x),
    ...marks.filter((m) => m.vertical).map((m) => m.at),
  ]);
  const up = unique([
    ...flat.map((h) => h.y),
    ...holes.filter((h) => h.where === 'left' || h.where === 'right').map((h) => h.y),
    ...marks.filter((m) => !m.vertical).map((m) => m.at),
  ]);
  /** Labels pushed apart where positions are close together. */
  const spread = (places: number[], towards: 1 | -1) => {
    let last = -Infinity * towards;
    return places.map((place) => {
      const free = towards > 0 ? Math.max(place, last + TEXT) : Math.min(place, last - TEXT);
      last = free;
      return free;
    });
  };
  const acrossLabels = spread(across.map(x), 1);
  const upLabels = spread(up.map(y), -1);

  const edge = (side: 'left' | 'right' | 'bottom' | 'top') => {
    const [x1, y1, x2, y2] = {
      left: [x(0), y(0), x(0), y(width)],
      right: [x(length), y(0), x(length), y(width)],
      bottom: [x(0), y(0), x(length), y(0)],
      top: [x(0), y(width), x(length), y(width)],
    }[side];
    return <line key={side} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#000" strokeWidth={1.4} />;
  };

  const draw = (hole: PartHole, i: number) => {
    const r = Math.max((hole.d / 2) * scale, 0.5);
    if (hole.where === 'face' || hole.where === 'back')
      return (
        <g key={i}>
          <circle
            cx={x(hole.x)}
            cy={y(hole.y)}
            r={r}
            {...(hole.where === 'face' ? THICK : THIN)}
            strokeDasharray={hole.where === 'back' ? '0.8 0.6' : undefined}
          />
          <path
            d={`M${x(hole.x) - r - 0.8} ${y(hole.y)}h${2 * r + 1.6}M${x(hole.x)} ${y(hole.y) - r - 0.8}v${2 * r + 1.6}`}
            {...THIN}
          />
        </g>
      );
    // Into an edge: shown from the edge inwards, as hidden lines.
    const deep = Math.max((hole.depth ?? 0) * scale, 1);
    const wide = Math.max(hole.d * scale, 0.8);
    const along = hole.where === 'left' || hole.where === 'right';
    const left = hole.where === 'left' ? x(0) : hole.where === 'right' ? x(length) - deep : x(hole.x) - wide / 2;
    const top = along ? y(hole.y) - wide / 2 : hole.where === 'top' ? y(width) : y(0) - deep;
    return (
      <rect
        key={i}
        x={left}
        y={top}
        width={along ? deep : wide}
        height={along ? wide : deep}
        {...THIN}
        strokeDasharray="0.8 0.6"
      />
    );
  };

  const rows = holes.slice(0, ROWS);
  const columns = [
    t(locale, 'drawings.col.where'),
    'X',
    'Y',
    'Ø',
    t(locale, 'drawings.col.depth'),
  ];
  const table = (list: PartHole[], left: number) => (
    <g key={left} transform={`translate(${left} 8)`}>
      {columns.map((head, i) => (
        <text key={head} x={[0, 38, 52, 64, 74][i]} y={0} fontWeight="bold">
          {head}
        </text>
      ))}
      {list.map((hole, row) => (
        <g key={row} transform={`translate(0 ${4 + row * 4})`}>
          <text x={0}>{t(locale, `drawings.where.${hole.where}`)}</text>
          <text x={38}>{mm(hole.x)}</text>
          <text x={52}>{mm(hole.y)}</text>
          <text x={64}>{mm(hole.d)}</text>
          <text x={74}>{hole.depth === null ? t(locale, 'drawings.through') : mm(hole.depth)}</text>
        </g>
      ))}
    </g>
  );
  // Three columns of the rest to a sheet.
  const rest = holes.slice(ROWS);
  const pages = Array.from({ length: Math.ceil(rest.length / (3 * ROWS)) }, (_, page) =>
    rest.slice(page * 3 * ROWS, (page + 1) * 3 * ROWS),
  );

  return (
    <>
    <Sheet label={title}>
      <rect x={x(0)} y={y(width)} width={length * scale} height={width * scale} {...THICK} />
      {banded.map(edge)}
      {element.milled && <Milled area={element.milled} x={x} y={y} mm={mm} />}
      {holes.map(draw)}
      {marks.map((mark, i) => (
        <g key={`mark-${i}`}>
          <line
            x1={mark.vertical ? x(mark.at) : x(0)}
            y1={mark.vertical ? y(0) : y(mark.at)}
            x2={mark.vertical ? x(mark.at) : x(length)}
            y2={mark.vertical ? y(width) : y(mark.at)}
            {...THIN}
            strokeDasharray="4 1 1 1"
          />
          <text x={x(0) + 2} y={(mark.vertical ? y(width / 2) : y(mark.at)) - 1}>
            {t(locale, 'drawings.runner')}
            {mark.fromFront.length > 0 &&
              `: ${t(locale, 'drawings.fromFront', { list: mark.fromFront.map(mm).join(', ') })}`}
          </text>
        </g>
      ))}

      <Across x1={x(0)} x2={x(length)} at={AREA.top - 5} from={y(width)} text={mm(length)} />
      {/* On the right, clear of the positions listed up the left. */}
      <Up y1={y(width)} y2={bottom} at={x(length) + 7} from={x(length)} text={mm(width)} />
      {across.map((value, i) => (
        <g key={`x-${value}`}>
          <path d={`M${x(value)} ${bottom}v2L${acrossLabels[i]} ${bottom + 6}v2`} {...THIN} />
          <text transform={`translate(${acrossLabels[i]! + 1} ${bottom + 9}) rotate(-90)`} textAnchor="end">
            {mm(value)}
          </text>
        </g>
      ))}
      {up.map((value, i) => (
        <g key={`y-${value}`}>
          <path d={`M${x(0)} ${y(value)}h-2L${x(0) - 6} ${upLabels[i]}h-2`} {...THIN} />
          <text x={x(0) - 8.5} y={upLabels[i]! + 1} textAnchor="end">
            {mm(value)}
          </text>
        </g>
      ))}

      {rows.length > 0 && table(rows, 188)}
      {rest.length > 0 && (
        <text x={188} y={12 + ROWS * 4}>
          {t(locale, 'drawings.more', { n: rest.length })}
        </text>
      )}

      <text x={8} y={SHEET.height - 12}>
        {t(locale, 'drawings.legend')}
      </text>
      <text x={8} y={SHEET.height - 7}>
        {t(locale, 'drawings.seen', { face: t(locale, `drawings.face.${element.seen}`) })}
      </text>
      <TitleBlock
        lines={[
          title,
          `${mm(length)} × ${mm(width)} × ${mm(element.thickness)} mm, ${t(locale, 'role.quantity')}: ${element.quantity}`,
          element.material,
          `${box} · ${t(locale, 'drawings.scale', { n: formatNumber(locale, 1 / scale, 1) })}`,
        ]}
      />
    </Sheet>
    {pages.map((list, page) => {
      const label = `${title} (${page + 2})`;
      return (
        <Sheet key={label} label={label}>
          {[0, 1, 2].map((i) => {
            const part = list.slice(i * ROWS, (i + 1) * ROWS);
            return part.length > 0 ? table(part, 8 + i * 90) : null;
          })}
          <TitleBlock lines={[label, box]} />
        </Sheet>
      );
    })}
    </>
  );
}
