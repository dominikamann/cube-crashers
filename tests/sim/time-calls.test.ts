import { describe, expect, it } from 'vitest';
import { floorNeon } from '../../src/sim/config/floor-neon';
import { createSim } from '../../src/sim/sim';
import { VERSUS } from '../../src/sim/systems/versus';
import { TICK_RATE, type SimEvent, type VersusRule } from '../../src/sim/types';
import { run } from './helpers';

const match = (rule: VersusRule) => createSim(floorNeon, 7, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule } });
const calls = (events: SimEvent[]) => events.flatMap(e => (e.type === 'timeLeft' ? [e.seconds] : []));

describe('the time a versus match has left', () => {
  it('gun game runs 15 minutes', () => {
    const s = match('gungame');
    expect(s.versus!.endsAt - s.tick).toBe(VERSUS.gungameMinutes * 60 * TICK_RATE);
    expect(VERSUS.gungameMinutes).toBe(15);
  });

  it('is called out every full minute and at 30 seconds before the end, each once', () => {
    const s = match('score');
    run(s, 10 * TICK_RATE);
    expect(s.phase).toBe('playing');
    // (skip ahead to just before three minutes are left)
    s.versus!.endsAt = s.tick + 181 * TICK_RATE;
    expect(calls(run(s, 180 * TICK_RATE))).toEqual([180, 120, 60, 30]);
  });

  it('a whole match calls out every minute it has left, but not its full length at the kick-off', () => {
    const s = match('score');
    const v = s.versus!;
    expect(v.endsAt - s.tick).toBe(10 * 60 * TICK_RATE);
    const events: SimEvent[] = [...run(s, 2)];
    while (s.tick < v.endsAt - 29 * TICK_RATE) {
      // (skip the quiet seconds in between: only the ticks round each full minute and the last call are played)
      const marks = [...Array.from({ length: 10 }, (_, i) => (10 - i) * 60), VERSUS.lastCallSeconds].map(x => v.endsAt - x * TICK_RATE);
      const next = marks.find(at => at > s.tick + 1);
      if (next !== undefined && s.tick < next - 2) s.tick = next - 2;
      events.push(...run(s, 4));
    }
    expect(calls(events)).toEqual([540, 480, 420, 360, 300, 240, 180, 120, 60, 30]);
  });
});
