// Flat front, side and top views of a custom box, where boards and points are dragged.
import { useRef, useState, type PointerEvent } from 'react';
import { t, type Locale } from '../../i18n';
import type { CustomBox } from '../core/box';
import type { Axis, Board } from '../core/cabinet';
import { buildCustom, planeAxes, type CustomBoard } from '../core/custom';
import { moveBoard } from '../core/move';
import { silhouette } from '../core/solid';
import { resolveOutline, splitEdge, validOutline, vertexAt } from '../core/shape';
import { VIEW_HEIGHT } from './viewHeight';

/** What is across and up in each view, and the axis looked along. */
const VIEWS = {
  front: { across: 'x', up: 'y', depth: 'z', flip: true },
  side: { across: 'z', up: 'y', depth: 'x', flip: true },
  // From above, with the front of the box at the bottom of the picture.
  top: { across: 'x', up: 'z', depth: 'y', flip: false },
} as const;
type ViewName = keyof typeof VIEWS;

const SIZE_OF = { x: 'W', y: 'H', z: 'D' } as const;
/** Snapping distance, in screen pixels. */
const SNAP = 8;

interface Drag {
  /** The boards as they were, so that every move starts from the same place. */
  boards: CustomBoard[];
  id: string;
  vertex: number | null;
  x: number;
  y: number;
  /** mm per screen pixel. */
  scale: number;
}

interface Props {
  locale: Locale;
  box: CustomBox;
  hideFronts: boolean;
  onHideFronts: (hide: boolean) => void;
  labels: Map<string, string>;
  selected: string | null;
  onSelect: (id: string) => void;
  onChange: (box: CustomBox) => void;
}

