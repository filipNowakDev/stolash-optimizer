import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DocBody,
  DocKind,
  DocStamp,
  Preferences,
  Remote,
  RemoteDoc,
  Written,
} from './remote';

const KINDS = ['box', 'composition'];
const PAGE = 1000;

interface Row {
  id: string;
  kind: DocKind;
  name?: string;
  data?: unknown;
  revision: number;
  schema_version: number;
  deleted_at: string | null;
}

const stamp = (row: Row): DocStamp => ({
  id: row.id,
  kind: row.kind,
  revision: row.revision,
  schemaVersion: row.schema_version,
  deleted: row.deleted_at !== null,
});

/** One workshop's documents in Supabase. Row level security decides what is allowed. */
export class SupabaseRemote implements Remote {
  constructor(
    private readonly db: SupabaseClient,
    private readonly workshop: string,
  ) {}

  async stamps(): Promise<DocStamp[]> {
    const all: DocStamp[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await this.db
        .from('documents')
        .select('id, kind, revision, schema_version, deleted_at')
        .eq('workshop_id', this.workshop)
        .in('kind', KINDS)
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      all.push(...(data as Row[]).map(stamp));
      if (data.length < PAGE) return all;
    }
  }

  async fetch(ids: string[]): Promise<RemoteDoc[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.db
      .from('documents')
      .select('id, kind, name, data, revision, schema_version, deleted_at')
      .eq('workshop_id', this.workshop)
      .in('id', ids);
    if (error) throw error;
    return (data as Row[]).map((row) => ({ ...stamp(row), name: row.name ?? '', data: row.data }));
  }

  async insert(doc: DocBody): Promise<Written> {
    const { data, error } = await this.db
      .from('documents')
      .insert({
        workshop_id: this.workshop,
        id: doc.id,
        kind: doc.kind,
        name: doc.name,
        schema_version: doc.schemaVersion,
        data: doc.data,
      })
      .select('revision')
      .single();
    if (error?.code === '23505') return { ok: false }; // the id is taken
    if (error) throw error;
    return { ok: true, revision: (data as Row).revision };
  }

  async update(doc: DocBody, base: number): Promise<Written> {
    return this.write(doc.id, base, {
      name: doc.name,
      schema_version: doc.schemaVersion,
      data: doc.data,
      deleted_at: null,
    });
  }

  async remove(id: string, base: number): Promise<Written> {
    return this.write(id, base, { deleted_at: new Date().toISOString() });
  }

  /** Only a row still at the revision this was based on is changed. */
  private async write(id: string, base: number, values: Record<string, unknown>): Promise<Written> {
    const { data, error } = await this.db
      .from('documents')
      .update(values)
      .eq('workshop_id', this.workshop)
      .eq('id', id)
      .eq('revision', base)
      .select('revision');
    if (error) throw error;
    const row = (data as Row[])[0];
    return row ? { ok: true, revision: row.revision } : { ok: false };
  }

  async preferences(): Promise<Preferences | null> {
    const { data, error } = await this.db
      .from('workshop_preferences')
      .select('settings, column_map, defaults, revision')
      .eq('workshop_id', this.workshop)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const row = data as {
      settings: Preferences['settings'];
      column_map: Preferences['columnMap'];
      defaults: Preferences['defaults'];
      revision: number;
    };
    return {
      settings: row.settings,
      columnMap: row.column_map,
      defaults: row.defaults,
      revision: row.revision,
    };
  }

  async savePreferences(
    patch: Pick<Preferences, 'settings' | 'columnMap' | 'defaults'>,
    base: number,
  ): Promise<Written> {
    const { data, error } = await this.db
      .from('workshop_preferences')
      .update({ settings: patch.settings, column_map: patch.columnMap, defaults: patch.defaults })
      .eq('workshop_id', this.workshop)
      .eq('revision', base)
      .select('revision');
    if (error) throw error;
    const row = (data as { revision: number }[])[0];
    return row ? { ok: true, revision: row.revision } : { ok: false };
  }
}
