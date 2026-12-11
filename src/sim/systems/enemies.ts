import { clearOfBorder, insideBorder } from '../map/border';
import { spinWeb } from './webs';
import { ALARM_SPEED_STEP, BOMBER, BROOM, CROC, SPIDERLING, CROWD_CONTACT_SHARE, GRANTLER, MONKEY, SNOWBALL, SHARK, TREX, FLOW_REBUILD_TICKS, HEALER, PLAYER_RADIUS, RAMMER, RHINO, ROAM_SPEED_FACTOR, SHOOTER, TELEPORTER } from '../config/balance';
import { ELITE, ENEMIES } from '../config/enemies';
import { RARE } from '../config/rare';
import { buildFlowField, flowDir } from '../map/flowfield';
import { BLOCKS_ENEMY, hasLos, moveCircle, nearestFree, slopeFactor, Tile, tileAt } from '../map/tilemap';
import { DT, TICK_RATE, type Enemy, type EnemyKind, type Horde, type Player, type SimState, type Tower, type Vec2 } from '../types';
import { dist, allBosses } from '../util';
import { damageEnemy, explode, isBossBody, solidEdge } from './combat';
import { aloft, held } from './rare';
import { hpScale } from './coop';
import { damagePlayer, FLING, keptOut, knockDown } from './player';
import { parkedVehicles, VEHICLES } from './vehicles';
import { witchAloft } from './witch';

export function spawnEnemy(s: SimState, kind: EnemyKind, pos: Vec2, opts: { hordeId?: number; elite?: boolean; /** tougher than usual (Lane Defense's later waves) */ hpFactor?: number } = {}): Enemy {
  const def = ENEMIES[kind];
  const elite = opts.elite ?? false;
  const hp = def.hp * (elite ? ELITE.hp : 1) * hpScale(s) * (opts.hpFactor ?? 1);
  const e: Enemy = {
    id: s.nextId++,
    kind,
    pos: { ...pos },
    hp,
    maxHp: hp,
    speed: def.speed,
    slowUntil: -1,
    radius: def.radius * (elite ? ELITE.radius : 1),
    hordeId: opts.hordeId ?? null,
    elite,
    state: 'move',
    stateUntil: 0,
    dir: { x: 0, z: 1 },
    knock: { x: 0, z: 0 },
    cooldownUntil: 0,
    ramHitUntil: 0,
    chargeLeft: 0,
    chill: 0,
    frozenUntil: 0,
    stuckUntil: 0,
    slamUntil: 0,
  };
  s.enemies.push(e);
  return e;
}

function flowField(s: SimState): Int16Array {
  if (!s.flow || s.tick - s.flow.builtAt >= FLOW_REBUILD_TICKS) {
    const targets = s.players.filter(p => p.downUntil === null).map(p => p.pos);
    s.flow = { field: buildFlowField(s.map, targets, BLOCKS_ENEMY), builtAt: s.tick };
  }
  return s.flow.field;
}

/**
 * Lane Defense as a mode of its own: the monsters march on the arcade cabinet. Only a player close by and in
 * sight (within `aggro`) draws one off its way, and only a little way back up the lane: one who is more than
 * `back` tiles further from the cabinet (along the lane) than the monster is let be, and it marches on.
 */
export const LANE_MARCH = { aggro: 4, back: 2.5 };
const marchFields = new WeakMap<object, Int16Array>();
function marchField(s: SimState): Int16Array {
  let f = marchFields.get(s.map);
  if (!f) marchFields.set(s.map, (f = keepOffWalls(s.map)));
  return f;
}

/**
 * The way to the cabinet, as a flow field that keeps off walls: a tile beside something in the way costs more, so
 * the march goes down the middle of a gap and a big monster does not catch its shoulder on a corner (the plain
 * field runs along the edge, where a tank gets stuck).
 */
function keepOffWalls(m: SimState['map']): Int16Array {
  const plain = buildFlowField(m, [m.elevator], BLOCKS_ENEMY);
  const blocked = (x: number, z: number) => x < 0 || z < 0 || x >= m.w || z >= m.h || BLOCKS_ENEMY(m.tiles[z * m.w + x]);
  const cost = (i: number) => {
    const x = i % m.w, z = Math.floor(i / m.w);
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) if ((ox || oz) && blocked(x + ox, z + oz)) return 4;
    return 1;
  };
  const field = new Int16Array(m.w * m.h).fill(-1);
  // Dijkstra with buckets (the costs are small whole numbers), over the tiles the plain field reaches
  const buckets: number[][] = [];
  const start = Math.floor(m.elevator.z) * m.w + Math.floor(m.elevator.x);
  const best = new Int32Array(m.w * m.h).fill(0x7fffffff);
  best[start] = 0;
  buckets[0] = [start];
  for (let d = 0; d < buckets.length; d++) {
    for (const i of buckets[d] ?? []) {
      if (field[i] !== -1) continue;
      field[i] = Math.min(d, 0x7ffe);
      const x = i % m.w;
      for (const j of [x > 0 ? i - 1 : -1, x < m.w - 1 ? i + 1 : -1, i - m.w, i + m.w]) {
        if (j < 0 || j >= field.length || plain[j] < 0 || field[j] !== -1) continue;
        const nd = d + cost(j);
        if (nd >= best[j]) continue;
        best[j] = nd;
        (buckets[nd] ??= []).push(j);
      }
    }
  }
  return field;
}

