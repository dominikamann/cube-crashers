import { describe, expect, it } from 'vitest';
import { floorLane, floorLaneBelt, floorLaneFork, floorLaneSerpent, floorLaneZigzag, isLaneMap, laneCore } from '../../src/sim/config/floor-lane';
import { FLOORS } from '../../src/sim/config/floors';
import { buildFlowField } from '../../src/sim/map/flowfield';
import { BLOCKS_ENEMY } from '../../src/sim/map/tilemap';
import { ladders } from '../../src/sim/map/ladders';
import { createSim, stepSim } from '../../src/sim/sim';
import { spawnEnemy } from '../../src/sim/systems/enemies';
import { endlessWave, laneWave, LANE, leakOf } from '../../src/sim/systems/lane';
import type { SimState } from '../../src/sim/types';
import { run } from './helpers';
import { joinRunning } from '../../src/sim/systems/versus';
import { floor01 } from '../../src/sim/config/floor01';

const MAPS = [floorLane, floorLaneZigzag, floorLaneFork, floorLaneBelt, floorLaneSerpent];

/** Lane Defense as a mode of its own, the countdown over */
function laneMode(map = floorLane, players = 1): SimState {
  return createSim(map, 5, { mode: 'lane', players });
}

/** a player out of everything's way: far up a side, never hurt */
function parkAway(s: SimState) {
  const p = s.players[0];
  p.invulnUntil = Number.MAX_SAFE_INTEGER;
  p.pos = { x: s.map.spawn.x, z: s.map.spawn.z };
}

