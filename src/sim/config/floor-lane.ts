import { GridBuilder } from '../map/builder';
import { parseMap } from '../map/tilemap';

/**
 * Lane Defense: one long straight lane, the arcade cabinet at the bottom, monsters marching down from the top.
 * Barriers give cover halfway up, build pads line both sides, and coins and power-ups appear far up the lane
 * so pushing forward pays off.
 */
const W = 19;
const H = 66;
const b = new GridBuilder(W, H);
// side walls with a few bays for the build pads
b.fill(1, 2, 1, H - 2, '#');
b.fill(W - 3, W - 2, 1, H - 2, '#');
for (const z of [12, 24, 36, 48]) {
  b.fill(1, 2, z, z + 3, '.');
  b.fill(W - 3, W - 2, z, z + 3, '.');
  b.put('p', [2, z + 1], [W - 3, z + 1]);
}
// cover halfway: barriers with gaps
b.fill(3, 7, 30, 30, '=');
b.fill(11, 15, 30, 30, '=');
b.fill(7, 11, 44, 44, '=');
// glitch puddles to dodge near the top
b.fill(5, 6, 16, 17, '~');
b.fill(12, 13, 20, 21, '~');
// the cabinet's corner at the bottom, players start in front of it
b.put('E', [9, H - 4]);
b.put('S', [9, H - 8]);
// coins and power-ups far up the lane, monsters come from the top
b.put('*', [5, 10], [13, 10], [9, 22]);
b.put('w', [5, 3], [9, 3], [13, 3]);

export const floorLane = parseMap('lane', b.rows());

/** the arcade cabinet the players defend: where the map's elevator would be */
export const laneCore = (m: { elevator: { x: number; z: number } }) => m.elevator;

/** the maps of Lane Defense (the straight lane first): `lane` or `lane-…` */
export const isLaneMap = (id: string) => id === 'lane' || id.startsWith('lane-');

/**
 * "Candy Switchback": the lane snakes down in three hairpins of hard candy. Nobody sees from the top to the
 * cabinet, so the defence has to follow the monsters round the bends; low liquorice bars give cover.
 */
function zigzag(): string[] {
  const w = 27, h = 70;
  const z = new GridBuilder(w, h);
  // the hairpins: a wall from one side with the way round at the other
  z.fill(1, 19, 16, 17, '#');
  z.fill(7, w - 2, 32, 33, '#');
  z.fill(1, 19, 48, 49, '#');
  // liquorice bars to shoot over, syrup to stay out of
  z.fill(9, 13, 25, 25, '=').fill(14, 18, 41, 41, '=').fill(8, 12, 58, 58, '=');
  z.fill(20, 21, 8, 9, '~').fill(3, 4, 38, 39, '~').fill(22, 23, 54, 55, '~');
  // build pads round every bend
  z.put('p', [4, 20], [16, 21], [22, 12], [10, 29], [21, 36], [4, 44], [16, 53], [6, 61], [20, 61]);
  z.put('*', [3, 6], [23, 24], [13, 40]);
  z.put('w', [5, 3], [13, 3], [21, 3]);
  z.put('E', [13, h - 4]).put('S', [13, h - 8]);
  return z.rows();
}
export const floorLaneZigzag = parseMap('lane-zigzag', zigzag());

/**
 * "Jungle Fork": two trails come down either side of a wall of giant trees and meet in a clearing in front of
 * the cabinet. Hold both, or fall back to where they join; tall grass hides what comes.
 */
function fork(): string[] {
  const w = 29, h = 68;
  const f = new GridBuilder(w, h);
  // the trees between the two trails
  f.fill(11, 17, 1, 40, '#');
  // fallen logs across the trails, with a ramp on each side
  f.fill(2, 6, 14, 14, '^').fill(2, 6, 15, 15, '=').fill(2, 6, 16, 16, '^');
  f.fill(22, 26, 24, 24, '^').fill(22, 26, 25, 25, '=').fill(22, 26, 26, 26, '^');
  // a swamp in the clearing
  f.fill(12, 16, 48, 49, '~');
  // tall grass where monsters lurk unseen
  const grass: [number, number, number, number][] = [[5, 25, 4, 5], [22, 5, 4, 4], [2, 50, 4, 4], [22, 47, 4, 4]];
  for (const [x, z, gw, gh] of grass) for (let zz = z; zz < z + gh; zz++) for (let xx = x; xx < x + gw; xx++) if (f.at(xx, zz) === '.') f.put('g', [xx, zz]);
  f.put('p', [9, 12], [19, 12], [9, 32], [19, 32], [5, 44], [23, 44], [8, 57], [20, 57]);
  f.put('*', [3, 5], [25, 5], [14, 44]);
  f.put('w', [4, 3], [8, 3], [20, 3], [24, 3]);
  f.put('E', [14, h - 4]).put('S', [14, h - 8]);
  return f.rows();
}
export const floorLaneFork = parseMap('lane-fork', fork());

