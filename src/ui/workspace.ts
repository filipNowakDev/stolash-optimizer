// The whole workspace as one file, to carry on elsewhere: the box library, the
// compositions, the design being edited, the cut-list job and the settings.
//
// It is a library backup with more in it, so that either opens the same way.
import type { Box } from '../design/core/box';
import { completeDefaults, type Defaults } from '../design/core/defaults';
import type { LibraryStore } from '../store/LibraryStore';
import type { ColumnMap, ProjectStore } from '../store/ProjectStore';
import type { Settings } from '../core/types';
import type { Locale } from '../i18n';
import type { Session } from './session';

interface Workspace {
  box: Box;
  composition: string;
  defaults?: Defaults;
  session: Session | null;
  settings: Settings;
  columnMap: ColumnMap | null;
  locale: Locale;
}

export async function workspaceText(
  library: LibraryStore,
  store: ProjectStore,
  now: { box: Box; session: Session | null; locale: Locale },
): Promise<string> {
  const workspace: Workspace = {
    ...now,
    composition: library.loadCompositions().current,
    defaults: library.loadDefaults(),
    settings: store.loadSettings(),
    columnMap: store.loadColumnMap(),
  };
  return JSON.stringify({ ...JSON.parse(await library.backup()), workspace });
}

const isSession = (value: unknown): value is Session => {
  const session = value as Partial<Session> | null;
  return (
    !!session &&
    Array.isArray(session.sources) &&
    Array.isArray(session.parts) &&
    Array.isArray(session.excluded)
  );
};

/**
 * Adds the file's library and compositions to what is stored, and puts its
 * design, job and settings in place of those at hand. Throws, changing nothing,
 * for a file that is neither a workspace nor a backup. The job is not stored, so
 * it is handed back; undefined for a plain backup, which has none to give.
 */
export async function openWorkspace(
  text: string,
  library: LibraryStore,
  store: ProjectStore,
): Promise<{ boxes: number; compositions: number; session: Session | null | undefined }> {
  const counts = await library.restoreBackup(text);
  const { workspace } = JSON.parse(text) as { workspace?: Partial<Workspace> };
  if (!workspace) return { ...counts, session: undefined };
  if (workspace.settings) await store.saveSettings(workspace.settings);
  if (workspace.columnMap) await store.saveColumnMap(workspace.columnMap);
  if (workspace.locale === 'pl' || workspace.locale === 'en')
    await store.saveLocale(workspace.locale);
  if (workspace.defaults) await library.saveDefaults(completeDefaults(workspace.defaults));
  if (workspace.box) await library.saveDraft(workspace.box);
  const shelf = library.loadCompositions();
  if (shelf.list.some((c) => c.id === workspace.composition))
    await library.saveCompositions({ ...shelf, current: workspace.composition! });
  return { ...counts, session: isSession(workspace.session) ? workspace.session : null };
}
