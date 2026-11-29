// Undo and redo for the box or composition being edited. The name is not part of it.
import { useEffect, useRef, useState } from 'react';

const LIMIT = 100;

export interface History {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export function useHistory<T extends { id: string; name: string }>(
  value: T,
  restore: (value: T) => void,
  /** Whether Ctrl+Z and Ctrl+Y are for this history just now. */
  keyboard = true,
) {
  const steps = useRef<{ id: string; past: T[]; future: T[] }>({
    id: value.id,
    past: [],
    future: [],
  });
  // Another one starts with nothing to undo.
  if (steps.current.id !== value.id) steps.current = { id: value.id, past: [], future: [] };
  const [, redraw] = useState(0);

  /** Called before a change. A merged one belongs to the step already recorded. */
  const record = (merge?: boolean) => {
    const { past } = steps.current;
    if (!merge) {
      past.push(value);
      if (past.length > LIMIT) past.shift();
      steps.current.future = [];
    }
  };

  /** Forgets it all, as when the same id comes to hold something else. */
  const clear = () => {
    steps.current = { id: value.id, past: [], future: [] };
    redraw((n) => n + 1);
  };

  const go = (from: 'past' | 'future') => {
    const next = steps.current[from].pop();
    if (!next) return;
    steps.current[from === 'past' ? 'future' : 'past'].push(value);
    redraw((n) => n + 1);
    restore({ ...next, name: value.name });
  };
  const undo = () => go('past');
  const redo = () => go('future');

  const keys = useRef({ undo, redo, keyboard });
  keys.current = { undo, redo, keyboard };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      // Text fields keep their own undo.
      const target = event.target as HTMLElement;
      if (!keys.current.keyboard) return;
      if (!(event.ctrlKey || event.metaKey) || target.closest?.('input, textarea, select')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      event.preventDefault();
      if (key === 'y' || event.shiftKey) keys.current.redo();
      else keys.current.undo();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  return {
    record,
    clear,
    undo,
    redo,
    canUndo: steps.current.past.length > 0,
    canRedo: steps.current.future.length > 0,
  };
}
