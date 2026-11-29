// Undo and redo for the box being edited. The name is not part of it.
import { useEffect, useRef, useState } from 'react';
import type { Box } from '../core/box';

const LIMIT = 100;

export function useHistory(box: Box, restore: (box: Box) => void) {
  const steps = useRef<{ id: string; past: Box[]; future: Box[] }>({
    id: box.id,
    past: [],
    future: [],
  });
  // Another box starts with nothing to undo.
  if (steps.current.id !== box.id) steps.current = { id: box.id, past: [], future: [] };
  const [, redraw] = useState(0);

  /** Called before a change. A merged one belongs to the step already recorded. */
  const record = (merge?: boolean) => {
    const { past } = steps.current;
    if (!merge) {
      past.push(box);
      if (past.length > LIMIT) past.shift();
      steps.current.future = [];
    }
  };

  const go = (from: 'past' | 'future') => {
    const next = steps.current[from].pop();
    if (!next) return;
    steps.current[from === 'past' ? 'future' : 'past'].push(box);
    redraw((n) => n + 1);
    restore({ ...next, name: box.name });
  };
  const undo = () => go('past');
  const redo = () => go('future');

  const keys = useRef({ undo, redo });
  keys.current = { undo, redo };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      // Text fields keep their own undo.
      const target = event.target as HTMLElement;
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
    undo,
    redo,
    canUndo: steps.current.past.length > 0,
    canRedo: steps.current.future.length > 0,
  };
}
