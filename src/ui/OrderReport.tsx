// The whole order in words, board type by board type.
import { useState } from 'react';
import type { BoardType } from '../core/boardTypes';
import type { Settings } from '../core/types';
import { t, type Locale } from '../i18n';
import { edgeName, formatNumber, materialName } from './format';
import { describeEdges } from './tables';

export const typeName = (locale: Locale, type: Pick<BoardType, 'material' | 'thickness'>) =>
  [
    materialName(locale, type.material),
    type.thickness === null ? '' : `${formatNumber(locale, type.thickness, 1)} mm`,
  ]
    .filter(Boolean)
    .join(' · ');

interface Section {
  title: string;
  lines: string[];
}

export function reportSections(
  locale: Locale,
  settings: Settings,
  types: BoardType[],
  selfCut: string[],
): Section[] {
  const mm = (value: number) => formatNumber(locale, value, 1);
  const size = `${mm(settings.maxLength)} × ${mm(settings.maxWidth)}`;
  const count = (line: string, n: number) => `${line}: ${t(locale, 'report.count', { n })}`;

  return types.map((type) => {
    const boards = type.boards.length;
    const lines: string[] = [];
    if (selfCut.includes(type.key)) {
      // Bought whole: nothing for the wholesaler to cut or band.
      if (boards > 0) lines.push(count(t(locale, 'report.wholeBoards', { size }), boards));
      if (type.strips.some(({ strip }) => strip.edgeL1 !== undefined) || type.whole.length > 0)
        lines.push(t(locale, 'report.bandSelf'));
    } else {
      for (const row of type.rows) {
        const banded = row.edgeL2 !== undefined ? 2 : row.edgeL1 !== undefined ? 1 : 0;
        const products = [...new Set([row.edgeL1, row.edgeL2])]
          .filter((label) => label !== undefined)
          .map((label) => edgeName(locale, settings, label));
        const banding = `${t(locale, `report.banded${banded}`)}${products.length ? ` (${products.join(', ')})` : ''}`;
        const marks = row.flags.map((flag) => t(locale, `flag.${flag}`));
        lines.push(
          count(
            [t(locale, 'report.strip', { width: mm(row.width), length: mm(row.length) }), banding, ...marks].join(
              ', ',
            ),
            row.quantity,
          ),
        );
      }
      for (const { part } of type.whole) {
        const edges = describeEdges(locale, part);
        lines.push(
          count(
            [
              `${t(locale, 'report.element', { length: mm(part.length), width: mm(part.width) })}${part.name ? ` (${part.name})` : ''}`,
              edges ? `${t(locale, 'report.edges')} ${edges}` : t(locale, 'report.banded0'),
            ].join(', '),
            part.quantity,
          ),
        );
      }
    }
    // Ends and the like, banded once the pieces are cut.
    const later = new Map<string, number>();
    for (const piece of type.strips.flatMap(({ strip }) => strip.pieces)) {
      if (!piece.after) continue;
      const edges = (Object.keys(piece.after) as (keyof typeof piece.after)[])
        .map((edge) => t(locale, `edge.${edge}`))
        .join(', ');
      const line = `${t(locale, 'who.after')}: ${piece.name} ${mm(piece.length)} × ${mm(piece.width)}, ${edges}`;
      later.set(line, (later.get(line) ?? 0) + 1);
    }
    for (const [line, n] of later) lines.push(count(line, n));
    for (const { part, reason } of type.uncovered)
      lines.push(
        count(
          `${t(locale, 'who.uncovered')}: ${part.name} ${mm(part.length)} × ${mm(part.width)}, ${t(locale, `reason.${reason}`)}`,
          part.quantity,
        ),
      );
    return {
      title: `${typeName(locale, type)} (${t(locale, 'report.boards', { n: boards })})`,
      lines,
    };
  });
}

export const reportText = (sections: Section[]) =>
  sections.map((s) => [`${s.title}:`, ...s.lines.map((line) => `  - ${line}`)].join('\n')).join('\n\n');

export function OrderReport({
  locale,
  sections,
  copyable,
}: {
  locale: Locale;
  sections: Section[];
  /** On screen, with a button to take the text away. */
  copyable?: boolean;
}) {
  const [copy, setCopy] = useState<'copy' | 'copied' | 'copyFailed'>('copy');
  return (
    <div className="flex flex-col items-start gap-3 py-2">
      {copyable && (
        <button
          type="button"
          className="btn"
          onClick={() =>
            navigator.clipboard.writeText(reportText(sections)).then(
              () => setCopy('copied'),
              () => setCopy('copyFailed'),
            )
          }
        >
          {t(locale, `action.${copy}`)}
        </button>
      )}
      {sections.map((section) => (
        <section key={section.title} className="break-inside-avoid" aria-label={section.title}>
          <h3 className="font-semibold">{section.title}</h3>
          <ul className="list-disc pl-5 text-sm">
            {section.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
