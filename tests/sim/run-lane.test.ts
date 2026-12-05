import { describe, expect, it } from 'vitest';
import { floor01 } from '../../src/sim/config/floor01';
import { laneCore } from '../../src/sim/config/floor-lane';
import { FLOORS } from '../../src/sim/config/floors';
import { createSim } from '../../src/sim/sim';
import { LANE, runLane } from '../../src/sim/systems/lane';
import { floorCleared } from '../../src/sim/systems/run';
import { dist } from '../../src/sim/util';
import { run } from './helpers';

const LANES = Object.keys(FLOORS).filter(id => FLOORS[id].kind === 'lane');

/** a run with this seed whose second floor was just cleared: the lane comes next */
function laneSim(seed: number) {
  const s = createSim(floor01, seed, { mode: 'run', between: ['race', 'lane', 'maze', 'shaft'], players: 2 });
  s.run.floor = 1;
  for (const n of s.nests) n.state = 'destroyed';
  s.enemies = [];
  floorCleared(s);
  return s;
}

describe('the Lane Defense of a Tower Run', () => {
  it('is held on any of the five lanes: each run one, picked by its seed', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = laneSim(seed);
      expect(s.run.stage).toBe('lane');
      expect(s.map.id).toBe(runLane(seed).id);
      seen.add(s.map.id);
    }
    expect([...seen].sort()).toEqual([...LANES].sort());
  });

  it('the same seed always the same lane, so everyone in co-op holds the same', () => {
    for (const seed of [7, 123, 98765]) expect(laneSim(seed).map.id).toBe(laneSim(seed).map.id);
  });

  it('on every lane the waves come from its far end and make for its own cabinet, in that lane\'s look', () => {
    for (const id of LANES) {
      let seed = 1;
      while (runLane(seed).id !== id) seed++;
      const s = laneSim(seed);
      expect(s.theme).toBe(FLOORS[id].theme);
      const core = laneCore(s.map);
      for (const p of s.players) p.pos = { x: core.x, z: core.z };
      run(s, LANE.waveTicks + 2);
      expect(s.enemies.length).toBeGreaterThan(2);
      const before = Math.min(...s.enemies.map(e => dist(e.pos, core)));
      // the players stand aside, invulnerable, and watch them come
      for (const p of s.players) p.invulnUntil = Number.MAX_SAFE_INTEGER;
      run(s, 8 * 30);
      const after = Math.min(...s.enemies.filter(e => e.hp > 0).map(e => dist(e.pos, core)), before);
      expect(after).toBeLessThan(before);
    }
  });

  it('ends after its time on the long lanes too: coins, then the shop', () => {
    let seed = 1;
    while (runLane(seed).id !== 'lane-serpent') seed++;
    const s = laneSim(seed);
    const coins = s.players[0].coins;
    s.run.stageUntil = s.tick;
    run(s, 2);
    expect(s.run.stage).toBe('shop');
    expect(s.players[0].coins).toBeGreaterThan(coins);
  });
});

describe('a Lane Defense not in a Tower Run', () => {
  it('a Single floor stays on the lane it was started on, whatever its seed', () => {
    for (const id of LANES) for (const seed of [1, 6, 11, 16, 21]) {
      const s = createSim(FLOORS[id].map, seed, { mode: 'quick' });
      run(s, 2);
      expect(s.map.id).toBe(id);
    }
  });
});
