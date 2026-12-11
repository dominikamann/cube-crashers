import { roofAt } from '../map/heights';
import type { Enemy, Player, Projectile, SimState, Vec2 } from '../types';
import { jumpLift, rivals } from './versus';
import { isBossBody } from '../util';
import { groundAt, type FloorMap } from '../map/tilemap';
import { witchAloft } from './witch';
import { flightHeight } from './rare';

/**
 * Shots have a height. A shot starts as high as whoever fired it (on the floor, on a jetpack, on top of a wall)
 * and goes in a straight line to the height of what it was aimed at: the first monster or rival in its line of
 * fire. So a shot from a jetpack comes down onto a monster, a shot from the floor goes up to a rival on a
 * jetpack, and between two flyers it stays up. In versus that decides who is hit: a shot on its way along the
 * floor passes under a flyer, one that is up in the air passes over those on the ground. (Monsters are hit at
 * any height, but for a shot clearly over their heads: see overHead in combat.ts.)
 *
 * In first person the view has a tilt, and it comes along with the aim (`Player.aimPitch`). A shot with nothing
 * in its line of fire then leaves along the view: up into the air, level, or into the floor ahead. So does one
 * that is on its way up and is over the heads of whoever stands in its line. Every other shot goes to its target
 * as above, wherever the view points exactly.
 */
export const SHOT_HEIGHT = {
  /** how high someone on a jetpack is (one on top of a wall is as high as its roof: see map/heights.ts) */
  fly: 2.5,
  /** a shot at least this high hits those in the air; one below it, those on the floor */
  split: 1.25,
  /** how far off the line of fire something may stand and still be what the shot was aimed at */
  aside: 1.1,
  /** with nothing in the line of fire, the shot comes down over this far */
  reach: 9,
  /** nothing is aimed at closer than this (a shot does not dive straight down) */
  near: 1.5,
  /** how high above the floor a shot on the floor is, and how low one comes that is fired into the floor */
  floor: 0.6,
  low: 0.1,
  /** first person: how high the eyes are (input/first-person has the same), and how far ahead a shot meets the line of sight */
  eye: 1.3,
  sight: 14,
  /** a shot on its way up goes on in its line this far (further than any shot flies) */
  rise: 60,
  /** the most a view tilts, whoever says so (a view in this game tilts far less: see input/first-person) */
  tilt: 1.2,
};

/** the tilt of a first-person view, kept within what the game can reckon with */
export const clampAimPitch = (pitch: number): number => Math.max(-SHOT_HEIGHT.tilt, Math.min(SHOT_HEIGHT.tilt, pitch));

/**
 * The way of a shot fired `lift` up along a first-person view tilted by `pitch`. It comes from the weapon, which
 * is held below the eyes, and goes to where the line of sight is `SHOT_HEIGHT.sight` ahead, or to where that
 * line meets the floor before then: so it lands on the crosshair. Going up it keeps going up; coming down it
 * stays just above the floor from where it meets it. `slope` is how much it climbs per tile on its way.
 */
export function lookedWay(lift: number, pitch: number): { end: number; reach: number; slope: number } {
  const eye = SHOT_HEIGHT.eye + lift, from = SHOT_HEIGHT.floor + lift;
  const tan = Math.tan(clampAimPitch(pitch));
  const ahead = tan < 0 ? Math.min(SHOT_HEIGHT.sight, eye / -tan) : SHOT_HEIGHT.sight;
  const slope = (Math.max(SHOT_HEIGHT.low, eye + tan * ahead) - from) / ahead;
  if (slope >= 0) return { end: lift + slope * SHOT_HEIGHT.rise, reach: SHOT_HEIGHT.rise, slope };
  return { end: SHOT_HEIGHT.low - SHOT_HEIGHT.floor, reach: (from - SHOT_HEIGHT.low) / -slope, slope };
}

