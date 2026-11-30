// The composition seen from the front, where boxes are dragged into place.
import { useRef, useState, type PointerEvent } from 'react';
import { t, type Locale } from '../../i18n';
import { formatNumber } from '../../ui/format';
import type { Board, Vector } from '../core/cabinet';
import { extent, type Frame } from '../core/frame';
import { followers, type Composition, type ResolvedBox } from '../core/composition';
import { Resizable } from './Resizable';
import { useZoom } from './useZoom';
import { VIEW_HEIGHT } from './viewHeight';
import { ZoomButtons } from './ZoomButtons';

/** Snapping distance, in screen pixels. */
const SNAP = 12;

/**
 * The boards as rectangles measured from `position`, the corner of the room the
 * box takes, the farthest first when turned. Square on, they stand from `origin`.
 */
export function seenFromFront(
  boards: Board[],
  position: Vector,
  origin: Vector,
  frame: Frame | undefined,
) {
  const seen = boards.map((board) => {
    const { x, y, z } = frame
      ? extent({ ...board, frame })
      : extent({
          ...board,
          position: {
            x: board.position.x + origin.x,
            y: board.position.y + origin.y,
            z: board.position.z,
          },
        });
    return {
      id: board.id,
      role: board.role,
      material: board.material,
      hardware: board.hardware,
      colour: board.colour,
      x: x[0] - position.x,
      y: y[0] - position.y,
      width: x[1] - x[0],
      height: y[1] - y[0],
      depth: z[1],
    };
  });
  return frame ? seen.sort((a, b) => a.depth - b.depth) : seen;
}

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
  hideFronts: boolean;
  /** The plinth as seen from the front. */
  plinth: Board[];
  onSelect: (id: string | null) => void;
  onDrop: (id: string, x: number, y: number, snap: number) => void;
  /** Looking only: a box can be picked, not moved. */
  readOnly?: boolean;
}

export function Elevation(props: Props) {
  const { locale, composition, resolved, names, selected, clashing, hideFronts } = props;
  const drag = useRef<Drag | null>(null);
  const [moved, setMoved] = useState<{ x: number; y: number } | null>(null);

  const right = Math.max(1200, ...resolved.map((r) => r.position.x + r.size.x));
  const left = Math.min(0, ...resolved.map((r) => r.position.x));
  const top = Math.max(1200, ...resolved.map((r) => r.position.y + r.size.y));
  const bottom = Math.min(0, ...resolved.map((r) => r.position.y));
  const margin = Math.max(right - left, top - bottom) * 0.08;
  const fresh = {
    left: left - margin,
    top: -top - margin,
    width: right - left + 2 * margin,
    height: top - bottom + 2 * margin,
  };
  // The picture holds still while something is dragged across it.
  const still = moved && drag.current ? drag.current.view : fresh;
  const zoom = useZoom({ x: still.left, y: still.top, w: still.width, h: still.height });
  const view = { left: zoom.view.x, top: zoom.view.y, width: zoom.view.w, height: zoom.view.h };
  const text = Math.max(view.width, view.height) / 38;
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
      y: -(event.clientY - from.y) * from.scale,
    };
  };

  return (
    <Resizable locale={locale} id="plan" height={VIEW_HEIGHT}>
    <svg
      {...zoom.svg}
      role="group"
      aria-label={t(locale, 'compose.elevation')}
      // y runs up in the model and down on the screen.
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
        if (Math.hypot(by.x, by.y) < 4 * from.scale) return;
        const own = resolved.find((r) => r.placed.id === from.id)!;
        props.onDrop(from.id, own.position.x + by.x, own.position.y + by.y, SNAP * from.scale);
      }}
      onPointerCancel={() => {
        drag.current = null;
        setMoved(null);
      }}
    >
      <line
        x1={view.left}
        x2={view.left + view.width}
        y1={0}
        y2={0}
        stroke="#475569"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
      {resolved.map(({ placed, box, position, origin, size, legs, frame, boards, valid }) => {
        const moving = moved && drag.current?.moving.has(placed.id);
        const at = {
          x: position.x + (moving ? moved.x : 0),
          y: position.y + (moving ? moved.y : 0),
        };
        const bad = !valid || clashing.has(placed.id);
        return (
          <g
            key={placed.id}
            data-testid={`placed-${placed.id}`}
            aria-label={names.get(placed.id)}
            className={props.readOnly ? 'cursor-pointer' : 'cursor-move'}
            onPointerDown={(event) => start(event, placed.id)}
          >
            <rect
              x={at.x}
              y={-at.y - size.y}
              width={size.x}
              height={size.y - legs}
              fill={placed.id === selected ? '#e0e7ff' : '#f1ead9'}
              stroke={bad ? '#dc2626' : placed.id === selected ? '#4f46e5' : '#6b5636'}
              strokeWidth={bad || placed.id === selected ? 3 : 1.5}
              vectorEffect="non-scaling-stroke"
            />
            {seenFromFront(boards, position, origin, frame)
              .filter((b) => (!b.hardware || b.role === 'leg') && !(hideFronts && b.material === 'front'))
              .filter((b) => b.material !== 'back')
              .map((b) => (
                <rect
                  key={b.id}
                  x={at.x + b.x}
                  y={-at.y - b.y - b.height}
                  width={b.width}
                  height={b.height}
                  fill={
                    b.role === 'leg'
                      ? '#9ca3af'
                      : (b.colour ?? (b.material === 'front' ? '#e7e0cd' : '#d9b98c'))
                  }
                  fillOpacity={b.material === 'front' ? 0.9 : 0.55}
                  stroke="#8b7355"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            <text
              x={at.x + size.x / 2}
              y={-at.y - size.y / 2}
              textAnchor="middle"
              fontSize={text}
              fill="#1e293b"
              stroke="#f8fafc"
              strokeWidth={text / 3}
              paintOrder="stroke"
            >
              {names.get(placed.id)}
              <tspan x={at.x + size.x / 2} dy={text * 1.2}>
                {mm(box.params.W)} × {mm(box.params.H)}
                {placed.angle ? `, ${mm(placed.angle)}°` : ''}
              </tspan>
            </text>
          </g>
        );
      })}
      {props.plinth
        .map((b) => ({ id: b.id, colour: b.colour, ...extent(b) }))
        // Boards seen edge on are left out.
        .filter((b) => b.x[1] - b.x[0] > 50)
        .map((b) => (
          <rect
            key={b.id}
            data-testid="plinth"
            x={b.x[0]}
            y={-b.y[1]}
            width={b.x[1] - b.x[0]}
            height={b.y[1] - b.y[0]}
            fill={b.colour ?? '#e7e0cd'}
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
