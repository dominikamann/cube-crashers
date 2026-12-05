import { carryingCube, pvpDamage, rivals } from './versus';
import { overhead } from './witch';
import { damagePlayer, knockDown } from './player';
import { airborne } from './rare';
import { BOOST_FACTOR, BOOST_TICKS, PLAYER_RADIUS } from '../config/balance';
import { BLOCKS_AIR, BLOCKS_KART, BLOCKS_WALKER, isFree, moveCircle, nearestFree, Tile, tileAt } from '../map/tilemap';
import { DT, TICK_RATE, type Enemy, type Intent, type Player, type SimState, type Vec2, type Vehicle, type VehicleKind } from '../types';
import { allBosses, dist } from '../util';
import { fightSpots } from '../map/fight-spots';
import { damageEnemy, damageInRadius, isBossBody, solidEdge } from './combat';

export const KART = {
  speed: 12,
  accel: 30,
  friction: 10,
  radius: 0.7,
  hp: 100,
  fuelTicks: 1200,
  enterRange: 1.8,
  ramSpeed: 4,
  ramDamage: 40,
  ramKnockback: 8,
  ramCooldownTicks: 30,
  ramCostSmall: 2,
  ramCostBig: 10,
  rampSpeed: 6,
  airTicks: 48,
  landRadius: 2.5,
  landDamage: 30,
  respawnTicks: 2700,
  startKarts: 2,
  ejectInvulnTicks: 60,
};

/** how far a vehicle throws a player it runs down: `min` tiles at ramming speed, `max` at a kart's top speed and beyond */
export const RAM_FLING = { min: 3, max: 8 };
export function ramFling(speed: number): number {
  const k = Math.min(1, Math.max(0, (speed - KART.ramSpeed) / (KART.speed - KART.ramSpeed)));
  return RAM_FLING.min + (RAM_FLING.max - RAM_FLING.min) * k;
}

/** how far a ram throws a monster: like a player; a heavy one (as wide as a tank or a rammer) only gets a short shove; a boss none */
export const MONSTER_FLING = { heavy: 1.5, heavyRadius: 0.5 };
export function monsterFling(e: Enemy, speed: number): number {
  return e.radius >= MONSTER_FLING.heavyRadius ? MONSTER_FLING.heavy : ramFling(speed);
}

/** the vehicles nobody sits in and that stand on the floor: solid for everyone who walks (see keptOut in player.ts) */
export function parkedVehicles(s: SimState): Vehicle[] {
  return s.vehicles.filter(v => v.driverId === null && v.air === 0);
}

/** What each vehicle can do. The kart is the all-rounder. */
export const VEHICLES: Record<VehicleKind, { speed: number; accel: number; hp: number; ramDamage: number; radius: number; jumps: boolean; hovers: boolean }> = {
  kart: { speed: KART.speed, accel: KART.accel, hp: KART.hp, ramDamage: KART.ramDamage, radius: KART.radius, jumps: true, hovers: false },
  // slow and heavy: flattens everything, and it flies off ramps as a kart does
  roller: { speed: KART.speed * 0.7, accel: 18, hp: 250, ramDamage: 80, radius: 0.9, jumps: true, hovers: false },
  // fast and light: floats over glitch floor and low walls, no ramming
  hoverboard: { speed: KART.speed * 1.3, accel: 36, hp: 60, ramDamage: 0, radius: 0.6, jumps: false, hovers: true },
  // rare and magic: fast, leaps off ramps, spears monsters with its horn, never runs out of steam
  unicorn: { speed: KART.speed * 1.2, accel: 34, hp: 120, ramDamage: 60, radius: 0.7, jumps: true, hovers: false },
  // the police car of the Town: a kart with a roof, a little tougher; its blue lights and its siren go while it is driven
  police: { speed: KART.speed, accel: KART.accel, hp: 150, ramDamage: KART.ramDamage, radius: KART.radius, jumps: false, hovers: false },
};

/** the police car's siren: it sounds again every so many ticks while someone drives the car (as long as the
 *  sound is: four tones of 0.4 seconds, see `siren` in audio/sfx.ts) */
export const SIREN_TICKS = Math.round(4 * 0.4 * TICK_RATE);

