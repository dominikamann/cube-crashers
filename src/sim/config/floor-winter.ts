import { GridBuilder } from '../map/builder';
import { parseMap } from '../map/tilemap';

/**
 * "Winter Wonderland": a village in the snow on a Christmas evening. Small wooden houses with snow on their roofs,
 * light chains along their eaves and warm light in their windows, smoke from their chimneys; the elves' big
 * workshop at the top of the village, a house alone on a hill in the north-east; firs all round and Christmas trees
 * hung with lights, the big one in the middle of the square. On the square stands Santa's sleigh with its reindeer,
 * and Santa beside it, who now and then throws a crate out of his sack (see santa.ts). Round the village the land
 * rolls in drifts and mounds of snow, and in the south-west corner lies a frozen lake, its ice as smooth as a
 * mirror: whoever runs out onto it slides (see ICE). Nobody gets up onto the sleigh, the reindeer or Santa, nor up
 * a tree; the roofs of the houses are there to stand on (a few have a ladder, a jetpack sets you down on any of
 * them). Snowmen, elves and the Frostgrantler live here (see WINTER_COMPS).
 */
const W = 96, H = 96;
const b = new GridBuilder(W, H);

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** a house: its tiles, the colour of its boards (an index into the picture's palette), and whether it is a big one */
export interface House extends Rect {
  color: number;
  big?: boolean;
}

/** the middle of the village square */
const C = { x: 48, z: 48 };

/** what stands in the village (tiles, inclusive) */
export const WINTER = {
  houses: [
    // round the square: two storeys, as big as real houses next to a player
    { x0: 29, x1: 33, z0: 28, z1: 31, color: 0 },
    { x0: 38, x1: 41, z0: 23, z1: 27, color: 1 },
    { x0: 55, x1: 58, z0: 23, z1: 26, color: 2 },
    { x0: 63, x1: 67, z0: 30, z1: 33, color: 0 },
    { x0: 25, x1: 28, z0: 42, z1: 46, color: 3 },
    { x0: 67, x1: 70, z0: 43, z1: 47, color: 4 },
    { x0: 29, x1: 33, z0: 59, z1: 62, color: 0 },
    { x0: 38, x1: 41, z0: 65, z1: 69, color: 5 },
    { x0: 56, x1: 59, z0: 64, z1: 68, color: 1 },
    { x0: 63, x1: 67, z0: 57, z1: 60, color: 0 },
    // the elves' workshop, big and tall, at the top of the village
    { x0: 42, x1: 53, z0: 9, z1: 15, color: 0, big: true },
    // the house on the hill in the north-east
    { x0: 76, x1: 80, z0: 17, z1: 21, color: 3 },
    // out on their own
    { x0: 11, x1: 14, z0: 29, z1: 32, color: 2 },
    { x0: 81, x1: 84, z0: 69, z1: 72, color: 4 },
  ] as House[],
  /** the houses with a ladder up to their roof (indices into `houses`) */
  ladderHouses: [1, 5, 7, 10, 11],
  /** Santa's sleigh: Santa stands at its west end (on `santa`), the reindeer are harnessed east of it */
  sleigh: { x0: 41, x1: 44, z0: 39, z1: 40 } as Rect,
  reindeer: { x0: 45, x1: 51, z0: 39, z1: 40 } as Rect,
  /** where Santa stands, his sack over his shoulder (on the sleigh's tiles: nobody walks into him) */
  santa: { x: 41.6, z: 40.9 },
  /** the big Christmas tree in the middle of the square */
  tree: { x0: 47, x1: 48, z0: 47, z1: 48 } as Rect,
  /** the hill in the north-east with the house on top: its middle, how far it reaches and how high it is */
  hill: { x: 78.5, z: 19.5, r: 11, h: 3.2 },
  /** the frozen lake in the south-west corner: an ellipse */
  lake: { x: 19, z: 78, rx: 13, rz: 11 },
  /** mounds and drifts of snow round the village: middle, height, spread */
  mounds: [
    [20, 16, 1.3, 4], [32, 10, 0.8, 3], [62, 10, 1.0, 3.5], [88, 46, 1.4, 4.5], [12, 58, 0.9, 3], [40, 84, 0.9, 3.2],
    [62, 84, 1.2, 4], [88, 88, 1.1, 3.5], [8, 42, 0.7, 2.5], [74, 74, 0.8, 3], [86, 58, 0.7, 2.6], [24, 26, 0.6, 2.4],
  ] as [number, number, number, number][],
  /** firs (single tiles): round the edge of the map, never on the hill or the lake (filled in below) */
  firs: [] as [number, number][],
  /** Christmas trees hung with lights (single tiles), by the houses */
  xmasTrees: [
    [36, 35], [44, 32], [53, 32], [36, 42], [61, 43], [37, 55], [43, 61], [55, 58], [38, 46], [58, 46], [38, 19], [54, 44],
  ] as [number, number][],
  /** snowmen that children built, standing about the village (single tiles: blocks nobody gets onto) */
  snowmen: [[44, 52], [60, 76], [22, 22], [74, 40], [36, 88], [30, 66]] as [number, number][],
};

/** the frozen lake: inside its ellipse (with `m`, that much bigger) */
export function onLake(x: number, z: number, m = 1): boolean {
  const L = WINTER.lake;
  return ((x - L.x) / (L.rx * m)) ** 2 + ((z - L.z) / (L.rz * m)) ** 2 < 1;
}

/** the ice on the lake: on it one slides (`grip`: how much of the way one wants to go the feet get each tick) */
export const ICE = { grip: 0.035, glide: 0.992, level: -0.35 };

const hash = (a: number, b: number) => {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export const inRect = (r: Rect, tx: number, tz: number): boolean => tx >= r.x0 && tx <= r.x1 && tz >= r.z0 && tz <= r.z1;
const nearRect = (r: Rect, tx: number, tz: number, m: number): boolean => tx >= r.x0 - m && tx <= r.x1 + m && tz >= r.z0 - m && tz <= r.z1 + m;

/** the sleigh and its reindeer: a thing, not a block, nobody stands on it */
export const inSleigh = (tx: number, tz: number): boolean => inRect(WINTER.sleigh, tx, tz) || inRect(WINTER.reindeer, tx, tz);

/** the house a tile belongs to (its index), or -1 */
export const houseAt = (tx: number, tz: number): number => WINTER.houses.findIndex(h => inRect(h, tx, tz));

/** the nest spots, the spawn, the vehicles and the like: kept clear of trees */
const NESTS: [number, number][] = [[18, 18], [88, 34], [12, 48], [78, 80], [48, 62]];
/** the power-ups, crates and the monsters' waypoints (none of them out on the ice) */
const POWER: [number, number][] = [[24, 36], [72, 36], [48, 54], [36, 74], [78, 64], [86, 18]];
const CRATES: [number, number][] = [[34, 38], [62, 38], [48, 30], [16, 62], [82, 52], [48, 76], [34, 82], [70, 22]];
const WAYS: [number, number][] = [[6, 6], [48, 8], [89, 6], [6, 48], [89, 48], [6, 89], [89, 89], [48, 44], [24, 6], [72, 6], [6, 24], [89, 64], [34, 70],
  [70, 70], [48, 70], [34, 52], [62, 52], [78, 30], [30, 20], [40, 86], [60, 88]];
/** the spawn, the elevator and the two vehicles, on the road in from the south */
const SPAWN = { spawn: [48, 91] as [number, number], elevator: [48, 93] as [number, number], vehicles: [[44, 89], [52, 89]] as [number, number][] };
/** kept well clear of trees: the nests, the spawn, the elevator and the vehicles */
const CLEAR: [number, number][] = [...NESTS, SPAWN.spawn, SPAWN.elevator, ...SPAWN.vehicles];
const KEEP: [number, number][] = [...CLEAR, ...POWER, ...CRATES, ...WAYS];

// the firs: a band round the edge of the map, thinner further in; never on the hill, on the lake
// or its bank, by a house, on the village square or by the nests and the spawn
// (not right against the hedge: the strip in front of it stays clear, for a logo on it to be seen)
for (let tz = 3; tz < H - 3; tz++)
  for (let tx = 3; tx < W - 3; tx++) {
    const edge = Math.min(tx, tz, W - 1 - tx, H - 1 - tz);
    const hill = Math.hypot(tx + 0.5 - WINTER.hill.x, tz + 0.5 - WINTER.hill.z);
    // (none on the hill: its house stands up there in the open)
    const chance = hill < WINTER.hill.r + 1 ? 0 : edge <= 3 ? 0.3 : edge <= 6 ? 0.1 : 0;
    if (hash(tx, tz) >= chance) continue;
    if (onLake(tx + 0.5, tz + 0.5, 1.25) || Math.hypot(tx - C.x, tz - C.z) < 24) continue;
    if (WINTER.houses.some(h => nearRect(h, tx, tz, 2)) || KEEP.some(([x, z]) => Math.abs(x - tx) < 3 && Math.abs(z - tz) < 3) || CLEAR.some(([x, z]) => Math.abs(x - tx) < 5 && Math.abs(z - tz) < 5)) continue;
    // (one tile apart at least, so the forest can be walked through)
    if (WINTER.firs.some(([x, z]) => Math.abs(x - tx) <= 1 && Math.abs(z - tz) <= 1)) continue;
    WINTER.firs.push([tx, tz]);
  }
const treeSet = new Set([...WINTER.firs, ...WINTER.xmasTrees, ...WINTER.snowmen].map(([x, z]) => z * W + x));
const snowmanSet = new Set(WINTER.snowmen.map(([x, z]) => z * W + x));

/** one of the snowmen the children built */
export const isSnowman = (tx: number, tz: number): boolean => snowmanSet.has(tz * W + tx);

/** a tree (a fir, a Christmas tree or the big one), or one of the snowmen: nobody stands on it */
export const inTree = (tx: number, tz: number): boolean => inRect(WINTER.tree, tx, tz) || treeSet.has(tz * W + tx);

/** a tile under something built over its block in the picture (a house, a tree, a snowman, the sleigh or its reindeer) */
export const winterPropTile = (tx: number, tz: number): boolean => houseAt(tx, tz) >= 0 || inSleigh(tx, tz) || inTree(tx, tz);

for (const h of WINTER.houses) b.fill(h.x0, h.x1, h.z0, h.z1, '#');
for (const r of [WINTER.sleigh, WINTER.reindeer, WINTER.tree]) b.fill(r.x0, r.x1, r.z0, r.z1, '#');
b.put('#', ...WINTER.firs, ...WINTER.xmasTrees, ...WINTER.snowmen);

// the road in from the south, where everyone arrives
b.put('S', SPAWN.spawn).put('E', SPAWN.elevator);
b.put('N', ...NESTS);
b.autoNestSurroundings();
// (no build pad out on the ice: nothing stands on it)
for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) if (b.at(x, z) === 'p' && onLake(x + 0.5, z + 0.5, 1.1)) b.put('.', [x, z]);
b.put('V', ...SPAWN.vehicles);
b.put('*', ...POWER);
b.put('c', ...CRATES);
b.put('w', ...WAYS);

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** the lie of the land, at the tile corners: the village flat, mounds of snow round it, the hill, the lake's hollow */
function height(x: number, z: number): number {
  let h = 0.25 * Math.sin(x * 0.19 + 0.5) * Math.cos(z * 0.23) + 0.15 * Math.sin(x * 0.41 + z * 0.37);
  for (const [mx, mz, mh, ms] of WINTER.mounds) h += mh * Math.exp(-((x - mx) ** 2 + (z - mz) ** 2) / (2 * ms * ms));
  // the village lies level, the land rising out of it gently
  h *= smooth(20, 30, Math.hypot(x - C.x, z - C.z));
  const hl = WINTER.hill, d = Math.hypot(x - hl.x, z - hl.z);
  h += hl.h * (1 - smooth(4, hl.r, d));
  // the lake: a level sheet of ice in a shallow hollow, its bank rising round it
  const L = WINTER.lake, e = Math.hypot((x - L.x) / L.rx, (z - L.z) / L.rz);
  h = e < 1 ? ICE.level : e < 1.3 ? ICE.level + (h - ICE.level) * smooth(1, 1.3, e) : h;
  // flat at the edge of the map and at the spawn
  return h * smooth(1, 4, Math.min(x, z, W - x, H - z)) * smooth(4, 8, Math.hypot(x - SPAWN.spawn[0], z - SPAWN.spawn[1]));
}

const parsed = parseMap('winter', b.rows());

/** what is built stands level: every house, the sleigh, the big tree, the nests and the build pads */
const TERRACES = [
  ...WINTER.houses.map(h => ({ x: (h.x0 + h.x1 + 1) / 2, z: (h.z0 + h.z1 + 1) / 2, flat: Math.max(h.x1 - h.x0, h.z1 - h.z0) / 2 + 1.6 })),
  ...NESTS.map(([x, z]) => ({ x: x + 0.5, z: z + 0.5, flat: 3 })),
  ...parsed.pads.map(p => ({ x: p.pos.x, z: p.pos.z, flat: 1.6 })),
].map(t => ({ ...t, at: height(t.x, t.z) }));
function terraced(x: number, z: number): number {
  let h = height(x, z);
  if (onLake(x, z)) return h;
  for (const t of TERRACES) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d > t.flat + 2.5) continue;
    const k = Math.max(0, Math.min(1, (d - t.flat) / 2.5));
    h = t.at + (h - t.at) * k * k * (3 - 2 * k);
  }
  return h;
}

const terrain = new Float32Array((W + 1) * (H + 1));
for (let z = 0; z <= H; z++) for (let x = 0; x <= W; x++) terrain[z * (W + 1) + x] = terraced(x, z);

export const floorWinter = { ...parsed, terrain };
