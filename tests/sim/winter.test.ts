import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { floorWinter, houseAt, inSleigh, inTree, onLake, WINTER } from '../../src/sim/config/floor-winter';
import { stepSim } from '../../src/sim/sim';
import { roofAt, WINTER_TOPS } from '../../src/sim/map/heights';
import { ladders } from '../../src/sim/map/ladders';
import { perchable } from '../../src/sim/map/perch';
import { BLOCKS_WALKER, reachable, Tile, tileAt } from '../../src/sim/map/tilemap';
import { createSim } from '../../src/sim/sim';
import { nightAmount, pickLook } from '../../src/sim/systems/daytime';
import { BRAWL_MAPS, QUICK_MAPS, VERSUS_MAPS, withoutTown } from '../../src/maps';
import { PROTOCOL_VERSION } from '../../src/net/protocol';

describe('Winter Wonderland', () => {
  it('is a floor of nests with its own look, in versus, Single floor and Boss Brawl, also seen from above', () => {
    expect(FLOORS.winter.kind).toBe('nests');
    expect(FLOORS.winter.theme).toBe('winter');
    expect(FLOORS.winter.name).toBe('floor.winter');
    for (const list of [QUICK_MAPS, VERSUS_MAPS, BRAWL_MAPS]) expect(list).toContain('winter');
    expect(withoutTown(VERSUS_MAPS, true)).toContain('winter');
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(26);
  });

  it('is a village: at least eight houses, firs and Christmas trees, the sleigh and its reindeer, all of them blocks', () => {
    expect(floorWinter.w).toBe(96);
    expect(floorWinter.h).toBe(96);
    expect(WINTER.houses.length).toBeGreaterThanOrEqual(8);
    expect(WINTER.xmasTrees.length).toBeGreaterThanOrEqual(6);
    for (const r of [...WINTER.houses, WINTER.sleigh, WINTER.reindeer, WINTER.tree])
      for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) expect(tileAt(floorWinter, x + 0.5, z + 0.5)).toBe(Tile.Wall);
    // houses come in more than one colour
    expect(new Set(WINTER.houses.map(h => h.color)).size).toBeGreaterThanOrEqual(4);
  });

  it('every nest, crate, power-up and the elevator can be walked to from the spawn', () => {
    const field = reachable(floorWinter, floorWinter.spawn, BLOCKS_WALKER);
    const ok = (p: { x: number; z: number }) => field[Math.floor(p.z) * floorWinter.w + Math.floor(p.x)] > 0;
    expect(floorWinter.nestSpots.length).toBe(5);
    for (const n of floorWinter.nestSpots) expect(ok(n.pos), `nest ${n.pos.x},${n.pos.z}`).toBe(true);
    for (const c of floorWinter.crateSpots) expect(ok(c), `crate ${c.x},${c.z}`).toBe(true);
    for (const c of floorWinter.powerSpots) expect(ok(c), `power-up ${c.x},${c.z}`).toBe(true);
    expect(ok(floorWinter.elevator)).toBe(true);
    // and round the sleigh: the square in front of it is open ground
    expect(ok({ x: WINTER.santa.x - 1.5, z: WINTER.santa.z })).toBe(true);
  });

  it('nobody gets onto the sleigh, the reindeer, Santa or a tree; every roof can be landed on', () => {
    for (const r of [WINTER.sleigh, WINTER.reindeer])
      for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) {
        expect(inSleigh(x, z)).toBe(true);
        expect(perchable(floorWinter, x + 0.5, z + 0.5)).toBe(false);
      }
    expect(perchable(floorWinter, WINTER.santa.x, WINTER.santa.z)).toBe(false);
    for (const [x, z] of [...WINTER.firs, ...WINTER.xmasTrees]) {
      expect(inTree(x, z)).toBe(true);
      expect(perchable(floorWinter, x + 0.5, z + 0.5)).toBe(false);
    }
    for (const h of WINTER.houses) {
      expect(perchable(floorWinter, h.x0 + 0.5, h.z0 + 0.5)).toBe(true);
      expect(roofAt(floorWinter, h.x0 + 0.5, h.z0 + 0.5)).toBeCloseTo((h.big ? WINTER_TOPS.big : WINTER_TOPS.house) - 0.4);
    }
  });

  it('only the ladder houses have a ladder, one each, and none leads up the sleigh', () => {
    const list = ladders(floorWinter);
    const up = list.map(l => houseAt(Math.floor(l.top.x), Math.floor(l.top.z)));
    expect([...new Set(up)].sort()).toEqual([...WINTER.ladderHouses].sort());
    for (const l of list) expect(inSleigh(Math.floor(l.top.x), Math.floor(l.top.z))).toBe(false);
  });

  it('starts in the blue of the evening and gets darker toward the end', () => {
    const s = createSim(floorWinter, 11);
    expect(s.theme).toBe('winter');
    expect(pickLook(s)).toBe('dusk');
    s.look = 'dusk';
    const early = nightAmount({ ...s, alarm: { ...s.alarm, level: 0 } });
    const late = nightAmount({ ...s, alarm: { ...s.alarm, level: 1e9 } });
    expect(early).toBeCloseTo(0.5);
    expect(late).toBeCloseTo(1);
  });

  it('has hills: the house on the hill stands high over the village square, and the lake lies low', () => {
    const at = (x: number, z: number) => floorWinter.terrain![Math.round(z) * (floorWinter.w + 1) + Math.round(x)];
    expect(at(WINTER.hill.x, WINTER.hill.z)).toBeGreaterThan(at(48, 48) + 2);
    expect(at(WINTER.lake.x, WINTER.lake.z)).toBeLessThan(at(48, 48));
  });

  it('the frozen lake is slippery: one slides on after letting go, and turns only slowly', () => {
    const s = createSim(floorWinter, 3);
    Object.assign(s, { enemies: [], hordes: [] });
    const p = s.players[0];
    p.invulnUntil = Number.MAX_SAFE_INTEGER;
    p.pos = { x: WINTER.lake.x - 6, z: WINTER.lake.z };
    expect(onLake(p.pos.x, p.pos.z)).toBe(true);
    for (let i = 0; i < 60; i++) stepSim(s, [{ type: 'move', playerId: p.id, dir: { x: 1, z: 0 } }]);
    const at = p.pos.x;
    for (let i = 0; i < 30; i++) stepSim(s, []);
    expect(p.pos.x).toBeGreaterThan(at + 1);
    // (and off the ice one stops at once)
    const t = createSim(floorWinter, 3);
    Object.assign(t, { enemies: [], hordes: [] });
    const q = t.players[0];
    q.pos = { x: 48, z: 80 };
    for (let i = 0; i < 60; i++) stepSim(t, [{ type: 'move', playerId: q.id, dir: { x: 1, z: 0 } }]);
    const there = q.pos.x;
    for (let i = 0; i < 30; i++) stepSim(t, []);
    expect(q.pos.x).toBeCloseTo(there, 1);
  });
});
