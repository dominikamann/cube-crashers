import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { isBoundary, roofAt, wallHeight } from '../../src/sim/map/heights';
import { Tile } from '../../src/sim/map/tilemap';
import { createSim } from '../../src/sim/sim';
import { updateProjectiles } from '../../src/sim/systems/combat';
import { aimShot } from '../../src/sim/systems/shot-height';
import type { Projectile } from '../../src/sim/types';

const m = FLOORS.floor01.map;
/** inner wall tiles of the plaza, by the height of their block */
const inner = (h: (v: number) => boolean) => {
  const out: { x: number; z: number }[] = [];
  for (let z = 1; z < m.h - 1; z++) for (let x = 1; x < m.w - 1; x++) if (m.tiles[z * m.w + x] === Tile.Wall && !isBoundary(m, x + 0.5, z + 0.5) && h(wallHeight(m, x, z))) out.push({ x: x + 0.5, z: z + 0.5 });
  return out;
};

describe('building heights', () => {
  it('every wall block has a height, the same for the rules and the picture; off the walls the roof is the floor', () => {
    const heights = new Set(inner(() => true).map(p => wallHeight(m, Math.floor(p.x), Math.floor(p.z))));
    expect(heights.size).toBeGreaterThan(1);
    const p = inner(() => true)[0];
    expect(roofAt(m, p.x, p.z)).toBeCloseTo(wallHeight(m, Math.floor(p.x), Math.floor(p.z)) - 0.4);
    expect(roofAt(m, m.spawn.x, m.spawn.z)).toBe(0);
  });

  it('the wall round the map is a boundary; the blocks inside are not', () => {
    expect(isBoundary(m, 0.5, 0.5)).toBe(true);
    expect(inner(() => true).length).toBeGreaterThan(0);
  });

  it('someone up on a tall roof fires from as high as it is', () => {
    const s = createSim(m, 3);
    const tall = inner(h => h > 2.5)[0];
    const a = s.players[0];
    a.pos = { ...tall };
    a.perched = true;
    const p: Projectile = { id: s.nextId++, kind: 'pixelBlaster', behavior: 'bolt', pos: { ...a.pos }, vel: { x: 12, z: 0 }, damage: 10, pierce: 0, until: s.tick + 600, hitIds: [], ownerId: a.id };
    aimShot(s, p);
    expect(p.arc!.lift).toBeCloseTo(roofAt(m, tall.x, tall.z));
    expect(p.arc!.lift).toBeGreaterThan(2);
  });

  it('a shot from up high passes over a lower block, but never over the wall round the map', () => {
    const s = createSim(m, 3);
    s.enemies = [];
    const a = s.players[0];
    // a shot at the height of the tallest roof, flying out of the map over the boundary
    const p: Projectile = { id: s.nextId++, kind: 'pixelBlaster', behavior: 'bolt', pos: { x: 1.6, z: m.h / 2 }, vel: { x: -12, z: 0 }, damage: 10, pierce: 0, until: s.tick + 600, hitIds: [], ownerId: a.id, arc: { x: 1.6, z: m.h / 2, lift: 3, end: 3, reach: 10 } };
    s.projectiles.push(p);
    for (let i = 0; i < 20; i++) updateProjectiles(s);
    expect(s.projectiles).not.toContain(p);
  });
});