/** How far along a line from `from` in direction `dir` the first of `targets` stands in it: Infinity when none does. */
function firstInLine(from: Vec2, dir: Vec2, targets: Vec2[]): number {
  const len = Math.hypot(dir.x, dir.z);
  if (len === 0) return Infinity;
  const dx = dir.x / len, dz = dir.z / len;
  let best = Infinity;
  for (const t of targets) {
    const along = (t.x - from.x) * dx + (t.z - from.z) * dz;
    if (along < 0.3 || along >= best) continue;
    const aside = Math.abs((t.x - from.x) * dz - (t.z - from.z) * dx);
    if (aside <= SHOT_HEIGHT.aside) best = along;
  }
  return best;
}

/**
 * How far along its way a shot from `from` in direction `dir` meets the first of `targets`: the distance to the
 * nearest one standing in the line of fire, or `SHOT_HEIGHT.reach` when there is none.
 */
export function aimedReach(from: Vec2, dir: Vec2, targets: Vec2[]): number {
  const first = firstInLine(from, dir, targets);
  return Math.max(SHOT_HEIGHT.near, first === Infinity ? SHOT_HEIGHT.reach : first);
}

/**
 * How far above its usual height a shot is after `travelled` of its way of `reach`: it was fired `lift` up and
 * is `end` up where it arrives (0: down on the floor; the height of someone on a jetpack it was aimed at).
 */
export function shotLift(lift: number, travelled: number, reach: number, end = 0): number {
  return lift + (end - lift) * Math.min(1, Math.max(0, travelled / reach));
}

/** whether a player is up on a jetpack (flying, or sinking down from a flight) */
export const upInTheAir = (p: Player): boolean => p.flying || (p.descent ?? 0) > 0;

/** A player's shot is given its way through the air, once: from its shooter's height to its target's. */
export function aimShot(s: SimState, p: Projectile): void {
  if (p.arc || p.hostile || p.ownerId < 0) return;
  const o = s.players.find(x => x.id === p.ownerId);
  const from = p.from ?? p.pos;
  // (from up a jump too: a shot fired in the air starts as high as the jump has carried its shooter)
  const lift = !o ? 0 : upInTheAir(o) ? flightHeight(s, o) : (o.perched ? roofAt(s.map, o.pos.x, o.pos.z) : 0) + jumpLift(s, o);
  const foes = rivals(s, p.ownerId);
  const dir = p.target ? { x: p.target.x - from.x, z: p.target.z - from.z } : p.vel;
  // (what is thrown comes down where it lands)
  if (p.target) {
    p.arc = { x: from.x, z: from.z, lift, end: 0, reach: Math.max(0.1, Math.hypot(dir.x, dir.z)) };
    return;
  }
  // first person: the way along the view (not for a pizza cutter, which rolls along the floor)
  const looked = o?.aimPitch !== undefined && p.behavior !== 'saw' ? lookedWay(lift, o.aimPitch) : null;
  // (the height pilot: on a map with hills a first-person shot is a straight line in the air, see viewShot)
  if (looked && o && s.map.terrain) return viewShot(s, p, o, from, dir, lift);
  // (the helicopter flying high is out of everyone's line; the witch on her broom is up in the air as a flyer is)
  // (each with the height of its head: a monster's by its size, a rival's a player's)
  // (a rival high in a jump has their head as much higher, and the shot goes up to them: see atHeightOf)
  const inLine = [...s.enemies.filter(e => e.fly !== 'high' && !witchAloft(s, e)).map(e => ({ pos: e.pos, head: monsterHead(s, e), up: 0 })), ...foes.filter(x => !upInTheAir(x)).map(x => ({ pos: x.pos, head: SHOT_HEIGHT.split + jumpLift(s, x), up: jumpLift(s, x) }))];
  let low = Infinity, head = SHOT_HEIGHT.split, up = 0;
  for (const t of inLine) {
    const d = firstInLine(from, dir, [t.pos]);
    if (d < low) {
      low = d;
      head = t.head;
      up = t.up;
    }
  }
  // a shot on its way up that is over the head of whoever stands first in its line is not aimed at them
  const over = looked !== null && looked.slope >= 0 && lift + looked.slope * Math.max(SHOT_HEIGHT.near, low) >= head;
  const aimed = low !== Infinity && !over;
  let reach = aimed ? Math.max(SHOT_HEIGHT.near, low) : SHOT_HEIGHT.reach;
  // (in first person a shot aimed at a rival high in a jump goes up to them; seen from above it stays on the floor,
  // and a jump takes them over it)
  // (only when the view meets their body: aimed under their feet it stays low, and the jump takes them over it)
  const seen = looked ? lift + looked.slope * Math.max(SHOT_HEIGHT.near, low) : 0;
  let end = aimed && looked && up > SHOT_HEIGHT.floor && seen >= up - SHOT_HEIGHT.floor - 0.3 ? up : 0;
  const high = [...foes.filter(upInTheAir).map(x => ({ pos: x.pos, h: flightHeight(s, x) })), ...s.enemies.filter(e => witchAloft(s, e)).map(e => ({ pos: e.pos, h: SHOT_HEIGHT.fly }))];
  // (the nearest one in its way, and as high as that one flies)
  let toHigh = Infinity, highH = SHOT_HEIGHT.fly;
  for (const x of high) {
    const r = aimedReach(from, dir, [x.pos]);
    if (r < toHigh) [toHigh, highH] = [r, x.h];
  }
  if (toHigh < Math.min(reach, SHOT_HEIGHT.reach)) {
    reach = toHigh;
    // (as high as the one it goes to flies, and never under the line between the air and the floor: just off the
    // ground on a jetpack one is still hit by shots at those in the air)
    end = Math.max(highH, SHOT_HEIGHT.split + 0.05);
  } else if (looked && !aimed) {
    reach = looked.reach;
    end = looked.end;
  }
  p.arc = { x: from.x, z: from.z, lift, end, reach };
}

