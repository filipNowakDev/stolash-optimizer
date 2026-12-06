// What can be done with the ticked designs together.
import { t, type Locale } from '../../i18n';
import { ExportParts } from '../../ui/ExportParts';
import type { Batch } from './batch';

interface Props {
  locale: Locale;
  /** The ticked designs. */
  batches: Batch[];
  onMakeCutLists: (batches: Batch[]) => void;
}

export function BatchActions({ locale, batches, onMakeCutLists }: Props) {
  const broken = batches.filter((b) => !b.valid);
  // Formats with no column for where a part came from get it in the name.
  const parts = batches.flatMap((batch) =>
    batch.parts.map((part) => ({
      ...part,
      source: batch.id,
      name:
        batches.length > 1 && batch.id.startsWith('composition:')
          ? `${batch.name.slice(batch.name.indexOf(': ') + 2)} – ${part.name}`
          : part.name,
    })),
  );
  return (
    <div className="flex flex-col gap-2 border-t border-slate-200 pt-3">
      <span className="muted">{t(locale, 'batch.ticked', { n: batches.length })}</span>
      {broken.length > 0 && (
        <p role="alert" className="text-sm text-red-700">
          {t(locale, 'batch.invalid')} {broken.map((b) => b.name).join(', ')}
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary"
        disabled={broken.length > 0 || parts.length === 0}
        onClick={() => onMakeCutLists(batches)}
      >
        {t(locale, 'batch.cutLists')}
      </button>
      <ExportParts
        locale={locale}
        parts={broken.length > 0 ? [] : parts}
        sources={batches.map((b) => ({ id: b.id, name: b.name }))}
        grainLock={Object.assign({}, ...batches.map((b) => b.grainLock))}
      />
    </div>
  );
}
