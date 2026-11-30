// An in-memory server for the sync tests: revisions, refused stale writes, soft delete.
import type {
  DocBody,
  DocStamp,
  Preferences,
  Remote,
  RemoteDoc,
  Written,
} from './remote';

export class FakeRemote implements Remote {
  docs = new Map<string, RemoteDoc>();
  prefs: Preferences = { settings: null, columnMap: null, defaults: null, revision: 1 };
  /** When true every call fails, as with no network. */
  offline = false;
  writes = 0;

  private check() {
    if (this.offline) throw new Error('offline');
  }

  async stamps(): Promise<DocStamp[]> {
    this.check();
    return [...this.docs.values()].map(({ id, kind, revision, schemaVersion, deleted }) => ({
      id,
      kind,
      revision,
      schemaVersion,
      deleted,
    }));
  }

  async fetch(ids: string[]): Promise<RemoteDoc[]> {
    this.check();
    return ids.flatMap((id) => {
      const doc = this.docs.get(id);
      return doc ? [structuredClone(doc)] : [];
    });
  }

  async insert(doc: DocBody): Promise<Written> {
    this.check();
    if (this.docs.has(doc.id)) return { ok: false };
    this.writes++;
    this.docs.set(doc.id, { ...structuredClone(doc), revision: 1, deleted: false });
    return { ok: true, revision: 1 };
  }

  async update(doc: DocBody, base: number): Promise<Written> {
    this.check();
    const current = this.docs.get(doc.id);
    if (!current || current.revision !== base) return { ok: false };
    this.writes++;
    const revision = base + 1;
    this.docs.set(doc.id, { ...structuredClone(doc), revision, deleted: false });
    return { ok: true, revision };
  }

  async remove(id: string, base: number): Promise<Written> {
    this.check();
    const current = this.docs.get(id);
    if (!current || current.revision !== base) return { ok: false };
    this.writes++;
    const revision = base + 1;
    this.docs.set(id, { ...current, revision, deleted: true });
    return { ok: true, revision };
  }

  async preferences(): Promise<Preferences | null> {
    this.check();
    return structuredClone(this.prefs);
  }

  async savePreferences(
    patch: Pick<Preferences, 'settings' | 'columnMap' | 'defaults'>,
    base: number,
  ): Promise<Written> {
    this.check();
    if (this.prefs.revision !== base) return { ok: false };
    this.prefs = { ...structuredClone(patch), revision: base + 1 };
    return { ok: true, revision: base + 1 };
  }
}
