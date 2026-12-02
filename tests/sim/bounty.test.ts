import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { createSim, stepSim } from '../../src/sim/sim';
import { BOUNTY, crowned, quadOf } from '../../src/sim/systems/bounty';
import { damagePlayer } from '../../src/sim/systems/player';
import { versusDeath } from '../../src/sim/systems/versus';
import type { SimEvent, SimState } from '../../src/sim/types';

function match(players = 3): SimState {
  const s = createSim(FLOORS.neon.map, 3, { mode: 'versus', players, versus: { mode: 'ffa', rule: 'score' } });
  s.countdown = 0;
  s.enemies = [];
  return s;
}
/** `killer` takes `victim` out; the victim is on their feet again for the next one */
function kill(s: SimState, killer: number, victim: number): SimEvent[] {
  s.events = [];
  const v = s.players[victim];
  v.downUntil = null;
  versusDeath(s, v, s.players[killer].id);
  return [...s.events];
}
const bonuses = (events: SimEvent[]) => events.flatMap(e => (e.type === 'killBonus' ? [e.kind] : []));
const score = (s: SimState, i: number) => s.versus!.scores[s.players[i].id] ?? 0;

describe('kills that count for more', () => {
  it('a plain kill is one point', () => {
    const s = match();
    expect(bonuses(kill(s, 0, 1))).toEqual([]);
    expect(score(s, 0)).toBe(1);
  });

  it('revenge: getting back the one who got you last is one more, once', () => {
    const s = match();
    kill(s, 0, 1);
    s.tick += 600;
    expect(bonuses(kill(s, 1, 0))).toEqual(['revenge']);
    expect(score(s, 1)).toBe(2);
    s.tick += 600;
    // (the score is settled: 0 would now have to get 1 back)
    expect(bonuses(kill(s, 1, 2))).toEqual([]);
  });

  it('a second kill right after the first is a double kill', () => {
    const s = match();
    kill(s, 0, 1);
    s.tick += BOUNTY.doubleTicks - 1;
    expect(bonuses(kill(s, 0, 2))).toEqual(['double']);
    expect(score(s, 0)).toBe(3);
  });

  it('a run of kills is said to everyone, and ends with whoever falls; ending one is worth a point', () => {
    const s = match();
    const said: number[] = [];
    for (let i = 0; i < 5; i++) {
      s.tick += 600;
      said.push(...kill(s, 0, 1 + (i % 2)).flatMap(e => (e.type === 'killStreak' ? [e.n] : [])));
    }
    expect(said).toEqual([3, 5]);
    s.tick += 600;
    // 0 leads alone by now: the crown and the run both go
    expect(bonuses(kill(s, 2, 0)).sort()).toEqual(['bounty', 'revenge', 'streakEnded']);
    expect(s.versus!.streaks![s.players[0].id]).toBeUndefined();
  });

  it('whoever leads alone carries the crown; taking it is one more and leaves coins behind', () => {
    const s = match();
    expect(crowned(s)).toBeNull();
    s.versus!.scores[s.players[0].id] = BOUNTY.minLead;
    expect(crowned(s)).toBe(s.players[0].id);
    // (a tie: nobody)
    s.versus!.scores[s.players[1].id] = BOUNTY.minLead;
    expect(crowned(s)).toBeNull();
    s.versus!.scores[s.players[1].id] = 0;
    const coins = s.coins.length;
    expect(bonuses(kill(s, 2, 0))).toEqual(['bounty']);
    expect(score(s, 2)).toBe(2);
    expect(s.coins.length).toBeGreaterThan(coins);
  });
});

