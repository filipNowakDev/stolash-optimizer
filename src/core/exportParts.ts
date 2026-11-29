// The part list written out for other programs (PRD additions). Pure.
import type { Edge, Part } from './types';

export const PART_FORMATS = ['pro100', 'pro100txt', 'tektonis', 'csv'] as const;
export type PartFormat = (typeof PART_FORMATS)[number];

export interface PartFile {
  name: string;
  text: string;
  encoding: 'windows-1250' | 'utf-8';
}

/** A comma for decimals, as the programs reading these files write them in Polish. */
const number = (value: number | null) =>
  value === null ? '' : String(Math.round(value * 100) / 100).replace('.', ',');

const clean = (value: string) => value.replace(/[\t\r\n]+/g, ' ');
const quoted = (value: string) => `"${clean(value).replace(/"/g, '""')}"`;
/** Quoted only where the delimiter or a quote would otherwise break the row. */
const field = (value: string) => (/[;"\r\n]/.test(value) ? quoted(value) : value);

const lines = (rows: string[][], join: string) => rows.map((r) => r.join(join)).join('\r\n') + '\r\n';

// PRO100 marks one banded edge of a dimension with a dash, both with "=", none
// with three spaces.
const mark = (part: Part, a: Edge, b: Edge) => {
  const count = Number(!!part.edges[a]) + Number(!!part.edges[b]);
  return ['   ', '—', '='][count]!;
};

/** The PRO100 "lista formatek": no header, eight columns. */
const formatek = (part: Part) => [
  part.name,
  number(part.length),
  mark(part, 'left', 'right'),
  number(part.width),
  mark(part, 'top', 'bottom'),
  number(part.thickness),
  String(part.quantity),
  part.material,
];

const TEKTONIS_HEADER = [
  'Kod',
  'Mebel',
  'Płyta',
  'Element',
  'Długość mm (słoje)',
  'Szerokość mm',
  'Grubość mm',
  'Ilość',
  'Obrzeże przód',
  'Obrzeże tył',
  'Obrzeże lewy koniec',
  'Obrzeże prawy koniec',
];

const CSV_HEADER = {
  pl: ['Nazwa', 'Materiał', 'Długość', 'Szerokość', 'Grubość', 'Ilość', 'Lewa', 'Prawa', 'Góra', 'Dół', 'Źródło'],
  en: ['Name', 'Material', 'Length', 'Width', 'Thickness', 'Quantity', 'Left', 'Right', 'Top', 'Bottom', 'Source'],
};

const EDGES: Edge[] = ['left', 'right', 'top', 'bottom'];

export function exportParts(
  parts: Part[],
  format: PartFormat,
  { locale = 'pl', source }: { locale?: 'pl' | 'en'; source?: (id: string) => string } = {},
): PartFile {
  const from = (part: Part) => (part.source && source ? source(part.source) : '');

  if (format === 'pro100')
    return {
      name: 'lista-formatek.csv',
      encoding: 'windows-1250',
      text: lines(
        parts.map((p) => formatek(p).map(quoted)),
        ';',
      ),
    };
  if (format === 'pro100txt')
    return {
      name: 'lista-formatek.txt',
      encoding: 'windows-1250',
      text: lines(
        parts.map((p) => formatek(p).map(clean)),
        '\t',
      ),
    };
  if (format === 'tektonis')
    return {
      name: 'formatki.csv',
      encoding: 'utf-8',
      text:
        '﻿' +
        lines(
          [
            TEKTONIS_HEADER,
            ...parts.map((p, i) =>
              [
                `F${i + 1}`,
                from(p),
                p.material,
                p.name,
                number(p.length),
                number(p.width),
                number(p.thickness),
                String(p.quantity),
                ...EDGES.map((e) => (p.edges[e] ? '1' : '0')),
              ].map(field),
            ),
          ],
          ';',
        ),
    };

  const yes = locale === 'pl' ? 'tak' : 'yes';
  return {
    name: 'formatki.csv',
    encoding: 'utf-8',
    text:
      '﻿' +
      lines(
        [
          CSV_HEADER[locale],
          ...parts.map((p) =>
            [
              p.name,
              p.material,
              number(p.length),
              number(p.width),
              number(p.thickness),
              String(p.quantity),
              // A banding with a name of its own keeps it.
              ...EDGES.map((e) => (p.edges[e] ? (p.edges[e].label ?? yes) : '')),
              from(p),
            ].map(field),
          ),
        ],
        ';',
      ),
  };
}

/** Bytes in the code page PRO100 uses. A character it lacks becomes "?". */
export function toWindows1250(text: string): Uint8Array<ArrayBuffer> {
  const high = new TextDecoder('windows-1250').decode(Uint8Array.from({ length: 128 }, (_, i) => 128 + i));
  const codes = new Map([...high].map((char, i) => [char, 128 + i]));
  return Uint8Array.from([...text], (char) => {
    const code = char.charCodeAt(0);
    return code < 128 ? code : (codes.get(char) ?? 63);
  });
}
