// The part list written out for other programs (PRD additions). Pure.
import type { OrderRow } from './order';
import type { Edge, Part } from './types';

export const PART_FORMATS = ['pro100', 'pro100txt', 'tektonis', 'csv', 'centermebel'] as const;
export type PartFormat = (typeof PART_FORMATS)[number];

export interface PartFile {
  name: string;
  text: string;
  encoding: 'windows-1250' | 'utf-8';
}

/**
 * Strips as a part list, to order from a shop that bands to size: the banded
 * ones, and the plain ones too when asked (drawer sides, say).
 * The long edges are left and right; the first band goes on the left.
 */
export function stripParts(rows: OrderRow[], name: string, unbanded = false): Part[] {
  const band = (label: OrderRow['edgeL1']) => ({ label: label ?? null, thickness: null });
  return rows
    .filter((row) => unbanded || row.edgeL1 !== undefined)
    .map((row) => ({
      name,
      material: row.material,
      thickness: row.thickness,
      length: row.length,
      width: row.width,
      quantity: row.quantity,
      edges: {
        ...(row.edgeL1 !== undefined && { left: band(row.edgeL1) }),
        ...(row.edgeL2 !== undefined && { right: band(row.edgeL2) }),
      },
    }));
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

// Center-Mebel cutting list: board symbol, length, width, quantity, description,
// the edge symbols (left, right, top, bottom), then columns we leave empty.
const CENTERMEBEL_HEADER = [
  'Symbol arkusza', 'Dlugosc', 'Szerokosc', 'Ilosc', 'Opis',
  'Okleina bok lewy', 'Okleina bok prawy', 'Okleina bok gorny', 'Okleina bok dolny',
  'Struktura', 'Kod kreskowy 1', 'Kod kreskowy 2', 'Pogrubianie', 'Rodzaj oklejania',
  'Kolejnosc oklejania', 'Cecha', 'Info1', 'Info2', 'Info3', 'Info4', 'Info5',
  'Kolor', 'Typ powierzchni', 'Obrobka', 'Parametr1', 'Parametr2', 'Uchwyt', 'Opcje',
];

/** A band with no name of its own is in the colour of the board, unless settings name one. */
const edgeSymbol = (label: string | null, fallback: string | undefined, material: string) =>
  label ?? fallback ?? material;

/**
 * The board symbol: thickness, colour (decor) and kind of board, as "18 mm - Dąb - Płyta
 * wiórowa laminowana". A material that is not named by a kind of board, as in a list read
 * from a file, keeps its own name after the thickness. Thickness comes first, so that boards
 * of one decor in two thicknesses differ.
 */
function sheetSymbol(part: Part, kindNames: string[]): string {
  const kind = [...kindNames]
    .sort((a, b) => b.length - a.length)
    .find((k) => part.material === k || part.material.startsWith(`${k} `));
  const named = kind
    ? [part.material.slice(kind.length).trim(), kind]
    : [part.material];
  return [part.thickness === null ? '' : `${number(part.thickness)} mm`, ...named].filter(Boolean).join(kind ? ' - ' : ' ');
}

/** Parts alike in everything that is written are one row, their quantities added. */
function grouped(parts: Part[], fallback?: string): Part[] {
  const rows = new Map<string, Part>();
  for (const part of parts) {
    const key = JSON.stringify([
      part.material,
      part.thickness,
      part.length,
      part.width,
      part.name,
      EDGES.map((e) => (part.edges[e] ? edgeSymbol(part.edges[e].label, fallback, part.material) : null)),
    ]);
    const known = rows.get(key);
    rows.set(key, known ? { ...known, quantity: known.quantity + part.quantity } : part);
  }
  return [...rows.values()];
}

export function exportParts(
  parts: Part[],
  format: PartFormat,
  {
    locale = 'pl',
    source,
    defaultEdgeLabel,
    grainLock,
    kindNames = [],
  }: {
    locale?: 'pl' | 'en';
    source?: (id: string) => string;
    /** The symbol of an edge band that has no name of its own. */
    defaultEdgeLabel?: string;
    /** Whether a material has a grain to keep, by name; unknown ones have. */
    grainLock?: Record<string, boolean>;
    /** What kinds of board are called, so that a board named "kind decor" can be told apart. */
    kindNames?: string[];
  } = {},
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
  if (format === 'centermebel')
    return {
      name: 'center-mebel.csv',
      encoding: 'utf-8',
      text: lines(
        [
          CENTERMEBEL_HEADER,
          ...grouped(parts, defaultEdgeLabel).map((p) => {
            // Symbols have no spaces or semicolons to break the row.
            const row = Array<string>(CENTERMEBEL_HEADER.length).fill('');
            row[0] = sheetSymbol(p, kindNames);
            row[1] = number(p.length);
            row[2] = number(p.width);
            row[3] = String(p.quantity);
            row[4] = p.name;
            EDGES.forEach((e, i) => {
              const band = p.edges[e];
              // A symbol is needed to band at all.
              if (band) row[5 + i] = edgeSymbol(band.label, defaultEdgeLabel, p.material);
            });
            // Struktura: 1 for a board with a grain, 0 for a plain one.
            row[9] = (grainLock?.[p.material] ?? true) ? '1' : '0';
            row[12] = '0'; // Pogrubianie
            row[14] = '0'; // Kolejnosc oklejania
            return row.map(field);
          }),
        ],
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
