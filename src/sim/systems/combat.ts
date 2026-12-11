import { isBoundary, roofAt } from '../map/heights';
import { shotAtWall } from './logo-egg';
import { dropEliteCrate } from './offers';
import { BOMBER, CLOSE_BONUS, ENEMY_CAP, CLOSE_RANGE, SHIELDER, PLAYER_RADIUS, COIN_LIFETIME_TICKS, COMBO_COIN_SHARE, COMBO_MAX_MULT, COMBO_STEP, COMBO_TICKS, BOSS_BODY_RESIST, BOSS_HP, GRANTLER } from '../config/balance';
import { ELITE, ENEMIES } from '../config/enemies';
import { FROZEN_DAMAGE, RARE } from '../config/rare';
import { DIFFICULTY } from '../config/difficulty';
import { BUBBLE_WAND, falloff, HOTDOG, MINE } from '../config/weapons';
import { BLOCKS_ENEMY, BLOCKS_WALKER, groundAt, isFree, nearestFree, Tile, tileAt } from '../map/tilemap';
import { jumpLift, pvpDamage, rivals } from './versus';
import { DT, type DamageSource, type Enemy, type Player, type Projectile, type SimState, type Vec2 } from '../types';
import { dist, targets, allBosses, isBossBody } from '../util';
import { dropLoot, spawnEnemy } from './enemies';
import { damagePlayer, holdInBubble } from './player';
import { airborne, makeBubble, hammerFlight } from './rare';
import { stepMissile } from './missile';
import { quadOf } from './bounty';
import { aimShot, atHeightOf, groundShot, monsterHead, shotHeight, shotLift, SHOT_HEIGHT, upInTheAir } from './shot-height';
import { countHit, killCategory } from './stats';
import { witchAloft, witchHit } from './witch';

const HIT_PADDING = 0.15;

/** what a shot still does where it met `at` on its way this tick: a Pixel Blaster bolt past its full reach does less with
 * every tile, a sweet of the Candy Cannon less in steps (0: it is spent, and passes) */
const shotDamage = (p: Projectile, at: Vec2): number => {
  if (p.behavior !== 'bolt' || !p.from || p.range === undefined) return p.damage;
  const d = dist(p.from, pointOnFlight(p, at));
  if (!p.tiers) return p.damage * falloff(d, p.range);
  return p.damage * (d <= p.range ? 1 : (p.tiers.find(([upTo]) => d <= upTo)?.[1] ?? 0));
};

/**
 * a shot this high (its lift: 0 on the floor, a roof's height fired from up there) passes over the wall block at
 * (x, z): it is above that block's top. Nothing passes over the wall round the map.
 */
const overWall = (s: SimState, x: number, z: number) => (isBoundary(s.map, x, z) ? Infinity : roofAt(s.map, x, z) - SHOT_HEIGHT.floor);

/** a fast shot that met a wall on its way this tick stops at the first wall, not deeper in: back to where it came to
 * it (true), or nothing in its way (false). A wall only stops a shot below its top: from a roof or a jetpack a shot
 * flies over the roofs, and down onto what it was aimed at. */
function wallOnFlight(s: SimState, p: Projectile): boolean {
  const ax = p.last?.x ?? p.pos.x, az = p.last?.z ?? p.pos.z;
  const steps = Math.max(1, Math.ceil(Math.hypot(p.pos.x - ax, p.pos.z - az) / 0.2));
  for (let i = 1; i <= steps; i++) {
    const x = ax + ((p.pos.x - ax) * i) / steps, z = az + ((p.pos.z - az) * i) / steps;
    // (the height pilot: a hill in the way stops it, see intoHill)
    if (s.map.terrain && intoHill(s, p, x, z)) {
      p.pos = { x, z };
      return true;
    }
    if (tileAt(s.map, x, z) !== Tile.Wall) continue;
    const a = p.arc;
    // (only a shot fired from up there: one from the floor stays below the roofs, wherever the view points)
    if (a && a.lift > 0 && shotLift(a.lift, Math.hypot(x - a.x, z - a.z), a.reach, a.end) >= overWall(s, x, z)) continue;
    p.pos = { x, z };
    return true;
  }
  return false;
}

