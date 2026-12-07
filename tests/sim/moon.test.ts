import { describe, expect, it } from 'vitest';
import { applySnapshot, serializeSnapshot } from '../../src/net/snapshot';
import { JUMP_TICKS } from '../../src/sim/config/balance';
import { FLOORS, RUN_CHOICES } from '../../src/sim/config/floors';
import { floorMoon, MOON } from '../../src/sim/config/floor-moon';
import { floor01 } from '../../src/sim/config/floor01';
import { roofAt } from '../../src/sim/map/heights';
import { BLOCKS_WALKER, reachable, Tile, tileAt } from '../../src/sim/map/tilemap';
import { createSim, stepSim } from '../../src/sim/sim';
import { spawnEnemy } from '../../src/sim/systems/enemies';
import { HORDE_COMPS, MOON_COMPS, spawnHorde } from '../../src/sim/systems/hordes';
import { jumpLift, jumpTicks } from '../../src/sim/systems/versus';
import { BRAWL_MAPS, QUICK_MAPS, VERSUS_MAPS } from '../../src/maps';
import type { EnemyKind, SimState } from '../../src/sim/types';
import { quietSim, rel } from './helpers';

/** a quiet sim on the Moon: nothing in it but the player at the spawn */
function quietMoon(seed = 7): SimState {
  const s = createSim(floorMoon, seed);
  Object.assign(s, { enemies: [], hordes: [], nests: [], crates: [], vehicles: [], powerups: [], jetpacks: [], bubbles: [], vehicleRespawns: [] });
  s.nextJetpackAt = s.nextPowerupAt = Number.MAX_SAFE_INTEGER;
  s.alarm.nextAt = Number.MAX_SAFE_INTEGER;
  return s;
}

/** the highest a player gets over a whole jump */
function peak(s: SimState): number {
  const p = s.players[0];
  stepSim(s, [{ type: 'jump', playerId: 0 } as never]);
  let top = 0;
  for (let i = 0; i < 200 && p.air > 0; i++) {
    top = Math.max(top, jumpLift(s, p));
    stepSim(s, []);
  }
  return top;
}

describe('The Moon', () => {
  it('is a floor of nests with its own look and land, offered everywhere a world is, and a world of the Tower Run', () => {
    expect(FLOORS.moon.kind).toBe('nests');
    expect(FLOORS.moon.theme).toBe('moon');
    expect(floorMoon.terrain).toHaveLength((floorMoon.w + 1) * (floorMoon.h + 1));
    for (const list of [QUICK_MAPS, VERSUS_MAPS, BRAWL_MAPS]) expect(list).toContain('moon');
    expect(RUN_CHOICES.flat()).toContain('moon');
  });

  it('has craters: rims that rise over the plain and hollows that sink under it', () => {
    const at = (x: number, z: number) => floorMoon.terrain![Math.round(z) * (floorMoon.w + 1) + Math.round(x)];
    const big = MOON.craters[0];
    expect(at(big.x + big.r, big.z)).toBeGreaterThan(at(big.x + big.r * 0.55, big.z) + 1);
    expect(at(big.x + big.r * 0.55, big.z)).toBeLessThan(0);
    // and the central peak stands up out of the hollow
    expect(at(big.x, big.z)).toBeGreaterThan(at(big.x + big.r * 0.55, big.z) + 0.5);
  });

  it('every nest, crate, power-up and the elevator can be walked to from the spawn', () => {
    const field = reachable(floorMoon, floorMoon.spawn, BLOCKS_WALKER);
    const ok = (p: { x: number; z: number }) => field[Math.floor(p.z) * floorMoon.w + Math.floor(p.x)] > 0;
    for (const n of floorMoon.nestSpots) expect(ok(n.pos), `nest ${n.pos.x},${n.pos.z}`).toBe(true);
    for (const c of floorMoon.crateSpots) expect(ok(c), `crate ${c.x},${c.z}`).toBe(true);
    for (const c of floorMoon.powerSpots) expect(ok(c), `power-up ${c.x},${c.z}`).toBe(true);
    expect(ok(floorMoon.elevator)).toBe(true);
  });

  it('the lunar module, the rover and the wreck are blocks as high as they are drawn; the flag stands on open ground', () => {
    for (const [r, top] of [[MOON.lander, 2.5], [MOON.rover, 0.7], [MOON.wreck, 1.2]] as const) {
      for (let z = r.z0; z <= r.z1; z++) for (let x = r.x0; x <= r.x1; x++) {
        expect(tileAt(floorMoon, x + 0.5, z + 0.5)).toBe(Tile.Wall);
        expect(roofAt(floorMoon, x + 0.5, z + 0.5)).toBeCloseTo(top);
      }
    }
    expect(tileAt(floorMoon, MOON.flag.x, MOON.flag.z)).toBe(Tile.Floor);
  });

  it('has low gravity: every jump lasts longer and goes higher than on the plaza', () => {
    const moon = quietMoon(), plaza = quietSim();
    expect(jumpTicks(moon)).toBeGreaterThan(JUMP_TICKS);
    expect(jumpTicks(plaza)).toBe(JUMP_TICKS);
    expect(peak(moon)).toBeGreaterThan(peak(plaza) * 1.4);
  });

  it('its own hordes bring astronauts, aliens and flying saucers, and its floor fills with them', () => {
    const kinds = new Set(MOON_COMPS.flatMap(n => HORDE_COMPS[n].map(g => g.kind)));
    for (const k of ['astronaut', 'alien', 'ufo'] as EnemyKind[]) expect(kinds.has(k)).toBe(true);
    const seen = new Set<EnemyKind>();
    for (let seed = 1; seed <= 6; seed++) for (const e of createSim(floorMoon, seed).enemies) seen.add(e.kind);
    for (const k of ['astronaut', 'alien', 'ufo'] as EnemyKind[]) expect(seen.has(k), k).toBe(true);
    // (and they stay at home: no astronauts on the plaza)
    for (let seed = 1; seed <= 6; seed++) for (const e of createSim(floor01, seed).enemies) expect(['astronaut', 'alien', 'ufo']).not.toContain(e.kind);
  });
});

