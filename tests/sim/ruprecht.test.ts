import { describe, expect, it } from 'vitest';
import { BOSS_RUSH } from '../../src/sim/config/floors';
import { floor01 } from '../../src/sim/config/floor01';
import { createSim, stepSim } from '../../src/sim/sim';
import { alertBoss, BRAWL, bossScale, spawnBoss } from '../../src/sim/systems/boss';
import { damageEnemy } from '../../src/sim/systems/combat';
import { RUPRECHT } from '../../src/sim/systems/ruprecht';
import type { SimState } from '../../src/sim/types';
import { quietSim, rel } from './helpers';
import { en } from '../../src/i18n/en';
import { spawnWild } from '../../src/sim/systems/wild-boss';

/** Knecht Ruprecht on the plaza, awake, a few steps from the player */
function withRuprecht(seed = 7): SimState {
  const s = quietSim(seed);
  s.players[0].invulnUntil = Number.MAX_SAFE_INTEGER;
  spawnBoss(s, 'ruprecht', rel(s.players[0].pos, 0, -5));
  alertBoss(s, s.boss!);
  return s;
}

const body = (s: SimState) => s.enemies.find(e => e.id === s.boss!.enemyId)!;

describe('Knecht Ruprecht', () => {
  it('is a boss of his own, in the Boss Rush before Angry Dominik and in the Boss Brawl', () => {
    const at = BOSS_RUSH.findIndex(b => b.boss === 'ruprecht');
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBe(BOSS_RUSH.length - 2);
    expect(BOSS_RUSH[BOSS_RUSH.length - 1].boss).toBe('dominik');
    expect(BRAWL.kinds).toContain('ruprecht');
  });

  it('comes with his own health and size', () => {
    const s = withRuprecht();
    const e = body(s);
    expect(e.kind).toBe('ruprecht');
    expect(e.maxHp).toBeCloseTo(RUPRECHT.hp * bossScale(s));
    expect(e.radius).toBe(RUPRECHT.radius);
  });

  it('attacks: blows that are warned of on the floor (his rod, his coal) or elves out of his sack', () => {
    let warned = false, elves = false;
    for (let seed = 1; seed <= 12 && !(warned && elves); seed++) {
      const s = withRuprecht(seed);
      for (let i = 0; i < 12 * 60; i++) {
        stepSim(s, []);
        if (s.events.some(ev => ev.type === 'blastWarning')) warned = true;
        if (s.enemies.some(e => e.kind === 'elf')) elves = true;
      }
    }
    expect(warned).toBe(true);
    expect(elves).toBe(true);
  });

  it('when he falls he leaves a golden crate', () => {
    const s = withRuprecht();
    const events = [];
    damageEnemy(s, body(s), 1e9, 'pixelBlaster', 0);
    for (let i = 0; i < 5; i++) {
      stepSim(s, []);
      events.push(...s.events);
    }
    expect(events.some(e => e.type === 'bossDead' && e.kind === 'ruprecht')).toBe(true);
    expect(s.crates.some(c => c.golden)).toBe(true);
  });

  it('has a name to show on the boss bar and in the toast', () => {
    expect((en as Record<string, string>)['boss.ruprecht']).toBe('Knecht Ruprecht');
  });

  it('as a wild boss he leaves no golden crate of his own', () => {
    const s = quietSim();
    spawnWild(s, 'ruprecht', rel(s.players[0].pos, 0, -6));
    damageEnemy(s, body(s), 1e9, 'pixelBlaster', 0);
    for (let i = 0; i < 5; i++) stepSim(s, []);
    expect(s.crates.some(c => c.golden)).toBe(false);
  });

  it('his rod and quake come with him as he walks: their marks on the floor move along with him', () => {
    const s = withRuprecht();
    const e = body(s);
    s.blasts.push({ id: s.nextId++, pos: { x: e.pos.x + 2, z: e.pos.z }, radius: 1.2, createdAt: s.tick, at: s.tick + 600, damage: 10, follow: { id: e.id, dx: 2, dz: 0 } });
    const b = s.blasts[s.blasts.length - 1];
    const start = { ...e.pos };
    s.boss!.nextAttackAt = Number.MAX_SAFE_INTEGER;
    for (let i = 0; i < 60; i++) stepSim(s, []);
    // (he has walked on, toward the player, and the mark with him: one tick behind at most)
    expect(Math.hypot(e.pos.x - start.x, e.pos.z - start.z)).toBeGreaterThan(1);
    expect(Math.hypot(b.pos.x - (e.pos.x + 2), b.pos.z - e.pos.z)).toBeLessThan(0.1);
  });

  it('his quake: rings of strikes side by side round him, so a ring hits a player only once', () => {
    let rings: { pos: { x: number; z: number }; at: number }[] = [];
    for (let seed = 1; seed <= 40 && !rings.length; seed++) {
      const s = withRuprecht(seed);
      for (let i = 0; i < 30 * 60 && !rings.length; i++) {
        stepSim(s, []);
        rings = s.blasts.filter(b => b.follow && b.radius === RUPRECHT.quakeRadius);
      }
    }
    expect(rings.length).toBeGreaterThan(10);
    const reach = RUPRECHT.quakeRadius + 0.4;
    const first = rings.filter(b => b.at === Math.min(...rings.map(r => r.at)));
    for (const a of first)
      for (const b of first) if (a !== b) expect(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)).toBeGreaterThan(2 * reach - 0.15);
  });

  it('the Boss Rush gets to him and on to Angry Dominik', () => {
    const s = createSim(floor01, 5, { mode: 'bossrush', players: 1 });
    expect(s.run.floors[BOSS_RUSH.length - 2]).toBe(BOSS_RUSH[BOSS_RUSH.length - 2].map);
  });
});
