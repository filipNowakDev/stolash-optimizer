// The account and what follows from it: signing in with Google, waiting for approval,
// and, once approved, running the sync engine for the user's workshop.
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import type { LibraryStore } from '../store/LibraryStore';
import type { ProjectStore } from '../store/ProjectStore';
import { SupabaseRemote } from './SupabaseRemote';
import type { SyncedLibrary, SyncedProjectStore } from './SyncedLibrary';
import { CloudSync, type SyncState } from './sync';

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

interface Parts {
  db: SupabaseClient;
  library: SyncedLibrary;
  store: SyncedProjectStore;
  storage: Storage;
}

export class Cloud {
  /** Asked once per user on this browser: send what it already holds? */
  askUpload: () => boolean = () => false;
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
  private readonly listeners = new Set<() => void>();
  private applying = 0;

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

  /** Sends what is waiting, then signs out. The local copy stays on this device. */
  async signOut(): Promise<void> {
    await this.sync?.sync().catch(() => undefined);
    await this.p.db.auth.signOut();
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

  private async start(userId: string, workshop: string): Promise<void> {
    const local: LibraryStore = this.p.library.local;
    const store: ProjectStore = this.p.store.local;
    const sync = new CloudSync({
      remote: new SupabaseRemote(this.p.db, workshop),
      library: local,
      store,
      storage: this.p.storage,
      userId,
      copyLabel: this.copyLabel,
      onState: () =>
        this.set({ sync: sync.state, conflicts: [...sync.conflicts] }),
      onChange: () => this.set({ pulled: this.state.pulled + 1 }),
    });
    this.sync = sync;
    if (!sync.adopted) await sync.adopt(this.askUpload());
    this.p.library.attach(sync);
    this.p.store.attach(sync);
    void sync.sync();
  }

  private stop() {
    this.sync?.close();
    this.sync = null;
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
}
