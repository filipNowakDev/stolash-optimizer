import { suggestGrainLock } from '../core/parse';
import { materialSize } from '../core/settings';
import type { Part, Settings } from '../core/types';
import { BoardPriceInput } from './BoardPriceInput';
import { BoardSizeInput } from './BoardSizeInput';
import { t, type Locale } from '../i18n';
import { materialName } from './format';
import { MaterialInput } from './MaterialInput';

interface Props {
  locale: Locale;
  parts: Part[];
  grainLock: Record<string, boolean>;
  onChange: (grainLock: Record<string, boolean>) => void;
  settings: Settings;
  onSettings: (settings: Settings) => void;
  /** Renames a material on every part made of it. */
  onRename: (from: string, to: string) => void;
}

export const suggestedGrain = (parts: Part[], chosen: Record<string, boolean> = {}) =>
  Object.fromEntries(
    parts.map((p) => [p.material, chosen[p.material] ?? suggestGrainLock(p.material)]),
  );

export function Materials({ locale, parts, grainLock, settings, onSettings, onChange, onRename }: Props) {
  const materials = [...new Set(parts.map((p) => p.material))];
  return (
    <ul className="divide-y divide-slate-100">
      {materials.map((material) => (
        <li key={material} className="flex flex-wrap items-center gap-4 py-2">
          <span className="w-72 text-sm font-medium">
            <MaterialInput
              key={material}
              label={`${t(locale, 'column.material')}: ${materialName(locale, material)}`}
              value={material}
              placeholder={materialName(locale, '')}
              onCommit={(next) => onRename(material, next)}
            />
          </span>
          {materials.length > 1 && (
            // Puts every element of this material onto another already in the job.
            <select
              className="input w-72"
              aria-label={`${t(locale, 'materials.swap')}: ${materialName(locale, material)}`}
              value=""
              onChange={(event) => onRename(material, materials[Number(event.target.value)]!)}
            >
              <option value="" disabled>
                {t(locale, 'materials.swap.pick', {
                  n: parts.filter((p) => p.material === material).length,
                })}
              </option>
              {materials.map(
                (other, i) =>
                  other !== material && (
                    <option key={other} value={i}>
                      {materialName(locale, other)}
                    </option>
                  ),
              )}
            </select>
          )}
          <BoardSizeInput
            locale={locale}
            material={material}
            size={materialSize(settings, material)}
            own={!!settings.boardSizes?.[material]}
            onChange={(size) => {
              const sizes = { ...settings.boardSizes };
              if (size) sizes[material] = size;
              else delete sizes[material];
              onSettings({ ...settings, boardSizes: sizes });
            }}
          />
          <BoardPriceInput
            locale={locale}
            material={material}
            usual={settings.priceBoard}
            own={settings.boardPrices?.[material]}
            onChange={(price) => {
              const prices = { ...settings.boardPrices };
              if (price === undefined) delete prices[material];
              else prices[material] = price;
              onSettings({ ...settings, boardPrices: prices });
            }}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={grainLock[material] ?? true}
              onChange={(event) => onChange({ ...grainLock, [material]: event.target.checked })}
            />
            {t(locale, 'import.keepGrain')}
          </label>
        </li>
      ))}
    </ul>
  );
}
