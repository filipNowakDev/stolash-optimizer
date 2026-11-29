// One element with its holes: stood on end, dimensioned from the nearer lower
// corner, with the table of holes (from the lower left one) on the sheet after.
import { t, type Locale } from '../../../i18n';
import { formatNumber } from '../../../ui/format';
import { upright, type Element, type PartHole } from '../../core/elements';
import { Across, PORTRAIT, Sheet, TEXT, THICK, THIN, TitleBlock, Up } from './dimensions';

/** The room the board itself is drawn in. */
const AREA = { left: 30, top: 26, width: 130, height: 188 };
/** How much wider than scale a long, narrow part may be drawn. */
const STRETCH = 2.5;
export const ROWS = 56;

const GUIDE = { stroke: '#999', strokeWidth: 0.15, fill: 'none', strokeDasharray: '1.2 0.8' } as const;

const unique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);
/** The stretches between the marks, leaving out empty ones. */
const between = (marks: number[]) =>
  unique(marks)
    .slice(1)
    .map((to, i) => [unique(marks)[i]!, to] as const)
    .filter(([a, b]) => b - a > 0.5);

interface Scale {
  x: (value: number) => number;
  y: (value: number) => number;
  mm: (value: number) => string;
}

/** Solid and darker than the guide lines, which grooves must not be taken for. */
const GROOVE = { stroke: '#555', strokeWidth: 0.35, fill: 'none' } as const;

const insetOf = ({ length, width }: NonNullable<Element['milled']>) =>
  Math.min(70, Math.min(length, width) / 4);

/** The milled part of a front: its outline and grooves; the numbers are written below. */
function Milled({ area, x, y }: Omit<Scale, 'mm'> & { area: NonNullable<Element['milled']> }) {
  const { pitch, along, fromFar } = area;
  const [across, high] = [area.length, area.width];
  const frame = area.pattern === 'frame';
  const inset = insetOf(area);
  const grooves: number[] = [];
  if (!frame)
    for (let at = pitch / 2; at < (along ? high : across); at += pitch) grooves.push(at);
  const [left, right] = [x(area.x), x(area.x + across)];
  const [top, bottom] = [y(area.y + high), y(area.y)];
  return (
    <g strokeDasharray={area.seen ? undefined : '3 1'}>
      <rect x={left} y={top} width={right - left} height={bottom - top} {...GROOVE} />
      {frame &&
        [inset, inset + 8].map((i) => (
          <rect
            key={i}
            x={x(area.x + i)}
            y={y(area.y + high - i)}
            width={x(area.x + across - i) - x(area.x + i)}
            height={y(area.y + i) - y(area.y + high - i)}
            {...GROOVE}
          />
        ))}
      {grooves.map((at) => {
        if (along) {
          const level = y(fromFar ? area.y + high - at : area.y + at);
          return <line key={at} x1={left} x2={right} y1={level} y2={level} {...GROOVE} />;
        }
        const place = x(fromFar ? area.x + across - at : area.x + at);
        return <line key={at} y1={top} y2={bottom} x1={place} x2={place} {...GROOVE} />;
      })}
    </g>
  );
}

/**
 * A running dimension: from a ring at the 0 it is measured from, with an arrow
 * at each position pointing away from that 0.
 */
function Running({ from, to, at, up }: { from: number; to: number[]; at: number; up?: boolean }) {
  if (to.length === 0) return null;
  const point = (along: number) => (up ? `${at} ${along}` : `${along} ${at}`);
  const end = to.reduce((far, p) => (Math.abs(p - from) > Math.abs(far - from) ? p : far), from);
  return (
    <g>
      <path d={`M${point(from)}L${point(end)}`} {...THIN} />
      <circle cx={up ? at : from} cy={up ? from : at} r={0.7} {...THIN} fill="#fff" />
      {to.map((tip) => {
        const back = tip - Math.sign(tip - from) * 1.5;
        const wing = (side: number) => (up ? `${at + side} ${back}` : `${back} ${at + side}`);
        return <path key={tip} d={`M${point(tip)}L${wing(0.55)}L${wing(-0.55)}Z`} fill="#000" />;
      })}
    </g>
  );
}

