import { FLOORS } from '../config/floors';
import type { Vec2 } from '../types';
import { BLOCKS_WALKER, Tile, type FloorMap } from './tilemap';

/**
 * The places a versus match uses on a map: where crates, power-ups (and the king zones on them), karts and
 * players (re)spawn. A floor made for fights has its own; a map made for another game (a lane of Lane Defense, the
 * Kart Rally's track) has few or none of them, so for a versus match there more are picked from its open floor:
 * spread out, on plain floor only, where one can walk to from the start, clear of the tower pads and the cabinet.
 * Everywhere else, and in every other game, a map's own lists as they are.
 */
export interface FightSpots {
  crates: Vec2[];
  power: Vec2[];
  vehicles: Vec2[];
  /** more places to (re)spawn, besides the start, the waypoints and the spots above */
  spawns: Vec2[];
}

/** a map made for another game, which versus is played on as well */
export const borrowedArena = (m: FloorMap): boolean => {
  const kind = FLOORS[m.id]?.kind;
  return kind === 'lane' || kind === 'race';
};

/** how many of each a borrowed map has in a versus match (its own ones count) */
const WANT = { crates: 6, power: 7, vehicles: 2, spawns: 14, fair: 3 };
/** a zone this fair or better lies about as far from both ends of the map (see lopsided in versus.ts) */
const FAIR = 0.3;
/** never closer than this to one another, the start, a tower pad or the cabinet */
const GAP = 4;

const cache = new WeakMap<FloorMap, FightSpots>();

/** the spots of the map for a versus match (`versus`: one is played on it) */
export function fightSpots(s: { map: FloorMap; versus?: unknown }): FightSpots {
  const m = s.map;
  if (!s.versus || !borrowedArena(m)) return { crates: m.crateSpots, power: m.powerSpots, vehicles: m.vehicleSpots, spawns: [] };
  let spots = cache.get(m);
  if (!spots) {
    spots = borrowedSpots(m);
    cache.set(m, spots);
  }
  return spots;
}

function borrowedSpots(m: FloorMap): FightSpots {
  const tile = (tx: number, tz: number) => (tx < 0 || tz < 0 || tx >= m.w || tz >= m.h ? Tile.Wall : m.tiles[tz * m.w + tx]);
  // where one can walk to from the start
  const reach = new Uint8Array(m.w * m.h);
  const queue = [Math.floor(m.spawn.z) * m.w + Math.floor(m.spawn.x)];
  reach[queue[0]] = 1;
  while (queue.length > 0) {
    const i = queue.pop()!;
    const tx = i % m.w, tz = (i - tx) / m.w;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = tx + dx, z = tz + dz;
      if (BLOCKS_WALKER(tile(x, z)) || reach[z * m.w + x]) continue;
      reach[z * m.w + x] = 1;
      queue.push(z * m.w + x);
    }
  }
  /** tile centres with nothing but plain floor within `r`, that one can walk to */
  const open = (r: number): Vec2[] => {
    const out: Vec2[] = [];
    for (let tz = 0; tz < m.h; tz++)
      for (let tx = 0; tx < m.w; tx++) {
        if (!reach[tz * m.w + tx]) continue;
        const at = { x: tx + 0.5, z: tz + 0.5 };
        let plain = true;
        for (let dz = -r; dz <= r && plain; dz += 0.25)
          for (let dx = -r; dx <= r && plain; dx += 0.25) if (dx * dx + dz * dz <= r * r && tile(Math.floor(at.x + dx), Math.floor(at.z + dz)) !== Tile.Floor) plain = false;
        if (plain) out.push(at);
      }
    return out;
  };
  const d = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
  const keepOff = [m.spawn, m.elevator, ...m.pads.map(p => p.pos)];
  /**
   * `want` spots in all: `own` and as many more of `from` as it takes, each time the one furthest from all the
   * others (and from `apart`), as long as it is at least GAP away
   */
  const spread = (own: Vec2[], from: Vec2[], want: number, apart: Vec2[] = []): Vec2[] => {
    const list = [...own];
    const pool = from.filter(c => keepOff.every(k => d(c, k) >= GAP - 1));
    while (list.length < want) {
      let best: Vec2 | null = null, bestD = GAP - 1e-6;
      for (const c of pool) {
        const near = Math.min(Infinity, ...[...keepOff, ...apart, ...list].map(o => d(o, c)));
        if (near > bestD) {
          bestD = near;
          best = c;
        }
      }
      if (!best) break;
      list.push(best);
    }
    return list;
  };
  // (a zone wants room for its full ring; a crate, a kart or a player only a little)
  const roomy = open(2.5), some = open(1);
  // the two ends of the map, where the teams' bases come to lie (the places furthest apart): the first zones go
  // where neither end is much nearer, so a king zone in teams has fair places to go (see moveZone)
  const ends = [m.spawn, ...m.waypoints, ...m.powerSpots];
  let a = m.spawn, b = m.spawn;
  for (const x of ends) for (const y of ends) if (d(x, y) > d(a, b)) [a, b] = [x, y];
  const fair = roomy.filter(c => Math.abs(d(c, a) - d(c, b)) / Math.max(d(c, a), d(c, b), 1) <= FAIR);
  const power = spread(spread(m.powerSpots, fair, m.powerSpots.length + WANT.fair), roomy, WANT.power);
  const crates = spread(m.crateSpots, some, WANT.crates, power);
  const vehicles = FLOORS[m.id]?.kind === 'race' ? spread(m.vehicleSpots, open(1.5), WANT.vehicles, [...power, ...crates]) : m.vehicleSpots;
  const known = [...m.waypoints, ...power, ...crates, ...vehicles];
  const spawns = spread([], some, Math.max(0, WANT.spawns - 1 - m.waypoints.length - vehicles.length - power.length), known);
  return { crates, power, vehicles, spawns };
}
