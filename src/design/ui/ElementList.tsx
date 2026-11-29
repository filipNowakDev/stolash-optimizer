// The elements of a custom box: pick, rename in place, reorder and delete. Their
// order here is the order of the parts in the cut list.
import { useRef, useState, type ReactNode } from 'react';
import { t, type Locale } from '../../i18n';
import type { CustomBox } from '../core/box';
import { deleteBoard } from '../core/compartments';
import {
  AXES,
  fitShelf,
  newBoard,
  type CustomBoard,
  type CustomError,
} from '../core/custom';
import { boardLabels } from './labels';

/** A single board, or the boards of one drawer, which move and go together. */
type Unit = { key: string; drawer: boolean; boards: CustomBoard[] };

function units(boards: CustomBoard[]): Unit[] {
  const result: Unit[] = [];
  const drawers = new Map<string, Unit>();
  for (const board of boards) {
    if (!board.drawer) {
      result.push({ key: board.id, drawer: false, boards: [board] });
      continue;
    }
    let unit = drawers.get(board.drawer);
    if (!unit) {
      unit = { key: board.drawer, drawer: true, boards: [] };
      drawers.set(board.drawer, unit);
      result.push(unit);
    }
    unit.boards.push(board);
  }
  return result;
}

const ICON =
  'cursor-pointer rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:cursor-default disabled:opacity-30';

interface Props {
  locale: Locale;
  box: CustomBox;
  errors: CustomError[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onChange: (box: CustomBox) => void;
}

export function ElementList({ locale, box, errors, selected, onSelect, onChange }: Props) {
  const { params, boards } = box;
  const labels = boardLabels(locale, boards);
  const list = units(boards);
  const [renaming, setRenaming] = useState<{ id: string; text: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const dragged = useRef<number | null>(null);
  const abandoned = useRef(false);

  const change = (next: CustomBoard[]) => onChange({ ...box, boards: next });

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= list.length) return;
    const next = [...list];
    next.splice(to, 0, ...next.splice(from, 1));
    change(next.flatMap((unit) => unit.boards));
  };

  const rename = () => {
    const edit = renaming;
    setRenaming(null);
    if (!edit || abandoned.current) return;
    const board = boards.find((b) => b.id === edit.id);
    const name = edit.text.trim();
    if (!board || name === (board.name ?? '')) return;
    // Cleared, a board goes back to being called after what it is.
    const { name: _, ...unnamed } = board;
    change(boards.map((b) => (b.id !== board.id ? b : name ? { ...board, name } : unnamed)));
  };

  const startRename = (board: CustomBoard) => {
    abandoned.current = false;
    setRenaming({ id: board.id, text: board.name ?? labels.get(board.id)! });
  };

  const remove = (id: string) => {
    onSelect(null);
    change(deleteBoard(params, boards, id));
  };

