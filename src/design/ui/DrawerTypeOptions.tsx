// The options of a drawer kind menu, with each maker's kinds grouped.
import { t, type Locale } from '../../i18n';
import type { DrawerType } from '../core/drawerType';

export function DrawerTypeOptions({ locale, types }: { locale: Locale; types: DrawerType[] }) {
  const option = (type: DrawerType) => (
    <option key={type.id} value={type.id}>
      {type.name ?? t(locale, 'fill.system.board')}
    </option>
  );
  const makers = [...new Set(types.flatMap((type) => (type.maker ? [type.maker] : [])))];
  return (
    <>
      {types.filter((type) => !type.maker).map(option)}
      {makers.map((maker) => (
        <optgroup key={maker} label={maker}>
          {types.filter((type) => type.maker === maker).map(option)}
        </optgroup>
      ))}
    </>
  );
}
