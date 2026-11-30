import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { SupabaseRemote } from './SupabaseRemote';

/** Records the calls of a query and answers every one with `result`. */
function database(result: { data?: unknown; error?: { code: string } | null }) {
  const calls: unknown[][] = [];
  const query: Record<string, unknown> = {};
  const chain = new Proxy(query, {
    get: (_, name: string) => {
      if (name === 'then') return (resolve: (v: unknown) => void) => resolve({ error: null, ...result });
      return (...args: unknown[]) => {
        calls.push([name, ...args]);
        return chain;
      };
    },
  });
  return { calls, db: { from: (table: string) => (calls.push(['from', table]), chain) } as unknown as SupabaseClient };
}

const doc = { id: 'd1', kind: 'box' as const, name: 'Shelf', schemaVersion: 1, data: { a: 1 } };

describe('SupabaseRemote', () => {
  it('changes a document only at the revision it was based on', async () => {
    const { db, calls } = database({ data: [{ revision: 4 }] });

    const written = await new SupabaseRemote(db, 'w1').update(doc, 3);

    expect(written).toEqual({ ok: true, revision: 4 });
    expect(calls).toContainEqual(['eq', 'workshop_id', 'w1']);
    expect(calls).toContainEqual(['eq', 'id', 'd1']);
    expect(calls).toContainEqual(['eq', 'revision', 3]);
    // Writing brings a deleted document back.
    expect(calls).toContainEqual([
      'update',
      { name: 'Shelf', schema_version: 1, data: { a: 1 }, deleted_at: null },
    ]);
  });

  it('reports a write that matched no row as refused', async () => {
    const { db } = database({ data: [] });
    expect(await new SupabaseRemote(db, 'w1').update(doc, 3)).toEqual({ ok: false });
    expect(await new SupabaseRemote(db, 'w1').remove('d1', 3)).toEqual({ ok: false });
  });

  it('marks a document deleted rather than deleting the row', async () => {
    const { db, calls } = database({ data: [{ revision: 5 }] });
    await new SupabaseRemote(db, 'w1').remove('d1', 4);
    expect(calls.some((c) => c[0] === 'delete')).toBe(false);
    expect(calls.find((c) => c[0] === 'update')?.[1]).toMatchObject({ deleted_at: expect.any(String) });
  });

  it('reports a taken id as refused, and any other error as an error', async () => {
    const taken = database({ error: { code: '23505' } });
    expect(await new SupabaseRemote(taken.db, 'w1').insert(doc)).toEqual({ ok: false });
    const denied = database({ error: { code: '42501' } });
    await expect(new SupabaseRemote(denied.db, 'w1').insert(doc)).rejects.toMatchObject({
      code: '42501',
    });
  });

  it('reads only the workshop`s boxes and compositions', async () => {
    const { db, calls } = database({
      data: [{ id: 'd1', kind: 'box', revision: 2, schema_version: 1, deleted_at: null }],
    });
    const stamps = await new SupabaseRemote(db, 'w1').stamps();
    expect(stamps).toEqual([
      { id: 'd1', kind: 'box', revision: 2, schemaVersion: 1, deleted: false },
    ]);
    expect(calls).toContainEqual(['eq', 'workshop_id', 'w1']);
    expect(calls).toContainEqual(['in', 'kind', ['box', 'composition']]);
  });

  it('saves preferences at the revision read', async () => {
    const { db, calls } = database({ data: [{ revision: 2 }] });
    const written = await new SupabaseRemote(db, 'w1').savePreferences(
      { settings: null, columnMap: null, defaults: null },
      1,
    );
    expect(written).toEqual({ ok: true, revision: 2 });
    expect(calls).toContainEqual(['eq', 'revision', 1]);
  });
});
