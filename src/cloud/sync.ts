// The sync layer of docs/PRD-cloud.md section 7. The views keep reading and writing
// the local store; this runs behind it and keeps the cloud copy in step.
//
// - A change is written locally at once, queued, and sent about two seconds after
//   the last one. The queue is kept in the browser, so it survives a reload.
// - An update names the revision it was based on. When the server has moved on, both
//   versions are kept: the server's under its id, the local one as a copy.
// - A document this app does not understand (a newer schema) is left alone.
import type { Box } from '../design/core/box';
import type { Composition } from '../design/core/composition';
import type { LibraryStore, Shelf } from '../store/LibraryStore';
import type { ProjectStore } from '../store/ProjectStore';
import { SCHEMA_VERSION, type DocBody, type DocKind, type Remote, type RemoteDoc } from './remote';

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'conflict';

interface Meta {
  /** Whether the first sign-in on this browser has been dealt with. */
  adopted: boolean;
  /** The revision last seen on the server, per document. */
  revisions: Record<string, number>;
  /** What was last in step with the server, to tell a real change from a save of the same thing. */
  known: Record<string, { kind: DocKind; hash: string }>;
  /** Changes not yet sent. */
  queue: Record<string, { kind: DocKind; op: 'upsert' | 'delete' }>;
  prefsRevision: number | null;
  prefsDirty: boolean;
}

const empty = (): Meta => ({
  adopted: false,
  revisions: {},
  known: {},
  queue: {},
  prefsRevision: null,
  prefsDirty: false,
});

export interface SyncOptions {
  remote: Remote;
  /** The local copy the views read, not the one that reports changes back to this engine. */
  library: LibraryStore;
  store: ProjectStore;
  storage: Storage;
  userId: string;
  /** Called once a round brought changes into the local copy. */
  onChange?: () => void;
  /** Called when the state or the list of conflicts changes. */
  onState?: () => void;
  /** Added to the name of the local version kept after a conflict. */
  copyLabel?: string;
  newId?: () => string;
  /** How long to wait after the last change before sending, in ms. */
  delay?: number;
}

/** A small, stable hash: enough to tell two versions of a document apart. */
function hash(value: unknown): string {
  const text = JSON.stringify(value) ?? '';
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) + ':' + text.length;
}

export const syncKey = (userId: string) => `stolash.sync.${userId}.v1`;

export class CloudSync {
  state: SyncState = 'idle';
  /** Names of the local versions kept as copies after a conflict. */
  conflicts: string[] = [];

  private meta: Meta;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private again = false;
  private closed = false;
  private changed = false;
  private conflicted = false;

  constructor(private readonly o: SyncOptions) {
    this.meta = this.load();
  }

  // ------------------------------------------------------------ first sign-in

  get adopted(): boolean {
    return this.meta.adopted;
  }

  /** Marks the first sign-in dealt with; sends what is already in this browser if asked to. */
  async adopt(uploadLocal: boolean): Promise<void> {
    if (uploadLocal) {
      await this.scan();
      this.meta.prefsDirty = true;
    }
    this.meta.adopted = true;
    this.save();
  }

  // ------------------------------------------------------- what the views report

  noteBox(box: Box): void {
    this.touch('box', box.id, box);
  }

  noteBoxRemoved(id: string): void {
    this.forget(id);
  }

  /** The whole shelf is saved at once, so each composition is compared on its own. */
  noteShelf(shelf: Shelf): void {
    for (const c of shelf.list) this.touch('composition', c.id, c, false);
    for (const [id, k] of Object.entries(this.meta.known))
      if (k.kind === 'composition' && !shelf.list.some((c) => c.id === id)) this.forget(id, false);
    this.queued();
  }

  notePreferences(): void {
    this.meta.prefsDirty = true;
    this.queued();
  }

  /** After something wrote to the local copy in bulk, such as opening a backup. */
  async scan(): Promise<void> {
    for (const box of await this.o.library.list()) this.touch('box', box.id, box, false);
    for (const c of this.o.library.loadCompositions().list)
      this.touch('composition', c.id, c, false);
    this.queued();
  }

  // ----------------------------------------------------------------- running

