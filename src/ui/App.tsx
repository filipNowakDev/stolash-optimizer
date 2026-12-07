import { useEffect, useMemo, useRef, useState } from 'react';
import { AccountMenu } from '../cloud/AccountMenu';
import { ShareButton } from '../cloud/ShareDialog';
import type { Cloud } from '../cloud/Cloud';
import { useCloud } from '../cloud/useCloud';
import type { Solver } from '../core/columns';
import { calculateVersions } from '../core/job';
import { isMapComplete, parseRows, proposeMap, type Encoding, type Table } from '../core/parse';
import { FACTORY_SETTINGS } from '../core/settings';
import type { Box } from '../design/core/box';
import { startBox, startComposition, type Defaults } from '../design/core/defaults';
import { DefaultsDialog } from '../design/ui/DefaultsDialog';
import { DefaultsContext } from '../design/ui/defaultsContext';
import { useHistory } from '../design/ui/useHistory';
import { DesignView } from '../design/ui/DesignView';
import { CompositionView } from '../design/ui/CompositionView';
import { editBox, linkedBox, type Composition } from '../design/core/composition';
import type { Batch } from '../design/ui/batch';
import { CompositionList } from '../design/ui/CompositionList';
import type { Shelf } from '../store/LibraryStore';
import type { Part, Settings } from '../core/types';
import { detectLocale, t, type Locale } from '../i18n';
import { LocalLibrary, type LibraryStore } from '../store/LibraryStore';
import type { ProjectStore } from '../store/ProjectStore';
import { ColumnsTab, type Draft } from './ColumnsTab';
import { SourceList } from './SourceList';
import { afterPaint } from './afterPaint';
import { Spinner } from './Spinner';
import { GenerateBar, type GenerateState } from './GenerateBar';
import { download } from './export';
import { HeaderMenu } from './HeaderMenu';
import { openWorkspace, workspaceText } from './workspace';
import { ImportCard } from './ImportCard';
import { Materials, suggestedGrain } from './Materials';
import { Notice, type NoticeText } from './Notice';
import { PartSelection } from './PartSelection';
import { Results } from './Results';
import { withoutSource, withSource, type Session, type Snapshot, type Source } from './session';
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
  /** Absent when the build has no cloud; the app then works as a guest's does. */
  cloud?: Cloud;
  /**
   * Opened by a read-only link: the library holds the one composition shared, which can be
   * looked at, drawn and made into cut lists, and nothing else.
   */
  shared?: boolean;
}

