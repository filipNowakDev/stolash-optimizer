import { useEffect, useMemo, useRef, useState } from 'react';
import type { Solver } from '../core/columns';
import { calculateVersions } from '../core/job';
import { isMapComplete, parseRows, proposeMap, type Encoding, type Table } from '../core/parse';
import { FACTORY_SETTINGS } from '../core/settings';
import { newBox, type Box } from '../design/core/box';
import { DesignView } from '../design/ui/DesignView';
import type { Part, Settings } from '../core/types';
import { detectLocale, t, type Locale } from '../i18n';
import { LocalLibrary, type LibraryStore } from '../store/LibraryStore';
import type { ProjectStore } from '../store/ProjectStore';
import { ColumnsTab, type Draft } from './ColumnsTab';
import { GenerateBar, type GenerateState } from './GenerateBar';
import { HeaderMenu } from './HeaderMenu';
import { ImportCard } from './ImportCard';
import { Materials, suggestedGrain } from './Materials';
import { PartSelection } from './PartSelection';
import { Results } from './Results';
import type { Session, Snapshot } from './session';
import { SettingsPanel, type SettingsGroup } from './SettingsPanel';
import { loadSolver } from './solver';
import { Tabs, type TabItem } from './Tabs';
import { Versions } from './Versions';

type SetupTab = 'elements' | 'materials' | SettingsGroup | 'columns';

const snapshot = (session: Session, settings: Settings): Snapshot => ({
  settings,
  excluded: [...session.excluded].sort((a, b) => a - b),
  grainLock: session.grainLock,
  parts: session.parts,
});

/** Equal values compare equal whatever order their keys were written in. */
const stable = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );

interface Props {
  store: ProjectStore;
  library?: LibraryStore;
}