  /** Sends and fetches at once; also when called while a round is under way. */
  sync(): Promise<void> {
    this.clearTimer();
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.rounds().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Waits for the quiet that follows a change, then syncs. */
  private queued(): void {
    this.save();
    if (this.closed) return;
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.sync();
    }, this.o.delay ?? 2000);
  }

  close(): void {
    this.closed = true;
    this.clearTimer();
  }

  /** Whether this document has changes the server has not got. */
  isQueued(id: string): boolean {
    return id in this.meta.queue;
  }

  /** Whether anything is waiting to be sent. */
  get pending(): boolean {
    return Object.keys(this.meta.queue).length > 0 || this.meta.prefsDirty;
  }

  /** Whether this browser holds anything the server has not got, so would be lost with it. */
  async unsent(): Promise<boolean> {
    if (this.pending) return true;
    const held = [...(await this.o.library.list()), ...this.o.library.loadCompositions().list];
    return held.some((doc) => !this.meta.known[doc.id]);
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async rounds(): Promise<void> {
    this.conflicted = false;
    do {
      this.again = false;
      await this.round();
    } while (this.again && !this.closed);
  }

  private async round(): Promise<void> {
    this.changed = false;
    this.set('saving');
    try {
      await this.push();
      await this.pull();
      await this.syncPreferences();
      this.set(this.conflicted ? 'conflict' : 'saved');
    } catch (error) {
      // Offline or refused: the queue stays, and the next change or visit tries again.
      console.warn('Sync failed', error);
      this.set('offline');
    } finally {
      this.save();
    }
    if (this.changed && !this.closed) this.o.onChange?.();
  }

  // -------------------------------------------------------------------- push

  private async push(): Promise<void> {
    for (const [id, entry] of Object.entries(this.meta.queue)) {
      if (entry.op === 'delete') await this.pushDelete(id);
      else await this.pushUpsert(id, entry.kind);
    }
  }

  private async pushDelete(id: string) {
    const base = this.meta.revisions[id];
    if (base !== undefined) {
      const written = await this.o.remote.remove(id, base);
      // The server moved on since: leave the document there. The pull brings it back.
      if (!written.ok) delete this.meta.revisions[id];
      else this.meta.revisions[id] = written.revision;
    }
    delete this.meta.queue[id];
    delete this.meta.known[id];
  }

  private async pushUpsert(id: string, kind: DocKind) {
    const local = await this.read(kind, id);
    if (!local) {
      delete this.meta.queue[id];
      return;
    }
    const body = this.body(kind, local);
    const base = this.meta.revisions[id];
    const written = base === undefined
      ? await this.o.remote.insert(body)
      : await this.o.remote.update(body, base);
    if (written.ok) {
      this.meta.revisions[id] = written.revision;
      this.meta.known[id] = { kind, hash: hash(local) };
      delete this.meta.queue[id];
      return;
    }
    await this.resolve(kind, local, body);
  }

  /** The server has a version this one was not based on. Keep both. */
  private async resolve(kind: DocKind, local: Box | Composition, body: DocBody) {
    const [server] = await this.o.remote.fetch([body.id]);
    if (!server) {
      // Purged since: send it afresh.
      delete this.meta.revisions[body.id];
      return;
    }
    if (server.deleted) {
      // Deleted elsewhere while edited here: the edit wins and brings it back.
      const written = await this.o.remote.update(body, server.revision);
      if (written.ok) {
        this.meta.revisions[body.id] = written.revision;
        this.meta.known[body.id] = { kind, hash: hash(local) };
        delete this.meta.queue[body.id];
      }
      return;
    }
    if (server.schemaVersion > SCHEMA_VERSION) return; // not ours to overwrite
    this.meta.revisions[body.id] = server.revision;
    if (hash(server.data) === hash(local)) {
      this.meta.known[body.id] = { kind, hash: hash(local) };
      delete this.meta.queue[body.id];
      return;
    }
    // Two versions: the server's keeps the id, the local one becomes a copy.
    const copy = { ...local, id: (this.o.newId ?? (() => crypto.randomUUID()))() };
    copy.name = `${local.name} ${this.o.copyLabel ?? '(copy)'}`.trim();
    await this.write(kind, copy);
    this.meta.queue[copy.id] = { kind, op: 'upsert' };
    await this.apply(server);
    delete this.meta.queue[body.id];
    this.conflicted = true;
    this.conflicts.push(copy.name);
    this.changed = true;
    this.again = true; // the copy is waiting to be sent
  }

  // -------------------------------------------------------------------- pull

  private async pull(): Promise<void> {
    const stamps = await this.o.remote.stamps();
    const want: string[] = [];
    for (const s of stamps) {
      if (this.meta.queue[s.id]) continue; // sent first; a conflict is settled then
      if (this.meta.revisions[s.id] === s.revision) continue;
      if (s.schemaVersion > SCHEMA_VERSION) continue;
      if (s.deleted) {
        if (this.meta.known[s.id]) {
          await this.removeLocal(s.kind, s.id);
          delete this.meta.known[s.id];
          this.changed = true;
        }
        this.meta.revisions[s.id] = s.revision;
        continue;
      }
      want.push(s.id);
    }
    for (let i = 0; i < want.length; i += 50) {
      for (const doc of await this.o.remote.fetch(want.slice(i, i + 50))) {
        if (this.meta.queue[doc.id]) continue;
        await this.apply(doc);
        this.changed = true;
      }
    }
  }

  /** Puts the server's document in the local copy, and notes what the local copy then holds. */
  private async apply(doc: RemoteDoc): Promise<void> {
    this.meta.revisions[doc.id] = doc.revision;
    await this.write(doc.kind, doc.data as Box | Composition);
    const stored = await this.read(doc.kind, doc.id);
    if (stored) this.meta.known[doc.id] = { kind: doc.kind, hash: hash(stored) };
  }

  // ------------------------------------------------------------- preferences

  private async syncPreferences(): Promise<void> {
    const remote = await this.o.remote.preferences();
    if (!remote) return;
    if (this.meta.prefsDirty) {
      // The most recent writer wins here; these are settings, not work.
      const written = await this.o.remote.savePreferences(
        {
          settings: this.o.store.loadSettings(),
          columnMap: this.o.store.loadColumnMap(),
          defaults: this.o.library.loadDefaults(),
        },
        remote.revision,
      );
      if (written.ok) {
        this.meta.prefsRevision = written.revision;
        this.meta.prefsDirty = false;
      }
      return;
    }
    if (remote.revision === this.meta.prefsRevision) return;
    if (remote.settings) await this.o.store.saveSettings(remote.settings);
    if (remote.columnMap) await this.o.store.saveColumnMap(remote.columnMap);
    if (remote.defaults) await this.o.library.saveDefaults(remote.defaults);
    this.meta.prefsRevision = remote.revision;
    if (remote.settings || remote.columnMap || remote.defaults) this.changed = true;
  }

  // ----------------------------------------------------------------- helpers

  private touch(kind: DocKind, id: string, value: Box | Composition, queue = true): void {
    const known = this.meta.known[id];
    const queued = this.meta.queue[id];
    if (known && known.hash === hash(value) && (!queued || queued.op === 'upsert')) {
      if (queued) delete this.meta.queue[id]; // changed back to what the server has
    } else {
      this.meta.queue[id] = { kind, op: 'upsert' };
    }
    if (queue) this.queued();
  }

  private forget(id: string, queue = true): void {
    if (this.meta.revisions[id] !== undefined) this.meta.queue[id] = { kind: this.meta.known[id]?.kind ?? 'box', op: 'delete' };
    else delete this.meta.queue[id];
    if (queue) this.queued();
  }

  private body(kind: DocKind, doc: Box | Composition): DocBody {
    return { id: doc.id, kind, name: doc.name, schemaVersion: SCHEMA_VERSION, data: doc };
  }

  private async read(kind: DocKind, id: string): Promise<Box | Composition | undefined> {
    return kind === 'box'
      ? (await this.o.library.list()).find((b) => b.id === id)
      : this.o.library.loadCompositions().list.find((c) => c.id === id);
  }

  private async write(kind: DocKind, doc: Box | Composition): Promise<void> {
    if (kind === 'box') return this.o.library.save(doc as Box);
    const shelf = this.o.library.loadCompositions();
    const list = shelf.list.some((c) => c.id === doc.id)
      ? shelf.list.map((c) => (c.id === doc.id ? (doc as Composition) : c))
      : [...shelf.list, doc as Composition];
    return this.o.library.saveCompositions({ current: shelf.current || doc.id, list });
  }

  private async removeLocal(kind: DocKind, id: string): Promise<void> {
    if (kind === 'box') return this.o.library.remove(id);
    const shelf = this.o.library.loadCompositions();
    const list = shelf.list.filter((c) => c.id !== id);
    return this.o.library.saveCompositions({
      current: list.some((c) => c.id === shelf.current) ? shelf.current : (list[0]?.id ?? ''),
      list,
    });
  }

  private set(state: SyncState): void {
    if (this.state === state) return;
    this.state = state;
    this.o.onState?.();
  }

  /** Forgets the conflicts that were shown. */
  clearConflicts(): void {
    this.conflicts = [];
    if (this.state === 'conflict') this.state = 'saved';
    this.o.onState?.();
  }

  private load(): Meta {
    try {
      const value = JSON.parse(this.o.storage.getItem(syncKey(this.o.userId)) ?? 'null') as Meta | null;
      return value ? { ...empty(), ...value } : empty();
    } catch {
      return empty();
    }
  }

  private save(): void {
    try {
      this.o.storage.setItem(syncKey(this.o.userId), JSON.stringify(this.meta));
    } catch (error) {
      console.warn('Could not keep the sync queue', error);
    }
  }
}
