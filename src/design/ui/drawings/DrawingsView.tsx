// The printable set for a box, over the whole window.
import { t, type Locale } from '../../../i18n';
import type { Board } from '../../core/cabinet';
import type { Names } from '../../core/toParts';
import { PrintSet } from './PrintSet';

interface Props {
  locale: Locale;
  name: string;
  /** The composition the box stands in, if it does. */
  project: string;
  size: { W: number; H: number; D: number };
  /** Everything built, legs included. */
  boards: Board[];
  names: Names;
  onClose: () => void;
}

export default function DrawingsView({ locale, name, project, size, boards, names, onClose }: Props) {
  const box = { key: 'box', name: name.trim() || t(locale, 'sources.box'), size, boards, names };
  return (
    <PrintSet locale={locale} projects={[{ key: 'box', title: project, boxes: [box] }]} onClose={onClose} />
  );
}
