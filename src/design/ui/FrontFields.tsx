// One door or drawer front's own handle and material; left alone, the box's.
import { t, type Locale } from '../../i18n';
import type { FrontOptions } from '../core/fronts';
import { HandleFields } from './HandleFields';
import { SurfaceFields } from './SurfaceFields';

interface Props {
  locale: Locale;
  /** The front's name, put before each field's. */
  name: string;
  options: FrontOptions | undefined;
  drawer: boolean;
  onChange: (part: Partial<FrontOptions>) => void;
}

export function FrontFields({ locale, name, options, drawer, onChange }: Props) {
  return (
    <div className="flex flex-col gap-2">
      <HandleFields
        locale={locale}
        name={name}
        value={options?.handle}
        unset={t(locale, 'handle.asBox')}
        drawer={drawer}
        onChange={(handle) => onChange({ handle })}
      />
      <SurfaceFields
        locale={locale}
        name={name}
        value={options?.surface}
        unset={t(locale, 'handle.materialAsBox')}
        onChange={(surface) => onChange({ surface })}
      />
    </div>
  );
}
