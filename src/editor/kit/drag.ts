export type DragMove = { dx: number; dy: number; event: PointerEvent };

/**
 * A pointer drag on the timeline. `move` starts after 3 px, so a click stays a click. Escape or a
 * lost pointer ends it with `end(null)`; `end` gets the last move, or null when there was none.
 */
export function startDrag(
  e: React.PointerEvent,
  on: {
    move: (m: DragMove) => void;
    end: (last: DragMove | null, cancelled: boolean) => void;
    threshold?: number;
  },
): void {
  const { clientX, clientY, pointerId } = e;
  const threshold = on.threshold ?? 3;
  let last: DragMove | null = null;
  const finish = (cancelled: boolean) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
    window.removeEventListener('keydown', key, true);
    on.end(cancelled ? null : last, cancelled);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    const dx = event.clientX - clientX;
    const dy = event.clientY - clientY;
    if (!last && Math.hypot(dx, dy) < threshold) return;
    last = { dx, dy, event };
    on.move(last);
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId === pointerId) finish(false);
  };
  const cancel = () => finish(true);
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    finish(true);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
  window.addEventListener('keydown', key, true);
}