export function Sketch({ locale, box, hideFronts, onHideFronts, labels, selected, onSelect, onChange }: Props) {
  const [name, setName] = useState<ViewName>('front');
  const drag = useRef<Drag | null>(null);
  const { across, up, depth, flip } = VIEWS[name];
  const { boards, rects } = buildCustom(box.params, box.boards);

  const width = box.params[SIZE_OF[across]];
  const height = box.params[SIZE_OF[up]];
  const margin = Math.max(width, height) * 0.08;
  const view = { w: width + 2 * margin, h: height + 2 * margin };
  const x = (value: number) => value;
  const y = (value: number) => (flip ? height - value : value);
  // About the size of a finger tip, whatever the box measures.
  const handle = Math.max(view.w, view.h) / 90;

  const start = (event: PointerEvent<SVGElement>, id: string, vertex: number | null) => {
    event.stopPropagation();
    event.preventDefault();
    const svg = event.currentTarget.closest('svg')!;
    const screen = svg.getBoundingClientRect();
    svg.setPointerCapture?.(event.pointerId);
    drag.current = {
      boards: box.boards,
      id,
      vertex,
      x: event.clientX,
      y: event.clientY,
      // No size means nothing is laid out, as in tests: one pixel is one millimetre.
      scale: screen.width ? Math.max(view.w / screen.width, view.h / screen.height) : 1,
    };
    onSelect(id);
  };

  const move = (event: PointerEvent<SVGSVGElement>) => {
    const from = drag.current;
    if (!from) return;
    const du = (event.clientX - from.x) * from.scale;
    const dv = (event.clientY - from.y) * from.scale * (flip ? -1 : 1);
    const snap = SNAP * from.scale;
    let next = from.boards;

    if (from.vertex === null) {
      next = moveBoard(box.params, next, from.id, across, du, snap);
      next = moveBoard(box.params, next, from.id, up, dv, snap);
    } else {
      const board = next.find((b) => b.id === from.id)!;
      const rect = buildCustom(box.params, next).rects.get(from.id)!;
      const [u, w] = planeAxes(board.thicknessAxis);
      const outline = board.outline!;
      const point = resolveOutline(outline, rect[u], rect[w])[from.vertex]!;
      const target = (axis: Axis, value: number) => {
        const delta = axis === across ? du : axis === up ? dv : 0;
        const moved = value + Math.round(delta);
        const edge = rect[axis].find((e) => Math.abs(e - moved) <= snap);
        return edge ?? moved;
      };
      const changed = outline.map((v, i) =>
        i === from.vertex
          ? vertexAt(v, target(u, point.u), target(w, point.w), rect[u], rect[w])
          : v,
      );
      // A drag never leaves an outline that cannot be cut.
      if (!validOutline(resolveOutline(changed, rect[u], rect[w]), rect[u], rect[w])) return;
      next = next.map((b) => (b.id === from.id ? { ...b, outline: changed } : b));
    }
    onChange({ ...box, boards: next });
  };

  const stop = () => {
    drag.current = null;
  };

  const visible = boards
    .filter((b) => !(hideFronts && b.material === 'front' && b.role !== 'blind'))
    // Nearer boards are drawn over farther ones, and the selected one over all.
    .sort(
      (a, b) =>
        Number(a.id === selected) - Number(b.id === selected) ||
        a.position[depth] + a.size[depth] - (b.position[depth] + b.size[depth]),
    );

  const shape = (board: Board) =>
    silhouette(board, name)
      .map(([a, b]) => `${x(a)},${y(b)}`)
      .join(' ');

  /** The points of the selected board, when it is shaped and seen face on. */
  const shapedBoard = box.boards.find(
    // A tilted board is reshaped in the form.
    (b) => b.id === selected && b.outline && !b.tilt && b.thicknessAxis === depth,
  );
  const rect = shapedBoard && rects.get(shapedBoard.id);
  let points: { x: number; y: number }[] = [];
  if (shapedBoard && rect) {
    const [u, w] = planeAxes(shapedBoard.thicknessAxis);
    points = resolveOutline(shapedBoard.outline!, rect[u], rect[w]).map((p) => ({
      x: x(across === u ? p.u : p.w),
      y: y(up === u ? p.u : p.w),
    }));
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(VIEWS) as ViewName[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === name}
            className="btn aria-pressed:border-indigo-500 aria-pressed:bg-indigo-50"
            onClick={() => setName(id)}
          >
            {t(locale, `sketch.${id}`)}
          </button>
        ))}
        <span className="muted">{t(locale, 'sketch.hint')}</span>
        <label className="check ml-auto">
          <input
            type="checkbox"
            checked={hideFronts}
            onChange={(event) => onHideFronts(event.target.checked)}
          />
          {t(locale, 'design.hideFronts')}
        </label>
      </div>
      <svg
        role="group"
        aria-label={t(locale, 'sketch.title')}
        viewBox={`${-margin} ${-margin} ${view.w} ${view.h}`}
        className={`${VIEW_HEIGHT} w-full touch-none rounded-lg bg-slate-50 select-none`}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <rect
          width={width}
          height={height}
          fill="none"
          stroke="#94a3b8"
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
        {visible.map((board) => (
          <polygon
            key={board.id}
            data-testid={`sketch-${board.id}`}
            aria-label={labels.get(board.id)}
            points={shape(board)}
            fill={board.id === selected ? '#c7d2fe' : '#e7d3b1'}
            // A board seen face on is see-through, so that what is behind still shows.
            fillOpacity={board.thicknessAxis === depth ? 0.35 : 0.9}
            stroke={board.id === selected ? '#4f46e5' : '#6b5636'}
            strokeWidth={board.id === selected ? 2 : 1}
            vectorEffect="non-scaling-stroke"
            className="cursor-move"
            onPointerDown={(event) => start(event, board.id, null)}
          >
            <title>{labels.get(board.id)}</title>
          </polygon>
        ))}
        {points.map((p, i) => {
          const next = points[(i + 1) % points.length]!;
          return (
            <circle
              key={`add-${i}`}
              role="button"
              aria-label={t(locale, 'sketch.addPoint', { n: i + 1 })}
              cx={(p.x + next.x) / 2}
              cy={(p.y + next.y) / 2}
              r={handle * 0.6}
              fill="white"
              stroke="#4f46e5"
              vectorEffect="non-scaling-stroke"
              className="cursor-copy"
              onPointerDown={(event) => {
                event.stopPropagation();
                const [u, w] = planeAxes(shapedBoard!.thicknessAxis);
                const outline = splitEdge(shapedBoard!.outline!, i, rect![u], rect![w]);
                onChange({
                  ...box,
                  boards: box.boards.map((b) =>
                    b.id === shapedBoard!.id ? { ...b, outline } : b,
                  ),
                });
              }}
            />
          );
        })}
        {points.map((p, i) => (
          <g key={`point-${i}`}>
            <circle
              data-testid={`point-${i + 1}`}
              cx={p.x}
              cy={p.y}
              r={handle}
              fill="#4f46e5"
              className="cursor-move"
              onPointerDown={(event) => start(event, shapedBoard!.id, i)}
            />
            <text x={p.x + handle} y={p.y - handle} fontSize={handle * 2.4} fill="#312e81">
              {i + 1}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
