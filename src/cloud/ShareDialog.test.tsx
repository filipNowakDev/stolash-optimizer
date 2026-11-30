import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AlreadyShared, NotSavedYet, type ShareRow, type Sharing } from './Cloud';
import { ShareButton } from './ShareDialog';

const TOKEN = 'cd'.repeat(32);
const NEXT = 'ef'.repeat(32);
const ON: ShareRow = { id: 's1', token: TOKEN, created_at: '2026-11-30T10:00:00Z', expires_at: null };

/** A server with one composition: it has a link or it has none, as the real one does. */
function server(start: ShareRow | null = ON) {
  let link = start;
  const fake = {
    shareOf: vi.fn(async () => link),
    createShare: vi.fn(async (_id: string, days: number | null) => {
      link = {
        id: 's1',
        token: NEXT,
        created_at: '2026-12-01T10:00:00Z',
        expires_at: days === null ? null : '2026-12-31T10:00:00Z',
      };
      return NEXT;
    }),
    revokeShare: vi.fn(async () => {
      link = null;
    }),
  };
  return fake as typeof fake & Sharing;
}

async function open(s: Sharing, locale: 'en' | 'pl' = 'en') {
  render(<ShareButton locale={locale} sharing={s} composition={{ id: 'c1', name: 'Kitchen' }} />);
  fireEvent.click(screen.getByRole('button', { name: locale === 'en' ? 'Share a link' : 'Udostępnij link' }));
  return screen.findByRole('dialog');
}

const address = (token: string) =>
  `${window.location.origin}${window.location.pathname}#share=${token}`;

describe('ShareDialog', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows a link that works, with its address after the #, and no way to make a second', async () => {
    const s = server();
    const dialog = await open(s);
    const field = (await within(dialog).findByRole('textbox', { name: 'Copy the link' })) as HTMLInputElement;
    expect(s.shareOf).toHaveBeenCalledWith('c1');
    expect(field.value).toBe(address(TOKEN));
    expect(within(dialog).getByRole('status').textContent).toBe('Sharing is on.');
    expect(dialog.textContent).toContain('no end date');
    expect(within(dialog).queryByRole('button', { name: 'Create a link' })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Stop sharing' })).toBeTruthy();
    expect(dialog.textContent).toContain('makes a new link');
  });

  it('says that sharing is off, and offers to turn it on', async () => {
    const dialog = await open(server(null));
    expect((await within(dialog).findByRole('status')).textContent).toBe('Sharing is off.');
    expect(within(dialog).getByRole('button', { name: 'Create a link' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Stop sharing' })).toBeNull();
    expect(within(dialog).queryByRole('textbox', { name: 'Copy the link' })).toBeNull();
  });

  it('turns sharing on for 30 days unless told otherwise, and shows the link', async () => {
    const s = server(null);
    const dialog = await open(s);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Create a link' }));
    await waitFor(() => expect(s.createShare).toHaveBeenCalledWith('c1', 30));
    const field = (await within(dialog).findByRole('textbox', { name: 'Copy the link' })) as HTMLInputElement;
    expect(field.value).toBe(address(NEXT));
    expect(within(dialog).queryByRole('button', { name: 'Create a link' })).toBeNull();
  });

  it('turns it on for 7 days, or for as long as it is not stopped', async () => {
    const s = server(null);
    const dialog = await open(s);
    fireEvent.change(await within(dialog).findByRole('combobox', { name: 'Link valid for' }), {
      target: { value: '7' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create a link' }));
    await waitFor(() => expect(s.createShare).toHaveBeenLastCalledWith('c1', 7));

    const never = server(null);
    cleanup();
    const second = await open(never);
    fireEvent.change(await within(second).findByRole('combobox', { name: 'Link valid for' }), {
      target: { value: 'never' },
    });
    fireEvent.click(within(second).getByRole('button', { name: 'Create a link' }));
    await waitFor(() => expect(never.createShare).toHaveBeenLastCalledWith('c1', null));
  });

  it('asks to wait when the composition has not reached the cloud', async () => {
    const s = server(null);
    s.createShare.mockRejectedValue(new NotSavedYet());
    const dialog = await open(s);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Create a link' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('has not reached the cloud');
  });

  it('says so when sharing could not be turned on', async () => {
    const s = server(null);
    s.createShare.mockRejectedValue(new Error('no'));
    const dialog = await open(s);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Create a link' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('could not be made');
  });

  it('shows the link, without a complaint, when another device had already turned sharing on', async () => {
    const s = server(null);
    s.createShare.mockImplementation(async () => {
      s.shareOf.mockResolvedValue(ON);
      throw new AlreadyShared();
    });
    const dialog = await open(s);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Create a link' }));
    expect(await within(dialog).findByRole('textbox', { name: 'Copy the link' })).toBeTruthy();
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('turns sharing off only when asked twice, and then offers to turn it on', async () => {
    const s = server();
    const dialog = await open(s);
    const stop = await within(dialog).findByRole('button', { name: 'Stop sharing' });

    const ask = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    fireEvent.click(stop);
    expect(ask.mock.calls[0]![0]).toContain('cannot be brought back');
    expect(s.revokeShare).not.toHaveBeenCalled();

    ask.mockReturnValueOnce(true);
    fireEvent.click(stop);
    await waitFor(() => expect(s.revokeShare).toHaveBeenCalledWith('s1'));
    expect((await within(dialog).findByRole('status')).textContent).toBe('Sharing is off.');
    expect(within(dialog).getByRole('button', { name: 'Create a link' })).toBeTruthy();
  });

  it('makes a new link, not the old one, when sharing is turned on again', async () => {
    const s = server();
    const dialog = await open(s);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Stop sharing' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Create a link' }));
    const field = (await within(dialog).findByRole('textbox', { name: 'Copy the link' })) as HTMLInputElement;
    expect(field.value).toBe(address(NEXT));
    expect(field.value).not.toContain(TOKEN);
  });

  it('says so when sharing could not be turned off, and keeps showing the link', async () => {
    const s = server();
    s.revokeShare.mockRejectedValue(new Error('no'));
    const dialog = await open(s);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Stop sharing' }));
    expect((await within(dialog).findByRole('alert')).textContent).toContain('could not be made or changed');
    expect(within(dialog).getByRole('textbox', { name: 'Copy the link' })).toBeTruthy();
  });

  it('says so when the link could not be read', async () => {
    const s = server();
    s.shareOf.mockRejectedValue(new Error('down'));
    const dialog = await open(s);
    expect((await within(dialog).findByRole('alert')).textContent).toContain('could not be made or changed');
  });

  it('copies the address', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    const dialog = await open(server());
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Copy the link' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(address(TOKEN)));
    expect(await within(dialog).findByRole('button', { name: 'Copied' })).toBeTruthy();
  });

  it('is in Polish for a Polish user', async () => {
    const dialog = await open(server(null), 'pl');
    expect((await within(dialog).findByRole('status')).textContent).toBe('Udostępnianie jest wyłączone.');
    expect(within(dialog).getByRole('button', { name: 'Utwórz link' })).toBeTruthy();
  });
});
