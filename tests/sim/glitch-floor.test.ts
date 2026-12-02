import { describe, expect, it } from 'vitest';
import { Tile } from '../../src/sim/map/tilemap';
import { quietSim, run } from './helpers';

describe('the glitch floor', () => {
  it('says its bites come from the floor', () => {
    const s = quietSim();
    const p = s.players[0];
    let at: { x: number; z: number } | null = null;
    for (let z = 0; z < s.map.h && !at; z++) for (let x = 0; x < s.map.w && !at; x++) if (s.map.tiles[z * s.map.w + x] === Tile.Hazard) at = { x: x + 0.5, z: z + 0.5 };
    p.pos = at!;
    p.invulnUntil = 0;
    const hits = run(s, 60).filter(e => e.type === 'playerHit');
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h).toMatchObject({ ground: true });
  });
});