/** on the lane: whether `who` is further back up it than `from`, by more than LANE_MARCH.back tiles of the way to the cabinet */
function behind(s: SimState, from: Vec2, who: Vec2): boolean {
  const f = laneWay(s.map);
  const at = (q: Vec2) => f[Math.floor(q.z) * s.map.w + Math.floor(q.x)];
  const a = at(from), b = at(who);
  return a >= 0 && b >= 0 && b - a > LANE_MARCH.back;
}
/** the plain way to the cabinet, tile by tile (the march's field weighs the edges: this one counts tiles) */
const laneWays = new WeakMap<object, Int16Array>();
function laneWay(m: SimState['map']): Int16Array {
  let f = laneWays.get(m);
  if (!f) laneWays.set(m, (f = buildFlowField(m, [m.elevator], BLOCKS_ENEMY)));
  return f;
}

function unit(from: Vec2, to: Vec2): Vec2 {
  const dx = to.x - from.x, dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  return d > 1e-6 ? { x: dx / d, z: dz / d } : { x: 0, z: 0 };
}

function nearestPlayer(players: Player[], pos: Vec2): { p: Player; d: number } | null {
  let best: { p: Player; d: number } | null = null;
  for (const p of players) {
    const d = dist(p.pos, pos);
    if (!best || d < best.d) best = { p, d };
  }
  return best;
}

/** how far a monster that aims sees (the same as when it decides to attack, see think) */
const SIGHT = 12;
/** a shot or a throw called off because nobody is in sight any more: this long until the next try */
const LOST_SIGHT_TICKS = 20;

/** The living players this monster sees: in reach of its eyes, with no wall in between. */
function inSight(s: SimState, e: Enemy, players: Player[]): Player[] {
  return players.filter(p => dist(p.pos, e.pos) < SIGHT && hasLos(s.map, e.pos, p.pos));
}

function startWindup(s: SimState, e: Enemy, target: Vec2, ticks: number, state: 'windup' | 'fuse'): void {
  e.state = state;
  e.stateUntil = s.tick + ticks;
  const dir = unit(e.pos, target);
  if (dir.x !== 0 || dir.z !== 0) e.dir = dir;
  s.events.push({ type: 'enemyWindup', id: e.id, kind: e.kind, pos: { ...e.pos }, dir: { ...e.dir } });
}

function shoot(s: SimState, e: Enemy): void {
  s.projectiles.push({
    id: s.nextId++,
    kind: 'explosion',
    behavior: 'bolt',
    hostile: true,
    pos: { ...e.pos },
    vel: { x: e.dir.x * SHOOTER.bulletSpeed, z: e.dir.z * SHOOTER.bulletSpeed },
    damage: SHOOTER.damage,
    pierce: 0,
    until: s.tick + 180,
    hitIds: [],
    ownerId: -1,
  });
  s.events.push({ type: 'enemyShot', pos: { ...e.pos } });
}

/** A teleporter's shimmer is over: it appears right beside the nearest player. */
function blink(s: SimState, e: Enemy, players: Player[]): void {
  e.state = 'move';
  e.cooldownUntil = s.tick + TELEPORTER.cooldownTicks;
  const target = nearestPlayer(players, e.pos);
  if (!target) return;
  const { p } = target;
  // beside the player, on the side it came from
  const away = unit(p.pos, e.pos);
  const side = e.id % 2 === 0 ? 1 : -1;
  const spot = { x: p.pos.x + (away.x - away.z * side) * TELEPORTER.beside * 0.7, z: p.pos.z + (away.z + away.x * side) * TELEPORTER.beside * 0.7 };
  const to = nearestFree(s.map, spot, e.radius, BLOCKS_ENEMY);
  s.events.push({ type: 'enemyBlink', from: { ...e.pos }, to: { ...to } });
  e.pos = { ...to };
  e.dir = unit(e.pos, p.pos);
}

/** A healer mends the hurt monsters around it (not itself, not bosses). */
function heal(s: SimState, e: Enemy): void {
  if (s.tick < e.cooldownUntil) return;
  e.cooldownUntil = s.tick + HEALER.everyTicks;
  const healed: Vec2[] = [];
  for (const o of s.enemies) {
    if (o === e || o.hp <= 0 || o.hp >= o.maxHp || isBossBody(s, o) || o.kind === 'ghost') continue;
    if (dist(o.pos, e.pos) > HEALER.radius + o.radius) continue;
    o.hp = Math.min(o.maxHp, o.hp + o.maxHp * HEALER.share);
    healed.push({ ...o.pos });
  }
  if (healed.length > 0) s.events.push({ type: 'enemyHealed', pos: { ...e.pos }, targets: healed });
}

