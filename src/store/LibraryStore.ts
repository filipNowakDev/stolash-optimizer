// Box library seam, apart from ProjectStore. Asynchronous so that IndexedDB or a
// server can replace localStorage without touching the views.
import { newBox, newCustomBox, type Box } from '../design/core/box';
import { completeDefaults, type Defaults } from '../design/core/defaults';
import { completeInnerFronts } from '../design/core/drawerTypes';
import type { Composition } from '../design/core/composition';

export const LIBRARY_KEYS = {
  library: 'stolash.library.v1',
  draft: 'stolash.box.v1',
  defaults: 'stolash.defaults.v1',
  /** The single composition of earlier versions; read once, when there is no list. */
  composition: 'stolash.composition.v1',
  compositions: 'stolash.compositions.v1',
} as const;

/** The saved compositions and the one being worked on. */
export interface Shelf {
  current: string;
  list: Composition[];
}

export interface LibraryStore {
  list(): Promise<Box[]>;
  /** Adds the box, or replaces the one with the same id. */
  save(box: Box): Promise<void>;
  remove(id: string): Promise<void>;
  /** The box being edited, saved or not. Read synchronously for the first render. */
  loadDraft(): Box | null;
  saveDraft(box: Box): Promise<void>;
  /** Read synchronously for the first render; the list may be empty. */
  loadCompositions(): Shelf;
  saveCompositions(shelf: Shelf): Promise<void>;
  /** What new boxes start with. Read synchronously for the first render. */
  loadDefaults(): Defaults;
  saveDefaults(defaults: Defaults): Promise<void>;
  /** The library and the compositions as the text of a file. */
  backup(): Promise<string>;
  /**
   * Adds what a backup holds, replacing what has the same id and keeping the
   * rest. Throws, changing nothing, for a file that is not a backup.
   */
  restoreBackup(text: string): Promise<{ boxes: number; compositions: number }>;
}

/** Fills in what was added after the box was stored; null for anything else. */
function restore(value: unknown): Box | null {
  const box = value as Partial<Box> | null;
  if (!box || box.schemaVersion !== 1 || typeof box.id !== 'string' || !box.params) return null;
  if (box.template === 'custom' && !Array.isArray(box.boards)) return null;
  const empty = box.template === 'custom' ? newCustomBox(box.id) : newBox(box.id);
  const restored = { ...empty, ...box, params: { ...empty.params, ...box.params } } as Box;
  return restored.template === 'custom'
    ? { ...restored, boards: completeInnerFronts(restored.boards) }
    : restored;
}

function restoreComposition(value: unknown): Composition | null {
  const composition = value as Partial<Composition> | null;
  if (!composition || composition.schemaVersion !== 1 || !Array.isArray(composition.boxes))
    return null;
  const boxes = composition.boxes.flatMap((placed) => {
    const box = restore(placed.box);
    return box ? [{ ...placed, box, links: placed.links ?? {} }] : [];
  });
  return { ...(composition as Composition), parameters: composition.parameters ?? [], boxes };
}

/** The old ones with the new ones in their place, or after them. */
const merged = <T extends { id: string }>(old: T[], added: T[]) => [
  ...old.map((item) => added.find((a) => a.id === item.id) ?? item),
  ...added.filter((a) => !old.some((item) => item.id === a.id)),
];

const BACKUP = 'stolash-backup';

export class LocalLibrary implements LibraryStore {
  constructor(private readonly storage: Storage) {}

  async list(): Promise<Box[]> {
    return this.stored();
  }

  async save(box: Box): Promise<void> {
    const boxes = this.stored();
    const at = boxes.findIndex((b) => b.id === box.id);
    if (at < 0) boxes.push(box);
    else boxes[at] = box;
    this.write(LIBRARY_KEYS.library, boxes);
  }

  async remove(id: string): Promise<void> {
    this.write(
      LIBRARY_KEYS.library,
      this.stored().filter((b) => b.id !== id),
    );
  }

  loadDefaults(): Defaults {
    return completeDefaults(this.read(LIBRARY_KEYS.defaults));
  }

  async saveDefaults(defaults: Defaults): Promise<void> {
    this.write(LIBRARY_KEYS.defaults, defaults);
  }

  loadDraft(): Box | null {
    return restore(this.read(LIBRARY_KEYS.draft));
  }

  async saveDraft(box: Box): Promise<void> {
    this.write(LIBRARY_KEYS.draft, box);
  }

  loadCompositions(): Shelf {
    const value = this.read(LIBRARY_KEYS.compositions) as Partial<Shelf> | null;
    const stored = Array.isArray(value?.list)
      ? value.list
      : [this.read(LIBRARY_KEYS.composition)];
    const list = stored.map(restoreComposition).filter((c) => c !== null);
    const current = list.find((c) => c.id === value?.current) ?? list[0];
    return { current: current?.id ?? '', list };
  }

  async saveCompositions(shelf: Shelf): Promise<void> {
    this.write(LIBRARY_KEYS.compositions, shelf);
  }

  async backup(): Promise<string> {
    return JSON.stringify({
      kind: BACKUP,
      version: 1,
      boxes: this.stored(),
      compositions: this.loadCompositions().list,
    });
  }

  async restoreBackup(text: string): Promise<{ boxes: number; compositions: number }> {
    const value = JSON.parse(text) as {
      kind?: unknown;
      version?: unknown;
      boxes?: unknown;
      compositions?: unknown;
    } | null;
    if (
      value?.kind !== BACKUP ||
      value.version !== 1 ||
      !Array.isArray(value.boxes) ||
      !Array.isArray(value.compositions)
    )
      throw new Error('Not a backup');
    const boxes = value.boxes.map(restore).filter((b) => b !== null);
    const added = value.compositions.map(restoreComposition).filter((c) => c !== null);
    const shelf = this.loadCompositions();
    const list = merged(shelf.list, added);
    this.write(LIBRARY_KEYS.library, merged(this.stored(), boxes));
    await this.saveCompositions({ current: shelf.current || (list[0]?.id ?? ''), list });
    return { boxes: boxes.length, compositions: added.length };
  }

  private stored(): Box[] {
    const value = this.read(LIBRARY_KEYS.library);
    return Array.isArray(value) ? value.map(restore).filter((b) => b !== null) : [];
  }

  private read(key: string): unknown {
    try {
      return JSON.parse(this.storage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    this.storage.setItem(key, JSON.stringify(value));
  }
}
