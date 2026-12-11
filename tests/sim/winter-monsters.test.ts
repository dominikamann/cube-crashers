import { describe, expect, it } from 'vitest';
import { applySnapshot, serializeSnapshot } from '../../src/net/snapshot';
import { GRANTLER } from '../../src/sim/config/balance';
import { floorWinter } from '../../src/sim/config/floor-winter';
import { floor01 } from '../../src/sim/config/floor01';
import { createSim, stepSim } from '../../src/sim/sim';
import { damageEnemy } from '../../src/sim/systems/combat';
import { spawnEnemy } from '../../src/sim/systems/enemies';
import { HORDE_COMPS, WINTER_COMPS } from '../../src/sim/systems/hordes';
import type { EnemyKind } from '../../src/sim/types';
import { quietSim, rel } from './helpers';
import { enterFloor } from '../../src/sim/systems/run';

const WINTER_KINDS: EnemyKind[] = ['snowman', 'elf', 'grantler'];

describe("Winter Wonderland's monsters", () => {
  it('its own hordes bring snowmen, elves and the Frostgrantler, and its floor fills with them (and only its floor)', () => {
    const kinds = new Set(WINTER_COMPS.flatMap(n => HORDE_COMPS[n].map(g => g.kind)));
    for (const k of WINTER_KINDS) expect(kinds.has(k), k).toBe(true);
    const seen = new Set<EnemyKind>();
    for (let seed = 1; seed <= 8; seed++) for (const e of createSim(floorWinter, seed).enemies) seen.add(e.kind);
    for (const k of ['snowman', 'elf'] as EnemyKind[]) expect(seen.has(k), k).toBe(true);
    for (let seed = 1; seed <= 6; seed++) for (const e of createSim(floor01, seed).enemies) expect(WINTER_KINDS).not.toContain(e.kind);
  });

  it('a snowman keeps its distance and throws a snowball that bursts where the player stood', () => {
    const s = quietSim();
    const p = s.players[0];
    p.invulnUntil = Number.MAX_SAFE_INTEGER;
    const e = spawnEnemy(s, 'snowman', rel(p.pos, 0, -6));
    let ball = null;
    for (let i = 0; i < 300 && !ball; i++) {
      stepSim(s, []);
      ball = s.blasts.find(b => b.snow);
    }
    expect(ball).toBeTruthy();
    expect(Math.hypot(ball!.pos.x - p.pos.x, ball!.pos.z - p.pos.z)).toBeLessThan(1);
    expect(Math.hypot(ball!.snow!.x - e.pos.x, ball!.snow!.z - e.pos.z)).toBeLessThan(1.5);
  });

  it('the Frostgrantler snatches coins from whoever he touches and runs off with them', () => {
    const s = quietSim();
    const p = s.players[0];
    p.coins = 100;
    const e = spawnEnemy(s, 'grantler', rel(p.pos, 0, -0.5));
    let stole = false;
    for (let i = 0; i < 30 && !stole; i++) {
      stepSim(s, []);
      stole = s.events.some(ev => ev.type === 'grantlerSteal');
    }
    expect(stole).toBe(true);
    expect(p.coins).toBe(100 - GRANTLER.steal);
    expect(e.loot).toEqual({ playerId: p.id, coins: GRANTLER.steal });
    const before = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    for (let i = 0; i < 60; i++) stepSim(s, []);
    expect(Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)).toBeGreaterThan(before + 1);
    // (and he takes no more than his one haul)
    expect(p.coins).toBe(100 - GRANTLER.steal);
  });

  it('takes no more than a player has', () => {
    const s = quietSim();
    const p = s.players[0];
    p.coins = 7;
    const e = spawnEnemy(s, 'grantler', rel(p.pos, 0, -0.4));
    for (let i = 0; i < 20 && !e.loot; i++) stepSim(s, []);
    expect(e.loot?.coins).toBe(7);
    expect(p.coins).toBe(0);
  });

  it('brought down, he gives the coins back to whom he took them from, and the one who caught him scores', () => {
    const s = createSim(floorWinter, 3, { mode: 'versus', players: 2, versus: { mode: 'ffa', rule: 'score' } });
    s.enemies = [];
    const [victim, catcher] = s.players;
    victim.coins = 10;
    catcher.coins = 0;
    const e = spawnEnemy(s, 'grantler', rel(victim.pos, 8, 0));
    e.loot = { playerId: victim.id, coins: 25 };
    const score = s.score;
    damageEnemy(s, e, 9999, 'pixelBlaster', catcher.id);
    stepSim(s, []);
    expect(victim.coins).toBeGreaterThanOrEqual(35);
    expect(catcher.coins).toBeLessThan(25);
    expect(s.score).toBeGreaterThan(score + GRANTLER.catchScore - 1);
  });

  it('brought down by anything (no player), the coins still go back', () => {
    const s = quietSim();
    const p = s.players[0];
    p.coins = 0;
    const e = spawnEnemy(s, 'grantler', rel(p.pos, 8, 0));
    e.loot = { playerId: p.id, coins: 20 };
    e.hp = 0;
    stepSim(s, []);
    expect(p.coins).toBe(20);
    expect(s.enemies).not.toContain(e);
  });

  it('if whom he robbed has left the game, the coins lie where he fell, a bag for anyone', () => {
    const s = quietSim();
    const p = s.players[0];
    const e = spawnEnemy(s, 'grantler', rel(p.pos, 8, 0));
    e.loot = { playerId: 99, coins: 20 };
    damageEnemy(s, e, 9999, 'pixelBlaster', p.id);
    stepSim(s, []);
    const bag = s.crates.find(c => c.coins === 20);
    expect(bag).toBeDefined();
    expect(Math.hypot(bag!.pos.x - e.pos.x, bag!.pos.z - e.pos.z)).toBeLessThan(2);
  });

  it('a Frostgrantler still out with his haul when the floor is left gives it back', () => {
    const s = createSim(floor01, 4, { mode: 'run', between: ['race', 'lane', 'maze', 'shaft'] });
    const p = s.players[0];
    p.coins = 0;
    const e = spawnEnemy(s, 'grantler', rel(p.pos, 8, 0));
    e.loot = { playerId: p.id, coins: 25 };
    enterFloor(s, 1);
    expect(p.coins).toBe(25);
  });

  it('the new monsters go over the wire to the other screens', () => {
    const s = quietSim();
    for (const [i, k] of WINTER_KINDS.entries()) spawnEnemy(s, k, rel(s.players[0].pos, 3 + i, 3));
    const c = quietSim();
    applySnapshot(c, JSON.parse(serializeSnapshot(s, [])).state);
    expect(c.enemies.map(e => e.kind)).toEqual(WINTER_KINDS);
  });
});
