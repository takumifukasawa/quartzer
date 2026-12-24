import { useRef } from 'react';
import type { DragEnd } from 'vernia-ui';
import type { Command } from '../../commands/batch.ts';
import { useApp } from '../app.ts';

/**
 * Handlers for a control that sets one value of the project: a drag is heard while it lasts and is
 * one undo step when it is released; a typed value, a key or a wheel notch is a step of its own.
 */
export function useEdit(label: string, edit: (v: number) => readonly Command[]) {
  const { session } = useApp();
  const drag = useRef<{ last: number | null } | null>(null);
  const commit = (v: number) => session.run(label, edit(v));
  return {
    onDragStart: () => {
      drag.current = { last: null };
    },
    onChange: (v: number) => {
      if (!drag.current) commit(v);
      else {
        drag.current.last = v;
        session.preview(edit(v));
      }
    },
    onDragEnd: (end: DragEnd) => {
      const last = drag.current?.last ?? null;
      drag.current = null;
      if (end === 'cancel' || last === null) session.dropPreview();
      else commit(last);
    },
  };
}
