// What a read-only link opens: one composition, read through the one function the database
// lets a guest call. It is put through the same reader as the app's own saved work, so that
// what is shown is what this version of the app understands, and kept in a library of its
// own, in memory, so that nothing of the visitor's own work is touched or replaced.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Composition } from '../design/core/composition';
import { LocalLibrary, type LibraryStore } from '../store/LibraryStore';
import { MemoryStorage } from '../store/MemoryStorage';
import { SCHEMA_VERSION } from './remote';

export interface Shared {
  composition: Composition;
  /** Holds that composition and nothing else. */
  library: LibraryStore;
}

/** Null for a link that does not work, whatever the reason: the database does not say. */
export async function fetchShared(
  db: Pick<SupabaseClient, 'rpc'>,
  token: string,
): Promise<Shared | null> {
  const { data, error } = await db.rpc('get_shared_composition', { p_token: token });
  if (error) throw error;
  const row = (data as { data: Composition; schema_version: number }[] | null)?.[0];
  if (!row) return null;
  // Made by a newer app than this: better said than shown wrongly.
  if (row.schema_version > SCHEMA_VERSION) throw new Error('Made by a newer version of the app');

  const library = new LocalLibrary(new MemoryStorage());
  await library.saveCompositions({ current: row.data.id, list: [row.data] });
  const composition = library.loadCompositions().list[0];
  return composition ? { composition, library } : null;
}
