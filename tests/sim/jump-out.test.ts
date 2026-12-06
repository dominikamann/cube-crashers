import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { BLOCKS_ENEMY, Tile } from '../../src/sim/map/tilemap';
import { buildFlowField } from '../../src/sim/map/flowfield';
import { createSim, stepSim } from '../../src/sim/sim';
import type { Command } from '../../src/sim/types';

/**
 * Hopping over the battlements again and again: on the Serpent Wall a landing on a battlement stepped off it two
 * tiles on, past the wall behind it, into the land outside the walkway, and there was no way back (1.6.25).
 */
describe('jumping over barriers', () => {
  it.each(['lane-serpent', 'lane', 'lane-zigzag', 'race'])('never takes one off the map on %s', id => {
    const m = FLOORS[id].map;
    const walk = buildFlowField(m, [m.spawn, m.elevator], BLOCKS_ENEMY);
    const onMap = (x: number, z: number) => {
      const i = Math.floor(z) * m.w + Math.floor(x);
      return walk[i] >= 0 || m.tiles[i] !== Tile.Floor;
    };
    const escapes: string[] = [];
    for (let z = 1; z < m.h - 1; z++)
      for (let x = 1; x < m.w - 1; x++) {
        if (walk[z * m.w + x] < 0 || m.tiles[z * m.w + x] !== Tile.Floor) continue;
        let byBarrier = false;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) byBarrier ||= m.tiles[(z + dz) * m.w + x + dx] === Tile.LowWall;
        if (!byBarrier) continue;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const s = createSim(m, 3, { mode: 'lane' });
          const p = s.players[0];
          p.pos = { x: x + 0.5, z: z + 0.5 };
          p.invulnUntil = Number.MAX_SAFE_INTEGER;
          const k = Math.hypot(dx, dz);
          for (let t = 0; t < 60; t++) {
            s.enemies = [];
            const cmds: Command[] = [{ type: 'move', playerId: p.id, dir: { x: dx / k, z: dz / k } }];
            if (t % 3 === 0) cmds.push({ type: 'jump', playerId: p.id });
            stepSim(s, cmds);
            if (!onMap(p.pos.x, p.pos.z)) {
              escapes.push(`${x},${z} → ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)}`);
              break;
            }
          }
        }
      }
    expect(escapes).toEqual([]);
  });
});
