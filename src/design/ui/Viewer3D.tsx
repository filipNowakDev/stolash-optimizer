// The 3D view with its buttons, in a card that can fill the window.
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { t, type Locale } from '../../i18n';
import type { Board } from '../core/cabinet';
import type { View } from './Preview3D';
import { Resizable } from './Resizable';

const Preview3D = lazy(() => import('./Preview3D'));

/** The 3D view may fail to load; everything round it still works. */
class PreviewBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

interface Props {
  locale: Locale;
  boards: Board[];
  selected: string[];
  /** Another value frames the model anew. */
  frame: string;
  /** The height outside full screen, until another is chosen. */
  height: string;
  /** What a chosen height is remembered under. */
  id: string;
  /** More controls for the toolbar. */
  children?: ReactNode;
}

export function Viewer3D({ locale, boards, selected, frame, height, id, children }: Props) {
  const [view, setView] = useState<{ name: View; turn: number }>({ name: 'angle', turn: 0 });
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);

  useEffect(() => {
    setView((before) => ({ name: 'angle', turn: before.turn + 1 }));
  }, [frame]);

  useEffect(() => {
    if (!full) return;
    const press = (event: KeyboardEvent) => event.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', press);
    // The page behind stays where it is.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', press);
      document.body.style.overflow = overflow;
    };
  }, [full]);

  const unavailable = t(locale, 'design.noPreview');

  return (
    // Full screen is the same card laid over the window, so the view is not rebuilt.
    <section
      className={`card print:hidden ${full ? 'fixed inset-0 z-50 rounded-none' : ''}`}
      aria-label={t(locale, 'viewer.title')}
    >
      <div className="flex flex-wrap items-center gap-2">
        {(['angle', 'front', 'side', 'top'] as const).map((name) => (
          <button
            key={name}
            type="button"
            className="btn"
            onClick={() => setView({ name, turn: view.turn + 1 })}
          >
            {t(locale, `design.view.${name}`)}
          </button>
        ))}
        <label className="check">
          <input type="checkbox" checked={open} onChange={(event) => setOpen(event.target.checked)} />
          {t(locale, 'design.openDoors')}
        </label>
        {children}
        <button
          type="button"
          className="btn ml-auto"
          aria-pressed={full}
          onClick={() => setFull(!full)}
        >
          {t(locale, full ? 'viewer.exit' : 'viewer.full')}
        </button>
      </div>
      <Resizable locale={locale} id={id} height={height} full={full}>
        <PreviewBoundary fallback={<p className="muted">{unavailable}</p>}>
          <Suspense fallback={<div className="h-full rounded-lg bg-slate-100" />}>
            <Preview3D
              boards={boards}
              open={open}
              selected={selected}
              view={view}
              fallback={unavailable}
              height="h-full"
            />
          </Suspense>
        </PreviewBoundary>
      </Resizable>
    </section>
  );
}
