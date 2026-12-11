import { seedHash } from '../util';
import type { FloorMap } from '../map/tilemap';
import type { BossKind, ThemeId } from '../types';
import { floor01 } from './floor01';
import { floorCandy } from './floor-candy';
import { floorNeon } from './floor-neon';
import { floorShaft } from './floor-shaft';
import { floorArena } from './floor-arena';
import { floorRooftop } from './floor-rooftop';
import { floorHelipad } from './floor-helipad';
import { floorRace } from './floor-race';
import { floorLane, floorLaneBelt, floorLaneFork, floorLaneSerpent, floorLaneZigzag } from './floor-lane';
import { floorMaze } from './floor-maze';
import { floorHighway } from './floor-highway';
import { floorJungle } from './floor-jungle';
import { floorServers } from './floor-servers';
import { floorWaldsee } from './floor-waldsee';
import { floorUnderwater } from './floor-underwater';
import { floorUplink } from './floor-uplink';
import { floorHills } from './floor-hills';
import { floorMoon } from './floor-moon';
import { floorWinter } from './floor-winter';
import { WINTER_RUN } from './season';

export interface FloorDef {
  map: FloorMap;
  theme: ThemeId;
  kind: 'nests' | 'boss' | 'shaft' | 'race' | 'lane' | 'maze';
  boss?: BossKind;
  /** shown in the HUD */
  name: string;
  /** extra chance for elites in hordes */
  eliteBonus: number;
}

/** every floor by map id */
export const FLOORS: Record<string, FloorDef> = {
  [floor01.id]: { map: floor01, theme: 'plaza', kind: 'nests', name: 'floor.plaza', eliteBonus: 0 },
  [floorCandy.id]: { map: floorCandy, theme: 'candy', kind: 'nests', name: 'floor.candy', eliteBonus: 0.05 },
  [floorNeon.id]: { map: floorNeon, theme: 'neon', kind: 'nests', name: 'floor.neon', eliteBonus: 0.15 },
  [floorHighway.id]: { map: floorHighway, theme: 'neon', kind: 'nests', name: 'floor.highway', eliteBonus: 0.15 },
  [floorArena.id]: { map: floorArena, theme: 'arena', kind: 'boss', boss: 'megaBlock', name: 'floor.arena', eliteBonus: 0 },
  [floorRooftop.id]: { map: floorRooftop, theme: 'rooftop', kind: 'boss', boss: 'worm', name: 'floor.rooftop', eliteBonus: 0 },
  // (the pad has a boss of its own: an attack helicopter that flies in and circles over it)
  [floorHelipad.id]: { map: floorHelipad, theme: 'helipad', kind: 'boss', boss: 'heli', name: 'floor.helipad', eliteBonus: 0 },
  // (under the big dish Angry Dominik is at home: his lightning and the beams from his eyes belong to a place like this)
  [floorUplink.id]: { map: floorUplink, theme: 'uplink', kind: 'boss', boss: 'dominik', name: 'floor.uplink', eliteBonus: 0 },
  [floorJungle.id]: { map: floorJungle, theme: 'jungle', kind: 'nests', name: 'floor.jungle', eliteBonus: 0.05 },
  [floorServers.id]: { map: floorServers, theme: 'servers', kind: 'nests', name: 'floor.servers', eliteBonus: 0.15 },
  // (the height pilot: a map with hills)
  [floorHills.id]: { map: floorHills, theme: 'jungle', kind: 'nests', name: 'floor.hills', eliteBonus: 0 },
  // (craters under a black sky, low gravity, astronauts, aliens and their flying saucers)
  [floorMoon.id]: { map: floorMoon, theme: 'moon', kind: 'nests', name: 'floor.moon', eliteBonus: 0.1 },
  // (a village in the snow on a Christmas evening: snowmen, elves and the Frostgrantler, Santa and his sleigh)
  [floorWinter.id]: { map: floorWinter, theme: 'winter', kind: 'nests', name: 'floor.winter', eliteBonus: 0.1 },
  // the Town is not a floor of the run: it is one of the games between the floors (see run.ts), a boss fight with
  // the Schrättele at her fire beside the fountain (elsewhere she lights a fire of her own, see witch.ts)
  [floorWaldsee.id]: { map: floorWaldsee, theme: 'waldsee', kind: 'boss', boss: 'witch', name: 'floor.waldsee', eliteBonus: 0.05 },
  [floorUnderwater.id]: { map: floorUnderwater, theme: 'underwater', kind: 'boss', boss: 'kraken', name: 'floor.underwater', eliteBonus: 0 },
  [floorShaft.id]: { map: floorShaft, theme: 'shaft', kind: 'shaft', name: 'floor.shaft', eliteBonus: 0 },
  [floorRace.id]: { map: floorRace, theme: 'race', kind: 'race', name: 'floor.race', eliteBonus: 0 },
  [floorLane.id]: { map: floorLane, theme: 'lane', kind: 'lane', name: 'floor.lane', eliteBonus: 0 },
  // (more lanes for Lane Defense as a mode of its own, each in the look of one of the worlds)
  [floorLaneZigzag.id]: { map: floorLaneZigzag, theme: 'candy', kind: 'lane', name: 'floor.laneZigzag', eliteBonus: 0 },
  [floorLaneFork.id]: { map: floorLaneFork, theme: 'jungle', kind: 'lane', name: 'floor.laneFork', eliteBonus: 0 },
  [floorLaneBelt.id]: { map: floorLaneBelt, theme: 'servers', kind: 'lane', name: 'floor.laneBelt', eliteBonus: 0 },
  // (a walled walkway over the hills, like the Great Wall: sandstone under the sky of the arena)
  [floorLaneSerpent.id]: { map: floorLaneSerpent, theme: 'arena', kind: 'lane', name: 'floor.laneSerpent', eliteBonus: 0 },
  [floorMaze.id]: { map: floorMaze, theme: 'maze', kind: 'maze', name: 'floor.maze', eliteBonus: 0 },
};

