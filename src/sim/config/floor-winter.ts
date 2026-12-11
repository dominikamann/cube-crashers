import { GridBuilder } from '../map/builder';
import { parseMap } from '../map/tilemap';

/**
 * "Winter Wonderland": a little village in the snow on a Christmas evening. Small wooden houses with snow on their
 * roofs, light chains along their eaves and warm light in their windows, smoke from their chimneys; firs all round
 * and Christmas trees hung with lights, the big one in the middle of the village square. On the square stands
 * Santa's sleigh with its reindeer, and Santa beside it, who now and then throws a crate out of his sack (see
 * santa.ts). Nobody gets up onto the sleigh, the reindeer or Santa, nor up a tree; the roofs of the houses are
 * there to stand on (a few have a ladder, a jetpack sets you down on any of them). Snowmen, elves and the
 * Frostgrantler live here (see WINTER_COMPS).
 */
const W = 72, H = 72;
const b = new GridBuilder(W, H);

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** a house: its tiles, the colour of its boards (an index into the picture's palette) and the side its door faces */
export interface House extends Rect {
  color: number;
}

/** what stands in the village (tiles, inclusive) */
export const WINTER = {
  houses: [
    { x0: 19, x1: 22, z0: 17, z1: 19, color: 0 },
    { x0: 27, x1: 29, z0: 12, z1: 14, color: 1 },
    { x0: 43, x1: 45, z0: 13, z1: 15, color: 2 },
    { x0: 50, x1: 53, z0: 19, z1: 21, color: 0 },
    { x0: 15, x1: 17, z0: 29, z1: 32, color: 3 },
    { x0: 55, x1: 57, z0: 30, z1: 33, color: 4 },
    { x0: 19, x1: 22, z0: 45, z1: 47, color: 0 },
    { x0: 27, x1: 29, z0: 52, z1: 54, color: 5 },
    { x0: 44, x1: 46, z0: 51, z1: 53, color: 1 },
    { x0: 51, x1: 54, z0: 44, z1: 46, color: 0 },
    { x0: 8, x1: 10, z0: 50, z1: 52, color: 2 },
    { x0: 61, x1: 63, z0: 10, z1: 12, color: 3 },
  ] as House[],
  /** the houses with a ladder up to their roof (indices into `houses`) */
  ladderHouses: [1, 5, 7],
  /** Santa's sleigh: Santa stands at its west end (on `santa`), the reindeer are harnessed east of it */
  sleigh: { x0: 29, x1: 32, z0: 25, z1: 26 } as Rect,
  reindeer: { x0: 33, x1: 39, z0: 25, z1: 26 } as Rect,
  /** where Santa stands, his sack over his shoulder (on the sleigh's tiles: nobody walks into him) */
  santa: { x: 29.6, z: 25.9 },
  /** the big Christmas tree in the middle of the square */
  tree: { x0: 35, x1: 36, z0: 33, z1: 34 } as Rect,
  /** firs round the village (single tiles) */
  firs: [
    [4, 6], [7, 11], [5, 20], [9, 26], [4, 33], [6, 44], [4, 58], [9, 63], [15, 66], [24, 64], [48, 64], [57, 66],
    [64, 61], [67, 52], [63, 42], [67, 34], [65, 24], [67, 16], [56, 5], [47, 6], [37, 4], [20, 5], [13, 9],
    [12, 18], [60, 22], [14, 40], [58, 50], [24, 26], [48, 26], [34, 58], [40, 40],
  ] as [number, number][],
  /** Christmas trees hung with lights (single tiles), by the houses */
  xmasTrees: [
    [24, 18], [31, 15], [41, 14], [49, 22], [19, 33], [53, 34], [24, 46], [31, 51], [42, 52], [49, 45], [26, 36], [46, 36],
  ] as [number, number][],
};

export const inRect = (r: Rect, tx: number, tz: number): boolean => tx >= r.x0 && tx <= r.x1 && tz >= r.z0 && tz <= r.z1;

/** the sleigh and its reindeer: a thing, not a block, nobody stands on it */
export const inSleigh = (tx: number, tz: number): boolean => inRect(WINTER.sleigh, tx, tz) || inRect(WINTER.reindeer, tx, tz);

/** a tree (a fir, a Christmas tree or the big one): nobody stands on it */
export const inTree = (tx: number, tz: number): boolean =>
  inRect(WINTER.tree, tx, tz) || WINTER.firs.some(([x, z]) => x === tx && z === tz) || WINTER.xmasTrees.some(([x, z]) => x === tx && z === tz);

/** the house a tile belongs to (its index), or -1 */
export const houseAt = (tx: number, tz: number): number => WINTER.houses.findIndex(h => inRect(h, tx, tz));

for (const h of WINTER.houses) b.fill(h.x0, h.x1, h.z0, h.z1, '#');
for (const r of [WINTER.sleigh, WINTER.reindeer, WINTER.tree]) b.fill(r.x0, r.x1, r.z0, r.z1, '#');
b.put('#', ...WINTER.firs, ...WINTER.xmasTrees);

/** the nest spots: in the yards behind the houses */
const NESTS: [number, number][] = [[13, 13], [57, 13], [10, 40], [60, 56], [36, 47]];
// the edge of the village: the road in from the south, where everyone arrives
b.put('S', [36, 67]).put('E', [36, 69]);
b.put('N', ...NESTS);
b.autoNestSurroundings();
b.put('V', [32, 65], [40, 65]);
b.put('*', [18, 24], [54, 26], [36, 40], [16, 56], [58, 60]);
b.put('c', [24, 30], [48, 30], [36, 18], [12, 46], [62, 40], [36, 58]);
b.put('w', [4, 4], [36, 8], [67, 4], [4, 36], [67, 36], [4, 67], [67, 67], [36, 30], [18, 4], [52, 4], [4, 18], [67, 48], [20, 56], [52, 38], [36, 52], [26, 40], [46, 42]);

export const floorWinter = parseMap('winter', b.rows());
