import { GridBuilder } from '../map/builder';
import { parseMap } from '../map/tilemap';

/**
 * "The Moon": grey dust under a black sky full of stars, with the Earth hanging over the horizon. A land of
 * craters: one big crater with a central peak, smaller ones all round, each a rim round a hollow. On a flat at the
 * landing site stands the lunar module that brought the astronauts, its flag beside it and their rover parked
 * nearby; in the crater in the south-east lies the flying saucer of the aliens that crashed there. Gravity is low:
 * every jump goes higher and further (see LOW_GRAVITY_MAPS), and the barrier behind the ramp on the plain is
 * there to leap over. Astronauts, aliens with ray guns and flying saucers live here (see MOON_COMPS).
 */
const W = 72, H = 72;
const b = new GridBuilder(W, H);

/** what stands on the Moon as blocks: the lunar module, the rover and the crashed saucer (tiles, inclusive) */
export const MOON = {
  lander: { x0: 21, x1: 23, z0: 40, z1: 42 },
  rover: { x0: 28, x1: 29, z0: 44, z1: 46 },
  wreck: { x0: 56, x1: 58, z0: 51, z1: 53 },
  /** the flag the astronauts planted beside their lander (a floor tile: it is only drawn) */
  flag: { x: 25.5, z: 38.5 },
  /** where the Earth hangs in the sky, as a direction from the middle of the map (radians, 0 = north) and a height */
  earth: { yaw: -0.55, elevation: 0.32 },
  /** the craters: middle, rim radius, rim height, hollow depth (the hollow reaches to the rim) */
  craters: [
    { x: 46, z: 27, r: 9, rim: 1.9, depth: 2.6, peak: 2.9 },
    { x: 14, z: 15, r: 4.2, rim: 1.1, depth: 1.5, peak: 0 },
    { x: 58, z: 52, r: 5.5, rim: 1.4, depth: 1.8, peak: 0 },
    { x: 11, z: 57, r: 3.6, rim: 0.9, depth: 1.2, peak: 0 },
    { x: 34, z: 11, r: 3.2, rim: 0.8, depth: 1.1, peak: 0 },
    { x: 61, z: 9, r: 3.4, rim: 0.9, depth: 1.2, peak: 0 },
    { x: 30, z: 53, r: 2.6, rim: 0.7, depth: 0.9, peak: 0 },
    { x: 8, z: 34, r: 3, rim: 0.8, depth: 1, peak: 0 },
    { x: 62, z: 36, r: 2.8, rim: 0.7, depth: 0.9, peak: 0 },
  ],
};

for (const k of ['lander', 'rover', 'wreck'] as const) {
  const r = MOON[k];
  b.fill(r.x0, r.x1, r.z0, r.z1, '#');
}
/** the nest spots (each on a terrace of its own, like on Rolling Hills) */
const NESTS: [number, number][] = [[13, 26], [56, 15], [12, 46], [50, 42], [32, 24]];
// boulders thrown out of the craters, to take cover behind
for (const [x, z, w, h] of [
  [20, 10, 2, 2], [40, 16, 1, 2], [6, 22, 2, 1], [26, 30, 2, 2], [62, 26, 2, 2], [38, 40, 1, 1], [16, 36, 1, 2],
  [44, 48, 2, 1], [6, 64, 2, 2], [64, 62, 1, 2], [24, 60, 2, 1], [52, 64, 2, 2], [66, 44, 2, 1], [36, 32, 1, 1],
] as const) b.fill(x, x + w - 1, z, z + h - 1, '#');
// on the plain: a barrier with a ramp on either side, to leap over it in the low gravity
b.fill(40, 44, 57, 57, '^').fill(40, 44, 58, 58, '=').fill(40, 44, 59, 59, '^');
// the base camp: the spawn and the elevator at the bottom
b.put('S', [36, 67]).put('E', [36, 69]);
b.put('N', ...NESTS);
b.autoNestSurroundings();
// (no build pad down in a crater: its hollow stays empty, and none on the lander's flat or by the wreck)
const inCrater = (x: number, z: number) => MOON.craters.some(c => Math.hypot(x + 0.5 - c.x, z + 0.5 - c.z) < c.r * 0.75);
for (let z = 1; z < H - 1; z++) for (let x = 1; x < W - 1; x++) if (b.at(x, z) === 'p' && inCrater(x, z)) b.put('.', [x, z]);
b.put('V', [32, 65], [40, 65]);
b.put('*', [18, 20], [46, 27], [30, 40], [60, 58], [8, 50]);
b.put('c', [24, 48], [42, 10], [64, 32], [6, 28], [50, 58]);
b.put('w', [4, 4], [36, 4], [67, 4], [4, 36], [67, 36], [4, 67], [67, 67], [36, 36], [18, 4], [52, 4], [4, 18], [67, 48], [20, 52], [52, 36], [36, 50]);

const smooth = (e0: number, e1: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** the lie of the land, at the tile corners: gentle swells, and the craters */
function height(x: number, z: number): number {
  // the plains swell a little, and rise toward the highlands in the north-west
  let h = 0.45 * Math.sin(x * 0.21 + 0.7) * Math.cos(z * 0.17) + 0.25 * Math.sin(x * 0.53 + z * 0.31);
  h += 1.2 * smooth(30, 8, x + z * 0.6) ;
  for (const c of MOON.craters) {
    const d = Math.hypot(x - c.x, z - c.z);
    // the rim: a ring of thrown-up ground, steep inside and running out gently outside
    h += c.rim * (d < c.r ? Math.exp(-((d - c.r) ** 2) / (0.18 * c.r * c.r)) : Math.exp(-((d - c.r) ** 2) / (0.6 * c.r * c.r)));
    // the hollow: a bowl as deep as `depth` in the middle, coming up to the rim
    h -= c.depth * (1 - smooth(0, c.r * 0.95, d)) ;
    // a central peak in the big one
    if (c.peak > 0) h += c.peak * Math.exp(-(d * d) / 4.5);
  }
  // flat at the base camp and at the edge
  h *= smooth(2, 6, Math.min(x, z, W - x, H - z)) * smooth(6, 10, Math.hypot(x - 36, z - 67));
  return h;
}

const parsed = parseMap('moon', b.rows());

/**
 * What is built stands on terraces: level ground round every nest, build pad, the lander (with its flag and the
 * rover), the wreck and the ramps, easing into the land beyond.
 */
const TERRACES: { x: number; z: number; flat: number }[] = [
  ...NESTS.map(([x, z]) => ({ x: x + 0.5, z: z + 0.5, flat: 3 })),
  ...parsed.pads.map(p => ({ x: p.pos.x, z: p.pos.z, flat: 1.6 })),
  { x: 24, z: 42, flat: 6 },
  { x: 57.5, z: 52.5, flat: 2.6 },
  { x: 42.5, z: 58.5, flat: 4 },
];
function terraced(x: number, z: number): number {
  let h = height(x, z);
  for (const t of TERRACES) {
    const d = Math.hypot(x - t.x, z - t.z);
    const k = Math.max(0, Math.min(1, (d - t.flat) / 2.5));
    const at = height(t.x, t.z);
    h = at + (h - at) * k * k * (3 - 2 * k);
  }
  return h;
}

const terrain = new Float32Array((W + 1) * (H + 1));
for (let z = 0; z <= H; z++) for (let x = 0; x <= W; x++) terrain[z * (W + 1) + x] = terraced(x, z);

export const floorMoon = { ...parsed, terrain };
