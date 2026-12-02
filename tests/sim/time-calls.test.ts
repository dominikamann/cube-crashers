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

  it('is called out at 3, 2 and 1 minutes and 30 seconds before the end, each once', () => {
    const s = match('score');
    run(s, 10 * TICK_RATE);
    expect(s.phase).toBe('playing');
    // (skip ahead to just before three minutes are left)
    s.versus!.endsAt = s.tick + 181 * TICK_RATE;
    expect(calls(run(s, 180 * TICK_RATE))).toEqual([180, 120, 60, 30]);
  });

  it('calls out 10 and 5 minutes in a long match', () => {
    const s = match('gungame');
    const events: SimEvent[] = [];
    while (s.tick < s.versus!.endsAt - 299 * TICK_RATE) {
      // (skip the quiet minutes in between: only the ticks round a call are played)
      const next = [600, 300].map(x => s.versus!.endsAt - x * TICK_RATE).find(at => at > s.tick + TICK_RATE);
      if (next !== undefined && s.tick < next - TICK_RATE) s.tick = next - TICK_RATE;
      events.push(...run(s, 2 * TICK_RATE));
    }
    expect(calls(events)).toEqual([600, 300]);
  });
});
