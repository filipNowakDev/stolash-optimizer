// Flat front, side and top views of a custom box, where boards and points are dragged.
import { dress, handleHoles } from '../core/fronts';
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { CustomBox } from '../core/box';
import { hingeOf, type Axis, type Board } from '../core/cabinet';
import { buildCustom, planeAxes, type CustomBoard } from '../core/custom';
import {
  compartmentAt,
  compartments,
  deleteBoard,
  doorsOn,
  moves,
  resize,
  setShelves,
  shelvesIn,
  split,
  type Compartment,
} from '../core/compartments';
import { DrawerTypeOptions } from './DrawerTypeOptions';
import { DRAWER_TYPES, drawerType, typeOfDrawer, type InnerFront } from '../core/drawerTypes';
import {
  addDoorsOver,
  around,
  doorsOver,
  drawersIn,
  slotAt,
  slotKey,
  type Slot,
} from '../core/openings';
import { addDrawers, drawerLayout } from '../core/drawers';
import { moveBoard } from '../core/move';
import { silhouette } from '../core/solid';
import { cutOut, join, joinable } from '../core/remove';
import { addDoorBesideFixed, blindsOver } from '../core/fixedFront';
import { bodyOf } from '../core/cabinet';
import { legsOf } from '../core/legs';
import { millingLines, paint } from '../core/finish';
import { CountForm } from './CountForm';
import { DrawerSizes } from './DrawerSizes';
import { FixedFrontForm } from './FixedFrontForm';
import { SizeForm } from './SizeForm';
import { splitAtBoard } from '../core/splitBox';
import { resolveOutline, splitEdge, validOutline, vertexAt } from '../core/shape';
import { Resizable } from './Resizable';
import { useZoom } from './useZoom';
import { VIEW_HEIGHT } from './viewHeight';
import { ZoomButtons } from './ZoomButtons';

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
  /** Whether this drag has altered the box yet: one drag is one step to undo. */
  moved: boolean;
}

/** A line being drawn across a compartment, or a click on one until it moves. */
interface Stroke {
  field: Compartment;
  /** Where it started, on screen and in the box. */
  x: number;
  y: number;
  from: { x: number; y: number };
  scale: number;
  line: { axis: 'x' | 'y'; at: number } | null;
  /** Adds to what is picked, or takes from it. */
  adding: boolean;
}

/** How far the pointer goes, in screen pixels, before a click becomes a line. */
const DRAW = 12;

interface Props {
  locale: Locale;
  box: CustomBox;
  /** Undo and redo, shown in the toolbar. */
  tools: ReactNode;
  hideFronts: boolean;
  onHideFronts: (hide: boolean) => void;
  labels: Map<string, string>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** `merge` continues the previous change rather than making a new step to undo. */
  onChange: (box: CustomBox, merge?: boolean) => void;
}

/** The middle of the tallest part of a compartment that no removable shelf crosses. */
function clearHeight(boards: Board[], field: Compartment) {
  const inside = new Set(shelvesIn(boards, field));
  const edges = [
    field.bottom.at,
    ...boards
      .filter((b) => inside.has(b.id))
      .sort((a, b) => a.position.y - b.position.y)
      .flatMap((b) => [b.position.y, b.position.y + b.size.y]),
    field.top.at,
  ];
  let best = [edges[0]!, edges[1]!];
  for (let i = 0; i < edges.length; i += 2)
    if (edges[i + 1]! - edges[i]! > best[1]! - best[0]!) best = [edges[i]!, edges[i + 1]!];
  return (best[0]! + best[1]!) / 2;
}

