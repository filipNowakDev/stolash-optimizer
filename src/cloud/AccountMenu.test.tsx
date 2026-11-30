import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountMenu } from './AccountMenu';
import type { Cloud, CloudState } from './Cloud';

afterEach(cleanup);

const state = (over: Partial<CloudState>): CloudState => ({
  account: 'guest',
  email: null,
  sync: 'idle',
  conflicts: [],
  admin: false,
  pulled: 0,
  ...over,
});

const cloud = (over: Partial<Cloud> = {}) =>
  ({ signIn: vi.fn().mockResolvedValue(undefined), signOut: vi.fn().mockResolvedValue(undefined), ...over }) as unknown as Cloud;

describe('AccountMenu', () => {
  it('offers a guest to sign in', () => {
    const c = cloud();
    render(<AccountMenu locale="en" cloud={c} state={state({})} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }));
    expect(c.signIn).toHaveBeenCalled();
  });

  it('says a pending account is waiting, and offers no admin page', () => {
    render(
      <AccountMenu locale="en" cloud={cloud()} state={state({ account: 'pending', email: 'a@b.c' })} />,
    );
    expect(screen.getByRole('status').textContent).toContain('Waiting for approval');
    expect(screen.queryByRole('button', { name: 'Accounts' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('shows the state of saving for an approved account', () => {
    const { rerender } = render(
      <AccountMenu locale="en" cloud={cloud()} state={state({ account: 'approved', sync: 'saving' })} />,
    );
    expect(screen.getByRole('status').textContent).toBe('Saving…');
    rerender(
      <AccountMenu locale="pl" cloud={cloud()} state={state({ account: 'approved', sync: 'offline' })} />,
    );
    expect(screen.getByRole('status').textContent).toContain('Brak sieci');
  });

  it('shows the admin page to an admin only', () => {
    render(
      <AccountMenu locale="en" cloud={cloud()} state={state({ account: 'approved', admin: true })} />,
    );
    expect(screen.getByRole('button', { name: 'Accounts' })).toBeTruthy();
  });
});
