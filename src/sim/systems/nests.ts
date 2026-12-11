import { knockDown } from './player';
import { clearSpot } from './ground';
import { WALDSEE_FIRE } from '../config/floor-waldsee';
import {
  ALARM_MAX,
  ALARM_SIZE_STEP,
  ALARM_TICKS,
  DOUBLE_RUSH_ALARM,
  GUARD_FACTOR,
  ENEMY_CAP,
  FIRST_RUSH_TICKS,
  HOLD_RADIUS,
  HOLD_TICKS,
  NEST_BLAST,
  NEST_SPAWN_TICKS,
  NESTS_PER_FLOOR,
  OVERLOAD_RUSH_TICKS,
  PLANT_RANGE,
  PLANT_TICKS,
  ROAMING_HORDES,
  RUSH_BASE_SIZE,
  RUSH_INTERVAL_TICKS,
  RUSH_SIZE_PER_ALARM,
  START_CLEAR_RADIUS,
  TWIN_BOSS,
} from '../config/balance';
import { DIFFICULTY } from '../config/difficulty';
import { BOSS_RUSH, floorDef } from '../config/floors';
import { BLOCKS_WALKER, isFree, type FloorMap } from '../map/tilemap';
import type { Intent, Nest, SimState, Vec2 } from '../types';
import { allBosses, dist } from '../util';
import { dropCoins, explode } from './combat';
import { spawnBoss, startBrawl, startUnaware } from './boss';
import { enterRace } from './race';
import { enterLane } from './lane';
import { enterMaze } from './maze';
import { NEST_CRATE_EVERY, placeStartCrates } from './offers';
import { POWERUP } from './powerups';
import { placeStartJetpack } from './rare';
import { placeStartKarts } from './vehicles';
import { placeHiddenHeart } from './heart';
import { planWildBoss, releaseWildBoss } from './wild-boss';
import { HORDE_COMPS, hordeMembers, MOON_COMPS, spawnHorde, WINTER_COMPS, type HordeComp } from './hordes';
import { startLook } from './daytime';
import { spreadWitchlings } from './witch';

const eliteBonus = (s: SimState) => floorDef(s.map.id)?.eliteBonus ?? 0;


function alarmTicks(s: SimState): number {
  return Math.round(ALARM_TICKS / DIFFICULTY[s.difficulty].alarmSpeed);
}

