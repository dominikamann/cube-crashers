import { spotClear } from './ground';
import { carryingCube, jumpLift, jumpTicks, pvpDamage, rivals } from './versus';
import { perchable } from '../map/perch';
import { roofAt } from '../map/heights';
import { fightSpots } from '../map/fight-spots';
import { PLAYER_RADIUS } from '../config/balance';
import { JETPACK, jetTank, RARE } from '../config/rare';
import { BLOCKS_AIR, BLOCKS_WALKER, hasLos, isFree, moveCircle, Tile, tileAt, reachable } from '../map/tilemap';
import { DT, type Enemy, type Player, type Projectile, type SimState, type Vec2 } from '../types';
import { dist, targets } from '../util';
import { damageEnemy, damageMany, explode, wormShare } from './combat';
import { fireMissile, updateLocks } from './missile';
import { damagePlayer, holdInBubble } from './player';

/** In the air from a jump or on a jetpack: no contact, glitch or ground blast damage. */
export function airborne(p: Player): boolean {
  return p.air > 0 || p.flying || (p.descent ?? 0) > 0;
}

/** how high a jump has to be before monsters cannot reach you: the lower part, taking off and landing, is not safe */
const SAFE_HEIGHT = 0.5;

/** Out of the monsters' reach: flying, or high in a jump (not while taking off or about to land). */
export function aloft(s: SimState, p: Player): boolean {
  if (p.flying) return true;
  // sinking down from a flight: out of reach for the upper half of the way
  // (as long as one is still up high: below about three quarters of cruising height the monsters reach one again;
  // from high up the way down is quicker, so this is no long shield)
  if ((p.descent ?? 0) > 0) return flightHeight(s, p) > JETPACK.cruise * 0.75;
  if (p.air <= 0) return false;
  // (a leap off a ramp is longer than a jump: reckoned over its own length, as jumpLift draws it)
  return Math.sin(Math.PI * (1 - Math.min(1, p.air / (p.leap ?? jumpTicks(s))))) > SAFE_HEIGHT;
}

function inCone(from: Vec2, aim: Vec2, target: Vec2, range: number, halfConeDeg: number): boolean {
  const dx = target.x - from.x, dz = target.z - from.z;
  const d = Math.hypot(dx, dz);
  if (d > range) return false;
  if (d < 0.6) return true;
  return (dx * aim.x + dz * aim.z) / d >= Math.cos((halfConeDeg * Math.PI) / 180);
}

function placeJetpack(s: SimState, spots: Vec2[]): void {
  const free = spots.filter(sp => spotClear(s, sp));
  if (free.length === 0) return;
  s.jetpacks.push({ id: s.nextId++, pos: { ...s.rng.pick(free) } });
}

export function placeStartJetpack(s: SimState): void {
  placeJetpack(s, fightSpots(s).crates);
  s.nextJetpackAt = s.tick + JETPACK.respawnTicks;
}

export function updateJetpacks(s: SimState): void {
  if (s.tick >= s.nextJetpackAt) {
    s.nextJetpackAt = s.tick + JETPACK.respawnTicks;
    // (in the Town too: one flies along its streets there, not over its houses, see player.ts)
    if (s.jetpacks.length === 0) placeJetpack(s, fightSpots(s).power);
  }
  // from a kart or a unicorn too: you ride over it and have it on your back when you get out
  const alive = s.players.filter(p => p.downUntil === null);
  s.jetpacks = s.jetpacks.filter(j => {
    const p = alive.find(x => dist(x.pos, j.pos) <= JETPACK.pickupRadius);
    if (!p) return true;
    // (one more on top of the one on their back: a bigger tank, for as long as they keep the jetpack)
    p.jetExtra = p.jetpack ? (p.jetExtra ?? 0) + 1 : 0;
    p.jetpack = true;
    p.jetFuel = jetTank(p.jetExtra);
    s.events.push({ type: 'jetpackPicked', playerId: p.id });
    return false;
  });
}

/** Rare weapon timers and the gum bubbles they leave behind. */
export function updateRare(s: SimState): void {
  updateLocks(s);
  for (const p of s.players) {
    if (!p.rare) continue;
    if (p.rare.cooldown > 0) p.rare.cooldown--;
    if (s.tick < p.rare.until) continue;
    p.rare = null;
    p.rareSelected = false;
    s.events.push({ type: 'rareExpired', playerId: p.id });
  }
  s.bubbles = s.bubbles.filter(b => {
    if (s.tick < b.popAt) return true;
    s.events.push({ type: 'bubblePop', pos: { ...b.pos } });
    explode(s, b.pos, RARE.bubble.radius, { enemy: RARE.bubble.damage }, 'bubblegumBazooka', b.ownerId >= 0 ? b.ownerId : undefined);
    return false;
  });
}

