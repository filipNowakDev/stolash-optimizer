// @vitest-environment node
//
// Against a real Supabase stack (`supabase start`): real sign-in, real second factor,
// the real Data API with row level security, and the code of this app on top of it.
// Skipped unless supabase/tests/stack.sh has set the variables. In CI this is the job
// called `stack`.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newBox } from '../design/core/box';
import { newComposition } from '../design/core/composition';
import { LocalLibrary } from '../store/LibraryStore';
import { LocalStore } from '../store/LocalStore';
import { AlreadyShared, Cloud, NotSavedYet } from './Cloud';
import { fetchShared } from './sharedComposition';
import { SupabaseRemote } from './SupabaseRemote';
import { SyncedLibrary, SyncedProjectStore } from './SyncedLibrary';
import { browser, closeAll, MemoryStorage } from './testkit';

const url = process.env.STACK_URL;
const key = process.env.STACK_PUBLISHABLE_KEY;
const secret = process.env.STACK_SECRET_KEY;
const dbUrl = process.env.STACK_DB_URL;
const enabled = Boolean(url && key && secret && dbUrl);

const PASSWORD = 'test-password-123!';
const EMAILS = {
  admin: 'admin@stack.test',
  a: 'a@stack.test',
  b: 'b@stack.test',
  c: 'c@stack.test',
};

const fresh = () =>
  createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });

async function signIn(email: string): Promise<{ db: SupabaseClient; id: string }> {
  const db = fresh();
  const { data, error } = await db.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return { db, id: data.user.id };
}

/** The six digits an authenticator app would show (RFC 6238, SHA-1, 30 seconds). */
function totp(base32: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of base32.replace(/=+$/, '').toUpperCase())
    bits += alphabet.indexOf(ch).toString(2).padStart(5, '0');
  const bytes = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const hmac = createHmac('sha1', bytes).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}

async function waitFor<T>(
  what: string,
  read: () => T | undefined | false | Promise<T | undefined | false>,
): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const value = await read();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const doc = (name: string, data: unknown = { name }) => ({
  id: crypto.randomUUID(),
  kind: 'box' as const,
  name,
  schemaVersion: 1,
  data,
});

