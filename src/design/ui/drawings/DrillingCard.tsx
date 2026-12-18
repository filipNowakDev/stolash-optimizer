// One sheet to drill a box by: every front seen from behind with its holes measured
// from the bottom edge and from both sides, and where the runners go in the sides.
import { t, type Locale } from '../../../i18n';
import { formatNumber } from '../../../ui/format';
import type { Board } from '../../core/cabinet';
import type { Drilling, Hole, HoleKind } from '../../core/drilling';
import { PORTRAIT, Sheet, TEXT, THICK, THIN, TitleBlock, Up } from './dimensions';

/** What is drilled in the back of a front. */
const FRONT_KINDS: HoleKind[] = ['frontFix', 'cup', 'cupScrew'];
const KIND_NAMES = {
  frontFix: 'drawings.kind.frontFix',
  cup: 'drawings.kind.cup',
  cupScrew: 'drawings.kind.cupScrew',
} as const;

const unique = (values: number[]) =>
  [...new Set(values.map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);

/** The fronts that have holes in their back, with those holes. */
export function frontHoles(boards: Board[], drilling: Drilling) {
  return boards
    .filter((b) => b.role === 'door' || b.role === 'drawerFront')
    .map((board) => ({
      board,
      holes: drilling.holes.filter((h) => h.board === board.id && h.face === '-z' && FRONT_KINDS.includes(h.kind)),
    }))
    .filter((front) => front.holes.length > 0)
    .sort((a, b) => b.board.position.y - a.board.position.y);
}

/** Runner screws in the sides of the box, by the height they sit at. */
export function runnerRows(boards: Board[], drilling: Drilling) {
  const side = new Map(boards.map((b) => [b.id, b] as const));
  const rows = new Map<number, Set<number>>();
  for (const hole of drilling.holes.filter((h) => h.kind === 'runner')) {
    const board = side.get(hole.board);
    if (!board) continue;
    const from = Math.round((board.position.z + board.size.z - hole.at.z) * 10) / 10;
    const at = Math.round(hole.at.y * 10) / 10;
    rows.set(at, (rows.get(at) ?? new Set()).add(from));
  }
  return [...rows.entries()]
    .sort(([a], [b]) => a - b)
    .map(([height, from]) => ({ height, from: [...from].sort((a, b) => a - b) }));
}

/** Hinge plate screws in the sides: where up each side they go, and how far from the front. */
export function plateRows(boards: Board[], drilling: Drilling) {
  const side = new Map(boards.map((b) => [b.id, b] as const));
  const found = new Map<string, { heights: Set<number>; from: Set<number> }>();
  for (const hole of drilling.holes.filter((h) => h.kind === 'plate')) {
    const board = side.get(hole.board);
    if (!board) continue;
    const row = found.get(board.id) ?? { heights: new Set<number>(), from: new Set<number>() };
    row.heights.add(Math.round(hole.at.y * 10) / 10);
    row.from.add(Math.round((board.position.z + board.size.z - hole.at.z) * 10) / 10);
    found.set(board.id, row);
  }
  return [...found.entries()].map(([id, row]) => ({
    id,
    heights: [...row.heights].sort((a, b) => a - b),
    from: [...row.from].sort((a, b) => a - b),
  }));
}

export const hasCard = (boards: Board[], drilling: Drilling) =>
  frontHoles(boards, drilling).length > 0 ||
  runnerRows(boards, drilling).length > 0 ||
  plateRows(boards, drilling).length > 0;

interface Props {
  locale: Locale;
  title: string;
  whose: string;
  boards: Board[];
  drilling: Drilling;
  labels: Map<string, string>;
}

const AREA = { left: 26, right: 150, top: 18 };

export function DrillingCard({ locale, title, whose, boards, drilling, labels }: Props) {
  const mm = (value: number) => formatNumber(locale, value, 1);
  const fronts = frontHoles(boards, drilling);
  const runners = runnerRows(boards, drilling);
  const plates = plateRows(boards, drilling);

  const wide = Math.max(1, ...fronts.map((f) => f.board.size.x));
  const tall = fronts.reduce((sum, f) => sum + f.board.size.y, 0);
  const lines = (runners.length > 0 ? 6 + runners.length : 0) + (plates.length > 0 ? 2 + plates.length : 0);
  const room = 232 - lines * 4;
  const scale = Math.min(0.5, (AREA.right - AREA.left) / wide, (room - fronts.length * 24) / Math.max(1, tall));

  let cursor = AREA.top;
  const cells = fronts.map(({ board, holes }) => {
    const top = cursor + 12;
    cursor = top + board.size.y * scale + 12;
    return { board, holes, top };
  });

  return (
    <Sheet label={title}>
      <text x={8} y={9} fontWeight="bold" fontSize={TEXT + 1.5}>
        {title}
      </text>
      {cells.map(({ board, holes, top }) => {
        const [w, h] = [board.size.x * scale, board.size.y * scale];
        const base = top + h;
        // Seen from behind, so the front's right edge is on the left of the drawing.
        const across = (hole: Hole) => board.position.x + board.size.x - hole.at.x;
        const up = (hole: Hole) => hole.at.y - board.position.y;
        // Positions are given for the centres; the screws of a hinge cup follow from it.
        const main = holes.filter((h) => h.kind !== 'cupScrew');
        const rows = unique(main.map(up));
        const cols = unique(main.map(across));
        const kinds = [...new Set(holes.map((h) => `${t(locale, KIND_NAMES[h.kind as keyof typeof KIND_NAMES])} Ø${mm(h.d)}`))];
        const [nearest, farthest] = [Math.min(...cols), Math.max(...cols)];
        const showLeft = cols.length > 1 || nearest <= board.size.x / 2;
        const showRight = cols.length > 1 || nearest > board.size.x / 2;
        return (
          <g key={board.id}>
            <text x={AREA.left} y={top - 5} fontWeight="bold">
              {labels.get(board.id) ?? board.id} · {mm(board.size.x)} × {mm(board.size.y)} · {kinds.join(', ')}
            </text>
            <text x={AREA.left} y={top - 1.5}>
              {t(locale, 'drawings.card.rear')}
            </text>
            <rect x={AREA.left} y={top} width={w} height={h} {...THICK} />
            {holes.map((hole, i) => {
              const [cx, cy] = [AREA.left + across(hole) * scale, base - up(hole) * scale];
              const r = Math.max((hole.d / 2) * scale, 0.9);
              return (
                <g key={i}>
                  <circle cx={cx} cy={cy} r={r} {...THIN} />
                  <path d={`M${cx - r - 0.8} ${cy}h${2 * r + 1.6}M${cx} ${cy - r - 0.8}v${2 * r + 1.6}`} {...THIN} />
                </g>
              );
            })}
            {rows.map((value) => (
              <g key={`row-${value}`}>
                <line x1={AREA.left - 2} y1={base - value * scale} x2={AREA.left} y2={base - value * scale} {...THIN} />
                <text x={AREA.left - 3} y={base - value * scale + 1} textAnchor="end">
                  {mm(value)}
                </text>
              </g>
            ))}
            <Up y1={top} y2={base} at={AREA.left + w + 6} from={AREA.left + w} text={mm(board.size.y)} />
            {showLeft && (
              <text x={AREA.left} y={base + 5}>
                {t(locale, 'drawings.card.left', { mm: mm(nearest) })}
              </text>
            )}
            {showRight && (
              <text x={AREA.left + w} y={base + 5} textAnchor="end">
                {t(locale, 'drawings.card.right', { mm: mm(board.size.x - farthest) })}
              </text>
            )}
          </g>
        );
      })}
      <g transform={`translate(8 ${Math.max(cursor + 4, 40)})`}>
        {plates.length > 0 && (
          <>
            <text fontWeight="bold">{t(locale, 'drawings.card.plates')}</text>
            {plates.map((row, i) => (
              <text key={row.id} y={4 + i * 4}>
                {t(locale, 'drawings.card.plateRow', {
                  side: labels.get(row.id) ?? row.id,
                  heights: row.heights.map(mm).join(' · '),
                  from: row.from.map(mm).join(' · '),
                })}
              </text>
            ))}
          </>
        )}
        {runners.length > 0 && (
          <g transform={`translate(0 ${plates.length > 0 ? 8 + plates.length * 4 : 0})`}>
            <text fontWeight="bold">{t(locale, 'drawings.card.runners')}</text>
            {runners.map((row, i) => (
              <text key={row.height} y={4 + i * 4}>
                {t(locale, 'drawings.card.runnerRow', { height: mm(row.height), list: row.from.map(mm).join(' · ') })}
              </text>
            ))}
          </g>
        )}
      </g>
      <TitleBlock lines={[title, whose]} />
      <text x={8} y={PORTRAIT.height - 22}>
        {t(locale, 'drawings.card.note')}
      </text>
    </Sheet>
  );
}