export function makeBubble(s: SimState, pos: Vec2, ownerId: number): void {
  const popAt = s.tick + RARE.bubble.stuckTicks;
  s.bubbles.push({ id: s.nextId++, pos: { ...pos }, ownerId, popAt });
  for (const e of targets(s)) if (dist(e.pos, pos) <= RARE.bubble.radius + e.radius) e.stuckUntil = popAt;
  // versus: a rival in it is held too, for a shorter while
  if (ownerId >= 0) for (const r of rivals(s, ownerId)) if (dist(r.pos, pos) <= RARE.bubble.radius + PLAYER_RADIUS) holdInBubble(s, r, popAt, RARE.bubble.rivalStuckTicks);
}

/** Fires the selected rare weapon. Returns true when something happened (for the event). */
export function fireRare(s: SimState, p: Player): boolean {
  const r = p.rare!;
  if (r.cooldown > 0) return false;
  switch (r.kind) {
    case 'slushMachine': {
      const c = RARE.slush;
      r.cooldown = c.everyTicks;
      const cone = targets(s).filter(e => inCone(p.pos, p.aim, e.pos, c.range + e.radius, c.halfConeDeg) && hasLos(s.map, p.pos, e.pos));
      const part = wormShare(cone);
      for (const e of cone) {
        e.slowUntil = Math.max(e.slowUntil, s.tick + 30);
        e.chill += c.chill;
        if (e.chill >= c.freezeAt) {
          e.chill = 0;
          e.frozenUntil = s.tick + c.frozenTicks;
        }
        damageEnemy(s, e, c.damage * part(e), r.kind, p.id);
      }
      // a rival in the stream is chilled too: slowed down for as long as it keeps hitting them, and hurt
      for (const o of rivals(s, p.id)) {
        if (!inCone(p.pos, p.aim, o.pos, c.range + PLAYER_RADIUS, c.halfConeDeg) || !hasLos(s.map, p.pos, o.pos) || s.tick < o.invulnUntil) continue;
        o.slowUntil = s.tick + c.rivalSlowTicks;
        damagePlayer(s, o, pvpDamage(c.damage), 'shot', p.id);
      }
      return true;
    }
    case 'bubblegumBazooka': {
      const c = RARE.bubble;
      r.cooldown = c.cooldownTicks;
      s.projectiles.push({
        id: s.nextId++,
        kind: r.kind,
        behavior: 'bolt',
        pos: { ...p.pos },
        vel: { x: p.aim.x * c.speed, z: p.aim.z * c.speed },
        damage: 0,
        pierce: 0,
        until: s.tick + Math.ceil((c.range / c.speed) * 60),
        hitIds: [],
        ownerId: p.id,
      });
      return true;
    }
    case 'leafBlower': {
      const c = RARE.blower;
      for (const e of targets(s)) {
        if (!inCone(p.pos, p.aim, e.pos, c.range + e.radius, c.halfConeDeg) || !hasLos(s.map, p.pos, e.pos)) continue;
        e.knock.x += p.aim.x * c.push;
        e.knock.z += p.aim.z * c.push;
        const k = Math.hypot(e.knock.x, e.knock.z);
        if (k > c.maxKnock) {
          e.knock.x *= c.maxKnock / k;
          e.knock.z *= c.maxKnock / k;
        }
      }
      // a rival in the stream is blown away (not one in a vehicle, up on a wall or flying)
      for (const o of rivals(s, p.id)) {
        if (o.vehicleId !== null || o.perched || o.flying || !inCone(p.pos, p.aim, o.pos, c.range + PLAYER_RADIUS, c.halfConeDeg) || !hasLos(s.map, p.pos, o.pos)) continue;
        moveCircle(s.map, o.pos, p.aim.x * c.rivalPush * DT, p.aim.z * c.rivalPush * DT, PLAYER_RADIUS, o.air > 0 ? BLOCKS_AIR : BLOCKS_WALKER);
      }
      for (const coin of s.coins) {
        if (!inCone(p.pos, p.aim, coin.pos, c.range, c.halfConeDeg)) continue;
        const d = dist(coin.pos, p.pos) || 1;
        coin.pos.x += ((p.pos.x - coin.pos.x) / d) * Math.min(d, c.coinPull * DT);
        coin.pos.z += ((p.pos.z - coin.pos.z) / d) * Math.min(d, c.coinPull * DT);
      }
      return true;
    }
    case 'thunderHammer': {
      // thrown: it flies out spinning and comes back (see hammerFlight); in the hand again it can be thrown again
      const c = RARE.hammer;
      r.cooldown = Number.MAX_SAFE_INTEGER;
      s.projectiles.push({
        id: s.nextId++,
        kind: r.kind,
        behavior: 'boomerang',
        // (thrown from up on a roof, the roof under one's feet is no wall in its way: see offRoof in combat.ts)
        leftRoof: !p.perched,
        pos: { ...p.pos },
        vel: { x: p.aim.x * c.speed, z: p.aim.z * c.speed },
        damage: 0,
        pierce: 0,
        until: s.tick + 600,
        hitIds: [],
        ownerId: p.id,
        travelled: 0,
        range: c.range,
        // (what was aimed at: the monster or rival nearest the crosshair, which it follows; see hammerFlight)
        ...lockOn(s, p),
      });
      return true;
    }
    case 'missileLauncher':
      return fireMissile(s, p);
    case 'pizzaCutter': {
      const c = RARE.pizza;
      r.cooldown = c.cooldownTicks;
      s.projectiles.push({
        id: s.nextId++,
        kind: r.kind,
        behavior: 'saw',
        leftRoof: !p.perched,
        pos: { ...p.pos },
        vel: { x: p.aim.x * c.speed, z: p.aim.z * c.speed },
        damage: c.damage,
        pierce: Infinity,
        until: s.tick + c.lifeTicks,
        hitIds: [],
        ownerId: p.id,
        launchedAt: s.tick,
        bounces: c.bounces,
      });
      return true;
    }
  }
}

