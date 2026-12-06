import type { Part } from '../core/types';
import { t, type Locale, type MessageId } from '../i18n';
import { formatNumber, materialName } from './format';
import { MaterialSelect } from './MaterialSelect';
import { ExportParts } from './ExportParts';
import { describeEdges } from './tables';

interface Props {
  locale: Locale;
  parts: Part[];
  /** Indexes of the parts left out of the cut lists. */
  excluded: number[];
  onChange: (excluded: number[]) => void;
  onMaterial: (index: number, material: string) => void;
  sources: { id: string; name: string }[];
  defaultEdgeLabel?: string;
  grainLock?: Record<string, boolean>;
}

const COLUMNS: MessageId[] = [
  'column.name', 'column.material', 'column.length', 'column.width',
  'column.thickness', 'column.quantity', 'column.edges',
];

export function PartSelection({ locale, parts, sources, excluded, onChange, onMaterial, defaultEdgeLabel, grainLock }: Props) {
  const several = sources.length > 1;
  const sourceName = new Map(sources.map((s) => [s.id, s.name]));
  const out = new Set(excluded);
  const materials = [...new Set(parts.map((p) => p.material))].filter(Boolean);
  const mm = (value: number | null) => (value === null ? '' : formatNumber(locale, value));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn" onClick={() => onChange([])}>
          {t(locale, 'parts.all')}
        </button>
        <button type="button" className="btn" onClick={() => onChange(parts.map((_, i) => i))}>
          {t(locale, 'parts.none')}
        </button>
        <span className="muted">
          {t(locale, 'parts.title', { n: parts.length - out.size, total: parts.length })}
        </span>
        <span className="ml-auto">
          <ExportParts
            locale={locale}
            parts={parts.filter((_, i) => !out.has(i))}
            sources={sources}
            defaultEdgeLabel={defaultEdgeLabel}
            grainLock={grainLock}
          />
        </span>
      </div>
      <p className="muted">{t(locale, 'parts.materialHint')}</p>
      <div className="max-h-96 overflow-auto">
        <table className="data w-full">
          <thead>
            <tr>
              <th>{t(locale, 'parts.include')}</th>
              {COLUMNS.map((id) => (
                <th key={id}>{t(locale, id)}</th>
              ))}
              {several && <th>{t(locale, 'sources.source')}</th>}
            </tr>
          </thead>
          <tbody>
            {parts.map((part, i) => (
              <tr key={i} className={out.has(i) ? 'text-slate-400' : undefined}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${t(locale, 'parts.include')} ${i + 1} ${part.name}`.trim()}
                    checked={!out.has(i)}
                    onChange={(event) =>
                      onChange(
                        event.target.checked ? excluded.filter((e) => e !== i) : [...excluded, i],
                      )
                    }
                  />
                </td>
                <td>{part.name}</td>
                <td>
                  <MaterialSelect
                    locale={locale}
                    label={`${t(locale, 'column.material')} ${i + 1} ${part.name}`.trim()}
                    value={part.material}
                    materials={materials}
                    placeholder={materialName(locale, '')}
                    onCommit={(material) => onMaterial(i, material)}
                  />
                </td>
                <td>{mm(part.length)}</td>
                <td>{mm(part.width)}</td>
                <td>{mm(part.thickness)}</td>
                <td>{part.quantity}</td>
                <td>{describeEdges(locale, part)}</td>
                {several && <td className="whitespace-nowrap">{sourceName.get(part.source!)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
