// What the sync engine needs from the cloud. Supabase implements it; the tests
// use a fake in memory.
import type { Settings } from '../core/types';
import type { Defaults } from '../design/core/defaults';
import type { ColumnMap } from '../store/ProjectStore';

export type DocKind = 'box' | 'composition';

/** The version of the stored documents this app reads and writes. */
export const SCHEMA_VERSION = 1;

/** What the server says about a document, without the document. */
export interface DocStamp {
  id: string;
  kind: DocKind;
  revision: number;
  schemaVersion: number;
  deleted: boolean;
}

export interface DocBody {
  id: string;
  kind: DocKind;
  name: string;
  schemaVersion: number;
  data: unknown;
}

/** The server's document, with the data. */
export interface RemoteDoc extends DocStamp {
  name: string;
  data: unknown;
}

/** A write is refused, changing nothing, when the revision it was based on is no longer current. */
export type Written = { ok: true; revision: number } | { ok: false };

export interface Preferences {
  settings: Settings | null;
  columnMap: ColumnMap | null;
  defaults: Defaults | null;
  revision: number;
}

export interface Remote {
  stamps(): Promise<DocStamp[]>;
  fetch(ids: string[]): Promise<RemoteDoc[]>;
  /** Refused when the id is taken, a deleted document included. */
  insert(doc: DocBody): Promise<Written>;
  /** Also brings a deleted document back. */
  update(doc: DocBody, base: number): Promise<Written>;
  /** Marks the document deleted; the row stays, so other devices learn of it. */
  remove(id: string, base: number): Promise<Written>;
  preferences(): Promise<Preferences | null>;
  savePreferences(
    patch: Pick<Preferences, 'settings' | 'columnMap' | 'defaults'>,
    base: number,
  ): Promise<Written>;
}
