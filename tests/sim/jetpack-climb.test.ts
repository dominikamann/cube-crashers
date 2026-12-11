import { describe, expect, it } from 'vitest';
import { JETPACK } from '../../src/sim/config/rare';
import { floorWinter, WINTER } from '../../src/sim/config/floor-winter';
import { roofAt } from '../../src/sim/map/heights';
import { createSim, stepSim } from '../../src/sim/sim';
import { flightHeight } from '../../src/sim/systems/rare';
import { jumpLift } from '../../src/sim/systems/versus';
import type { Command, SimState } from '../../src/sim/types';
import { quietSim } from './helpers';

const fly: Command = { type: 'fly', playerId: 0 };

function withJetpack(s: SimState = quietSim()): SimState {
  Object.assign(s.players[0], { jetpack: true, jetFuel: 100000, invulnUntil: Number.MAX_SAFE_INTEGER });
  return s;
}

/** the height of player 0 in the air, a jump or a flight */
const height = (s: SimState) => {
  const p = s.players[0];
  return p.flying || (p.descent ?? 0) > 0 ? flightHeight(s, p) : jumpLift(s, p);
};

describe('the jetpack climbs', () => {
  it('from the jump it begins with into the flight without sinking back on the way', () => {
    const s = withJetpack();
    stepSim(s, [{ type: 'jump', playerId: 0 }, fly]);
    let last = height(s);
    for (let i = 0; i < 60; i++) {
      stepSim(s, [fly]);
      const h = height(s);
      // (up all the way: through the top of the jump, and on into the flight)
      if (s.players[0].flying) expect(h, `tick ${i}`).toBeGreaterThanOrEqual(last - 1e-9);
      last = h;
    }
    expect(s.players[0].flying).toBe(true);
  });

  it('fast to cruising height, then slower and slower, never over its ceiling', () => {
    const s = withJetpack();
    const p = s.players[0];
    let ticksToCruise = -1;
    const steps: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const before = height(s);
      stepSim(s, [fly]);
      if (!p.flying) continue;
      if (ticksToCruise < 0 && height(s) >= JETPACK.cruise - 1e-9) ticksToCruise = i;
      steps.push(height(s) - before);
    }
    expect(ticksToCruise).toBeGreaterThan(0);
    expect(ticksToCruise).toBeLessThan(60);
    // (the climb above it slows down)
    const late = steps.slice(-100), early = steps.slice(ticksToCruise + 5, ticksToCruise + 105);
    expect(late.reduce((a, b) => a + b, 0)).toBeLessThan(early.reduce((a, b) => a + b, 0));
    expect(height(s)).toBeGreaterThan(JETPACK.cruise + 3);
    expect(height(s)).toBeLessThanOrEqual(JETPACK.ceiling);
  });

  it('taking off from a roof starts up on the roof, and lifts clear of it', () => {
    const s = withJetpack(createSim(floorWinter, 3));
    Object.assign(s, { enemies: [], hordes: [] });
    const p = s.players[0];
    const h = WINTER.houses[0];
    p.pos = { x: h.x0 + 1.5, z: h.z0 + 1.5 };
    p.perched = true;
    const roof = roofAt(s.map, p.pos.x, p.pos.z);
    for (let i = 0; i < 20; i++) stepSim(s, [fly]);
    expect(p.flying).toBe(true);
    expect(height(s)).toBeGreaterThan(roof);
  });

  it('sinking back after a high flight takes longer and comes down to the floor', () => {
    const s = withJetpack();
    const p = s.players[0];
    for (let i = 0; i < 400; i++) stepSim(s, [fly]);
    const from = height(s);
    stepSim(s, []);
    expect(p.descentTotal!).toBeGreaterThan(JETPACK.descentTicks);
    let last = from;
    while ((p.descent ?? 0) > 0) {
      stepSim(s, []);
      expect(height(s)).toBeLessThanOrEqual(last + 1e-9);
      last = height(s);
    }
    expect(height(s)).toBe(0);
  });
});
