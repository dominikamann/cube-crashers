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

/** the cabinet of the straight lane */
export const LANE_CORE = laneCore(floorLane);
