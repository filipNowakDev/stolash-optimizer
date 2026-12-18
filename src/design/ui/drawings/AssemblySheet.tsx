// The box put together: views with overall and inner dimensions, and the numbers
// of the elements.
import { handleHoles } from '../../core/fronts';
import { t, type Locale } from '../../../i18n';
import { formatNumber } from '../../../ui/format';
import { hingeOf, type Board } from '../../core/cabinet';
import type { Element } from '../../core/elements';
import { milledArea, millingLines } from '../../core/finish';
import { Across, PORTRAIT, Sheet, TEXT, THICK, THIN, TitleBlock, Up } from './dimensions';

interface Props {
  locale: Locale;
  title: string;
  /** Which project and box, and which sheet of the set. */
  whose: string;
  size: { W: number; H: number; D: number };
  boards: Board[];
  elements: Element[];
  /** The carcass and what is in it, or with the fronts on. */
  fronts: boolean;
}

/** Written over the drawing, with the paper showing round the letters. */
const LABEL = {
  textAnchor: 'middle',
  stroke: '#fff',
  strokeWidth: 1.2,
  paintOrder: 'stroke',
} as const;

const unique = (values: number[]) =>
  [...values].sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1]! > 0.5);

export function AssemblySheet({ locale, title, whose, size, boards, elements, fronts }: Props) {
  const mm = (value: number) => formatNumber(locale, value, 1);
  const drawn = boards.filter(
    (b) => b.role !== 'back' && (fronts || (b.material !== 'front' && !b.drawer)),
  );
  // The box's height counts its legs, which reach below nought.
  const low = Math.min(0, ...boards.map((b) => b.position.y));
  const tall = size.H;
  const top = low + tall;
  // Side panels stand outside the box's width.
  const west = Math.min(0, ...boards.map((b) => b.position.x));
  const wide = Math.max(size.W, ...boards.map((b) => b.position.x + b.size.x)) - west;
  const deep = Math.max(size.D, ...drawn.filter((b) => b.role === 'endPanel').map((b) => b.size.z));
  // Front and side views to one scale, on paper stood up: beside each other, or
  // the side one underneath where that lets both be drawn larger.
  const beside = Math.min(122 / (wide + deep), 220 / tall);
  const under = Math.min(150 / wide, 150 / deep, 89 / tall);
  const stacked = under > beside;
  const scale = stacked ? under : beside;
  const left = 32;
  const base = 14 + tall * scale;
  const side = stacked ? left : left + wide * scale + 24;
  const sideBase = stacked ? base + 40 + tall * scale : base;
  const sideTop = stacked ? base + 37 : 8;
  const x = (value: number) => left + (value - west) * scale;
  const y = (value: number) => base - (value - low) * scale;
  const z = (value: number) => side + value * scale;
  const sideY = (value: number) => sideBase - (value - low) * scale;

  // Where the number of each element is written, kept clear of one another.
  const taken: { x: number; y: number }[] = [];
  const balloons = elements.flatMap((element) => {
    const board = drawn.find((b) => element.boardIds.includes(b.id));
    if (!board) return [];
    const at = {
      x: x(board.position.x + board.size.x / 2),
      y: y(board.position.y + board.size.y / 2),
    };
    const place = { ...at };
    // Long boards may be marked anywhere along them.
    const along = board.size.x > board.size.y ? 'x' : 'y';
    for (let tries = 1; tries < 12; tries++) {
      if (!taken.some((p) => Math.hypot(p.x - place.x, p.y - place.y) < 8)) break;
      place[along] = at[along] + (tries % 2 ? 1 : -1) * Math.ceil(tries / 2) * 8;
    }
    taken.push(place);
    return [{ element, at, place }];
  });

  const flats = drawn.filter((b) => !b.drawer && b.thicknessAxis === 'y' && !b.hardware);
  const uprights = drawn.filter((b) => !b.drawer && b.thicknessAxis === 'x' && !b.hardware);
  const faces = boards.filter((b) => b.role === 'door' || b.role === 'drawerFront' || b.role === 'blind');
  const columns = fronts
    ? unique(faces.flatMap((b) => [b.position.x, b.position.x + b.size.x]))
    : unique(uprights.flatMap((b) => [b.position.x, b.position.x + b.size.x]));
  const rows = fronts
    ? unique(faces.flatMap((b) => [b.position.y, b.position.y + b.size.y]))
    : unique(flats.flatMap((b) => [b.position.y, b.position.y + b.size.y]));
  const chain = (values: number[]) =>
    values.slice(1).map((to, i) => [values[i]!, to] as const).filter(([a, b]) => b - a > 25);

  // The gaps between fronts, and the height of each drawer's own box.
  const gaps = (values: number[]) =>
    values.slice(1).map((to, i) => [values[i]!, to] as const).filter(([a, b]) => b - a <= 25);
  const byDrawer = new Map<string, Board[]>();
  for (const b of boards) {
    if (b.drawer && b.role !== 'drawerFront') byDrawer.set(b.drawer, [...(byDrawer.get(b.drawer) ?? []), b]);
  }
  const drawerHeights = [...byDrawer.values()].map(
    (parts) =>
      [
        Math.min(...parts.map((b) => b.position.y)),
        Math.max(...parts.map((b) => b.position.y + b.size.y)),
      ] as const,
  );

  return (
    <Sheet label={title}>
      <text x={x(west + wide / 2)} y={8} textAnchor="middle" fontWeight="bold">
        {t(locale, 'sketch.front')}
      </text>
      {drawn.map((board) => (
        <rect
          key={board.id}
          x={x(board.position.x)}
          y={y(board.position.y + board.size.y)}
          width={board.size.x * scale}
          height={board.size.y * scale}
          {...(board.thicknessAxis === 'z' ? THIN : THICK)}
          strokeDasharray={board.removable ? '2 1' : undefined}
        />
      ))}
      {fronts &&
        drawn
          .filter((b) => b.role === 'door')
          .map((door) => {
            const [x0, x1] = [door.position.x, door.position.x + door.size.x];
            const [hinge, free] = hingeOf(door, size.W) === 'left' ? [x0, x1] : [x1, x0];
            return (
              <polyline
                key={`open-${door.id}`}
                points={`${x(hinge)},${y(door.position.y + door.size.y)} ${x(free)},${y(door.position.y + door.size.y / 2)} ${x(hinge)},${y(door.position.y)}`}
                {...THIN}
                strokeDasharray="3 1.5"
              />
            );
          })}

      {fronts &&
        drawn
          .flatMap((b) => millingLines(b))
          .map(([x0, y0, x1, y1], i) => (
            <line key={`mill-${i}`} x1={x(x0)} y1={y(y0)} x2={x(x1)} y2={y(y1)} {...THIN} />
          ))}
      {fronts &&
        drawn.map((b) => {
          const [a, c = a] = handleHoles(b, size.W);
          return (
            a && <line key={`handle-${b.id}`} x1={x(a.x)} y1={y(a.y)} x2={x(c!.x)} y2={y(c!.y)} {...THICK} />
          );
        })}
      {fronts &&
        faces.map((board) => {
          const { position: p, size: s } = board;
          const area = board.milled && milledArea(board, board.milled);
          const milled = board.milled;
          // Low in the front for a width, near its left for a height.
          const [across, up] = [y(p.y + s.y * 0.2), x(p.x + s.x * 0.25)];
          const parts = (from: number, to: number, a: number, b: number) =>
            chain(unique([from, a, b, to]));
          return (
            <g key={`face-${board.id}`}>
              <text x={x(p.x + s.x / 2)} y={y(p.y + s.y * 0.8)} {...LABEL}>
                {mm(s.x)} × {mm(s.y)}
              </text>
              {milled && area && (
                <>
                  {(milled.side === 'left' || milled.side === 'right') &&
                    parts(p.x, p.x + s.x, area.x0, area.x1).map(([a, b]) => (
                      <Across key={a} x1={x(a)} x2={x(b)} at={across} from={across} text={mm(b - a)} />
                    ))}
                  {(milled.side === 'top' || milled.side === 'bottom') &&
                    parts(p.y, p.y + s.y, area.y0, area.y1).map(([a, b]) => (
                      <Up key={a} y1={y(b)} y2={y(a)} at={up} from={up} text={mm(b - a)} />
                    ))}
                  {milled.pattern !== 'frame' && (
                    <text x={x(p.x + s.x / 2)} y={y(p.y + s.y * 0.8) + TEXT + 1} {...LABEL}>
                      {t(locale, 'finish.every', { pitch: milled.pitch })}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        })}
      <Across x1={x(0)} x2={x(size.W)} at={base + 16} from={base} text={mm(size.W)} />
      {wide > size.W && (
        <Across x1={x(west)} x2={x(west + wide)} at={base + 24} from={base} text={mm(wide)} />
      )}
      {low < 0 && (
        <>
          <Up y1={y(0)} y2={base} at={left - 13} from={left} text={mm(-low)} />
          <Up y1={y(top)} y2={y(0)} at={left - 13} from={left} text={mm(top)} />
        </>
      )}
      <Up y1={y(top)} y2={base} at={left - (low < 0 ? 22 : 14)} from={left} text={mm(tall)} />
      {chain(columns).map(([a, b]) => (
        <Across key={`c-${a}`} x1={x(a)} x2={x(b)} at={base + 7} from={base} text={mm(b - a)} />
      ))}
      {chain(rows).map(([a, b]) => (
        <Up key={`r-${a}`} y1={y(b)} y2={y(a)} at={left - 5} from={left} text={mm(b - a)} />
      ))}

      <text x={z(size.D / 2)} y={sideTop} textAnchor="middle" fontWeight="bold">
        {t(locale, 'sketch.side')}
      </text>
      {boards
        .filter((b) => b.id.length > 0 && (b.thicknessAxis === 'x' || !fronts) && !b.drawer && b.role !== 'door')
        .map((board) => (
          <rect
            key={`side-${board.id}`}
            x={z(board.position.z)}
            y={sideY(board.position.y + board.size.y)}
            width={board.size.z * scale}
            height={board.size.y * scale}
            {...THIN}
            strokeDasharray={board.thicknessAxis === 'x' ? undefined : '2 1'}
          />
        ))}
      {fronts && (
        <>
          {/* The drawers and the fronts, seen from the side. */}
          {boards
            .filter((b) => b.drawer && b.role !== 'drawerFront')
            .map((board) => (
              <rect
                key={`side-drawer-${board.id}`}
                x={z(board.position.z)}
                y={sideY(board.position.y + board.size.y)}
                width={board.size.z * scale}
                height={board.size.y * scale}
                {...THIN}
                strokeDasharray={board.hardware ? '1.5 1' : undefined}
              />
            ))}
          {faces.map((board) => (
            <rect
              key={`side-face-${board.id}`}
              x={z(board.position.z)}
              y={sideY(board.position.y + board.size.y)}
              width={Math.max(board.size.z, 1) * scale}
              height={board.size.y * scale}
              {...THICK}
            />
          ))}
          {chain(rows).map(([a, b]) => (
            <Up key={`sf-${a}`} y1={sideY(b)} y2={sideY(a)} at={side - 5} from={side} text={mm(b - a)} />
          ))}
          {gaps(rows).map(([a, b]) => (
            <g key={`gap-${a}`}>
              <line x1={side - 9} y1={sideY((a + b) / 2)} x2={side} y2={sideY((a + b) / 2)} {...THIN} />
              <text x={side - 9.5} y={sideY((a + b) / 2) + TEXT * 0.35} textAnchor="end">
                {mm(b - a)}
              </text>
            </g>
          ))}
          {drawerHeights.map(([a, b]) => (
            <Up
              key={`dh-${a}`}
              y1={sideY(b)}
              y2={sideY(a)}
              at={z(size.D) + 6}
              from={z(size.D)}
              text={mm(b - a)}
            />
          ))}
        </>
      )}
      <Across x1={z(0)} x2={z(size.D)} at={sideBase + 7} from={sideBase} text={mm(size.D)} />

      {balloons.map(({ element, at, place }) => (
        <g key={element.number}>
          <line x1={at.x} y1={at.y} x2={place.x} y2={place.y} {...THIN} />
          <circle cx={place.x} cy={place.y} r={3.2} fill="#fff" stroke="#000" strokeWidth={0.3} />
          <text x={place.x} y={place.y + TEXT * 0.36} textAnchor="middle" fontWeight="bold">
            {element.number}
          </text>
        </g>
      ))}
      <TitleBlock
        lines={[
          title,
          whose,
          t(locale, 'drawings.scale', { n: formatNumber(locale, 1 / scale, 1) }),
        ]}
      />
      <text x={8} y={PORTRAIT.height - 22}>
        {t(locale, fronts ? 'drawings.withFronts' : 'drawings.carcass')}
      </text>
    </Sheet>
  );
}