function shuffled<T>(s: SimState, list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(s.rng.next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Roaming horde mixes get nastier as the alarm rises. */
function roamingComp(s: SimState, scale = 1): HordeComp {
  const names = ['blobSwarm', 'hunterPack', 'mixed', 'shieldWall', 'boomSquad', 'ramCrew', 'shieldLine', 'fieldMedic', 'blinkers', 'haunting'];
  // the big ones only show up once the alarm has risen
  // the jungle is home to the crocodiles and monkeys: they turn up there from the start
  if (s.alarm.level >= 2 || s.map.id === 'jungle') names.push('jungle');
  if (s.map.id === 'jungle') names.push('jungle');
  if (s.alarm.level >= 3) names.push('rexHunt');
  if (s.map.id === 'moon') names.push(...MOON_COMPS, ...MOON_COMPS);
  // (in the village its own: the snowmen, the elves and the Frostgrantler, and hardly anything else)
  if (s.map.id === 'winter') names.splice(0, names.length, ...WINTER_COMPS, ...WINTER_COMPS, ...WINTER_COMPS, 'mixed');
  const factor = (1 + ALARM_SIZE_STEP * s.alarm.level) * scale;
  return HORDE_COMPS[s.rng.pick(names)].map(g => ({ kind: g.kind, count: Math.ceil(g.count * factor) }));
}

/** A rush horde of exactly `size` enemies; higher alarm levels mix in the dangerous kinds. */
function rushComp(s: SimState, size: number): HordeComp {
  const level = s.alarm.level;
  const special = level % 2 === 1 ? 'rammer' : 'bomber';
  const specials = Math.min(3, Math.floor(size / 5));
  const shooters = Math.floor(size / 4);
  const hunters = Math.floor((size - specials - shooters) / 2);
  const comp: HordeComp = [
    { kind: 'blob', count: size - specials - shooters - hunters },
    { kind: 'hunter', count: hunters },
    { kind: 'shooter', count: shooters },
  ];
  comp.push({ kind: special, count: specials });
  // (on the Moon its aliens shoot and its saucers swoop instead)
  if (s.map.id === 'moon') for (const g of comp) g.kind = g.kind === 'shooter' ? 'alien' : g.kind === 'hunter' ? 'ufo' : g.kind;
  // (in the village its snowmen throw, its elves run and the Frostgrantler comes along instead)
  if (s.map.id === 'winter') for (const g of comp) g.kind = g.kind === 'shooter' ? 'snowman' : g.kind === 'hunter' || g.kind === 'blob' ? 'elf' : g.kind === 'bomber' || g.kind === 'rammer' ? 'grantler' : g.kind;
  return comp.filter(g => g.count > 0);
}

const compSize = (comp: HordeComp) => comp.reduce((n, g) => n + g.count, 0);

function canSpawn(s: SimState, comp: HordeComp): boolean {
  return s.enemies.length + compSize(comp) <= ENEMY_CAP;
}

/** Fills a fresh floor: which nest spots are used, their first hordes, and a few roaming hordes. */
export function setupFloor(s: SimState): void {
  // all timers count from now: later floors start long after tick 0
  s.alarm = { level: 0, nextAt: s.tick + alarmTicks(s) };
  s.boss = null;
  // (twins of the floor before; a brawl keeps its list)
  if (!s.brawl) delete s.bosses;
  s.eggs = [];
  s.webs = [];
  s.mini = null;
  s.wild = null;
  s.heart = null;
  s.logoEgg = null;
  // (only a nest floor of the Tower Run or a single floor rations its crates)
  s.eliteCrates = undefined;
  const def = floorDef(s.map.id);
  if (def?.kind === 'maze') {
    // the Glitch Maze played on its own
    s.alarm.nextAt = Number.MAX_SAFE_INTEGER;
    enterMaze(s);
    return;
  }
  if (def?.kind === 'lane') {
    // Lane Defense played on its own
    s.alarm.nextAt = Number.MAX_SAFE_INTEGER;
    enterLane(s);
    return;
  }
  if (def?.kind === 'race') {
    // the Kart Rally played on its own
    s.alarm.nextAt = Number.MAX_SAFE_INTEGER;
    enterRace(s);
    return;
  }
  if (s.run.mode === 'brawl') {
    // Boss Brawl: no nests, no alarm, just the bosses coming in waves
    s.alarm.nextAt = Number.MAX_SAFE_INTEGER;
    s.nests = [];
    startBrawl(s);
    placeStartCrates(s);
    placeStartKarts(s);
    s.nextPowerupAt = s.tick + POWERUP.firstTicks;
    startLook(s);
    return;
  }
  // Boss Rush: every floor is a boss fight, whatever map it is on
  const rushBoss = s.run.mode === 'bossrush' ? BOSS_RUSH[s.run.floor]?.boss : undefined;
  if (def?.kind === 'boss' || rushBoss) {
    // a boss floor: no nests, no rising alarm, just the boss and a few helpers
    s.alarm.nextAt = Number.MAX_SAFE_INTEGER;
    s.nests = [];
    // (the Town has its own boss, whatever the run's floors have, and she appears at the fire beside the fountain)
    const town = !rushBoss && s.map.id === 'waldsee';
    const kind = rushBoss ?? (town ? undefined : s.run.bosses?.[s.run.floor]) ?? def!.boss!;
    if (s.players.length >= TWIN_BOSS.players && !s.versus) {
      // a big team meets it twice, each with less health: more to dodge, not just more to shoot off
      s.bosses = [];
      spawnBoss(s, kind, town ? WALDSEE_FIRE : undefined, TWIN_BOSS.share);
      const first = s.bosses[0].lastPos;
      spawnBoss(s, kind, { x: first.x + (first.x < s.map.w / 2 ? TWIN_BOSS.apart : -TWIN_BOSS.apart), z: first.z }, TWIN_BOSS.share);
    } else spawnBoss(s, kind, town ? WALDSEE_FIRE : undefined);
    // (it has not seen anyone yet: it wanders until it does)
    for (const b of allBosses(s)) startUnaware(s, b);
    // (and little witches walk its streets, to be squashed as well before the elevator opens)
    if (town) spreadWitchlings(s, WALDSEE_FIRE);
    // (the Boss Rush has nothing but crates and the shop to arm the team; a boss floor of the run is frugal)
    placeStartCrates(s, rushBoss ? undefined : DIFFICULTY[s.difficulty].crates.start);
    placeStartKarts(s);
    s.nextPowerupAt = s.tick + POWERUP.firstTicks;
    // (Angry Dominik comes at night, in a thunderstorm)
    startLook(s, rushBoss === 'dominik' ? 'night' : undefined);
    return;
  }
  const spots = shuffled(s, s.map.nestSpots).slice(0, NESTS_PER_FLOOR);
  s.nests = spots.map(spot => ({
    id: s.nextId++,
    spotId: spot.id,
    pos: { ...spot.pos },
    state: 'idle' as const,
    progress: 0,
    nextSpawnAt: s.tick + NEST_SPAWN_TICKS,
    nextRushAt: 0,
  }));
  for (const n of s.nests) spawnHorde(s, besideNest(s, n), roamingComp(s, GUARD_FACTOR));
  const far = shuffled(s, s.map.waypoints.filter(w => dist(w, s.map.spawn) > START_CLEAR_RADIUS + 3));
  for (const w of far.slice(0, ROAMING_HORDES)) spawnHorde(s, w, roamingComp(s), { eliteChance: 0.25 + eliteBonus(s) });
  startLook(s);
  s.eliteCrates = DIFFICULTY[s.difficulty].crates.elites;
  placeStartCrates(s, DIFFICULTY[s.difficulty].crates.start);
  placeStartKarts(s);
  placeStartJetpack(s);
  s.nextPowerupAt = s.tick + POWERUP.firstTicks;
  if (s.run.mode === 'run') placeHiddenHeart(s);
  planWildBoss(s);
}

function besideNest(s: SimState, n: Nest): Vec2 {
  const spot = s.map.nestSpots.find(x => x.id === n.spotId);
  const toward = spot?.entries[0] ?? s.map.spawn;
  const d = dist(n.pos, toward) || 1;
  return { x: n.pos.x + ((toward.x - n.pos.x) / d) * 3, z: n.pos.z + ((toward.z - n.pos.z) / d) * 3 };
}

function destroyNest(s: SimState, n: Nest): void {
  n.state = 'destroyed';
  s.events.push({ type: 'nestDestroyed', id: n.id, pos: { ...n.pos } });
  explode(s, n.pos, NEST_BLAST.radius, { enemy: NEST_BLAST.damage }, 'explosion');
  dropCoins(s, n.pos, NEST_BLAST.coins);
  // every nest leaves coins; in a run every second one a crate as well, the first one first
  const fallen = s.nests.filter(x => x.state === 'destroyed').length;
  if ((fallen - 1) % NEST_CRATE_EVERY === 0) s.crates.push({ id: s.nextId++, pos: { ...clearSpot(s, { x: n.pos.x, z: n.pos.z + 1.5 }) } });
  if (s.alarm.level > 0) {
    s.alarm.level--;
    s.events.push({ type: 'alarmChanged', level: s.alarm.level });
  }
  s.alarm.nextAt = s.tick + alarmTicks(s);
  for (const p of s.players) p.safePoint = { ...n.pos };
  if (s.nests.every(x => x.state === 'destroyed')) {
    // the doors open, but on some floors a wild boss now waits in front of them
    releaseWildBoss(s);
    s.elevatorOpen = true;
    s.events.push({ type: 'elevatorOpen' });
  }
}

const zoneCache = new Map<string, Set<number>>();

/** tile indices of a nest's hold zone: walkable tiles connected to the nest whose centre is within HOLD_RADIUS */
function zoneSet(map: FloorMap, pos: Vec2): Set<number> {
  const key = `${map.id}:${pos.x},${pos.z}`;
  let set = zoneCache.get(key);
  if (set) return set;
  set = new Set<number>();
  const start = Math.floor(pos.z) * map.w + Math.floor(pos.x);
  const queue = [start];
  set.add(start);
  while (queue.length > 0) {
    const i = queue.pop()!;
    const tx = i % map.w, tz = Math.floor(i / map.w);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = tx + ox, nz = tz + oz;
      if (nx < 0 || nz < 0 || nx >= map.w || nz >= map.h) continue;
      const j = nz * map.w + nx;
      if (set.has(j) || BLOCKS_WALKER(map.tiles[j]) || dist({ x: nx + 0.5, z: nz + 0.5 }, pos) > HOLD_RADIUS) continue;
      set.add(j);
      queue.push(j);
    }
  }
  zoneCache.set(key, set);
  return set;
}

export function zoneTiles(map: FloorMap, pos: Vec2): { tx: number; tz: number }[] {
  return [...zoneSet(map, pos)].map(i => ({ tx: i % map.w, tz: Math.floor(i / map.w) }));
}

/** whether a position stands in a nest's hold zone */
export function inZone(map: FloorMap, nestPos: Vec2, at: Vec2): boolean {
  const tx = Math.floor(at.x), tz = Math.floor(at.z);
  if (tx < 0 || tz < 0 || tx >= map.w || tz >= map.h) return false;
  return zoneSet(map, nestPos).has(tz * map.w + tx);
}

export function updateNests(s: SimState, intents: Map<number, Intent>): void {
  const alive = s.players.filter(p => p.downUntil === null);

  for (const p of s.players) {
    const nest = s.nests.find(n => n.state === 'idle' && dist(n.pos, p.pos) <= PLANT_RANGE);
    const planting = p.downUntil === null && p.vehicleId === null && nest !== undefined && intents.get(p.id)?.hold === true;
    if (!planting) {
      p.plantTicks = 0;
      continue;
    }
    p.plantTicks++;
    if (p.plantTicks >= PLANT_TICKS) {
      p.plantTicks = 0;
      nest.state = 'planted';
      nest.nextRushAt = s.tick + FIRST_RUSH_TICKS;
      s.events.push({ type: 'nestPlanted', id: nest.id });
    }
  }

  for (const n of s.nests) {
    if (n.state === 'idle') {
      if (s.tick < n.nextSpawnAt) continue;
      n.nextSpawnAt = s.tick + Math.round(NEST_SPAWN_TICKS / (1 + 0.25 * s.alarm.level));
      const comp = roamingComp(s);
      if (canSpawn(s, comp)) spawnHorde(s, besideNest(s, n), comp, { eliteChance: 0.15 + 0.05 * s.alarm.level + eliteBonus(s) });
    } else if (n.state === 'planted') {
      if (!alive.some(p => inZone(s.map, n.pos, p.pos))) {
        n.progress = Math.max(0, n.progress - 0.5);
        continue;
      }
      n.progress++;
      if (n.progress >= HOLD_TICKS) {
        destroyNest(s, n);
        continue;
      }
      // (the nest itself does nothing to whoever holds its zone: what comes for them are the rushes, and
      // those can be seen coming)
      if (s.tick >= n.nextRushAt) {
        n.nextRushAt = s.tick + RUSH_INTERVAL_TICKS;
        const entries = s.map.nestSpots.find(x => x.id === n.spotId)?.entries ?? [];
        const comp = rushComp(s, Math.round(RUSH_BASE_SIZE + RUSH_SIZE_PER_ALARM * s.alarm.level));
        const waves = s.alarm.level >= DOUBLE_RUSH_ALARM ? 2 : 1;
        const from = shuffled(s, entries).slice(0, waves);
        for (const entry of from) if (canSpawn(s, comp)) spawnHorde(s, entry, comp, { rush: true });
      }
    }
  }
}

/** Turns the roaming horde nearest to a living player into a hunting party. */
function sendHunters(s: SimState): void {
  const alive = s.players.filter(p => p.downUntil === null);
  if (alive.length === 0) return;
  const p = s.rng.pick(alive);
  let best: { horde: (typeof s.hordes)[number]; d: number } | null = null;
  for (const [id, list] of hordeMembers(s)) {
    const horde = s.hordes.find(h => h.id === id);
    if (!horde || horde.rush) continue;
    const d = Math.min(...list.map(e => dist(e.pos, p.pos)));
    if (!best || d < best.d) best = { horde, d };
  }
  if (best) {
    best.horde.rush = true;
    best.horde.aggro = true;
  }
}

/** what share of a boss's blow a tower takes */
export const BOSS_TOWER_SHARE = 0.5;

export function updateBlasts(s: SimState): void {
  // (the monsters that blasts move with, looked up once a tick)
  const followed = s.blasts.some(b => b.follow) ? new Map(s.enemies.filter(e => e.hp > 0).map(e => [e.id, e])) : null;
  s.blasts = s.blasts.filter(b => {
    if (s.tick < b.at) {
      // (one that moves with its monster: where it was from it, wherever it has got to)
      const by = b.follow && followed?.get(b.follow.id);
      if (by) {
        b.pos = { x: by.pos.x + b.follow!.dx, z: by.pos.z + b.follow!.dz };
        if (b.fling) b.fling.from = { ...by.pos };
      }
      // (a missile that steers: its ring creeps after its player, slower than they run, so running still gets away)
      const p = b.homing && s.players.find(q => q.id === b.homing!.target && q.downUntil === null && q.hp > 0);
      if (p) {
        const d = dist(b.pos, p.pos), step = Math.min(d, b.homing!.speed);
        const next = d > 1e-6 ? { x: b.pos.x + ((p.pos.x - b.pos.x) / d) * step, z: b.pos.z + ((p.pos.z - b.pos.z) / d) * step } : b.pos;
        // (not across a wall: round a corner it waits)
        if (isFree(s.map, next, 0.3, BLOCKS_WALKER)) b.pos = next;
      }
      return true;
    }
    const before = b.fling ? s.players.map(p => (p.downUntil === null ? p.hp : -1)) : [];
    // (a boss's blow hurts towers at half its strength: a stomp should not flatten a tower at once)
    explode(s, b.pos, b.radius, b.towers ? { player: b.damage, tower: b.damage * BOSS_TOWER_SHARE } : { player: b.damage }, 'explosion');
    if (b.bolt) s.events.push({ type: 'lightning', pos: { ...b.pos } });
    // a blast that flings (Angry Dominik's hammer) throws whoever it hurt away from where the blow came from:
    // they fly off over the next moments (see player.ts), and a wall stops the flight
    if (b.fling)
      s.players.forEach((p, i) => {
        if (before[i] < 0 || (p.hp >= before[i] && p.downUntil === null)) return;
        const dx = p.pos.x - b.fling!.from.x, dz = p.pos.z - b.fling!.from.z, d = Math.hypot(dx, dz);
        const dir = d > 1e-6 ? { x: dx / d, z: dz / d } : { x: 0, z: 1 };
        knockDown(s, p, dir, b.fling!.dist);
        s.events.push({ type: 'kartRam', pos: { ...p.pos } });
      });
    return false;
  });
}

export function updateAlarm(s: SimState): void {
  const max = ALARM_MAX;
  if (s.tick >= s.alarm.nextAt) {
    if (s.alarm.level < max) {
      s.alarm.level++;
      s.alarm.nextAt = s.tick + (s.alarm.level >= ALARM_MAX ? OVERLOAD_RUSH_TICKS * (s.alarm.level === ALARM_MAX ? 1 : 4) : alarmTicks(s));
      s.events.push({ type: 'alarmChanged', level: s.alarm.level });
      sendHunters(s);
    } else {
      sendHunters(s);
      // overload: hordes keep coming for the players until a nest falls
      s.alarm.nextAt = s.tick + OVERLOAD_RUSH_TICKS;
      const alive = s.players.filter(p => p.downUntil === null);
      if (alive.length > 0) {
        const p = s.rng.pick(alive);
        const spots = s.map.waypoints.filter(w => dist(w, p.pos) >= 15 && dist(w, p.pos) <= 30);
        const comp = rushComp(s, Math.round(RUSH_BASE_SIZE + RUSH_SIZE_PER_ALARM * ALARM_MAX));
        if (spots.length > 0 && canSpawn(s, comp)) spawnHorde(s, s.rng.pick(spots), comp, { rush: true });
      }
    }
  }
  // (the overload brings the night, whatever time of day the floor started at)
  s.look = s.alarm.level >= ALARM_MAX ? 'night' : (s.lookBase ?? 'day');
}
