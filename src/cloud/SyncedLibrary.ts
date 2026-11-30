// The views' stores, reporting each change to the sync engine when there is one.
// Reads and writes go to the local copy first and are never held back by the cloud.
import type { Box } from '../design/core/box';
import type { Defaults } from '../design/core/defaults';
import type { LibraryStore, Shelf } from '../store/LibraryStore';
import type { ColumnMap, ProjectStore } from '../store/ProjectStore';
import type { Settings } from '../core/types';
import type { Locale } from '../i18n';
import type { CloudSync } from './sync';

export class SyncedLibrary implements LibraryStore {
  private sync: CloudSync | null = null;

  constructor(readonly local: LibraryStore) {}

  /** Starts, or with null stops, reporting changes. */
  attach(sync: CloudSync | null): void {
    this.sync = sync;
  }

  list(): Promise<Box[]> {
    return this.local.list();
  }

  async save(box: Box): Promise<void> {
    await this.local.save(box);
    this.sync?.noteBox(box);
  }

  async remove(id: string): Promise<void> {
    await this.local.remove(id);
    this.sync?.noteBoxRemoved(id);
  }

  loadDraft(): Box | null {
    return this.local.loadDraft();
  }

  /** The box being edited stays on the device. */
  saveDraft(box: Box): Promise<void> {
    return this.local.saveDraft(box);
  }

  loadCompositions(): Shelf {
    return this.local.loadCompositions();
  }

  async saveCompositions(shelf: Shelf): Promise<void> {
    await this.local.saveCompositions(shelf);
    this.sync?.noteShelf(shelf);
  }

  loadDefaults(): Defaults {
    return this.local.loadDefaults();
  }

  async saveDefaults(defaults: Defaults): Promise<void> {
    await this.local.saveDefaults(defaults);
    this.sync?.notePreferences();
  }

  backup(): Promise<string> {
    return this.local.backup();
  }

  async restoreBackup(text: string): Promise<{ boxes: number; compositions: number }> {
    const counts = await this.local.restoreBackup(text);
    await this.sync?.scan();
    return counts;
  }
}

export class SyncedProjectStore implements ProjectStore {
  private sync: CloudSync | null = null;

  constructor(readonly local: ProjectStore) {}

  attach(sync: CloudSync | null): void {
    this.sync = sync;
  }

  loadSettings(): Settings {
    return this.local.loadSettings();
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.local.saveSettings(settings);
    this.sync?.notePreferences();
  }

  loadColumnMap(): ColumnMap | null {
    return this.local.loadColumnMap();
  }

  async saveColumnMap(map: ColumnMap): Promise<void> {
    await this.local.saveColumnMap(map);
    this.sync?.notePreferences();
  }

  loadLocale(): Locale | null {
    return this.local.loadLocale();
  }

  /** The language stays on the device. */
  saveLocale(locale: Locale): Promise<void> {
    return this.local.saveLocale(locale);
  }
}