/** a unicorn turns up on its own now and then: every `checkTicks` the game rolls `chance` */
export const UNICORN = { checkTicks: 60 * 60, chance: 0.2 };

export function addKart(s: SimState, pos: Vec2, spot: number): Vehicle {
  return addVehicle(s, 'kart', pos, spot);
}

export function addVehicle(s: SimState, kind: VehicleKind, pos: Vec2, spot: number): Vehicle {
  const v: Vehicle = {
    id: s.nextId++,
    kind,
    pos: { ...pos },
    vel: { x: 0, z: 0 },
    hp: VEHICLES[kind].hp,
    fuel: KART.fuelTicks,
    driverId: null,
    air: 0,
    spot,
  };
  s.vehicles.push(v);
  return v;
}

export function placeStartKarts(s: SimState): void {
  const at = fightSpots(s).vehicles;
  const spots = at.map((_, i) => i);
  const extras = s.unlocks.vehicles.filter(k => k !== 'kart');
  for (let n = 0; n < KART.startKarts && spots.length > 0; n++) {
    const [spot] = spots.splice(Math.floor(s.rng.next() * spots.length), 1);
    // the first is always a kart; the second may be something unlocked
    // (in the Town it is the police car, parked in front of the station)
    const kind = s.map.id === 'waldsee' ? 'police' : n > 0 && extras.length > 0 && s.rng.next() < 0.6 ? s.rng.pick(extras) : 'kart';
    addVehicle(s, kind, at[spot], spot);
  }
}

/** Damage meant for a driver hits the kart instead. */
export function damageVehicle(s: SimState, vehicleId: number, amount: number): void {
  const v = s.vehicles.find(x => x.id === vehicleId);
  // the rally's karts cannot be wrecked: nobody is thrown out of the race
  if (v && s.run.stage !== 'race') v.hp -= amount;
}

function leave(s: SimState, p: Player, v: Vehicle): void {
  p.vehicleId = null;
  v.driverId = null;
  p.pos = nearestFree(s.map, v.pos, PLAYER_RADIUS, BLOCKS_WALKER, 1.2);
}

function toggle(s: SimState, p: Player): void {
  if (p.vehicleId !== null) {
    const v = s.vehicles.find(x => x.id === p.vehicleId);
    // race karts keep their driver until the race is over
    if (v?.locked) return;
    if (v) {
      v.vel = { x: 0, z: 0 };
      leave(s, p, v);
    } else p.vehicleId = null;
    return;
  }
  // a cube carrier walks
  if (p.air > 0 || p.dashTicks > 0 || carryingCube(s, p)) return;
  const v = s.vehicles
    .filter(x => x.driverId === null && dist(x.pos, p.pos) <= KART.enterRange)
    .sort((a, b) => dist(a.pos, p.pos) - dist(b.pos, p.pos))[0];
  if (!v) return;
  v.driverId = p.id;
  p.vehicleId = v.id;
  p.pos = { ...v.pos };
  p.plantTicks = 0;
  s.events.push({ type: 'kartEnter', playerId: p.id });
}

function approach(v: Vec2, target: Vec2, step: number): void {
  const dx = target.x - v.x, dz = target.z - v.z;
  const d = Math.hypot(dx, dz);
  if (d <= step) {
    v.x = target.x;
    v.z = target.z;
  } else {
    v.x += (dx / d) * step;
    v.z += (dz / d) * step;
  }
}