describe.skipIf(!enabled)('against a Supabase stack', () => {
  let admin: SupabaseClient;
  const ids = { admin: '', a: '', b: '', c: '' };
  let a: SupabaseClient;
  let b: SupabaseClient;
  let c: SupabaseClient;
  let workshopA = '';
  let workshopB = '';

  const workshopOf = async (db: SupabaseClient, user: string) => {
    const { data, error } = await db
      .from('workshop_members')
      .select('workshop_id')
      .eq('user_id', user)
      .maybeSingle();
    if (error) throw error;
    return (data as { workshop_id: string } | null)?.workshop_id ?? '';
  };

  beforeAll(async () => {
    const service = createClient(url!, secret!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    for (const email of Object.values(EMAILS)) {
      const { error } = await service.auth.admin.createUser({
        email,
        password: PASSWORD,
        email_confirm: true,
      });
      if (error && !/already|registered|exists/i.test(error.message)) throw error;
    }
    // Admins are made by hand in the SQL editor; this is the same thing.
    execFileSync('psql', [
      dbUrl!,
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `insert into private.platform_admins (user_id)
       select id from auth.users where email = '${EMAILS.admin}' on conflict do nothing`,
    ]);
    ({ db: admin, id: ids.admin } = await signIn(EMAILS.admin));
    ({ db: a, id: ids.a } = await signIn(EMAILS.a));
    ({ db: b, id: ids.b } = await signIn(EMAILS.b));
    ({ db: c, id: ids.c } = await signIn(EMAILS.c));
  }, 60_000);

  afterAll(closeAll);

  it('makes every new account pending, which can see its own profile and nothing else', async () => {
    const { data } = await c.from('profiles').select('id, status');
    expect(data).toEqual([{ id: ids.c, status: 'pending' }]);
    const { data: docs } = await c.from('documents').select('id');
    expect(docs).toEqual([]);
  });

  it('refuses the admin functions to a user, and to an admin without a second factor', async () => {
    expect((await a.rpc('list_accounts')).error).toBeTruthy();
    expect((await a.rpc('set_account_status', { target: ids.a, new_status: 'approved' })).error).toBeTruthy();
    expect((await a.rpc('am_i_admin')).data).toBe(false);

    expect((await admin.rpc('am_i_admin')).data).toBe(true);
    expect((await admin.rpc('list_accounts')).error).toBeTruthy();
  });

  it('lets an admin who has used a second factor approve accounts', async () => {
    const cloud = new Cloud({
      db: admin,
      library: new SyncedLibrary(new LocalLibrary(new MemoryStorage())),
      store: new SyncedProjectStore(new LocalStore(new MemoryStorage())),
      storage: new MemoryStorage(),
    });
    const setup = await cloud.enrol();
    try {
      await cloud.verify(setup.id, totp(setup.secret));
    } catch {
      // Right at the edge of a 30 second window; the next one is accepted too.
      await cloud.verify(setup.id, totp(setup.secret, Date.now() + 30000));
    }

    const accounts = await cloud.listAccounts();
    expect(accounts.map((x) => x.email).sort()).toEqual(Object.values(EMAILS).sort());
    await cloud.setStatus(ids.a, 'approved');
    await cloud.setStatus(ids.b, 'approved');
    expect((await cloud.listAccounts()).find((x) => x.id === ids.c)?.status).toBe('pending');

    workshopA = await workshopOf(a, ids.a);
    workshopB = await workshopOf(b, ids.b);
    expect(workshopA).toBeTruthy();
    expect(workshopB).toBeTruthy();
    expect(workshopA).not.toBe(workshopB);
    // A pending account has no workshop.
    expect(await workshopOf(c, ids.c)).toBe('');
  }, 60_000);

  it('stores a document, counts revisions, and refuses a write based on an old one', async () => {
    const remote = new SupabaseRemote(a, workshopA);
    const one = doc('Shelf');

    expect(await remote.insert(one)).toEqual({ ok: true, revision: 1 });
    expect(await remote.insert(one)).toEqual({ ok: false }); // the id is taken
    expect(await remote.update({ ...one, name: 'Shelf 2' }, 1)).toEqual({ ok: true, revision: 2 });
    expect(await remote.update({ ...one, name: 'Stale' }, 1)).toEqual({ ok: false });

    const [fetched] = await remote.fetch([one.id]);
    expect(fetched).toMatchObject({ name: 'Shelf 2', revision: 2, deleted: false, data: { name: 'Shelf' } });
    expect(await remote.stamps()).toContainEqual({
      id: one.id,
      kind: 'box',
      revision: 2,
      schemaVersion: 1,
      deleted: false,
    });

    expect(await remote.remove(one.id, 2)).toEqual({ ok: true, revision: 3 });
    expect((await remote.fetch([one.id]))[0]?.deleted).toBe(true);
    // Writing brings it back.
    expect(await remote.update({ ...one, name: 'Back' }, 3)).toEqual({ ok: true, revision: 4 });
    expect((await remote.fetch([one.id]))[0]?.deleted).toBe(false);
  });

  it('keeps preferences, at the revision read', async () => {
    const remote = new SupabaseRemote(a, workshopA);
    const first = await remote.preferences();
    expect(first).toMatchObject({ settings: null, columnMap: null, defaults: null });
    const written = await remote.savePreferences(
      { settings: { sawKerf: 4 } as never, columnMap: null, defaults: null },
      first!.revision,
    );
    expect(written.ok).toBe(true);
    expect((await remote.savePreferences({ settings: null, columnMap: null, defaults: null }, first!.revision)).ok).toBe(false);
    expect((await remote.preferences())?.settings).toEqual({ sawKerf: 4 });
  });

  it('keeps one workshop from another, and a pending account from both', async () => {
    const mine = new SupabaseRemote(a, workshopA);
    const secretDoc = doc('Private');
    await mine.insert(secretDoc);

    const theirs = new SupabaseRemote(b, workshopA); // B looking into A's workshop
    expect(await theirs.stamps()).toEqual([]);
    expect(await theirs.fetch([secretDoc.id])).toEqual([]);
    await expect(theirs.insert(doc('Intruder'))).rejects.toMatchObject({ code: '42501' });
    expect(await theirs.update({ ...secretDoc, name: 'Taken' }, 1)).toEqual({ ok: false });
    expect((await mine.fetch([secretDoc.id]))[0]?.name).toBe('Private');
    expect(await theirs.preferences()).toBeNull();

    const pending = new SupabaseRemote(c, workshopA);
    expect(await pending.stamps()).toEqual([]);
    await expect(pending.insert(doc('Pending'))).rejects.toMatchObject({ code: '42501' });

    // Nobody, an admin included, can delete or change what the rules do not allow.
    expect((await a.from('documents').delete().eq('id', secretDoc.id).select()).error).toBeTruthy();
    expect(
      (await a.from('documents').update({ workshop_id: workshopB }).eq('id', secretDoc.id)).error,
    ).toBeTruthy();
    expect(
      (await a.from('documents').update({ revision: 99 }).eq('id', secretDoc.id)).error,
    ).toBeTruthy();
    expect((await a.from('workshops').update({ plan: 'pro' }).eq('id', workshopA)).error).toBeTruthy();
    expect((await admin.from('documents').select('id')).data).toEqual([]);
  });

  it('stops a suspended account at its next request, and lets it back when approved again', async () => {
    const remote = new SupabaseRemote(b, workshopB);
    await remote.insert(doc('Before'));
    expect((await remote.stamps()).length).toBeGreaterThan(0);

    await admin.rpc('set_account_status', { target: ids.b, new_status: 'suspended' });
    expect(await remote.stamps()).toEqual([]);
    await expect(remote.insert(doc('During'))).rejects.toMatchObject({ code: '42501' });

    await admin.rpc('set_account_status', { target: ids.b, new_status: 'approved' });
    expect((await remote.stamps()).length).toBeGreaterThan(0);
  });

  it('syncs two browsers of one account through the real database, and keeps both sides of a conflict', async () => {
    const remote = new SupabaseRemote(a, workshopA);
    const one = browser(remote, new MemoryStorage(), ids.a);
    const two = browser(remote, new MemoryStorage(), ids.a);
    const id = crypto.randomUUID();

    await one.library.save({ ...newBox(id), name: 'Wardrobe' });
    await one.sync.sync();
    await two.sync.sync();
    expect((await two.library.list()).map((x) => x.name)).toContain('Wardrobe');

    await one.library.save({ ...newBox(id), name: 'From one' });
    await one.sync.sync();
    await two.library.save({ ...newBox(id), name: 'From two' });
    await two.sync.sync();

    const names = (await two.library.list()).map((x) => x.name);
    expect(names).toContain('From one');
    expect(names).toContain('From two (copy)');
    expect(two.sync.conflicts).toEqual(['From two (copy)']);
    await one.sync.sync();
    expect((await one.library.list()).map((x) => x.name).sort()).toEqual(
      (await two.library.list()).map((x) => x.name).sort(),
    );
  }, 60_000);

  it('runs the whole account flow: sign in, find the workshop, sync behind the views', async () => {
    const db = fresh();
    const storage = new MemoryStorage();
    const library = new SyncedLibrary(new LocalLibrary(storage));
    const store = new SyncedProjectStore(new LocalStore(storage));
    const cloud = new Cloud({ db, library, store, storage });
    await waitFor('the guest state', () => cloud.getState().account === 'guest');

    const { error } = await db.auth.signInWithPassword({ email: EMAILS.a, password: PASSWORD });
    expect(error).toBeNull();
    await waitFor('approval', () => cloud.getState().account === 'approved');
    expect(cloud.getState().admin).toBe(false);

    const id = crypto.randomUUID();
    await library.save({ ...newBox(id), name: 'Through the views' });
    cloud.flush();
    const remote = new SupabaseRemote(a, workshopA);
    const found = await waitFor('the box in the cloud', async () => (await remote.fetch([id]))[0]);
    expect(found.name).toBe('Through the views');

    await db.auth.signOut();
    await waitFor('the guest state', () => cloud.getState().account === 'guest');
  }, 60_000);

  it('shares a composition by one read-only link that a guest can open, and the owner can stop', async () => {
    const db = fresh();
    const storage = new MemoryStorage();
    const library = new SyncedLibrary(new LocalLibrary(storage));
    const store = new SyncedProjectStore(new LocalStore(storage));
    const cloud = new Cloud({ db, library, store, storage });
    expect((await db.auth.signInWithPassword({ email: EMAILS.a, password: PASSWORD })).error).toBeNull();
    await waitFor('approval', () => cloud.getState().account === 'approved');

    const id = crypto.randomUUID();
    await library.saveCompositions({ current: id, list: [{ ...newComposition(id), name: 'Kitchen' }] });
    expect(await cloud.shareOf(id)).toBeNull();

    // The link points at the cloud's copy, so making it sends the composition first.
    const token = await cloud.createShare(id, 7);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const link = (await cloud.shareOf(id))!;
    expect(link.token).toBe(token);

    // There is one link to a composition: a second is refused, and changes nothing.
    await expect(cloud.createShare(id, null)).rejects.toBeInstanceOf(AlreadyShared);
    expect((await cloud.shareOf(id))?.token).toBe(token);

    // A guest with no account at all opens it, and can open nothing else.
    const guest = fresh();
    expect((await fetchShared(guest, token))?.composition.name).toBe('Kitchen');
    expect(await fetchShared(guest, token.replace(/.$/, (c) => (c === '0' ? '1' : '0')))).toBeNull();
    expect((await guest.from('shares').select('token')).error).toBeTruthy();
    expect((await guest.from('documents').select('id')).error).toBeTruthy();
    expect((await guest.rpc('create_share', { p_workshop: workshopA, p_document: id })).error).toBeTruthy();
    expect((await guest.rpc('revoke_share', { p_id: link.id })).error).toBeTruthy();

    // Another account neither sees the link nor stops it.
    expect((await b.from('shares').select('id')).data).toEqual([]);
    expect((await b.rpc('revoke_share', { p_id: link.id })).error).toBeTruthy();
    expect((await b.rpc('create_share', { p_workshop: workshopA, p_document: id })).error).toBeTruthy();
    expect(await fetchShared(guest, token)).not.toBeNull();

    // Not even its owner changes a link except by the two functions.
    for (const change of [{ revoked_at: new Date().toISOString() }, { revoked_at: null }, { token: 'x' }])
      expect((await db.from('shares').update(change).eq('id', link.id)).error).toBeTruthy();
    expect((await db.from('shares').delete().eq('id', link.id)).error).toBeTruthy();

    // There is nothing to link to until the composition is in the cloud.
    await expect(cloud.createShare(crypto.randomUUID(), 7)).rejects.toBeInstanceOf(NotSavedYet);

    // An owner who is suspended takes the link with them, and gives it back when approved again.
    await admin.rpc('set_account_status', { target: ids.a, new_status: 'suspended' });
    expect(await fetchShared(guest, token)).toBeNull();
    await admin.rpc('set_account_status', { target: ids.a, new_status: 'approved' });
    expect(await fetchShared(guest, token)).not.toBeNull();

    // Switching off is for good.
    await cloud.revokeShare(link.id);
    expect(await fetchShared(guest, token)).toBeNull();
    expect(await cloud.shareOf(id)).toBeNull();
    await expect(cloud.revokeShare(link.id)).rejects.toBeTruthy();

    // Switching on again makes a new token, on the same link; the old one stays dead.
    const again = await cloud.createShare(id, null);
    expect(again).toMatch(/^[0-9a-f]{64}$/);
    expect(again).not.toBe(token);
    expect((await cloud.shareOf(id))?.id).toBe(link.id);
    expect(await fetchShared(guest, token)).toBeNull();
    expect((await fetchShared(guest, again))?.composition.name).toBe('Kitchen');

    await db.auth.signOut();
  }, 60_000);
});
