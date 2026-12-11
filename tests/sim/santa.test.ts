import { describe, expect, it } from 'vitest';
import { floorWinter, WINTER } from '../../src/sim/config/floor-winter';
import { floor01 } from '../../src/sim/config/floor01';
import { RARE } from '../../src/sim/config/rare';
import { createSim, stepSim } from '../../src/sim/sim';
import { CRATE_PICKUP_RADIUS } from '../../src/sim/systems/offers';
import { inFlight, SANTA, santaCrate, updateSanta } from '../../src/sim/systems/santa';
import type { SimState } from '../../src/sim/types';

/** a village with nothing in it: no monsters, no crates, the alarm stopped; the player far from the square */
function quietVillage(seed = 7, opts: Parameters<typeof createSim>[2] = {}): SimState {
  const s = createSim(floorWinter, seed, opts);
  Object.assign(s, { enemies: [], hordes: [], nests: [], crates: [], vehicles: [], powerups: [], jetpacks: [], bubbles: [], vehicleRespawns: [] });
  s.nextJetpackAt = s.nextPowerupAt = Number.MAX_SAFE_INTEGER;
  s.alarm.nextAt = Number.MAX_SAFE_INTEGER;
  for (const p of s.players) p.invulnUntil = Number.MAX_SAFE_INTEGER;
  return s;
}

/** steps until Santa has thrown (or `max` ticks) */
function untilThrow(s: SimState, max = SANTA.everyTicks[1] + 10): boolean {
  for (let i = 0; i < max; i++) {
    stepSim(s, []);
    if (s.events.some(e => e.type === 'santaThrow')) return true;
  }
  return false;
}

describe("Santa's sack", () => {
  it('throws a crate out over the square within 45 seconds, from his hand, onto open ground', () => {
    const s = quietVillage();
    expect(untilThrow(s)).toBe(true);
    const c = s.crates.find(santaCrate)!;
    expect(c).toBeDefined();
    expect(c.from).toBeDefined();
    expect(Math.hypot(c.pos.x - WINTER.santa.x, c.pos.z - WINTER.santa.z)).toBeLessThan(SANTA.reach[1] + 1.5);
    // (in front of him: the square is south of the sleigh)
    expect(c.pos.z).toBeGreaterThan(WINTER.sleigh.z1 + 0.5);
  });

  it('is the same for the same seed (every screen of a game agrees)', () => {
    const a = quietVillage(5), b = quietVillage(5);
    untilThrow(a);
    untilThrow(b);
    expect(a.crates.map(c => [c.pos.x, c.pos.z, !!c.golden])).toEqual(b.crates.map(c => [c.pos.x, c.pos.z, !!c.golden]));
    expect(a.tick).toBe(b.tick);
  });

  it('keeps no more than two of his crates about at once', () => {
    const s = quietVillage(3);
    for (let i = 0; i < SANTA.everyTicks[1] * 6; i++) {
      stepSim(s, []);
      expect(s.crates.filter(santaCrate).length).toBeLessThanOrEqual(SANTA.maxOnMap);
    }
    expect(s.crates.filter(santaCrate).length).toBe(SANTA.maxOnMap);
  });

  it('a crate in the air cannot be opened: only once it has landed', () => {
    const s = quietVillage(9);
    const p = s.players[0];
    untilThrow(s);
    const c = s.crates.find(santaCrate)!;
    // (the player waits right where it comes down)
    p.pos = { ...c.pos };
    stepSim(s, []);
    expect(inFlight(s, c)).toBe(true);
    expect(s.crates).toContain(c);
    for (let i = 0; i < SANTA.flightTicks + 2; i++) stepSim(s, []);
    expect(s.crates).not.toContain(c);
    expect(s.offers.length).toBe(1);
    expect(Math.hypot(p.pos.x - c.pos.x, p.pos.z - c.pos.z)).toBeLessThan(CRATE_PICKUP_RADIUS + 0.5);
  });

  it('a golden crate has a far better chance of a rare weapon among its cards than a common one', () => {
    const rate = (golden: boolean) => {
      let rare = 0;
      const n = 400;
      for (let seed = 1; seed <= n; seed++) {
        const s = quietVillage(seed);
        const p = s.players[0];
        const at = { x: p.pos.x + 2, z: p.pos.z };
        s.crates.push({ id: s.nextId++, pos: at, ...(golden ? { golden: true as const } : {}) });
        p.pos = { ...at };
        stepSim(s, []);
        if (s.offers[0]?.cards.some(c => c.type === 'rare')) rare++;
      }
      return rare / n;
    };
    const golden = rate(true), common = rate(false);
    expect(golden).toBeGreaterThan(SANTA.goldenRareChance - 0.1);
    expect(golden).toBeLessThan(SANTA.goldenRareChance + 0.1);
    expect(common).toBeLessThan(RARE.cardChance + 0.07);
  });

  it('some of his crates are golden', () => {
    let golden = 0, all = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = quietVillage(seed);
      untilThrow(s);
      for (const c of s.crates.filter(santaCrate)) {
        all++;
        if (c.golden) golden++;
      }
    }
    expect(golden).toBeGreaterThan(0);
    expect(golden).toBeLessThan(all);
  });

  it('throws nothing in gun game, nor anywhere but the village', () => {
    const gun = createSim(floorWinter, 7, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'gungame' } });
    for (let i = 0; i < SANTA.everyTicks[1] * 2; i++) updateSanta(gun), gun.tick++;
    expect(gun.crates.some(santaCrate)).toBe(false);
    const plaza = createSim(floor01, 7);
    for (let i = 0; i < SANTA.everyTicks[1] * 2; i++) updateSanta(plaza), plaza.tick++;
    expect(plaza.crates.some(santaCrate)).toBe(false);
  });

  it('throws in a versus match on the village too', () => {
    const s = createSim(floorWinter, 7, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'score' } });
    let thrown = false;
    for (let i = 0; i < SANTA.everyTicks[1] + 400 && !thrown; i++) {
      stepSim(s, []);
      thrown = s.events.some(e => e.type === 'santaThrow');
    }
    expect(thrown).toBe(true);
  });
});
