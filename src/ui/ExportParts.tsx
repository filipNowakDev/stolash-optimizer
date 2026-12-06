// Writes the listed elements to a file, for PRO100 unless asked otherwise.
import { useState } from 'react';
import { exportParts, PART_FORMATS, toWindows1250, type PartFormat } from '../core/exportParts';
import { KINDS } from '../design/core/finish';
import type { Part } from '../core/types';
import { t, type Locale } from '../i18n';
import { download } from './export';

interface Props {
  locale: Locale;
  /** The elements to write: those included. */
  parts: Part[];
  sources: { id: string; name: string }[];
  /** The symbol of an edge band without a name of its own, for formats that need one. */
  defaultEdgeLabel?: string;
  /** Which materials have a grain, for formats that say so. */
  grainLock?: Record<string, boolean>;
}

export function ExportParts({ locale, parts, sources, defaultEdgeLabel, grainLock }: Props) {
  const [format, setFormat] = useState<PartFormat>('pro100');
  const run = () => {
    const names = new Map(sources.map((s) => [s.id, s.name]));
    const file = exportParts(parts, format, { locale, defaultEdgeLabel, grainLock, boardKinds: KINDS.map((kind) => t(locale, `finish.kind.${kind}`)), source: (id) => names.get(id) ?? '' });
    download(
      new Blob([file.encoding === 'windows-1250' ? toWindows1250(file.text) : file.text], {
        type: `text/csv;charset=${file.encoding}`,
      }),
      file.name,
    );
  };

  return (
    <span className="flex flex-wrap items-center gap-2">
      <select
        className="input"
        aria-label={t(locale, 'export.format')}
        value={format}
        onChange={(event) => setFormat(event.target.value as PartFormat)}
      >
        {PART_FORMATS.map((id) => (
          <option key={id} value={id}>
            {t(locale, `export.format.${id}`)}
          </option>
        ))}
      </select>
      <button type="button" className="btn" disabled={parts.length === 0} onClick={run}>
        {t(locale, 'export.parts')}
      </button>
    </span>
  );
}