/** the floors of a full run, bottom to top */
export const RUN_FLOORS: string[] = [floor01.id, floorCandy.id, floorArena.id, floorNeon.id, floorRooftop.id];

/** the worlds each floor of a run can be: picked by the seed, so every run looks a little different (and every LAN player gets the same) */
export const RUN_CHOICES: string[][] = [
  [floor01.id],
  [floorCandy.id, floorJungle.id],
  [floorArena.id, floorUnderwater.id],
  [floorNeon.id, floorHighway.id, floorServers.id, floorMoon.id],
  [floorRooftop.id, floorHelipad.id, floorUplink.id],
];

/** dice of their own for the winter season, from the seed: the run's other picks stay exactly as they were */
const winterDice = (seed: number, salt: number) => seedHash(seed * 12.9898 + salt * 78.233);

/**
 * the floors of one run, one of each floor's choices; in the winter season (see season.ts) now and then the village
 * takes the place of the second or the fourth floor (both floors of nests)
 */
export function runFloors(seed: number, winter = false): string[] {
  // a different slice of the seed for each floor, so the choices do not move in step (the last floor's is no power
  // of two: those slices pick the bosses, see runBosses, and the arena has as many bosses as the top has worlds)
  const floors = RUN_CHOICES.map((choices, i) => choices[Math.floor(seed / [1, 1, 2, 4, 3][i]) % choices.length]);
  if (winter && winterDice(seed, 1) < WINTER_RUN.floorChance) floors[winterDice(seed, 2) < 0.5 ? 1 : 3] = floorWinter.id;
  return floors;
}

/**
 * The bosses a boss floor of a Tower Run can have, picked by the seed like the worlds: the Mega Block's arena is
 * also where the Rhino has room to charge, and on the roof, the helipad or under the Uplink Dish the run ends with the
 * Segment Worm, King Rex or the Tarantula Queen (on the helipad also with the attack helicopter, which belongs
 * there); the Schrättele can be in any of them, at a fire of her own. (The Kraken stays in its sea, and Angry Dominik is no boss of a run: he is the end of the Boss Rush, and the Uplink Dish's own boss on a Single floor.) The first
 * of each list is the floor's own boss, the one a Single floor has; but for the Uplink Dish, see FLOORS.
 */
export const RUN_BOSSES: Record<string, BossKind[]> = {
  [floorArena.id]: ['megaBlock', 'rhino', 'witch'],
  [floorUnderwater.id]: ['kraken'],
  [floorRooftop.id]: ['worm', 'rex', 'spider', 'witch'],
  [floorHelipad.id]: ['heli', 'worm', 'rex', 'spider', 'witch'],
  [floorUplink.id]: ['worm', 'rex', 'spider', 'witch'],
};

/**
 * the boss of each floor of one run (none on a floor without one), by the seed; no boss comes twice, and none of
 * `besides` (the bosses the run meets elsewhere: the Schrättele when the run goes through the Town)
 */
export function runBosses(seed: number, floors: string[], besides: BossKind[] = [], winter = false): (BossKind | null)[] {
  const taken: BossKind[] = [...besides];
  let nth = 0;
  const bosses = floors.map(id => {
    const own = FLOORS[id]?.boss;
    if (!own) return null;
    const choices = (RUN_BOSSES[id] ?? [own]).filter(k => !taken.includes(k));
    // a different slice of the seed than the worlds use, and another one for each boss floor
    const boss = choices.length > 0 ? choices[Math.floor(seed / (8 << nth++)) % choices.length] : own;
    taken.push(boss);
    return boss;
  });
  // in the winter season, now and then Knecht Ruprecht is the boss at the top of the run
  const top = bosses.length - 1;
  if (winter && bosses[top] && winterDice(seed, 3) < WINTER_RUN.bossChance) bosses[top] = 'ruprecht';
  return bosses;
}

/** Boss Rush: every boss in a row, each on its own arena, with a shop between them */
export const BOSS_RUSH: { map: string; boss: BossKind }[] = [
  { map: floorArena.id, boss: 'megaBlock' },
  { map: floorRooftop.id, boss: 'worm' },
  { map: floorUnderwater.id, boss: 'kraken' },
  { map: floorJungle.id, boss: 'rhino' },
  { map: floorServers.id, boss: 'spider' },
  { map: floorNeon.id, boss: 'rex' },
  // the attack helicopter over its pad
  { map: floorHelipad.id, boss: 'heli' },
  // the Schrättele in her own town, at her fire beside the fountain
  { map: floorWaldsee.id, boss: 'witch' },
  // Knecht Ruprecht in the Mega Block's arena, with his rod, his coal and his sack of elves
  { map: floorArena.id, boss: 'ruprecht' },
  // the very last one comes to the roof, at night, in a thunderstorm
  { map: floorRooftop.id, boss: 'dominik' },
];

export function floorDef(mapId: string): FloorDef | undefined {
  return FLOORS[mapId];
}
