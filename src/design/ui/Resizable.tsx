// A view whose height is set by dragging the bar under it, and remembered.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { t, type Locale } from '../../i18n';

const LEAST = 200;
const MOST = 2000;
const STEP = 40;

const keyOf = (id: string) => `stolash.view.${id}`;

function stored(id: string): number | null {
  try {
    const value = Number(window.localStorage.getItem(keyOf(id)));
    return value >= LEAST && value <= MOST ? value : null;
  } catch {
    return null;
  }
}

interface Props {
  locale: Locale;
  /** What the height is remembered under. */
  id: string;
  /** The height until one is chosen, as a class. */
  height: string;
  /** Takes all the room there is, with no bar: for full screen. */
  full?: boolean;
  /** Fills the height it is given. */
  children: ReactNode;
}

export function Resizable({ locale, id, height, full, children }: Props) {
  const [chosen, setChosen] = useState(() => stored(id));
  const view = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; from: number } | null>(null);

  const choose = (value: number | null) => {
    const next = value === null ? null : Math.round(Math.min(MOST, Math.max(LEAST, value)));
    setChosen(next);
    try {
      if (next === null) window.localStorage.removeItem(keyOf(id));
      else window.localStorage.setItem(keyOf(id), String(next));
    } catch {
      // Storage may be full or blocked: the height holds for now.
    }
  };
  const present = () => chosen ?? (view.current?.getBoundingClientRect().height || LEAST * 2);
  const move = (event: PointerEvent) => {
    if (drag.current) choose(drag.current.from + event.clientY - drag.current.y);
  };

  return (
    <div className={full ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-col'}>
      <div
        ref={view}
        data-testid={`view-${id}`}
        className={full ? 'relative min-h-0 flex-1' : `relative ${chosen === null ? height : ''}`}
        style={!full && chosen !== null ? { height: chosen } : undefined}
      >
        {children}
      </div>
      {!full && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="horizontal"
          aria-label={t(locale, 'view.resize')}
          aria-valuenow={chosen ?? undefined}
          title={t(locale, 'view.resizeHint')}
          className="group flex h-4 w-full cursor-row-resize touch-none items-center justify-center print:hidden"
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture?.(event.pointerId);
            drag.current = { y: event.clientY, from: present() };
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onDoubleClick={() => choose(null)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            choose(present() + (event.key === 'ArrowDown' ? STEP : -STEP));
          }}
        >
          <span className="h-1 w-12 rounded-full bg-slate-300 group-hover:bg-indigo-400 group-focus:bg-indigo-500" />
        </div>
      )}
    </div>
  );
}
