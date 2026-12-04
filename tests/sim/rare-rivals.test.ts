import { describe, expect, it } from 'vitest';
import { updateProjectiles } from '../../src/sim/systems/combat';
import { spawnEnemy } from '../../src/sim/systems/enemies';
import { RARE } from '../../src/sim/config/rare';
import { floor01 } from '../../src/sim/config/floor01';
import { BLOCKS_WALKER, hasLos, isFree } from '../../src/sim/map/tilemap';
import { createSim, stepSim } from '../../src/sim/sim';
import { fireRare } from '../../src/sim/systems/rare';
import type { RareKind, SimState } from '../../src/sim/types';

/** a versus match on the Arcade Plaza, the countdown over, the two players three steps apart on open floor */
function duel(rare: RareKind = 'slushMachine'): SimState {
  const s = createSim(floor01, 7, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'score' } });
  while (s.countdown) stepSim(s, []);
  const [a, b] = s.players;
  for (let z = 4; z < s.map.h - 4; z++)
    for (let x = 4; x < s.map.w - 8; x++) {
      const from = { x: x + 0.5, z: z + 0.5 }, to = { x: x + 3.5, z: z + 0.5 };
      if ([0, 1, 2, 3, 4, 5].every(d => isFree(s.map, { x: from.x + d, z: from.z }, 0.6, BLOCKS_WALKER)) && hasLos(s.map, from, to)) {
        a.pos = from;
        b.pos = to;
        a.aim = { x: 1, z: 0 };
        a.invulnUntil = b.invulnUntil = 0;
        a.rare = { kind: rare, until: s.tick + RARE.durationTicks, cooldown: 0 };
        return s;
      }
    }
  throw new Error('no open floor');
}

describe('the Slush Machine against rivals', () => {
  it('hurts a rival in the stream and slows them down for a moment', () => {
    const s = duel();
    const [a, b] = s.players;
    const hp = b.hp;
    expect(fireRare(s, a)).toBe(true);
    expect(b.hp).toBeLessThan(hp);
    expect(b.slowUntil).toBe(s.tick + RARE.slush.rivalSlowTicks);
  });

  it('a chilled rival runs slower', () => {
    const walk = (chilled: boolean) => {
      const s = duel();
      const b = s.players[1];
      if (chilled) b.slowUntil = s.tick + 20;
      const from = { ...b.pos };
      for (let i = 0; i < 20; i++) stepSim(s, [{ type: 'move', playerId: b.id, dir: { x: 1, z: 0 } }]);
      return Math.hypot(b.pos.x - from.x, b.pos.z - from.z);
    };
    expect(walk(true)).toBeLessThan(walk(false) * 0.7);
  });

  it('leaves a teammate alone', () => {
    const d = duel();
    const [a, b] = d.players;
    b.team = a.team = 0;
    d.versus!.mode = 'team';
    const hp = b.hp;
    fireRare(d, a);
    expect(b.hp).toBe(hp);
    expect(b.slowUntil).toBeUndefined();
  });
});

const still = (s: SimState) => stepSim(s, []);

