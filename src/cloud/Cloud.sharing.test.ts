import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newComposition } from '../design/core/composition';
import { LocalLibrary } from '../store/LibraryStore';
import { LocalStore } from '../store/LocalStore';
import { MemoryStorage } from '../store/MemoryStorage';
import { AlreadyShared, Cloud, NotSavedYet, type ShareRow } from './Cloud';
import { FakeRemote } from './fakeRemote';
import { Line } from './testkit';
import { SyncedLibrary, SyncedProjectStore } from './SyncedLibrary';

const WORKSHOP = 'w1';
const clouds: Cloud[] = [];
afterEach(async () => {
  for (const c of clouds.splice(0)) await c.signOut();
});

type Reply = { data?: unknown; error?: { code?: string; message: string } | null };

/** An approved account of workshop `w1`, a database that records what it was asked, and a server. */
function account(share: (ShareRow & { revoked_at?: string | null }) | null = null) {
  let changed: (event: string, session: unknown) => void = () => {};
  const asked: { eq: [string, unknown][]; table: string }[] = [];
  const rpc = vi.fn(async (name: string, _args?: unknown): Promise<Reply> => {
    if (name === 'create_share') return { data: 'a'.repeat(64), error: null };
    if (name === 'revoke_share') return { error: null };
    return { data: false, error: null };
  });
  const from = (table: string) => {
    const call = { table, eq: [] as [string, unknown][] };
    asked.push(call);
    const data =
      table === 'profiles' ? { status: 'approved' }
      : table === 'workshop_members' ? { workshop_id: WORKSHOP }
      : share;
    const query: Record<string, unknown> = {
      select: () => query,
      eq: (column: string, value: unknown) => (call.eq.push([column, value]), query),
      limit: () => query,
      single: async () => ({ data, error: null }),
      maybeSingle: async () => ({ data, error: null }),
    };
    return query;
  };
  const db = {
    auth: {
      onAuthStateChange: (listener: typeof changed) => void (changed = listener),
      signOut: async () => (changed('SIGNED_OUT', null), { error: null }),
    },
    from,
    rpc,
  } as unknown as SupabaseClient;

  const server = new FakeRemote();
  const line = new Line(server);
  const storage = new MemoryStorage();
  const library = new SyncedLibrary(new LocalLibrary(storage));
  const store = new SyncedProjectStore(new LocalStore(storage));
  const cloud = new Cloud({ db, library, store, storage, remote: () => line, reload: vi.fn() });
  clouds.push(cloud);
  const signIn = async () => {
    changed('SIGNED_IN', { user: { id: 'u', email: 'a@b.c' } });
    await vi.waitFor(() => expect(cloud.getState().account).toBe('approved'));
  };
  return { cloud, rpc, asked, server, line, library, signIn };
}

const composition = (id: string) => ({ ...newComposition(id), name: 'Kitchen' });

