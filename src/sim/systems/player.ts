import { ICE, onLake } from '../config/floor-winter';
import { webSlow } from './webs';
import { TOWER_SOLID_RADIUS } from '../config/towers';
import {
  BOOST_FACTOR,
  BOOST_TICKS,
  DASH_DAMAGE,
  DASH_RECHARGE_TICKS,
  DASH_SPEED,
  DASH_TICKS,
  HAZARD_DPS,
  IDLE_EPSILON,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  RESPAWN_INVULN_TICKS,
  REVIVE_TICKS,
  STOMP_DAMAGE,
  STOMP_KNOCKBACK,
  STOMP_RADIUS,
  REGEN_DELAY_TICKS,
} from '../config/balance';
import { JETPACK } from '../config/rare';
import { BLOCKS_AIR, BLOCKS_WALKER, type Blocks, type FloorMap, hasLos, isFree, moveCircle, nearestFree, reachable, Tile, tileAt, slopeFactor } from '../map/tilemap';
import { DT, type HurtSource, type Intent, type Player, type SimState, type Vec2 } from '../types';

export const HIT_EVENT_TICKS = 15;
import { dist, allBosses } from '../util';
import { DIFFICULTY } from '../config/difficulty';
import { comboMult, damageEnemy, solidEdge, wormShare } from './combat';
import { checkTeamWipe, loseLife, sendToRespawn } from './coop';
import { airborne, updateFlight } from './rare';
import { overhead } from './witch';
import { quadOf } from './bounty';
import { countHit } from './stats';
import { CLIMB_TICKS, ladderAt } from '../map/ladders';
import { perchable } from '../map/perch';
import { roofAt } from '../map/heights';
import { carryingCube, coinOpRule, jumpLift, jumpTicks, LOW_GRAVITY_MAPS, pvpDamage, rivals, VERSUS, versusDeath } from './versus';
import { damageVehicle, parkedVehicles, VEHICLES } from './vehicles';
import { clampAimPitch } from './shot-height';

/** a leap off a ramp: so much longer than a jump (and so higher), with a burst of speed this long */
export const RAMP_LEAP = { length: 1.6, boostTicks: 50 };

export function damagePlayer(s: SimState, p: Player, amount: number, source: HurtSource = 'other', attackerId?: number): void {
  if (s.phase !== 'playing' || p.downUntil !== null || amount <= 0 || s.tick < p.invulnUntil) return;
  // the difficulty is about monsters; between players every hit counts the same
  if (!s.versus) amount *= DIFFICULTY[s.difficulty].enemyDamage;
  // coin-op chaos: hits between players count double
  else if (attackerId !== undefined && coinOpRule(s) === 'double') amount *= 2;
  amount *= quadOf(s, attackerId);
  // (for the run log: a hit on a rival, by the weapon in the attacker's hand)
  const attacker = attackerId !== undefined ? s.players.find(x => x.id === attackerId) : undefined;
  if (attacker && attacker !== p) countHit(s, attackerId, attacker.weapons[attacker.selected]?.kind ?? 'other');
  // continuous damage (contact, glitch floor) would report a hit every tick; four times a second is enough
  const report = s.tick - p.lastHitEventAt >= HIT_EVENT_TICKS || amount >= 5;
  if (p.vehicleId !== null) {
    damageVehicle(s, p.vehicleId, amount);
    // (the vehicle takes it, not its driver: a hit on it is seen and heard all the same)
    if (report) {
      p.lastHitEventAt = s.tick;
      s.events.push({ type: 'vehicleHit', vehicleId: p.vehicleId, pos: { ...p.pos }, amount, by: attackerId });
    }
    return;
  }
  p.hp = Math.max(0, p.hp - amount);
  p.lastDamageAt = s.tick;
  s.stats.damageTaken += amount;
  s.stats.damageBy[source] += amount;
  if (report || p.hp <= 0) {
    p.lastHitEventAt = s.tick;
    s.events.push({ type: 'playerHit', playerId: p.id, hp: p.hp, pos: { ...p.pos }, amount, by: attackerId, ...(source === 'glitch' ? { ground: true as const } : {}) });
  }
  if (p.hp > 0) return;
  // (a Disco Ball of theirs bursts as they fall)
  p.disco = null;

  if (s.versus) {
    p.stats.downs++;
    s.events.push({ type: 'playerDown', playerId: p.id });
    versusDeath(s, p, attackerId);
    return;
  }

  s.stats.downs++;
  p.stats.downs++;
  p.combo = 0;
  p.air = 0;
  p.flying = false;
  p.dashTicks = 0;
  p.plantTicks = 0;
  // (downed mid-throw: the flight ends where they fall, and a revive does not pick it up again)
  p.flung = undefined;
  s.events.push({ type: 'playerDown', playerId: p.id });

  const teammateUp = s.players.some(o => o !== p && o.downUntil === null);
  if (teammateUp) {
    // a teammate can still help: wait for a revive before it costs a credit
    p.reviveUntil = s.tick + REVIVE_TICKS;
    p.reviveProgress = 0;
    p.downUntil = Number.MAX_SAFE_INTEGER;
    s.events.push({ type: 'playerDowned', playerId: p.id });
    return;
  }
  if (s.players.length > 1) {
    p.downUntil = Number.MAX_SAFE_INTEGER;
    p.reviveUntil = s.tick;
    checkTeamWipe(s);
    return;
  }
  if (loseLife(s, p)) sendToRespawn(s, p);
}

