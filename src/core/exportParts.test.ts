// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exportParts, PART_FORMATS, stripParts, toWindows1250 } from './exportParts';
import { decodeFile, parseRows, proposeMap, readTable } from './parse';
import type { Part } from './types';

const edge = { label: null, thickness: null };
const parts: Part[] = [
  { name: 'Bok – łóżko', material: 'Dąb "złoty"', thickness: 18, length: 700, width: 260.5, quantity: 2, edges: { left: edge } },
  { name: 'Front', material: 'Dąb "złoty"', thickness: 18, length: 713, width: 210, quantity: 1, edges: { left: edge, right: edge, top: edge, bottom: edge } },
  { name: 'Plecy', material: 'HDF', thickness: 3, length: 720, width: 600, quantity: 1, edges: {} },
];

const read = (bytes: Uint8Array) => {
  const { text, encoding } = decodeFile(new Uint8Array(bytes).buffer);
  const table = readTable(text);
  const proposal = proposeMap(table, null);
  return { encoding, proposal, ...parseRows(table, proposal.map) };
};
const bytes = (file: { text: string; encoding: string }) =>
  file.encoding === 'windows-1250' ? toWindows1250(file.text) : new TextEncoder().encode(file.text);

describe('the exported part list', () => {
  it('writes the PRO100 sample back byte for byte', () => {
    const sample = readFileSync(new URL('./testdata/lista-formatek.csv', import.meta.url));
    const file = exportParts(read(sample).parts, 'pro100');
    expect(Buffer.from(toWindows1250(file.text)).equals(sample)).toBe(true);
  });

  // Center-Mebel is written only, not read back.
  it.each(PART_FORMATS.filter((f) => f !== 'centermebel'))('is read again as it was, from %s', (format) => {
    const result = read(bytes(exportParts(parts, format)));
    expect(result.skipped).toEqual([]);
    expect(result.parts.map((p) => [p.length, p.width, p.thickness, p.quantity, p.material])).toEqual(
      parts.map((p) => [p.length, p.width, p.thickness, p.quantity, p.material]),
    );
    expect(result.parts.map((p) => Object.keys(p.edges))).toEqual(parts.map((p) => Object.keys(p.edges)));
    expect(result.parts[0]!.name).toContain('Bok – łóżko');
  });

  it('writes the Center-Mebel list', () => {
    const file = exportParts(
      [{ name: 'boczek', material: 'FD10_TARANTA_18_CL', thickness: 18, length: 2340, width: 200, quantity: 2,
         edges: { left: { label: 'FD10_TARANTA_231_CL', thickness: null } } }],
      'centermebel',
    );
    const [header, row] = file.text.split('\r\n');
    expect(header).toBe('Symbol arkusza;Dlugosc;Szerokosc;Ilosc;Opis;Okleina bok lewy;Okleina bok prawy;Okleina bok gorny;Okleina bok dolny;Struktura;Kod kreskowy 1;Kod kreskowy 2;Pogrubianie;Rodzaj oklejania;Kolejnosc oklejania;Cecha;Info1;Info2;Info3;Info4;Info5;Kolor;Typ powierzchni;Obrobka;Parametr1;Parametr2;Uchwyt;Opcje');
    expect(row).toBe('18 mm FD10_TARANTA_18_CL;2340;200;2;boczek;FD10_TARANTA_231_CL;;;;1;;;0;;0;;;;;;;;;;;;;');
    expect(file.encoding).toBe('utf-8');
    expect(file.text.charCodeAt(0)).not.toBe(0xfeff);
  });

  it('names the sheet by thickness, colour and kind of board', () => {
    const board = (material: string, thickness: number | null) =>
      ({ name: 'a', material, thickness, length: 500, width: 300, quantity: 1, edges: {} });
    const rows = exportParts(
      [board('Płyta wiórowa laminowana Dąb Sonoma', 18), board('MDF fornirowany Dąb', 19), board('MDF Biały', 18), board('HDF', 3), board('Płyta wiórowa laminowana', null)],
      'centermebel',
      { kindNames: ['Płyta wiórowa laminowana', 'MDF', 'MDF fornirowany'] },
    ).text.trim().split('\r\n').slice(1);
    expect(rows.map((r) => r.split(';')[0])).toEqual([
      '18 mm - Dąb Sonoma - Płyta wiórowa laminowana',
      '19 mm - Dąb - MDF fornirowany',
      '18 mm - Biały - MDF',
      '3 mm HDF',
      'Płyta wiórowa laminowana',
    ]);
  });

  it('says in Struktura whether the board has a grain', () => {
    const plain = { name: 'boczek', material: 'W960_ST7_18_EG_PLYTA', thickness: 18, length: 2340, width: 200, quantity: 2,
      edges: { left: { label: 'W960_ST7_2308_EG', thickness: null } } };
    const row = (grainLock?: Record<string, boolean>) =>
      exportParts([plain], 'centermebel', { grainLock }).text.split('\r\n')[1];
    expect(row({ W960_ST7_18_EG_PLYTA: false })).toBe('18 mm W960_ST7_18_EG_PLYTA;2340;200;2;boczek;W960_ST7_2308_EG;;;;0;;;0;;0;;;;;;;;;;;;;');
    expect(row({ W960_ST7_18_EG_PLYTA: true })!.split(';')[9]).toBe('1');
    expect(row()!.split(';')[9]).toBe('1');
  });

  it('bands in the colour of the board unless a default is set', () => {
    const part = { name: 'półka', material: 'W960_ST7_18_EG_PLYTA', thickness: 18, length: 500, width: 300, quantity: 1, edges: { top: edge } };
    const cell = (options = {}) =>
      exportParts([part], 'centermebel', options).text.split('\r\n')[1]!.split(';')[7];
    expect(cell()).toBe('W960_ST7_18_EG_PLYTA');
    expect(cell({ defaultEdgeLabel: 'ABS_BIAL' })).toBe('ABS_BIAL');
  });

  it('keeps two thicknesses of one board apart, and leaves out an unknown one', () => {
    const part = { name: 'a', material: 'Dąb', thickness: 18, length: 500, width: 300, quantity: 1, edges: {} };
    const rows = exportParts(
      [part, { ...part, thickness: 16 }, { ...part, thickness: null }],
      'centermebel',
    ).text.trim().split('\r\n').slice(1);
    expect(rows.map((r) => r.split(';')[0])).toEqual(['18 mm Dąb', '16 mm Dąb', 'Dąb']);
  });

  it('writes parts that are alike as one Center-Mebel row', () => {
    const part = { name: 'półka', material: 'Dąb', thickness: 18, length: 500, width: 300, quantity: 2, edges: { top: edge } };
    const rows = exportParts(
      [part, { ...part, quantity: 3 }, { ...part, length: 501 }, { ...part, edges: {} }],
      'centermebel',
    ).text.trim().split('\r\n').slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]!.split(';').slice(0, 5)).toEqual(['18 mm Dąb', '500', '300', '5', 'półka']);
  });

  it('is recognised for what it is', () => {
    expect(read(bytes(exportParts(parts, 'pro100'))).proposal.formatek).toBe(true);
    expect(read(bytes(exportParts(parts, 'tektonis'))).proposal.tektonis).toBe(true);
  });
});

