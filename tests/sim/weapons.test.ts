import { describe, expect, it } from 'vitest';
import { Tile } from '../../src/sim/map/tilemap';
import { BLASTER, HOTDOG, MINE } from '../../src/sim/config/weapons';
import { stepSim } from '../../src/sim/sim';
import { spawnEnemy } from '../../src/sim/systems/enemies';
import type { Command, HeldWeapon, WeaponKind } from '../../src/sim/types';
import { aimAt, fire, quietSim, rel, run } from './helpers';
import { ENEMIES } from '../../src/sim/config/enemies';
import { WEAPONS } from '../../src/sim/config/weapons';

const TANK = ENEMIES.tank.hp;
const BLOB = ENEMIES.blob.hp;
const dmg = (k: keyof typeof WEAPONS) => WEAPONS[k].damage;

const held = (...kinds: WeaponKind[]): HeldWeapon[] => kinds.map(kind => ({ kind, level: 1, cooldown: 0 }));
const select = (slot: number): Command => ({ type: 'select', playerId: 0, slot });

describe('manual fire', () => {
  it('does not shoot on its own', () => {
    const s = quietSim();
    const e = spawnEnemy(s, 'blob', rel(s.players[0].pos, 0, -3));
    const events = run(s, 60);
    expect(events.some(ev => ev.type === 'shot')).toBe(false);
    expect(e.hp).toBe(BLOB);
  });

  it('shoots along the aim and misses what is not on the line', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos.z = 66.5;
    const onLine = spawnEnemy(s, 'tank', rel(p.pos, 0, -6));
    const aside = spawnEnemy(s, 'tank', rel(p.pos, 4, -3));
    stepSim(s, [aimAt(rel(p.pos, 0, -4)), fire]);
    expect(s.events).toContainEqual({ type: 'shot', weapon: 'pixelBlaster', pos: p.pos, playerId: p.id });
    run(s, 40);
    expect(onLine.hp).toBe(TANK - dmg('pixelBlaster'));
    expect(aside.hp).toBe(TANK);
  });

  it('deals 50 % more within 3 tiles', () => {
    const s = quietSim();
    const p = s.players[0];
    const near = spawnEnemy(s, 'tank', rel(p.pos, 0, -2));
    stepSim(s, [aimAt(near.pos), fire]);
    run(s, 20);
    expect(near.hp).toBe(TANK - dmg('pixelBlaster') * 1.5);
  });

  it('bolts stop at walls', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos = { x: 30.5, z: 62.5 };
    const e = spawnEnemy(s, 'tank', { x: 30.5, z: 55.5 });
    run(s, 90, () => [aimAt(e.pos), fire]);
    expect(e.hp).toBe(TANK);
  });

  it('keeps reloading weapons that are not selected', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('pixelBlaster', 'bomb');
    p.weapons[1].cooldown = 2;
    run(s, 60);
    expect(p.weapons[1].cooldown).toBeCloseTo(1, 2);
    run(s, 61);
    expect(p.weapons[1].cooldown).toBe(0);
  });

  it('fires the selected weapon and respects its cooldown', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('pixelBlaster', 'laserSword');
    stepSim(s, [select(1)]);
    expect(p.selected).toBe(1);
    expect(s.events).toContainEqual({ type: 'weaponSelected', playerId: 0, slot: 1 });
    const events = run(s, 31, () => [aimAt(rel(p.pos, 0, -3)), fire]);
    const shots = events.filter(e => e.type === 'shot');
    expect(shots.every(e => e.type === 'shot' && e.weapon === 'laserSword')).toBe(true);
    expect(shots).toHaveLength(2);
  });

  it('ignores a slot without a weapon', () => {
    const s = quietSim();
    stepSim(s, [select(4)]);
    expect(s.players[0].selected).toBe(0);
  });
});

describe('hit events', () => {
  it('name the monster that was hit, so it can flash', () => {
    const s = quietSim();
    const e = spawnEnemy(s, 'tank', rel(s.players[0].pos, 0, -2));
    stepSim(s, [aimAt(e.pos), fire]);
    run(s, 10);
    const all = run(s, 1);
    void all;
    s.events = [];
    const e2 = spawnEnemy(s, 'tank', rel(s.players[0].pos, 3, 0));
    s.players[0].weapons[0].cooldown = 0;
    stepSim(s, [aimAt(e2.pos), fire]);
    const hits = run(s, 15).filter(ev => ev.type === 'enemyHit');
    expect(hits.some(h => h.type === 'enemyHit' && h.id === e2.id)).toBe(true);
  });
});