describe('the other weapons against rivals', () => {
  it('the Leaf Blower blows a rival away', () => {
    const s = duel('leafBlower');
    const [a, b] = s.players;
    const x = b.pos.x;
    for (let i = 0; i < 20; i++) fireRare(s, a);
    expect(b.pos.x).toBeGreaterThan(x + 1.5);
  });

  it('the Thunder Hammer smashes a rival in front, and its lightning jumps to one further off', () => {
    const s = duel('thunderHammer');
    const [a, b] = s.players;
    b.pos = { x: a.pos.x + 3, z: a.pos.z };
    const hp = b.hp;
    fireRare(s, a);
    for (let i = 0; i < 30; i++) updateProjectiles(s);
    expect(b.hp).toBeLessThan(hp);
    const t = duel('thunderHammer');
    const [c, d] = t.players;
    // (a monster in its way to come down on, the rival further off for the lightning)
    t.enemies = [];
    const m = spawnEnemy(t, 'tank', { x: c.pos.x + 3, z: c.pos.z });
    m.speed = 0;
    d.pos = { x: c.pos.x + 3 + RARE.hammer.radius + 1.5, z: c.pos.z + 0.6 };
    const before = d.hp;
    fireRare(t, c);
    for (let i = 0; i < 30; i++) updateProjectiles(t);
    expect(d.hp).toBeLessThan(before);
    expect(t.events).toContainEqual(expect.objectContaining({ type: 'teslaChain' }));
  });

  it('the Pizza Cutter cuts a rival', () => {
    const s = duel('pizzaCutter');
    const [a, b] = s.players;
    const hp = b.hp;
    fireRare(s, a);
    for (let i = 0; i < 30; i++) still(s);
    expect(b.hp).toBeLessThan(hp);
  });

  it('the Bubblegum Bazooka bursts on a rival and holds them a moment, then lets go', () => {
    const s = duel('bubblegumBazooka');
    const [a, b] = s.players;
    fireRare(s, a);
    for (let i = 0; i < 30 && !b.stuckUntil; i++) still(s);
    expect(b.stuckUntil).toBeGreaterThan(s.tick);
    expect(b.stuckUntil! - s.tick).toBeLessThanOrEqual(RARE.bubble.rivalStuckTicks);
    const at = { ...b.pos };
    const left = { type: 'move' as const, playerId: b.id, dir: { x: -1, z: 0 } };
    for (let i = 0; i < 20; i++) stepSim(s, [left]);
    expect(b.pos).toEqual(at);
    while (s.tick < b.stuckUntil!) still(s);
    for (let i = 0; i < 20; i++) stepSim(s, [left]);
    expect(b.pos.x).toBeLessThan(at.x - 0.5);
  });

  it('a soap bubble from the Bubble Wand holds a rival too', () => {
    const s = duel();
    const [a, b] = s.players;
    a.rare = null;
    a.weapons = [{ kind: 'bubbleWand', level: 1, cooldown: 0 }];
    a.selected = 0;
    for (let i = 0; i < 30 && !b.stuckUntil; i++) stepSim(s, [{ type: 'aim', playerId: a.id, point: { ...b.pos } }, { type: 'fire', playerId: a.id }]);
    expect(b.stuckUntil).toBeGreaterThan(s.tick);
    expect(s.bubbles.length).toBeGreaterThan(0);
  });

  it("a hotdog puddle slows the owner's rivals", () => {
    const s = duel();
    const [a, b] = s.players;
    s.areas.push({ id: s.nextId++, kind: 'hotdogSlinger', ownerId: a.id, pos: { ...b.pos }, radius: 1.6, damage: 1, interval: 15, nextAt: s.tick, until: s.tick + 150, slows: true });
    still(s);
    expect(b.slowUntil).toBeGreaterThan(s.tick);
  });

  it("a rival walking onto a banana mine sets it off", () => {
    const s = duel();
    const [a, b] = s.players;
    s.mines.push({ id: s.nextId++, pos: { ...b.pos }, ownerId: a.id, damage: 30, armedAt: 0, expiresAt: s.tick + 600 });
    const hp = b.hp;
    still(s);
    expect(s.mines).toHaveLength(0);
    expect(b.hp).toBeLessThan(hp);
  });
});

describe('the Thunder Hammer follows its target', () => {
  it('thrown past a monster a little off its line, it turns to it and smashes it', () => {
    const s = duel('thunderHammer');
    const [a] = s.players;
    s.enemies = [];
    a.aim = { x: 1, z: 0 };
    const m = spawnEnemy(s, 'tank', { x: a.pos.x + 4, z: a.pos.z + 1.6 });
    m.speed = 0;
    const hp = m.hp;
    fireRare(s, a);
    for (let i = 0; i < 30; i++) updateProjectiles(s);
    expect(m.hp).toBeLessThan(hp);
  });
});

describe('the Thunder Hammer and what was aimed at', () => {
  it('follows the monster nearest the crosshair as it moves away to the side', () => {
    const s = duel('thunderHammer');
    const [a] = s.players;
    s.enemies = [];
    a.aim = { x: 1, z: 0 };
    const m = spawnEnemy(s, 'tank', { x: a.pos.x + 6, z: a.pos.z });
    a.aimPoint = { ...m.pos };
    const hp = m.hp;
    fireRare(s, a);
    for (let i = 0; i < 40; i++) {
      m.pos = { x: m.pos.x, z: m.pos.z + 0.06 };
      updateProjectiles(s);
    }
    expect(m.hp).toBeLessThan(hp);
  });
});
