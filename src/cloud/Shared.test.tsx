import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newBox } from '../design/core/box';
import { addBox, newComposition, type Composition } from '../design/core/composition';
import { LocalStore } from '../store/LocalStore';
import { fetchShared } from './sharedComposition';
import { SharedLoader } from './SharedLoader';

vi.mock('../ui/afterPaint', () => ({ afterPaint: (run: () => void) => run() }));

const TOKEN = 'ab'.repeat(32);

const kitchen = (): Composition => {
  const first = addBox({ ...newComposition('c1'), name: 'Kitchen' }, { ...newBox('b1'), name: '' }, 'p1');
  return addBox(first, { ...newBox('b2'), name: '' }, 'p2');
};

const answer = (data: unknown, version = 1) => ({
  data: data === null ? [] : [{ name: 'Kitchen', data, schema_version: version, updated_at: '' }],
  error: null,
});

const database = (result: unknown) => ({ rpc: vi.fn().mockResolvedValue(result) }) as never;

describe('a read-only link', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('stolash.locale.v1', 'en');
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const open = async (db = database(answer(kitchen()))) => {
    render(<SharedLoader token={TOKEN} db={db} store={new LocalStore(localStorage)} />);
    await screen.findByText(/You are looking at a shared composition/);
    return db as unknown as { rpc: ReturnType<typeof vi.fn> };
  };

  it('asks the database for the token, and shows the composition it gets', async () => {
    const db = await open();
    expect(db.rpc).toHaveBeenCalledWith('get_shared_composition', { p_token: TOKEN });
    expect(screen.getByText('Kitchen')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Box 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Box 2' })).toBeTruthy();
    expect(screen.getByRole('cell', { name: 'Box 1 – Door' })).toBeTruthy();
  });

  it('offers nothing that changes the composition, or the visitor`s own work', async () => {
    await open();
    for (const name of [
      'Add a box',
      'Undo',
      'Redo',
      'Clear',
      'Add a parameter',
      'Design',
      'Save the workspace',
      'Open a workspace',
    ])
      expect(screen.queryByRole('button', { name }), name).toBeNull();
    // Looking and making cut lists are what remains.
    expect(screen.getByRole('button', { name: 'Cut lists' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Composition' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Name' })).toBeNull();
    // The shelf of compositions is not there either.
    expect(screen.queryByRole('checkbox', { name: /Tick/ })).toBeNull();

    click('Box 1');
    expect(screen.getByText(/Size \(width × height × depth\)/)).toBeTruthy();
    for (const name of ['Edit design', 'Duplicate', 'Remove box'])
      expect(screen.queryByRole('button', { name }), name).toBeNull();
  });

  it('keeps the visitor`s own saved work out of it, and writes none of its own', async () => {
    localStorage.setItem('stolash.compositions.v1', '{"current":"mine","list":[]}');
    const before = { ...localStorage };
    await open();
    click('Box 1');
    click('Box 2');
    expect(localStorage.getItem('stolash.compositions.v1')).toBe(
      '{"current":"mine","list":[]}',
    );
    for (const key of ['stolash.library.v1', 'stolash.box.v1', 'stolash.defaults.v1'])
      expect(localStorage.getItem(key), key).toBe(before[key] ?? null);
  });

  it('makes cut lists of the composition', async () => {
    await open();
    click('Make cut lists');
    expect(screen.getAllByRole('cell', { name: /^Box 1 – / }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('cell', { name: /^Box 2 – / }).length).toBeGreaterThan(0);
    // Nothing to import beside the composition's own parts, and no asking for more.
    expect(screen.queryByText(/Drop a .csv/)).toBeNull();
    expect(screen.queryByText(/Load more files/)).toBeNull();
  });

  it('prints the drawings', async () => {
    await open();
    click('Drawings for printing');
    const set = await screen.findByRole('dialog', { name: 'Printable drawings' }, { timeout: 5000 });
    expect(within(set).getByRole('region', { name: 'Composition from the front' })).toBeTruthy();
  });

  it('says so when the link does not work, with no word on why', async () => {
    render(<SharedLoader token={TOKEN} db={database(answer(null))} store={new LocalStore(localStorage)} />);
    expect((await screen.findByRole('alert')).textContent).toContain('This link does not work');
    expect(screen.getByRole('link', { name: 'Open the app' })).toBeTruthy();
    expect(screen.queryByText(/shared composition/)).toBeNull();
  });

  it('says so when it could not ask, and tries again when told to', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'network' } })
      .mockResolvedValue(answer(kitchen()));
    render(<SharedLoader token={TOKEN} db={{ rpc } as never} store={new LocalStore(localStorage)} />);
    expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');

    click('Try again');
    await screen.findByText(/You are looking at a shared composition/);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('shows a message, not a blank page, when the composition cannot be drawn', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Saved by something other than this app: a name that is not text breaks the page.
    const broken = { ...kitchen(), name: { not: 'text' } };
    render(<SharedLoader token={TOKEN} db={database(answer(broken))} store={new LocalStore(localStorage)} />);
    expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the app' })).toBeTruthy();
  });

  it('does not run anything hidden in a composition`s name', async () => {
    const sly = { ...kitchen(), name: '<img src=x onerror=alert(1)><script>alert(1)</script>' };
    const db = database(answer(sly));
    render(<SharedLoader token={TOKEN} db={db} store={new LocalStore(localStorage)} />);
    await screen.findByText(/You are looking at a shared composition/);
    expect(document.querySelectorAll('script, img[onerror]')).toHaveLength(0);
    // It is shown as the text it is.
    expect(screen.getByText(sly.name)).toBeTruthy();
  });

  it('says so in a build without the cloud', () => {
    render(<SharedLoader token={TOKEN} db={null} store={new LocalStore(localStorage)} />);
    expect(screen.getByRole('alert').textContent).toContain('no cloud connection');
  });

  it('speaks Polish to a Polish visitor', async () => {
    localStorage.setItem('stolash.locale.v1', 'pl');
    render(<SharedLoader token={TOKEN} db={database(answer(null))} store={new LocalStore(localStorage)} />);
    expect((await screen.findByRole('alert')).textContent).toContain('Ten link nie działa');
  });

  it('does not ask again for the same link while it is open', async () => {
    const db = await open();
    click('Make cut lists');
    await waitFor(() => expect(screen.getAllByRole('cell').length).toBeGreaterThan(0));
    expect(db.rpc).toHaveBeenCalledTimes(1);
  });
});

describe('fetchShared', () => {
  it('reads what a link gives, as the app reads its own saved work', async () => {
    const shared = await fetchShared(database(answer(kitchen())), TOKEN);
    expect(shared?.composition.boxes.map((b) => b.id)).toEqual(['p1', 'p2']);
    expect(shared?.library.loadCompositions().current).toBe('c1');
  });

  it('gives nothing for a link that shows nothing', async () => {
    expect(await fetchShared(database(answer(null)), TOKEN)).toBeNull();
  });

  it('gives nothing for data this app cannot read', async () => {
    expect(await fetchShared(database(answer({ nonsense: true })), TOKEN)).toBeNull();
    expect(await fetchShared(database(answer({ schemaVersion: 1, boxes: 'no' })), TOKEN)).toBeNull();
  });

  it('refuses what a newer version of the app made, rather than showing it wrongly', async () => {
    await expect(fetchShared(database(answer(kitchen(), 2)), TOKEN)).rejects.toThrow(/newer/);
  });

  it('passes on a database error', async () => {
    await expect(
      fetchShared(database({ data: null, error: new Error('down') }), TOKEN),
    ).rejects.toThrow('down');
  });
});