/**
 * How high someone on a jetpack is over the floor: flying, as high as the flight has carried them; sinking after it,
 * on the way down (eased, slow at the bottom) to the floor or the roof under them; 0 otherwise.
 */
export function flightHeight(s: SimState, p: Player): number {
  if (p.flying) return p.alt ?? JETPACK.cruise;
  if ((p.descent ?? 0) <= 0) return 0;
  const below = perchable(s.map, p.pos.x, p.pos.z) ? roofAt(s.map, p.pos.x, p.pos.z) : 0;
  const from = p.descentFrom ?? JETPACK.cruise, left = p.descent! / (p.descentTotal ?? JETPACK.descentTicks);
  return below + (from - below) * (1 - (1 - left) * (1 - left));
}

/** a flight climbs: fast to cruising height, then slower the higher it gets; over a roof or a tree it rises clear of it */
function climb(s: SimState, p: Player): void {
  const J = JETPACK;
  // (one already up without a height of its own flies at cruising height)
  let alt = p.alt ?? (p.flying ? J.cruise : 0);
  // (in the Town the houses are too high to fly over or onto: the flight stays at the height it always had there)
  if (s.map.solids) {
    p.alt = Math.min(J.cruise, alt + J.climb);
    return;
  }
  alt = alt < J.cruise ? Math.min(J.cruise, alt + J.climb) : alt + (J.ceiling - alt) * J.thin;
  // (what stands under one: a flight goes over it, not through it)
  const under = tileAt(s.map, p.pos.x, p.pos.z) === Tile.Wall ? roofAt(s.map, p.pos.x, p.pos.z) + J.clear : 0;
  // (at once: the figure rises over it smoothly in the picture, never through it)
  if (alt < under) alt = under;
  p.alt = Math.min(J.ceiling + 1, alt);
}

/** Flight on the jetpack; returns true while the player is flying this tick. */
export function updateFlight(s: SimState, p: Player, wantsToFly: boolean): boolean {
  p.flyHold = wantsToFly ? p.flyHold + 1 : 0;
  // a cube carrier cannot fly
  const canFly = wantsToFly && !carryingCube(s, p) && p.jetpack && p.jetFuel > 0 && (p.flying || p.flyHold >= JETPACK.takeoffTicks) && p.vehicleId === null && p.downUntil === null;
  if (canFly) {
    // (taking off: from where one is, the floor, a roof, or as high as the jump it began with has carried one)
    if (!p.flying) p.alt = (p.descent ?? 0) > 0 ? flightHeight(s, p) : p.perched ? roofAt(s.map, p.pos.x, p.pos.z) : jumpLift(s, p);
    climb(s, p);
    p.flying = true;
    p.perched = false;
    p.air = 0;
    p.descent = 0;
    p.jetFuel = Math.max(0, p.jetFuel - 1);
    if (p.jetFuel === 0) s.events.push({ type: 'jetpackEmpty', playerId: p.id });
    if (p.jetFuel > 0) return true;
  }
  if (!p.flying && (p.descent ?? 0) > 0) {
    // on the way down: still over everything, steering as in flight; the landing comes at the bottom
    p.descent!--;
    if (p.descent === 0) {
      land(s, p);
      p.alt = 0;
    }
    return true;
  }
  if (!p.flying) {
    // the tank refills on the ground
    if (p.jetpack && p.air === 0 && !wantsToFly) p.jetFuel = Math.min(jetTank(p.jetExtra), p.jetFuel + jetTank(p.jetExtra) / JETPACK.rechargeTicks);
    return false;
  }
  // let go (or out of fuel): sink down gently instead of dropping (from higher up, over longer)
  p.flying = false;
  p.descentFrom = p.alt ?? JETPACK.cruise;
  p.descentTotal = p.descent = Math.round(JETPACK.descentTicks * Math.sqrt(Math.max(1, p.descentFrom / JETPACK.cruise)));
  return true;
}