describe('the Moon\'s monsters', () => {
  it('an alien keeps its distance and fires its ray gun', () => {
    const s = quietSim();
    const p = s.players[0];
    const e = spawnEnemy(s, 'alien', rel(p.pos, 0, -5));
    let shot = false;
    for (let i = 0; i < 240 && !shot; i++) {
      stepSim(s, []);
      shot = s.projectiles.some(x => x.hostile);
    }
    expect(shot).toBe(true);
    expect(Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)).toBeGreaterThan(2);
  });

  it('a flying saucer flies straight over a wall at you and zaps you from above', () => {
    const s = quietMoon();
    const p = s.players[0];
    p.invulnUntil = Number.MAX_SAFE_INTEGER;
    // (the lander is in its way)
    p.pos = { x: (MOON.lander.x0 + MOON.lander.x1 + 1) / 2, z: MOON.lander.z1 + 2.5 };
    const e = spawnEnemy(s, 'ufo', { x: p.pos.x, z: MOON.lander.z0 - 2.5 });
    const start = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    let over = false, zapped = false;
    for (let i = 0; i < 4 * 60; i++) {
      stepSim(s, []);
      if (tileAt(s.map, e.pos.x, e.pos.z) === Tile.Wall) over = true;
      if (s.events.some(ev => ev.type === 'enemyShot')) zapped = true;
    }
    expect(over).toBe(true);
    expect(zapped).toBe(true);
    expect(Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)).toBeLessThan(start);
  });

  it('saucers in a horde that has not seen anyone drift about with it, and do not all come for you at once', () => {
    const s = quietMoon();
    const p = s.players[0];
    p.invulnUntil = Number.MAX_SAFE_INTEGER;
    // (far off, round the corner of the map from the base camp)
    const far = { x: 8.5, z: 8.5 };
    spawnHorde(s, far, [{ kind: 'ufo', count: 4 }]);
    for (let i = 0; i < 25 * 60; i++) stepSim(s, []);
    for (const e of s.enemies) expect(Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)).toBeGreaterThan(20);
    // (a rush knows where you are: it comes)
    const t = quietMoon();
    spawnHorde(t, far, [{ kind: 'ufo', count: 2 }], { rush: true });
    t.players[0].invulnUntil = Number.MAX_SAFE_INTEGER;
    for (let i = 0; i < 25 * 60; i++) stepSim(t, []);
    expect(Math.min(...t.enemies.map(e => Math.hypot(e.pos.x - t.players[0].pos.x, e.pos.z - t.players[0].pos.z)))).toBeLessThan(10);
  });

  it('an astronaut comes for you on foot', () => {
    const s = quietSim();
    const p = s.players[0];
    const e = spawnEnemy(s, 'astronaut', rel(p.pos, 0, -6));
    for (let i = 0; i < 60; i++) stepSim(s, []);
    expect(Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)).toBeLessThan(5);
  });

  it('reach a LAN client as what they are', () => {
    const s = quietSim();
    const kinds: EnemyKind[] = ['astronaut', 'alien', 'ufo'];
    for (const [i, k] of kinds.entries()) spawnEnemy(s, k, rel(s.players[0].pos, i, -5));
    const client = quietSim();
    applySnapshot(client, JSON.parse(serializeSnapshot(s, [])).state);
    expect(client.enemies.map(e => e.kind)).toEqual(kinds);
  });
});