describe('weapons', () => {
  it('laser sword hits what is in front, not what is behind', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('laserSword');
    const front = spawnEnemy(s, 'tank', rel(p.pos, 0, -1.5));
    const back = spawnEnemy(s, 'tank', rel(p.pos, 0, 1.5));
    stepSim(s, [aimAt(rel(p.pos, 0, -5)), fire]);
    expect(front.hp).toBe(TANK - dmg('laserSword') * 1.5);
    expect(back.hp).toBe(TANK);
  });

  it('the fly swatter slaps hard, but only right in front', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('flySwatter');
    const close = spawnEnemy(s, 'tank', rel(p.pos, 0, -1.2));
    const far = spawnEnemy(s, 'tank', rel(p.pos, 0, -2.6));
    stepSim(s, [aimAt(rel(p.pos, 0, -5)), fire]);
    expect(close.hp).toBe(TANK - dmg('flySwatter') * 1.5);
    expect(far.hp).toBe(TANK);
    expect(dmg('flySwatter')).toBeGreaterThan(dmg('laserSword') * 2);
  });

  it('the pixel rail hits everything in a line at once, but not what is off the line', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('pixelRail');
    const a = spawnEnemy(s, 'tank', rel(p.pos, 0, -2));
    const b = spawnEnemy(s, 'tank', rel(p.pos, 0, -4));
    const off = spawnEnemy(s, 'tank', rel(p.pos, 2, -3));
    stepSim(s, [aimAt(rel(p.pos, 0, -6)), fire]);
    // (the near one gets the close-range bonus)
    expect(a.hp).toBe(TANK - dmg('pixelRail') * 1.5);
    expect(b.hp).toBe(TANK - dmg('pixelRail'));
    expect(off.hp).toBe(TANK);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'railFired' }));
  });

  it('the bubble wand traps the monster it hits in a bubble for a while', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos.z = 66.5;
    p.weapons = held('bubbleWand');
    const e = spawnEnemy(s, 'tank', rel(p.pos, 0, -5));
    stepSim(s, [aimAt(e.pos), fire]);
    run(s, 30);
    expect(e.hp).toBe(TANK - dmg('bubbleWand'));
    expect(e.stuckUntil).toBeGreaterThan(s.tick + 60);
    const at = { ...e.pos };
    run(s, 60);
    expect(Math.hypot(e.pos.x - at.x, e.pos.z - at.z)).toBeLessThan(0.05);
  });

  it('the magnet glove pulls the monsters in front together toward the crosshair', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('magnetGlove');
    const target = rel(p.pos, 0, -4);
    const a = spawnEnemy(s, 'tank', rel(p.pos, -2, -5));
    const b = spawnEnemy(s, 'tank', rel(p.pos, 2, -5));
    const behind = spawnEnemy(s, 'tank', rel(p.pos, 0, 4));
    for (const e of [a, b, behind]) e.speed = 0;
    const gap = () => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z);
    const before = gap();
    stepSim(s, [aimAt(target), fire]);
    expect(s.events.some(ev => ev.type === 'magnetPull')).toBe(true);
    run(s, 20);
    expect(gap()).toBeLessThan(before - 1.5);
    expect(a.hp).toBeLessThan(TANK);
    expect(behind.hp).toBe(TANK);
  });

  it('the yo-yo flies out and back and hits the same monster on both ways', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos.z = 66.5;
    p.weapons = held('yoyoLauncher');
    const e = spawnEnemy(s, 'tank', rel(p.pos, 0, -3));
    e.speed = 0;
    stepSim(s, [aimAt(rel(p.pos, 0, -6)), fire]);
    run(s, 90);
    expect(s.projectiles).toHaveLength(0);
    // close range both times
    expect(e.hp).toBeCloseTo(TANK - 2 * dmg('yoyoLauncher') * 1.5);
  });

  it('candy cannon fires a spread of 6 pellets', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('candyCannon');
    stepSim(s, [aimAt(rel(p.pos, 0, -5)), fire]);
    expect(s.projectiles).toHaveLength(6);
    expect(new Set(s.projectiles.map(b => b.vel.x.toFixed(3))).size).toBe(6);
  });

  it('hotdog slinger bursts on impact and leaves a sticky mustard puddle', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos.z = 66.5;
    p.weapons = held('hotdogSlinger');
    const target = rel(p.pos, 0, -6);
    const e = spawnEnemy(s, 'tank', target);
    e.speed = 0;
    stepSim(s, [aimAt(target), fire]);
    run(s, HOTDOG.flightTicks);
    // ketchup burst on impact
    expect(e.hp).toBeLessThanOrEqual(TANK - HOTDOG.impact);
    // the mustard keeps hurting a little and slows whatever stands in it
    run(s, 30);
    expect(e.slowUntil).toBeGreaterThan(s.tick);
    run(s, 120);
    expect(e.hp).toBeLessThan(TANK - HOTDOG.impact);
    expect(e.hp).toBeGreaterThan(TANK - HOTDOG.impact - 50);
  });

  it('boomerang pierces and comes back', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos.z = 66.5;
    p.weapons = held('joystickBoomerang');
    const a = spawnEnemy(s, 'tank', rel(p.pos, 0, -4));
    const b = spawnEnemy(s, 'tank', rel(p.pos, 0, -5.5));
    a.speed = b.speed = 0;
    stepSim(s, [aimAt(rel(p.pos, 0, -6)), fire]);
    run(s, 120);
    expect(a.hp).toBe(TANK - 2 * dmg('joystickBoomerang'));
    expect(b.hp).toBe(TANK - 2 * dmg('joystickBoomerang'));
    expect(s.projectiles).toHaveLength(0);
  });

  it('disco ball zaps the nearest enemies around', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('discoBall');
    const es = [rel(p.pos, 4, 0), rel(p.pos, -4, 0), rel(p.pos, 0, 4.5)].map(pos => spawnEnemy(s, 'tank', pos));
    stepSim(s, [fire]);
    expect(es.map(e => e.hp)).toEqual(Array(3).fill(TANK - dmg('discoBall')));
    expect(p.weapons[0].cooldown).toBeGreaterThan(3);
  });

  it('the banana is thrown in an arc to where you aim, up to 5 tiles, and lies there as a mine', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('bananaMine');
    const spot = rel(p.pos, 3, 0);
    stepSim(s, [aimAt(spot), fire]);
    // in the air first, as a bomb is
    expect(s.mines).toHaveLength(0);
    expect(s.projectiles.some(x => x.kind === 'bananaMine' && x.behavior === 'lob')).toBe(true);
    run(s, MINE.flightTicks + 1);
    expect(s.mines).toHaveLength(1);
    expect(s.mines[0].pos).toEqual(spot);
    // aimed further: it comes down at the most 5 tiles off
    p.weapons[0].cooldown = 0;
    stepSim(s, [aimAt(rel(p.pos, 0, -12)), fire]);
    run(s, MINE.flightTicks + 1);
    expect(Math.hypot(s.mines[1].pos.x - p.pos.x, s.mines[1].pos.z - p.pos.z)).toBeCloseTo(MINE.throwRange, 1);
  });

  it('a banana thrown at a wall lies on the floor in front of it, on the thrower\'s side', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('bananaMine');
    // the nearest wall tile straight ahead within the throw
    let wall: { x: number; z: number } | null = null;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
      for (let k = 1; k <= 4 && !wall; k++) {
        const q = rel(p.pos, dx * k, dz * k);
        if (s.map.tiles[Math.floor(q.z) * s.map.w + Math.floor(q.x)] === Tile.Wall) wall = q;
      }
    if (!wall) {
      // (no wall that close on this map: put the player in front of the border)
      p.pos = { x: 2.5, z: s.map.h / 2 };
      wall = { x: 0.5, z: p.pos.z };
    }
    stepSim(s, [aimAt(wall), fire]);
    run(s, MINE.flightTicks + 1);
    expect(s.mines).toHaveLength(1);
    const m = s.mines[0].pos;
    expect(s.map.tiles[Math.floor(m.z) * s.map.w + Math.floor(m.x)]).not.toBe(Tile.Wall);
    expect(Math.hypot(m.x - p.pos.x, m.z - p.pos.z)).toBeLessThan(Math.hypot(wall.x - p.pos.x, wall.z - p.pos.z));
  });

  it('banana mine explodes when an enemy touches it', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('bananaMine');
    const spot = { ...p.pos };
    stepSim(s, [aimAt(spot), fire]);
    run(s, MINE.flightTicks + 1);
    expect(s.mines).toHaveLength(1);
    p.pos = rel(spot, 6, 0);
    run(s, 40);
    expect(s.mines).toHaveLength(1);
    const blob = spawnEnemy(s, 'blob', rel(spot, 0.5, 0));
    const tank = spawnEnemy(s, 'tank', rel(spot, 2, 0));
    const events = run(s, 2);
    expect(events.some(e => e.type === 'explosion')).toBe(true);
    expect(s.mines).toHaveLength(0);
    expect(s.enemies.includes(blob)).toBe(false);
    expect(tank.hp).toBe(TANK - dmg('bananaMine'));
    expect(p.hp).toBe(100);
  });

  it('keeps at most 5 mines per player', () => {
    const s = quietSim();
    const p = s.players[0];
    p.weapons = held('bananaMine');
    const start = { ...p.pos };
    for (let i = 0; i < 6; i++) {
      p.pos = rel(start, (i % 3) * 2 - 2, i < 3 ? 0 : 2);
      p.weapons[0].cooldown = 0;
      stepSim(s, [aimAt(p.pos), fire]);
      run(s, MINE.flightTicks + 1);
    }
    expect(s.mines).toHaveLength(5);
    expect(s.mines.some(m => m.pos.x === start.x - 2 && m.pos.z === start.z)).toBe(false);
  });

  it('bomb lands at the aim point and blasts everything within 3 tiles', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos.z = 66.5;
    p.weapons = held('bomb');
    const target = rel(p.pos, 0, -6);
    const inside = spawnEnemy(s, 'tank', rel(target, 2.2, 0));
    const outside = spawnEnemy(s, 'tank', rel(target, 4.5, 0));
    stepSim(s, [aimAt(target), fire]);
    const events = run(s, 50);
    expect(events.filter(e => e.type === 'explosion')).toHaveLength(1);
    expect(inside.hp).toBe(TANK - dmg('bomb'));
    expect(outside.hp).toBe(TANK);
  });

  it('raises the damage with the level (the Pixel Blaster by its own table)', () => {
    const s = quietSim();
    const p = s.players[0];
    p.pos.z = 66.5;
    p.weapons = [{ kind: 'pixelBlaster', level: 2, cooldown: 0 }];
    const e = spawnEnemy(s, 'tank', rel(p.pos, 0, -6));
    stepSim(s, [aimAt(e.pos), fire]);
    run(s, 40);
    expect(e.hp).toBeCloseTo(TANK - dmg('pixelBlaster') * BLASTER.power[1], 6);
  });

  it('splitter leaves two splitlings', () => {
    const s = quietSim();
    const e = spawnEnemy(s, 'splitter', rel(s.players[0].pos, 0, -6));
    e.hp = 1;
    run(s, 40, () => [aimAt(e.pos), fire]);
    expect(s.enemies.filter(x => x.kind === 'splitling').length).toBeGreaterThanOrEqual(1);
    expect(s.enemies.includes(e)).toBe(false);
  });
});