function drive(s: SimState, v: Vehicle, driver: Player | undefined, it: Intent | undefined): void {
  const stats = VEHICLES[v.kind];
  const len = it ? Math.hypot(it.move.x, it.move.z) : 0;
  if (driver && it && len > 0) {
    const top = stats.speed * (s.tick < driver.boostUntil ? BOOST_FACTOR : 1);
    approach(v.vel, { x: (it.move.x / len) * top, z: (it.move.z / len) * top }, stats.accel * DT);
    driver.facing = { x: it.move.x / len, z: it.move.z / len };
  } else {
    approach(v.vel, { x: 0, z: 0 }, KART.friction * DT);
  }

  const blocks = v.air > 0 || stats.hovers ? BLOCKS_AIR : BLOCKS_KART;
  const hit = moveCircle(s.map, v.pos, v.vel.x * DT, v.vel.z * DT, stats.radius, blocks);
  if (hit.hitX) v.vel.x = 0;
  if (hit.hitZ) v.vel.z = 0;
  const speed = Math.hypot(v.vel.x, v.vel.z);
  if (driver && speed > 1 && !v.locked && v.kind !== 'unicorn') v.fuel--;
  // (the police car's siren, from the moment someone gets in)
  if (v.kind === 'police') {
    // (getting out and in again does not start a second one over the one still sounding)
    if (driver && s.tick >= (v.sirenAt ?? 0)) {
      v.sirenAt = s.tick + SIREN_TICKS;
      s.events.push({ type: 'siren', pos: { ...v.pos } });
    }
  }

  if (v.air > 0) {
    v.air--;
    if (v.air === 0) {
      // (by its own size: the steamroller is wider than a kart)
      if (!isFree(s.map, v.pos, stats.radius, BLOCKS_KART)) {
        // still above a low wall: glide on while moving, otherwise drop beside it
        if (speed > 1) v.air = 1;
        else v.pos = nearestFree(s.map, v.pos, stats.radius, BLOCKS_KART);
      }
      if (v.air === 0) {
        damageInRadius(s, v.pos, KART.landRadius, KART.landDamage, 'kart', driver?.id);
        s.events.push({ type: 'kartLand', pos: { ...v.pos } });
      }
    }
    return;
  }

  const tile = tileAt(s.map, v.pos.x, v.pos.z);
  if (tile === Tile.Ramp && speed > KART.rampSpeed && stats.jumps) {
    v.air = KART.airTicks;
    s.events.push({ type: 'kartJump', pos: { ...v.pos } });
    return;
  }
  if (tile === Tile.Boost && driver) {
    if (s.tick >= driver.boostUntil) s.events.push({ type: 'boost', playerId: driver.id });
    driver.boostUntil = s.tick + BOOST_TICKS;
  }

  if (!driver || speed <= KART.ramSpeed || stats.ramDamage === 0) return;
  for (const e of s.enemies) {
    // a solid boss is rammed at its edge (nothing drives into it)
    const reach = isBossBody(s, e) ? Math.max(stats.radius + e.radius, solidEdge(s, e) + 0.3) : stats.radius + e.radius;
    if (e.hp <= 0 || overhead(s, e) || e.flung || s.tick < e.ramHitUntil || dist(e.pos, v.pos) > reach) continue;
    e.ramHitUntil = s.tick + KART.ramCooldownTicks;
    // a boss is only pushed; a monster is thrown back the way the vehicle goes, the faster the further (see
    // updateEnemies), a heavy one just shoved
    if (isBossBody(s, e)) {
      e.knock.x += (v.vel.x / speed) * KART.ramKnockback;
      e.knock.z += (v.vel.z / speed) * KART.ramKnockback;
    } else e.flung = { dir: { x: v.vel.x / speed, z: v.vel.z / speed }, left: monsterFling(e, speed) };
    if ((v.kind === 'kart' || v.kind === 'police') && s.run.stage !== 'race') v.hp -= e.kind === 'tank' || e.elite ? KART.ramCostBig : KART.ramCostSmall;
    if (v.kind === 'unicorn') v.hp -= KART.ramCostSmall;
    damageEnemy(s, e, stats.ramDamage, 'kart', driver.id);
    s.events.push({ type: 'kartRam', pos: { ...e.pos } });
  }
  // versus: a kart or unicorn at speed runs rivals over too (not those flying or up on a wall): they are knocked
  // over and thrown the way it drives, the faster the further, like the Rhino's charge throws them (see knockDown;
  // not again while they fly or lie there: the kart drives on past them)
  for (const r of rivals(s, driver.id)) {
    if (r.vehicleId !== null || airborne(r) || r.perched || r.flung || s.tick < r.invulnUntil || dist(r.pos, v.pos) > stats.radius + PLAYER_RADIUS) continue;
    v.rammedUntil ??= {};
    if (s.tick < (v.rammedUntil[r.id] ?? 0)) continue;
    v.rammedUntil[r.id] = s.tick + KART.ramCooldownTicks;
    damagePlayer(s, r, pvpDamage(stats.ramDamage), 'other', driver.id);
    knockDown(s, r, { x: v.vel.x / speed, z: v.vel.z / speed }, ramFling(speed), driver.id);
    s.events.push({ type: 'kartRam', pos: { ...r.pos } });
  }
}

