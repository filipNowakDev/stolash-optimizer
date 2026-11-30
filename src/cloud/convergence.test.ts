// @vitest-environment node
//
// Random work on three browsers, with lost networks and reloads in between. Whatever
// happened, once everyone is back online and has synced, all of them and the server
// must hold the same thing, and a failure names the seed to replay it.
import { afterEach, describe, expect, it } from 'vitest';
import { FACTORY_SETTINGS } from '../core/settings';
import { newBox } from '../design/core/box';
import { newComposition } from '../design/core/composition';
import { FakeRemote } from './fakeRemote';
import { browser, closeAll, Line, MemoryStorage } from './testkit';

afterEach(closeAll);

/** A small seeded generator, so that a failing run can be repeated. */
function random(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: <T>(items: T[]) => items[Math.floor(next() * items.length)]! };
}

const BOXES = ['b0', 'b1', 'b2', 'b3'];
const COMPOSITIONS = ['c0', 'c1', 'c2'];
const DEVICES = 3;

type Names = Record<string, string>;

const stripCopy = (name: string) => name.replace(/( \(copy\))+$/, '');

/**
 * What was done, to tell afterwards whether any work was lost: each version saved with the
 * version its browser held just before (what it was edited from), and each version a
 * browser held when it deleted.
 */
interface Log {
  parent: Map<string, string | null>;
  removed: string[];
}

function world() {
  const server = new FakeRemote();
  const devices = Array.from({ length: DEVICES }, () => {
    const line = new Line(server);
    const b = browser(line, new MemoryStorage());
    return { line, b, sync: b.sync };
  });
  return { server, devices };
}
type Device = ReturnType<typeof world>['devices'][number];

async function snapshot(d: Device) {
  const boxes: Names = {};
  for (const box of await d.b.library.list()) boxes[box.id] = box.name;
  const compositions: Names = {};
  for (const c of d.b.library.loadCompositions().list) compositions[c.id] = c.name;
  return { boxes, compositions, kerf: d.b.store.loadSettings().sawKerf };
}

function liveOnServer(server: FakeRemote, kind: 'box' | 'composition'): Names {
  const names: Names = {};
  for (const doc of server.docs.values()) if (doc.kind === kind && !doc.deleted) names[doc.id] = doc.name;
  return names;
}

/** Everyone online, and synced until nothing is left to send or fetch. */
async function settle({ server, devices }: ReturnType<typeof world>) {
  for (const d of devices) d.line.offline = false;
  for (let round = 0; round < 4; round++) for (const d of devices) await d.sync.sync();
  const writes = server.writes;
  for (const d of devices) await d.sync.sync();
  expect(server.writes, 'a settled world writes nothing more').toBe(writes);
}

async function expectEqual(w: ReturnType<typeof world>) {
  const [first, ...rest] = await Promise.all(w.devices.map(snapshot));
  for (const other of rest) expect(other).toEqual(first);
  expect(first!.boxes).toEqual(liveOnServer(w.server, 'box'));
  expect(first!.compositions).toEqual(liveOnServer(w.server, 'composition'));
  if (w.server.prefs.settings) expect(first!.kerf).toBe(w.server.prefs.settings.sawKerf);
  return first!;
}

/**
 * One random step on device `d`. `mine` limits which documents it may touch; `log` takes
 * note of what is saved and removed, and `model` follows the last thing done to each document.
 */
