import { afterEach, describe, expect, it } from 'vitest';
import { FACTORY_SETTINGS } from '../core/settings';
import { newBox, type Box } from '../design/core/box';
import { completeDefaults } from '../design/core/defaults';
import { newComposition } from '../design/core/composition';
import { LocalLibrary } from '../store/LibraryStore';
import { LocalStore } from '../store/LocalStore';
import { FakeRemote } from './fakeRemote';
import { SyncedLibrary, SyncedProjectStore } from './SyncedLibrary';
import { CloudSync } from './sync';

class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

const open: CloudSync[] = [];
afterEach(() => open.splice(0).forEach((s) => s.close()));

/** One browser: its own storage, signed in as the same user as the others. */
function browser(remote: FakeRemote, storage = new MemoryStorage()) {
  const rawLibrary = new LocalLibrary(storage);
  const rawStore = new LocalStore(storage);
  const library = new SyncedLibrary(rawLibrary);
  const store = new SyncedProjectStore(rawStore);
  let changes = 0;
  const start = () => {
    const sync = new CloudSync({
      remote,
      library: rawLibrary,
      store: rawStore,
      storage,
      userId: 'user',
      delay: 1_000_000,
      newId: (() => {
        let n = 0;
        return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
      })(),
      onChange: () => changes++,
    });
    open.push(sync);
    library.attach(sync);
    store.attach(sync);
    return sync;
  };
  return { storage, library, store, sync: start(), start, changes: () => changes };
}

const box = (id: string, name: string): Box => ({ ...newBox(id), name });