describe('strips as a part list', () => {
  const row = { quantity: 3, length: 2800, width: 64, thickness: 18, material: 'Dąb', flags: [] };
  it('keeps the banded strips only, the first band on the left', () => {
    const list = stripParts(
      [
        { ...row, edgeL1: 'ABS 1', edgeL2: undefined },
        { ...row, edgeL1: null, edgeL2: 'ABS 2' },
        { ...row, edgeL1: undefined, edgeL2: undefined },
      ],
      'Pas',
    );
    expect(list.map((p) => Object.keys(p.edges))).toEqual([['left'], ['left', 'right']]);
    const file = exportParts(list, 'centermebel', { defaultEdgeLabel: 'ABS 0,8' });
    expect(file.text.split('\r\n')[1]).toContain('18 mm Dąb;2800;64;3;Pas;ABS 1;;');
    expect(file.text.split('\r\n')[2]).toContain(';ABS 0,8;ABS 2;');
  });

  it('lists the plain strips too when asked', () => {
    const plain = { ...row, edgeL1: undefined, edgeL2: undefined };
    expect(stripParts([plain], 'Pas')).toEqual([]);
    const [part] = stripParts([plain], 'Pas', true);
    expect(part!.edges).toEqual({});
    const line = exportParts([part!], 'centermebel').text.split('\r\n')[1]!;
    expect(line).toContain('18 mm Dąb;2800;64;3;Pas;;;;;');
  });
});
