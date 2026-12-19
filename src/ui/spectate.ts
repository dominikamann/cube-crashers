import { side } from '../sim/systems/versus';
import type { SimState } from '../sim/types';

/** Last Player Standing: how long (seconds) one sees one's own fall before the view goes over to someone else */
export const SPECTATE_AFTER_SECONDS = 1.5;

/** what is remembered for one local player between frames: whom they watch, and since when they are down */
export interface SpectateMemory {
  kept?: number;
  fellAt?: number;
}

/**
 * Whose eyes local player `id` looks through. In a coop run out of lives: someone still in. In Last Player
 * Standing, fallen for the rest of the round: first their own fall (for SPECTATE_AFTER_SECONDS, and while a kill
 * cam is still to come, `hold`), then someone still standing (a teammate first), picked with `rand` and kept until
 * they fall too; once nobody else is standing, one's own view again. Anywhere else: their own.
 * `now`: the time in seconds. Pure apart from `mem`, which it keeps up to date.
 */
export function spectateTarget(s: SimState, id: number, mem: SpectateMemory, now: number, hold: boolean, rand: () => number): number {
  const me = s.players.find(p => p.id === id);
  if (me?.out) return s.players.find(p => !p.out)?.id ?? id;
  if (s.versus?.rule !== 'rounds' || !me || me.downUntil !== Number.MAX_SAFE_INTEGER) {
    mem.kept = mem.fellAt = undefined;
    return id;
  }
  mem.fellAt ??= now;
  if (hold || now - mem.fellAt < SPECTATE_AFTER_SECONDS) return id;
  const standing = s.players.filter(p => p.downUntil === null && p.id !== id);
  const mates = standing.filter(p => side(s, p) === side(s, me));
  const pool = mates.length ? mates : standing;
  if (mem.kept !== undefined && pool.some(p => p.id === mem.kept)) return mem.kept;
  if (!pool.length) {
    mem.kept = undefined;
    return id;
  }
  mem.kept = pool[Math.floor(rand() * pool.length) % pool.length].id;
  return mem.kept;
}
