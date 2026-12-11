import { HULL_TOP, heliTile } from '../config/floor-helipad';
import { MOON } from '../config/floor-moon';
import { houseAt, inRect, inSleigh, WINTER } from '../config/floor-winter';
import { perchable } from './perch';
import { setRoofHeights, Tile, tileAt, type FloorMap } from './tilemap';

/**
 * How tall the wall blocks are, for the rules and for the picture alike: one number per wall tile, so whoever
 * stands on a roof stands as high as it is drawn, and a shot passes over a block only when it is higher than that
 * block. Most worlds have blocks in a few heights, by 4x4 patch (low ones to see over, taller ones that hide what
 * is behind); the race track has low rails, the helicopter on the helipad is one block as high as its cabin roof,
 * and the Town keeps the one height every block had before (the picture draws it by the town's plan, see
 * waldsee-look.ts).
 */
export const WALL_HEIGHT = 1.4;
/** wall heights as multiples of WALL_HEIGHT */
const WALL_STEPS = [1, 1, 1.45, 1.9];
/**
 * the Town, for the rules: as every wall was before blocks had heights (a roof at 1.1), so its houses, gardens,
 * lake and barriers work exactly as they always have; the picture draws them by the town's plan
 */
const TOWN_BLOCK = 1.5;

/** deterministic 0..1 per tile (the same small variation the picture uses) */
export function tileHash(tx: number, tz: number): number {
  const n = Math.sin(tx * 127.1 + tz * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** the heights of the Moon's blocks (from the floor at -0.4, as wallHeight) */
export const MOON_TOPS = { lander: 2.9, rover: 1.1, wreck: 1.6 };

/** the heights of the village's blocks (from the floor at -0.4, as wallHeight): a house to its eaves (where one
 *  stands on its roof), the sleigh and the reindeer, the firs and the big Christmas tree (high: nothing is seen
 *  through a tree) */
export const WINTER_TOPS = { house: 3.6, big: 4.6, sleigh: 1.3, reindeer: 1.7, tree: 4.2, bigTree: 6.5, snowman: 2.1 };

/** how tall the wall block at a tile is, from the floor at -0.4 (its top, where one stands, is 0.4 lower: see roofAt) */
export function wallHeight(m: FloorMap, tx: number, tz: number): number {
  if (m.id === 'waldsee') return TOWN_BLOCK;
  if (m.id === 'helipad' && heliTile(tx, tz)) return HULL_TOP + 0.4;
  // (on the Moon the lunar module is as high as its cabin roof, the rover as its seats, the wreck as its dome)
  if (m.id === 'moon') {
    const within = (r: { x0: number; x1: number; z0: number; z1: number }) => tx >= r.x0 && tx <= r.x1 && tz >= r.z0 && tz <= r.z1;
    if (within(MOON.lander)) return MOON_TOPS.lander;
    if (within(MOON.rover)) return MOON_TOPS.rover;
    if (within(MOON.wreck)) return MOON_TOPS.wreck;
  }
  if (m.id === 'winter') {
    const house = houseAt(tx, tz);
    if (house >= 0) return WINTER.houses[house].big ? WINTER_TOPS.big : WINTER_TOPS.house;
    if (inRect(WINTER.sleigh, tx, tz)) return WINTER_TOPS.sleigh;
    if (inSleigh(tx, tz)) return WINTER_TOPS.reindeer;
    if (inRect(WINTER.tree, tx, tz)) return WINTER_TOPS.bigTree;
    if (WINTER.snowmen.some(([x, z]) => x === tx && z === tz)) return WINTER_TOPS.snowman;
    if (tx > 0 && tz > 0 && tx < m.w - 1 && tz < m.h - 1) return WINTER_TOPS.tree;
  }
  return m.id === 'race' ? 0.9 : WALL_HEIGHT * WALL_STEPS[Math.floor(tileHash(tx >> 2, (tz >> 2) * 5) * WALL_STEPS.length)];
}

/** how high the top of the wall block under a point is: where someone up on it stands (0 off the walls) */
export function roofAt(m: FloorMap, x: number, z: number): number {
  return tileAt(m, x, z) === Tile.Wall ? wallHeight(m, Math.floor(x), Math.floor(z)) - 0.4 : 0;
}

// (lines of sight from a roof go only over what is no higher than it: see hasLos)
setRoofHeights(roofAt);

/** the wall round the map (every wall that joins its edge): nobody gets up on it, and nothing flies over it */
export function isBoundary(m: FloorMap, x: number, z: number): boolean {
  return tileAt(m, x, z) === Tile.Wall && !perchable(m, x, z);
}

/** how high a ramp's top end is over the floor (it rises toward the barrier it leads to: see rampLift) */
export const RAMP_TOP = 0.32;

/**
 * How high the ramp under a point is there: it rises toward the nearest barrier straight ahead of it (up to 4
 * tiles away), from the floor at its far edge to RAMP_TOP at its near one; 0 off the ramps. The picture draws the
 * ramps the same way (world.ts), so whoever walks up one is seen to.
 */
export function rampLift(m: FloorMap, x: number, z: number): number {
  if (tileAt(m, x, z) !== Tile.Ramp) return 0;
  const tx = Math.floor(x), tz = Math.floor(z);
  let dir: [number, number] = [0, -1];
  let best = Infinity;
  for (const [ox, oz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as [number, number][]) {
    for (let k = 1; k <= 4; k++) {
      const t = tileAt(m, tx + k * ox + 0.5, tz + k * oz + 0.5);
      if (t === Tile.Wall) break;
      if (t === Tile.LowWall) {
        if (k < best) {
          best = k;
          dir = [ox, oz];
        }
        break;
      }
    }
  }
  const along = (x - (tx + 0.5)) * dir[0] + (z - (tz + 0.5)) * dir[1];
  return Math.max(0, Math.min(1, along + 0.5)) * RAMP_TOP;
}