/**
 * "Server Belt": a lane between server racks with cooling fans that blow everything toward the cabinet. On the
 * belts the monsters come twice as fast, and a player standing on one is pushed back.
 */
function belt(): string[] {
  const w = 21, h = 66;
  const t = new GridBuilder(w, h);
  // racks along both sides, with bays for the build pads
  t.fill(1, 2, 1, h - 2, '#');
  t.fill(w - 3, w - 2, 1, h - 2, '#');
  for (const z of [10, 24, 38, 50]) {
    t.fill(1, 2, z, z + 3, '.');
    t.fill(w - 3, w - 2, z, z + 3, '.');
    t.put('p', [2, z + 1], [w - 3, z + 1]);
  }
  // the belts, pushing south toward the cabinet
  t.fill(9, 11, 5, 21, 'D');
  t.fill(4, 5, 28, 44, 'D').fill(15, 16, 28, 44, 'D');
  t.fill(9, 11, 47, 54, 'D');
  // cable trays to shoot over, coolant spills
  t.fill(3, 7, 25, 25, '=').fill(13, 17, 25, 25, '=');
  t.fill(16, 17, 17, 18, '~').fill(3, 4, 53, 54, '~');
  t.put('*', [5, 8], [15, 8], [10, 36]);
  t.put('w', [5, 3], [10, 3], [15, 3]);
  t.put('E', [10, h - 4]).put('S', [10, h - 8]);
  return t.rows();
}
export const floorLaneBelt = parseMap('lane-belt', belt());

/**
 * "Serpent Wall": a walled walkway like the Great Wall that winds down a long range of hills, over three crests
 * and through the valleys between, round a tight hairpin and at last straight down the long slope to the cabinet.
 * The crests hide what comes over them; towers stand in bays of the wall where the land is level.
 */
const SERPENT_W = 42, SERPENT_H = 68;
/** the middle of the walkway, from the top far end (where the waves come out) down to the cabinet */
const SERPENT_PATH: [number, number][] = [
  [9.5, 2], [9.5, 10], [13, 15], [28, 19], [32.5, 24], [32.5, 29], [27, 34], [12, 37], [9.5, 41], [9.5, SERPENT_H - 2],
];
/** half the walkway's width */
const SERPENT_HALF = 3.2;
/** how high the walkway is at marks along the path (tiles from the top): crests, valleys, the long slope down */
const SERPENT_RISE: [number, number][] = [
  [0, 2.5], [3, 2.5], [10, 4.5], [16, 4.5], [30, 1], [44, 1], [62, 5], [69, 5], [92, 0], [200, 0],
];
/** where the build pads stand, as [tiles along the path, side (+1 left, -1 right looking down the path)] */
const SERPENT_PADS: [number, number][] = [[12, -1], [12, 1], [22, 1], [34, 1], [34, -1], [55, 1], [66, -1], [66, 1], [80, -1], [80, 1], [89, 1]];

