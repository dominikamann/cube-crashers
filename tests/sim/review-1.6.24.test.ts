import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { reachable, BLOCKS_WALKER } from '../../src/sim/map/tilemap';
import { createSim } from '../../src/sim/sim';
import { aloft } from '../../src/sim/systems/rare';
import { RAMP_LEAP } from '../../src/sim/systems/player';
import { jumpTicks } from '../../src/sim/systems/versus';
import { stepSim } from '../../src/sim/sim';

describe('found in the review for 1.6.24', () => {
  it('a player leaping off a ramp is up out of reach for the middle of the leap, as they are drawn', () => {
    const s = createSim(FLOORS.floor01.map, 3);
    const p = s.players[0];
    p.leap = p.air = Math.round(jumpTicks(s) * RAMP_LEAP.length);
    // a quarter of the way in: well up already
    p.air = Math.round(p.leap * 0.75);
    expect(aloft(s, p)).toBe(true);
  });

  it('a jetpack never sets one down beyond the walls of the Serpent Wall, where nobody can follow', () => {
    const s = createSim(FLOORS['lane-serpent'].map, 3, { mode: 'versus', players: 1, versus: { mode: 'ffa', rule: 'score' } });
    const m = s.map;
    const mask = reachable(m, m.spawn, BLOCKS_WALKER);
    // a floor tile in the meadow outside
    let out: { x: number; z: number } | null = null;
    for (let z = 1; z < m.h - 1 && !out; z++) for (let x = 1; x < m.w - 1 && !out; x++) if (m.tiles[z * m.w + x] === 0 && !mask[z * m.w + x]) out = { x: x + 0.5, z: z + 0.5 };
    expect(out).not.toBeNull();
    const p = s.players[0];
    p.pos = { ...out! };
    p.jetpack = true;
    p.flying = true;
    p.jetFuel = 1;
    for (let i = 0; i < 200; i++) stepSim(s, []);
    expect(p.flying).toBe(false);
    expect(mask[Math.floor(p.pos.z) * m.w + Math.floor(p.pos.x)]).toBe(1);
  });
});