/**
 * The height pilot: a shot runs into a hill when the ground where it is stands higher than the line from where it
 * was fired (shoulder high there) to a little way ahead of it (shoulder high there): so it follows a slope up to
 * whoever stands on it, and it goes over a dip, but a crest between it and what lies beyond stops it.
 */
function intoHill(s: SimState, p: Projectile, x: number, z: number): boolean {
  const m = s.map;
  // a shot with a way through the air: it is in the hill where that way is below the ground
  if (p.ground && p.arc) {
    const g = p.ground, a = p.arc, d = Math.hypot(x - a.x, z - a.z);
    const h = a.line ? a.lift + ((a.end - a.lift) * d) / a.reach : shotLift(a.lift, d, a.reach, a.end);
    return h + g.g0 + ((g.g1 - g.g0) * d) / a.reach - groundAt(m, x, z) < -SHOT_HEIGHT.floor + 0.05;
  }
  p.firedAt ??= { ...(p.last ?? p.pos) };
  const sp = Math.hypot(p.vel.x, p.vel.z) || 1;
  const ax = x + (p.vel.x / sp) * 2.5, az = z + (p.vel.z / sp) * 2.5;
  const d0 = Math.hypot(x - p.firedAt.x, z - p.firedAt.z), total = d0 + 2.5;
  const from = groundAt(m, p.firedAt.x, p.firedAt.z) + 0.6, to = groundAt(m, ax, az) + 0.6;
  return groundAt(m, x, z) > from + ((to - from) * d0) / total + 0.15;
}

/** where a shot came nearest to `at` on its way this tick (from `p.last`, where the tick began, to where it is) */
function pointOnFlight(p: Projectile, at: Vec2): Vec2 {
  const ax = p.last?.x ?? p.pos.x, az = p.last?.z ?? p.pos.z;
  const dx = p.pos.x - ax, dz = p.pos.z - az, len2 = dx * dx + dz * dz;
  const k = len2 > 0 ? Math.max(0, Math.min(1, ((at.x - ax) * dx + (at.z - az) * dz) / len2)) : 1;
  return { x: ax + dx * k, z: az + dz * k };
}

/** how near a shot came to `at` on its way this tick: the whole stretch it flew counts, so a fast shot cannot
 * jump over someone between two ticks */
const nearestOnFlight = (p: Projectile, at: Vec2): number => dist(pointOnFlight(p, at), at);

/** a boss's own body: too big to be pulled, bubbled or bumped, and tough against stomps and karts */
export { isBossBody } from '../util';

/**
 * How close a player's centre can get to a solid boss body. The Mega Block is a cube: half its diagonal is more
 * than its radius, so players are kept outside its corners, where first person would look into the hollow model.
 */
export function solidEdge(s: SimState, e: Enemy): number {
  // (the Rhino is a rammer in the rules, but long)
  const boss = (e.kind === 'trex' || e.kind === 'rammer') && allBosses(s).some(b => b.enemyId === e.id);
  const reach = e.kind === 'megaBlock' ? 2.6 : boss ? (e.kind === 'trex' ? 2.3 : 1.9) : 0;
  return Math.max(e.radius + PLAYER_RADIUS * 0.6, reach);
}

export function comboMult(p: Player): number {
  return Math.min(COMBO_MAX_MULT, 1 + Math.floor(p.combo / COMBO_STEP));
}

/** What one coin of a monster is worth: a share of the combo multiplier, and a quarter more for every Coin Bonus perk. */
export function coinValue(mult: number, greed: number): number {
  return Math.round((1 + COMBO_COIN_SHARE * (mult - 1)) * (1 + 0.25 * greed));
}

export function dropCoins(s: SimState, pos: Vec2, count: number, value = 1): void {
  for (let i = 0; i < count; i++) {
    s.coins.push({
      id: s.nextId++,
      pos: { x: pos.x + s.rng.range(-0.4, 0.4), z: pos.z + s.rng.range(-0.4, 0.4) },
      value,
      expiresAt: s.tick + COIN_LIFETIME_TICKS,
    });
  }
}

