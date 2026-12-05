import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { RARE } from '../../src/sim/config/rare';
import { createSim } from '../../src/sim/sim';
import { updateProjectiles } from '../../src/sim/systems/combat';
import { fireRare } from '../../src/sim/systems/rare';
import { Tile } from '../../src/sim/map/tilemap';
import { isBoundary } from '../../src/sim/map/heights';
import type { SimState } from '../../src/sim/types';

/** a sim with player 0 holding the Bubblegum Bazooka, on a roof with ten tiles of floor east of it */
function onRoof(): { s: SimState; at: { x: number; z: number } } {
  const s = createSim(FLOORS.floor01.map, 3);
  s.enemies = [];
  const m = s.map;
  let at: { x: number; z: number } | null = null;
  for (let z = 2; z < m.h - 2 && !at; z++)
    for (let x = 2; x < m.w - 12 && !at; x++) {
      // (a block inside the arena: nobody stands on the wall round the map)
      if (m.tiles[z * m.w + x] !== Tile.Wall || isBoundary(m, x + 0.5, z + 0.5)) continue;
      let ok = true;
      for (let k = 1; k <= 10; k++) if (m.tiles[z * m.w + x + k] !== Tile.Floor) ok = false;
      if (ok) at = { x: x + 0.5, z: z + 0.5 };
    }
  const a = s.players[0];
  a.pos = { ...at! };
  a.aim = { x: 1, z: 0 };
  a.aimPoint = { x: at!.x + 6, z: at!.z };
  a.rare = { kind: 'bubblegumBazooka', until: s.tick + RARE.durationTicks, cooldown: 0 };
  return { s, at: at! };
}

describe('the Bubblegum Bazooka', () => {
  it('flies at least as fast as the soap bubbles of the Bubble Wand', () => {
    // (it used to drift along at 12 tiles a second: it looked stuck in the air)
    expect(RARE.bubble.speed).toBeGreaterThanOrEqual(18);
  });

  it("fired from up on a roof leaves the roof under one's feet and goes on, not bursting at one's feet", () => {
    const { s, at } = onRoof();
    s.players[0].perched = true;
    fireRare(s, s.players[0]);
    for (let i = 0; i < 4; i++) updateProjectiles(s);
    expect(s.bubbles).toHaveLength(0);
    const shot = s.projectiles.find(x => x.kind === 'bubblegumBazooka')!;
    expect(shot.pos.x).toBeGreaterThan(at.x + 0.8);
  });

  it('from the floor it still bursts at the first wall in its way, in front of it', () => {
    const { s, at } = onRoof();
    // (standing on the floor east of the roof, firing west at its wall)
    const a = s.players[0];
    a.pos = { x: at.x + 4, z: at.z };
    a.aim = { x: -1, z: 0 };
    a.aimPoint = { x: at.x, z: at.z };
    fireRare(s, a);
    for (let i = 0; i < 40 && s.bubbles.length === 0; i++) updateProjectiles(s);
    expect(s.bubbles).toHaveLength(1);
    expect(s.bubbles[0].pos.x).toBeGreaterThan(at.x + 0.5);
    expect(s.bubbles[0].pos.x).toBeLessThan(at.x + 1.5);
  });
});