describe('the Moon\'s things', () => {
  it('have no climbing ladders up them: the lander has its own, drawn, and the rover and the wreck are a jump high', async () => {
    const { ladders } = await import('../../src/sim/map/ladders');
    for (const l of ladders(floorMoon)) {
      const wx = Math.floor(l.top.x), wz = Math.floor(l.top.z);
      for (const r of [MOON.lander, MOON.rover, MOON.wreck]) expect(wx >= r.x0 && wx <= r.x1 && wz >= r.z0 && wz <= r.z1, `${l.tx},${l.tz}`).toBe(false);
    }
  });

  it('lands you up on a block coming at it at a slant too, and a jump pressed as you land does not hang in the air', () => {
    const s = quietMoon();
    const p = s.players[0];
    p.invulnUntil = Number.MAX_SAFE_INTEGER;
    // at 45 degrees at the rover's west face, jumping every tick (as a bot does near a rival)
    p.pos = { x: MOON.rover.x0 - 1.4, z: MOON.rover.z0 - 0.2 };
    const d = Math.SQRT1_2;
    let landed = -1;
    for (let i = 0; i < 120 && landed < 0; i++) {
      stepSim(s, [{ type: 'move', playerId: 0, dir: { x: d, z: d } } as never, { type: 'jump', playerId: 0 } as never]);
      if (p.perched) landed = i;
    }
    expect(landed).toBeGreaterThanOrEqual(0);
    expect(tileAt(s.map, p.pos.x, p.pos.z)).toBe(Tile.Wall);
    // up there no jump starts (and none is left over to play out when one steps off)
    for (let i = 0; i < 20; i++) {
      stepSim(s, [{ type: 'jump', playerId: 0 } as never]);
      expect(p.air).toBe(0);
    }
  });

  it('a jump in the low gravity takes you up onto the rover and the wreck (not the lander: too high), and only on the Moon', () => {
    /** runs at the block from `from` along +x, jumping, and says whether one ends up standing on it */
    const leapAt = (s: SimState, from: { x: number; z: number }) => {
      const p = s.players[0];
      p.invulnUntil = Number.MAX_SAFE_INTEGER;
      p.pos = { ...from };
      for (let i = 0; i < 90 && !p.perched; i++) {
        const cmds: never[] = [{ type: 'move', playerId: 0, dir: { x: 1, z: 0 } } as never];
        if (i === 4) cmds.push({ type: 'jump', playerId: 0 } as never);
        stepSim(s, cmds);
      }
      return !!p.perched && tileAt(s.map, p.pos.x, p.pos.z) === Tile.Wall;
    };
    expect(leapAt(quietMoon(), { x: MOON.rover.x0 - 1.6, z: MOON.rover.z0 + 1.5 })).toBe(true);
    expect(leapAt(quietMoon(), { x: MOON.wreck.x0 - 1.6, z: MOON.wreck.z0 + 1.5 })).toBe(true);
    expect(leapAt(quietMoon(), { x: MOON.lander.x0 - 1.6, z: MOON.lander.z0 + 1.5 })).toBe(false);
    // (on the plaza a jump at a block stays a jump: it stops you, as always)
    const plaza = quietSim();
    const block = { x: 0, z: 0 };
    for (let z = 2; z < plaza.map.h - 2 && !block.x; z++) for (let x = 3; x < plaza.map.w - 3 && !block.x; x++) {
      if (tileAt(plaza.map, x + 0.5, z + 0.5) !== Tile.Wall || roofAt(plaza.map, x + 0.5, z + 0.5) > 1.2) continue;
      if (tileAt(plaza.map, x - 1.5, z + 0.5) === Tile.Floor && tileAt(plaza.map, x - 0.5, z + 0.5) === Tile.Floor && tileAt(plaza.map, x - 2.5, z + 0.5) === Tile.Floor) Object.assign(block, { x, z });
    }
    expect(block.x).toBeGreaterThan(0);
    expect(leapAt(plaza, { x: block.x - 1.6, z: block.z + 0.5 })).toBe(false);
  });
});