/** The end of a flight: over a block in the arena, land on top of it (a place to catch your breath); anywhere else, the nearest floor */
function land(s: SimState, p: Player): void {
  if (perchable(s.map, p.pos.x, p.pos.z)) {
    p.perched = true;
    s.events.push({ type: 'stomp', pos: { ...p.pos }, radius: JETPACK.landRadius });
    return;
  }
  if (!isFree(s.map, p.pos, PLAYER_RADIUS, BLOCKS_WALKER) || !walkable(s, p.pos)) p.pos = landingSpot(s, p.pos);
  s.events.push({ type: 'stomp', pos: { ...p.pos }, radius: JETPACK.landRadius });
  damageMany(s, targets(s).filter(e => dist(e.pos, p.pos) <= JETPACK.landRadius + e.radius), JETPACK.landDamage, 'stomp', p.id);
}

/** floor one can get to on foot from the map's spawn (worked out once per map) */
const walkMasks = new WeakMap<object, Uint8Array>();
function walkable(s: SimState, q: Vec2): boolean {
  let mask = walkMasks.get(s.map);
  if (!mask) walkMasks.set(s.map, (mask = reachable(s.map, s.map.spawn, BLOCKS_WALKER)));
  const tx = Math.floor(q.x), tz = Math.floor(q.z);
  return tx >= 0 && tz >= 0 && tx < s.map.w && tz < s.map.h && mask[tz * s.map.w + tx] === 1;
}

/** Nearest free floor tile centre, searched outward ring by ring (no line of sight needed: we come down from above). */
function landingSpot(s: SimState, pos: Vec2): Vec2 {
  const tx = Math.floor(pos.x), tz = Math.floor(pos.z);
  for (let r = 0; r <= 8; r++) {
    let best: Vec2 | null = null;
    for (let oz = -r; oz <= r; oz++) {
      for (let ox = -r; ox <= r; ox++) {
        if (Math.max(Math.abs(ox), Math.abs(oz)) !== r) continue;
        const c = { x: tx + ox + 0.5, z: tz + oz + 0.5 };
        // (and only where one can get on foot: never in a walled-off field beyond the map's own walls)
        if (tileAt(s.map, c.x, c.z) === Tile.Hazard || !isFree(s.map, c, PLAYER_RADIUS, BLOCKS_WALKER) || !walkable(s, c)) continue;
        if (!best || dist(c, pos) < dist(best, pos)) best = c;
      }
    }
    if (best) return best;
  }
  return { ...s.map.spawn };
}

/** Frozen or stuck monsters cannot move or attack. */
export function held(s: SimState, e: Enemy): boolean {
  return e.frozenUntil > s.tick || e.stuckUntil > s.tick || e.leap !== undefined;
}


/**
 * The Thunder Hammer in flight (a boomerang that hits only once): on its way out the first monster or rival it
 * touches is smashed where it stands, with lightning on to the nearest others, and it turns back; back in the hand
 * it can be thrown again. Returns false when it is back (or its thrower is gone).
 */
