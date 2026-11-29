// Finished end panels on the left and right of a box.
import { t, type Locale } from '../../i18n';
import { newPanel, PANEL_SIDES, type PanelSide, type SidePanel, type SidePanels } from '../core/panels';
import { NumberInput } from './NumberInput';
import { SurfaceFields } from './SurfaceFields';

interface Props {
  locale: Locale;
  panels: SidePanels | undefined;
  /** A new panel is as thick as the fronts. */
  thickness: number;
  onChange: (panels: SidePanels | undefined) => void;
}

export function PanelSettings({ locale, panels, thickness, onChange }: Props) {
  const set = (side: PanelSide, panel: SidePanel | undefined) => {
    const next = { ...panels, [side]: panel };
    if (!panel) delete next[side];
    onChange(Object.keys(next).length > 0 ? next : undefined);
  };
  return (
    <details open={!!panels}>
      <summary className="cursor-pointer text-sm font-semibold">{t(locale, 'panels.title')}</summary>
      <div className="mt-2 flex flex-col gap-3">
        {PANEL_SIDES.map((side) => {
          const panel = panels?.[side];
          const name = t(locale, `panels.${side}`);
          const change = (part: Partial<SidePanel>) => set(side, { ...panel!, ...part });
          return (
            <fieldset key={side} className="flex flex-col gap-2">
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!panel}
                  onChange={(event) => set(side, event.target.checked ? newPanel(thickness) : undefined)}
                />
                {name}
              </label>
              {panel && (
                <>
                  <SurfaceFields
                    locale={locale}
                    name={name}
                    value={panel.surface}
                    unset={t(locale, 'panels.asFronts')}
                    onChange={(surface) => {
                      const { surface: _, ...plain } = panel;
                      set(side, surface ? { ...plain, surface } : plain);
                    }}
                  />
                  <NumberInput
                    locale={locale}
                    label={t(locale, 'panels.thickness')}
                    value={panel.thickness}
                    onChange={(value) => value > 0 && change({ thickness: value })}
                  />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={panel.forward === undefined}
                      onChange={(event) => {
                        const { forward: _, ...plain } = panel;
                        set(side, event.target.checked ? plain : { ...plain, forward: 0 });
                      }}
                    />
                    {t(locale, 'panels.toFronts')}
                  </label>
                  {panel.forward !== undefined && (
                    <NumberInput
                      locale={locale}
                      label={t(locale, 'panels.forward')}
                      value={panel.forward}
                      onChange={(forward) => change({ forward })}
                    />
                  )}
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={panel.toFloor}
                      onChange={(event) => change({ toFloor: event.target.checked })}
                    />
                    {t(locale, 'panels.toFloor')}
                  </label>
                </>
              )}
            </fieldset>
          );
        })}
        <p className="muted">{t(locale, 'panels.hint')}</p>
      </div>
    </details>
  );
}
