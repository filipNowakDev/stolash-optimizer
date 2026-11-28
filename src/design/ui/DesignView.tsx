import { Component, lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Part } from '../../core/types';
import { t, type Locale, type MessageId } from '../../i18n';
import type { LibraryStore } from '../../store/LibraryStore';
import { formatNumber } from '../../ui/format';
import { parseInput } from '../../ui/validate';
import {
  buildCabinet,
  CHOICES,
  type Board,
  type CarcassParams,
  type NumericParam,
} from '../core/cabinet';
import type { Box } from '../core/box';
import { grainLocks, toParts, type Names } from '../core/toParts';
import { Library } from './Library';
import type { View } from './Preview3D';

const Preview3D = lazy(() => import('./Preview3D'));

/** The 3D view may fail to load; the form and board list still work. */
class PreviewBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const SIZES: [NumericParam, number, number][] = [
  ['W', 200, 1500],
  ['H', 200, 2500],
  ['D', 150, 800],
];

type ChoiceKey = keyof typeof CHOICES;
type Field = ChoiceKey | NumericParam;

const GROUPS: { id: 'construction' | 'back' | 'shelves' | 'fronts'; fields: Field[] }[] = [
  { id: 'construction', fields: ['joint', 'topStyle', 'railDepth', 'T'] },
  { id: 'back', fields: ['back', 'Tb', 'backMargin', 'grooveDepth', 'grooveOffset', 'backClearance'] },
  { id: 'shelves', fields: ['shelves', 'shelfType', 'shelfClearance', 'shelfSetback'] },
  { id: 'fronts', fields: ['doors', 'doorMount', 'Tf', 'reveal', 'doorGap'] },
];

/** Fields that mean nothing with the current choices are left out. */
const applies = (field: Field, p: CarcassParams) => {
  if (field === 'railDepth') return p.topStyle === 'rails';
  if (field === 'backMargin') return p.back === 'overlay';
  if (field === 'grooveDepth' || field === 'grooveOffset' || field === 'backClearance')
    return p.back === 'groove';
  if (field === 'shelfClearance') return p.shelfType === 'adjustable';
  return true;
};

const isChoice = (field: Field): field is ChoiceKey => field in CHOICES;

const namesFor = (locale: Locale, boxName: string): Names => {
  const name = (id: MessageId) => t(locale, id);
  const prefix = boxName.trim() && `${boxName.trim()} – `;
  return {
    roles: {
      side: prefix + name('design.role.side'),
      top: prefix + name('design.role.top'),
      bottom: prefix + name('design.role.bottom'),
      rail: prefix + name('design.role.rail'),
      shelf: prefix + name('design.role.shelf'),
      back: prefix + name('design.role.back'),
      door: prefix + name('design.role.door'),
    },
    materials: {
      carcass: name('design.material.carcass'),
      front: name('design.material.front'),
      back: name('design.material.back'),
    },
  };
};

interface Props {
  locale: Locale;
  library: LibraryStore;
  box: Box;
  onChange: (box: Box) => void;
  onMakeCutLists: (parts: Part[], grainLock: Record<string, boolean>) => void;
}

