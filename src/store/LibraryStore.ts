// Box library seam, apart from ProjectStore. Asynchronous so that IndexedDB or a
// server can replace localStorage without touching the views.
import { newBox, newCustomBox, type Box } from '../design/core/box';
import { completeInnerFronts } from '../design/core/drawerTypes';
import type { Composition } from '../design/core/composition';

export const LIBRARY_KEYS = {
  library: 'stolash.library.v1',
  draft: 'stolash.box.v1',
  composition: 'stolash.composition.v1',
} as const;

export interface LibraryStore {
  list(): Promise<Box[]>;
  /** Adds the box, or replaces the one with the same id. */
  save(box: Box): Promise<void>;
  remove(id: string): Promise<void>;
  /** The box being edited, saved or not. Read synchronously for the first render. */
  loadDraft(): Box | null;
  saveDraft(box: Box): Promise<void>;
  /** The composition being worked on. Read synchronously for the first render. */
  loadComposition(): Composition | null;
  saveComposition(composition: Composition): Promise<void>;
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

  loadDraft(): Box | null {
    return restore(this.read(LIBRARY_KEYS.draft));
  }

  async saveDraft(box: Box): Promise<void> {
    this.write(LIBRARY_KEYS.draft, box);
  }

  loadComposition(): Composition | null {
    const value = this.read(LIBRARY_KEYS.composition) as Partial<Composition> | null;
    if (!value || value.schemaVersion !== 1 || !Array.isArray(value.boxes)) return null;
    const boxes = value.boxes.flatMap((placed) => {
      const box = restore(placed.box);
      return box ? [{ ...placed, box, links: placed.links ?? {} }] : [];
    });
    return { ...(value as Composition), parameters: value.parameters ?? [], boxes };
  }

  async saveComposition(composition: Composition): Promise<void> {
    this.write(LIBRARY_KEYS.composition, composition);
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
