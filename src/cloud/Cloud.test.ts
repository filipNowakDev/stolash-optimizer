import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { newBox } from '../design/core/box';
import { LocalLibrary } from '../store/LibraryStore';
import { LocalStore } from '../store/LocalStore';
import { Cloud } from './Cloud';
import { FakeRemote } from './fakeRemote';
import { SyncedLibrary, SyncedProjectStore } from './SyncedLibrary';
import { MemoryStorage } from './testkit';

const box = (id: string, name: string) => ({ ...newBox(id), name });
const names = async (library: SyncedLibrary) => (await library.list()).map((b) => b.name);

const clouds: Cloud[] = [];
afterEach(async () => {
  for (const c of clouds.splice(0)) await c.signOut();
});

/** One visit of a browser, with an approved account to sign in to. */
function visit(remote: FakeRemote, storage = new MemoryStorage()) {
  let changed: (event: string, session: unknown) => void = () => {};
  const row = (data: unknown) => {
    const query = {
      select: () => query,
      eq: () => query,
      limit: () => query,
      single: async () => ({ data, error: null }),
      maybeSingle: async () => ({ data, error: null }),
    };
    return query;
  };
  const signOut = vi.fn(async () => {
    changed('SIGNED_OUT', null);
    return { error: null };
  });
  const db = {
    auth: {
      onAuthStateChange: (listener: typeof changed) => void (changed = listener),
      signOut,
    },
    from: (table: string) =>
      row(table === 'profiles' ? { status: 'approved' } : { workshop_id: 'w' }),
    rpc: async () => ({ data: false }),
  } as unknown as SupabaseClient;
  const library = new SyncedLibrary(new LocalLibrary(storage));
  const store = new SyncedProjectStore(new LocalStore(storage));
  store.loadSettings(); // as the app does on opening
  const reload = vi.fn();
  const cloud = new Cloud({ db, library, store, storage, remote: () => remote, reload });
  const askUpload = vi.fn(() => true);
  const askLose = vi.fn(() => false);
  cloud.askUpload = askUpload;
  cloud.askLose = askLose;
  clouds.push(cloud);
  const signIn = async () => {
    changed('SIGNED_IN', { user: { id: 'u', email: 'a@b.c' } });
    await vi.waitFor(() =>
      expect(reload.mock.calls.length > 0 || cloud.getState().account === 'approved').toBe(true),
    );
  };
  return { storage, library, store, cloud, reload, askUpload, askLose, signOut, signIn };
}

describe('Cloud', () => {
  it('does not ask a browser with no work to upload anything', async () => {
    const a = visit(new FakeRemote());
    await a.signIn();
    expect(a.askUpload).not.toHaveBeenCalled();
    expect(a.reload).not.toHaveBeenCalled();
  });

  it('removes the account`s work from the browser at sign-out', async () => {
    const remote = new FakeRemote();
    const a = visit(remote);
    await a.signIn();
    await a.library.save(box('b1', 'Mine'));

    await a.cloud.signOut();

    expect(remote.docs.get('b1')?.name).toBe('Mine');
    expect(await names(a.library)).toEqual([]);
    expect(a.askLose).not.toHaveBeenCalled();
    expect(a.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(a.reload).toHaveBeenCalled();
  });

  it('brings the work back at the next sign-in', async () => {
    const remote = new FakeRemote();
    const a = visit(remote);
    await a.signIn();
    await a.library.save(box('b1', 'Mine'));
    await a.cloud.signOut();

    const again = visit(remote, a.storage);
    await again.signIn();

    await vi.waitFor(async () => expect(await names(again.library)).toEqual(['Mine']));
    expect(again.askUpload).not.toHaveBeenCalled();
  });

  it('stays signed in, keeping the work, when it cannot be sent and the user says so', async () => {
    const remote = new FakeRemote();
    const a = visit(remote);
    await a.signIn();
    remote.offline = true;
    await a.library.save(box('b1', 'Unsent'));

    await a.cloud.signOut();

    expect(a.askLose).toHaveBeenCalled();
    expect(a.signOut).not.toHaveBeenCalled();
    expect(await names(a.library)).toEqual(['Unsent']);
    a.askLose.mockReturnValue(true); // for the cleanup
  });

  it('keeps a guest`s work apart when it is not to be uploaded, and brings it back', async () => {
    const remote = new FakeRemote();
    const a = visit(remote);
    await a.library.save(box('g1', 'Guest'));
    a.askUpload.mockReturnValue(false);
    await a.signIn();
    expect(a.reload).toHaveBeenCalled();
    expect(await names(a.library)).toEqual([]);

    const reloaded = visit(remote, a.storage);
    await reloaded.signIn();
    expect(reloaded.askUpload).not.toHaveBeenCalled();
    await reloaded.cloud.signOut();

    expect(await names(reloaded.library)).toEqual(['Guest']);
    expect(remote.docs.size).toBe(0);
  });

  it('uploads a guest`s work when asked to', async () => {
    const remote = new FakeRemote();
    const a = visit(remote);
    await a.library.save(box('g1', 'Guest'));
    await a.signIn();
    expect(a.askUpload).toHaveBeenCalled();
    await vi.waitFor(() => expect(remote.docs.get('g1')?.name).toBe('Guest'));
  });
});