  const row = (board: CustomBoard, actions: ReactNode, handle: ReactNode) => {
    const label = labels.get(board.id)!;
    const broken = errors.some((e) => e.board === board.id);
    return (
      <div
        className={`group flex items-center gap-1 rounded px-1 ${board.id === selected ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
      >
        {handle}
        {renaming?.id === board.id ? (
          <input
            autoFocus
            aria-label={t(locale, 'elements.newName')}
            className="input min-w-0 flex-1 py-0.5 text-sm"
            value={renaming.text}
            onFocus={(event) => event.target.select()}
            onChange={(event) => setRenaming({ id: board.id, text: event.target.value })}
            onBlur={rename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') rename();
              if (event.key === 'Escape') {
                abandoned.current = true;
                setRenaming(null);
              }
            }}
          />
        ) : (
          <button
            type="button"
            aria-pressed={board.id === selected}
            className="min-w-0 flex-1 cursor-pointer truncate py-1 text-left text-sm aria-pressed:font-semibold aria-pressed:text-indigo-700"
            title={t(locale, 'elements.renameHint')}
            onClick={() => onSelect(board.id)}
            onDoubleClick={() => !board.hardware && startRename(board)}
          >
            {label}
          </button>
        )}
        {board.removable && <span className="muted shrink-0">{t(locale, 'elements.removable')}</span>}
        {broken && <span className="font-bold text-red-700">!</span>}
        <span
          className={`flex shrink-0 text-sm ${board.id === selected ? '' : 'opacity-0 group-focus-within:opacity-100 group-hover:opacity-100'}`}
        >
          {!board.hardware && (
            <button
              type="button"
              className={ICON}
              aria-label={t(locale, 'elements.rename', { name: label })}
              title={t(locale, 'elements.rename', { name: label })}
              onClick={() => startRename(board)}
            >
              ✎
            </button>
          )}
          {actions}
        </span>
      </div>
    );
  };

  const arrows = (index: number, name: string) => (
    <>
      {(
        [
          ['up', -1, '↑'],
          ['down', 1, '↓'],
        ] as const
      ).map(([way, by, arrow]) => (
        <button
          key={way}
          type="button"
          className={ICON}
          aria-label={t(locale, `elements.${way}`, { name })}
          title={t(locale, `elements.${way}`, { name })}
          disabled={index + by < 0 || index + by >= list.length}
          onClick={() => move(index, index + by)}
        >
          {arrow}
        </button>
      ))}
    </>
  );

  const cross = (id: string, name: string) => (
    <button
      type="button"
      className={`${ICON} hover:text-red-700`}
      aria-label={t(locale, 'elements.delete', { name })}
      title={t(locale, 'elements.delete', { name })}
      onClick={() => remove(id)}
    >
      ✕
    </button>
  );

  const handle = (
    <span aria-hidden className="cursor-grab px-0.5 text-slate-400 select-none">
      ⠿
    </span>
  );

  let drawers = 0;

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {AXES.map((axis) => (
          <button
            key={axis}
            type="button"
            className="btn"
            onClick={() => {
              const fresh = newBoard(crypto.randomUUID(), axis);
              change([...boards, axis === 'y' ? fitShelf(params, boards, fresh) : fresh]);
              onSelect(fresh.id);
            }}
          >
            {t(locale, `custom.add.${axis}`)}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="muted">{t(locale, 'custom.empty')}</p>
      ) : (
        <ul aria-label={t(locale, 'custom.boards')} className="max-h-[28rem] overflow-y-auto">
          {list.map((unit, index) => {
            const first = unit.boards[0]!;
            const open =
              expanded === unit.key || unit.boards.some((b) => b.id === selected);
            let content: ReactNode;
            if (!unit.drawer) {
              content = row(
                first,
                <>
                  {arrows(index, labels.get(first.id)!)}
                  {cross(first.id, labels.get(first.id)!)}
                </>,
                handle,
              );
            } else {
              const name = t(locale, 'elements.drawer', { n: ++drawers });
              const system = unit.boards.find((b) => b.hardware && b.name)?.name;
              content = (
                <>
                  <div className="group flex items-center gap-1 rounded px-1 hover:bg-slate-50">
                    {handle}
                    <button
                      type="button"
                      aria-expanded={open}
                      className="min-w-0 flex-1 cursor-pointer truncate py-1 text-left text-sm"
                      onClick={() => {
                        setExpanded(open ? null : unit.key);
                        if (open) onSelect(null);
                      }}
                    >
                      <span aria-hidden>{open ? '▾' : '▸'} </span>
                      {name}
                      {system && <span className="muted"> · {system}</span>}
                    </button>
                    <span className="flex shrink-0 text-sm opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                      {arrows(index, name)}
                      {cross(first.id, name)}
                    </span>
                  </div>
                  {open && (
                    <ul className="ml-5 border-l border-slate-200 pl-1">
                      {unit.boards.map((board) => (
                        <li key={board.id}>{row(board, null, null)}</li>
                      ))}
                    </ul>
                  )}
                </>
              );
            }
            return (
              <li
                key={unit.key}
                draggable={renaming === null}
                onDragStart={(event) => {
                  dragged.current = index;
                  event.dataTransfer?.setData('text/plain', unit.key);
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragged.current !== null) move(dragged.current, index);
                  dragged.current = null;
                }}
                onDragEnd={() => (dragged.current = null)}
              >
                {content}
              </li>
            );
          })}
        </ul>
      )}
      {errors
        .filter((e) => e.board)
        .map((error) => (
          <p key={`${error.board}:${error.axis}`} role="alert" className="text-sm text-red-700">
            {labels.get(error.board!)}: {t(locale, `custom.invalid.${error.reason}`)}
          </p>
        ))}
    </>
  );
}
