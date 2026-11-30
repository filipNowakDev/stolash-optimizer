// The composition seen from above, with the wall at the top: boxes are dragged
// about the floor.
import { useRef, useState, type PointerEvent } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { Board } from '../core/cabinet';
import { followers, planOf, type Composition, type ResolvedBox } from '../core/composition';
import { corners, toWorld } from '../core/frame';
import { Resizable } from './Resizable';
import { useZoom } from './useZoom';
import { VIEW_HEIGHT } from './viewHeight';
import { ZoomButtons } from './ZoomButtons';

/** Snapping distance, in screen pixels. */
const SNAP = 12;

interface Drag {
  id: string;
  /** The ids moving: the box and those that follow it. */
  moving: Set<string>;
  x: number;
  y: number;
  /** mm per screen pixel, fixed for the whole drag. */
  scale: number;
  view: { left: number; top: number; width: number; height: number };
}

interface Props {
  locale: Locale;
  composition: Composition;
  resolved: ResolvedBox[];
  names: Map<string, string>;
  selected: string | null;
  clashing: Set<string>;
  plinth: Board[];
  onSelect: (id: string | null) => void;
  onDrop: (id: string, x: number, z: number, snap: number) => void;
  /** Looking only: a box can be picked, not moved. */
  readOnly?: boolean;
}

const points = (list: { x: number; z: number }[], by = { x: 0, z: 0 }) =>
  list.map((p) => `${p.x + by.x},${p.z + by.z}`).join(' ');

/** A board's outline on the floor. */
function boardPlan({ position: p, size: s, frame }: Board) {
  const own = corners(s.x, s.z, 0).map((c) => ({ x: p.x + c.x, y: 0, z: p.z + c.z }));
  return frame ? own.map((c) => toWorld(c, frame)) : own;
}

