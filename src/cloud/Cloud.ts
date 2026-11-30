// The account and what follows from it: signing in with Google, waiting for approval,
// and, once approved, running the sync engine for the user's workshop.
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type { LibraryStore } from '../store/LibraryStore';
import type { ProjectStore } from '../store/ProjectStore';
import { clearDeviceData, hasWork, restoreGuest, setGuestAside } from './deviceData';
import type { Remote } from './remote';
import { SupabaseRemote } from './SupabaseRemote';
import type { SyncedLibrary, SyncedProjectStore } from './SyncedLibrary';
import { CloudSync, syncKey, type SyncState } from './sync';

export type AccountStatus = 'guest' | 'loading' | 'pending' | 'approved' | 'suspended' | 'error';

export interface CloudState {
  account: AccountStatus;
  email: string | null;
  sync: SyncState;
  /** Names of the local versions kept after a conflict, until dismissed. */
  conflicts: string[];
  /** Whether the account is listed as an admin; the database still asks for a second factor. */
  admin: boolean;
  /** Counts the rounds that changed what the views show; the views reload when it moves. */
  pulled: number;
}

export interface AccountRow {
  id: string;
  email: string;
  status: 'pending' | 'approved' | 'suspended';
  created_at: string;
}

/** The link to a composition, as its owner sees it. */
export interface ShareRow {
  id: string;
  token: string;
  created_at: string;
  expires_at: string | null;
}

/** The part of the account that makes and stops links, for the dialog that does it. */
export interface Sharing {
  /** The link to the composition if it works, or null when sharing is off. */
  shareOf(compositionId: string): Promise<ShareRow | null>;
  /**
   * Turns sharing on; `days` null for a link that lasts until it is stopped. Resolves to its
   * token, which is new if the composition was shared before. Rejects with `AlreadyShared`
   * when its link still works.
   */
  createShare(compositionId: string, days: number | null): Promise<string>;
  /** Turns sharing off, for good: the same link never works again. */
  revokeShare(id: string): Promise<void>;
}

/** The composition has a link that works; there is only ever one. */
export class AlreadyShared extends Error {
  constructor() {
    super('This composition already has a link');
  }
}

/** The composition has not reached the cloud, so there is nothing yet to point a link at. */
export class NotSavedYet extends Error {
  constructor() {
    super('The composition is not in the cloud yet');
  }
}

interface Parts {
  db: SupabaseClient;
  library: SyncedLibrary;
  store: SyncedProjectStore;
  storage: Storage;
  /** The server's side of a workshop; replaced in tests. */
  remote?: (workshop: string) => Remote;
  /** Reads the page afresh after the browser's copy was swapped; replaced in tests. */
  reload?: () => void;
}

export class Cloud implements Sharing {
  /** Asked at sign-in, when this browser holds a guest's work: send it to the account? */
  askUpload: () => boolean = () => false;
  /** Asked at sign-out, when something was never sent: remove it all the same? */
  askLose: () => boolean = () => false;
  /** Added to the name of a local version kept after a conflict. */
  copyLabel = '(copy)';

  private state: CloudState = {
    account: 'loading',
    email: null,
    sync: 'idle',
    conflicts: [],
    admin: false,
    pulled: 0,
  };
  private sync: CloudSync | null = null;
  private workshop: string | null = null;
  private readonly listeners = new Set<() => void>();
  private applying = 0;
  private userId: string | null = null;

  constructor(private readonly p: Parts) {
    // Deferred: the callback must not call back into the client while it holds its lock.
    p.db.auth.onAuthStateChange((_event, session) => {
      setTimeout(() => void this.apply(session), 0);
    });
  }

  get db(): SupabaseClient {
    return this.p.db;
  }

  // The two halves of useSyncExternalStore.
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  private set(next: Partial<CloudState>) {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((l) => l());
  }

  async signIn(): Promise<void> {
    const { error } = await this.p.db.auth.signInWithOAuth({
      provider: 'google',
      // Back to this page, not the site's root.
      options: { redirectTo: window.location.origin + window.location.pathname },
    });
    if (error) throw error;
  }

  /**
   * Sends what is waiting, signs out, and removes the account's work from this browser,
   * bringing back what a guest had here. Stays signed in if something could not be sent
   * and the user would rather not lose it.
   */
  async signOut(): Promise<void> {
    const userId = this.userId;
    // Also when no engine runs, as offline or once suspended: the browser may still hold work.
    const sync = this.sync ?? (userId ? this.engine(userId, '') : null);
    const holdsAccount = sync?.adopted ?? false;
    if (holdsAccount) {
      await this.sync?.sync();
      if ((await sync!.unsent()) && !this.askLose()) return;
    }
    // This browser only; the same account stays signed in elsewhere.
    const { error } = await this.p.db.auth.signOut({ scope: 'local' });
    if (error) throw error;
    if (!holdsAccount) return;
    this.stop();
    clearDeviceData(this.p.storage);
    this.p.storage.removeItem(syncKey(userId!));
    restoreGuest(this.p.storage);
    this.reload();
  }

  private reload(): void {
    (this.p.reload ?? (() => window.location.reload()))();
  }

  /** Sends at once, as when the tab is hidden. */
  flush(): void {
    if (this.sync?.pending) void this.sync.sync();
  }

  /** Fetches what changed elsewhere, as when the tab is shown. */
  refresh(): void {
    void this.sync?.sync();
  }

  dismissConflicts(): void {
    this.sync?.clearConflicts();
  }

