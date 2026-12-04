import { HULL_TOP, heliTile } from '../config/floor-helipad';
import { perchable } from './perch';
import { Tile, tileAt, type FloorMap } from './tilemap';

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

/** how tall the wall block at a tile is, from the floor at -0.4 (its top, where one stands, is 0.4 lower: see roofAt) */
export function wallHeight(m: FloorMap, tx: number, tz: number): number {
  if (m.id === 'waldsee') return TOWN_BLOCK;
  if (m.id === 'helipad' && heliTile(tx, tz)) return HULL_TOP + 0.4;
  return m.id === 'race' ? 0.9 : WALL_HEIGHT * WALL_STEPS[Math.floor(tileHash(tx >> 2, (tz >> 2) * 5) * WALL_STEPS.length)];
}

/** how high the top of the wall block under a point is: where someone up on it stands (0 off the walls) */
export function roofAt(m: FloorMap, x: number, z: number): number {
  return tileAt(m, x, z) === Tile.Wall ? wallHeight(m, Math.floor(x), Math.floor(z)) - 0.4 : 0;
}

/** the wall round the map (every wall that joins its edge): nobody gets up on it, and nothing flies over it */
export function isBoundary(m: FloorMap, x: number, z: number): boolean {
  return tileAt(m, x, z) === Tile.Wall && !perchable(m, x, z);
}
