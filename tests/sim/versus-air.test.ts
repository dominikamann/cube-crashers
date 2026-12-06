import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { createSim } from '../../src/sim/sim';
import { explode, updateMines, updateProjectiles } from '../../src/sim/systems/combat';
import { BOMB, MINE } from '../../src/sim/config/weapons';
import { JUMP_TICKS } from '../../src/sim/config/balance';
import { EYE_HEIGHT } from '../../src/input/first-person';
import { stepSim } from '../../src/sim/sim';
import { shotHeight, SHOT_HEIGHT } from '../../src/sim/systems/shot-height';
import type { Player, SimState } from '../../src/sim/types';

const match = (players = 2) => {
  const s = createSim(FLOORS.arena.map, 3, { mode: 'versus', players, versus: { mode: 'ffa', rule: 'score' } });
  // the rival stands in the middle of the open arena, anyone else far from the line of fire
  const mid = { x: s.map.w / 2 + 0.5, z: s.map.h / 2 + 0.5 };
  s.players.forEach((p, i) => (p.pos = i === 1 ? { ...mid } : { x: mid.x, z: mid.z + 5 }));
  return s;
};

/** the first player fires along +x from `back` behind the second, and the shot flies until it is past them */
function fire(s: SimState, back = 3): void {
  const [a, b] = s.players;
  for (const p of s.players) p.invulnUntil = 0;
  s.enemies = [];
  a.pos = { x: b.pos.x - back, z: b.pos.z };
  s.projectiles.push({ id: s.nextId++, kind: 'pixelBlaster', behavior: 'bolt', pos: { ...a.pos }, vel: { x: 12, z: 0 }, damage: 10, pierce: 5, until: s.tick + 600, hitIds: [-1 - a.id], ownerId: a.id });
  for (let i = 0; i < 40; i++) updateProjectiles(s);
}
const hurt = (p: Player) => p.hp < p.maxHp;

describe('shots have a height', () => {
  it('from the floor a shot goes up to a rival on a jetpack and hits', () => {
    const s = match();
    s.players[1].flying = true;
    fire(s);
    expect(hurt(s.players[1])).toBe(true);
  });

  it('between two flyers it stays up', () => {
    const s = match();
    s.players[0].flying = true;
    s.players[1].flying = true;
    fire(s);
    expect(hurt(s.players[1])).toBe(true);
    expect(shotHeight(s.projectiles[0] ?? { arc: { x: 0, z: 0, lift: 2.5, end: 2.5, reach: 1 }, pos: { x: 0, z: 0 } } as never)).toBe(SHOT_HEIGHT.fly);
  });

  it('from a jetpack it comes down onto a rival on the floor', () => {
    const s = match();
    s.players[0].flying = true;
    fire(s);
    expect(hurt(s.players[1])).toBe(true);
  });

  it('a jump takes a rival over a shot on the floor', () => {
    const s = match();
    // (halfway through the jump: as high as it goes)
    s.players[1].air = JUMP_TICKS / 2;
    fire(s);
    expect(hurt(s.players[1])).toBe(false);
  });

  it('only while the feet are above the shot: just off the floor or nearly down again, it hits', () => {
    for (const air of [JUMP_TICKS - 2, 2]) {
      const s = match();
      s.players[1].air = air;
      fire(s);
      expect(hurt(s.players[1]), `air ${air}`).toBe(true);
    }
  });

  it('a shot at a rival on the floor passes under a flyer who comes into its way', () => {
    const s = match(3);
    const [, target, flyer] = s.players;
    fire(s, 6);
    expect(hurt(target)).toBe(true);
    // the same again, and this time someone flies into the line of fire after the shot is on its way
    const t = match(3);
    for (const p of t.players) p.invulnUntil = 0;
    t.enemies = [];
    const [a, b, c] = t.players;
    a.pos = { x: b.pos.x - 6, z: b.pos.z };
    c.pos = { x: -50, z: -50 };
    t.projectiles.push({ id: t.nextId++, kind: 'pixelBlaster', behavior: 'bolt', pos: { ...a.pos }, vel: { x: 12, z: 0 }, damage: 10, pierce: 5, until: t.tick + 600, hitIds: [-1 - a.id], ownerId: a.id });
    updateProjectiles(t);
    c.pos = { x: b.pos.x - 3, z: b.pos.z };
    c.flying = true;
    for (let i = 0; i < 40; i++) updateProjectiles(t);
    expect(hurt(c)).toBe(false);
    expect(hurt(b)).toBe(true);
    void flyer;
  });

  it('a shot up at a flyer passes over a rival on the floor behind them', () => {
    const s = match(3);
    const [a, b, c] = s.players;
    b.flying = true;
    fire(s, 3);
    void a;
    expect(hurt(b)).toBe(true);
    // (the third player stands further along the line, on the floor)
    const t = match(3);
    const [, f, g] = t.players;
    f.flying = true;
    for (const p of t.players) p.invulnUntil = 0;
    t.enemies = [];
    t.players[0].pos = { x: f.pos.x - 3, z: f.pos.z };
    g.pos = { x: f.pos.x + 1.5, z: f.pos.z };
    t.projectiles.push({ id: t.nextId++, kind: 'pixelBlaster', behavior: 'bolt', pos: { ...t.players[0].pos }, vel: { x: 12, z: 0 }, damage: 10, pierce: 5, until: t.tick + 600, hitIds: [], ownerId: t.players[0].id });
    for (let i = 0; i < 40; i++) updateProjectiles(t);
    expect(hurt(f)).toBe(true);
    expect(hurt(g)).toBe(false);
    void c;
  });
});