  private async apply(session: Session | null): Promise<void> {
    const round = ++this.applying;
    this.stop();
    this.userId = session?.user.id ?? null;
    if (!session) {
      this.set({ account: 'guest', email: null, sync: 'idle', conflicts: [], admin: false });
      return;
    }
    const email = session.user.email ?? null;
    this.set({ account: 'loading', email });
    try {
      const { data: profile, error } = await this.p.db
        .from('profiles')
        .select('status')
        .eq('id', session.user.id)
        .single();
      if (error) throw error;
      if (round !== this.applying) return;
      const { data: admin } = await this.p.db.rpc('am_i_admin');
      this.set({ admin: admin === true });
      const status = (profile as { status: AccountStatus }).status;
      if (status !== 'approved') {
        this.set({ account: status });
        return;
      }
      const { data: member, error: memberError } = await this.p.db
        .from('workshop_members')
        .select('workshop_id')
        .eq('user_id', session.user.id)
        .limit(1)
        .maybeSingle();
      if (memberError) throw memberError;
      if (round !== this.applying) return;
      if (!member) throw new Error('Approved, but without a workshop');
      await this.start(session.user.id, (member as { workshop_id: string }).workshop_id);
      this.set({ account: 'approved' });
    } catch (error) {
      console.error(error);
      if (round === this.applying) this.set({ account: 'error' });
    }
  }

  private engine(userId: string, workshop: string): CloudSync {
    const local: LibraryStore = this.p.library.local;
    const store: ProjectStore = this.p.store.local;
    const sync: CloudSync = new CloudSync({
      remote: this.p.remote?.(workshop) ?? new SupabaseRemote(this.p.db, workshop),
      library: local,
      store,
      storage: this.p.storage,
      userId,
      copyLabel: this.copyLabel,
      onState: () => this.set({ sync: sync.state, conflicts: [...sync.conflicts] }),
      onChange: () => this.set({ pulled: this.state.pulled + 1 }),
    });
    return sync;
  }

  private async start(userId: string, workshop: string): Promise<void> {
    const sync = this.engine(userId, workshop);
    this.sync = sync;
    this.workshop = workshop;
    if (!sync.adopted) {
      const work = await hasWork(this.p.library.local, this.p.store.local);
      const upload = work && this.askUpload();
      await sync.adopt(upload);
      if (work && !upload) {
        // The views hold the guest's work: read the page again before they can save it.
        setGuestAside(this.p.storage);
        this.reload();
        return;
      }
    }
    this.p.library.attach(sync);
    this.p.store.attach(sync);
    void sync.sync();
  }

  private stop() {
    this.sync?.close();
    this.sync = null;
    this.workshop = null;
    this.p.library.attach(null);
    this.p.store.attach(null);
  }

  // ------------------------------------------------------------ the admin

  /** Throws unless the caller is an admin who has used a second factor. */
  async listAccounts(): Promise<AccountRow[]> {
    const { data, error } = await this.p.db.rpc('list_accounts');
    if (error) throw error;
    return data as AccountRow[];
  }

  async setStatus(id: string, status: AccountRow['status']): Promise<void> {
    const { error } = await this.p.db.rpc('set_account_status', {
      target: id,
      new_status: status,
    });
    if (error) throw error;
  }

  /** The second factor: a verified authenticator app, if there is one. */
  async factor(): Promise<string | null> {
    const { data, error } = await this.p.db.auth.mfa.listFactors();
    if (error) throw error;
    return data.totp.find((f) => f.status === 'verified')?.id ?? null;
  }

  /** Starts setting up an authenticator app: a picture and a key to enter in it. */
  async enrol(): Promise<{ id: string; qr: string; secret: string }> {
    const { data, error } = await this.p.db.auth.mfa.enroll({ factorType: 'totp' });
    if (error) throw error;
    return { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  }

  /** Gives this session the second factor, which the admin functions ask for. */
  async verify(factorId: string, code: string): Promise<void> {
    const { error } = await this.p.db.auth.mfa.challengeAndVerify({ factorId, code });
    if (error) throw error;
  }

  // ------------------------------------------------------------ read-only links

  async shareOf(compositionId: string): Promise<ShareRow | null> {
    if (!this.workshop) return null;
    const { data, error } = await this.p.db
      .from('shares')
      .select('id, token, created_at, expires_at, revoked_at')
      .eq('workshop_id', this.workshop)
      .eq('document_id', compositionId)
      .maybeSingle();
    if (error) throw error;
    const row = data as (ShareRow & { revoked_at: string | null }) | null;
    if (!row || row.revoked_at) return null;
    if (row.expires_at && Date.parse(row.expires_at) <= Date.now()) return null;
    return { id: row.id, token: row.token, created_at: row.created_at, expires_at: row.expires_at };
  }

  async createShare(compositionId: string, days: number | null): Promise<string> {
    if (!this.workshop || !this.sync) throw new Error('Not signed in to the cloud');
    // The link points at the cloud's copy, so what is here has to be there first.
    await this.sync.sync();
    if (this.sync.state === 'offline' || this.sync.isQueued(compositionId)) throw new NotSavedYet();
    const { data, error } = await this.p.db.rpc('create_share', {
      p_workshop: this.workshop,
      p_document: compositionId,
      p_expires: days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString(),
    });
    // no_data_found: there is no such composition on the server yet.
    if (error?.code === 'P0002') throw new NotSavedYet();
    // unique_violation: its link still works.
    if (error?.code === '23505') throw new AlreadyShared();
    if (error) throw error;
    return data as string;
  }

  async revokeShare(id: string): Promise<void> {
    const { error } = await this.p.db.rpc('revoke_share', { p_id: id });
    if (error) throw error;
  }
}