export function DesignView({ locale, library, box, onChange, onMakeCutLists }: Props) {
  const { params } = box;
  const changeParams = (next: CarcassParams) => onChange({ ...box, params: next });
  const [drafts, setDrafts] = useState<Partial<Record<NumericParam, string>>>({});
  const [selectedRow, setSelectedRow] = useState<number | null>(null);
  const [view, setView] = useState<{ name: View; turn: number }>({ name: 'angle', turn: 0 });
  const [hideFronts, setHideFronts] = useState(false);

  const built = useMemo(() => buildCabinet(params), [params]);
  // An invalid value keeps the last cabinet that could be built on screen.
  const lastBoards = useRef<Board[]>([]);
  if (built.boards) lastBoards.current = built.boards;
  const boards = lastBoards.current;

  // A field holding text that is not a number blocks the cut lists too.
  const unread = Object.values(drafts).some((text) => parseInput(text) === null);
  const valid = built.boards !== null && !unread;
  const names = namesFor(locale, box.name);
  const parts = toParts(boards, names);
  const selected = (selectedRow !== null && parts[selectedRow]?.boardIds) || [];
  const shown = useMemo(
    () => (hideFronts ? boards.filter((b) => b.role !== 'door') : boards),
    [boards, hideFronts],
  );
  const selectedKey = selected.join();
  const stableSelected = useMemo(() => (selectedKey ? selectedKey.split(',') : []), [selectedKey]);

  const text = (field: NumericParam) => drafts[field] ?? formatNumber(locale, params[field]);
  const type = (field: NumericParam, value: string) => {
    setDrafts((d) => ({ ...d, [field]: value }));
    const number = parseInput(value);
    if (number !== null) changeParams({ ...params, [field]: number });
  };
  const error = (field: NumericParam) => {
    const draft = drafts[field];
    if (draft !== undefined && parseInput(draft) === null) return t(locale, 'invalid.nonNegative');
    const found = built.errors.find((e) => e.field === field);
    return found ? t(locale, `design.invalid.${found.reason}`) : null;
  };

  const numberField = (field: NumericParam) => {
    const message = error(field);
    return (
      <label key={field} className="field">
        {t(locale, `design.${field}`)}
        <input
          inputMode="decimal"
          className="input w-full"
          aria-invalid={message !== null}
          value={text(field)}
          onChange={(event) => type(field, event.target.value)}
        />
        {message && <span className="font-normal text-red-700">{message}</span>}
      </label>
    );
  };

  const choiceField = (field: ChoiceKey) => (
    <label key={field} className="field">
      {t(locale, `design.${field}`)}
      <select
        className="input"
        value={params[field]}
        onChange={(event) => changeParams({ ...params, [field]: event.target.value })}
      >
        {CHOICES[field].map((value) => (
          <option key={value} value={value}>
            {t(locale, `design.${field}.${value}` as MessageId)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <div className="flex flex-col gap-6 self-start">
      <Library
        locale={locale}
        library={library}
        box={box}
        valid={valid}
        onChange={onChange}
        onOpen={(next) => {
          // Text typed for the box being left does not carry over.
          setDrafts({});
          setSelectedRow(null);
          lastBoards.current = [];
          onChange(next);
          setView({ name: 'angle', turn: view.turn + 1 });
        }}
      />
      <section className="card">
        {SIZES.map(([field, min, max]) => (
          <div key={field} className="flex flex-col gap-1">
            {numberField(field)}
            <input
              type="range"
              min={min}
              max={max}
              aria-label={`${t(locale, `design.${field}`)} (${t(locale, 'design.slider')})`}
              className="accent-indigo-600"
              value={params[field]}
              onChange={(event) => type(field, event.target.value)}
            />
          </div>
        ))}
        {GROUPS.map(({ id, fields }) => (
          <fieldset key={id} className="grid grid-cols-2 items-start gap-3">
            <legend className="mb-2 font-semibold">{t(locale, `design.group.${id}`)}</legend>
            {fields
              .filter((field) => applies(field, params))
              .map((field) => (isChoice(field) ? choiceField(field) : numberField(field)))}
          </fieldset>
        ))}
      </section>
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <section className="card">
          <div className="flex flex-wrap items-center gap-2">
            {(['angle', 'front', 'side', 'top'] as const).map((name) => (
              <button
                key={name}
                type="button"
                className="btn"
                onClick={() => setView({ name, turn: view.turn + 1 })}
              >
                {t(locale, `design.view.${name}`)}
              </button>
            ))}
            <label className="check ml-auto">
              <input
                type="checkbox"
                checked={hideFronts}
                onChange={(event) => setHideFronts(event.target.checked)}
              />
              {t(locale, 'design.hideFronts')}
            </label>
          </div>
          <PreviewBoundary fallback={<p className="muted">{t(locale, 'design.noPreview')}</p>}>
            <Suspense fallback={<div className="h-[28rem] rounded-lg bg-slate-100" />}>
              <Preview3D
                boards={shown}
                selected={stableSelected}
                view={view}
                fallback={t(locale, 'design.noPreview')}
              />
            </Suspense>
          </PreviewBoundary>
        </section>

        <section className="card">
          <div className="overflow-x-auto">
            <table className="data w-full">
              <thead>
                <tr>
                  {(['name', 'material', 'thickness', 'length', 'width', 'quantity'] as const).map(
                    (role) => (
                      <th key={role}>{t(locale, `role.${role}`)}</th>
                    ),
                  )}
                  <th>{t(locale, 'design.banded')}</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((part, i) => (
                  <tr key={part.boardIds[0]} className={i === selectedRow ? 'font-semibold' : ''}>
                    <td>
                      <button
                        type="button"
                        className="cursor-pointer underline decoration-dotted"
                        aria-pressed={i === selectedRow}
                        onClick={() => setSelectedRow(i === selectedRow ? null : i)}
                      >
                        {part.name}
                      </button>
                    </td>
                    <td>{part.material}</td>
                    <td>{formatNumber(locale, part.thickness!)}</td>
                    <td>{formatNumber(locale, part.length)}</td>
                    <td>{formatNumber(locale, part.width)}</td>
                    <td>{part.quantity}</td>
                    <td>
                      {Object.keys(part.edges)
                        .map((edge) => t(locale, `edge.${edge}` as MessageId))
                        .join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {params.back === 'groove' && (
            <p className="muted">
              {t(locale, 'design.grooveNote', {
                depth: formatNumber(locale, params.grooveDepth),
                offset: formatNumber(locale, params.grooveOffset),
              })}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary self-start"
            disabled={!valid}
            onClick={() =>
              onMakeCutLists(
                parts.map(({ boardIds: _, ...part }) => part),
                grainLocks(names),
              )
            }
          >
            {t(locale, 'design.make')}
          </button>
        </section>
      </div>
    </div>
  );
}
