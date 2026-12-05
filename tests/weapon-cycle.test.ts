import { describe, expect, it } from 'vitest';
import { cycleSlot } from '../src/input/cycle';
import { createSim, stepSim } from '../src/sim/sim';
import { floor01 } from '../src/sim/config/floor01';

const p = (selected: number, n: number, rare: boolean, rareSelected = false) => ({ selected, weapons: Array.from({ length: n }), rare: rare ? {} : null, rareSelected });

describe('going round the weapons (wheel, bumpers)', () => {
  it('the special weapon comes after the last weapon, and the first after it', () => {
    expect(cycleSlot(p(0, 3, true), 1)).toBe(1);
    expect(cycleSlot(p(2, 3, true), 1)).toBe(-1);
    expect(cycleSlot(p(2, 3, true, true), 1)).toBe(0);
  });

  it('and the other way round', () => {
    expect(cycleSlot(p(0, 3, true), -1)).toBe(-1);
    expect(cycleSlot(p(1, 3, true, true), -1)).toBe(2);
  });

  it('without a special weapon only the weapons, as before', () => {
    expect(cycleSlot(p(2, 3, false), 1)).toBe(0);
    expect(cycleSlot(p(0, 3, false), -1)).toBe(2);
    expect(cycleSlot(p(0, 1, false), 1)).toBe(0);
  });

  it('with one weapon and a special weapon: back and forth between the two', () => {
    expect(cycleSlot(p(0, 1, true), 1)).toBe(-1);
    expect(cycleSlot(p(0, 1, true, true), 1)).toBe(0);
  });

  it('in the game: round to the special weapon and on to the first weapon again', () => {
    const s = createSim(floor01, 1, { mode: 'quick' });
    const me = s.players[0];
    me.weapons.push({ ...me.weapons[0] });
    me.rare = { kind: 'bubblegumBazooka', until: s.tick + 10_000 } as never;
    const turn = (step: number) => stepSim(s, [{ type: 'select', playerId: me.id, slot: cycleSlot(me, step) }]);
    turn(1);
    expect([me.selected, me.rareSelected]).toEqual([1, false]);
    turn(1);
    expect(me.rareSelected).toBe(true);
    turn(1);
    expect([me.selected, me.rareSelected]).toEqual([0, false]);
    turn(-1);
    expect(me.rareSelected).toBe(true);
  });
});
