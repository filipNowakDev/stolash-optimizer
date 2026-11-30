// Helpers for tests of the sync layer: a browser with its own storage and engine.
import { LocalLibrary } from '../store/LibraryStore';
import { LocalStore } from '../store/LocalStore';
import type { Remote } from './remote';
import { SyncedLibrary, SyncedProjectStore } from './SyncedLibrary';
import { CloudSync } from './sync';

export class MemoryStorage implements Storage {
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
let copies = 0;

/** Stops the timers of every engine started since the last call. */
export const closeAll = () => open.splice(0).forEach((s) => s.close());

/** One browser: its own storage, signed in as the same user as the others. */
export function browser(remote: Remote, storage = new MemoryStorage(), userId = 'user') {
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
      userId,
      delay: 1_000_000,
      // Unique across browsers and reloads, as random ids are.
      newId: () => `00000000-0000-4000-8000-${String(++copies).padStart(12, '0')}`,
      onChange: () => changes++,
    });
    open.push(sync);
    library.attach(sync);
    store.attach(sync);
    return sync;
  };
  return { storage, library, store, sync: start(), start, changes: () => changes };
}

/** A fake server as one browser sees it, which can lose its network on its own. */
export class Line implements Remote {
  offline = false;
  constructor(private readonly server: Remote) {}
  private through<T>(call: () => Promise<T>): Promise<T> {
    return this.offline ? Promise.reject(new Error('offline')) : call();
  }
  stamps = () => this.through(() => this.server.stamps());
  fetch = (ids: string[]) => this.through(() => this.server.fetch(ids));
  insert = (doc: Parameters<Remote['insert']>[0]) => this.through(() => this.server.insert(doc));
  update = (doc: Parameters<Remote['update']>[0], base: number) =>
    this.through(() => this.server.update(doc, base));
  remove = (id: string, base: number) => this.through(() => this.server.remove(id, base));
  preferences = () => this.through(() => this.server.preferences());
  savePreferences = (patch: Parameters<Remote['savePreferences']>[0], base: number) =>
    this.through(() => this.server.savePreferences(patch, base));
}