/**
 * All damage to enemies goes through here. A kill by a player feeds that player's combo;
 * dead enemies are swept by removeDead at the end of the tick.
 */
export function damageEnemy(s: SimState, e: Enemy, amount: number, source: DamageSource, byPlayerId?: number, up = false): void {
  if (e.hp <= 0) return;
  amount *= quadOf(s, byPlayerId);
  // (a shark in mid-leap out of the Town's lake is out of reach: it is over the water and the barrier)
  // (and so is the helicopter while it flies high, and the witch on her broom for all but a shot that went `up` to her)
  if (e.leap || e.fly === 'high') return;
  if (!up && witchAloft(s, e)) return;
  // maze ghosts are only crashed by touching them while powered up
  if (e.kind === 'ghost') return;
  if (isBossBody(s, e)) {
    if (source === 'stomp' || source === 'kart') amount *= BOSS_BODY_RESIST;
    // a boss cannot be burst down: beyond what it takes in full right now, a hit counts only in part
    const boss = allBosses(s).find(b => b.enemyId === e.id || (e.kind === 'wormSegment' && b.worms.some(w => w.includes(e.id))));
    // (the witch hardly feels a hit while she dances, and a teammate's hits knock her off whoever she presses)
    if (boss?.witch) amount = witchHit(boss, amount, byPlayerId);
    if (boss) {
      const left = boss.gate ?? boss.maxHp * (boss.gateShare ?? BOSS_HP.gate.share) * BOSS_HP.gate.bank;
      const full = Math.min(amount, left);
      boss.gate = left - full;
      amount = full + (amount - full) * BOSS_HP.gate.excess;
    }
  }
  const dealt = e.frozenUntil > s.tick ? amount * FROZEN_DAMAGE : amount;
  e.hp -= dealt;
  s.events.push({ type: 'enemyHit', id: e.id, pos: { ...e.pos }, amount: dealt, ...(byPlayerId !== undefined ? { by: byPlayerId } : {}) });
  countHit(s, byPlayerId, source);
  const horde = e.hordeId !== null ? s.hordes.find(h => h.id === e.hordeId) : undefined;
  if (horde) horde.aggro = true;
  if (e.hp > 0) return;

  // a lost run is over: the last explosions of the tick no longer count
  if (s.phase !== 'playing') return;
  // (run down by a vehicle: what is left of it flies on the way it was thrown)
  s.events.push({ type: 'enemyKilled', kind: e.kind, pos: { ...e.pos }, elite: e.elite, ...(e.flung ? { thrown: { x: e.flung.dir.x * e.flung.left * 1.6, z: e.flung.dir.z * e.flung.left * 1.6 } } : {}) });
  s.stats.kills[killCategory(source)]++;
  const def = ENEMIES[e.kind];
  const p = byPlayerId !== undefined ? s.players.find(x => x.id === byPlayerId) : undefined;
  let mult = 1;
  let greed = 0;
  if (p) {
    const before = comboMult(p);
    p.combo++;
    p.comboUntil = s.tick + COMBO_TICKS;
    mult = comboMult(p);
    greed = p.perks.greed;
    if (mult > before) s.events.push({ type: 'comboUp', playerId: p.id, mult });
    s.stats.maxCombo = Math.max(s.stats.maxCombo, p.combo);
    p.stats.bestCombo = Math.max(p.stats.bestCombo, p.combo);
    p.stats.kills++;
    p.stats.killsBy[source] = (p.stats.killsBy[source] ?? 0) + 1;
  }
  const points = Math.round(def.score * (e.elite ? ELITE.score : 1) * mult * DIFFICULTY[s.difficulty].score);
  s.score += points;
  if (p) p.stats.score += points;
  dropCoins(s, e.pos, def.coins * (e.elite ? 3 : 1), coinValue(mult, greed));
  if (e.kind === 'splitter' && s.enemies.filter(x => x.hp > 0).length + 2 <= ENEMY_CAP) {
    const r = ENEMIES.splitling.radius;
    for (const side of [-1, 1]) {
      const at = nearestFree(s.map, { x: e.pos.x + side * 0.3, z: e.pos.z }, r, BLOCKS_ENEMY);
      spawnEnemy(s, 'splitling', at, { hordeId: e.hordeId ?? undefined });
    }
  }
  if (e.elite) dropEliteCrate(s, e.pos);
  // (who brings down a Frostgrantler with a haul gets points for it on top; the coins go back in removeDead)
  if (e.loot && p) {
    const bonus = Math.round(GRANTLER.catchScore * DIFFICULTY[s.difficulty].score);
    s.score += bonus;
    p.stats.score += bonus;
  }
  // a bomber that is shot goes off at once, but only hurts its own kind
  if (e.kind === 'bomber') explode(s, e.pos, BOMBER.deathRadius, { enemy: BOMBER.enemy }, 'explosion', byPlayerId);
}

