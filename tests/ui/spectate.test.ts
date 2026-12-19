import { describe, expect, it } from 'vitest';
import { floorNeon } from '../../src/sim/config/floor-neon';
import { createSim } from '../../src/sim/sim';
import { versusDeath } from '../../src/sim/systems/versus';
import type { SimState, VersusMode, VersusRule } from '../../src/sim/types';
import { SPECTATE_AFTER_SECONDS, spectateTarget, type SpectateMemory } from '../../src/ui/spectate';

function match(rule: VersusRule, mode: VersusMode = 'ffa', players = 4): SimState {
  const s = createSim(floorNeon, 7, { mode: 'versus', players, versus: { mode, rule } });
  s.phase = 'playing';
  return s;
}
const first = () => 0;
const last = () => 0.999;

describe('spectating', () => {
  it('watches oneself while up, and in rules with a respawn', () => {
    const s = match('score');
    const mem: SpectateMemory = {};
    expect(spectateTarget(s, 0, mem, 0, false, first)).toBe(0);
    versusDeath(s, s.players[0], 1);
    expect(spectateTarget(s, 0, mem, 10, false, first)).toBe(0);
  });

  it('Last Player Standing: one sees one\'s own fall first, then someone still standing', () => {
    const s = match('rounds');
    const mem: SpectateMemory = {};
    versusDeath(s, s.players[0], 1);
    expect(s.players[0].downUntil).toBe(Number.MAX_SAFE_INTEGER);
    expect(spectateTarget(s, 0, mem, 100, false, first)).toBe(0);
    expect(spectateTarget(s, 0, mem, 100 + SPECTATE_AFTER_SECONDS / 2, false, first)).toBe(0);
    const watched = spectateTarget(s, 0, mem, 100 + SPECTATE_AFTER_SECONDS, false, first);
    expect(watched).not.toBe(0);
    expect(s.players.find(p => p.id === watched)!.downUntil).toBeNull();
  });

  it('a kill cam still to come keeps the view on oneself', () => {
    const s = match('rounds');
    const mem: SpectateMemory = {};
    versusDeath(s, s.players[0], 1);
    spectateTarget(s, 0, mem, 0, true, first);
    expect(spectateTarget(s, 0, mem, 60, true, first)).toBe(0);
    expect(spectateTarget(s, 0, mem, 60, false, first)).not.toBe(0);
  });

  it('keeps the one it picked, and moves on when they fall too, until nobody is left', () => {
    const s = match('rounds', 'ffa', 3);
    const mem: SpectateMemory = {};
    versusDeath(s, s.players[0], 1);
    spectateTarget(s, 0, mem, 0, false, first);
    const a = spectateTarget(s, 0, mem, 5, false, last);
    // (another roll of the dice does not switch while the watched one stands)
    expect(spectateTarget(s, 0, mem, 6, false, first)).toBe(a);
    versusDeath(s, s.players.find(p => p.id === a)!, undefined);
    const b = spectateTarget(s, 0, mem, 7, false, first);
    expect(b).not.toBe(a);
    expect(b).not.toBe(0);
    versusDeath(s, s.players.find(p => p.id === b)!, undefined);
    expect(spectateTarget(s, 0, mem, 8, false, first)).toBe(0);
  });

  it('teams: a teammate still standing first', () => {
    const s = match('rounds', 'team', 4);
    const me = s.players[0];
    const mem: SpectateMemory = {};
    versusDeath(s, me, undefined);
    spectateTarget(s, me.id, mem, 0, false, first);
    for (const roll of [0, 0.5, 0.999]) {
      const m: SpectateMemory = { fellAt: 0 };
      const id = spectateTarget(s, me.id, m, 5, false, () => roll);
      expect(s.players.find(p => p.id === id)!.team).toBe(me.team);
    }
  });

  it('back on one\'s feet (a new round) it is one\'s own view again, and the memory is cleared', () => {
    const s = match('rounds');
    const mem: SpectateMemory = {};
    versusDeath(s, s.players[0], 1);
    spectateTarget(s, 0, mem, 0, false, first);
    expect(spectateTarget(s, 0, mem, 5, false, first)).not.toBe(0);
    s.players[0].downUntil = null;
    expect(spectateTarget(s, 0, mem, 6, false, first)).toBe(0);
    expect(mem).toEqual({ kept: undefined, fellAt: undefined });
  });

  it('coop, out of lives: someone still in', () => {
    const s = createSim(floorNeon, 7, { mode: 'coop', players: 2 } as never);
    s.players[0].out = true;
    expect(spectateTarget(s, 0, {}, 0, false, first)).toBe(s.players[1].id);
  });
});
