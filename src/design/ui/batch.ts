// The parts of saved designs, for sending several to the cut lists or a file at once.
import { outfitted } from '../core/panels';
import type { Part } from '../../core/types';
import { t, type Locale } from '../../i18n';
import { buildBox, type Box } from '../core/box';
import { resolve, type Composition } from '../core/composition';
import { plinthBoards, plinthFinish } from '../core/plinth';
import { grainLocks, toParts } from '../core/toParts';
import { namesFor } from './names';

/** One design as it joins a cut-list job: a source with its own parts. */
export interface Batch {
  id: string;
  name: string;
  parts: Part[];
  grainLock: Record<string, boolean>;
  /** False when something in it cannot be built, so that parts would be missing. */
  valid: boolean;
}

const plain = (parts: ReturnType<typeof toParts>): Part[] =>
  parts.map(({ boardIds: _, shape: __, ...part }) => part);

/** The materials single fronts of a box have of their own. */
export const surfacesOf = (box: Box) =>
  [...Object.values(box.fronts ?? {}), ...Object.values(box.panels ?? {})].flatMap((own) =>
    own.surface ? [own.surface] : [],
  );

export function boxBatch(locale: Locale, box: Box): Batch {
  const words = namesFor(locale, box.name, box.finish, surfacesOf(box));
  const built = buildBox(box);
  return {
    id: `design:${box.id}`,
    name: `${t(locale, 'nav.design')}: ${box.name.trim() || t(locale, 'sources.box')}`,
    parts: plain(toParts(outfitted(built.boards ?? [], box), words)),
    grainLock: grainLocks(words),
    valid: built.errors.length === 0 && !!built.boards,
  };
}

/** What a composition is called when it has no name of its own. */
export const compositionName = (locale: Locale, composition: Composition, index: number) =>
  composition.name.trim() || t(locale, 'compose.unnamed', { n: index + 1 });

export function compositionBatch(locale: Locale, composition: Composition, name: string): Batch {
  const resolved = resolve(composition);
  const groups = resolved.map((r, i) => {
    const words = namesFor(
      locale,
      r.box.name.trim() || t(locale, 'compose.box', { n: i + 1 }),
      r.box.finish,
      surfacesOf(r.box),
    );
    return { words, parts: toParts(r.boards, words) };
  });
  const plinth = plinthBoards(composition, resolved);
  if (plinth.length > 0) {
    const own = composition.plinth?.surface;
    const words = namesFor(locale, composition.name, plinthFinish(resolved), own ? [own] : []);
    groups.push({ words, parts: toParts(plinth, words) });
  }
  return {
    id: `composition:${composition.id}`,
    name: `${t(locale, 'nav.compose')}: ${name}`,
    parts: plain(groups.flatMap((g) => g.parts)),
    grainLock: Object.assign({}, ...groups.map((g) => grainLocks(g.words))),
    valid: resolved.every((r) => r.valid),
  };
}