/**
 * For one hit that lands on several monsters at once (a blast, a swing, a beam, a stomp): the Segment Worm's
 * segments lie close together, so they share it and the worm takes it once like any other boss, instead of once
 * per segment. Returns each monster's part of the hit.
 */
export function wormShare(hits: Enemy[]): (e: Enemy) => number {
  const segments = hits.filter(e => e.kind === 'wormSegment').length;
  return e => (e.kind === 'wormSegment' ? 1 / segments : 1);
}

/** A player's weapon hits several monsters at once; the worm's segments share it (see wormShare). */
export function hitMany(s: SimState, hits: Enemy[], base: number, source: DamageSource, ownerId: number): void {
  const part = wormShare(hits);
  for (const e of hits) hitEnemy(s, e, base * part(e), source, ownerId);
}

/** A direct hit by a player's weapon: 50 % more when the enemy is within 3 tiles of the shooter (not on a boss: nobody can help standing next to one). */
export function hitEnemy(s: SimState, e: Enemy, base: number, source: DamageSource, ownerId: number, up = false): void {
  const owner = s.players.find(p => p.id === ownerId);
  if (!owner) {
    damageEnemy(s, e, base, source, undefined, up);
    return;
  }
  const close = !isBossBody(s, e) && dist(owner.pos, e.pos) <= CLOSE_RANGE + e.radius;
  let amount = base * (close ? CLOSE_BONUS : 1);
  // a shielder's shield takes most of what comes from the front
  if (e.kind === 'shielder') {
    const dx = owner.pos.x - e.pos.x, dz = owner.pos.z - e.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-6 && (dx * e.dir.x + dz * e.dir.z) / d >= Math.cos((SHIELDER.halfArcDeg * Math.PI) / 180)) amount *= SHIELDER.front;
  }
  damageEnemy(s, e, amount, source, ownerId, up);
}

/** Damage that lands on several monsters at once; the worm's segments share it (see wormShare). */
export function damageMany(s: SimState, hits: Enemy[], amount: number, source: DamageSource, byPlayerId?: number): void {
  const part = wormShare(hits);
  for (const e of hits) damageEnemy(s, e, amount * part(e), source, byPlayerId);
}

/** (`airRadius`: how far from the middle it also gets rivals up on a jetpack; 0 for what stays on the floor) */
/** how much of a thrown bomb's blast reaches up to someone on a jetpack when it was thrown from the floor */
export const AIR_BLAST = 0.5;

export function damageInRadius(s: SimState, pos: Vec2, radius: number, amount: number, source: DamageSource, byPlayerId?: number, airRadius = 0): void {
  damageMany(s, targets(s).filter(e => dist(pos, e.pos) <= radius + e.radius), amount, source, byPlayerId);
  // versus: blasts, puddles and areas of a player hurt their rivals as well
  if (s.versus && byPlayerId !== undefined) {
    for (const r of rivals(s, byPlayerId)) {
      const hit = upInTheAir(r) ? airRadius > 0 && dist(pos, r.pos) <= airRadius : !airborne(r) && dist(pos, r.pos) <= radius + PLAYER_RADIUS;
      if (hit) damagePlayer(s, r, pvpDamage(amount), 'explosion', byPlayerId);
    }
  }
}

