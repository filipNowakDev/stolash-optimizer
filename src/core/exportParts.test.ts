// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { exportParts, PART_FORMATS, toWindows1250 } from './exportParts';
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

  it.each(PART_FORMATS)('is read again as it was, from %s', (format) => {
    const result = read(bytes(exportParts(parts, format)));
    expect(result.skipped).toEqual([]);
    expect(result.parts.map((p) => [p.length, p.width, p.thickness, p.quantity, p.material])).toEqual(
      parts.map((p) => [p.length, p.width, p.thickness, p.quantity, p.material]),
    );
    expect(result.parts.map((p) => Object.keys(p.edges))).toEqual(parts.map((p) => Object.keys(p.edges)));
    expect(result.parts[0]!.name).toContain('Bok – łóżko');
  });

  it('is recognised for what it is', () => {
    expect(read(bytes(exportParts(parts, 'pro100'))).proposal.formatek).toBe(true);
    expect(read(bytes(exportParts(parts, 'tektonis'))).proposal.tektonis).toBe(true);
  });
});
