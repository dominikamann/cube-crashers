import { describe, expect, it } from 'vitest';
import { createSim, stepSim } from '../../src/sim/sim';
import { FLOORS } from '../../src/sim/config/floors';
import { spawnEnemy, TOWER_SIEGE } from '../../src/sim/systems/enemies';
import type { Command } from '../../src/sim/types';
import { GATE_PAD, padAtPos, quietSim, rel, run } from './helpers';
import { TOWERS } from '../../src/sim/config/towers';
import { BOSS_TOWER_SHARE } from '../../src/sim/systems/nests';

const PAD = padAtPos(quietSim(), GATE_PAD.x, GATE_PAD.z);
const build: Command = { type: 'build', playerId: 0, padId: PAD, tower: 'frost' };

/** a finished frost tower (it slows, it does not hurt, so the monster lives to reach it) and its builder */
function withTower() {
  const s = quietSim();
  const p = s.players[0];
  p.weapons = [];
  p.coins = TOWERS.frost.cost;
  const pad = s.map.pads.find(x => x.id === PAD)!.pos;
  p.pos = { ...pad };
  stepSim(s, [build]);
  s.towers[0].buildLeft = 0;
  return { s, p, pad, tower: s.towers[0] };
}

describe('monsters and towers', () => {
  it('with no player near, a monster close to a tower goes for it and breaks it', () => {
    const { s, p, pad } = withTower();
    p.pos = rel(pad, 12, 0);
    spawnEnemy(s, 'tank', rel(pad, -2, -2));
    const events = run(s, 1500);
    expect(events.some(e => e.type === 'towerDestroyed')).toBe(true);
    expect(s.towers).toHaveLength(0);
  });

  it('a player close by draws the monster away from the tower', () => {
    const { s, p, pad, tower } = withTower();
    p.pos = rel(pad, -2 - TOWER_SIEGE.playerFar / 2, -2);
    const e = spawnEnemy(s, 'tank', rel(pad, -2, -2));
    run(s, 90);
    expect(tower.hp).toBe(tower.maxHp);
    expect(Math.hypot(e.pos.x - pad.x, e.pos.z - pad.z)).toBeGreaterThan(1.5);
  });

  it('a monster too far from the tower leaves it alone', () => {
    const { s, p, pad, tower } = withTower();
    p.pos = rel(pad, 30, 0);
    const e = spawnEnemy(s, 'tank', rel(pad, -2, -2));
    e.pos = rel(pad, -(TOWER_SIEGE.reach + 2), -2);
    e.speed = 0;
    run(s, 120);
    expect(tower.hp).toBe(tower.maxHp);
  });

  it("a boss's blow hurts a tower it lands on; any other blast spares it", () => {
    const { s, p, pad, tower } = withTower();
    p.pos = rel(pad, 12, 0);
    s.blasts.push({ id: s.nextId++, pos: { ...pad }, radius: 1.5, createdAt: s.tick, at: s.tick + 1, damage: 10 });
    run(s, 3);
    expect(tower.hp).toBe(tower.maxHp);
    s.blasts.push({ id: s.nextId++, pos: { ...pad }, radius: 1.5, createdAt: s.tick, at: s.tick + 1, damage: 10, towers: true });
    run(s, 3);
    expect(tower.hp).toBe(tower.maxHp - 10 * BOSS_TOWER_SHARE);
  });
});

describe('a boss and towers', () => {
  it('with no player in sight, a boss smashes a tower close by, at the pace of its attacks', () => {
    const s = createSim(FLOORS.arena.map, 4, { mode: 'quick', players: 1 });
    const body = s.enemies.find(e => e.id === s.boss!.enemyId)!;
    // the player far off and out of its sight
    s.players[0].pos = { x: -100, z: -100 };
    // a boss in the fight (not one still wandering, unaware of the players)
    s.boss!.unseen = undefined;
    s.boss!.roam = undefined;
    s.boss!.waiting = undefined;
    s.boss!.nextAttackAt = 0;
    const pos = { x: body.pos.x + 3, z: body.pos.z };
    s.towers.push({ id: s.nextId++, kind: 'frost', padId: -1, pos, hp: 40, maxHp: 40, cooldown: 0, level: 1, buildLeft: 0, upgrading: false, ownerId: 0 });
    let warnings = 0;
    for (let i = 0; i < 4 * 60; i++) {
      s.players[0].pos = { x: -100, z: -100 };
      stepSim(s, []);
      warnings += s.events.filter(e => e.type === 'blastWarning').length;
    }
    expect(warnings).toBeGreaterThanOrEqual(1);
    // (not every half second: at the pace of its attacks)
    expect(warnings).toBeLessThanOrEqual(4);
    expect(s.blasts.every(b => b.towers)).toBe(true);
  });
});