export function maxDashCharges(p: Player): number {
  return 1 + p.perks.dash;
}

/** a stomp right after the last one hurts less, then less again; a moment on the ground and it is back to full */
const STOMP_CHAIN = [1, 0.6, 0.4];
const STOMP_CHAIN_PAUSE_TICKS = 30;

function stomp(s: SimState, p: Player): void {
  const inRow = p.lastStompAt !== undefined && s.tick - p.lastStompAt <= jumpTicks(s) + STOMP_CHAIN_PAUSE_TICKS;
  p.stompChain = inRow ? (p.stompChain ?? 0) + 1 : 0;
  p.lastStompAt = s.tick;
  const radius = STOMP_RADIUS + 0.5 * p.perks.stomp;
  const damage = (STOMP_DAMAGE + 10 * p.perks.stomp) * STOMP_CHAIN[Math.min(p.stompChain, STOMP_CHAIN.length - 1)];
  s.events.push({ type: 'stomp', pos: { ...p.pos }, radius });
  const under = s.enemies.filter(e => e.hp > 0 && !overhead(s, e) && dist(p.pos, e.pos) <= radius + e.radius);
  const part = wormShare(under);
  for (const e of under) {
    const d = dist(p.pos, e.pos);
    damageEnemy(s, e, damage * part(e), 'stomp', p.id);
    const k = STOMP_KNOCKBACK / Math.max(d, 0.2);
    e.knock.x += (e.pos.x - p.pos.x) * k;
    e.knock.z += (e.pos.z - p.pos.z) * k;
  }  // versus: a stomp lands on rivals too
  for (const r of rivals(s, p.id)) {
    if (!airborne(r) && dist(p.pos, r.pos) <= radius + PLAYER_RADIUS) damagePlayer(s, r, pvpDamage(damage), 'other', p.id);
  }
}

/**
 * The Mega Block is solid: a player walking (or dashing) into it is pushed back to its edge, where its
 * contact damage still bites. Without this you could stand inside it.
 */
function pushOutOfBosses(s: SimState, p: Player): void {
  for (const e of s.enemies) {
    // the big boss bodies (Mega Block, the Kraken, King Rex) are solid
    // (not the helicopter flying high, nor the witch up on her broom: they are over everyone's heads)
    if ((e.kind !== 'megaBlock' && e.kind !== 'kraken' && !allBosses(s).some(b => b.enemyId === e.id)) || e.hp <= 0 || overhead(s, e)) continue;
    const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z;
    const d = Math.hypot(dx, dz);
    const edge = solidEdge(s, e);
    if (d >= edge) continue;
    // dead centre: push toward the player's facing so they come out somewhere
    const nx = d > 0.01 ? dx / d : -p.facing.x, nz = d > 0.01 ? dz / d : -p.facing.z;
    // (out to its edge that way; where a wall is there, round its edge to the nearest side that is free: never
    // into the wall, from where nobody could get out again)
    // (and only to a spot the player could walk to from where they are: not through a thin wall into a closed room)
    const toward = Math.atan2(nz, nx);
    let moved = false;
    for (let k = 0; k <= 24 && !moved; k++) {
      const a = toward + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12);
      const out = { x: e.pos.x + Math.cos(a) * edge, z: e.pos.z + Math.sin(a) * edge };
      if (!isFree(s.map, out, PLAYER_RADIUS, BLOCKS_WALKER) || !hasLos(s.map, p.pos, out)) continue;
      p.pos = out;
      moved = true;
    }
    if (!moved) p.pos = nearestFree(s.map, p.pos, PLAYER_RADIUS, BLOCKS_WALKER);
  }
}