/** An explosion with separate damage for enemies, players and towers (omit a key to spare that group). */
export function explode(
  s: SimState,
  pos: Vec2,
  radius: number,
  damage: { enemy?: number; player?: number; tower?: number },
  source: DamageSource,
  byPlayerId?: number,
  airRadius = 0,
): void {
  s.events.push({ type: 'explosion', pos: { ...pos }, radius });
  if (damage.enemy) damageInRadius(s, pos, radius, damage.enemy, source, byPlayerId, airRadius);
  if (damage.player) {
    for (const p of s.players) if (!airborne(p) && dist(p.pos, pos) <= radius) damagePlayer(s, p, damage.player, 'explosion');
  }
  if (damage.tower) {
    for (const t of s.towers) if (dist(t.pos, pos) <= radius) t.hp -= damage.tower;
  }
}

export function removeDead(s: SimState): void {
  // (a fallen Frostgrantler gives back what he took, whatever brought him down)
  for (const e of s.enemies) if (e.hp <= 0 && e.loot) dropLoot(s, e);
  s.enemies = s.enemies.filter(e => e.hp > 0);
}

const owner = (id: number) => (id >= 0 ? id : undefined);

/** A shot ran into a wall block: whoever stands on top of it right there is hit (monster shots, or a rival's in versus). */
function hitPerched(s: SimState, p: Projectile): void {
  const near = (pl: Player) => pl.perched && pl.downUntil === null && s.tick >= pl.invulnUntil && dist(pl.pos, p.pos) <= PLAYER_RADIUS + HIT_PADDING + 0.3;
  if (p.hostile) {
    const victim = s.players.find(near);
    if (victim) damagePlayer(s, victim, p.damage, 'shot');
    return;
  }
  if (!s.versus || p.ownerId < 0) return;
  const rival = rivals(s, p.ownerId).find(near);
  if (rival) damagePlayer(s, rival, pvpDamage(p.damage), 'shot', p.ownerId);
}

/**
 * A banana comes down and lies as a mine. Thrown at a wall, it lies on the floor in front of it, on the thrower's
 * side (back along its way until there is room); the oldest of a thrower's goes when they have too many.
 */
function layMine(s: SimState, at: Vec2, from: Vec2, ownerId: number, damage: number): void {
  const own = s.mines.filter(m => m.ownerId === ownerId);
  if (own.length >= MINE.max) s.mines.splice(s.mines.indexOf(own[0]), 1);
  const free = (q: Vec2) => isFree(s.map, q, 0.3, BLOCKS_WALKER);
  let pos: Vec2 = { ...at };
  const d = Math.hypot(at.x - from.x, at.z - from.z);
  for (let k = 0; k <= d && !free(pos); k += 0.25) {
    const t = d > 0 ? 1 - k / d : 0;
    pos = { x: from.x + (at.x - from.x) * t, z: from.z + (at.z - from.z) * t };
  }
  // (thrown from up on a roof at a spot up there as well: the floor nearest to it)
  if (!free(pos)) pos = nearestFree(s.map, at, 0.3, BLOCKS_WALKER);
  s.mines.push({ id: s.nextId++, pos, ownerId, damage, armedAt: s.tick + MINE.armTicks, expiresAt: s.tick + MINE.lifetimeTicks });
}

/** how high a shot may be and still hit this monster: a tall boss is hit higher up than a blob (see monsterHead) */
const overHead = (s: SimState, e: Enemy): number => monsterHead(s, e);

/**
 * Whether a thrown thing that bounces or turns at walls (a boomerang, the Thunder Hammer, the pizza cutter) has
 * left the roof it was thrown from: until it has, the wall under it is that roof, not a wall in its way.
 */
function offRoof(s: SimState, p: Projectile): boolean {
  // (the first time it is asked: thrown from up on a wall, or from the floor)
  if (p.leftRoof === undefined) p.leftRoof = tileAt(s.map, p.pos.x, p.pos.z) !== Tile.Wall;
  if (p.leftRoof) return true;
  if (tileAt(s.map, p.pos.x, p.pos.z) !== Tile.Wall) p.leftRoof = true;
  return !!p.leftRoof;
}

