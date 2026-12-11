import { PLAYER_RADIUS } from '../config/balance';
import { WINTER } from '../config/floor-winter';
import { RARE } from '../config/rare';
import { BLOCKS_WALKER, isFree, reachable } from '../map/tilemap';
import { TICK_RATE, type Crate, type SimState, type Vec2 } from '../types';
import { spotClear } from './ground';
import { hiddenPrize } from './offers';

/**
 * Santa in Winter Wonderland: every so often he reaches into his sack and throws a crate out over the square, now
 * and then a golden one, whose cards have a far better chance of a rare weapon. Whoever gets there first opens it
 * (once it has landed). Not in gun game, which hands out its weapons itself and has no crates.
 */
export const SANTA = {
  /** how long between two throws: somewhere between these (ticks) */
  everyTicks: [30 * TICK_RATE, 45 * TICK_RATE] as [number, number],
  /** how long a crate is in the air */
  flightTicks: Math.round(1.1 * TICK_RATE),
  /** the share of his crates that are golden */
  goldenShare: 0.22,
  /** how often a golden crate has a rare weapon among its cards (a common crate: RARE.cardChance) */
  goldenRareChance: 0.4,
  /** no more than this many of his crates lie about unopened (or fly) at once */
  maxOnMap: 2,
  /** how far he throws: between these (tiles), out over the square in front of him */
  reach: [3, 7] as [number, number],
};

/** a crate out of Santa's sack */
export const santaCrate = (c: Crate): boolean => c.thrownAt !== undefined;

/** still in the air: nobody can open it yet */
export const inFlight = (s: SimState, c: Crate): boolean => c.thrownAt !== undefined && s.tick < c.thrownAt + SANTA.flightTicks;

/** where his hand is when he lets go: over his shoulder, by the sack */
const HAND: Vec2 = { x: WINTER.santa.x + 0.2, z: WINTER.santa.z + 0.6 };

const walkMasks = new WeakMap<object, Uint8Array>();

/** a spot out on the square in front of him, free and reachable on foot (null if none is found) */
function landingSpot(s: SimState): Vec2 | null {
  let mask = walkMasks.get(s.map);
  if (!mask) walkMasks.set(s.map, (mask = reachable(s.map, s.map.spawn, BLOCKS_WALKER)));
  for (let i = 0; i < 12; i++) {
    // (in front of him is the south of the map: the square)
    const a = Math.PI * (0.1 + 0.8 * s.rng.next());
    const r = SANTA.reach[0] + (SANTA.reach[1] - SANTA.reach[0]) * s.rng.next();
    const at = { x: HAND.x + Math.cos(a) * r, z: HAND.z + Math.sin(a) * r };
    const tx = Math.floor(at.x), tz = Math.floor(at.z);
    if (tx < 1 || tz < 1 || tx >= s.map.w - 1 || tz >= s.map.h - 1) continue;
    if (mask[tz * s.map.w + tx] !== 1 || !isFree(s.map, at, PLAYER_RADIUS, BLOCKS_WALKER) || !spotClear(s, at)) continue;
    return at;
  }
  return null;
}

/** once a tick: on Winter Wonderland, Santa throws a crate when it is time */
export function updateSanta(s: SimState): void {
  if (s.map.id !== 'winter' || s.run.stage !== 'floor' || s.versus?.rule === 'gungame') return;
  const gap = () => SANTA.everyTicks[0] + Math.floor(s.rng.next() * (SANTA.everyTicks[1] - SANTA.everyTicks[0]));
  if (s.santaAt === undefined) {
    s.santaAt = s.tick + gap();
    return;
  }
  if (s.tick < s.santaAt) return;
  s.santaAt = s.tick + gap();
  if (s.crates.filter(santaCrate).length >= SANTA.maxOnMap) return;
  const to = landingSpot(s);
  if (!to) return;
  const golden = s.rng.next() < SANTA.goldenShare;
  const crate: Crate = { id: s.nextId++, pos: to, thrownAt: s.tick, from: { ...HAND } };
  if (golden) crate.golden = true;
  // (a common one may hide the launcher like any crate of a match)
  else Object.assign(crate, hiddenPrize(s, RARE.missileCrate.versus));
  s.crates.push(crate);
  s.events.push({ type: 'santaThrow', from: { ...HAND }, to: { ...to }, golden });
}