/** towers are solid: walking players are kept at arm's length (close enough to build, repair and upgrade) */
function pushOutOfTowers(s: SimState, p: Player, move: Vec2 | null): void {
  if (p.flying) return;
  for (const t of s.towers) keepOut(s, p, t.pos, TOWER_SOLID_RADIUS + PLAYER_RADIUS, move);
}

/** a vehicle nobody sits in is solid too: nobody walks through a parked kart (one in the air, off a ramp, is over
 *  everyone's head; a driven one is the driver's business, see the ramming in vehicles.ts) */
function pushOutOfVehicles(s: SimState, p: Player, move: Vec2 | null): void {
  if (p.flying || p.vehicleId !== null) return;
  for (const v of parkedVehicles(s)) keepOut(s, p, v.pos, VEHICLES[v.kind].radius + PLAYER_RADIUS, move);
}

/** keeps a walking player outside the circle of `edge` round `centre`, sliding round it the way they were heading */
function keepOut(s: SimState, p: Player, centre: Vec2, edge: number, move: Vec2 | null): void {
  p.pos = keptOut(s.map, p.pos, PLAYER_RADIUS, BLOCKS_WALKER, centre, edge, move, p.facing);
}

/**
 * Where something of `radius` walking at `pos` ends up kept outside the circle of `edge` round `centre` (a tower, a
 * parked vehicle): where it is, outside; else back on the edge, slid round it the way it was heading (`move`), or
 * to the side that is open (a wall may be on the other); straight at it with no heading, away from `facing`.
 * Used for players and monsters alike.
 */
export function keptOut(map: FloorMap, pos: Vec2, radius: number, blocks: Blocks, centre: Vec2, edge: number, move: Vec2 | null, facing: Vec2): Vec2 {
  const dx = pos.x - centre.x, dz = pos.z - centre.z;
  const d = Math.hypot(dx, dz);
  if (d >= edge) return pos;
  const nx = d > 0.01 ? dx / d : -facing.x, nz = d > 0.01 ? dz / d : -facing.z;
  // slide round it instead of stopping dead: the part of the step that went in turns into a step along its
  // side, the way the walker was heading; straight at it, the side that is open (a wall may be on the other)
  const tx = -nz, tz = nx;
  const along = move ? move.x * tx + move.z * tz : 0;
  const slide = Math.min(edge - d, 0.15);
  // always back on the edge: close enough to build, repair and upgrade a tower from there
  const at = (side: number, step: number) => {
    const ox = nx * edge + tx * side * step, oz = nz * edge + tz * side * step;
    const ol = Math.hypot(ox, oz);
    return { x: centre.x + (ox / ol) * edge, z: centre.z + (oz / ol) * edge };
  };
  // look a good way round before choosing: a side that is open for a step but walled in after does not count
  const open = (side: number) => isFree(map, at(side, 0.6), radius, blocks);
  const want = Math.abs(along) > 0.05 ? Math.sign(along) : 1;
  const side = open(want) || !open(-want) ? want : -want;
  const out = at(side, slide);
  return isFree(map, out, radius, blocks) ? out : nearestFree(map, out, radius, blocks);
}

/** Walking into the wall at a ladder starts the climb up it. */
function startClimb(s: SimState, p: Player, dir: Vec2): boolean {
  const ladder = ladderAt(s.map, p.pos.x, p.pos.z);
  if (!ladder) return false;
  const tx = ladder.top.x - p.pos.x, tz = ladder.top.z - p.pos.z;
  const d = Math.hypot(tx, tz) || 1;
  if ((dir.x * tx + dir.z * tz) / d < 0.6) return false;
  p.climb = { ticks: CLIMB_TICKS, top: { ...ladder.top } };
  // step onto the ladder, against the wall
  p.pos = { x: ladder.tx + 0.5 + (tx / d) * 0.25, z: ladder.tz + 0.5 + (tz / d) * 0.25 };
  return true;
}

