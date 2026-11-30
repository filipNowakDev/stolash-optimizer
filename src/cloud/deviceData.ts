// The work this browser holds, as a whole: whether there is any, putting a guest's
// aside while an account is signed in, and removing an account's at sign-out
// (docs/PRD-cloud.md section 7, "Shared computer"). The language stays.
import { FACTORY_SETTINGS } from '../core/settings';
import { completeDefaults } from '../design/core/defaults';
import { LIBRARY_KEYS, type LibraryStore } from '../store/LibraryStore';
import { STORAGE_KEYS } from '../store/LocalStore';
import type { ProjectStore } from '../store/ProjectStore';

const KEYS = [...Object.values(LIBRARY_KEYS), STORAGE_KEYS.settings, STORAGE_KEYS.columnMap];

export const GUEST_KEY = 'stolash.guest.v1';

/**
 * Whether there is anything worth sending to an account. A browser that has only been
 * opened holds factory settings, which are not.
 */
export async function hasWork(library: LibraryStore, store: ProjectStore): Promise<boolean> {
  if ((await library.list()).length > 0) return true;
  const { list } = library.loadCompositions();
  if (list.some((c) => c.name !== '' || c.boxes.length > 0 || c.parameters.length > 0))
    return true;
  const settings = store.loadSettings() as unknown as Record<string, unknown>;
  const changed = Object.entries(FACTORY_SETTINGS).some(
    ([key, value]) => JSON.stringify(settings[key]) !== JSON.stringify(value),
  );
  return (
    changed ||
    store.loadColumnMap() !== null ||
    JSON.stringify(library.loadDefaults()) !== JSON.stringify(completeDefaults(null))
  );
}

export function clearDeviceData(storage: Storage): void {
  for (const key of KEYS) storage.removeItem(key);
}

/** Keeps the guest's work apart, so that the account starts with its own only. */
export function setGuestAside(storage: Storage): void {
  const held = KEYS.flatMap((key) => {
    const value = storage.getItem(key);
    return value === null ? [] : [[key, value] as const];
  });
  storage.setItem(GUEST_KEY, JSON.stringify(Object.fromEntries(held)));
  clearDeviceData(storage);
}

/** Puts back what was set aside, if anything was. */
export function restoreGuest(storage: Storage): void {
  const held = storage.getItem(GUEST_KEY);
  if (held === null) return;
  for (const [key, value] of Object.entries(JSON.parse(held) as Record<string, string>))
    storage.setItem(key, value);
  storage.removeItem(GUEST_KEY);
}