describe('lane defense as a mode of its own', () => {
  it('the lanes are lane maps, with a cabinet every starting point reaches and no ladders', () => {
    for (const m of MAPS) {
      expect(isLaneMap(m.id)).toBe(true);
      expect(FLOORS[m.id].kind).toBe('lane');
      expect(m.waypoints.length).toBeGreaterThanOrEqual(3);
      expect(m.pads.length).toBeGreaterThanOrEqual(6);
      const field = buildFlowField(m, [laneCore(m)], BLOCKS_ENEMY);
      for (const w of m.waypoints) expect(field[Math.floor(w.z) * m.w + Math.floor(w.x)], `${m.id} ${w.x},${w.z}`).toBeGreaterThan(0);
      expect(ladders(m)).toHaveLength(0);
    }
    expect(isLaneMap('floor01')).toBe(false);
  });

  it('starts on the lane it was given, without a clock, in that lane\'s look', () => {
    for (const m of MAPS) {
      const s = laneMode(m);
      expect(s.run.stage).toBe('lane');
      expect(s.map.id).toBe(m.id);
      expect(s.theme).toBe(FLOORS[m.id].theme);
      expect(s.run.stageUntil).toBe(Number.MAX_SAFE_INTEGER);
    }
  });

  it('the waves keep coming, numbered, sooner when the lane is clear', () => {
    const s = laneMode();
    parkAway(s);
    const events = run(s, 25 * 60, () => []);
    const waves = events.filter(e => e.type === 'laneWave').map(e => (e as { n: number }).n);
    expect(waves.slice(0, 3)).toEqual([1, 2, 3]);
    expect(s.enemies.length + (s.run.lane!.queue?.length ?? 0)).toBeGreaterThan(0);
  });

  it('the monsters march on the cabinet when nobody is near, and a player close by draws them off', () => {
    const s = laneMode();
    parkAway(s);
    s.players[0].pos = { x: 3.5, z: 12.5 };
    const core = laneCore(s.map);
    const e = spawnEnemy(s, 'hunter', { x: core.x, z: core.z - 12 });
    const before = core.z - e.pos.z;
    run(s, 60);
    expect(core.z - e.pos.z).toBeLessThan(before - 2);

    // a player just ahead of it on the lane draws it on to them
    const t = laneMode();
    parkAway(t);
    const tc = laneCore(t.map);
    const m = spawnEnemy(t, 'blob', { x: tc.x, z: tc.z - 12 });
    t.players[0].pos = { x: tc.x + 3, z: tc.z - 11 };
    run(t, 40);
    expect(Math.hypot(m.pos.x - t.players[0].pos.x, m.pos.z - t.players[0].pos.z)).toBeLessThan(2);
  });

  it('only a little way back up the lane: a player well behind it is let be, and it marches on', () => {
    const t = laneMode();
    parkAway(t);
    const tc = laneCore(t.map);
    const m = spawnEnemy(t, 'blob', { x: tc.x, z: tc.z - 12 });
    t.players[0].pos = { x: tc.x, z: tc.z - 15.5 };
    run(t, 40);
    // it went on toward the cabinet, not back up to the player
    expect(tc.z - m.pos.z).toBeLessThan(11);
  });

  it('after every fifth wave, once it is beaten, the shop opens; then the lane goes on as it was', () => {
    const s = laneMode();
    parkAway(s);
    s.run.lane!.waves = 4;
    s.run.lane!.nextAt = s.tick;
    stepSim(s, []);
    expect(s.events).toContainEqual(expect.objectContaining({ type: 'laneWave', n: 5 }));
    // not before the wave is beaten
    run(s, 30);
    expect(s.run.stage).toBe('lane');
    s.run.lane!.queue = [];
    s.enemies = [];
    s.run.lane!.coreHp = 70;
    // a moment to pick up the wave's coins first; what is still lying there then goes to the nearest player
    s.coins.push({ id: s.nextId++, pos: { x: 3.5, z: 5.5 }, value: 7, expiresAt: s.tick + 10_000 });
    const coins = s.players[0].coins;
    run(s, LANE.endless.shopGraceTicks - 5);
    expect(s.run.stage).toBe('lane');
    run(s, 6);
    expect(s.run.stage).toBe('shop');
    expect(s.players[0].coins).toBe(coins + 7);
    expect(s.coins).toHaveLength(0);
    s.run.stageUntil = s.tick;
    stepSim(s, []);
    expect(s.run.stage).toBe('lane');
    expect(s.map.id).toBe(floorLane.id);
    expect(s.run.lane!.coreHp).toBe(70);
    expect(s.run.lane!.waves).toBe(5);
    run(s, LANE.endless.resumeTicks + 2);
    expect(s.run.lane!.waves).toBe(6);
  });

  it('whoever is down when the shop opens gets up, whoever is out comes back', () => {
    const s = laneMode(floorLane, 2);
    parkAway(s);
    const [a, b] = s.players;
    a.downUntil = s.tick + 600;
    a.reviveUntil = s.tick + 600;
    b.out = true;
    b.lives = 0;
    b.downUntil = Number.MAX_SAFE_INTEGER;
    s.run.lane!.shopNext = true;
    s.run.lane!.queue = [];
    s.enemies = [];
    run(s, LANE.endless.shopGraceTicks + 2);
    expect(s.run.stage).toBe('shop');
    expect(a.downUntil).toBeNull();
    expect(a.reviveUntil).toBeNull();
    expect(b.out).toBe(false);
    expect(b.lives).toBe(1);
  });

  it('a newcomer comes in while the lane is played, not in its shop', () => {
    const s = laneMode();
    expect(joinRunning(s, { id: 5, name: 'Late' })).not.toBeNull();
    s.run.lane!.shopNext = true;
    s.run.lane!.queue = [];
    s.enemies = [];
    run(s, LANE.endless.shopGraceTicks + 2);
    expect(s.run.stage).toBe('shop');
    expect(joinRunning(s, { id: 6, name: 'Later' })).toBeNull();
  });

  it('without a lane to play on it takes the straight lane', () => {
    const s = createSim(floor01, 3, { mode: 'lane' });
    expect(s.map.id).toBe('lane');
    expect(s.run.stage).toBe('lane');
  });

  it('on every lane even a big monster from every starting point gets to the cabinet', () => {
    for (const m of MAPS)
      for (const w of m.waypoints) {
        const s = laneMode(m);
        parkAway(s);
        // the player out of the game for the moment: nobody draws the monster off its way
        s.players[0].downUntil = Number.MAX_SAFE_INTEGER;
        s.run.lane!.nextAt = Number.MAX_SAFE_INTEGER;
        const e = spawnEnemy(s, 'tank', { ...w }, { elite: true });
        let reached = false;
        for (let i = 0; i < 90 * 60 && !reached; i++) {
          stepSim(s, []);
          reached = !s.enemies.some(x => x.id === e.id) && s.run.lane!.coreHp < LANE.coreHp;
        }
        expect(reached, `${m.id} from ${w.x},${w.z}`).toBe(true);
      }
  });

  it('a monster stuck for good does not hold the shop back for ever', () => {
    const s = laneMode();
    parkAway(s);
    s.run.lane!.shopNext = true;
    s.run.lane!.queue = [];
    s.enemies = [];
    const e = spawnEnemy(s, 'blob', { x: 9.5, z: 10.5 });
    e.speed = 0;
    run(s, LANE.endless.shopWaitTicks + LANE.endless.shopGraceTicks + 5);
    expect(s.run.stage).toBe('shop');
  });

  it('monsters stuck at the top for good hold up neither the wave coming out nor the next one', () => {
    const s = laneMode();
    parkAway(s);
    s.players[0].downUntil = Number.MAX_SAFE_INTEGER;
    const top = s.map.waypoints[1];
    for (let i = 0; i < 6; i++) {
      const e = spawnEnemy(s, 'blob', { x: top.x + (i % 3) - 1, z: top.z + 2 + Math.floor(i / 3) });
      e.speed = 0;
    }
    s.run.lane!.nextAt = s.tick;
    const events = run(s, 60 * 60);
    expect(events.filter(e => e.type === 'laneWave').length).toBeGreaterThanOrEqual(3);
  });

  it('every tenth wave has heavy elites at its head, and later waves bring more elites', () => {
    const s = laneMode();
    const ten = endlessWave(s, 9);
    expect(ten[0]).toEqual({ kind: 'croc', elite: true });
    const twenty = endlessWave(s, 19);
    expect(twenty.slice(0, 2).every(x => x.elite)).toBe(true);
    expect(endlessWave(s, 34).filter(x => x.elite).length).toBeGreaterThan(endlessWave(s, 12).filter(x => x.elite).length);
    expect(endlessWave(s, 2).some(x => x.elite)).toBe(false);
  });

  it('a big wave does not stretch its heavy ones: no more tanks than its mix has', () => {
    for (const difficulty of ['low', 'medium', 'ultraHigh'] as const) {
      const s = createSim(floorLane, 5, { mode: 'lane', players: 4, difficulty });
      for (let n = 0; n < 40; n++) {
        const wave = endlessWave(s, n);
        const mix = laneWave(n);
        const big = (n + 1) % LANE.endless.bigEvery === 0 ? (n + 1) / LANE.endless.bigEvery : 0;
        for (const kind of ['tank', 'bomber', 'rammer', 'croc', 'trex'] as const) {
          // (the heavy elites at the head of every tenth wave come on top)
          const head = wave.slice(0, big).filter(x => x.kind === kind).length;
          expect(wave.slice(big).filter(x => x.kind === kind).length, `${difficulty} wave ${n + 1} ${kind}`).toBeLessThanOrEqual(mix.filter(k => k === kind).length);
          expect(head).toBeLessThanOrEqual(big);
        }
        expect(wave.length).toBeGreaterThanOrEqual(mix.length);
      }
      // wave 9: the mix's five tanks, not the ten it once stretched to
      expect(endlessWave(s, 8).filter(x => x.kind === 'tank').length).toBe(5);
      // spread over the wave, not all in front, and the extra one at the tail stays at the tail
      const nine = endlessWave(s, 8);
      expect(nine[nine.length - 1].kind).toBe('tank');
      expect(nine.slice(0, Math.floor(nine.length / 2)).filter(x => x.kind === 'tank').length).toBeLessThan(5);
    }
  });

  it('a monster at the cabinet takes less off it on the easy difficulties, the table on the others', () => {
    const at = (difficulty: 'ultraLow' | 'low' | 'medium' | 'high') => leakOf(createSim(floorLane, 5, { mode: 'lane', difficulty }), 'tank');
    expect(at('medium')).toBe(LANE.leak.tank);
    expect(at('high')).toBe(LANE.leak.tank);
    expect(at('low')).toBeCloseTo(LANE.leak.tank! * 0.7);
    expect(at('ultraLow')).toBeLessThan(at('low'));
    // and so it is at the cabinet
    const s = createSim(floorLane, 5, { mode: 'lane', difficulty: 'low' });
    parkAway(s);
    const core = laneCore(s.map);
    spawnEnemy(s, 'tank', { x: core.x, z: core.z });
    stepSim(s, []);
    expect(s.run.lane!.coreHp).toBeCloseTo(LANE.coreHp - LANE.leak.tank! * 0.7);
  });

  it('the game is lost when the cabinet falls', () => {
    const s = laneMode();
    parkAway(s);
    s.run.lane!.coreHp = 1;
    const core = laneCore(s.map);
    spawnEnemy(s, 'tank', { x: core.x, z: core.z - 0.5 });
    stepSim(s, []);
    expect(s.phase).toBe('lost');
    expect(s.events).toContainEqual({ type: 'gameLost' });
  });

  it('on the belt lane the belts carry the monsters toward the cabinet', () => {
    const s = laneMode(floorLaneBelt);
    parkAway(s);
    s.players[0].pos = { x: 3.5, z: 60.5 };
    const e = spawnEnemy(s, 'blob', { x: 10.5, z: 8.5 });
    const plain = spawnEnemy(s, 'blob', { x: 6.5, z: 8.5 });
    run(s, 60);
    expect(e.pos.z - 8.5).toBeGreaterThan(plain.pos.z - 8.5);
  });
});

describe('flyers on the lane', () => {
  it('swarmers and phantoms keep to the lane and never cross a wall', () => {
    for (const kind of ['swarmer', 'phantom'] as const) {
      const s = laneMode(floorLaneZigzag);
      parkAway(s);
      s.players[0].downUntil = Number.MAX_SAFE_INTEGER;
      s.run.lane!.nextAt = Number.MAX_SAFE_INTEGER;
      const e = spawnEnemy(s, kind, { ...s.map.waypoints[0] });
      for (let i = 0; i < 20 * 60 && s.enemies.includes(e); i++) {
        stepSim(s, []);
        expect(s.map.tiles[Math.floor(e.pos.z) * s.map.w + Math.floor(e.pos.x)], kind).not.toBe(1);
      }
    }
  });
});
