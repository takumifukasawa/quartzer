import type { Plan, PlanSample } from '../core/plan.ts';

/**
 * Sounds are megabytes and a plan is sent with every movement of a knob, so the audio thread
 * keeps the sounds of the last plan and gets only new ones. Both sides forget the same way.
 */
const NONE = new Int16Array(0);

const mapSamples = (plan: Plan, change: (s: PlanSample) => PlanSample): Plan => ({
  ...plan,
  tracks: plan.tracks.map((t) =>
    t.instrument?.sounds
      ? {
          ...t,
          instrument: {
            ...t.instrument,
            sounds: Object.fromEntries(
              Object.entries(t.instrument.sounds).map(([slot, s]) => [slot, change(s)]),
            ),
          },
        }
      : t,
  ),
});

/** Leaves out the data that the other side has. */
export function createSender() {
  let there = new Map<string, Int16Array>();
  return (plan: Plan): Plan => {
    const now = new Map<string, Int16Array>();
    const out = mapSamples(plan, (s) => {
      const known = there.get(s.id) === s.data;
      now.set(s.id, s.data);
      return known ? { ...s, data: NONE } : s;
    });
    there = now;
    return out;
  };
}

/** Puts the data back. */
export function createReceiver() {
  let here = new Map<string, Int16Array>();
  return (plan: Plan): Plan => {
    const now = new Map<string, Int16Array>();
    const out = mapSamples(plan, (s) => {
      const data = s.data.length ? s.data : (here.get(s.id) ?? NONE);
      now.set(s.id, data);
      return { ...s, data };
    });
    here = now;
    return out;
  };
}
