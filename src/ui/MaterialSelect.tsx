// One part's material: picked from those in the job, or typed when it is another.
import { useState } from 'react';
import { t, type Locale } from '../i18n';
import { MaterialInput } from './MaterialInput';

/** A value no material name can take: names are trimmed. */
const OTHER = ' other';

interface Props {
  locale: Locale;
  label: string;
  value: string;
  /** The materials in the job. */
  materials: string[];
  /** What the part without a material is called. */
  placeholder: string;
  onCommit: (value: string) => void;
}

export function MaterialSelect({ locale, label, value, materials, placeholder, onCommit }: Props) {
  const [typing, setTyping] = useState(false);
  if (typing)
    return (
      <span
        // Leaving the field ends the typing, whether a name was taken or not.
        onBlur={() => setTyping(false)}
        onKeyDown={(event) => event.key === 'Escape' && setTyping(false)}
      >
        <MaterialInput
          label={label}
          value=""
          placeholder={t(locale, 'parts.newMaterial')}
          onCommit={(material) => {
            setTyping(false);
            if (material) onCommit(material);
          }}
        />
      </span>
    );
  return (
    <select
      className="input w-full min-w-60 py-0.5"
      aria-label={label}
      value={value}
      onChange={(event) =>
        event.target.value === OTHER ? setTyping(true) : onCommit(event.target.value)
      }
    >
      <option value="">{placeholder}</option>
      {materials.map((material) => (
        <option key={material} value={material}>
          {material}
        </option>
      ))}
      <option value={OTHER}>{t(locale, 'parts.otherMaterial')}</option>
    </select>
  );
}
