// A material name that can be changed. It is taken over on Enter or on leaving the
// field, so that parts are not regrouped at every letter.
import { useState } from 'react';

interface Props {
  label: string;
  value: string;
  /** Shown when there is no name. */
  placeholder: string;
  list?: string;
  onCommit: (value: string) => void;
}

export function MaterialInput({ label, value, placeholder, list, onCommit }: Props) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text !== null && text.trim() !== value) onCommit(text.trim());
    setText(null);
  };

  return (
    <input
      className="input w-full min-w-60 py-0.5"
      aria-label={label}
      list={list}
      placeholder={placeholder}
      value={text ?? value}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit();
        if (event.key === 'Escape') setText(null);
      }}
    />
  );
}
