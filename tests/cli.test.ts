import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/run.ts';
import { serializeProject } from '../src/project/validate.ts';
import { song } from './helpers.ts';

let dir = '';
let file = '';
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'quartzer-'));
  file = join(dir, 'song.quartzer.json');
  await writeFile(file, serializeProject(song()));
});
async function cli(...argv: string[]) {
  let out = '';
  let err = '';
  const code = await runCli(argv, { out: (t) => (out += t), err: (t) => (err += t) });
  return { code, json: () => JSON.parse(code === 0 ? out : err) };
}

describe('cli', () => {
  it('dry-runs, then applies to another file', async () => {
    const { revision } = song();
    const edits = join(dir, 'edits.json');
    await writeFile(
      edits,
      JSON.stringify({
        expectedRevision: revision,
        commands: [{ op: 'track.update', trackId: 'lead', gain: -6 }],
      }),
    );
    const original = await readFile(file, 'utf8');
    const dry = await cli('apply', file, edits, '--dry-run');
    expect(dry.json()).toMatchObject({
      ok: true,
      dryRun: true,
      changes: [{ path: 'gain', after: -6 }],
    });
    const out = join(dir, 'edited.quartzer.json');
    expect((await cli('apply', file, edits, '--out', out)).code).toBe(0);
    expect(await readFile(file, 'utf8')).toBe(original);
    expect((await cli('inspect', out)).json()).toMatchObject({ revision: revision + 1 });
    // never overwrites without --force
    expect((await cli('apply', file, edits, '--out', out)).code).toBe(2);
    // the edits are for the old revision
    const stale = await cli('apply', out, edits, '--dry-run');
    expect(stale.code).toBe(1);
    expect(stale.json().problems[0].code).toBe('stale-revision');
  });

  it('renders the loop and stems', async () => {
    const wav = join(dir, 'loop.wav');
    const r = (await cli('render', file, '--range', 'loop', '--out', wav)).json();
    expect(r.files[0]).toMatchObject({ frames: 768000, nonFinite: 0, silent: false });
    expect((await readFile(wav)).length).toBe(44 + 768000 * 4);
    const stems = (await cli('render', file, '--range', 'loop', '--stems')).json();
    expect(stems.files).toHaveLength(3);
  });

  it('explains wrong usage and missing files', async () => {
    expect((await cli('nope')).code).toBe(2);
    expect((await cli('inspect', join(dir, 'none.json'))).code).toBe(1);
  });
});

describe('examples', () => {
  it.each([
    ['loop', 'loop-first-eight-bars'],
    ['one-shot', 'sfx-coin'],
  ])('a new %s project accepts %s and makes sound', async (template, name) => {
    const target = join(dir, `${name}.quartzer.json`);
    const edits = join(import.meta.dirname, `../examples/${name}.edits.json`);
    expect((await cli('new', target, '--template', template)).code).toBe(0);
    expect((await cli('apply', target, edits, '--dry-run')).code).toBe(0);
    const out = join(dir, 'edited.quartzer.json');
    expect((await cli('apply', target, edits, '--out', out)).code).toBe(0);
    const { files } = (await cli('render', out)).json();
    expect(files[0].silent).toBe(false);
    expect(files[0].peakDb).toBeLessThan(0);
  });
});
