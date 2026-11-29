// The saved compositions: which one is edited, and which are ticked to go together.
import { useRef, useState } from 'react';
import { t, type Locale } from '../../i18n';
import type { LibraryStore, Shelf } from '../../store/LibraryStore';
import { download } from '../../ui/export';
import { newComposition } from '../core/composition';
import { compositionBatch, compositionName, type Batch } from './batch';
import { BatchActions } from './BatchActions';

interface Props {
  locale: Locale;
  library: LibraryStore;
  shelf: Shelf;
  onChange: (shelf: Shelf) => void;
  onMakeCutLists: (batches: Batch[]) => void;
  /** Storage was written behind the screen's back. */
  onRestored: () => void;
}

export function CompositionList(props: Props) {
  const { locale, library, shelf, onChange } = props;
  const [ticked, setTicked] = useState<string[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { list, current } = shelf;
  const names = new Map(list.map((c, i) => [c.id, compositionName(locale, c, i)]));
  const chosen = list.filter((c) => ticked.includes(c.id));

  const add = (copy?: boolean) => {
    const id = crypto.randomUUID();
    const from = list.find((c) => c.id === current)!;
    const made = copy
      ? {
          ...structuredClone(from),
          id,
          name: t(locale, 'compose.copyOf', { name: names.get(current)! }),
        }
      : newComposition(id);
    onChange({ current: id, list: [...list, made] });
  };

  const remove = () => {
    if (!window.confirm(t(locale, 'compose.confirmDelete', { name: names.get(current)! }))) return;
    const left = list.filter((c) => c.id !== current);
    // There is always one to work on.
    const next = left.length > 0 ? left : [newComposition(crypto.randomUUID())];
    const index = Math.max(0, list.findIndex((c) => c.id === current) - 1);
    onChange({ current: next[index]!.id, list: next });
  };

  const backUp = () =>
    void library.backup().then((text) => {
      download(new Blob([text], { type: 'application/json' }), 'stolash-backup.json');
    });

  const restore = async (chosenFile: File) => {
    if (!window.confirm(t(locale, 'backup.confirm'))) return;
    try {
      const counts = await library.restoreBackup(await chosenFile.text());
      setMessage(t(locale, 'backup.restored', counts));
      props.onRestored();
    } catch (error) {
      console.error(error);
      setMessage(t(locale, 'backup.failed'));
    }
  };

  return (
    <section className="card" aria-label={t(locale, 'compose.list')}>
      <h2 className="font-semibold">{t(locale, 'compose.list')}</h2>
      <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
        {list.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-1">
            <input
              type="checkbox"
              aria-label={t(locale, 'batch.tick', { name: names.get(c.id)! })}
              checked={ticked.includes(c.id)}
              onChange={(event) =>
                setTicked(
                  event.target.checked ? [...ticked, c.id] : ticked.filter((id) => id !== c.id),
                )
              }
            />
            <button
              type="button"
              aria-current={c.id === current || undefined}
              className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm aria-[current]:font-semibold aria-[current]:text-indigo-700"
              onClick={() => onChange({ ...shelf, current: c.id })}
            >
              {names.get(c.id)}
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => add()}>
          {t(locale, 'compose.new')}
        </button>
        <button type="button" className="btn" onClick={() => add(true)}>
          {t(locale, 'compose.copy')}
        </button>
        <button type="button" className="btn text-red-700" onClick={remove}>
          {t(locale, 'compose.delete')}
        </button>
      </div>
      {chosen.length > 0 ? (
        <BatchActions
          locale={locale}
          batches={chosen.map((c) => compositionBatch(locale, c, names.get(c.id)!))}
          onMakeCutLists={props.onMakeCutLists}
        />
      ) : (
        <p className="muted">{t(locale, 'compose.tickHint')}</p>
      )}
      <details>
        <summary className="muted cursor-pointer">{t(locale, 'backup.title')}</summary>
        <div className="mt-2 flex flex-col gap-2">
          <p className="muted">{t(locale, 'backup.hint')}</p>
          <button type="button" className="btn" onClick={backUp}>
            {t(locale, 'backup.save')}
          </button>
          <button type="button" className="btn" onClick={() => file.current!.click()}>
            {t(locale, 'backup.restore')}
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label={t(locale, 'backup.file')}
            onChange={(event) => {
              const picked = event.target.files?.[0];
              // The same file may be picked again.
              event.target.value = '';
              if (picked) void restore(picked);
            }}
          />
          {message && (
            <p role="status" className="muted">
              {message}
            </p>
          )}
        </div>
      </details>
    </section>
  );
}