async function step(
  rng: ReturnType<typeof random>,
  d: Device,
  mine: { boxes: string[]; compositions: string[] },
  log: Log,
  model: { boxes: Record<string, string | null>; compositions: Record<string, string | null> },
  n: number,
) {
  const held = async (kind: 'box' | 'composition', id: string) =>
    kind === 'box'
      ? (await d.b.library.list()).find((b) => b.id === id)?.name
      : d.b.library.loadCompositions().list.find((c) => c.id === id)?.name;
  const label = async (kind: 'box' | 'composition', id: string) => {
    const name = `${id}#${n}`;
    const before = await held(kind, id);
    log.parent.set(name, before === undefined ? null : stripCopy(before));
    return name;
  };
  const roll = rng.next();
  if (roll < 0.28 && mine.boxes.length) {
    const id = rng.pick(mine.boxes);
    const name = await label('box', id);
    await d.b.library.save({ ...newBox(id), name });
    model.boxes[id] = name;
  } else if (roll < 0.36 && mine.boxes.length) {
    const id = rng.pick(mine.boxes);
    const before = await held('box', id);
    if (before !== undefined) {
      log.removed.push(stripCopy(before));
      await d.b.library.remove(id);
      model.boxes[id] = null;
    }
  } else if (roll < 0.52 && mine.compositions.length) {
    const id = rng.pick(mine.compositions);
    const shelf = d.b.library.loadCompositions();
    const name = await label('composition', id);
    const next = { ...newComposition(id), name };
    const list = shelf.list.some((c) => c.id === id)
      ? shelf.list.map((c) => (c.id === id ? next : c))
      : [...shelf.list, next];
    await d.b.library.saveCompositions({ current: shelf.current || id, list });
    model.compositions[id] = name;
  } else if (roll < 0.58 && mine.compositions.length) {
    const id = rng.pick(mine.compositions);
    const shelf = d.b.library.loadCompositions();
    const before = await held('composition', id);
    if (before !== undefined) {
      log.removed.push(stripCopy(before));
      const list = shelf.list.filter((c) => c.id !== id);
      await d.b.library.saveCompositions({ current: list[0]?.id ?? '', list });
      model.compositions[id] = null;
    }
  } else if (roll < 0.63) {
    await d.b.store.saveSettings({ ...FACTORY_SETTINGS, sawKerf: 1 + Math.floor(rng.next() * 9) });
  } else if (roll < 0.85) {
    await d.sync.sync();
  } else if (roll < 0.92) {
    d.line.offline = !d.line.offline;
  } else {
    d.sync.close();
    d.sync = d.b.start(); // a reload: same storage, new engine
  }
}

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

describe('convergence', () => {
  describe('each document edited by one browser only', () => {
    it.each(SEEDS)('seed %i: exactly what its owner last did, and no conflict', async (seed) => {
      const rng = random(seed);
      const w = world();
      const model = { boxes: {} as Record<string, string | null>, compositions: {} as Record<string, string | null> };
      const log: Log = { parent: new Map(), removed: [] };
      for (let n = 0; n < 90; n++) {
        const at = Math.floor(rng.next() * DEVICES);
        const mine = {
          boxes: BOXES.filter((_, i) => i % DEVICES === at),
          compositions: COMPOSITIONS.filter((_, i) => i % DEVICES === at),
        };
        await step(rng, w.devices[at]!, mine, log, model, n);
      }
      await settle(w);

      const final = await expectEqual(w);
      const expected = (names: Record<string, string | null>) =>
        Object.fromEntries(Object.entries(names).filter(([, name]) => name !== null));
      expect(final.boxes).toEqual(expected(model.boxes));
      expect(final.compositions).toEqual(expected(model.compositions));
      for (const d of w.devices) expect(d.sync.conflicts, 'nothing to conflict about').toEqual([]);
    });
  });

  describe('everyone editing the same documents', () => {
    it.each(SEEDS)('seed %i: all browsers and the server end up equal, with nothing invented', async (seed) => {
      const rng = random(1000 + seed);
      const w = world();
      const everything = { boxes: BOXES, compositions: COMPOSITIONS };
      const model = { boxes: {}, compositions: {} };
      const log: Log = { parent: new Map(), removed: [] };
      for (let n = 0; n < 90; n++) {
        await step(rng, rng.pick(w.devices), everything, log, model, n);
      }
      await settle(w);

      const final = await expectEqual(w);
      const survivors = [...Object.values(final.boxes), ...Object.values(final.compositions)].map(
        stripCopy,
      );
      // Every name is one that somebody saved, perhaps kept as a copy after a conflict.
      for (const name of survivors) expect(log.parent.has(name), `${name} was never saved`).toBe(true);
      // No work lost: a version saved is still there, or was edited into a later one by
      // someone who had it, or was deleted by someone who had it.
      const covered = new Set<string>();
      for (const start of [...survivors, ...log.removed])
        for (let v: string | null | undefined = start; v && !covered.has(v); v = log.parent.get(v))
          covered.add(v);
      for (const name of log.parent.keys())
        expect(covered.has(name), `${name} was lost without anyone having seen it`).toBe(true);
    });
  });
});