/** on the ice of Winter Wonderland's frozen lake, on foot, on the ground */
const onIce = (s: SimState, p: Player): boolean => s.map.id === 'winter' && p.vehicleId === null && !p.flying && !p.perched && onLake(p.pos.x, p.pos.z);

/**
 * Low gravity: a player in mid-jump who runs into a block they can stand on (not the wall round the map) and whose
 * feet are higher than its top lands on it, a step in from its edge, and walks on along it (see perched).
 */
export function jumpOnto(s: SimState, p: Player, dir: Vec2): boolean {
  // (straight ahead, or, coming at a face at a slant, along the axis toward it: a diagonal runs along a face, the
  // probe ahead would miss it)
  const tries: Vec2[] = [dir];
  if (Math.abs(dir.x) > 0.3) tries.push({ x: Math.sign(dir.x), z: 0 });
  if (Math.abs(dir.z) > 0.3) tries.push({ x: 0, z: Math.sign(dir.z) });
  for (const d of tries) {
    const edge = { x: p.pos.x + d.x * (PLAYER_RADIUS + 0.12), z: p.pos.z + d.z * (PLAYER_RADIUS + 0.12) };
    if (tileAt(s.map, edge.x, edge.z) !== Tile.Wall || !perchable(s.map, edge.x, edge.z)) continue;
    if (jumpLift(s, p) < roofAt(s.map, edge.x, edge.z)) continue;
    const on = { x: p.pos.x + d.x * (PLAYER_RADIUS + 0.45), z: p.pos.z + d.z * (PLAYER_RADIUS + 0.45) };
    if (tileAt(s.map, on.x, on.z) !== Tile.Wall || !perchable(s.map, on.x, on.z) || roofAt(s.map, on.x, on.z) > jumpLift(s, p)) continue;
    p.pos = on;
    p.perched = true;
    p.air = 0;
    delete p.leap;
    return true;
  }
  return false;
}

/** a throw (see Player.flung): each tick it covers `ease` of what is left, but at least `min` tiles a second; the
 *  Rhino's nine tiles take a little over half a second. Then the player lies on the floor `lieTicks` (not for a
 *  short shove: a small rammer's) before they are up again */
export const FLING = { ease: 0.1, min: 3.5, lieTicks: 45, lieFrom: 3 };

/** versus: how fast a slowed player still runs (a rival's Slush Machine, a hotdog puddle; see Player.slowUntil) */
export const SLOWED = 0.55;

/** versus: holds a rival in a bubble at `pos` until `popAt`, no longer than `ticks` (not one in a vehicle or in the air) */
export function holdInBubble(s: SimState, r: Player, popAt: number, ticks: number): void {
  if (r.vehicleId !== null || r.flying || r.perched || s.tick < r.invulnUntil) return;
  r.stuckUntil = Math.max(r.stuckUntil ?? 0, Math.min(popAt, s.tick + ticks));
  r.flung = undefined;
  r.dashTicks = 0;
}

/** knocks a player over: thrown `dist` tiles along `dir`, then flat on the floor a moment (a Rhino's charge, a
 *  vehicle that runs them down). Not one in a vehicle (the vehicle takes the hit), up on a wall, or already down. */
export function knockDown(s: SimState, p: Player, dir: Vec2, dist: number, by?: number): void {
  if (p.vehicleId !== null || p.perched || p.climb || p.downUntil !== null) return;
  const d = Math.hypot(dir.x, dir.z) || 1;
  p.flung = { dir: { x: dir.x / d, z: dir.z / d }, left: dist, lie: dist >= FLING.lieFrom ? FLING.lieTicks : 0 };
  p.dashTicks = 0;
  p.plantTicks = 0;
  s.events.push({ type: 'playerFlung', playerId: p.id, dir: { ...p.flung.dir }, dist, ...(by !== undefined ? { by } : {}) });
}

