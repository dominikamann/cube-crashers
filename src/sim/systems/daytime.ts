import { ALARM_MAX } from '../config/balance';
import type { SimState, ThemeId } from '../types';
import { VERSUS } from './versus';

/** the time of day a game is played at: only the picture changes with it (the light, the sky), never the rules */
export type Look = 'day' | 'dusk' | 'night';

/**
 * Worlds with a time of day of their own: the city at night, the track and the maze in the dark, the halls, the sea,
 * the Moon in space, the Uplink at its blue hour (its sky has the dusk built in). The others take theirs by chance.
 */
const FIXED: Partial<Record<ThemeId, Look>> = {
  neon: 'night',
  lane: 'night',
  race: 'night',
  maze: 'night',
  shaft: 'night',
  servers: 'day',
  underwater: 'day',
  moon: 'night',
  uplink: 'day',
  winter: 'dusk',
};

/** worlds that start at a time of day of their own but still get later toward the end: the village at Christmas
 *  starts in the blue of the evening and goes into the night */
const GETS_LATER = new Set<ThemeId>(['winter']);

/** how often a game starts by day and at dusk (the rest: at night) */
export const DAYTIME = { day: 0.5, dusk: 0.25 };

/**
 * The time of day of the floor or match that starts now: fixed for some worlds, else by chance, half the time by
 * day, a quarter each at dusk and at night. It comes from the game's seed, its floor and its map, not from the
 * game's random numbers (which it would shift), so everyone in the game gets the same one.
 */
export function pickLook(s: SimState): Look {
  const fixed = FIXED[s.theme];
  if (fixed) return fixed;
  let h = (s.seed >>> 0) ^ Math.imul(s.run.floor + 1, 0x85ebca6b);
  for (let i = 0; i < s.map.id.length; i++) h = Math.imul(h ^ s.map.id.charCodeAt(i), 0x01000193);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  const u = (h >>> 0) / 2 ** 32;
  return u < DAYTIME.day ? 'day' : u < DAYTIME.day + DAYTIME.dusk ? 'dusk' : 'night';
}

/** sets the time of day the floor or match starts at (and keeps it, see lookBase) */
export function startLook(s: SimState, look: Look = pickLook(s)): void {
  s.lookBase = look;
  s.look = look;
}

/** a world with a time of day of its own: it does not get later in the game */
export const fixedLook = (theme: ThemeId): boolean => FIXED[theme] !== undefined;

/**
 * How far on the game is, 0 at its start to 1 at its end: a versus match by its clock, a floor of nests by its alarm
 * (at the top of it the night falls in any case). Elsewhere (bosses, the games between floors) it stays where it is.
 */
export function lateness(s: Pick<SimState, 'tick' | 'versus' | 'alarm' | 'nests'>): number {
  const v = s.versus;
  if (v) {
    // (last player standing has no clock: it is over when someone has won enough rounds)
    if (v.rule === 'rounds') return Math.min(1, Math.max(0, ...Object.values(v.roundWins)) / VERSUS.roundsToWin);
    const from = v.startedAt ?? v.endsAt, span = v.endsAt - from;
    return span > 0 ? Math.max(0, Math.min(1, (s.tick - from) / span)) : 0;
  }
  return s.nests.length > 0 ? Math.min(1, s.alarm.level / ALARM_MAX) : 0;
}

/**
 * How dark it is, 0 (day) to 1 (night), for the picture: the time of day the game started at, and later toward its
 * end: in the second half a day turns to dusk, a dusk to night (in a world with a time of day of its own it stays).
 */
export function nightAmount(s: Pick<SimState, 'look' | 'theme' | 'tick' | 'versus' | 'alarm' | 'nests'>): number {
  const base = s.look === 'night' ? 1 : s.look === 'dusk' ? 0.5 : 0;
  if (base >= 1 || (fixedLook(s.theme) && !GETS_LATER.has(s.theme))) return base;
  const t = Math.max(0, Math.min(1, (lateness(s) - 0.45) / 0.55));
  return Math.min(1, base + 0.5 * t * t * (3 - 2 * t));
}
