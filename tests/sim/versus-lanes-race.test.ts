import { describe, expect, it } from 'vitest';
import { createVersusBot } from '../../src/bots/versus';
import { versusMapName, VERSUS_MAPS } from '../../src/maps';
import { VERSUS_RULES } from '../../src/net/protocol';
import { FLOORS } from '../../src/sim/config/floors';
import { fightSpots } from '../../src/sim/map/fight-spots';
import { BLOCKS_WALKER, isFree } from '../../src/sim/map/tilemap';
import { createSim, stepSim } from '../../src/sim/sim';
import { VERSUS } from '../../src/sim/systems/versus';
import type { SimState, Vec2, VersusMode, VersusRule } from '../../src/sim/types';

/** the maps of the games between the floors that versus is played on as well */
const BORROWED = ['race', 'lane', 'lane-zigzag', 'lane-fork', 'lane-belt'];
const d = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);

/** a match of ten bots (with monsters and a boss on demand) */
function match(id: string, rule: VersusRule, mode: VersusMode, seed = 7): SimState {
  return createSim(FLOORS[id].map, seed, { mode: 'versus', players: 10, bots: Array(10).fill(true), versus: { mode, rule, chaos: true, boss: true } });
}

/** where each team starts: the middle of its players */
const teamMid = (s: SimState, team: 0 | 1): Vec2 => {
  const own = s.players.filter(p => p.team === team);
  return { x: own.reduce((n, p) => n + p.pos.x, 0) / own.length, z: own.reduce((n, p) => n + p.pos.z, 0) / own.length };
};

describe('versus on the Kart Rally track and the lanes of Lane Defense', () => {
  it('they are arenas of versus (in the rotation, the setup and on a server); the Glitch Maze and the shaft are not', () => {
    for (const id of BORROWED) expect(VERSUS_MAPS).toContain(id);
    for (const id of ['maze', 'shaft']) expect(VERSUS_MAPS).not.toContain(id);
    // (the straight lane by its own name among the other lanes)
    expect(versusMapName('lane')).toBe('floor.laneStraight');
    expect(versusMapName('lane-belt')).toBe(FLOORS['lane-belt'].name);
  });

  it('every rule starts and runs on each of them with ten bots, monsters and a boss, nothing of the games they come from', () => {
    for (const id of BORROWED)
      for (const rule of VERSUS_RULES)
        for (const mode of rule === 'capture' ? ['team' as const] : rule === 'gungame' ? ['ffa' as const] : (['ffa', 'team'] as const)) {
          const what = `${id} ${rule} ${mode}`;
          const s = match(id, rule, mode);
          for (const p of s.players) expect(isFree(s.map, p.pos, 0.3, BLOCKS_WALKER), `${what}: player ${p.id} in a wall`).toBe(true);
          const bots = s.players.map(p => createVersusBot(p.id, 'medium'));
          let kills = 0;
          for (let t = 0; t < 45 * 60 && s.phase === 'playing'; t++) {
            stepSim(s, bots.flatMap(b => b(s)));
            kills += s.events.filter(e => e.type === 'pvpKill').length;
          }
          // (still going, or won already: ten bots in a narrow lane can reach the limit inside the 45 seconds)
          expect(['playing', 'won'], what).toContain(s.phase);
          expect(kills, `${what}: the bots fight`).toBeGreaterThan(0);
          // no rally, no cabinet to defend, no lane waves: a match on the floor
          expect(s.run.stage, what).toBe('floor');
          expect(s.run.lane, what).toBeUndefined();
          expect(s.run.race, what).toBeUndefined();
        }
  }, 120_000);

  it('crates, power-ups and places to start spread over the whole map; a lane played as Lane Defense keeps its own', () => {
    for (const id of BORROWED) {
      const s = match(id, 'score', 'ffa');
      const f = fightSpots(s);
      expect(f.crates.length, id).toBeGreaterThanOrEqual(5);
      expect(f.power.length, id).toBeGreaterThanOrEqual(5);
      for (const at of [...f.crates, ...f.power, ...f.vehicles, ...f.spawns]) expect(isFree(s.map, at, 0.5, BLOCKS_WALKER), `${id}: ${at.x},${at.z}`).toBe(true);
      // something to grab right away
      expect(s.crates.length, id).toBeGreaterThan(0);
      // everyone for themselves: ten players start well apart
      const apart = Math.min(...s.players.flatMap(a => s.players.filter(b => b !== a).map(b => d(a.pos, b.pos))));
      expect(apart, id).toBeGreaterThan(4);
    }
    // the rally track has karts to drive in a match
    expect(match('race', 'score', 'ffa').vehicles.length).toBeGreaterThan(0);
    const lane = createSim(FLOORS.lane.map, 7, { mode: 'lane', players: 1 });
    expect(fightSpots(lane).crates).toEqual(FLOORS.lane.map.crateSpots);
    expect(fightSpots(lane).power).toEqual(FLOORS.lane.map.powerSpots);
  });

  it('teams have their bases at the two ends; a king zone lies about as far from both and moves on', () => {
    for (const id of BORROWED) {
      const capture = match(id, 'capture', 'team');
      const [a, b] = capture.versus!.flags!.map(f => f.base);
      expect(d(a, b), `${id}: capture bases`).toBeGreaterThan(40);
      for (const rule of ['king', 'conquest'] as const) {
        const s = match(id, rule, 'team');
        const red = teamMid(s, 0), blue = teamMid(s, 1);
        expect(d(red, blue), `${id} ${rule}: bases`).toBeGreaterThan(30);
        const k = s.versus!.king!;
        const off = Math.abs(d(k.pos, red) - d(k.pos, blue)) / Math.max(d(k.pos, red), d(k.pos, blue));
        expect(off, `${id} ${rule}: the first zone is fair`).toBeLessThanOrEqual(VERSUS.zoneFair);
        expect(k.radius, id).toBeGreaterThanOrEqual(VERSUS.kingMinRadius);
      }
      // the zone goes somewhere else after a while
      const s = match(id, 'king', 'ffa');
      const first = { ...s.versus!.king!.pos };
      for (let t = 0; t <= VERSUS.kingMoveTicks; t++) stepSim(s, []);
      expect(d(s.versus!.king!.pos, first), `${id}: the zone moved`).toBeGreaterThan(5);
    }
  });
});
