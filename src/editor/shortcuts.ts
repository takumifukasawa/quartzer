import { useEffect } from 'react';
import type { Command } from '../commands/batch.ts';
import { resolveClipNotes } from '../procedural/resolve.ts';
import { TICKS_PER_SIXTEENTH } from '../project/time.ts';
import { type App, useApp } from './app.ts';
import { quantizeNotes } from './bottom/quantize.ts';
import { editNotes } from './bottom/note-edits.ts';

const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement &&
  (t.isContentEditable ||
    t instanceof HTMLTextAreaElement ||
    (t instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(t.type)));

/** no shortcut works while text is typed or a dialog or menu is open */
export const shortcutsBlocked = (e: KeyboardEvent): boolean =>
  isTyping(e.target) || document.querySelector('dialog[open], .menu') !== null;

function selectedClip({ session, view }: App) {
  return session.current().clips.find((c) => c.id === view.get().clipId);
}

function remove(app: App) {
  const { session, view } = app;
  const { clipId, noteIds, tab } = view.get();
  if (!clipId) return;
  if (tab === 'notes' && noteIds.length) {
    session.run('Delete notes', [{ op: 'note.remove', clipId, noteIds: [...noteIds] }]);
    view.set({ noteIds: [] });
  } else session.run('Delete clip', [{ op: 'clip.remove', clipId }]);
}

/** Notes: a copy right after the selection. Otherwise the clip, after itself. */
function duplicate(app: App) {
  const { session, view } = app;
  const clip = selectedClip(app);
  if (!clip) return;
  const { noteIds, tab, snapTicks } = view.get();
  if (tab === 'notes' && noteIds.length) {
    const before = new Set(clip.notes.map((n) => n.id));
    const chosen = resolveClipNotes(session.current(), clip).filter((n) => noteIds.includes(n.id));
    const start = Math.min(...chosen.map((n) => n.start));
    const length = Math.max(...chosen.map((n) => n.start + n.duration)) - start;
    const by =
      clip.timeBase === 'ticks' ? Math.ceil(length / (snapTicks || 1)) * (snapTicks || 1) : length;
    const commands = chosen.map(({ id: _, ...n }): Command => ({
      op: 'note.add',
      clipId: clip.id,
      ...n,
      start: clip.timeBase === 'ticks' ? n.start + by : Number((n.start + by).toFixed(4)),
    }));
    if (!session.run('Duplicate notes', commands)) return;
    const now = selectedClip(app);
    view.set({ noteIds: now?.notes.filter((n) => !before.has(n.id)).map((n) => n.id) ?? [] });
    return;
  }
  const before = new Set(session.current().clips.map((c) => c.id));
  session.run('Duplicate clip', [{ op: 'clip.duplicate', clipId: clip.id }]);
  const added = session.current().clips.find((c) => !before.has(c.id));
  if (added) view.set({ clipId: added.id });
}

function nudge(app: App, key: string, large: boolean): boolean {
  const { session, view } = app;
  const { noteIds, tab, snapTicks, snapSeconds } = view.get();
  const clip = selectedClip(app);
  if (!clip || tab !== 'notes' || !noteIds.length) return false;
  const project = session.current();
  const chosen = resolveClipNotes(project, clip).filter((n) => noteIds.includes(n.id));
  const pitch = { ArrowUp: 1, ArrowDown: -1 }[key] ?? 0;
  const time = { ArrowRight: 1, ArrowLeft: -1 }[key] ?? 0;
  const up = pitch * (large ? 12 : 1);
  const step = clip.timeBase === 'ticks' ? snapTicks || TICKS_PER_SIXTEENTH : snapSeconds || 0.001;
  const by = time * step * (large ? 4 : 1);
  if (chosen.some((n) => n.pitch + up > 127 || n.pitch + up < 0 || n.start + by < 0)) return true;
  session.run(
    'Move notes',
    editNotes(project, clip, chosen, (n) => ({
      pitch: n.pitch + up,
      start: clip.timeBase === 'ticks' ? n.start + by : Number((n.start + by).toFixed(4)),
    })),
  );
  return true;
}

/** The selected notes, or all of the clip, towards the grid of the piano roll. */
export function quantize({ session, view }: Pick<App, 'session' | 'view'>) {
  const v = view.get();
  const project = session.current();
  const clip = project.clips.find((c) => c.id === v.clipId);
  if (!clip || v.tab !== 'notes') return;
  const notes = resolveClipNotes(project, clip);
  const chosen = notes.filter((n) => v.noteIds.includes(n.id));
  const grid = clip.timeBase === 'ticks' ? v.snapTicks : v.snapSeconds;
  const commands = quantizeNotes(project, clip, chosen.length ? chosen : notes, grid, v.quantize);
  if (commands.length) session.run('Quantize', commands);
}

/** Keys for the whole window. None of them work while text is typed or a dialog is open. */
export function useShortcuts(): void {
  const app = useApp();
  useEffect(() => {
    // Space always plays, also when the last click left the focus on a button
    const space = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.metaKey || e.ctrlKey || e.altKey || shortcutsBlocked(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) app.togglePlay();
    };
    const keys = (e: KeyboardEvent) => {
      if (e.defaultPrevented || shortcutsBlocked(e)) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const { session, view } = app;
      if (mod && key === 'z') (e.shiftKey ? session.redo : session.undo)();
      else if (mod && key === 'y') session.redo();
      else if (mod && key === 's') void (e.shiftKey ? app.saveAs() : app.save());
      else if (mod && key === 'd') duplicate(app);
      else if (mod && 'cxv'.includes(key)) {
        const { copy, cut, paste } = app.clipboard;
        // with nothing to do the key stays the browser's
        if (e.shiftKey || !(key === 'c' ? copy : key === 'x' ? cut : paste)()) return;
      } else if (!mod && !e.altKey && key === 'b') {
        if (view.get().tab !== 'notes') return;
        view.set({ draw: !view.get().draw });
      } else if (!mod && !e.altKey && key === 'r' && !e.repeat) app.toggleRecord();
      else if (!mod && !e.altKey && key === 'm' && !e.repeat) view.set({ keys: !view.get().keys });
      else if (!mod && !e.altKey && key === 'q') quantize(app);
      else if (mod && key === 'a') {
        const clip = selectedClip(app);
        if (!clip || view.get().tab !== 'notes') return;
        view.set({ noteIds: resolveClipNotes(session.current(), clip).map((n) => n.id) });
      } else if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) remove(app);
      else if (!mod && e.key === 'Home') app.seek(0);
      else if (mod || !e.key.startsWith('Arrow') || !nudge(app, e.key, e.shiftKey)) return;
      e.preventDefault();
    };
    window.addEventListener('keydown', space, true);
    window.addEventListener('keydown', keys);
    return () => {
      window.removeEventListener('keydown', space, true);
      window.removeEventListener('keydown', keys);
    };
  }, [app]);
}
