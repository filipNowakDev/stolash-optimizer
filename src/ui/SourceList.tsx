// What the job was loaded from, and the way to take a part of it out again.
import { t, type Locale } from '../i18n';
import type { Part } from '../core/types';
import type { Source } from './session';

interface Props {
  locale: Locale;
  sources: Source[];
  parts: Part[];
  /** Sources just added, to be picked out. */
  fresh: string[];
  onRemove: (id: string) => void;
  onClear: () => void;
  /** Nothing can be loaded beside what is here, so there is no more to ask for. */
  closed?: boolean;
}

export function SourceList({ locale, sources, parts, fresh, onRemove, onClear, closed }: Props) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="badge">{t(locale, 'import.loaded', { n: parts.length })}</span>
        {!closed && <span className="muted">{t(locale, 'sources.hint')}</span>}
        {sources.length > 1 && (
          <button type="button" className="btn ml-auto" onClick={onClear}>
            {t(locale, 'sources.clear')}
          </button>
        )}
      </p>
      <ul aria-label={t(locale, 'sources.title')} className="divide-y divide-slate-100">
        {sources.map((source) => (
          <li
            key={source.id}
            className={`flex flex-wrap items-center gap-2 py-1 transition-colors duration-700 ${
              fresh.includes(source.id) ? 'rounded bg-indigo-100 px-2' : ''
            }`}
          >
            <span className="font-medium">{source.name}</span>
            <span className="muted">
              {t(locale, 'sources.rows', { n: parts.filter((p) => p.source === source.id).length })}
            </span>
            {source.draft?.formatek && <span className="badge">{t(locale, 'import.profile')}</span>}
            {source.draft?.tektonis && (
              <span className="badge">{t(locale, 'import.tektonis')}</span>
            )}
            {source.draft?.encoding && <span className="muted">{source.draft.encoding}</span>}
            {source.skipped.length > 0 && (
              <span className="text-amber-700">
                {t(locale, 'results.skipped', { n: source.skipped.length })}
              </span>
            )}
            <button
              type="button"
              className="btn ml-auto py-0.5"
              aria-label={t(locale, 'sources.remove', { name: source.name })}
              onClick={() => onRemove(source.id)}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