/** the nearest point of the path to (x, z): how far off it lies and how far along the path */
function serpentNear(x: number, z: number): { d: number; s: number } {
  let best = { d: Infinity, s: 0 };
  let along = 0;
  for (let i = 0; i + 1 < SERPENT_PATH.length; i++) {
    const [ax, az] = SERPENT_PATH[i], [bx, bz] = SERPENT_PATH[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len)));
    const d = Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
    if (d < best.d) best = { d, s: along + t * len };
    along += len;
  }
  return best;
}
/** the point `s` tiles along the path, `off` tiles to its left */
function serpentAt(s: number, off: number): [number, number] {
  for (let i = 0; i + 1 < SERPENT_PATH.length; i++) {
    const [ax, az] = SERPENT_PATH[i], [bx, bz] = SERPENT_PATH[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (s <= len || i + 2 === SERPENT_PATH.length) {
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      return [ax + dx * s + dz * off, az + dz * s - dx * off];
    }
    s -= len;
  }
  return SERPENT_PATH[0];
}
/** how high the walkway is `s` tiles along the path: smooth between the marks */
function serpentRise(s: number): number {
  for (let i = 0; i + 1 < SERPENT_RISE.length; i++) {
    const [s0, h0] = SERPENT_RISE[i], [s1, h1] = SERPENT_RISE[i + 1];
    if (s <= s1) {
      const t = Math.max(0, Math.min(1, (s - s0) / (s1 - s0)));
      return h0 + (h1 - h0) * t * t * (3 - 2 * t);
    }
  }
  return SERPENT_RISE[SERPENT_RISE.length - 1][1];
}

/** the build pads' tiles: in bays just off the walkway */
const SERPENT_PAD_TILES = SERPENT_PADS.map(([s, side]): [number, number] => {
  const [x, z] = serpentAt(s, side * (SERPENT_HALF + 0.9));
  return [Math.floor(x), Math.floor(z)];
});

function serpent(): string[] {
  const w = SERPENT_W, h = SERPENT_H;
  const g = new GridBuilder(w, h);
  const isOpen = Array.from({ length: h }, (_, z) =>
    Array.from({ length: w }, (_, x) => {
      if (x < 1 || z < 1 || x >= w - 1 || z >= h - 1) return false;
      // the walkway, and a bay of 3 by 3 round every pad
      return serpentNear(x + 0.5, z + 0.5).d <= SERPENT_HALF || SERPENT_PAD_TILES.some(([px, pz]) => Math.abs(x - px) <= 1 && Math.abs(z - pz) <= 1);
    }),
  );
  const near = (x: number, z: number, r: number) => {
    for (let oz = -r; oz <= r; oz++) for (let ox = -r; ox <= r; ox++) if (isOpen[z + oz]?.[x + ox]) return true;
    return false;
  };
  // the wall, two stones thick: the inner row has battlements (a low stone after every two high ones), the outer row stays high
  for (let z = 1; z < h - 1; z++)
    for (let x = 1; x < w - 1; x++) {
      if (isOpen[z][x]) continue;
      if (near(x, z, 1)) g.put((x + z) % 3 === 0 ? '=' : '#', [x, z]);
      else if (near(x, z, 2)) g.put('#', [x, z]);
    }
  g.put('p', ...SERPENT_PAD_TILES);
  // coins and power-ups up the walkway, the waves come out at the top far end
  g.put('*', ...[22, 45, 70].map((s): [number, number] => {
    const [x, z] = serpentAt(s, 0);
    return [Math.floor(x), Math.floor(z)];
  }));
  g.put('w', [7, 3], [9, 3], [11, 3]);
  const ex = Math.floor(SERPENT_PATH[SERPENT_PATH.length - 1][0]);
  g.put('E', [ex, h - 4]).put('S', [ex, h - 8]);
  return g.rows();
}

const serpentParsed = parseMap('lane-serpent', serpent());
/** the land: the walkway as high as its path says there, the hills beyond rolling away from the wall */
function serpentHeight(x: number, z: number): number {
  const n = serpentNear(x, z);
  const lane = serpentRise(n.s);
  const roll = 1.2 + 1.1 * Math.sin(x * 0.31 + 1) * Math.cos(z * 0.23) + 0.5 * Math.sin(z * 0.11 + x * 0.07);
  // (the hills sink to the plain round the map, so the ground beyond its edge lies below them)
  const e = Math.max(0, Math.min(1, (Math.min(x, z, SERPENT_W - x, SERPENT_H - z) - 1) / 5));
  const hills = Math.max(0, lane - 1.5 + roll) * e * e * (3 - 2 * e);
  const k = Math.max(0, Math.min(1, (n.d - SERPENT_HALF - 2) / 6));
  return lane + (hills - lane) * k * k * (3 - 2 * k);
}
/** the heights at the tile corners, level round every build pad so the towers stand straight */
function serpentTerrain(): Float32Array {
  const w = SERPENT_W, h = SERPENT_H;
  const terrain = new Float32Array((w + 1) * (h + 1));
  for (let z = 0; z <= h; z++)
    for (let x = 0; x <= w; x++) {
      let v = serpentHeight(x, z);
      for (const p of serpentParsed.pads) {
        const d = Math.hypot(x - p.pos.x, z - p.pos.z);
        const k = Math.max(0, Math.min(1, (d - 1.6) / 2.5));
        const at = serpentHeight(p.pos.x, p.pos.z);
        v = at + (v - at) * k * k * (3 - 2 * k);
      }
      terrain[z * (w + 1) + x] = v;
    }
  // the map's corners down on the plain: the ground beyond the edge is drawn between them
  for (const i of [0, w, h * (w + 1), h * (w + 1) + w]) terrain[i] = 0;
  return terrain;
}
export const floorLaneSerpent = { ...serpentParsed, terrain: serpentTerrain() };

/** the cabinet of the straight lane */
export const LANE_CORE = laneCore(floorLane);
