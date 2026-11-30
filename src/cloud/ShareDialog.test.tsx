import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotSavedYet, type ShareRow, type Sharing } from './Cloud';
import { ShareButton } from './ShareDialog';

const TOKEN = 'cd'.repeat(32);
const LINK: ShareRow = {
  id: 's1',
  token: TOKEN,
  created_at: '2026-11-30T10:00:00Z',
  expires_at: null,
};

function sharing(over: Partial<Sharing> = {}) {
  const fake = {
    shares: vi.fn().mockResolvedValue([LINK]),
    createShare: vi.fn().mockResolvedValue(TOKEN),
    revokeShare: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
  return fake as unknown as Sharing & typeof fake;
}

async function open(s: Sharing, locale: 'en' | 'pl' = 'en') {
  render(<ShareButton locale={locale} sharing={s} composition={{ id: 'c1', name: 'Kitchen' }} />);
  fireEvent.click(screen.getByRole('button', { name: locale === 'en' ? 'Share a link' : 'Udostępnij link' }));
  return screen.findByRole('dialog');
}

describe('ShareDialog', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('lists the links to the composition, each with its address after the #', async () => {
    const s = sharing();
    const dialog = await open(s);
    const field = (await within(dialog).findByRole('textbox', { name: 'Copy the link' })) as HTMLInputElement;
    expect(s.shares).toHaveBeenCalledWith('c1');
    expect(field.value).toBe(`${window.location.origin}${window.location.pathname}#share=${TOKEN}`);
    expect(dialog.textContent).toContain('no end date');
  });

  it('says there are none yet', async () => {
    const dialog = await open(sharing({ shares: vi.fn().mockResolvedValue([]) }));
    expect(await within(dialog).findByText('No links yet.')).toBeTruthy();
  });

  it('makes a link that lasts 30 days unless told otherwise, and shows the list again', async () => {
    const s = sharing();
    const dialog = await open(s);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create a link' }));
    await waitFor(() => expect(s.createShare).toHaveBeenCalledWith('c1', 30));
    await waitFor(() => expect(s.shares).toHaveBeenCalledTimes(2));
  });

  it('makes one for 7 days, or for as long as it is not stopped', async () => {
    const s = sharing();
    const dialog = await open(s);
    const choose = (value: string) =>
      fireEvent.change(within(dialog).getByRole('combobox', { name: 'Link valid for' }), {
        target: { value },
      });
    choose('7');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create a link' }));
    await waitFor(() => expect(s.createShare).toHaveBeenLastCalledWith('c1', 7));
    choose('never');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create a link' }));
    await waitFor(() => expect(s.createShare).toHaveBeenLastCalledWith('c1', null));
  });

  it('asks to wait when the composition has not reached the cloud', async () => {
    const dialog = await open(sharing({ createShare: vi.fn().mockRejectedValue(new NotSavedYet()) }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create a link' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('has not reached the cloud');
  });

  it('says so when a link could not be made', async () => {
    const dialog = await open(sharing({ createShare: vi.fn().mockRejectedValue(new Error('no')) }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create a link' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('could not be made');
  });

  it('stops a link only when asked twice', async () => {
    const s = sharing();
    const dialog = await open(s);
    const stop = await within(dialog).findByRole('button', { name: 'Stop sharing' });

    vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    fireEvent.click(stop);
    expect(s.revokeShare).not.toHaveBeenCalled();

    vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    fireEvent.click(stop);
    await waitFor(() => expect(s.revokeShare).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(s.shares).toHaveBeenCalledTimes(2));
  });

  it('copies the address', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const dialog = await open(sharing());
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Copy the link' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}${window.location.pathname}#share=${TOKEN}`,
      ),
    );
    expect(await within(dialog).findByRole('button', { name: 'Copied' })).toBeTruthy();
  });

  it('is in Polish for a Polish user', async () => {
    const dialog = await open(sharing(), 'pl');
    expect(await within(dialog).findByText('Linki do tego zestawu')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Utwórz link' })).toBeTruthy();
  });
});