export function hammerFlight(s: SimState, h: Projectile): boolean {
  const c = RARE.hammer;
  const p = s.players.find(x => x.id === h.ownerId);
  if (!p) return false;
  if (!h.returning) {
    // (it homes in on the nearest it can hit ahead of it: it follows its target a little)
    const sp = Math.hypot(h.vel.x, h.vel.z) || 1;
    const fx = h.vel.x / sp, fz = h.vel.z / sp, cosMax = Math.cos((c.seekHalfDeg * Math.PI) / 180);
    // (what it was thrown at, while it is there; else the nearest ahead of it)
    const locked = h.seek ? (h.seek.rival ? rivals(s, p.id).find(o => o.id === h.seek!.id && !o.flying)?.pos : targets(s).find(e => e.id === h.seek!.id)?.pos) : undefined;
    let aim: Vec2 | null = locked ?? null, best = locked ? 0 : c.seek;
    for (const q of locked ? [] : [...targets(s).map(e => e.pos), ...rivals(s, p.id).filter(o => !o.flying).map(o => o.pos)]) {
      const dx = q.x - h.pos.x, dz = q.z - h.pos.z, d = Math.hypot(dx, dz);
      if (d < 1e-6 || d > best || (dx * fx + dz * fz) / d < cosMax) continue;
      best = d;
      aim = q;
    }
    if (aim) {
      const want = Math.atan2(aim.z - h.pos.z, aim.x - h.pos.x), now = Math.atan2(fz, fx);
      let turn = want - now;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      const rate = locked ? c.lockTurn : c.turn;
      const a = now + Math.max(-rate * DT, Math.min(rate * DT, turn));
      h.vel = { x: Math.cos(a) * sp, z: Math.sin(a) * sp };
    }
    const foe = targets(s).find(e => dist(e.pos, h.pos) <= c.touch + e.radius)?.pos ?? rivals(s, p.id).find(o => !o.flying && s.tick >= o.invulnUntil && dist(o.pos, h.pos) <= c.touch + PLAYER_RADIUS)?.pos;
    if (foe) {
      hammerSmash(s, p, { ...foe });
      h.returning = true;
    }
    return true;
  }
  if (dist(p.pos, h.pos) < 0.6) {
    if (p.rare?.kind === 'thunderHammer') p.rare.cooldown = c.cooldownTicks;
    return false;
  }
  return true;
}

/** the Thunder Hammer's target as it is thrown: the monster or rival nearest the crosshair, within RARE.hammer.lockNear */
function lockOn(s: SimState, p: Player): { seek?: { id: number; rival: boolean }; range?: number } {
  const c = RARE.hammer;
  let best: { id: number; rival: boolean; pos: Vec2 } | null = null, bestD = c.lockNear;
  for (const e of targets(s)) if (dist(e.pos, p.aimPoint) < bestD) ((bestD = dist(e.pos, p.aimPoint)), (best = { id: e.id, rival: false, pos: e.pos }));
  for (const o of rivals(s, p.id)) if (!o.flying && dist(o.pos, p.aimPoint) < bestD) ((bestD = dist(o.pos, p.aimPoint)), (best = { id: o.id, rival: true, pos: o.pos }));
  if (!best || dist(best.pos, p.pos) > c.lockRange) return {};
  return { seek: { id: best.id, rival: best.rival }, range: Math.max(c.range, dist(best.pos, p.pos) + 1.5) };
}

/** the hammer comes down at `at`: the smash, and the lightning that jumps on from there */
function hammerSmash(s: SimState, p: Player, at: Vec2): void {
  const c = RARE.hammer;
  const r = { kind: 'thunderHammer' as const };
      const hit = targets(s).filter(e => dist(e.pos, at) <= c.radius + e.radius);
      damageMany(s, hit, c.damage, r.kind, p.id);
      // lightning jumps from where the hammer came down to the nearest monsters it did not hit
      const next = targets(s)
        .filter(e => !hit.includes(e) && dist(e.pos, at) <= c.chainRange)
        .sort((a, b) => dist(a.pos, at) - dist(b.pos, at))
        .slice(0, c.chain);
      damageMany(s, next, c.chainDamage, r.kind, p.id);
      // versus: the smash and the lightning hurt rivals as well (the lightning jumps to the nearest of them too)
      const foes = rivals(s, p.id).filter(o => !o.flying && s.tick >= o.invulnUntil);
      const smashed = foes.filter(o => dist(o.pos, at) <= c.radius + PLAYER_RADIUS);
      for (const o of smashed) damagePlayer(s, o, pvpDamage(c.damage), 'explosion', p.id);
      const struck = foes
        .filter(o => !smashed.includes(o) && dist(o.pos, at) <= c.chainRange)
        .sort((a, b) => dist(a.pos, at) - dist(b.pos, at))
        .slice(0, c.chain);
      for (const o of struck) damagePlayer(s, o, pvpDamage(c.chainDamage), 'explosion', p.id);
      s.events.push({ type: 'explosion', pos: at, radius: c.radius });
      const chained = [...next.map(e => ({ ...e.pos })), ...struck.map(o => ({ ...o.pos }))];
      if (chained.length > 0) s.events.push({ type: 'teslaChain', points: [at, ...chained] });
}