/** The solid bosses stop vehicles like they stop players on foot: pushed back to the edge, and the speed into it is gone. */
function keepOutOfBosses(s: SimState, v: Vehicle): void {
  if (v.air > 0) return;
  for (const e of s.enemies) {
    if (e.hp <= 0 || overhead(s, e) || (e.kind !== 'megaBlock' && e.kind !== 'kraken' && !allBosses(s).some(b => b.enemyId === e.id))) continue;
    const dx = v.pos.x - e.pos.x, dz = v.pos.z - e.pos.z;
    const d = Math.hypot(dx, dz), edge = solidEdge(s, e);
    if (d >= edge) continue;
    const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
    const out = { x: e.pos.x + nx * edge, z: e.pos.z + nz * edge };
    v.pos = isFree(s.map, out, VEHICLES[v.kind].radius, BLOCKS_KART) ? out : nearestFree(s.map, out, VEHICLES[v.kind].radius, BLOCKS_KART);
    // only the part of the speed that goes into the boss is lost: you slide along it
    const into = v.vel.x * nx + v.vel.z * nz;
    if (into < 0) {
      v.vel.x -= nx * into;
      v.vel.z -= nz * into;
    }
  }
}

export function updateVehicles(s: SimState, intents: Map<number, Intent>): void {
  for (const p of s.players) {
    if (p.downUntil === null && intents.get(p.id)?.use) toggle(s, p);
  }

  for (const r of s.vehicleRespawns) {
    if (s.tick >= r.at) addVehicle(s, r.kind, fightSpots(s).vehicles[r.spot], r.spot);
  }
  s.vehicleRespawns = s.vehicleRespawns.filter(r => s.tick < r.at);

  s.vehicles = s.vehicles.filter(v => {
    const driver = v.driverId !== null ? s.players.find(p => p.id === v.driverId) : undefined;
    drive(s, v, driver, driver ? intents.get(driver.id) : undefined);
    keepOutOfBosses(s, v);
    if (driver) driver.pos = { ...v.pos };
    if (v.hp > 0 && v.fuel > 0) return true;
    // a wrecked race kart is the race's business (it comes back at the last checkpoint)
    if (v.locked) return true;
    s.events.push({ type: 'kartDestroyed', pos: { ...v.pos } });
    if (driver) {
      leave(s, driver, v);
      driver.invulnUntil = Math.max(driver.invulnUntil, s.tick + KART.ejectInvulnTicks);
    }
    // a unicorn is a lucky find: it does not come back where it was
    if (v.kind !== 'unicorn') s.vehicleRespawns.push({ spot: v.spot, at: s.tick + KART.respawnTicks, kind: v.kind });
    return false;
  });
  maybeUnicorn(s);
}

/** Now and then a unicorn trots in at a free vehicle spot (one at a time, only where there are such spots). */
function maybeUnicorn(s: SimState): void {
  s.nextUnicornAt ??= s.tick + UNICORN.checkTicks;
  if (s.tick < s.nextUnicornAt) return;
  s.nextUnicornAt = s.tick + UNICORN.checkTicks;
  // (none in the Town: its one place to park is the police car's)
  if (s.run.stage !== 'floor' || s.map.id === 'waldsee' || s.vehicles.some(v => v.kind === 'unicorn') || s.rng.next() >= UNICORN.chance) return;
  const free = fightSpots(s).vehicles.map((pos, spot) => ({ pos, spot })).filter(x => !s.vehicles.some(v => dist(v.pos, x.pos) < 2));
  if (free.length === 0) return;
  const at = s.rng.pick(free);
  addVehicle(s, 'unicorn', at.pos, at.spot);
  s.events.push({ type: 'unicornAppeared', pos: { ...at.pos } });
}