/**
 * The height pilot, first person on a map with hills: the shot leaves the weapon (a little under the eyes) and
 * goes in a straight line to where the crosshair points, `SHOT_HEIGHT.sight` ahead, and on along that line. It is
 * aimed at a monster or a rival only when the line of sight really goes through them: looking over their heads
 * from a hill, it passes over them. Its height is reckoned from the ground where it was fired (`ground.g1 = g0`),
 * so the land under it changes nothing.
 */
function viewShot(s: SimState, p: Projectile, o: Player, from: Vec2, dir: Vec2, lift: number): void {
  const m = s.map;
  const g0 = groundAt(m, from.x, from.z);
  const tan = Math.tan(clampAimPitch(o.aimPitch!));
  const eye = SHOT_HEIGHT.eye + lift;
  const gun = eye - 0.35;
  const len = Math.hypot(dir.x, dir.z) || 1;
  const ux = dir.x / len, uz = dir.z / len;
  // the line of sight, above the ground where it was fired: where it is `d` ahead
  const sight = (d: number) => eye + tan * d;
  // the first in its line whose body the line of sight goes through (the feet to a head above them)
  const foes = rivals(s, p.ownerId);
  // (a rival in the air from the feet up: on a jetpack as high as it flies, in a jump as high as the jump has them)
  const bodies = [...s.enemies.filter(e => e.fly !== 'high').map(e => ({ pos: e.pos, base: 0, tall: Math.min(4, monsterHead(s, e) + SHOT_HEIGHT.floor) })), ...foes.map(x => {
    const base = upInTheAir(x) ? flightHeight(s, x) : jumpLift(s, x);
    return { pos: x.pos, base, tall: 1.8 + base };
  })];
  let reach = Infinity, end = 0;
  for (const b of bodies) {
    const along = (b.pos.x - from.x) * ux + (b.pos.z - from.z) * uz;
    if (along < SHOT_HEIGHT.near || along >= reach) continue;
    const aside = Math.abs((b.pos.x - from.x) * uz - (b.pos.z - from.z) * ux);
    if (aside > SHOT_HEIGHT.aside) continue;
    const feet = groundAt(m, b.pos.x, b.pos.z) - g0, at = sight(along);
    if (at < feet + b.base - 0.3 || at > feet + b.tall) continue;
    reach = along;
    // (to its middle, a little under where the line of sight meets it: the middle of the body, high in a jump too)
    end = Math.min(at, feet + b.base + Math.max(SHOT_HEIGHT.floor, (b.tall - b.base) * 0.5)) - SHOT_HEIGHT.floor;
  }
  if (reach === Infinity) {
    reach = SHOT_HEIGHT.sight;
    end = sight(reach) - SHOT_HEIGHT.floor;
  }
  p.arc = { x: from.x, z: from.z, lift: gun - SHOT_HEIGHT.floor, end, reach, line: true };
  p.ground = { g0, g1: g0, here: g0 };
}

