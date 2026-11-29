// Handles for the box's doors and drawers. A front that differs says so on its own
// element; a template box has none to pick, so its fronts are listed here.
import { t, type Locale } from '../../i18n';
import type { Board } from '../core/cabinet';
import { withFront, type Dressed, type Handle } from '../core/fronts';
import { FrontFields } from './FrontFields';
import { HandleFields } from './HandleFields';

interface Props extends Dressed {
  locale: Locale;
  /** The built boards, whose fronts can be set one by one. */
  boards: Board[];
  /** Whether single fronts are set here, there being no element to pick. */
  single: boolean;
  onChange: (change: Dressed) => void;
}

export function FrontSettings({ locale, boards, single, handles, fronts, onChange }: Props) {
  const faces = single
    ? boards.filter(
        (b) => !b.hardware && (b.role === 'door' || b.role === 'drawerFront' || b.role === 'blind'),
      )
    : [];
  const names = faces.map((board, i) => {
    const name = board.name?.trim() || t(locale, `design.role.${board.role}`);
    const same = faces.filter((b) => b.role === board.role);
    return same.length > 1
      ? `${name} ${faces.slice(0, i + 1).filter((b) => b.role === board.role).length}`
      : name;
  });

  const usual = (slot: 'door' | 'drawer', handle: Handle | undefined) =>
    onChange({ handles: { ...handles, [slot]: handle }, fronts });
  return (
    <details open={!!handles || (single && !!fronts)}>
      <summary className="cursor-pointer text-sm font-semibold">
        {t(locale, single ? 'handle.title' : 'handle.titleOnly')}
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        {(['door', 'drawer'] as const).map((slot) => (
          <fieldset key={slot} className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-semibold">{t(locale, `handle.${slot}`)}</legend>
            <HandleFields
              locale={locale}
              name={t(locale, `handle.${slot}`)}
              value={handles?.[slot]}
              unset={t(locale, 'handle.type.none')}
              drawer={slot === 'drawer'}
              onChange={(handle) => usual(slot, handle)}
            />
          </fieldset>
        ))}
        {faces.length > 0 && (
          <p className="text-sm font-semibold">{t(locale, 'handle.single')}</p>
        )}
        {faces.map((board, i) => (
          <details key={board.id} className="rounded border border-slate-200 p-2">
            <summary className="cursor-pointer text-sm">
              {names[i]}
              {fronts?.[board.id] && ' ●'}
            </summary>
            <div className="mt-2">
              <FrontFields
                locale={locale}
                name={names[i]!}
                options={fronts?.[board.id]}
                drawer={board.role === 'drawerFront'}
                onChange={(part) => onChange({ handles, fronts: withFront(fronts, board.id, part) })}
              />
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}
