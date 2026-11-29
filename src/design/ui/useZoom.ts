// Zooming and panning a drawing by moving its viewBox. Ctrl or the pinch of a
// touch pad with the wheel zooms about the pointer; the middle button, or Space
// held with a drag, moves it. A plain drag is left to the drawing itself.
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';

export interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const LEAST = 0.5;
const MOST = 8;
export const ZOOM_STEP = 1.25;
const HOME = { k: 1, dx: 0, dy: 0 };

export function useZoom(base: ViewBox, /** Another value shows the whole again. */ reset = '') {
  const [state, setState] = useState(HOME);
  const [shown, setShown] = useState(reset);
  if (shown !== reset) {
    setShown(reset);
    setState(HOME);
  }

  const { k, dx, dy } = state;
  /** Where the view of a given zoom sits before it is moved. */
  const corner = (zoom: number) => ({
    x: base.x + (base.w - base.w / zoom) / 2,
    y: base.y + (base.h - base.h / zoom) / 2,
  });
  const view: ViewBox = {
    x: corner(k).x + dx,
    y: corner(k).y + dy,
    w: base.w / k,
    h: base.h / k,
  };

  /** Zooms, holding still the point this far across and down the view. */
  const zoomBy = (factor: number, u = 0.5, v = 0.5) => {
    const next = Math.min(MOST, Math.max(LEAST, k * factor));
    const point = { x: view.x + u * view.w, y: view.y + v * view.h };
    setState({
      k: next,
      dx: point.x - (u * base.w) / next - corner(next).x,
      dy: point.y - (v * base.h) / next - corner(next).y,
    });
  };

  /** mm per screen pixel, and where the drawing starts inside the element. */
  const screenOf = (element: Element) => {
    const screen = element.getBoundingClientRect();
    if (!screen.width) return { scale: 1, left: 0, top: 0 };
    const scale = Math.max(view.w / screen.width, view.h / screen.height);
    return {
      scale,
      left: screen.left + (screen.width - view.w / scale) / 2,
      top: screen.top + (screen.height - view.h / scale) / 2,
    };
  };

  const [element, ref] = useState<SVGSVGElement | null>(null);
  const wheel = useRef<(event: WheelEvent) => void>(() => {});
  wheel.current = (event) => {
    // A plain wheel scrolls the page, as anywhere else.
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const { scale, left, top } = screenOf(element!);
    zoomBy(
      event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP,
      ((event.clientX - left) * scale) / view.w,
      ((event.clientY - top) * scale) / view.h,
    );
  };
  useEffect(() => {
    if (!element) return;
    // React's own listener could not stop the browser zooming the page.
    const listen = (event: WheelEvent) => wheel.current(event);
    element.addEventListener('wheel', listen, { passive: false });
    return () => element.removeEventListener('wheel', listen);
  }, [element]);

  const space = useRef(false);
  const over = useRef(false);
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || !over.current) return;
      if ((event.target as HTMLElement).closest?.('input, textarea, select, button')) return;
      event.preventDefault();
      space.current = true;
    };
    const release = (event: KeyboardEvent) => {
      if (event.code === 'Space') space.current = false;
    };
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
    };
  }, []);

  const pan = useRef<{ x: number; y: number; dx: number; dy: number; scale: number } | null>(null);
  const stop = (event: PointerEvent) => {
    if (!pan.current) return;
    event.stopPropagation();
    pan.current = null;
  };

  return {
    view,
    zoomed: k !== 1 || dx !== 0 || dy !== 0,
    zoomIn: () => zoomBy(ZOOM_STEP),
    zoomOut: () => zoomBy(1 / ZOOM_STEP),
    fit: () => setState(HOME),
    /** For the drawing's element; the capture handlers go before its own. */
    svg: {
      ref,
      onPointerEnter: () => (over.current = true),
      onPointerLeave: () => (over.current = false),
      onPointerDownCapture: (event: PointerEvent<SVGSVGElement>) => {
        if (event.button !== 1 && !space.current) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        const { scale } = screenOf(event.currentTarget);
        pan.current = { x: event.clientX, y: event.clientY, dx, dy, scale };
      },
      onPointerMoveCapture: (event: PointerEvent) => {
        const from = pan.current;
        if (!from) return;
        event.stopPropagation();
        setState({
          k,
          dx: from.dx - (event.clientX - from.x) * from.scale,
          dy: from.dy - (event.clientY - from.y) * from.scale,
        });
      },
      onPointerUpCapture: stop,
      onPointerCancelCapture: stop,
      // The middle button would otherwise start the browser's own scrolling.
      onMouseDown: (event: MouseEvent) => event.button === 1 && event.preventDefault(),
    },
  };
}