function updateOne(s: SimState, p: Player, it: Intent): void {
  if (p.downUntil !== null) {
    if (s.tick < p.downUntil) return;
    p.downUntil = null;
    p.flung = undefined;
    p.hp = p.maxHp;
    p.pos = { ...p.safePoint };
    p.perched = false;
    p.climb = null;
    p.descent = 0;
    p.invulnUntil = s.tick + RESPAWN_INVULN_TICKS;
    s.events.push({ type: 'playerRespawn', playerId: p.id });
  }

  if (p.perks.regen > 0) p.hp = Math.min(p.maxHp, p.hp + p.perks.regen * DT);
  const easyRegen = DIFFICULTY[s.difficulty].regen;
  // (half as fast while a boss is after the team: a boss fight is not won by waiting behind a pillar)
  if (easyRegen > 0 && p.downUntil === null && s.tick - p.lastDamageAt >= REGEN_DELAY_TICKS) p.hp = Math.min(p.maxHp, p.hp + easyRegen * (s.boss && s.boss.waiting === undefined ? 0.5 : 1) * DT);

  if (p.combo > 0 && s.tick >= p.comboUntil) {
    if (comboMult(p) > 1) s.events.push({ type: 'comboLost', playerId: p.id });
    p.combo = 0;
  }

  if (it.select === -1) {
    if (p.rare && !p.rareSelected) {
      p.rareSelected = true;
      s.events.push({ type: 'weaponSelected', playerId: p.id, slot: -1 });
    } else if (!p.rare && p.weapons.length > 1) {
      // (no rare weapon to pick: the key goes on to the next weapon)
      p.selected = (p.selected + 1) % p.weapons.length;
      s.events.push({ type: 'weaponSelected', playerId: p.id, slot: p.selected });
    }
  } else if (it.select !== null && it.select >= 0 && it.select < p.weapons.length && (it.select !== p.selected || p.rareSelected)) {
    p.selected = it.select;
    p.rareSelected = false;
    s.events.push({ type: 'weaponSelected', playerId: p.id, slot: p.selected });
  }

  if (p.dashCharges < maxDashCharges(p)) {
    p.dashRecharge--;
    if (p.dashRecharge <= 0) {
      p.dashCharges++;
      p.dashRecharge = p.dashCharges < maxDashCharges(p) ? DASH_RECHARGE_TICKS : 0;
    }
  }

  const before = { ...p.pos };
  // (held in a rival's bubble: no step, no dash, no jump, no take-off until it pops)
  const held = s.tick < (p.stuckUntil ?? 0) && p.vehicleId === null;
  const len = held ? 0 : Math.hypot(it.move.x, it.move.z);
  const moveDir = len > 0 ? { x: it.move.x / len, z: it.move.z / len } : null;
  if (moveDir) p.facing = moveDir;

  const flying = updateFlight(s, p, it.fly && !held);
  // (a throw ends when one is no longer on the floor on foot: in a vehicle, on a ladder, on a wall, flying)
  if (p.flung && (p.vehicleId !== null || p.climb || p.perched || flying)) p.flung = undefined;
  const turbo = coinOpRule(s) === 'turbo' ? VERSUS.turbo : 1;

  // (off the ice the slide is over, however one left it)
  if (!onIce(s, p)) delete p.glide;
  // vehicles move their driver (see vehicles.ts)
  if (p.climb) {
    // up the ladder, hand over hand; at the top you stand on the wall
    p.flying = false;
    if (--p.climb.ticks <= 0) {
      p.pos = { ...p.climb.top };
      p.perched = true;
      p.climb = null;
    }
  } else if (p.vehicleId === null && !flying && !p.perched && moveDir && p.dashTicks === 0 && p.air === 0 && startClimb(s, p, moveDir)) {
    // just took hold of a ladder
  } else if (flying && moveDir) {
    const speed = PLAYER_SPEED * JETPACK.speedFactor * (1 + 0.12 * p.perks.speed) * turbo * Math.min(len, 1);
    if (s.map.solids) {
      // (in the Town the houses are too high to fly over: the flight stops at their fronts, and the barriers and
      // fences are the end of the map in the air as on the ground)
      moveCircle(s.map, p.pos, moveDir.x * speed * DT, moveDir.z * speed * DT, PLAYER_RADIUS, BLOCKS_AIR);
    } else {
      // over everything, but never past the outer wall of the map
      p.pos.x = Math.min(s.map.w - 1 - PLAYER_RADIUS, Math.max(1 + PLAYER_RADIUS, p.pos.x + moveDir.x * speed * DT));
      p.pos.z = Math.min(s.map.h - 1 - PLAYER_RADIUS, Math.max(1 + PLAYER_RADIUS, p.pos.z + moveDir.z * speed * DT));
    }
  } else if (p.perched && p.vehicleId === null && !flying) {
    // on top of a wall: walk along it; step off the edge and you drop to the floor
    if (moveDir) {
      const speed = PLAYER_SPEED * (1 + 0.12 * p.perks.speed) * turbo * Math.min(len, 1);
      p.pos.x = Math.min(s.map.w - 1 - PLAYER_RADIUS, Math.max(1 + PLAYER_RADIUS, p.pos.x + moveDir.x * speed * DT));
      p.pos.z = Math.min(s.map.h - 1 - PLAYER_RADIUS, Math.max(1 + PLAYER_RADIUS, p.pos.z + moveDir.z * speed * DT));
    }
    if (!perchable(s.map, p.pos.x, p.pos.z)) {
      p.perched = false;
      if (!isFree(s.map, p.pos, PLAYER_RADIUS, BLOCKS_WALKER)) p.pos = nearestFree(s.map, p.pos, PLAYER_RADIUS, BLOCKS_WALKER);
    }
  } else if (p.vehicleId === null && !flying) {
    if (it.dash && !held && p.dashCharges > 0 && p.dashTicks === 0 && p.air === 0) {
      p.dashCharges--;
      if (p.dashRecharge <= 0) p.dashRecharge = DASH_RECHARGE_TICKS;
      p.dashTicks = DASH_TICKS;
      p.dashDir = { ...p.facing };
      p.dashHits = [];
      p.invulnUntil = Math.max(p.invulnUntil, s.tick + DASH_TICKS);
      s.events.push({ type: 'dash', playerId: p.id });
    }

    if (p.flung) {
      // thrown: fast at first, slowing as it goes (a share of what is left each tick, never too slow); a wall ends
      // the flight; then they lie there a moment before they are up again
      const f = p.flung;
      if (f.left > 0) {
        const step = Math.min(f.left, Math.max(FLING.min * DT, f.left * FLING.ease));
        const hit = moveCircle(s.map, p.pos, f.dir.x * step, f.dir.z * step, PLAYER_RADIUS, BLOCKS_WALKER);
        f.left -= step;
        if (hit.hitX || hit.hitZ || f.left <= 0.01) f.left = 0;
      } else if (--f.lie <= 0) p.flung = undefined;
    } else if (p.dashTicks > 0) {
      p.dashTicks--;
      moveCircle(s.map, p.pos, p.dashDir.x * DASH_SPEED * DT, p.dashDir.z * DASH_SPEED * DT, PLAYER_RADIUS, BLOCKS_WALKER);
      for (const e of s.enemies) {
        if (e.hp <= 0 || overhead(s, e) || p.dashHits.includes(e.id)) continue;
        if (dist(p.pos, e.pos) > e.radius + PLAYER_RADIUS + 0.3) continue;
        p.dashHits.push(e.id);
        damageEnemy(s, e, DASH_DAMAGE, 'dash', p.id);
      }
    } else if (onIce(s, p)) {
      // on the frozen lake: smooth as a mirror; the feet get only a little grip, so one slides on the way one was
      // going, turns slowly and comes to a stop only slowly
      const boost = s.tick < p.boostUntil ? BOOST_FACTOR : 1;
      const carry = carryingCube(s, p) ? VERSUS.carrySpeed : 1;
      const want = moveDir ? PLAYER_SPEED * (1 + 0.12 * p.perks.speed) * boost * carry * turbo * webSlow(s, p) * (s.tick < (p.slowUntil ?? 0) ? SLOWED : 1) * Math.min(len, 1) : 0;
      const ml = moveDir ? Math.hypot(moveDir.x, moveDir.z) || 1 : 1;
      const g = (p.glide ??= { x: 0, z: 0 });
      if (moveDir) {
        g.x += ((moveDir.x / ml) * want - g.x) * ICE.grip;
        g.z += ((moveDir.z / ml) * want - g.z) * ICE.grip;
      } else {
        g.x *= ICE.glide;
        g.z *= ICE.glide;
      }
      const before = { ...p.pos };
      moveCircle(s.map, p.pos, g.x * DT, g.z * DT, PLAYER_RADIUS, p.air > 0 ? BLOCKS_AIR : BLOCKS_WALKER);
      // (against the bank's trees or a wall the slide stops that way)
      if (Math.abs(p.pos.x - before.x) < Math.abs(g.x * DT) * 0.5) g.x = 0;
      if (Math.abs(p.pos.z - before.z) < Math.abs(g.z * DT) * 0.5) g.z = 0;
    } else if (moveDir) {
      const boost = s.tick < p.boostUntil ? BOOST_FACTOR : 1;
      const carry = carryingCube(s, p) ? VERSUS.carrySpeed : 1;
      const speed = PLAYER_SPEED * (1 + 0.12 * p.perks.speed) * boost * carry * turbo * webSlow(s, p) * (s.tick < (p.slowUntil ?? 0) ? SLOWED : 1) * Math.min(len, 1);
      // in the air you clear barriers (low walls), only real walls stop you
      // (the height pilot: up a hill slower, down it a little faster; in the air it makes no difference)
      const ml = Math.hypot(moveDir.x, moveDir.z), hill = p.air > 0 || ml === 0 ? 1 : slopeFactor(s.map, p.pos, { x: moveDir.x / ml, z: moveDir.z / ml });
      moveCircle(s.map, p.pos, moveDir.x * speed * hill * DT, moveDir.z * speed * hill * DT, PLAYER_RADIUS, p.air > 0 ? BLOCKS_AIR : BLOCKS_WALKER);
      // (in low gravity a jump takes you up onto a block whose top it is higher than: you land on it)
      if (p.air > 0 && ml > 0 && LOW_GRAVITY_MAPS.has(s.map.id)) jumpOnto(s, p, { x: moveDir.x / ml, z: moveDir.z / ml });
    }

    pushOutOfBosses(s, p);
    pushOutOfTowers(s, p, p.dashTicks > 0 ? p.dashDir : moveDir ?? null);
    pushOutOfVehicles(s, p, p.dashTicks > 0 ? p.dashDir : moveDir ?? null);

    // up a ramp at a barrier: off it one leaps, a long way and with a burst of speed, over the barrier as a kart
    // flies over it, walking as well as running (one who lands on top of it is set down on the far side, the way
    // they were going: see below)
    const hop = !!moveDir && Math.min(len, 1) >= 0.15 && p.vehicleId === null && tileAt(s.map, p.pos.x, p.pos.z) === Tile.Ramp && tileAt(s.map, p.pos.x + moveDir.x * 0.9, p.pos.z + moveDir.z * 0.9) === Tile.LowWall;
    // (not one who has just landed up on a block: see jumpOnto)
    if ((it.jump || hop) && !held && p.air === 0 && !p.perched && p.dashTicks === 0 && !p.flying && s.run.stage !== 'maze') {
      p.air = jumpTicks(s);
      if (hop && !it.jump) {
        p.air = p.leap = Math.round(jumpTicks(s) * RAMP_LEAP.length);
        p.boostUntil = Math.max(p.boostUntil, s.tick + RAMP_LEAP.boostTicks);
      } else delete p.leap;
      s.events.push({ type: 'jump', playerId: p.id });
    } else if (p.air > 0) {
      p.air--;
      if (p.air === 0) {
        delete p.leap;
        // landed on top of a barrier: step off it, on the far side if one was going that way
        if (!isFree(s.map, p.pos, PLAYER_RADIUS, BLOCKS_WALKER)) {
          const ml = moveDir ? Math.hypot(moveDir.x, moveDir.z) : 0;
          let ahead: Vec2 | null = null;
          // (only onto the map: never on past a wall behind the barrier, as behind the battlements of the Serpent
          // Wall, into the land outside it that nobody can get back from)
          for (let k = 0.25; ml > 0 && k <= 2 && !ahead; k += 0.25) {
            const q = { x: p.pos.x + (moveDir!.x / ml) * k, z: p.pos.z + (moveDir!.z / ml) * k };
            if (isFree(s.map, q, PLAYER_RADIUS, BLOCKS_WALKER) && onTheMap(s.map, q) && hasLos(s.map, p.pos, q)) ahead = q;
          }
          p.pos = ahead ?? nearestOnMap(s.map, p.pos);
        }
        stomp(s, p);
      }
    }

    if (p.air === 0) {
      const tile = tileAt(s.map, p.pos.x, p.pos.z);
      if (tile === Tile.Hazard) damagePlayer(s, p, HAZARD_DPS * DT, 'glitch');
      if (tile === Tile.Boost) {
        if (s.tick >= p.boostUntil) s.events.push({ type: 'boost', playerId: p.id });
        p.boostUntil = s.tick + BOOST_TICKS;
      }
    }
  }

  if (it.aim) {
    p.aimPoint = { ...it.aim };
    // (the tilt of a first-person view comes with the aim, and goes with an aim from above)
    if (it.pitch !== null && Number.isFinite(it.pitch)) p.aimPitch = clampAimPitch(it.pitch);
    else delete p.aimPitch;
  }
  const ax = p.aimPoint.x - p.pos.x, az = p.aimPoint.z - p.pos.z;
  const al = Math.hypot(ax, az);
  if (al > 0.05) p.aim = { x: ax / al, z: az / al };

  const moved = dist(before, p.pos);
  s.stats.distance += moved;
  if (moved < IDLE_EPSILON && p.downUntil === null) s.stats.idleTicks++;
}

