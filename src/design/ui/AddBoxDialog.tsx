// Chooses what to put into the composition: a box of the library, or a new one.
import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../../components/ui/dialog';
import { t, type Locale } from '../../i18n';
import type { LibraryStore } from '../../store/LibraryStore';
import { formatNumber } from '../../ui/format';
import { newBox, newCornerBox, newOpenCabinet, type Box } from '../core/box';
import { newWardrobe } from '../core/wardrobe';

interface Props {
  locale: Locale;
  library: LibraryStore;
  /** `sourceId` is the library box copied, when it was one. */
  onAdd: (box: Box, sourceId?: string) => void;
}

export function AddBoxDialog({ locale, library, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<Box[]>([]);
  const add = (box: Box, sourceId?: string) => {
    onAdd(box, sourceId);
    setOpen(false);
  };

  const named = (box: Box, name: string): Box => ({ ...box, name });
  const starts: { label: string; make: () => Box }[] = [
    { label: t(locale, 'library.new'), make: () => newBox('') },
    { label: t(locale, 'library.newOpen'), make: () => newOpenCabinet('') },
    {
      label: t(locale, 'library.newWardrobe'),
      make: () =>
        newWardrobe('', {
          divider: t(locale, 'wardrobe.divider'),
          plinth: t(locale, 'wardrobe.plinth'),
        }),
    },
    { label: t(locale, 'library.newCorner'), make: () => newCornerBox('') },
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Read each time: the library changes on the other screen.
        if (next) void library.list().then(setSaved);
      }}
    >
      <DialogTrigger asChild>
        <button type="button" className="btn btn-primary">
          {t(locale, 'compose.add')}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{t(locale, 'compose.add')}</DialogTitle>
        <DialogDescription>{t(locale, 'compose.addHint')}</DialogDescription>
        <h3 className="text-sm font-semibold">{t(locale, 'library.title')}</h3>
        {saved.length === 0 ? (
          <p className="muted">{t(locale, 'library.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {saved.map((box) => (
              <li key={box.id}>
                <button type="button" className="btn w-full justify-between gap-3" onClick={() => add(box, box.id)}>
                  <span className="truncate">{box.name}</span>
                  <span className="muted">
                    {[box.params.W, box.params.H, box.params.D]
                      .map((v) => formatNumber(locale, v))
                      .join(' × ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <h3 className="text-sm font-semibold">{t(locale, 'compose.starts')}</h3>
        <div className="grid grid-cols-2 gap-2">
          {starts.map(({ label, make }) => (
            <button
              key={label}
              type="button"
              className="btn"
              onClick={() => add(named(make(), ''))}
            >
              {label}
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