/** the first player throws a bomb that lands `off` beside the second, who is up on a jetpack */
function bomb(s: SimState, off: number, fromAir: boolean): Player {
  const [a, b] = s.players;
  for (const p of s.players) p.invulnUntil = 0;
  s.enemies = [];
  b.flying = true;
  a.flying = fromAir;
  a.pos = { x: b.pos.x - 5, z: b.pos.z };
  const target = { x: b.pos.x - off, z: b.pos.z };
  s.projectiles.push({ id: s.nextId++, kind: 'bomb', behavior: 'lob', pos: { ...a.pos }, vel: { x: 0, z: 0 }, damage: 0, pierce: 0, hitIds: [], ownerId: a.id, from: { ...a.pos }, target, launchedAt: s.tick, until: s.tick + 1, land: { radius: BOMB.radius, damage: 60 } });
  s.tick += 2;
  updateProjectiles(s);
  return b;
}

describe('what goes off under someone on a jetpack', () => {
  it('a bomb thrown from the floor gets a flyer right above it', () => {
    expect(hurt(bomb(match(), 0.5, false))).toBe(true);
  });
  it('but not one at the edge of the blast', () => {
    expect(hurt(bomb(match(), BOMB.radius - 0.3, false))).toBe(false);
  });
  it('a bomb thrown from a jetpack gets a flyer anywhere in the blast', () => {
    expect(hurt(bomb(match(), BOMB.radius - 0.3, true))).toBe(true);
  });
  it('a banana mine does nothing to whoever flies over it', () => {
    const s = match();
    const [a, b] = s.players;
    b.invulnUntil = 0;
    b.flying = true;
    explode(s, { ...b.pos }, MINE.radius, { enemy: 60 }, 'bananaMine', a.id);
    void updateMines;
    expect(hurt(b)).toBe(false);
  });
  it('the disco ball flashes at a rival on a jetpack too', () => {
    const s = match();
    const [a, b] = s.players;
    for (const p of s.players) p.invulnUntil = 0;
    s.enemies = [];
    a.pos = { x: b.pos.x - 3, z: b.pos.z };
    b.flying = true;
    a.weapons = [{ kind: 'discoBall', level: 1, cooldown: 0 }];
    a.selected = 0;
    stepSim(s, [{ type: 'fire', playerId: a.id }]);
    expect(hurt(b)).toBe(true);
  });
});

describe('first person: a rival high in a jump (1.6.27)', () => {
  /** the first player looks at the second from `back` behind, with the view tilted by `pitch`, and fires */
  const shoot = (s: SimState, pitch: number, back: number, dir = { x: 1, z: 0 }) => {
    const [a, b] = s.players;
    for (const p of s.players) p.invulnUntil = 0;
    s.enemies = [];
    a.pos = { x: b.pos.x - dir.x * back, z: b.pos.z - dir.z * back };
    a.aimPitch = pitch;
    s.projectiles.push({ id: s.nextId++, kind: 'pixelBlaster', behavior: 'bolt', pos: { ...a.pos }, vel: { x: 12 * dir.x, z: 12 * dir.z }, damage: 10, pierce: 5, until: s.tick + 600, hitIds: [-1 - a.id], ownerId: a.id });
    for (let i = 0; i < 40; i++) updateProjectiles(s);
  };
  /** the view on the middle of a rival at the top of a jump, `back` away (the eyes at EYE_HEIGHT, the body 1.8 tall) */
  const onBody = (back: number) => Math.atan((1.3 + 0.9 - EYE_HEIGHT) / back);

  it('a shot fired up at them hits them up there (it used to pass over their head)', () => {
    const s = match();
    s.players[1].air = JUMP_TICKS / 2;
    shoot(s, onBody(4), 4);
    expect(hurt(s.players[1])).toBe(true);
  });

  it('a shot aimed under their feet passes under them, on a flat map too', () => {
    const s = match();
    s.players[1].air = JUMP_TICKS / 2;
    // (the view on the floor just in front of them)
    shoot(s, -Math.atan(EYE_HEIGHT / 4), 4);
    expect(hurt(s.players[1])).toBe(false);
  });

  it('a very high jump (a leap off a ramp) is hit on the body as well', () => {
    const s = createSim(FLOORS.hills.map, 3, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'score' } });
    s.players[1].pos = { x: 32.5, z: 53.5 };
    s.players[0].pos = { x: 32.5, z: 58.5 };
    // (a ramp leap: longer and 1.6 times as high, at its top)
    s.players[1].leap = 50;
    s.players[1].air = 25;
    shoot(s, Math.atan((2.08 + 0.9 - EYE_HEIGHT) / 5), 5, { x: 0, z: -1 });
    expect(hurt(s.players[1])).toBe(true);
  });

  it('seen from above a jump still takes them over a shot on the floor', () => {
    const s = match();
    s.players[1].air = JUMP_TICKS / 2;
    fire(s, 4);
    expect(hurt(s.players[1])).toBe(false);
  });

  it('on the hills, where a shot goes along the line of sight: on their body it hits, under their feet it passes', () => {
    const on = (pitch: number) => {
      const s = createSim(FLOORS.hills.map, 3, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'score' } });
      s.players[1].pos = { x: 32.5, z: 53.5 };
      s.players[0].pos = { x: 32.5, z: 58.5 };
      s.players[1].air = JUMP_TICKS / 2;
      shoot(s, pitch, 5, { x: 0, z: -1 });
      return hurt(s.players[1]);
    };
    expect(on(onBody(5))).toBe(true);
    // (the view on the floor just in front of their feet)
    expect(on(-Math.atan(EYE_HEIGHT / 5))).toBe(false);
  });
});