interface Props {
  locale: Locale;
  element: Element;
  /** Which project and box. */
  whose: string;
  /** What the pieces cut to this element are called in the box. */
  pieces: string[];
  /** "Sheet n of N" for this element's page, from nought. */
  sheet: (page: number) => string;
}

export function PartSheet({ locale, element, whose, pieces, sheet }: Props) {
  const mm = (value: number) => formatNumber(locale, value, 1);
  const stood = upright(element);
  const { holes, marks, banded, milled } = stood;
  // Across and up the sheet.
  const turned = element.length > element.width;
  const [wide, high] = turned ? [element.width, element.length] : [element.length, element.width];
  const sy = Math.min(AREA.height / high, AREA.width / wide);
  const sx = Math.min(AREA.width / wide, sy * STRETCH);
  const x = (value: number) => AREA.left + value * sx;
  // The board's own measure runs up, the sheet's down.
  const y = (value: number) => AREA.top + (high - value) * sy;
  const bottom = y(0);
  const title = `${element.number}. ${element.name}`;

  // Positions to dimension, and how far across the board each one's holes lie.
  const flat = holes.filter((h) => h.where === 'face' || h.where === 'back');
  const atX = [...flat, ...holes.filter((h) => h.where === 'bottom' || h.where === 'top')];
  const atY = [...flat, ...holes.filter((h) => h.where === 'left' || h.where === 'right')];
  const across = unique([...atX.map((h) => h.x), ...marks.filter((m) => m.vertical).map((m) => m.at)]);
  const up = unique([...atY.map((h) => h.y), ...marks.filter((m) => !m.vertical).map((m) => m.at)]);

  /** Labels pushed apart where positions are close together. */
  const spread = (places: number[], towards: 1 | -1) => {
    let last = -Infinity * towards;
    return places.map((place) => {
      const free = towards > 0 ? Math.max(place, last + TEXT + 0.4) : Math.min(place, last - TEXT - 0.4);
      last = free;
      return free;
    });
  };
  // Positions past the middle are set out from the right edge.
  const farX = (value: number) => value > wide / 2 + 0.05;
  const fromLeft = across.filter((value) => !farX(value));
  const fromRight = across.filter(farX).reverse();
  const leftLabels = spread(fromLeft.map(x), 1);
  const rightLabels = spread(fromRight.map(x), -1);
  // A height is written on the right when nothing at it is nearer the left edge.
  const farY = (value: number) => {
    const at = atY.filter((h) => h.y === value);
    return at.length > 0 && at.every((h) => farX(h.x)) && !marks.some((m) => !m.vertical && m.at === value);
  };
  const upLeft = up.filter((value) => !farY(value));
  const upRight = up.filter(farY);
  const upLeftLabels = spread(upLeft.map(y), -1);
  const upRightLabels = spread(upRight.map(y), -1);
  /** Room the positions on the right take from the dimensions there. */
  const aside = upRight.length > 0 ? 15 : 0;

  const edge = (side: 'left' | 'right' | 'bottom' | 'top') => {
    const [x1, y1, x2, y2] = {
      left: [x(0), y(0), x(0), y(high)],
      right: [x(wide), y(0), x(wide), y(high)],
      bottom: [x(0), y(0), x(wide), y(0)],
      top: [x(0), y(high), x(wide), y(high)],
    }[side];
    return <line key={side} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#000" strokeWidth={1.4} />;
  };

  const draw = (hole: PartHole, i: number) => {
    const r = Math.max((hole.d / 2) * sy, 0.6);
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
    const sideways = hole.where === 'left' || hole.where === 'right';
    const deep = Math.max((hole.depth ?? 0) * (sideways ? sx : sy), 1.5);
    const across = Math.max(hole.d * (sideways ? sy : sx), 0.8);
    const left = hole.where === 'left' ? x(0) : hole.where === 'right' ? x(wide) - deep : x(hole.x) - across / 2;
    const top = sideways ? y(hole.y) - across / 2 : hole.where === 'top' ? y(high) : y(0) - deep;
    return (
      <rect
        key={i}
        x={left}
        y={top}
        width={sideways ? deep : across}
        height={sideways ? across : deep}
        {...THIN}
        strokeDasharray="0.8 0.6"
      />
    );
  };

  const columns = [t(locale, 'drawings.col.where'), 'X', 'Y', 'Ø', t(locale, 'drawings.col.depth')];
  const table = (list: PartHole[], left: number) => (
    <g key={left} transform={`translate(${left} 14)`}>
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
  // Listed in the order they are met, going up the part; two columns to a sheet.
  const listed = [...holes].sort((a, b) => a.where.localeCompare(b.where) || a.y - b.y || a.x - b.x);
  const holeLists = Array.from({ length: Math.ceil(listed.length / (2 * ROWS)) }, (_, page) =>
    listed.slice(page * 2 * ROWS, (page + 1) * 2 * ROWS),
  );

  const scales =
    Math.abs(sx - sy) < 1e-9
      ? t(locale, 'drawings.scale', { n: formatNumber(locale, 1 / sy, 1) })
      : t(locale, 'drawings.stretched');
  const milling = milled && [
    `${t(locale, 'finish.pattern')}${milled.seen ? '' : ` (${t(locale, 'drawings.where.back')})`}: ${mm(milled.length)} × ${mm(milled.width)} mm`,
    ...(milled.pattern === 'frame'
      ? [t(locale, 'drawings.groove.frame', { mm: mm(insetOf(milled)) })]
      : [
          t(locale, 'finish.every', { pitch: milled.pitch }),
          t(locale, 'drawings.groove.first', { mm: mm(milled.pitch / 2) }),
        ]),
  ].join(', ');
  // The milled area set out from the edges of the part.
  const milledAcross = milled ? between([0, milled.x, milled.x + milled.length, wide]) : [];
  const milledUp = milled ? between([0, milled.y, milled.y + milled.width, high]) : [];

  return (
    <>
      <Sheet label={title}>
        <text x={x(wide / 2)} y={7} textAnchor="middle" fontWeight="bold">
          {title}
        </text>
        <rect x={x(0)} y={y(high)} width={wide * sx} height={high * sy} {...THICK} />
        {banded.map(edge)}
        {milled && <Milled area={milled} x={x} y={y} />}

        {across.map((value) => {
          const reach = Math.max(0, ...atX.filter((h) => h.x === value).map((h) => h.y));
          return <line key={`gx-${value}`} x1={x(value)} x2={x(value)} y1={bottom} y2={y(reach)} {...GUIDE} />;
        })}
        {up.map((value) => {
          const places = atY.filter((h) => h.y === value).map((h) => h.x);
          const [from, to] = farY(value) ? [wide, Math.min(...places)] : [0, Math.max(0, ...places)];
          return <line key={`gy-${value}`} y1={y(value)} y2={y(value)} x1={x(from)} x2={x(to)} {...GUIDE} />;
        })}
        {holes.map(draw)}
        {marks.map((mark, i) => {
          const text = `${t(locale, 'drawings.runner')}${
            mark.fromFront.length > 0
              ? `: ${t(locale, 'drawings.fromFront', { list: mark.fromFront.map(mm).join(', ') })}`
              : ''
          }`;
          return (
            <g key={`mark-${i}`}>
              <line
                x1={mark.vertical ? x(mark.at) : x(0)}
                y1={mark.vertical ? y(0) : y(mark.at)}
                x2={mark.vertical ? x(mark.at) : x(wide)}
                y2={mark.vertical ? y(high) : y(mark.at)}
                {...THIN}
                strokeDasharray="4 1 1 1"
              />
              {mark.vertical ? (
                <text transform={`translate(${x(mark.at) - 1} ${y(high / 2)}) rotate(-90)`} textAnchor="middle">
                  {text}
                </text>
              ) : (
                <text x={x(0) + 2} y={y(mark.at) - 1}>
                  {text}
                </text>
              )}
            </g>
          );
        })}

        <Across x1={x(0)} x2={x(wide)} at={AREA.top - 13} from={y(high)} text={mm(wide)} />
        {milled &&
          milledAcross.length > 1 &&
          milledAcross.map(([a, b]) => (
            <Across key={`mx-${a}`} x1={x(a)} x2={x(b)} at={AREA.top - 5} from={y(high)} text={mm(b - a)} />
          ))}
        {/* On the right, clear of the positions listed up the left. */}
        {milled &&
          milledUp.length > 1 &&
          milledUp.map(([a, b]) => (
            <Up key={`my-${a}`} y1={y(b)} y2={y(a)} at={x(wide) + aside + 7} from={x(wide)} text={mm(b - a)} />
          ))}
        <Up
          y1={y(high)}
          y2={bottom}
          at={x(wide) + aside + (milledUp.length > 1 ? 13 : 7)}
          from={x(wide)}
          text={mm(high)}
        />

        {(fromLeft.length > 0 || upLeft.length > 0) && (
          <text x={x(0) - 3} y={bottom + 4.2} textAnchor="end" fontWeight="bold">
            0
          </text>
        )}
        {(fromRight.length > 0 || upRight.length > 0) && (
          <text x={x(wide) + 3} y={bottom + 4.2} fontWeight="bold">
            0
          </text>
        )}
        <Running from={x(0)} to={fromLeft.map(x)} at={bottom + 2} />
        <Running from={x(wide)} to={fromRight.map(x)} at={bottom + 2} />
        <Running up from={bottom} to={upLeft.map(y)} at={x(0) - 2} />
        <Running up from={bottom} to={upRight.map(y)} at={x(wide) + 2} />
        {[
          ...fromLeft.map((value, i) => ({ value, label: leftLabels[i]!, text: mm(value) })),
          ...fromRight.map((value, i) => ({ value, label: rightLabels[i]!, text: mm(wide - value) })),
        ].map(({ value, label, text }) => (
          <g key={`x-${value}`}>
            <path d={`M${x(value)} ${bottom}v3L${label} ${bottom + 8}v2`} {...THIN} />
            <text transform={`translate(${label + 1} ${bottom + 11}) rotate(-90)`} textAnchor="end">
              {text}
            </text>
          </g>
        ))}
        {upLeft.map((value, i) => (
          <g key={`y-${value}`}>
            <path d={`M${x(0)} ${y(value)}h-3L${x(0) - 9} ${upLeftLabels[i]}h-2`} {...THIN} />
            <text x={x(0) - 12} y={upLeftLabels[i]! + 1} textAnchor="end">
              {mm(value)}
            </text>
          </g>
        ))}
        {upRight.map((value, i) => (
          <g key={`y-${value}`}>
            <path d={`M${x(wide)} ${y(value)}h3L${x(wide) + 9} ${upRightLabels[i]}h2`} {...THIN} />
            <text x={x(wide) + 12} y={upRightLabels[i]! + 1}>
              {mm(value)}
            </text>
          </g>
        ))}

        <g transform={`translate(8 ${PORTRAIT.height - (milling ? 39 : 36)})`}>
          {[
            ...(milling ? [milling] : []),
            t(locale, fromRight.length > 0 ? 'drawings.seenBoth' : 'drawings.seen', { face: t(locale, `drawings.face.${element.seen}`) }),
            ...(holes.length > 0 ? [t(locale, 'drawings.guides')] : []),
            ...t(locale, 'drawings.legend').split(/(?<=\.) (?=\S)/).reduce<string[]>(
              // Two sentences to a line.
              (rows, sentence, i) => (i % 2 ? [...rows.slice(0, -1), `${rows.at(-1)} ${sentence}`] : [...rows, sentence]),
              [],
            ),
          ].map((line, i) => (
            <text key={line} y={i * 4}>
              {line}
            </text>
          ))}
        </g>
        <TitleBlock
          lines={[
            `${title} · ${mm(element.length)} × ${mm(element.width)} × ${mm(element.thickness)} mm, ${t(locale, 'role.quantity')}: ${element.quantity}`,
            `${element.material} · ${scales}`,
            `${whose} · ${sheet(0)}`,
            ...(pieces.length > 0 ? [`${t(locale, 'drawings.pieces')}: ${pieces.join(', ')}`] : []),
          ]}
        />
      </Sheet>
      {holeLists.map((list, page) => {
        const label = `${title} (${page + 2})`;
        return (
          <Sheet key={label} label={label}>
            <text x={8} y={8} fontWeight="bold">
              {title}: {t(locale, 'drawings.holes')}
            </text>
            {[0, 1].map((i) => {
              const part = list.slice(i * ROWS, (i + 1) * ROWS);
              return part.length > 0 ? table(part, 8 + i * 92) : null;
            })}
            <TitleBlock lines={[label, `${whose} · ${sheet(page + 1)}`]} />
          </Sheet>
        );
      })}
    </>
  );
}