describe('Cloud: sharing a composition', () => {
  it('asks the server to share it, naming the signed-in account`s workshop', async () => {
    const a = account();
    await a.signIn();
    const token = await a.cloud.createShare('c1', null);
    expect(token).toBe('a'.repeat(64));
    expect(a.rpc).toHaveBeenCalledWith('create_share', {
      p_workshop: WORKSHOP,
      p_document: 'c1',
      p_expires: null,
    });
  });

  it('asks for the number of days it is given, from now', async () => {
    const a = account();
    await a.signIn();
    const before = Date.now();
    await a.cloud.createShare('c1', 7);
    const args = a.rpc.mock.calls.find((c) => c[0] === 'create_share')![1] as { p_expires: string };
    const days = (Date.parse(args.p_expires) - before) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
  });

  it('sends the composition to the cloud before it asks for a link to it', async () => {
    const a = account();
    await a.signIn();
    await a.library.saveCompositions({ current: 'c1', list: [composition('c1')] });
    let there = false;
    a.rpc.mockImplementation(async (name: string) => {
      there = a.server.docs.has('c1');
      return name === 'create_share' ? { data: 'b'.repeat(64), error: null } : { data: false, error: null };
    });

    await a.cloud.createShare('c1', 7);

    expect(there).toBe(true);
  });

  it('does not ask while the composition cannot be sent, and says to wait', async () => {
    const a = account();
    await a.signIn();
    await a.library.saveCompositions({ current: 'c1', list: [composition('c1')] });
    a.line.offline = true;
    await expect(a.cloud.createShare('c1', 7)).rejects.toBeInstanceOf(NotSavedYet);
    expect(a.rpc.mock.calls.some((c) => c[0] === 'create_share')).toBe(false);
  });

  it('says to wait when the server has no such composition yet', async () => {
    const a = account();
    await a.signIn();
    a.rpc.mockImplementation(async () => ({ error: { code: 'P0002', message: 'no such composition' } }));
    await expect(a.cloud.createShare('c1', 7)).rejects.toBeInstanceOf(NotSavedYet);
  });

  it('says when the composition already has a link that works', async () => {
    const a = account();
    await a.signIn();
    a.rpc.mockImplementation(async () => ({ error: { code: '23505', message: 'already' } }));
    await expect(a.cloud.createShare('c1', null)).rejects.toBeInstanceOf(AlreadyShared);
  });

  it('passes on any other error', async () => {
    const a = account();
    await a.signIn();
    a.rpc.mockImplementation(async () => ({ error: { code: '42501', message: 'not allowed' } }));
    await expect(a.cloud.createShare('c1', null)).rejects.toMatchObject({ code: '42501' });
  });

  it('cannot share before an account is signed in', async () => {
    const a = account();
    await expect(a.cloud.createShare('c1', null)).rejects.toThrow(/Not signed in/);
    expect(await a.cloud.shareOf('c1')).toBeNull();
  });

  it('cannot share once the account has signed out', async () => {
    const a = account();
    await a.signIn();
    await a.cloud.signOut();
    await expect(a.cloud.createShare('c1', null)).rejects.toThrow(/Not signed in/);
  });

  it('reads the link of this composition, in this workshop', async () => {
    const row = { id: 's1', token: 'c'.repeat(64), created_at: 'x', expires_at: null, revoked_at: null };
    const a = account(row);
    await a.signIn();
    expect(await a.cloud.shareOf('c1')).toEqual({
      id: 's1',
      token: 'c'.repeat(64),
      created_at: 'x',
      expires_at: null,
    });
    const asked = a.asked.filter((q) => q.table === 'shares').at(-1)!;
    expect(asked.eq).toContainEqual(['workshop_id', WORKSHOP]);
    expect(asked.eq).toContainEqual(['document_id', 'c1']);
  });

  it('reads no link for a composition that has none, or whose link is stopped or has expired', async () => {
    const base = { id: 's1', token: 'c'.repeat(64), created_at: 'x' };
    for (const row of [
      null,
      { ...base, expires_at: null, revoked_at: '2026-01-01T00:00:00Z' },
      { ...base, expires_at: '2020-01-01T00:00:00Z', revoked_at: null },
    ]) {
      const a = account(row);
      await a.signIn();
      expect(await a.cloud.shareOf('c1')).toBeNull();
    }
  });

  it('reads a link that has not yet expired', async () => {
    const soon = new Date(Date.now() + 86_400_000).toISOString();
    const a = account({ id: 's1', token: 'c'.repeat(64), created_at: 'x', expires_at: soon, revoked_at: null });
    await a.signIn();
    expect((await a.cloud.shareOf('c1'))?.expires_at).toBe(soon);
  });

  it('stops a link through the function made for it, and passes on a refusal', async () => {
    const a = account();
    await a.signIn();
    await a.cloud.revokeShare('s1');
    expect(a.rpc).toHaveBeenCalledWith('revoke_share', { p_id: 's1' });
    a.rpc.mockImplementation(async () => ({ error: { code: '42501', message: 'no such link' } }));
    await expect(a.cloud.revokeShare('s1')).rejects.toMatchObject({ code: '42501' });
  });
});