export function updateProjectiles(s: SimState): void {
  const keep = [];
  for (const p of s.projectiles) {
    aimShot(s, p);
    groundShot(s.map, p);
    if (p.behavior === 'lob') {
      const t = Math.min(1, (s.tick - p.launchedAt!) / (p.until - p.launchedAt!));
      p.pos.x = p.from!.x + (p.target!.x - p.from!.x) * t;
      p.pos.z = p.from!.z + (p.target!.z - p.from!.z) * t;
      if (s.tick >= p.until) {
        const land = p.land!;
        // what is thrown goes off in the air as well: thrown from a jetpack it gets flyers in the whole blast,
        // thrown from the floor only one who is right above it (mines and puddles stay on the floor)
        const air = land.radius * ((p.arc?.lift ?? 0) > 0 ? 1 : AIR_BLAST);
        if (land.mine) {
          layMine(s, p.target!, p.from ?? p.target!, p.ownerId, land.damage);
          continue;
        }
        if (land.duration) {
          if (land.impact) explode(s, p.target!, land.radius, { enemy: land.impact }, p.kind, owner(p.ownerId), air);
          s.areas.push({
            id: s.nextId++,
            kind: p.kind,
            ownerId: p.ownerId,
            pos: { ...p.target! },
            radius: land.radius,
            damage: land.damage,
            interval: land.interval!,
            nextAt: s.tick,
            until: s.tick + land.duration,
            slows: land.slows,
          });
        } else {
          explode(s, p.target!, land.radius, { enemy: land.damage }, p.kind, owner(p.ownerId), air);
        }
        continue;
      }
      keep.push(p);
      continue;
    }

    if (p.behavior === 'missile') {
      if (stepMissile(s, p)) keep.push(p);
      continue;
    }

    if (p.behavior === 'saw') {
      // bounce off walls axis by axis (not off the roof it was thrown from: it rolls off that first)
      const nx = p.pos.x + p.vel.x * DT, nz = p.pos.z + p.vel.z * DT;
      if (offRoof(s, p) && tileAt(s.map, nx, p.pos.z) === Tile.Wall) {
        p.vel.x = -p.vel.x;
        p.bounces!--;
      } else p.pos.x = nx;
      if (offRoof(s, p) && tileAt(s.map, p.pos.x, nz) === Tile.Wall) {
        p.vel.z = -p.vel.z;
        p.bounces!--;
      } else p.pos.z = nz;
      if (s.tick >= p.until || p.bounces! < 0) continue;
      if ((s.tick - p.launchedAt!) % RARE.pizza.rehitTicks === 0) p.hitIds = [];
      for (const e of targets(s)) {
        if (p.hitIds.includes(e.id) || dist(p.pos, e.pos) > e.radius + 0.4) continue;
        p.hitIds.push(e.id);
        damageEnemy(s, e, p.damage, p.kind, owner(p.ownerId));
      }
      // versus: it cuts rivals as well (each once per round of re-hits, as a monster; it rolls on the floor)
      if (s.versus && p.ownerId >= 0)
        for (const r of rivals(s, p.ownerId)) {
          const mark = -1 - r.id;
          if (p.hitIds.includes(mark) || airborne(r) || s.tick < r.invulnUntil || dist(p.pos, r.pos) > PLAYER_RADIUS + 0.4) continue;
          p.hitIds.push(mark);
          damagePlayer(s, r, pvpDamage(p.damage), 'shot', p.ownerId);
        }
      keep.push(p);
      continue;
    }

    // (where it was when the tick began: hits and walls count along the whole stretch it flies)
    p.last = { ...p.pos };
    p.pos.x += p.vel.x * DT;
    p.pos.z += p.vel.z * DT;
    if (p.ground) p.ground.here = groundAt(s.map, p.pos.x, p.pos.z);

    if (p.kind === 'bubblegumBazooka') {
      // (a wall stops it as it stops any shot: not the roof it was fired from, nor the roofs under a jetpack, and
      // a hill in its way does; see wallOnFlight)
      const hitWall = wallOnFlight(s, p);
      // (it bursts on a monster, and in versus on a rival, anywhere along the stretch it flew this tick: it is fast)
      const hitEnemy = targets(s).some(e => nearestOnFlight(p, e.pos) <= e.radius + HIT_PADDING) || (p.ownerId >= 0 && rivals(s, p.ownerId).some(r => !airborne(r) && nearestOnFlight(p, r.pos) <= PLAYER_RADIUS + HIT_PADDING));
      if (hitWall || hitEnemy || s.tick >= p.until) {
        // (against a wall: a little in front of it, where it came to it, not in it)
        const sp = Math.hypot(p.vel.x, p.vel.z) || 1;
        makeBubble(s, hitWall ? { x: p.pos.x - (p.vel.x / sp) * 0.3, z: p.pos.z - (p.vel.z / sp) * 0.3 } : p.pos, p.ownerId);
        continue;
      }
      keep.push(p);
      continue;
    }

    if (p.behavior === 'boomerang') {
      const speed = Math.hypot(p.vel.x, p.vel.z);
      // (the Thunder Hammer hits only once, on its way out, and comes back to the hand: see hammerFlight)
      if (p.kind === 'thunderHammer') {
        if (!p.returning) {
          p.travelled! += speed * DT;
          if (p.travelled! >= p.range! || (offRoof(s, p) && tileAt(s.map, p.pos.x, p.pos.z) === Tile.Wall)) p.returning = true;
        }
        if (!hammerFlight(s, p)) continue;
        if (p.returning) {
          const thrower = s.players.find(pl => pl.id === p.ownerId)!;
          const dx = thrower.pos.x - p.pos.x, dz = thrower.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
          p.vel = { x: (dx / d) * speed, z: (dz / d) * speed };
        }
        keep.push(p);
        continue;
      }
      if (!p.returning) {
        p.travelled! += speed * DT;
        if (p.travelled! >= p.range! || (offRoof(s, p) && tileAt(s.map, p.pos.x, p.pos.z) === Tile.Wall)) {
          p.returning = true;
          p.hitIds = [];
        }
      } else {
        const thrower = s.players.find(pl => pl.id === p.ownerId);
        if (!thrower || dist(thrower.pos, p.pos) < 0.5) continue;
        const dx = thrower.pos.x - p.pos.x, dz = thrower.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        p.vel = { x: (dx / d) * speed, z: (dz / d) * speed };
      }
      if (s.tick >= p.until) continue;
    } else if (wallOnFlight(s, p) || s.tick >= p.until) {
      // a shot that reaches a wall can still hit someone standing on top of it
      if (s.tick < p.until) {
        hitPerched(s, p);
        // (and a monster up there, standing on the roof the shot came up to)
        if (!p.hostile && p.ownerId >= 0) {
          const up = targets(s).find(e => tileAt(s.map, e.pos.x, e.pos.z) === Tile.Wall && !(p.hitIds ?? []).includes(e.id) && dist(e.pos, p.pos) <= e.radius + HIT_PADDING + 0.3);
          const dealt = up ? shotDamage(p, up.pos) : 0;
          if (up && dealt > 0) hitEnemy(s, up, dealt, p.kind, p.ownerId);
        }
        if (!p.hostile) shotAtWall(s, p.pos);
      }
      continue;
    }

    if (p.hostile) {
      const victim = s.players.find(pl => pl.downUntil === null && !airborne(pl) && nearestOnFlight(p, pl.pos) <= PLAYER_RADIUS + HIT_PADDING);
      if (victim) damagePlayer(s, victim, p.damage, 'shot');
      else keep.push(p);
      continue;
    }

    let alive = true;
    for (const e of targets(s)) {
      if (p.hitIds.includes(e.id)) continue;
      if (nearestOnFlight(p, e.pos) > e.radius + HIT_PADDING) continue;
      // (the height pilot: a shot that goes over a monster down in a dip, or into the slope under it, misses it)
      if (p.ground && shotHeight(p) < -0.6) continue;
      // (the witch on her broom: a shot that went up to her hits her, one along the floor passes under her)
      const up = witchAloft(s, e);
      if (up && shotHeight(p) < SHOT_HEIGHT.split) continue;
      // (a shot that goes clearly over a monster's head, fired up into the air in first person, misses it; a flyer
      // and a boss reach up higher)
      if (!up && !e.fly && shotHeight(p) > overHead(s, e)) continue;
      const dealt = shotDamage(p, e.pos);
      if (dealt <= 0) continue;
      hitEnemy(s, e, dealt, p.kind, p.ownerId, up);
      p.hitIds.push(e.id);
      // a soap bubble: the monster floats stuck in it (bosses are too big)
      if (p.kind === 'bubbleWand' && e.hp > 0 && !isBossBody(s, e)) {
        e.stuckUntil = s.tick + BUBBLE_WAND.stuckTicks;
        s.bubbles.push({ id: s.nextId++, pos: { ...e.pos }, ownerId: p.ownerId, popAt: e.stuckUntil });
      }
      if (p.pierce <= 0) {
        alive = false;
        break;
      }
      p.pierce--;
    }
    // versus: shots hit rivals (each player once per shot; player marks are negative so they never clash with enemy ids)
    if (alive && s.versus && p.ownerId >= 0) {
      // (a shot hits those at its height: it goes up to a rival on a jetpack it was aimed at and passes over
      // the others, or runs along the floor under a flyer. A jump takes you over a shot on the floor, but only
      // while your feet are above it: what flies through you hits you, also just after the take-off.)
      for (const r of rivals(s, p.ownerId)) {
        const mark = -1 - r.id;
        const over = !upInTheAir(r) && jumpLift(s, r) > SHOT_HEIGHT.floor + shotHeight(p);
        // spawn-protected players let shots pass
        if (p.hitIds.includes(mark) || over || !atHeightOf(s, p, r) || s.tick < r.invulnUntil || nearestOnFlight(p, r.pos) > PLAYER_RADIUS + HIT_PADDING || shotDamage(p, r.pos) <= 0) continue;
        damagePlayer(s, r, pvpDamage(shotDamage(p, r.pos)), 'shot', p.ownerId);
        p.hitIds.push(mark);
        // a soap bubble holds a rival too, for a shorter while than a monster
        if (p.kind === 'bubbleWand' && r.downUntil === null && r.vehicleId === null) {
          const popAt = s.tick + Math.min(BUBBLE_WAND.stuckTicks, RARE.bubble.rivalStuckTicks);
          holdInBubble(s, r, popAt, RARE.bubble.rivalStuckTicks);
          if (r.stuckUntil === popAt) s.bubbles.push({ id: s.nextId++, pos: { ...r.pos }, ownerId: p.ownerId, popAt });
        }
        if (p.pierce <= 0) {
          alive = false;
          break;
        }
        p.pierce--;
      }
    }
    if (alive) keep.push(p);
  }
  s.projectiles = keep;
}

