// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { FACTORY_SETTINGS } from '../core/settings';
import { newBox } from '../design/core/box';
import { newComposition } from '../design/core/composition';
import { LocalLibrary } from '../store/LibraryStore';
import { LocalStore } from '../store/LocalStore';
import { withSource } from './session';
import { openWorkspace, workspaceText } from './workspace';

describe('the workspace file', () => {
  afterEach(() => localStorage.clear());
  const stores = () => [new LocalLibrary(localStorage), new LocalStore(localStorage)] as const;

  it('carries everything to another browser', async () => {
    const [library, store] = stores();
    await store.saveSettings({ ...FACTORY_SETTINGS, sawKerf: 7 });
    await library.save({ ...newBox('saved'), name: 'Saved' });
    await library.saveCompositions({
      current: 'two',
      list: [newComposition('one'), newComposition('two')],
    });
    const session = withSource(null, { id: 's', name: 'file', draft: null, skipped: [] }, [
      { name: 'Side', material: 'Oak', thickness: 18, length: 720, width: 500, quantity: 2, edges: {} },
    ]);
    const box = { ...newBox('draft'), name: 'Open now' };
    const text = await workspaceText(library, store, { box, session, locale: 'en' });
    localStorage.clear();

    const [elsewhere, settings] = stores();
    const opened = await openWorkspace(text, elsewhere, settings);
    expect(opened).toMatchObject({ boxes: 1, compositions: 2 });
    expect(opened.session).toEqual(session);
    expect(settings.loadSettings().sawKerf).toBe(7);
    expect(settings.loadLocale()).toBe('en');
    expect(elsewhere.loadDraft()!.name).toBe('Open now');
    expect(elsewhere.loadCompositions().current).toBe('two');
    expect((await elsewhere.list()).map((b) => b.name)).toEqual(['Saved']);
  });

  it('still opens a plain backup, leaving the job alone, and refuses other files', async () => {
    const [library, store] = stores();
    await library.save({ ...newBox('saved'), name: 'Saved' });
    const opened = await openWorkspace(await library.backup(), library, store);
    expect(opened.session).toBeUndefined();
    await expect(openWorkspace('not json', library, store)).rejects.toThrow();
    await expect(openWorkspace('{}', library, store)).rejects.toThrow();
  });
});