export function updatePlayers(s: SimState, intents: Map<number, Intent>): void {
  for (const p of s.players) {
    const it = intents.get(p.id);
    if (it) updateOne(s, p, it);
  }
  separatePlayers(s);
}

/** how much of their overlap two players standing in one another give way each tick (each of them half) */
const GIVE_WAY = 0.35;

/**
 * Players do not stand in one another: two that overlap are pushed apart a little each tick, never into a wall
 * (seen in first person, someone standing inside you looks broken; in a zone everyone heads for the same spot).
 */
function separatePlayers(s: SimState): void {
  const standing = s.players.filter(p => p.downUntil === null && p.vehicleId === null && !p.out);
  const apart = PLAYER_RADIUS * 2;
  for (let i = 0; i < standing.length; i++) {
    for (let j = i + 1; j < standing.length; j++) {
      const a = standing[i], b = standing[j];
      let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d >= apart) continue;
      // (right on top of each other: apart in a direction their ids pick, the same on every machine)
      if (d < 1e-4) {
        const angle = (a.id * 2.399 + b.id * 1.618) % (Math.PI * 2);
        dx = Math.cos(angle);
        dz = Math.sin(angle);
      } else {
        dx /= d;
        dz /= d;
      }
      const push = ((apart - d) * GIVE_WAY) / 2;
      moveCircle(s.map, a.pos, -dx * push, -dz * push, PLAYER_RADIUS, BLOCKS_WALKER);
      moveCircle(s.map, b.pos, dx * push, dz * push, PLAYER_RADIUS, BLOCKS_WALKER);
    }
  }
}

/** where one can get on foot from the spawn, over barriers too (a jump clears them): the map, not the land beyond its walls */
const onMaps = new WeakMap<FloorMap, Uint8Array>();
function onTheMap(m: FloorMap, q: Vec2): boolean {
  let mask = onMaps.get(m);
  if (!mask) onMaps.set(m, (mask = reachable(m, m.spawn, BLOCKS_AIR)));
  const tx = Math.floor(q.x), tz = Math.floor(q.z);
  return tx >= 0 && tz >= 0 && tx < m.w && tz < m.h && mask[tz * m.w + tx] === 1;
}

/** the nearest free spot on the map (see onTheMap) in sight of `pos` (never through a wall), searched ring by ring; the plain nearest free spot if none is close */
function nearestOnMap(m: FloorMap, pos: Vec2): Vec2 {
  for (let ring = 0.5; ring <= 6; ring += 0.5) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const c = { x: pos.x + Math.cos(a) * ring, z: pos.z + Math.sin(a) * ring };
      if (isFree(m, c, PLAYER_RADIUS, BLOCKS_WALKER) && onTheMap(m, c) && hasLos(m, pos, c)) return c;
    }
  }
  return nearestFree(m, pos, PLAYER_RADIUS, BLOCKS_WALKER);
}