export function App({ store, library: given }: Props) {
  const [library] = useState(() => given ?? new LocalLibrary(window.localStorage));
  const [locale, setLocale] = useState<Locale>(
    () => store.loadLocale() ?? detectLocale(navigator.language),
  );
  const [settings, setSettings] = useState<Settings>(() => store.loadSettings());
  const [session, changeSession] = useState<Session | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tab, setTab] = useState<SetupTab>('elements');
  const [resets, setResets] = useState(0);
  const [page, setPage] = useState<'cutLists' | 'design'>('cutLists');
  const [box, setBox] = useState<Box>(() => library.loadDraft() ?? newBox(crypto.randomUUID()));
  const changeBox = (next: Box) => {
    setBox(next);
    void library.saveDraft(next).catch(console.error);
  };
  const results = useRef<HTMLElement>(null);
  const scrollToResults = useRef(false);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (!scrollToResults.current) return;
    scrollToResults.current = false;
    results.current?.scrollIntoView?.({ behavior: 'smooth' });
  });

  const changeSettings = (next: Settings) => {
    setSettings(next);
    void store.saveSettings(next);
  };

  /** Reads the parts out of a table. Results appear only after Generate. */
  const read = (next: Draft, grain: Record<string, boolean>) => {
    setDraft(next);
    if (!isMapComplete(next.map)) {
      changeSession(null);
      setTab('columns');
      return;
    }
    const { parts, skipped } = parseRows(next.table, next.map);
    changeSession({
      parts,
      skipped,
      excluded: [],
      grainLock: suggestedGrain(parts, grain),
      doubledGroups: {},
      generated: null,
    });
  };

  /** The user changed what the parts are made of. */
  const changeParts = (parts: Part[], grain = session!.grainLock) =>
    changeSession({ ...session!, parts, grainLock: suggestedGrain(parts, grain) });

  const load = (table: Table, encoding: Encoding | null) => {
    setTab('elements');
    read({ table, encoding, ...proposeMap(table, store.loadColumnMap()) }, {});
  };

  /** A designed cabinet replaces the part list, as a file does. */
  const loadDesign = (parts: Part[], grainLock: Record<string, boolean>) => {
    setDraft(null);
    changeSession({
      parts,
      skipped: [],
      excluded: [],
      grainLock,
      doubledGroups: {},
      generated: null,
    });
    setTab('elements');
    setPage('cutLists');
  };

  const generated = session?.generated;
  const state: GenerateState = !session
    ? 'noFile'
    : session.excluded.length >= session.parts.length
      ? 'noElements'
      : !generated
        ? 'ready'
        : stable(generated) === stable(snapshot(session, settings))
          ? 'current'
          : 'stale';

  const generate = () => {
    if (draft) void store.saveColumnMap(draft.map);
    scrollToResults.current = true;
    changeSession({ ...session!, generated: snapshot(session!, settings), version: undefined });
  };

  const [solver, setSolver] = useState<Solver | null>(null);
  const [solverFailed, setSolverFailed] = useState(false);
  const needsSolver = generated?.settings.algorithm === 'highs';
  useEffect(() => {
    if (!needsSolver || solver) return;
    setSolverFailed(false);
    loadSolver().then(
      // A function-valued state needs the wrapper.
      (loaded) => setSolver(() => loaded),
      () => setSolverFailed(true),
    );
  }, [needsSolver, solver, generated]);
  // Without the solver the job is still calculated, by the optimizer behind it.

  // Only what was generated is calculated; language and version never repack.
  const calculated = useMemo(() => {
    if (!session || !generated || (needsSolver && !solver && !solverFailed)) return null;
    const run = (settings: Settings) =>
      calculateVersions(
        generated.parts.filter((_, i) => !generated.excluded.includes(i)),
        settings,
        generated.grainLock,
        session.doubledGroups,
        solver ?? undefined,
      );
    const optimized = () => ({
      versions: run({ ...generated.settings, algorithm: 'optimized' }),
      fellBack: true,
    });
    if (needsSolver && !solver) return optimized();
    try {
      return { versions: run(generated.settings), fellBack: false };
    } catch (error) {
      if (!needsSolver) throw error;
      console.error(error);
      return optimized();
    }
  }, [session?.parts, generated, session?.doubledGroups, needsSolver && solver, solverFailed]);
  const versions = calculated?.versions;
  const result = versions?.find((v) => v.id === session?.version) ?? versions?.[0];

  const needsFile = (
    <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 px-4 py-10 text-center">
      <span aria-hidden="true" className="text-3xl text-slate-400">
        ⇪
      </span>
      <p className="font-medium">{t(locale, 'setup.empty')}</p>
      <p className="muted">{t(locale, 'setup.noFile')}</p>
    </div>
  );
  const parameters = (group: SettingsGroup): TabItem<SetupTab> => ({
    id: group,
    label: t(locale, `setup.tab.${group}`),
    content: () => (
      <SettingsPanel
        key={`${locale}-${resets}`}
        locale={locale}
        group={group}
        settings={settings}
        onChange={changeSettings}
      />
    ),
  });

  const setupTabs: TabItem<SetupTab>[] = [
    {
      id: 'elements',
      label: session
        ? `${t(locale, 'setup.tab.elements')} (${session.parts.length - session.excluded.length}/${session.parts.length})`
        : t(locale, 'setup.tab.elements'),
      content: () =>
        session ? (
          <PartSelection
            locale={locale}
            parts={session.parts}
            excluded={session.excluded}
            onChange={(excluded) => changeSession({ ...session, excluded })}
            onMaterial={(index, material) =>
              changeParts(session.parts.map((p, i) => (i === index ? { ...p, material } : p)))
            }
          />
        ) : (
          needsFile
        ),
    },
    {
      id: 'materials',
      label: t(locale, 'setup.tab.materials'),
      content: () =>
        session ? (
          <Materials
            locale={locale}
            parts={session.parts}
            grainLock={session.grainLock}
            onChange={(grainLock) => changeSession({ ...session, grainLock })}
            onRename={(from, to) =>
              changeParts(
                session.parts.map((p) => (p.material === from ? { ...p, material: to } : p)),
                // A new name takes the grain choice along.
                to in session.grainLock
                  ? session.grainLock
                  : { ...session.grainLock, [to]: session.grainLock[from] ?? true },
              )
            }
          />
        ) : (
          needsFile
        ),
    },
    parameters('board'),
    parameters('edging'),
    parameters('optimisation'),
    {
      id: 'columns',
      label: t(locale, 'setup.tab.columns'),
      content: () =>
        draft ? (
          <ColumnsTab
            locale={locale}
            draft={draft}
            onChange={(map) => read({ ...draft, map }, session?.grainLock ?? {})}
          />
        ) : session ? (
          <p className="muted">{t(locale, 'design.loaded')}</p>
        ) : (
          needsFile
        ),
    },
  ];

  return (
    <div className="min-h-screen print:min-h-0">
      <header className="border-b border-slate-200 bg-white print:hidden">
        <div
          className={`mx-auto flex items-center justify-between px-4 py-3 ${page === 'design' ? 'max-w-[110rem]' : 'max-w-6xl'}`}
        >
          <h1 className="text-xl font-semibold tracking-tight">
            <span aria-hidden="true" className="mr-2 text-indigo-600">
              ▤
            </span>
            {t(locale, 'app.title')}
          </h1>
          <nav className="ml-auto mr-3 flex gap-1">
            {(['cutLists', 'design'] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-current={page === id ? 'page' : undefined}
                className="btn aria-[current=page]:border-indigo-500 aria-[current=page]:bg-indigo-50"
                onClick={() => setPage(id)}
              >
                {t(locale, `nav.${id}`)}
              </button>
            ))}
          </nav>
          <HeaderMenu
            locale={locale}
            onLocaleChange={(next) => {
              setLocale(next);
              void store.saveLocale(next);
            }}
            onResetPreferences={() => {
              changeSettings({ ...FACTORY_SETTINGS });
              setResets((n) => n + 1);
            }}
            onClearSession={() => {
              setDraft(null);
              changeSession(null);
            }}
          />
        </div>
      </header>

      {page === 'design' && (
        <main className="mx-auto max-w-[110rem] p-4 print:max-w-none print:p-0">
          <DesignView
            key={locale}
            locale={locale}
            library={library}
            box={box}
            onChange={changeBox}
            onMakeCutLists={loadDesign}
          />
        </main>
      )}

      <main hidden={page !== 'cutLists'} className="mx-auto flex max-w-6xl flex-col gap-6 p-4 print:block print:max-w-none print:p-0">
        <div className="flex flex-col gap-6 print:hidden">
          <section className="card">
            <h2 className="step">
              <span>1</span>
              {t(locale, 'import.title')}
            </h2>
            <ImportCard locale={locale} onLoad={load} />
            {session && (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="badge">
                  {t(locale, 'import.loaded', { n: session.parts.length })}
                </span>
                {draft?.formatek && <span className="badge">{t(locale, 'import.profile')}</span>}
                {draft?.tektonis && <span className="badge">{t(locale, 'import.tektonis')}</span>}
                {draft?.encoding && <span className="muted">{draft.encoding}</span>}
                {session.skipped.length > 0 && (
                  <span className="text-amber-700">
                    {t(locale, 'results.skipped', { n: session.skipped.length })}
                  </span>
                )}
              </p>
            )}
          </section>

          <section className="card">
            <h2 className="step">
              <span>2</span>
              {t(locale, 'setup.title')}
            </h2>
            <Tabs tabs={setupTabs} active={tab} onChange={setTab} keepMounted />
          </section>

          <GenerateBar locale={locale} state={state} onGenerate={generate} />
        </div>

        {generated && needsSolver && !solver && !solverFailed && (
          <p role="status" className="card print:hidden">
            {t(locale, 'solver.loading')}
          </p>
        )}
        {calculated?.fellBack && (
          <p role="alert" className="card text-amber-800 print:hidden">
            {t(locale, 'solver.failed')}
          </p>
        )}

        {session && versions && result && generated && (
          <>
            <section ref={results} className="card print:hidden">
              <h2 className="step">
                <span>3</span>
                {t(locale, 'results.title')}
              </h2>
              {state === 'stale' && (
                <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                  {t(locale, 'generate.hint.stale')}
                </p>
              )}
              <Versions
                locale={locale}
                versions={versions}
                selected={result.id}
                onSelect={(version) => changeSession({ ...session, version })}
              />
            </section>
            <Results
              locale={locale}
              settings={generated.settings}
              result={result}
              skipped={session.skipped}
              doubled={session.doubledGroups}
              onDoubledChange={(doubledGroups) => changeSession({ ...session, doubledGroups })}
            />
          </>
        )}
      </main>
    </div>
  );
}