export function Sketch({ locale, box, tools, hideFronts, onHideFronts, labels, selected, onSelect, onChange }: Props) {
  const [name, setName] = useState<ViewName>('front');
  const drag = useRef<Drag | null>(null);
  const stroke = useRef<Stroke | null>(null);
  const [line, setLine] = useState<{ field: Compartment; axis: 'x' | 'y'; at: number } | null>(null);
  /** A point inside each slot that is picked. */
  const [chosen, setChosen] = useState<{ x: number; y: number }[]>([]);
  const [several, setSeveral] = useState(false);
  const [system, setSystem] = useState<string | null>(null);
  const [placement, setPlacement] = useState<'inner' | 'outer' | null>(null);
  const [innerFront, setInnerFront] = useState<InnerFront | null>(null);
  const { across, up, depth, flip } = VIEWS[name];
  const { boards, rects } = buildCustom(box.params, box.boards);

  const body = bodyOf(box.params);
  const width = body[SIZE_OF[across]];
  const height = body[SIZE_OF[up]];
  /** Room under the box for its legs, where height is seen. */
  const under = up === 'y' ? box.params.H - body.H : 0;
  const margin = Math.max(width, height + under) * 0.08;
  const whole = { x: -margin, y: -margin, w: width + 2 * margin, h: height + under + 2 * margin };
  const zoom = useZoom(whole, `${box.id}:${name}`);
  const { view } = zoom;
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
      moved: false,
    };
    setChosen([]);
    onSelect(id);
  };

  const front = name === 'front';

  /** Where in the box the pointer is. With nothing laid out, as in tests, it already says. */
  const locate = (svg: Element, event: PointerEvent) => {
    const screen = svg.getBoundingClientRect();
    if (!screen.width) return { x: event.clientX, y: height - event.clientY, scale: 1 };
    const scale = Math.max(view.w / screen.width, view.h / screen.height);
    // The drawing is centred in whatever the element leaves over.
    const left = screen.left + (screen.width - view.w / scale) / 2;
    const top = screen.top + (screen.height - view.h / scale) / 2;
    return {
      x: view.x + (event.clientX - left) * scale,
      y: height - (view.y + (event.clientY - top) * scale),
      scale,
    };
  };

  /** A press on empty space, or on something that only covers it, such as a back or door. */
  const press = (event: PointerEvent<SVGElement>) => {
    if (!front) return;
    event.stopPropagation();
    event.preventDefault();
    const svg = event.currentTarget.closest('svg')!;
    const at = locate(svg, event);
    const field = compartmentAt(box.params, boards, at.x, at.y);
    const adding = several || event.shiftKey || event.ctrlKey || event.metaKey;
    if (!adding) setChosen([]);
    onSelect(null);
    if (!field) return;
    svg.setPointerCapture?.(event.pointerId);
    stroke.current = {
      field,
      x: event.clientX,
      y: event.clientY,
      from: { x: at.x, y: at.y },
      scale: at.scale,
      line: null,
      adding,
    };
  };

  const draw = (event: PointerEvent) => {
    const from = stroke.current!;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAW) {
      from.line = null;
    } else {
      // Mostly up or down draws an upright, mostly sideways a shelf.
      const axis = Math.abs(dy) > Math.abs(dx) ? 'x' : 'y';
      const at =
        axis === 'x'
          ? from.from.x + (dx * from.scale) / 2
          : from.from.y - (dy * from.scale) / 2;
      from.line = { axis, at };
    }
    setLine(from.line && { field: from.field, ...from.line });
  };

  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (stroke.current) return draw(event);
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
    if (next === from.boards && !from.moved) return;
    onChange({ ...box, boards: next }, from.moved);
    from.moved = true;
  };

  const stop = () => {
    drag.current = null;
    const drawn = stroke.current;
    stroke.current = null;
    setLine(null);
    if (!drawn) return;
    if (!drawn.line) {
      const key = (point: { x: number; y: number }) => {
        const slot = slotAt(box.params, boards, point.x, point.y);
        return slot && slotKey(slot);
      };
      const clicked = key(drawn.from);
      return setChosen((before) => {
        if (!drawn.adding) return [drawn.from];
        const rest = before.filter((point) => key(point) !== clicked);
        return rest.length < before.length ? rest : [...before, drawn.from];
      });
    }
    const { axis, at } = drawn.line;
    const divider = axis === 'x' ? t(locale, 'wardrobe.divider') : undefined;
    onChange({
      ...box,
      boards: split(
        box.params,
        box.boards,
        drawn.field,
        axis,
        at,
        SNAP * drawn.scale,
        crypto.randomUUID(),
        divider,
      ),
    });
  };

  const slots = front
    ? chosen
        .map((point) => slotAt(box.params, boards, point.x, point.y))
        .filter((s): s is Slot => s !== null)
    : [];
  /** Set when exactly one is picked: only then can shelves or drawers go in. */
  const field = slots.length === 1 ? slots[0]!.field : null;
  const area = slots.length > 0 ? around(slots) : null;
  const doors = area ? doorsOver(boards, area) : [];
  const covering = [
    ...new Set(
      slots.flatMap((slot) => {
        const on = doorsOn(boards, slot.field);
        return on.filter((id) => {
          const board = boards.find((b) => b.id === id)!;
          return !slot.drawer || board.role === 'door' || board.drawer === slot.drawer;
        });
      }),
    ),
  ];
  // What is in the picked compartment now, which the choices start from.
  const drawerIds = field ? drawersIn(boards, field) : [];
  const drawerBoards = boards.filter((b) => b.drawer && drawerIds.includes(b.drawer));
  const layout = field && drawerIds.length > 0 ? drawerLayout(box.params, box.boards, field) : null;
  const chosenSystem =
    system ?? (drawerIds[0] ? typeOfDrawer(box.boards, drawerIds[0]).id : 'board');
  const chosenType = drawerType(chosenSystem);
  const chosenPlacement =
    placement ??
    (drawerBoards.some((b) => b.inner) || (field && doors.length > 0 && drawerIds.length === 0)
      ? 'inner'
      : 'outer');
  const chosenFront = innerFront ?? (drawerBoards.some((b) => b.item === 'glass') ? 'full' : 'rail');
  const fixed = area ? blindsOver(boards, area).map((b) => b.id) : [];
  const newId = () => crypto.randomUUID();
  const fill = (next: CustomBoard[]) => {
    setChosen([]);
    setSystem(null);
    setPlacement(null);
    setInnerFront(null);
    onChange({ ...box, boards: next });
  };
  const mm = (value: number) => formatNumber(locale, value, 1);
  const current = box.boards.find((b) => b.id === selected);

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
            onClick={() => {
              setName(id);
              setChosen([]);
            }}
          >
            {t(locale, `sketch.${id}`)}
          </button>
        ))}
        <div className="ml-auto flex gap-2">{tools}</div>
        <label className="check">
          <input
            type="checkbox"
            checked={hideFronts}
            onChange={(event) => onHideFronts(event.target.checked)}
          />
          {t(locale, 'design.hideFronts')}
        </label>
      </div>
      <Resizable locale={locale} id="schematic" height={VIEW_HEIGHT}>
      <svg
        {...zoom.svg}
        role="group"
        aria-label={t(locale, 'sketch.title')}
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="h-full w-full touch-none rounded-lg bg-slate-50 select-none"
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerDown={press}
      >
        <rect
          width={width}
          height={height}
          fill="none"
          stroke="#94a3b8"
          strokeDasharray="6 4"
          vectorEffect="non-scaling-stroke"
        />
        {under > 0 &&
          legsOf(box.params)
            // One of each that stand behind one another.
            .filter((leg, i, all) => all.findIndex((l) => l.position[across] === leg.position[across]) === i)
            .map((leg) => (
              <rect
                key={leg.id}
                data-testid="leg"
                x={leg.position[across]}
                y={height}
                width={leg.size[across]}
                height={under}
                fill="#9ca3af"
                pointerEvents="none"
              />
            ))}
        {visible.map((board) => (
          <polygon
            key={board.id}
            data-testid={`sketch-${board.id}`}
            aria-label={labels.get(board.id)}
            points={shape(board)}
            fill={
              board.id === selected
                ? '#c7d2fe'
                : board.hardware
                  ? '#9ca3af'
                  : ((board.material === 'front'
                      ? box.finish?.front?.colour
                      : board.material === 'carcass'
                        ? box.finish?.body?.colour
                        : undefined) ?? '#e7d3b1')
            }
            // A board seen face on is see-through, so that what is behind still shows.
            fillOpacity={board.thicknessAxis === depth ? 0.35 : 0.9}
            stroke={board.id === selected ? '#4f46e5' : '#6b5636'}
            strokeWidth={board.id === selected ? 2 : 1}
            strokeDasharray={board.removable ? '5 3' : undefined}
            vectorEffect="non-scaling-stroke"
            className="cursor-move"
            // Seen from the front, backs, fronts and panels lie over the compartments:
            // until picked from the list they let the pointer through to them.
            onPointerDown={(event) =>
              front && (board.thicknessAxis === 'z' || board.drawer) && board.id !== selected
                ? press(event)
                : start(event, board.id, null)
            }
          >
            <title>{labels.get(board.id)}</title>
          </polygon>
        ))}
        {front && (
          <g pointerEvents="none" strokeWidth={4} strokeLinecap="round">
            {dress(visible, box).map((b) => {
              const [a, c = a] = handleHoles(b, box.params.W);
              return (
                a && (
                  <line
                    key={b.id}
                    data-testid="handle"
                    x1={a.x}
                    y1={y(a.y)}
                    x2={c!.x}
                    y2={y(c!.y)}
                    stroke={b.handle!.colour}
                    strokeWidth={c === a ? 12 : 4}
                    vectorEffect="non-scaling-stroke"
                  />
                )
              );
            })}
          </g>
        )}
        {front && (
          <g pointerEvents="none" stroke="#6b6258">
            {paint(visible, box.finish)
              .flatMap((b) => millingLines(b))
              .map(([x0, y0, x1, y1], i) => (
                <line key={i} x1={x0} y1={y(y0)} x2={x1} y2={y(y1)} vectorEffect="non-scaling-stroke" />
              ))}
          </g>
        )}
        {front && (
          <g pointerEvents="none" fill="#475569" textAnchor="middle" fontSize={handle * 3}>
            {slots.map((slot) => (
              <rect
                key={slotKey(slot)}
                data-testid="picked"
                x={slot.field.left.at}
                y={y(slot.top)}
                width={slot.field.right.at - slot.field.left.at}
                height={slot.top - slot.bottom}
                fill="#6366f1"
                fillOpacity={0.18}
              />
            ))}
            {area && slots.length > 1 && (
              // Where a door over them all would go.
              <rect
                x={area.left}
                y={y(area.top)}
                width={area.right - area.left}
                height={area.top - area.bottom}
                fill="none"
                stroke="#4f46e5"
                strokeDasharray="8 5"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {visible
              .filter((b) => b.role === 'door' && !b.tilt)
              .map((door) => {
                const [x0, x1] = [door.position.x, door.position.x + door.size.x];
                const [y0, y1] = [door.position.y, door.position.y + door.size.y];
                const [hinge, free] =
                  hingeOf(door, box.params.W) === 'left' ? [x0, x1] : [x1, x0];
                return (
                  <polyline
                    key={door.id}
                    data-testid="opening"
                    points={`${hinge},${y(y1)} ${free},${y((y0 + y1) / 2)} ${hinge},${y(y0)}`}
                    fill="none"
                    stroke="#64748b"
                    strokeDasharray="6 4"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            {compartments(box.params, boards)
              .filter((c) => c.top.at - c.bottom.at > handle * 5 && c.right.at - c.left.at > handle * 12)
              // Nor is one drawn across drawers.
              .filter((c) => !doorsOn(boards, c).some((id) => boards.find((b) => b.id === id)!.drawer))
              .map((c) => (
              <text
                key={`${c.left.at}:${c.bottom.at}`}
                x={(c.left.at + c.right.at) / 2}
                y={y(clearHeight(boards, c)) + handle}
                stroke="#f8fafc"
                strokeWidth={handle * 1.4}
                paintOrder="stroke"
              >
                {mm(c.right.at - c.left.at)} × {mm(c.top.at - c.bottom.at)}
              </text>
            ))}
            <text x={width / 2} y={height + under + margin * 0.7}>
              {mm(width)}
            </text>
            <text transform={`translate(${-margin * 0.35} ${(height + under) / 2}) rotate(-90)`}>
              {mm(height + under)}
            </text>
            {line && (
              <line
                x1={line.axis === 'x' ? line.at : line.field.left.at}
                x2={line.axis === 'x' ? line.at : line.field.right.at}
                y1={y(line.axis === 'x' ? line.field.bottom.at : line.at)}
                y2={y(line.axis === 'x' ? line.field.top.at : line.at)}
                stroke="#4f46e5"
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
              />
            )}
          </g>
        )}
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
      <ZoomButtons locale={locale} zoom={zoom} />
      </Resizable>
      {slots.length > 0 ? (
        <div role="group" aria-label={t(locale, 'fill.title')} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">
              {slots.length > 1
                ? t(locale, 'fill.picked', { n: slots.length })
                : `${t(locale, slots[0]!.drawer ? 'fill.drawer' : 'fill.title')} ${mm(area!.right - area!.left)} × ${mm(area!.top - area!.bottom)}`}
            </span>
            <label className="check ml-auto">
              <input
                type="checkbox"
                checked={several}
                onChange={(event) => setSeveral(event.target.checked)}
              />
              {t(locale, 'fill.several')}
            </label>
            <button type="button" className="btn" onClick={() => setChosen([])}>
              {t(locale, 'fill.close')}
            </button>
          </div>
          <div className="grid grid-cols-[5rem_1fr] items-center gap-2 text-sm">
            {field && (
              <>
                <span>{t(locale, 'fill.group.split')}</span>
                <div className="flex flex-wrap gap-2">
                  {(['x', 'y'] as const).map((axis) => {
                    const [low, high] =
                      axis === 'x' ? [field.left, field.right] : [field.bottom, field.top];
                    const next = split(
                      box.params,
                      box.boards,
                      field,
                      axis,
                      (low.at + high.at) / 2,
                      0,
                      newId(),
                      axis === 'x' ? t(locale, 'wardrobe.divider') : undefined,
                    );
                    return (
                      <button
                        key={axis}
                        type="button"
                        className="btn"
                        disabled={next === box.boards}
                        onClick={() => fill(next)}
                      >
                        {t(locale, `fill.split.${axis}`)}
                      </button>
                    );
                  })}
                  {(['bottom', 'top'] as const).map((side) => {
                    const edge = field[side].board;
                    const next = edge && splitAtBoard(box.params, box.boards, edge.id, side);
                    return (
                      <button
                        key={side}
                        type="button"
                        className="btn"
                        disabled={!next}
                        onClick={() => {
                          if (!next) return;
                          setChosen([]);
                          onChange({ ...box, ...next });
                        }}
                      >
                        {t(locale, `fill.joint.${side}`)}
                      </button>
                    );
                  })}
                </div>
                <span>{t(locale, 'fill.group.size')}</span>
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap gap-4">
                    {(['x', 'y'] as const).map((axis) => {
                      const size =
                        axis === 'x'
                          ? field.right.at - field.left.at
                          : field.top.at - field.bottom.at;
                      const build = (value: number) =>
                        resize(box.params, box.boards, field, axis, value);
                      return (
                        <SizeForm
                          key={`${axis}:${slotKey(slots[0]!)}`}
                          locale={locale}
                          label={t(locale, `fill.size.${axis}`)}
                          action={t(locale, `fill.setSize.${axis}`)}
                          value={size}
                          build={build}
                          onApply={(value) => {
                            const next = build(value)!;
                            // Stay on the compartment, by the corner that did not move.
                            const side = moves(boards, field, axis);
                            setChosen([
                              {
                                x: side === 'left' ? field.right.at - 1 : field.left.at + 1,
                                y: side === 'bottom' ? field.top.at - 1 : field.bottom.at + 1,
                              },
                            ]);
                            onChange({ ...box, ...next });
                          }}
                        />
                      );
                    })}
                  </div>
                  <span className="muted">
                    {t(locale, 'fill.size.moves', {
                      width: t(locale, `fill.moves.${moves(boards, field, 'x')}`),
                      height: t(locale, `fill.moves.${moves(boards, field, 'y')}`),
                    })}
                  </span>
                </div>
              </>
            )}
            {field && (
              <>
                <span>{t(locale, 'fill.group.removable')}</span>
                <CountForm
                  key={`shelves:${slotKey(slots[0]!)}`}
                  locale={locale}
                  label={t(locale, 'fill.shelfCount')}
                  action={t(locale, 'fill.setShelves')}
                  current={shelvesIn(boards, field).length}
                  boards={box.boards}
                  build={(count) => setShelves(box.params, box.boards, field, count, newId)}
                  onApply={fill}
                />
              </>
            )}
            {field &&
              (() => {
                const sides = joinable(box.params, box.boards, field);
                const cuts = (['x', 'y'] as const)
                  .map((axis) => ({ axis, next: cutOut(box.params, box.boards, field, axis) }))
                  .filter((cut) => cut.next);
                if (sides.length === 0 && cuts.length === 0) return null;
                return (
                  <>
                    <span>{t(locale, 'fill.group.remove')}</span>
                    <div className="flex flex-wrap gap-2">
                      {sides.map((side) => (
                        <button
                          key={side}
                          type="button"
                          className="btn text-red-700"
                          onClick={() => fill(join(box.params, box.boards, field, side))}
                        >
                          {t(locale, `fill.join.${side}`)}
                        </button>
                      ))}
                      {cuts.map(({ axis, next }) => (
                        <button
                          key={axis}
                          type="button"
                          className="btn text-red-700"
                          onClick={() => {
                            setChosen([]);
                            onChange({ ...box, ...next! });
                          }}
                        >
                          {t(locale, `fill.cut.${axis}`)}
                        </button>
                      ))}
                    </div>
                  </>
                );
              })()}
            <span>{t(locale, 'fill.group.doors')}</span>
            <div className="flex flex-wrap gap-2">
              {([1, 2] as const).map((count) => {
                const next = addDoorsOver(box.params, box.boards, slots, count, newId);
                return (
                  <button
                    key={count}
                    type="button"
                    className="btn"
                    // A MERIVOBOX N drawer cannot go behind a door.
                    disabled={next === box.boards}
                    onClick={() => fill(next)}
                  >
                    {t(locale, count === 1 ? 'fill.door' : 'fill.doors')}
                  </button>
                );
              })}
              {doors.length === 1 && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const id = doors[0]!.id;
                    const hinge = hingeOf(doors[0]!, box.params.W) === 'left' ? 'right' : 'left';
                    onChange({
                      ...box,
                      boards: box.boards.map((b) => {
                        if (b.id !== id) return b;
                        // On the other side it hangs on the cabinet.
                        const { onFixed: _, ...plain } = b;
                        return { ...plain, hinge };
                      }),
                    });
                  }}
                >
                  {t(locale, 'fill.flip')}
                </button>
              )}
              {covering.length + fixed.length > 0 && (
                <button
                  type="button"
                  className="btn text-red-700"
                  onClick={() =>
                    fill(
                      [...covering, ...fixed].reduce(
                        (list, id) => deleteBoard(box.params, list, id),
                        box.boards,
                      ),
                    )
                  }
                >
                  {t(locale, 'fill.removeDoors')}
                </button>
              )}
            </div>
            <span>{t(locale, 'fixed.title')}</span>
            <FixedFrontForm
              key={`fixed:${slots.map(slotKey).join('/')}`}
              locale={locale}
              opening={area!.right - area!.left}
              boards={box.boards}
              build={(spec) => addDoorBesideFixed(box.params, box.boards, slots, spec, newId)}
              onApply={fill}
            />
            {field && (
              <>
                <span>{t(locale, 'fill.group.drawers')}</span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label={t(locale, 'fill.system')}
                    className="input"
                    value={chosenSystem}
                    onChange={(event) => setSystem(event.target.value)}
                  >
                    <DrawerTypeOptions locale={locale} types={DRAWER_TYPES} />
                  </select>
                  <select
                    aria-label={t(locale, 'fill.placement')}
                    className="input"
                    value={chosenPlacement}
                    onChange={(event) => setPlacement(event.target.value as 'inner' | 'outer')}
                  >
                    <option value="outer">{t(locale, 'fill.placement.outer')}</option>
                    <option value="inner">{t(locale, 'fill.placement.inner')}</option>
                  </select>
                  {chosenPlacement === 'inner' && chosenType.innerFronts.length > 0 && (
                    <select
                      aria-label={t(locale, 'fill.innerFront')}
                      className="input"
                      value={chosenFront}
                      onChange={(event) => setInnerFront(event.target.value as InnerFront)}
                    >
                      {chosenType.innerFronts.map((id) => (
                        <option key={id} value={id}>
                          {t(locale, `fill.innerFront.${id}`)}
                        </option>
                      ))}
                    </select>
                  )}
                  <CountForm
                    key={`drawers:${slotKey(slots[0]!)}`}
                    locale={locale}
                    label={t(locale, 'fill.drawerCount')}
                    action={t(locale, 'fill.setDrawers')}
                    current={drawerIds.length}
                    boards={box.boards}
                    build={(count) =>
                      addDrawers(
                        box.params,
                        box.boards,
                        field,
                        count,
                        newId,
                        chosenSystem,
                        chosenPlacement === 'inner',
                        chosenFront,
                      )
                    }
                    onApply={fill}
                  />
                  {layout && field && (
                    <details className="basis-full">
                      <summary className="muted cursor-pointer">{t(locale, 'drawers.sizes')}</summary>
                      <div className="mt-2">
                        <DrawerSizes
                          // Read afresh once the drawers have changed.
                          key={`${slotKey(slots[0]!)}:${layout.drawers.map((d) => `${d.type}:${d.height}:${d.held}`).join()}`}
                          locale={locale}
                          drawers={layout.drawers}
                          height={layout.height}
                          gap={box.params.doorGap}
                          internal={chosenPlacement === 'inner'}
                          boards={box.boards}
                          build={(sizes) =>
                            addDrawers(
                              box.params,
                              box.boards,
                              field,
                              sizes.length,
                              newId,
                              chosenSystem,
                              chosenPlacement === 'inner',
                              chosenFront,
                              sizes,
                            )
                          }
                          onApply={fill}
                        />
                      </div>
                    </details>
                  )}
                  {chosenPlacement === 'inner' && chosenType.innerFronts.length === 0 && (
                    <span className="muted basis-full">
                      {chosenType.internal
                        ? chosenType.name && t(locale, chosenType.innerNote ?? 'fill.note.noChoice')
                        : t(locale, 'fill.note.noInternal')}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        !current ? (
          <p className="muted">{t(locale, 'sketch.hint')}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{labels.get(current.id)}</span>
            <button
              type="button"
              className="btn text-red-700"
              onClick={() => {
                onSelect(null);
                onChange({ ...box, boards: deleteBoard(box.params, box.boards, current.id) });
              }}
            >
              {t(locale, 'fill.delete')}
            </button>
          </div>
        )
      )}
    </div>
  );
}
