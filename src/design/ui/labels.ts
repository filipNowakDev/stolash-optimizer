import { t, type Locale } from '../../i18n';
import type { CustomBoard } from '../core/custom';

type Named = Pick<CustomBoard, 'id' | 'role' | 'name' | 'item'>;

/** Board labels for lists: the name or role, numbered when several share it. */
export function boardLabels(locale: Locale, boards: Named[]): Map<string, string> {
  const base = (b: Named) =>
    b.name?.trim() || t(locale, b.item ? `hw.item.${b.item}` : `design.role.${b.role}`);
  const seen = new Map<string, number>();
  return new Map(
    boards.map((board) => {
      const name = base(board);
      const n = (seen.get(name) ?? 0) + 1;
      seen.set(name, n);
      const shared = boards.filter((b) => base(b) === name).length > 1;
      return [board.id, shared ? `${name} ${n}` : name];
    }),
  );
}