export function updateAreas(s: SimState): void {
  s.areas = s.areas.filter(a => s.tick < a.until);
  for (const a of s.areas) {
    if (s.tick < a.nextAt) continue;
    a.nextAt = s.tick + a.interval;
    damageInRadius(s, a.pos, a.radius, a.damage, a.kind, owner(a.ownerId));
    if (a.slows) for (const e of s.enemies) if (dist(e.pos, a.pos) <= a.radius + e.radius) e.slowUntil = Math.max(e.slowUntil, s.tick + HOTDOG.slowTicks);
    // versus: the puddle slows the owner's rivals too
    if (a.slows && s.versus && a.ownerId >= 0) for (const r of rivals(s, a.ownerId)) if (!airborne(r) && dist(r.pos, a.pos) <= a.radius + PLAYER_RADIUS) r.slowUntil = Math.max(r.slowUntil ?? 0, s.tick + HOTDOG.slowTicks);
  }
}

export function updateMines(s: SimState): void {
  s.mines = s.mines.filter(m => {
    if (s.tick >= m.expiresAt) return false;
    if (s.tick < m.armedAt) return true;
    // (a monster sets it off, and in versus a rival of whoever laid it, walking over it)
    const touched = targets(s).some(e => dist(m.pos, e.pos) <= MINE.trigger + e.radius) || (m.ownerId >= 0 && rivals(s, m.ownerId).some(r => !airborne(r) && dist(m.pos, r.pos) <= MINE.trigger + PLAYER_RADIUS));
    if (!touched) return true;
    explode(s, m.pos, MINE.radius, { enemy: m.damage }, 'bananaMine', owner(m.ownerId));
    return false;
  });
}
