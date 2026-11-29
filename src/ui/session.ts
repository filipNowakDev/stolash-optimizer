// The current job. It lives in memory only: every visit starts empty (PRD section 14).
import type { SkippedRow } from '../core/parse';
import type { Part, Settings } from '../core/types';
import type { Draft } from './ColumnsTab';
import { suggestedGrain } from './Materials';

/** The inputs the shown results were generated from. */
export interface Snapshot {
  settings: Settings;
  excluded: number[];
  grainLock: Record<string, boolean>;
  parts: Part[];
}

/** One file, pasted table or design that parts came from. */
export interface Source {
  id: string;
  name: string;
  /** How its table is read; null for a design. */
  draft: Draft | null;
  skipped: SkippedRow[];
}

export interface Session {
  sources: Source[];
  /** Grouped by source, in the order of the sources. */
  parts: Part[];
  /** Indexes into parts that the user left out. */
  excluded: number[];
  grainLock: Record<string, boolean>;
  doubledGroups: Record<string, boolean>;
  /** The chosen way of cutting; the first one when absent. */
  version?: string;
  /** null until Generate is pressed. */
  generated: Snapshot | null;
}

const rebuild = (
  session: Session,
  sources: Source[],
  added: Part[],
  replaced: string,
  grain: Record<string, boolean>,
): Session => {
  const left = new Set(session.excluded.map((i) => session.parts[i]));
  const parts = sources.flatMap((s) =>
    s.id === replaced ? added : session.parts.filter((p) => p.source === s.id),
  );
  return {
    ...session,
    sources,
    parts,
    excluded: parts.flatMap((p, i) => (left.has(p) ? [i] : [])),
    // Choices already made stand; a new material gets what its source suggests.
    grainLock: suggestedGrain(parts, { ...grain, ...session.grainLock }),
  };
};

/** Adds a source and its parts, or reads one again in place. */
export function withSource(
  session: Session | null,
  source: Source,
  parts: Part[],
  grain: Record<string, boolean> = {},
): Session {
  const before: Session = session ?? {
    sources: [],
    parts: [],
    excluded: [],
    grainLock: {},
    doubledGroups: {},
    generated: null,
  };
  const known = before.sources.some((s) => s.id === source.id);
  const sources = known
    ? before.sources.map((s) => (s.id === source.id ? source : s))
    : [...before.sources, source];
  const tagged = parts.map((p) => ({ ...p, source: source.id }));
  return rebuild(before, sources, tagged, source.id, grain);
}

/** Takes a source and its parts away; null when nothing is left. */
export function withoutSource(session: Session, id: string): Session | null {
  const sources = session.sources.filter((s) => s.id !== id);
  return sources.length === 0 ? null : rebuild(session, sources, [], id, {});
}