describe('CloudSync', () => {
  it('sends a saved box, and its later edits as new revisions', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);

    await a.library.save(box('b1', 'Shelf'));
    await a.sync.sync();
    expect(remote.docs.get('b1')).toMatchObject({ revision: 1, name: 'Shelf', kind: 'box' });
    expect(a.sync.state).toBe('saved');

    await a.library.save(box('b1', 'Shelf 2'));
    await a.sync.sync();
    expect(remote.docs.get('b1')).toMatchObject({ revision: 2, name: 'Shelf 2' });
  });

  it('sends nothing for a save that changed nothing', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    await a.library.save(box('b1', 'Shelf'));
    await a.sync.sync();
    const writes = remote.writes;

    await a.library.save(box('b1', 'Shelf'));
    await a.sync.sync();

    expect(remote.writes).toBe(writes);
  });

  it('brings work made on one computer to another', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const b = browser(remote);
    await a.library.save(box('b1', 'Shelf'));
    const shelf = { current: 'c1', list: [{ ...newComposition('c1'), name: 'Kitchen' }] };
    await a.library.saveCompositions(shelf);
    await a.sync.sync();

    await b.sync.sync();

    expect((await b.library.list()).map((x) => x.name)).toEqual(['Shelf']);
    expect(b.library.loadCompositions().list.map((c) => c.name)).toEqual(['Kitchen']);
    expect(b.changes()).toBe(1);
    // What was brought in is not sent back.
    const writes = remote.writes;
    await b.sync.sync();
    expect(remote.writes).toBe(writes);
  });

  it('keeps offline edits queued across a reload and sends them later', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    remote.offline = true;
    await a.library.save(box('b1', 'Offline'));
    await a.sync.sync();
    expect(a.sync.state).toBe('offline');
    expect(remote.docs.size).toBe(0);

    const reloaded = a.start(); // a new visit, same browser storage
    expect(reloaded.pending).toBe(true);
    remote.offline = false;
    await reloaded.sync();

    expect(remote.docs.get('b1')?.name).toBe('Offline');
    expect(reloaded.state).toBe('saved');
  });

  it('keeps both versions when the server moved on, the server`s under its id', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const b = browser(remote);
    await a.library.save(box('b1', 'Shelf'));
    await a.sync.sync();
    await b.sync.sync();

    await a.library.save(box('b1', 'From A'));
    await a.sync.sync();
    await b.library.save(box('b1', 'From B'));
    await b.sync.sync();

    const names = (await b.library.list()).map((x) => x.name).sort();
    expect(names).toEqual(['From A', 'From B (copy)']);
    expect(b.sync.state).toBe('conflict');
    expect(b.sync.conflicts).toEqual(['From B (copy)']);
    expect(remote.docs.get('b1')?.name).toBe('From A');
    expect([...remote.docs.values()].map((d) => d.name).sort()).toEqual(['From A', 'From B (copy)']);

    await a.sync.sync();
    expect((await a.library.list()).map((x) => x.name).sort()).toEqual(names);
  });

  it('does not make a copy when both sides hold the same thing', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const b = browser(remote);
    await a.library.save(box('b1', 'Same'));
    await b.library.save(box('b1', 'Same'));
    await a.sync.sync();
    await b.sync.sync();

    expect(remote.docs.size).toBe(1);
    expect(b.sync.state).toBe('saved');
    expect(await b.library.list()).toHaveLength(1);
  });

  it('passes on a deletion, and the other computer drops the box', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const b = browser(remote);
    await a.library.save(box('b1', 'Shelf'));
    await a.sync.sync();
    await b.sync.sync();

    await a.library.remove('b1');
    await a.sync.sync();
    expect(remote.docs.get('b1')?.deleted).toBe(true);
    await b.sync.sync();

    expect(await b.library.list()).toEqual([]);
  });

  it('lets an edit win over a deletion made elsewhere', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const b = browser(remote);
    await a.library.save(box('b1', 'Shelf'));
    await a.sync.sync();
    await b.sync.sync();

    await a.library.remove('b1');
    await a.sync.sync();
    await b.library.save(box('b1', 'Edited'));
    await b.sync.sync();

    expect(remote.docs.get('b1')).toMatchObject({ deleted: false, name: 'Edited' });
  });

  it('removes a composition from the other computer when the shelf drops it', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const b = browser(remote);
    const one = { ...newComposition('c1'), name: 'One' };
    const two = { ...newComposition('c2'), name: 'Two' };
    await a.library.saveCompositions({ current: 'c1', list: [one, two] });
    await a.sync.sync();
    await b.sync.sync();

    await a.library.saveCompositions({ current: 'c1', list: [one] });
    await a.sync.sync();
    await b.sync.sync();

    expect(b.library.loadCompositions().list.map((c) => c.id)).toEqual(['c1']);
  });

  it('leaves a document of a newer schema alone', async () => {
    const remote = new FakeRemote();
    remote.docs.set('future', {
      id: 'future',
      kind: 'box',
      name: 'From a newer app',
      schemaVersion: 2,
      data: { schemaVersion: 2 },
      revision: 4,
      deleted: false,
    });
    const a = browser(remote);

    await a.sync.sync();

    expect(await a.library.list()).toEqual([]);
    expect(remote.docs.get('future')?.revision).toBe(4);
    expect(remote.docs.get('future')?.deleted).toBe(false);
  });

  it('shares the settings, column map and defaults', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const b = browser(remote);
    await a.sync.sync();
    await b.sync.sync();

    await a.store.saveSettings({ ...FACTORY_SETTINGS, sawKerf: 5 });
    await a.library.saveDefaults({ ...completeDefaults(null), T: 16 });
    await a.sync.sync();
    await b.sync.sync();

    expect(b.store.loadSettings().sawKerf).toBe(5);
    expect(b.library.loadDefaults().T).toBe(16);
  });

  it('keeps the language on the device', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    await a.store.saveLocale('pl');
    await a.sync.sync();
    expect(remote.prefs.revision).toBe(1);
  });

  it('on the first sign-in sends what the browser already holds, when asked to', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    // Made as a guest, before there was any engine to tell.
    await a.library.local.save(box('b1', 'Guest work'));
    await a.store.local.saveSettings({ ...FACTORY_SETTINGS, sawKerf: 6 });

    expect(a.sync.adopted).toBe(false);
    await a.sync.adopt(true);
    await a.sync.sync();

    expect(remote.docs.get('b1')?.name).toBe('Guest work');
    expect(remote.prefs.settings?.sawKerf).toBe(6);
    expect(a.sync.adopted).toBe(true);
  });

  it('on the first sign-in sends nothing when declined', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    await a.library.local.save(box('b1', 'Guest work'));

    await a.sync.adopt(false);
    await a.sync.sync();

    expect(remote.docs.size).toBe(0);
    expect(await a.library.list()).toHaveLength(1);
  });

  it('sends what a backup file adds', async () => {
    const remote = new FakeRemote();
    const a = browser(remote);
    const donor = new LocalLibrary(new MemoryStorage());
    await donor.save(box('b9', 'From file'));

    await a.library.restoreBackup(await donor.backup());
    await a.sync.sync();

    expect(remote.docs.get('b9')?.name).toBe('From file');
  });
});