describe('Quad Damage', () => {
  it('shows up at the same spot again and again, and whoever takes it hits four times as hard for a while', () => {
    const s = match(2);
    s.crates = [];
    const seen: SimEvent[] = [];
    for (let i = 0; i < BOUNTY.quadFirstTicks + 5; i++) {
      stepSim(s, []);
      seen.push(...s.events);
    }
    const quad = s.powerups.find(p => p.kind === 'quad')!;
    expect(quad).toBeDefined();
    expect(seen.some(e => e.type === 'powerupSpawned' && e.kind === 'quad')).toBe(true);
    const [a, b] = s.players;
    a.pos = { ...quad.pos };
    stepSim(s, []);
    expect(quadOf(s, a.id)).toBe(BOUNTY.quad);
    expect(quadOf(s, b.id)).toBe(1);
    b.invulnUntil = 0;
    b.hp = b.maxHp = 100;
    damagePlayer(s, b, 10, 'shot', a.id);
    expect(b.hp).toBe(100 - 10 * BOUNTY.quad);
    s.tick += BOUNTY.quadTicks + 1;
    expect(quadOf(s, a.id)).toBe(1);
  });

  it('is gone when its holder falls: they do not come back with the rest of it', () => {
    for (const rule of ['score', 'rounds'] as const) {
      const s = createSim(FLOORS.neon.map, 3, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule } });
      const [a, b] = s.players;
      a.quadUntil = s.tick + BOUNTY.quadTicks;
      versusDeath(s, a, b.id);
      expect(quadOf(s, a.id), rule).toBe(1);
    }
  });

  it('spots that are all taken just then only put it off for a moment, not for a whole round', () => {
    const s = match(2);
    s.crates = [];
    for (let i = 0; i < BOUNTY.quadFirstTicks - 1; i++) stepSim(s, []);
    // something else lies on every spot near the middle when it is due
    s.powerups = s.map.powerSpots.map(spot => ({ id: s.nextId++, kind: 'heart', pos: { ...spot }, expiresAt: s.tick + 3 * 60 }) as (typeof s.powerups)[number]);
    for (let i = 0; i < 10; i++) stepSim(s, []);
    expect(s.powerups.some(p => p.kind === 'quad')).toBe(false);
    s.powerups = [];
    for (let i = 0; i < 2 * 60; i++) stepSim(s, []);
    expect(s.powerups.some(p => p.kind === 'quad')).toBe(true);
  });

  it('shows up somewhere else each time, but always round the middle, where the fighting is', () => {
    const s = match(2);
    s.crates = [];
    const mid = { x: s.map.w / 2, z: s.map.h / 2 };
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - mid.x, p.z - mid.z);
    const nearest = Math.min(...s.map.powerSpots.map(far));
    const seen: { x: number; z: number }[] = [];
    for (let n = 0; n < 6; n++) {
      // (each one is gone before the next is due)
      while (!s.powerups.some(p => p.kind === 'quad')) stepSim(s, []);
      const q = s.powerups.find(p => p.kind === 'quad')!;
      seen.push({ ...q.pos });
      s.powerups = [];
    }
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toEqual(seen[i - 1]);
    for (const p of seen) expect(far(p)).toBeLessThanOrEqual(nearest + BOUNTY.quadSpread);
  });

  it('comes back where it lay last when every other spot round the middle stays taken', () => {
    const s = match(2);
    s.crates = [];
    while (!s.powerups.some(p => p.kind === 'quad')) stepSim(s, []);
    const first = { ...s.powerups.find(p => p.kind === 'quad')!.pos };
    // (hearts lie on every other spot, for good)
    s.powerups = s.map.powerSpots.filter(p => p.x !== first.x || p.z !== first.z).map(spot => ({ id: s.nextId++, kind: 'heart', pos: { ...spot }, expiresAt: Number.MAX_SAFE_INTEGER }) as (typeof s.powerups)[number]);
    for (let i = 0; i < BOUNTY.quadEveryTicks + BOUNTY.quadLifeTicks + 2 * 60; i++) stepSim(s, []);
    expect(s.powerups.find(p => p.kind === 'quad')?.pos).toEqual(first);
  });
});