/** how far the Rhino's charge throws a player it hits, and a rammer's */
export const RHINO_FLING = 9;
export const RAMMER_FLING = 1.5;
/** how far the Tarantula Queen's legs reach from her middle: that much of her stays clear of the wall round the map */
export const QUEEN_REACH = 2.2;
/** and the Kraken's arms */
export const KRAKEN_REACH = 2.4;
/** how fast a charging monster can turn toward its target, in radians per second */
export const CHARGE_STEER = 0.4;
/** how wide a boss is to the walls while it squeezes through a gap */
const SQUEEZE_RADIUS = 0.45;
/** whether this rammer is the Rhino boss */
const isRhino = (s: SimState, e: Enemy): boolean => e.kind === 'rammer' && allBosses(s).some(b => b.kind === 'rhino' && b.enemyId === e.id);
/** how this monster charges: the rammer's long run, the Rhino's wild one or the crocodile's short lunge */
const chargeOf = (s: SimState, e: Enemy) => (e.kind === 'croc' ? CROC : e.kind === 'shark' ? SHARK : e.kind === 'spiderling' ? SPIDERLING : ridesBroom(e) ? BROOM : isRhino(s, e) ? RHINO : RAMMER);
/** Every third little witch rides her broom instead of carrying it: she flies at the players and rams them.
 *  (By her id, so every screen of a LAN game agrees without a word on the wire.) */
export const ridesBroom = (e: Enemy): boolean => e.kind === 'witchling' && e.id % 3 === 0;

/** The monkey lets go of a coconut (a snowman of a snowball): it bursts where the player stood, after a warning ring. */
function throwCoconut(s: SimState, e: Enemy, players: Player[]): void {
  e.state = 'move';
  const snow = e.kind === 'snowman';
  const T = snow ? SNOWBALL : MONKEY;
  // only at someone it still sees: a coconut does not come over a wall from a monkey nobody can see
  const target = nearestPlayer(inSight(s, e, players), e.pos);
  e.cooldownUntil = s.tick + (target ? T.cooldownTicks : LOST_SIGHT_TICKS);
  if (!target) return;
  const pos = { ...target.p.pos };
  s.blasts.push({ id: s.nextId++, pos, radius: T.radius, createdAt: s.tick, at: s.tick + T.flightTicks, damage: T.damage, ...(snow ? { snow: { ...e.pos } } : {}) });
  s.events.push({ type: 'blastWarning', pos: { ...pos }, radius: T.radius });
  s.events.push({ type: 'enemyShot', pos: { ...e.pos } });
}

/** Moves a charging rammer and resolves what it runs into. */
function charge(s: SimState, e: Enemy, players: Player[]): void {
  const rhino = isRhino(s, e);
  const RAMMER = chargeOf(s, e);
  const step = RAMMER.speed * DT;
  const steer = rhino ? RHINO.steer : CHARGE_STEER;
  // it follows whoever it is after a little: a small step aside is not enough, you have to run. Only toward
  // someone still ahead of it, and never faster than CHARGE_STEER (the Rhino turns sharper)
  const prey = nearestPlayer(players, e.pos);
  if (prey && prey.d > 0.5) {
    const to = unit(e.pos, prey.p.pos);
    const cross = e.dir.x * to.z - e.dir.z * to.x, dot = e.dir.x * to.x + e.dir.z * to.z;
    if (dot > 0) {
      const a = Math.max(-steer * DT, Math.min(steer * DT, Math.atan2(cross, dot)));
      const c = Math.cos(a), sn = Math.sin(a);
      e.dir = { x: e.dir.x * c - e.dir.z * sn, z: e.dir.x * sn + e.dir.z * c };
    }
  }
  const fromX = e.pos.x, fromZ = e.pos.z;
  let hit = moveCircle(s.map, e.pos, e.dir.x * step, e.dir.z * step, e.radius, BLOCKS_ENEMY);
  // a boss wider than the way it stands in charges as it walks there: squeezed. Otherwise the wall beside it
  // would end every charge on its first step, and it would wind up and reel on the spot for good
  if ((hit.hitX || hit.hitZ) && e.radius > SQUEEZE_RADIUS && isBossBody(s, e)) {
    e.pos.x = fromX;
    e.pos.z = fromZ;
    hit = moveCircle(s.map, e.pos, e.dir.x * step, e.dir.z * step, SQUEEZE_RADIUS, BLOCKS_ENEMY);
  }
  // (a charge into a parked vehicle ends at its side, like one into a wall)
  if (!isBossBody(s, e))
    for (const v of parkedVehicles(s)) {
      const out = keptOut(s.map, e.pos, e.radius, BLOCKS_ENEMY, v.pos, VEHICLES[v.kind].radius + e.radius, null, e.dir);
      if (out !== e.pos) {
        e.pos = out;
        hit = { hitX: true, hitZ: true };
      }
    }
  e.chargeLeft -= step;
  // (a small spider that has pounced sometimes leaves a small web where it lands)
  const landed = () => {
    if (e.kind === 'spiderling' && s.rng.next() < SPIDERLING.webChance) spinWeb(s, e.pos, SPIDERLING.web);
  };
  const stun = (ticks: number) => {
    e.state = 'stunned';
    e.stateUntil = s.tick + ticks;
    e.cooldownUntil = s.tick + RAMMER.cooldownTicks;
    landed();
  };
  for (const p of players) {
    if (aloft(s, p) || p.perched || s.tick < p.invulnUntil) continue;
    if (dist(p.pos, e.pos) > e.radius + PLAYER_RADIUS + (p.vehicleId !== null ? 0.3 : 0)) continue;
    damagePlayer(s, p, RAMMER.damage, 'rammer');
    // it throws whoever it hits, the Rhino (a rammer grown to boss size) right across the arena: they fly off over
    // the next moments, see player.ts (in a vehicle, the vehicle takes the hit where it is)
    knockDown(s, p, e.dir, rhino ? RHINO_FLING : RAMMER_FLING);
    if (rhino) s.events.push({ type: 'kartRam', pos: { ...p.pos } });
    stun(RAMMER.hitStunTicks);
    return;
  }
  for (const t of s.towers) {
    if (dist(t.pos, e.pos) > e.radius + 0.7) continue;
    t.hp -= RAMMER.towerDamage;
    stun(RAMMER.stunTicks);
    return;
  }
  if (hit.hitX || hit.hitZ) stun(RAMMER.stunTicks);
  else if (e.chargeLeft <= 0) {
    e.state = 'move';
    e.cooldownUntil = s.tick + RAMMER.cooldownTicks;
    landed();
  }
}

