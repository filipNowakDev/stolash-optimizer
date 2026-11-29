import { useEffect, useRef, useState } from 'react';
import { t, type Locale } from '../../i18n';
import type { LibraryStore } from '../../store/LibraryStore';
import { formatNumber } from '../../ui/format';
import {
  sameDesign,
  type Box,
} from '../core/box';
import { FACTORY_DEFAULTS, startBox, type Start } from '../core/defaults';
import { useDefaults } from './defaultsContext';
import { boxBatch, type Batch } from './batch';
import { BatchActions } from './BatchActions';

interface Props {
  locale: Locale;
  library: LibraryStore;
  box: Box;
  valid: boolean;
  onChange: (box: Box) => void;
  /** Another box took the editor over. */
  onOpen: (box: Box) => void;
  /** Sends several saved boxes to the cut lists. */
  onMakeMany: (batches: Batch[]) => void;
}

export function Library({ locale, library, box, valid, onChange, onOpen, onMakeMany }: Props) {
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [failed, setFailed] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    void library.list().then(setBoxes);
  }, [library]);

  const saved = boxes.find((b) => b.id === box.id);
  const chosen = boxes.filter((b) => ticked.includes(b.id));
  const defaults = useDefaults();
  const names = { divider: t(locale, 'wardrobe.divider'), plinth: t(locale, 'wardrobe.plinth') };
  const start = (kind: Start, id: string) => startBox(kind, id, names, defaults);
  // An untouched starting point is nothing to lose.
  // Made with the factory values too, in case the defaults changed since.
  const kinds: Start[] = box.template === 'custom' ? ['custom', 'open', 'wardrobe'] : ['cabinet', 'corner'];
  const starts = kinds.flatMap((kind) => [
    start(kind, box.id),
    startBox(kind, box.id, names, FACTORY_DEFAULTS),
  ]);
  const unsaved = saved ? !sameDesign(box, saved) : !starts.some((s) => sameDesign(box, s));
  const savable = valid && box.name.trim() !== '';

  const change = async (action: () => Promise<void>) => {
    try {
      await action();
      setFailed(false);
    } catch (error) {
      // Storage may be full or blocked.
      console.error(error);
      setFailed(true);
    }
    setBoxes(await library.list());
  };
  const save = (next: Box) =>
    void change(async () => {
      await library.save(next);
      onChange(next);
    });

  const open = (next: Box) => {
    if (unsaved && !window.confirm(t(locale, 'library.discard'))) return;
    if (menu.current) menu.current.open = false;
    onOpen(next);
  };

  return (
    <section className="card">
      <h2 className="font-semibold">{t(locale, 'library.title')}</h2>
      <label className="field">
        {t(locale, 'library.name')}
        <input
          className="input w-full"
          value={box.name}
          onChange={(event) => onChange({ ...box, name: event.target.value })}
        />
      </label>
      <div className="flex flex-wrap items-start gap-2">
        <button type="button" className="btn" disabled={!savable} onClick={() => save(box)}>
          {t(locale, 'library.save')}
        </button>
        {saved && (
          <button
            type="button"
            className="btn"
            disabled={!savable}
            onClick={() => save({ ...box, id: crypto.randomUUID() })}
          >
            {t(locale, 'library.saveAsNew')}
          </button>
        )}
        <details ref={menu} className="min-w-0 flex-1 open:basis-full">
          <summary className="btn w-full">{t(locale, 'library.start')}</summary>
          <div className="mt-2 flex flex-col gap-2">
            <button type="button" className="btn" onClick={() => open(start('cabinet', crypto.randomUUID()))}>
              {t(locale, 'library.new')}
            </button>
            <button type="button" className="btn" onClick={() => open(start('open', crypto.randomUUID()))}>
              {t(locale, 'library.newOpen')}
            </button>
            <button type="button" className="btn" onClick={() => open(start('custom', crypto.randomUUID()))}>
              {t(locale, 'library.newCustom')}
            </button>
            <button type="button" className="btn" onClick={() => open(start('wardrobe', crypto.randomUUID()))}>
              {t(locale, 'library.newWardrobe')}
            </button>
            <button type="button" className="btn" onClick={() => open(start('corner', crypto.randomUUID()))}>
              {t(locale, 'library.newCorner')}
            </button>
          </div>
        </details>
      </div>
      <p role="status" className="muted">
        {failed
          ? t(locale, 'library.failed')
          : saved && !unsaved
            ? t(locale, 'library.saved')
            : t(locale, box.name.trim() ? 'library.unsaved' : 'library.needName')}
      </p>
      {boxes.length === 0 ? (
        <p className="muted">{t(locale, 'library.empty')}</p>
      ) : (
        <>
        <label className="check">
          <input
            type="checkbox"
            checked={chosen.length === boxes.length}
            onChange={(event) => setTicked(event.target.checked ? boxes.map((b) => b.id) : [])}
          />
          {t(locale, 'batch.all')}
        </label>
        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
          {boxes.map((item) => (
            <li key={item.id} className="flex items-center gap-2 py-2">
              <input
                type="checkbox"
                aria-label={t(locale, 'batch.tick', { name: item.name })}
                checked={ticked.includes(item.id)}
                onChange={(event) =>
                  setTicked(
                    event.target.checked
                      ? [...ticked, item.id]
                      : ticked.filter((id) => id !== item.id),
                  )
                }
              />
              <button
                type="button"
                aria-current={item.id === box.id || undefined}
                className="min-w-0 flex-1 cursor-pointer text-left text-sm aria-[current]:font-semibold aria-[current]:text-indigo-700"
                onClick={() => open(item)}
              >
                <span className="block truncate">{item.name}</span>
                <span className="muted">
                  {[item.params.W, item.params.H, item.params.D]
                    .map((v) => formatNumber(locale, v))
                    .join(' × ')}
                  {item.template === 'custom' && ` · ${t(locale, 'library.custom')}`}
                </span>
              </button>
              <button
                type="button"
                className="btn text-red-700"
                aria-label={`${t(locale, 'library.delete')}: ${item.name}`}
                onClick={() => {
                  if (!window.confirm(t(locale, 'library.confirmDelete', { name: item.name }))) return;
                  void change(() => library.remove(item.id));
                }}
              >
                {t(locale, 'library.delete')}
              </button>
            </li>
          ))}
        </ul>
        {chosen.length > 0 && (
          <>
            <BatchActions
              locale={locale}
              batches={chosen.map((b) => boxBatch(locale, b))}
              onMakeCutLists={onMakeMany}
            />
            <button
              type="button"
              className="btn text-red-700"
              onClick={() => {
                if (!window.confirm(t(locale, 'library.confirmDeleteMany', { n: chosen.length })))
                  return;
                void change(async () => {
                  for (const item of chosen) await library.remove(item.id);
                });
                setTicked([]);
              }}
            >
              {t(locale, 'library.deleteTicked')}
            </button>
          </>
        )}
        </>
      )}
    </section>
  );
}