/**
 * How high a shot may be over a monster and still hit it (above the height shots have on the floor): about the top
 * of its head, by its size, so aiming just over a small one misses it. A boss is hit however high.
 */
export function monsterHead(s: SimState, e: Enemy): number {
  if (isBossBody(s, e)) return Infinity;
  // (one up on a roof has its head that much higher)
  const up = roofAt(s.map, e.pos.x, e.pos.z);
  // (and one that flies or floats over the floor as high as it is drawn, at the top of its bob: the bats fly at
  // head height, so a shot aimed at one where it is seen hits it)
  return up + (FLOATS[e.kind] ?? 0) + Math.max(0.35, e.radius * 2.8 - 0.45);
}
/** how high monsters that do not walk are drawn over the floor, at most (see entities.ts) */
const FLOATS: Partial<Record<Enemy['kind'], number>> = { swarmer: 1.55, ufo: 1.55, fish: 0.57, shark: 0.57, teleporter: 0.35 };

/** How high a shot is right now, above the height shots have on the floor. */
export function shotHeight(p: Projectile): number {
  const a = p.arc;
  if (!a) return 0;
  const d = Math.hypot(p.pos.x - a.x, p.pos.z - a.z);
  const h = a.line ? a.lift + ((a.end - a.lift) * d) / a.reach : shotLift(a.lift, d, a.reach, a.end);
  // (the height pilot: over hills the shot runs straight from the ground it was fired from to the ground it was
  // aimed at, so its height over the land right under it rises and falls with the land)
  const g = p.ground;
  // (the ground line stops at the aim: what flies on past it, a homing missile, keeps the aim's ground)
  return g ? h + g.g0 + (g.g1 - g.g0) * Math.min(1, d / a.reach) - g.here : h;
}

/** The height pilot: where a shot's way through the air starts and ends on the land (once), and the ground under it now. */
export function groundShot(m: FloorMap, p: Projectile): void {
  const a = p.arc;
  // (what turns and comes back, a boomerang or a yo-yo, keeps to its height over the land under it; the pizza
  // cutter rolls along it)
  if (!m.terrain || !a || p.behavior === 'boomerang' || p.behavior === 'saw') return;
  if (!p.ground) {
    const sp = Math.hypot(p.vel.x, p.vel.z) || 1;
    p.ground = { g0: groundAt(m, a.x, a.z), g1: groundAt(m, a.x + (p.vel.x / sp) * a.reach, a.z + (p.vel.z / sp) * a.reach), here: 0 };
  }
  p.ground.here = groundAt(m, p.pos.x, p.pos.z);
}

/**
 * Whether a shot is at the height of this player: up in the air with a flyer, down on the floor with the others.
 * One in a jump has their head as much higher, so a shot fired up at them hits them up there (that a shot along the
 * floor passes under their feet is decided where it hits: see combat.ts).
 */
export function atHeightOf(s: SimState, p: Projectile, r: Player): boolean {
  const h = shotHeight(p);
  if (upInTheAir(r)) return h >= SHOT_HEIGHT.split;
  return h < SHOT_HEIGHT.split + jumpLift(s, r);
}