export function PlanView(props: Props) {
  const { locale, composition, resolved, names, selected, clashing } = props;
  const drag = useRef<Drag | null>(null);
  const [moved, setMoved] = useState<{ x: number; z: number } | null>(null);

  const right = Math.max(2400, ...resolved.map((r) => r.position.x + r.size.x));
  const left = Math.min(0, ...resolved.map((r) => r.position.x));
  const front = Math.max(1800, ...resolved.map((r) => r.position.z + r.size.z));
  const rear = Math.min(0, ...resolved.map((r) => r.position.z));
  const margin = Math.max(right - left, front - rear) * 0.08;
  const fresh = {
    left: left - margin,
    top: rear - margin,
    width: right - left + 2 * margin,
    height: front - rear + 2 * margin,
  };
  // The picture holds still while something is dragged across it.
  const still = moved && drag.current ? drag.current.view : fresh;
  const zoom = useZoom({ x: still.left, y: still.top, w: still.width, h: still.height });
  const view = { left: zoom.view.x, top: zoom.view.y, width: zoom.view.w, height: zoom.view.h };
  const text = Math.max(view.width, view.height) / 45;
  const mm = (value: number) => formatNumber(locale, value, 1);

  const start = (event: PointerEvent<SVGElement>, id: string) => {
    event.preventDefault();
    event.stopPropagation();
    if (props.readOnly) {
      props.onSelect(id);
      return;
    }
    const svg = event.currentTarget.closest('svg')!;
    const screen = svg.getBoundingClientRect();
    svg.setPointerCapture?.(event.pointerId);
    props.onSelect(id);
    drag.current = {
      id,
      moving: followers(composition, id),
      x: event.clientX,
      y: event.clientY,
      // Nothing laid out, as in tests: one pixel is one millimetre.
      scale: screen.width ? Math.max(view.width / screen.width, view.height / screen.height) : 1,
      view: fresh,
    };
  };

  const offset = (event: PointerEvent) => {
    const from = drag.current!;
    return {
      x: (event.clientX - from.x) * from.scale,
      z: (event.clientY - from.y) * from.scale,
    };
  };

  // Higher boxes over lower ones, and the picked one over all, so it can be dragged.
  const order = [...resolved].sort(
    (a, b) =>
      Number(a.placed.id === selected) - Number(b.placed.id === selected) ||
      a.position.y - b.position.y,
  );

  return (
    <Resizable locale={locale} id="plan" height={VIEW_HEIGHT}>
    <svg
      {...zoom.svg}
      role="group"
      aria-label={t(locale, 'compose.plan')}
      viewBox={`${view.left} ${view.top} ${view.width} ${view.height}`}
      className="h-full w-full touch-none rounded-lg bg-slate-50 select-none"
      onPointerDown={() => props.onSelect(null)}
      onPointerMove={(event) => drag.current && setMoved(offset(event))}
      onPointerUp={(event) => {
        const from = drag.current;
        if (!from) return;
        const by = offset(event);
        drag.current = null;
        setMoved(null);
        if (Math.hypot(by.x, by.z) < 4 * from.scale) return;
        const own = resolved.find((r) => r.placed.id === from.id)!;
        props.onDrop(from.id, own.position.x + by.x, own.position.z + by.z, SNAP * from.scale);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setMoved(null);
      }}
    >
      {/* The wall boxes stand against. */}
      <line
        x1={view.left}
        x2={view.left + view.width}
        y1={0}
        y2={0}
        stroke="#475569"
        strokeWidth={4}
        vectorEffect="non-scaling-stroke"
      />
      <text x={view.left + text / 2} y={-text / 2} fontSize={text} fill="#475569">
        {t(locale, 'compose.wall')}
      </text>
      {order.map((r) => {
        const { id } = r.placed;
        const by = moved && drag.current?.moving.has(id) ? moved : { x: 0, z: 0 };
        const outline = planOf(r);
        const bad = !r.valid || clashing.has(id);
        const middle = {
          x: r.position.x + r.size.x / 2 + by.x,
          z: r.position.z + r.size.z / 2 + by.z,
        };
        return (
          <g
            key={id}
            data-testid={`plan-${id}`}
            aria-label={names.get(id)}
            className={props.readOnly ? 'cursor-pointer' : 'cursor-move'}
            onPointerDown={(event) => start(event, id)}
          >
            <polygon
              points={points(outline, by)}
              fill={id === selected ? '#e0e7ff' : '#f1ead9'}
              fillOpacity={0.85}
              stroke={bad ? '#dc2626' : id === selected ? '#4f46e5' : '#6b5636'}
              strokeWidth={bad || id === selected ? 3 : 1.5}
              vectorEffect="non-scaling-stroke"
            />
            {/* The front, so that the way a box faces shows. */}
            <polyline
              data-testid="front"
              points={points([outline[3]!, outline[2]!], by)}
              stroke="#6b5636"
              strokeWidth={6}
              vectorEffect="non-scaling-stroke"
            />
            <text
              x={middle.x}
              y={middle.z}
              textAnchor="middle"
              fontSize={text}
              fill="#1e293b"
              stroke="#f8fafc"
              strokeWidth={text / 3}
              paintOrder="stroke"
            >
              {names.get(id)}
              <tspan x={middle.x} dy={text * 1.2}>
                {mm(r.box.params.W)} × {mm(r.box.params.D)}
                {r.placed.angle ? `, ${mm(r.placed.angle)}°` : ''}
              </tspan>
            </text>
          </g>
        );
      })}
      {props.plinth.map((board) => (
        <polygon
          key={board.id}
          data-testid="plinth"
          points={points(boardPlan(board))}
          fill={board.colour ?? '#c7b999'}
          stroke="#6b5636"
          vectorEffect="non-scaling-stroke"
          pointerEvents="none"
        />
      ))}
    </svg>
    <ZoomButtons locale={locale} zoom={zoom} />
    </Resizable>
  );
}