describe('reach', () => {
  /** the floor cleared of everything but its outer wall, so a shot can fly as far as it goes */
  const open = () => {
    const s = quietSim();
    const m = s.map;
    s.map = { ...m, tiles: m.tiles.map((t, i) => (i % m.w === 0 || i % m.w === m.w - 1 || i < m.w || i >= m.w * (m.h - 1) ? t : 0) as typeof t) };
    s.players[0].pos = { x: m.w / 2, z: m.h - 3 };
    return s;
  };

  it('a Pixel Blaster bolt does all its damage up to 10 tiles, then 15 % less with every tile, and is spent when nothing is left', () => {
    const at = (d: number) => {
      const s = open();
      const p = s.players[0];
      const e = spawnEnemy(s, 'tank', rel(p.pos, 0, -d));
      stepSim(s, [aimAt(e.pos), fire]);
      run(s, 60);
      return (TANK - e.hp) / dmg('pixelBlaster');
    };
    expect(at(8)).toBeCloseTo(1, 5);
    // (it counts where the bolt meets the tank's side, a little before its middle: at 12 tiles about 11)
    expect(at(12)).toBeGreaterThan(0.75);
    expect(at(12)).toBeLessThan(0.9);
    expect(at(15)).toBeLessThan(at(12));
    expect(at(15)).toBeGreaterThan(0);
    expect(at(18.5)).toBe(0);
  });

  it('a sweet of the Candy Cannon does all its damage up to 6 tiles, 80 % up to 7 and half up to 8', () => {
    const at = (d: number) => {
      const s = open();
      const p = s.players[0];
      p.weapons = held('candyCannon');
      const e = spawnEnemy(s, 'tank', rel(p.pos, 0, -d));
      stepSim(s, [aimAt(e.pos), fire]);
      run(s, 60);
      return TANK - e.hp;
    };
    // (it counts where the sweet meets the tank's side, about 0.75 tiles before its middle)
    const near = at(5), mid = at(7.4), far = at(8.4);
    expect(mid / near).toBeCloseTo(0.8, 5);
    expect(far / near).toBeCloseTo(0.5, 5);
    expect(at(9.5)).toBe(0);
  });

  /** the open floor with a block of wall (a building) from (bx, bz), w wide and d deep */
  const withBlock = (bx: number, bz: number, w: number, d: number) => {
    const s = open();
    const m = s.map;
    s.map = { ...m, tiles: m.tiles.map((t, i) => (i % m.w >= bx && i % m.w < bx + w && Math.floor(i / m.w) >= bz && Math.floor(i / m.w) < bz + d ? 1 : t) as typeof t) };
    return s;
  };

  it('from the edge of a roof a bolt goes down onto a monster on the floor below, in first person too', () => {
    const s = withBlock(20, 40, 8, 8);
    const p = s.players[0];
    p.pos = { x: 24.5, z: 47.7 };
    p.perched = true;
    const e = spawnEnemy(s, 'tank', { x: 24.5, z: 52.7 });
    e.speed = 0;
    stepSim(s, [{ type: 'aim', playerId: 0, point: e.pos, pitch: -0.35 }, fire]);
    for (let i = 0; i < 40; i++) stepSim(s, [{ type: 'aim', playerId: 0, point: e.pos, pitch: -0.35 }]);
    expect(e.hp).toBeLessThan(TANK);
  });

  it('from a jetpack a bolt flies over a building onto a monster behind it', () => {
    const s = withBlock(20, 40, 4, 4);
    const p = s.players[0];
    p.pos = { x: 22, z: 46.5 };
    Object.assign(p, { jetpack: true, jetFuel: 300, flying: true });
    const e = spawnEnemy(s, 'tank', { x: 22, z: 36.5 });
    e.speed = 0;
    stepSim(s, [aimAt(e.pos), fire, { type: 'fly', playerId: 0 }]);
    for (let i = 0; i < 40; i++) stepSim(s, [{ type: 'fly', playerId: 0 }]);
    expect(e.hp).toBeLessThan(TANK);
  });

  it('from the floor a bolt stops at a building in its way', () => {
    const s = withBlock(20, 40, 4, 4);
    const p = s.players[0];
    p.pos = { x: 22, z: 46.5 };
    const e = spawnEnemy(s, 'tank', { x: 22, z: 36.5 });
    e.speed = 0;
    stepSim(s, [aimAt(e.pos), fire]);
    run(s, 40);
    expect(e.hp).toBe(TANK);
  });

  it('the Pixel Rail hits with full damage as far as the first wall, however far that is', () => {
    const s = open();
    const p = s.players[0];
    p.weapons = held('pixelRail');
    const e = spawnEnemy(s, 'tank', rel(p.pos, 0, -40));
    stepSim(s, [aimAt(e.pos), fire]);
    expect(TANK - e.hp).toBeCloseTo(dmg('pixelRail'), 5);
  });
});
