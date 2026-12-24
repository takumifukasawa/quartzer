import { afterEach, describe, expect, it } from 'vitest';
import type { Platform } from '../src/platform/types.ts';
import type { Project } from '../src/project/schema.ts';
import { createApp, memory, run, sound, time } from './app-sim.ts';
import { edit, project } from './helpers.ts';

afterEach(() => {
  sound.outputLatency = 0;
});

async function opened(p: Project = project('loop'), more: Partial<Platform> = {}) {
  const { db, platform } = memory(more);
  const app = createApp(platform, project('empty'));
  await app.open(p);
  await app.autosave.flush();
  app.view.set({ countIn: false });
  return { app, db };
}
type App = Awaited<ReturnType<typeof opened>>['app'];
const lead = (p: Project) =>
  p.clips
    .filter((c) => c.trackId === 'lead')
    .flatMap((c) => c.notes.map((n) => ({ pitch: n.pitch, at: c.start + n.start })));
async function hit(app: App, pitch: number, ms = 100) {
  app.live.press(`t/${pitch}`, pitch, 100, time());
  await run(ms);
  app.live.release(`t/${pitch}`, time());
}
const gain = (value: number) => [{ op: 'track.update' as const, trackId: 'lead', gain: value }];

describe('a recording', () => {
  it('starts while an earlier note still rings', async () => {
    for (let i = 0; i < 12; i++) {
      const { app } = await opened();
      await hit(app, 50, 40 + i * 3);
      await run(20);
      app.toggleRecord();
      await run(300);
      expect(app.recorder.track()).toBe('lead');
      await hit(app, 60);
      app.togglePlay();
      expect(lead(app.session.get().project)).toHaveLength(1);
    }
  });

  it('is kept by New, Open and closing the window', async () => {
    const leave: ((app: App) => Promise<unknown>)[] = [
      (app) => app.create('empty'),
      (app) => app.open({ ...project('loop'), id: 'other' }),
      (app) => app.keep(),
    ];
    for (const go of leave) {
      const { app, db } = await opened();
      app.toggleRecord();
      await run(200);
      await hit(app, 60);
      await go(app);
      expect(lead(db.get('test')!.project)).toHaveLength(1);
      expect(app.recorder.track()).toBeNull();
    }
  });

  it('is what Undo takes back, not the edit before it', async () => {
    const { app } = await opened();
    app.session.run('Volume', gain(-9));
    app.toggleRecord();
    await run(200);
    await hit(app, 60);
    app.undo();
    expect(app.recorder.track()).toBeNull();
    expect(app.session.current().tracks[0]!.gain).toBe(-9);
    expect(lead(app.session.current())).toHaveLength(0);
    app.redo();
    expect(lead(app.session.current())).toHaveLength(1);
    // with nothing played, Undo only ends it
    app.toggleRecord();
    await run(200);
    app.undo();
    expect(app.session.current().tracks[0]!.gain).toBe(-9);
    expect(lead(app.session.current())).toHaveLength(1);
  });

  it('comes back with its track when that was removed meanwhile', async () => {
    const { app } = await opened();
    app.toggleRecord();
    await run(200);
    await hit(app, 60);
    app.session.run('Remove track', [{ op: 'track.remove', trackId: 'lead' }]);
    expect(app.recorder.track()).toBeNull();
    expect(app.session.current().tracks).toHaveLength(2);
    app.undo();
    expect(lead(app.session.current())).toHaveLength(1);
  });

  it('is still heard after another edit', async () => {
    const { app } = await opened();
    app.toggleRecord();
    await run(200);
    await hit(app, 60);
    app.session.run('Volume', gain(-9));
    expect(lead(app.session.current())).toHaveLength(1);
    expect(lead(app.session.get().project)).toHaveLength(0);
  });

  it('puts a note where it was heard when the loop has just come round', async () => {
    sound.outputLatency = 0.2;
    const { app } = await opened();
    app.toggleRecord();
    // two bars are 4 s: the engine is at 0.1 s again, the ear still at 3.9 s
    await run(4100);
    app.live.press('t/60', 60, 100, time());
    await run(50);
    app.live.release('t/60', time());
    app.togglePlay();
    const [note] = lead(app.session.current());
    expect(Math.abs(note!.at - 3.9 * 1920)).toBeLessThan(60);
  });
});

describe('leaving a project that cannot be stored', () => {
  const full = {
    save: async () => {
      throw new Error('The disk is full');
    },
  };
  it('asks first; the person may stay or go', async () => {
    const { app } = await opened(project('loop'), full);
    app.session.run('Volume', gain(-9));
    const leaving = app.create('empty');
    await run(10);
    app.leaving.get().answer!(false);
    await leaving;
    expect(app.session.get().project.tracks[0]!.gain).toBe(-9);
    const again = app.create('empty');
    await run(10);
    app.leaving.get().answer!(true);
    await again;
    expect(app.session.get().project.tracks).toHaveLength(0);
  });
  it('stays when another tab has changed it', async () => {
    const { app, db } = await opened();
    db.set('test', { ...db.get('test')!, stamp: 'other tab' });
    app.session.run('Volume', gain(-9));
    await app.create('empty');
    expect(app.session.get().project.tracks[0]!.gain).toBe(-9);
    expect(app.autosave.get().status).toBe('conflict');
  });
});

it('taking over the other tab takes what it holds by now', async () => {
  const { app, db } = await opened();
  const theirs = (value: number, stamp: string) =>
    db.set('test', { project: edit(project('loop'), ...gain(value)), savedAt: 0, stamp });
  theirs(-1, 'b1');
  app.session.run('Volume', gain(-9));
  await app.autosave.flush();
  expect(app.autosave.get().status).toBe('conflict');
  theirs(-2, 'b2');
  await app.openStored('test', true);
  expect(app.session.get().project.tracks[0]!.gain).toBe(-2);
  app.session.run('Pan', [{ op: 'track.update', trackId: 'lead', pan: 0.5 }]);
  await app.autosave.flush();
  expect(db.get('test')!.project.tracks[0]).toMatchObject({ gain: -2, pan: 0.5 });
});

describe('the selection', () => {
  it('follows its clip back to its track, and forgets notes that are gone', async () => {
    const { app } = await opened();
    app.view.set({ clipId: 'lead-1', trackId: 'lead' });
    app.session.run('Move clip', [{ op: 'clip.update', clipId: 'lead-1', trackId: 'bass' }]);
    expect(app.view.get().trackId).toBe('bass');
    app.undo();
    expect(app.view.get().trackId).toBe('lead');
    app.session.run('Add note', [
      {
        op: 'note.add',
        clipId: 'lead-1',
        id: 'x',
        pitch: 60,
        start: 0,
        duration: 240,
        velocity: 90,
      },
    ]);
    app.view.set({ noteIds: ['x'] });
    app.undo();
    expect(app.view.get().noteIds).toEqual([]);
  });
});