/**
 * Towers under siege: a monster this close to a tower (and seeing it) goes for it while no player is near; touching
 * it, it bites the tower as it would bite a player, with this share of its contact damage
 */
export const TOWER_SIEGE = { reach: 4, playerFar: 7, share: 0.15 };
/** how close a monster has to be to a tower to touch it (the tower stands on a pad, about a tile wide) */
const TOWER_TOUCH = 0.6;

/** The tower this monster goes for: the nearest one in reach and in sight, while no player is near; or null. */
function towerToSiege(s: SimState, e: Enemy, playerDist: number): Tower | null {
  if (playerDist < TOWER_SIEGE.playerFar || (ENEMIES[e.kind].contactDamage <= 0 && e.kind !== 'bomber')) return null;
  let best: Tower | null = null, bestD = TOWER_SIEGE.reach;
  for (const t of s.towers) {
    if (t.hp <= 0) continue;
    const d = dist(t.pos, e.pos);
    if (d <= bestD && hasLos(s.map, e.pos, t.pos)) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

/** Desired walking direction and speed factor of an enemy in the 'move' state; may start a windup. */
function think(s: SimState, e: Enemy, horde: Horde | undefined, players: Player[], field: Int16Array): { dir: Vec2; factor: number } {
  const still = { dir: { x: 0, z: 0 }, factor: 0 };
  if (horde && !horde.aggro) {
    return dist(e.pos, horde.waypoint) > 2 ? { dir: unit(e.pos, horde.waypoint), factor: ROAM_SPEED_FACTOR } : still;
  }
  const target = nearestPlayer(players, e.pos);
  // a tower close by and no player near: the monster goes for the tower (a bomber lights its fuse there)
  const siege = ridesBroom(e) ? null : towerToSiege(s, e, target?.d ?? Infinity);
  if (siege) {
    const td = dist(siege.pos, e.pos);
    if (e.kind === 'bomber' && td <= BOMBER.trigger + e.radius) {
      startWindup(s, e, siege.pos, BOMBER.fuseTicks, 'fuse');
      return still;
    }
    return td > e.radius + TOWER_TOUCH ? { dir: unit(e.pos, siege.pos), factor: 1 } : still;
  }
  const marching = s.run.mode === 'lane' && s.run.stage === 'lane';
  if (!target) return marching ? { dir: flowDir(s.map, marchField(s), e.pos), factor: 1 } : still;
  const { p, d } = target;
  const los = d < SIGHT && hasLos(s.map, e.pos, p.pos);
  // (on the lane: on toward the cabinet, unless a player is close and in sight)
  const march = marching && !(los && d <= LANE_MARCH.aggro && !behind(s, e.pos, p.pos));
  const chase = { dir: march ? flowDir(s.map, marchField(s), e.pos) : d < 1.5 && los ? unit(e.pos, p.pos) : flowDir(s.map, field, e.pos), factor: 1 };

  // a little witch on her broom swoops at whoever she sees (not while she dances round the fire)
  if (ridesBroom(e)) {
    if (los && d < BROOM.range && s.tick >= e.cooldownUntil && !allBosses(s).some(b => b.witch?.dance?.helpers.includes(e.id))) {
      startWindup(s, e, p.pos, BROOM.windupTicks, 'windup');
      return still;
    }
    return chase;
  }
  switch (e.kind) {
    // (the Moon's aliens fight like the shooters, with ray guns)
    case 'alien':
    case 'shooter':
      if (los && d <= SHOOTER.fireRange && s.tick >= e.cooldownUntil) {
        startWindup(s, e, p.pos, SHOOTER.windupTicks, 'windup');
        return still;
      }
      // (on the lane it shoots on the way, but never stops or backs off: the waves behind it would wait)
      if (marching) return chase;
      if (los && d < SHOOTER.min) return { dir: unit(p.pos, e.pos), factor: 1 };
      return !los || d > SHOOTER.max ? chase : still;
    case 'bomber':
      if (los && d <= BOMBER.trigger + e.radius) {
        startWindup(s, e, p.pos, BOMBER.fuseTicks, 'fuse');
        return still;
      }
      return chase;
    case 'rammer':
    case 'croc':
    case 'spiderling':
    case 'shark': {
      const c = chargeOf(s, e);
      if (los && d < c.range && s.tick >= e.cooldownUntil) {
        startWindup(s, e, p.pos, c.windupTicks, 'windup');
        return still;
      }
      return chase;
    }
    case 'trex':
      if (d < TREX.range + e.radius && s.tick >= e.cooldownUntil) {
        startWindup(s, e, p.pos, TREX.windupTicks, 'windup');
        s.events.push({ type: 'blastWarning', pos: { ...e.pos }, radius: TREX.radius });
        return still;
      }
      return chase;
    // (a snowman throws snowballs the way a monkey throws coconuts)
    case 'snowman':
    case 'monkey': {
      const T = e.kind === 'snowman' ? SNOWBALL : MONKEY;
      if (los && d <= T.throwRange && s.tick >= e.cooldownUntil) {
        startWindup(s, e, p.pos, T.windupTicks, 'windup');
        return still;
      }
      if (marching) return chase;
      if (los && d < T.min) return { dir: unit(p.pos, e.pos), factor: 1 };
      return !los || d > T.max ? chase : still;
    }
    case 'grantler':
      // with his haul he runs from whoever is nearest; without, he goes for them
      return e.loot ? { dir: unit(p.pos, e.pos), factor: GRANTLER.flee } : chase;
    case 'healer':
      // stays behind the others: backs off when a player comes close (on the lane it marches with them)
      if (marching) return chase;
      if (los && d < HEALER.keepAway) return { dir: unit(p.pos, e.pos), factor: 1 };
      return !los || d > HEALER.keepAway + 2 ? chase : still;
    case 'teleporter':
      if (los && d >= TELEPORTER.min && d <= TELEPORTER.max && s.tick >= e.cooldownUntil) {
        startWindup(s, e, p.pos, TELEPORTER.windupTicks, 'windup');
        return still;
      }
      return chase;
    default:
      return chase;
  }
}

/** Glitch ghosts drift on the ground straight at the nearest player, right through walls. */
function drift(s: SimState, e: Enemy, players: Player[]): void {
  const target = nearestPlayer(players, e.pos);
  if (!target || target.d < 1e-3) return;
  const dir = unit(e.pos, target.p.pos);
  const slow = e.slowUntil > s.tick ? 0.5 : 1;
  e.dir = dir;
  e.pos.x = Math.min(s.map.w - 1.5, Math.max(1.5, e.pos.x + (dir.x * e.speed * slow + e.knock.x) * DT));
  e.pos.z = Math.min(s.map.h - 1.5, Math.max(1.5, e.pos.z + (dir.z * e.speed * slow + e.knock.z) * DT));
  e.knock.x *= 0.85;
  e.knock.z *= 0.85;
}

/** Swarmers fly over everything straight at the nearest player, weaving a little. */
function flySwarmer(s: SimState, e: Enemy, players: Player[]): void {
  const target = nearestPlayer(players, e.pos);
  if (target) flyTo(s, e, target.p.pos, 1);
}

/** a flyer on its weaving way to a point, over everything, at `factor` of its speed */
function flyTo(s: SimState, e: Enemy, to: Vec2, factor: number): void {
  const dir = unit(e.pos, to);
  const weave = Math.sin(s.tick * 0.15 + e.id) * 0.6;
  const slow = e.slowUntil > s.tick ? 0.5 : 1;
  const v = e.speed * slow * factor * DT;
  e.dir = dir;
  e.pos.x += (dir.x - dir.z * weave) * v + e.knock.x * DT;
  e.pos.z += (dir.z + dir.x * weave) * v + e.knock.z * DT;
  e.knock.x *= 0.85;
  e.knock.z *= 0.85;
  e.pos.x = Math.min(s.map.w - 0.5, Math.max(0.5, e.pos.x));
  e.pos.z = Math.min(s.map.h - 0.5, Math.max(0.5, e.pos.z));
}

/** a flying saucer fires a quick zap down at whoever it sees within reach, every so often (no wind-up: it is a small one) */
export const UFO = { range: 6, cooldownTicks: Math.round(3.2 * TICK_RATE) };
function ufoZap(s: SimState, e: Enemy, players: Player[]): void {
  if (s.tick < e.cooldownUntil) return;
  const target = nearestPlayer(players, e.pos);
  // (its zap is a bolt like a shooter's: over a block it would hit the block, so it waits till it is over open ground)
  if (!target || target.d > UFO.range || tileAt(s.map, e.pos.x, e.pos.z) !== Tile.Floor || !hasLos(s.map, e.pos, target.p.pos)) return;
  e.dir = unit(e.pos, target.p.pos);
  shoot(s, e);
  // (each its own rhythm, so a fleet does not fire as one)
  e.cooldownUntil = s.tick + UFO.cooldownTicks + (e.id % 7) * 6;
}

/** Monsters touching a player hurt: the strongest in full, every further one only in part, so a crowd is not instant death. */
function contactDamage(s: SimState, players: Player[]): void {
  for (const p of players) {
    // up on a wall the monsters cannot reach you
    if (aloft(s, p) || p.vehicleId !== null || p.perched) continue;
    let strongest = 0, total = 0;
    for (const e of s.enemies) {
      // (the helicopter touches nobody: its wash keeps them off; nor does the witch up on her broom)
      if (e.hp <= 0 || e.fly || e.state === 'stunned' || held(s, e) || witchAloft(s, e)) continue;
      // a solid boss bites whoever stands at its edge (players cannot get closer than that)
      if (dist(p.pos, e.pos) >= Math.max(e.radius + PLAYER_RADIUS, isBossBody(s, e) ? solidEdge(s, e) + 0.15 : 0)) continue;
      const dps = ENEMIES[e.kind].contactDamage * (e.elite ? ELITE.contact : 1);
      total += dps;
      strongest = Math.max(strongest, dps);
    }
    if (total > 0) damagePlayer(s, p, (strongest + CROWD_CONTACT_SHARE * (total - strongest)) * DT, 'contact');
    grantlerSnatch(s, p);
  }
}

/** a Frostgrantler with empty hands who touches a player snatches some of their coins (see GRANTLER) */
function grantlerSnatch(s: SimState, p: Player): void {
  if (p.coins <= 0 || s.tick < p.invulnUntil) return;
  const e = s.enemies.find(x => x.kind === 'grantler' && x.hp > 0 && !x.loot && x.state !== 'stunned' && !held(s, x) && dist(p.pos, x.pos) < x.radius + PLAYER_RADIUS);
  if (!e) return;
  const coins = Math.min(GRANTLER.steal, p.coins);
  p.coins -= coins;
  e.loot = { playerId: p.id, coins };
  s.events.push({ type: 'grantlerSteal', playerId: p.id, coins, pos: { ...e.pos } });
}

/**
 * A Frostgrantler who fell (to whatever brought him down) lets go of his haul: the coins go back to whom he took
 * them from, or, if they are no longer in the game, lie where he fell as a bag for anyone.
 */
export function dropLoot(s: SimState, e: Enemy): void {
  if (!e.loot) return;
  const { playerId, coins } = e.loot;
  delete e.loot;
  const owner = s.players.find(p => p.id === playerId);
  if (owner) {
    owner.coins += coins;
    s.events.push({ type: 'grantlerCaught', playerId, coins, pos: { ...e.pos } });
  } else s.crates.push({ id: s.nextId++, pos: nearestFree(s.map, e.pos, 0.4, BLOCKS_ENEMY), coins });
}

/** Monsters (and bosses) touching a tower hurt it, by the same rule as a player but with TOWER_SIEGE.share. */
function towerContact(s: SimState): void {
  for (const t of s.towers) {
    let strongest = 0, total = 0;
    for (const e of s.enemies) {
      if (e.hp <= 0 || e.fly || e.state === 'stunned' || held(s, e) || witchAloft(s, e)) continue;
      if (dist(t.pos, e.pos) >= Math.max(e.radius + TOWER_TOUCH, isBossBody(s, e) ? solidEdge(s, e) + TOWER_TOUCH : 0)) continue;
      const dps = ENEMIES[e.kind].contactDamage * (e.elite ? ELITE.contact : 1);
      total += dps;
      strongest = Math.max(strongest, dps);
    }
    if (total > 0) t.hp -= (strongest + CROWD_CONTACT_SHARE * (total - strongest)) * TOWER_SIEGE.share * DT;
  }
}

const CELL_KEY = (x: number, z: number) => Math.floor(x) + Math.floor(z) * 1024;
const SEPARATION = 3;

export function updateEnemies(s: SimState): void {
  const field = flowField(s);
  const players = s.players.filter(p => p.downUntil === null);
  const hordes = new Map(s.hordes.map(h => [h.id, h]));
  const alarmSpeed = 1 + ALARM_SPEED_STEP * s.alarm.level;
  // the bosses with many legs or arms climb: the Tarantula Queen and the Kraken (and how far each reaches from
  // its middle: that much of it stays clear of the wall round the map)
  const climbers = new Map<number, number>();
  for (const b of allBosses(s)) if (b.enemyId !== null && (b.kind === 'spider' || b.kind === 'kraken')) climbers.set(b.enemyId, b.kind === 'spider' ? QUEEN_REACH : KRAKEN_REACH);

  const parked = parkedVehicles(s);
  const grid = new Map<number, Enemy[]>();
  for (const e of s.enemies) {
    // (what flies is in nobody's way: the monsters walk under the helicopter)
    if (e.hp <= 0 || e.fly) continue;
    const key = CELL_KEY(e.pos.x, e.pos.z);
    const cell = grid.get(key);
    if (cell) cell.push(e);
    else grid.set(key, [e]);
  }

  for (const e of s.enemies) {
    // (the helicopter flies itself: see heli.ts)
    if (e.hp <= 0 || e.fly) continue;
    let dir = { x: 0, z: 0 };
    let factor = 0;

    if (e.state !== 'move' && e.state !== 'charge' && s.tick >= e.stateUntil) {
      if (e.state === 'fuse') {
        e.hp = 0;
        explode(s, e.pos, BOMBER.radius, { player: BOMBER.player, enemy: BOMBER.enemy, tower: BOMBER.tower }, 'explosion');
        continue;
      }
      if (e.state === 'windup' && (e.kind === 'shooter' || e.kind === 'alien')) {
        // it fires only while it still sees someone: whoever stepped behind a wall is safe from it, and it
        // comes looking instead (see think: without sight it walks toward the players)
        const sees = inSight(s, e, players).length > 0;
        if (sees) shoot(s, e);
        e.cooldownUntil = s.tick + (sees ? SHOOTER.cooldownTicks : LOST_SIGHT_TICKS);
        e.state = 'move';
      } else if (e.state === 'windup' && e.kind === 'teleporter') {
        blink(s, e, players);
      } else if (e.state === 'windup' && e.kind === 'trex') {
        e.state = 'move';
        e.cooldownUntil = s.tick + TREX.cooldownTicks;
        explode(s, e.pos, TREX.radius, { player: TREX.damage, tower: TREX.tower }, 'explosion');
      } else if (e.state === 'windup' && (e.kind === 'monkey' || e.kind === 'snowman')) {
        throwCoconut(s, e, players);
      } else if (e.state === 'windup' && (e.kind === 'rammer' || e.kind === 'croc' || e.kind === 'shark' || e.kind === 'spiderling' || ridesBroom(e))) {
        e.state = 'charge';
        e.chargeLeft = chargeOf(s, e).distance;
      } else {
        e.state = 'move';
      }
    }

    const isHeld = held(s, e);
    if (e.kind === 'healer' && !isHeld) heal(s, e);
    if (e.state === 'charge' && !isHeld) {
      charge(s, e, players);
      continue;
    }
    if (e.kind === 'wormSegment') continue;
    // (on the lane of Lane Defense the flyers and the phantoms keep to the lane as well, marching on the cabinet:
    // through the walls they would skip the whole way and the defence along it)
    const onLane = s.run.mode === 'lane' && s.run.stage === 'lane';
    if ((e.kind === 'swarmer' || e.kind === 'ufo') && !onLane) {
      // (one of a horde that has not seen anyone yet drifts about with it, like the others: see think)
      const horde = e.hordeId !== null ? hordes.get(e.hordeId) : undefined;
      if (isHeld) continue;
      if (horde && !horde.aggro) {
        if (dist(e.pos, horde.waypoint) > 2) flyTo(s, e, horde.waypoint, ROAM_SPEED_FACTOR);
        continue;
      }
      flySwarmer(s, e, players);
      if (e.kind === 'ufo') ufoZap(s, e, players);
      continue;
    }
    if (e.kind === 'phantom' && !onLane) {
      if (!isHeld) drift(s, e, players);
      continue;
    }
    if (e.state === 'move' && !isHeld) ({ dir, factor } = think(s, e, e.hordeId !== null ? hordes.get(e.hordeId) : undefined, players, field));
    // a climber goes over whatever is in its way: straight for the nearest player
    const reach = climbers.get(e.id);
    const climbs = reach !== undefined;
    // (not while it wanders, unaware of the players: see startUnaware in boss.ts)
    const roaming = e.hordeId !== null && hordes.get(e.hordeId)?.aggro === false;
    if (climbs && e.state === 'move' && !isHeld && !roaming) {
      const prey = nearestPlayer(players, e.pos);
      if (prey && prey.d > 1.2) dir = unit(e.pos, prey.p.pos);
    }
    if (factor > 0 && (dir.x !== 0 || dir.z !== 0)) e.dir = dir;

    const slow = e.slowUntil > s.tick ? 0.5 : 1;
    let vx = dir.x * e.speed * factor * slow * alarmSpeed + e.knock.x;
    let vz = dir.z * e.speed * factor * slow * alarmSpeed + e.knock.z;
    e.knock.x *= 0.85;
    e.knock.z *= 0.85;
    if (Math.abs(e.knock.x) + Math.abs(e.knock.z) < 0.05) e.knock = { x: 0, z: 0 };
    // run down by a vehicle: it flies the way it was hit, fast at first and slowing (as a thrown player does, see
    // FLING), nothing else moves it meanwhile
    const f = e.flung;
    if (f) {
      const step = Math.min(f.left, Math.max(FLING.min * DT, f.left * FLING.ease));
      vx = (f.dir.x * step) / DT;
      vz = (f.dir.z * step) / DT;
      f.left -= step;
      if (f.left <= 0.01) e.flung = undefined;
    }

    // keep a little distance from the neighbours so a horde does not collapse into one point
    const cx = Math.floor(e.pos.x), cz = Math.floor(e.pos.z);
    for (let oz = -1; oz <= 1; oz++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cell = grid.get(cx + ox + (cz + oz) * 1024);
        if (!cell) continue;
        for (const o of cell) {
          if (o === e) continue;
          const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z;
          const d = Math.hypot(dx, dz);
          const min = e.radius + o.radius;
          if (d >= min || d < 1e-4) continue;
          const push = ((min - d) / min) * SEPARATION;
          vx += (dx / d) * push;
          vz += (dz / d) * push;
        }
      }
    }

    if (e.frozenUntil > s.tick) {
      // frozen solid: only a blast of air moves it
      vx = e.knock.x;
      vz = e.knock.z;
    }
    if (vx !== 0 || vz !== 0) {
      const fromX = e.pos.x, fromZ = e.pos.z;
      if (climbs) {
        // (no wall inside the map stops it; the wall round it is a border for it as for everyone: it slides
        // along it, and keeps its legs off it too)
        const free = (x: number, z: number) => clearOfBorder(s.map, x, z, reach);
        if (!free(e.pos.x, e.pos.z)) e.pos = insideBorder(s.map, e.pos, reach);
        if (free(e.pos.x + vx * DT, e.pos.z)) e.pos.x += vx * DT;
        if (free(e.pos.x, e.pos.z + vz * DT)) e.pos.z += vz * DT;
        continue;
      }
      // (the height pilot: up a hill slower, down it a little faster)
      const sv = Math.hypot(vx, vz), hill = sv > 0 && s.map.terrain ? slopeFactor(s.map, e.pos, { x: vx / sv, z: vz / sv }) : 1;
      const hit = moveCircle(s.map, e.pos, vx * hill * DT, vz * hill * DT, e.radius, BLOCKS_ENEMY);
      // (a wall ends a flight)
      if (e.flung && (hit.hitX || hit.hitZ)) e.flung = undefined;
      // a boss too wide for the way ahead squeezes through instead of standing still: the maps are built for
      // small monsters, and the path it follows may lead through a gap narrower than its body
      if ((hit.hitX || hit.hitZ) && e.radius > SQUEEZE_RADIUS && isBossBody(s, e) && Math.hypot(e.pos.x - fromX, e.pos.z - fromZ) < Math.hypot(vx, vz) * DT * 0.5) {
        e.pos.x = fromX;
        e.pos.z = fromZ;
        moveCircle(s.map, e.pos, vx * DT, vz * DT, SQUEEZE_RADIUS, BLOCKS_ENEMY);
      }
      // a parked vehicle is solid for a walking monster as for a player: it slides round it (a boss shoves through,
      // the vehicle is pushed out of it, see keepOutOfBosses)
      if (!isBossBody(s, e)) for (const v of parked) e.pos = keptOut(s.map, e.pos, e.radius, BLOCKS_ENEMY, v.pos, VEHICLES[v.kind].radius + e.radius, { x: vx, z: vz }, e.dir);
      const knock = Math.hypot(e.knock.x, e.knock.z);
      if ((hit.hitX || hit.hitZ) && knock >= RARE.blower.slamSpeed && s.tick >= e.slamUntil) {
        e.slamUntil = s.tick + RARE.blower.slamCooldownTicks;
        e.knock = { x: 0, z: 0 };
        damageEnemy(s, e, RARE.blower.slamDamage, 'leafBlower');
      }
    }
  }

  contactDamage(s, players);
  towerContact(s);
}