export function App({ store, library: given, cloud, shared = false }: Props) {
  const [library] = useState(() => given ?? new LocalLibrary(window.localStorage));
  const [locale, setLocale] = useState<Locale>(
    () => store.loadLocale() ?? detectLocale(navigator.language),
  );
  const [settings, setSettings] = useState<Settings>(() => store.loadSettings());
  const [session, changeSession] = useState<Session | null>(null);
  /** Board types bought whole and cut in the shop; the prices of every version follow them. */
  const [selfCut, setSelfCut] = useState<string[]>([]);
  /** The source whose columns are shown. */
  const [columnsOf, setColumnsOf] = useState<string | null>(null);
  const [tab, setTab] = useState<SetupTab>('elements');
  const [resets, setResets] = useState(0);
  const [page, setPage] = useState<'cutLists' | 'design' | 'compose'>(shared ? 'compose' : 'cutLists');
  const [defaults, setDefaults] = useState<Defaults>(() => library.loadDefaults());
  const [choosingDefaults, setChoosingDefaults] = useState(false);
  const account = useCloud(cloud);
  /** Moves each time the cloud brought changes in, so that the views read them afresh. */
  const [synced, setSynced] = useState(0);
  const changeDefaults = (next: Defaults) => {
    setDefaults(next);
    void library.saveDefaults(next).catch(console.error);
  };
  const [box, setBox] = useState<Box>(
    () =>
      library.loadDraft() ??
      startBox('cabinet', crypto.randomUUID(), { divider: '', plinth: '' }, library.loadDefaults()),
  );
  const changeBox = (next: Box) => {
    setBox(next);
    void library.saveDraft(next).catch(console.error);
  };
  const loadShelf = (): Shelf => {
    const stored = library.loadCompositions();
    if (stored.list.length > 0) return stored;
    const first = startComposition(crypto.randomUUID(), library.loadDefaults());
    return { current: first.id, list: [first] };
  };
  const [shelf, setShelf] = useState<Shelf>(loadShelf);
  const composition = shelf.list.find((c) => c.id === shelf.current)!;
  const changeShelf = (next: Shelf) => {
    setShelf(next);
    void library.saveCompositions(next).catch(console.error);
  };
  const changeComposition = (next: Composition) =>
    changeShelf({ ...shelf, list: shelf.list.map((c) => (c.id === next.id ? next : c)) });
  /** The field last typed into, whose letters make one step to undo. */
  const typing = useRef<Element | null>(null);
  const history = useHistory(
    composition,
    (next) => {
      typing.current = null;
      changeComposition(next);
    },
    page === 'compose',
  );
  /** Whether the visit to a box's design under way has its step yet. */
  const visited = useRef(false);
  const editComposition = (next: Composition) => {
    const field = document.activeElement;
    const same =
      field instanceof HTMLInputElement && field.type !== 'checkbox' && field === typing.current;
    typing.current = field;
    history.record(same);
    changeComposition(next);
  };
  /** The placed box open in the designer, if any. */
  const [editing, setEditing] = useState<string | null>(null);
  const edited = composition.boxes.find((p) => p.id === editing);
  const results = useRef<HTMLElement>(null);
  const scrollToResults = useRef(false);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    if (!cloud) return;
    cloud.copyLabel = t(locale, 'account.copy');
    cloud.askUpload = () => window.confirm(t(locale, 'account.upload'));
    cloud.askLose = () => window.confirm(t(locale, 'account.lose'));
  }, [cloud, locale]);

  useEffect(() => {
    if (account.pulled === 0) return;
    // What came from the cloud is in the local copy; read it again.
    setShelf(loadShelf());
    setDefaults(library.loadDefaults());
    setSettings(store.loadSettings());
    setSynced((n) => n + 1);
  }, [account.pulled]);

  useEffect(() => {
    if (!cloud) return;
    const onVisible = () => (document.hidden ? cloud.flush() : cloud.refresh());
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [cloud]);

  useEffect(() => {
    if (!scrollToResults.current) return;
    scrollToResults.current = false;
    results.current?.scrollIntoView?.({ behavior: 'smooth' });
  });

  const changeSettings = (next: Settings) => {
    setSettings(next);
    void store.saveSettings(next);
  };

  /** What the last click did to the job. */
  const [notice, setNotice] = useState<NoticeText | null>(null);
  /** The sources it put there, marked in the list for as long as the notice shows. */
  const [fresh, setFresh] = useState<string[]>([]);
  const closeNotice = () => {
    setNotice(null);
    setFresh([]);
  };
  const announce = (message: NoticeText, added: string[] = []) => {
    setNotice(message);
    setFresh(added);
  };
  /** Says that a source joined the job, or took the place of itself. */
  const joined = (id: string, name: string, rows: number) =>
    announce(
      {
        text: t(locale, session?.sources.some((s) => s.id === id) ? 'notice.updated' : 'notice.added', {
          name,
          n: rows,
        }),
      },
      [id],
    );
  /** Shows the job from its top, where what was added is listed. */
  const showJob = () => {
    setTab('elements');
    setPage('cutLists');
    document.documentElement.scrollTop = 0;
  };
  useEffect(() => {
    if (!session) setSelfCut([]);
  }, [session]);

  /** Takes out of the job, with the way back. */
  const takeOut = (next: Session | null, name?: string) => {
    const before = session;
    changeSession(next);
    announce({
      text: name ? t(locale, 'notice.removed', { name }) : t(locale, 'notice.cleared'),
      undo: () => changeSession(before),
    });
  };

  /** Reads the parts out of a source's table. Results appear only after Generate. */
  const read = (id: string, name: string, draft: Draft) => {
    const complete = isMapComplete(draft.map);
    const { parts, skipped } = complete
      ? parseRows(draft.table, draft.map)
      : { parts: [], skipped: [] };
    changeSession((before) => withSource(before, { id, name, draft, skipped }, parts));
    setColumnsOf(id);
    if (!complete) setTab('columns');
    return parts.length;
  };

  /** The user changed what the parts are made of. */
  const changeParts = (parts: Part[], grain = session!.grainLock) =>
    changeSession({ ...session!, parts, grainLock: suggestedGrain(parts, grain) });

  /** Adds a file to the job; the same file name again replaces it. */
  const load = (table: Table, encoding: Encoding | null, file: string | null) => {
    setTab('elements');
    const name = file ?? t(locale, 'sources.pasted');
    const id = file === null ? `paste:${crypto.randomUUID()}` : `file:${file}`;
    const rows = read(id, name, {
      table,
      encoding,
      ...proposeMap(table, store.loadColumnMap()),
    });
    // With columns still to name there is nothing to report yet.
    if (rows > 0) joined(id, name, rows);
  };

  /** A designed box joins the job as a file does. */
  const loadDesign = (parts: Part[], grainLock: Record<string, boolean>) => {
    const name = `${t(locale, 'nav.design')}: ${box.name.trim() || t(locale, 'sources.box')}`;
    changeSession((before) =>
      withSource(
        before,
        { id: `design:${box.id}`, name, draft: null, skipped: [] },
        parts,
        grainLock,
      ),
    );
    joined(`design:${box.id}`, name, parts.length);
    showJob();
  };

  /** The composition joins the job as a file does. */
  const loadComposition = (parts: Part[], grainLock: Record<string, boolean>) => {
    const name = `${t(locale, 'nav.compose')}: ${composition.name.trim() || t(locale, 'sources.box')}`;
    changeSession((before) =>
      withSource(
        before,
        { id: `composition:${composition.id}`, name, draft: null, skipped: [] },
        parts,
        grainLock,
      ),
    );
    joined(`composition:${composition.id}`, name, parts.length);
    showJob();
  };

  /** Several designs join the job at once, each as a source of its own. */
  const loadBatches = (batches: Batch[]) => {
    changeSession((before) =>
      batches.reduce<Session | null>(
        (job, { id, name, parts, grainLock }) =>
          withSource(job, { id, name, draft: null, skipped: [] }, parts, grainLock),
        before,
      ),
    );
    const rows = batches.reduce((sum, batch) => sum + batch.parts.length, 0);
    announce(
      {
        text:
          batches.length === 1
            ? t(locale, 'notice.added', { name: batches[0]!.name, n: rows })
            : t(locale, 'notice.addedMany', { count: batches.length, n: rows }),
      },
      batches.map((batch) => batch.id),
    );
    showJob();
  };

  const saveWorkspace = async () => {
    const text = await workspaceText(library, store, { box, session, locale });
    download(new Blob([text], { type: 'application/json' }), 'stolash-workspace.json');
  };

  /** Takes up what a workspace file holds; says what happened. */
  const loadWorkspace = async (file: File): Promise<string | null> => {
    if (!window.confirm(t(locale, 'backup.confirm'))) return null;
    try {
      const opened = await openWorkspace(await file.text(), library, store);
      const language = store.loadLocale() ?? locale;
      setLocale(language);
      setSettings(store.loadSettings());
      setResets((n) => n + 1);
      setEditing(null);
      setBox(library.loadDraft() ?? box);
      setDefaults(library.loadDefaults());
      setShelf(loadShelf());
      history.clear();
      // A plain backup has no job in it, so the one at hand stays.
      if (opened.session !== undefined) {
        changeSession(opened.session);
        setSelfCut([]);
        setColumnsOf(null);
        setTab('elements');
      }
      return t(language, 'backup.restored', {
        boxes: opened.boxes,
        compositions: opened.compositions,
      });
    } catch (error) {
      console.error(error);
      return t(locale, 'backup.failed');
    }
  };

  const sources: Source[] = session?.sources ?? [];
  const shownColumns =
    sources.find((s) => s.id === columnsOf && s.draft) ?? sources.find((s) => s.draft);
  const skipped = sources.flatMap((source) =>
    source.skipped.map((row) =>
      sources.length > 1 ? { ...row, text: `${source.name}: ${row.text}` } : row,
    ),
  );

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

  /** Set while the lists are being worked out. */
  const [calculating, setCalculating] = useState(false);
  /** Shows the sign first: the work that follows holds the page until it is done. */
  const calculate = (change: () => void) => {
    setCalculating(true);
    afterPaint(() => {
      change();
      setCalculating(false);
    });
  };

  const generate = () => {
    const latest = [...sources].reverse().find((s) => s.draft);
    if (latest) void store.saveColumnMap(latest.draft!.map);
    calculate(() => {
      scrollToResults.current = true;
      changeSession(
        (before) => before && { ...before, generated: snapshot(before, settings), version: undefined },
      );
    });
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
  const busy = calculating || (!!generated && needsSolver && !solver && !solverFailed);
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
        key={`${locale}-${resets}-${synced}`}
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
            defaultEdgeLabel={settings.defaultEdgeLabel ?? undefined}
            grainLock={session.grainLock}
            parts={session.parts}
            sources={session.sources}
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
            settings={settings}
            onSettings={changeSettings}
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
    parameters('prices'),
    {
      id: 'columns',
      label: t(locale, 'setup.tab.columns'),
      content: () =>
        shownColumns ? (
          <div className="flex flex-col gap-3">
            {sources.filter((s) => s.draft).length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                {t(locale, 'sources.source')}
                <select
                  className="input"
                  value={shownColumns.id}
                  onChange={(event) => setColumnsOf(event.target.value)}
                >
                  {sources
                    .filter((s) => s.draft)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <ColumnsTab
              key={shownColumns.id}
              locale={locale}
              draft={shownColumns.draft!}
              onChange={(map) =>
                read(shownColumns.id, shownColumns.name, { ...shownColumns.draft!, map })
              }
            />
          </div>
        ) : session ? (
          <p className="muted">{t(locale, 'design.loaded')}</p>
        ) : (
          needsFile
        ),
    },
  ];

  return (
    <DefaultsContext.Provider value={defaults}>
      <div className="min-h-screen print:min-h-0">
        <header className="border-b border-slate-200 bg-white print:hidden">
          <div
            className={`mx-auto flex items-center justify-between px-4 py-3 ${page === 'cutLists' ? 'max-w-6xl' : 'max-w-[110rem]'}`}
          >
            <h1 className="text-xl font-semibold tracking-tight">
              <span aria-hidden="true" className="mr-2 text-indigo-600">
                ▤
              </span>
              {t(locale, 'app.title')}
            </h1>
            <nav className="ml-auto mr-3 flex gap-1">
              {(['cutLists', 'design', 'compose'] as const)
                .filter((id) => !(shared && id === 'design'))
                .map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-current={page === id ? 'page' : undefined}
                  className="btn aria-[current=page]:border-indigo-500 aria-[current=page]:bg-indigo-50"
                  onClick={() => {
                      setEditing(null);
                      setPage(id);
                    }}
                >
                  {t(locale, `nav.${id}`)}
                </button>
              ))}
            </nav>
            {cloud && (
              <div className="mr-3">
                <AccountMenu locale={locale} cloud={cloud} state={account} />
              </div>
            )}
            <HeaderMenu
              locale={locale}
              shared={shared}
              onLocaleChange={(next) => {
                setLocale(next);
                void store.saveLocale(next);
              }}
              onResetPreferences={() => {
                changeSettings({ ...FACTORY_SETTINGS });
                setResets((n) => n + 1);
              }}
              onClearSession={() => takeOut(null)}
              onOpenDefaults={() => setChoosingDefaults(true)}
              onSaveWorkspace={() => void saveWorkspace().catch(console.error)}
              onOpenWorkspace={loadWorkspace}
            />
          </div>
        </header>
        {shared && (
          <p
            role="status"
            className="mx-auto flex max-w-[110rem] flex-wrap items-center gap-3 bg-indigo-50 px-4 py-2 text-sm text-indigo-900 print:hidden"
          >
            {t(locale, 'shared.banner')}
            <a className="btn ml-auto" href={window.location.pathname}>
              {t(locale, 'shared.openApp')}
            </a>
          </p>
        )}
        <Notice locale={locale} notice={notice} onClose={closeNotice} />
        {account.conflicts.length > 0 && (
          <p
            role="status"
            className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 text-sm text-amber-800 print:hidden"
          >
            {t(locale, 'account.conflicts', { names: account.conflicts.join(', ') })}
            <button type="button" className="btn" onClick={() => cloud?.dismissConflicts()}>
              {t(locale, 'account.dismiss')}
            </button>
          </p>
        )}
        {busy && (
          // Wherever the page is scrolled to, as when strips are paired below the results.
          <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center print:hidden">
            <p className="flex items-center gap-3 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-medium text-white shadow-xl">
              <Spinner />
              {t(locale, 'generate.busy')}
            </p>
          </div>
        )}
        <DefaultsDialog
          locale={locale}
          open={choosingDefaults}
          onOpenChange={setChoosingDefaults}
          defaults={defaults}
          onChange={changeDefaults}
        />

        {page === 'design' && (
          <main className="mx-auto max-w-[110rem] p-4 print:max-w-none print:p-0">
            <DesignView
              key={`${locale}:${edited?.id ?? ''}:${synced}`}
              locale={locale}
              library={library}
              // A box of the composition is edited as it stands there, links applied.
              box={edited ? linkedBox(composition, edited) : box}
              onChange={
                edited
                  ? (next) => {
                    // All the changes of one visit are undone together.
                    history.record(visited.current);
                    visited.current = true;
                    changeComposition(editBox(composition, edited.id, next));
                  }
                  : changeBox
              }
              onMakeCutLists={loadDesign}
              onMakeMany={loadBatches}
              placed={
                edited && {
                  project: composition.name,
                  onDone: () => {
                    setEditing(null);
                    setPage('compose');
                  },
                }
              }
            />
          </main>
        )}

        {page === 'compose' && (
          <main className="mx-auto max-w-[110rem] p-4">
            <CompositionView
              key={synced}
              locale={locale}
              library={library}
              composition={composition}
              onChange={editComposition}
              history={history}
              readOnly={shared}
              actions={
                cloud && account.account === 'approved' ? (
                  <ShareButton locale={locale} sharing={cloud} composition={composition} />
                ) : null
              }
              onEdit={(id) => {
                visited.current = false;
                setEditing(id);
                setPage('design');
              }}
              onMakeCutLists={loadComposition}
              list={
                shared ? null : (
                  <CompositionList
                    locale={locale}
                    shelf={shelf}
                    onChange={changeShelf}
                    onMakeCutLists={loadBatches}
                  />
                )
              }
            />
          </main>
        )}

        <main hidden={page !== 'cutLists'} className="mx-auto flex max-w-6xl flex-col gap-6 p-4 print:block print:max-w-none print:p-0">
          <div className="flex flex-col gap-6 print:hidden">
            {/* A shared composition brings its own parts; nothing is imported beside it. */}
            {(!shared || session) && (
            <section className="card">
              <h2 className="step">
                <span>1</span>
                {t(locale, 'import.title')}
              </h2>
              {!shared && <ImportCard locale={locale} onLoad={load} />}
              {session && (
                <SourceList
                  locale={locale}
                  sources={session.sources}
                  parts={session.parts}
                  fresh={fresh}
                  onRemove={(id) =>
                    takeOut(withoutSource(session, id), session.sources.find((s) => s.id === id)?.name)
                  }
                  onClear={() => takeOut(null)}
                  closed={shared}
                />
              )}
            </section>
            )}

            <section className="card">
              <h2 className="step">
                <span>2</span>
                {t(locale, 'setup.title')}
              </h2>
              <Tabs tabs={setupTabs} active={tab} onChange={setTab} keepMounted />
            </section>

            <GenerateBar
              busy={busy} locale={locale} state={state} onGenerate={generate} />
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
                  settings={settings}
                  versions={versions}
                  selfCut={selfCut}
                  selected={result.id}
                  onSelect={(version) => changeSession({ ...session, version })}
                />
              </section>
              <Results
                locale={locale}
                settings={generated.settings}
                priceSettings={settings}
                result={result}
                selfCut={selfCut}
                onSelfCutChange={setSelfCut}
                skipped={skipped}
                grainLock={generated.grainLock}
                doubled={session.doubledGroups}
                onDoubledChange={(doubledGroups) =>
                  calculate(() => changeSession((before) => before && { ...before, doubledGroups }))
                }
              />
            </>
          )}
        </main>
      </div>
    </DefaultsContext.Provider>
  );
}
