// What the lines of a cut map mean, printed under each board so that a loose page
// still tells the wholesaler which cuts are theirs. Worded for their eyes, with
// the same marks as the drawing, so that it holds in black and white too.
import { useId, type ReactNode } from 'react';
import { t, type Locale, type MessageId } from '../i18n';
import { Banding, Hatch, Ordered, OwnCut } from './drawing';

export function CutLegend({ locale, selfCut }: { locale: Locale; selfCut?: boolean }) {
  const hatch = useId();
  const item = (text: MessageId, mark: ReactNode, strong?: boolean) => (
    <li className="flex items-center gap-1">
      <svg viewBox="-8 -8 176 76" className="h-4 w-9 shrink-0" aria-hidden="true">
        {mark}
      </svg>
      <span className={strong ? 'font-semibold' : undefined}>{t(locale, text)}</span>
    </li>
  );
  return (
    <ul
      aria-label={t(locale, 'legend.title')}
      className="hidden flex-wrap justify-center gap-x-4 gap-y-1 text-xs print:flex"
    >
      {!selfCut && item('legend.ordered', <Ordered length={160} height={60} />, true)}
      {item(selfCut ? 'legend.self' : 'legend.own', <OwnCut x1={0} y1={30} x2={160} y2={30} />, selfCut)}
      {item('legend.banding', <Banding length={160} y={36} />)}
      {item(
        'legend.waste',
        <>
          <defs>
            <Hatch id={hatch} />
          </defs>
          <rect width={160} height={60} fill={`url(#${hatch})`} stroke="#111827" strokeWidth="5" />
        </>,
      )}
    </ul>
  );
}
