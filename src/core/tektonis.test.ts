import { describe, expect, it } from 'vitest';
import { parseRows, proposeMap, readTable } from './parse';

const HEADER =
  'Kod;Mebel;Płyta;Element;Długość mm (słoje);Szerokość mm;Grubość mm;Ilość;Obrzeże przód;Obrzeże tył;Obrzeże lewy koniec;Obrzeże prawy koniec';

const load = (...rows: string[]) => {
  const table = readTable(`\uFEFF${HEADER}\n${rows.join('\n')}\n`);
  const proposal = proposeMap(table, null);
  return { ...proposal, ...parseRows(table, proposal.map) };
};

describe('the Tektonis part list', () => {
  it('is recognised and read with code and furniture before the name', () => {
    const { tektonis, parts, skipped } = load('F1;Regal;Dab 18;Bok lewy;2000;300;18;2;1;0;0;0');
    expect(tektonis).toBe(true);
    expect(skipped).toEqual([]);
    expect(parts).toEqual([
      {
        name: 'F1 Regal – Bok lewy',
        material: 'Dab 18',
        thickness: 18,
        length: 2000,
        width: 300,
        quantity: 2,
        edges: { left: { label: null, thickness: null } },
      },
    ]);
  });

  it('takes 1 as a banded edge of default thickness, ends included', () => {
    const [part] = load('F2;Regal;Dab 18;Drzwi;700;260,5;18;1;1;1;1;1').parts;
    expect(part!.width).toBe(260.5);
    expect(Object.keys(part!.edges)).toEqual(['left', 'right', 'top', 'bottom']);
    expect(Object.values(part!.edges).every((e) => e.thickness === null)).toBe(true);
  });

  it('does not guess what another edge value means', () => {
    const { parts, skipped } = load('F3;Regal;Dab 18;Polka;500;300;18;1;2;0;0;0');
    expect(parts).toEqual([]);
    expect(skipped.map((s) => s.reason)).toEqual(['unknownEdge']);
  });
});
