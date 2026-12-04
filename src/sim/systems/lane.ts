import { ENEMY_CAP } from '../config/balance';
import { floorLane, laneCore } from '../config/floor-lane';
import { floorDef } from '../config/floors';
import { TICK_RATE, type EnemyKind, type LaneState, type SimState } from '../types';
import { dist } from '../util';
import { backIn, hordeScale, loseGame, spawnPoint } from './coop';
import { spawnEnemy } from './enemies';
import { openShop } from './shop';

export const LANE = {
  /** 90 seconds */
  ticks: 90 * TICK_RATE,
  coreHp: 100,
  /** how much of the cabinet a monster takes when it gets there */
  leak: { blob: 5, hunter: 5, splitter: 8, splitling: 2, tank: 20, shooter: 6, bomber: 15, rammer: 15, swarmer: 3, shielder: 10, healer: 6, teleporter: 8, croc: 25, monkey: 10, trex: 35, phantom: 8 } as Partial<Record<EnemyKind, number>>,
  waveTicks: 4.5 * TICK_RATE,
  /** a minigame should keep you busy on any difficulty: waves never shrink below this share */
  minScale: 0.85,
  /** coins for a cabinet at full health (less for a damaged one), and a bonus for a perfect defence */
  rewardCoins: 80,
  perfectBonus: 40,
  reach: 1.4,
  /**
   * Lane Defense as a mode of its own: the waves never stop. The first sets off soon after GO, the next ones
   * `gap` apart (a little less each wave, down to `gapMin`), and sooner when the lane is clear. After every
   * `shopEvery` waves, once that wave is beaten, the shop opens. Every tenth wave has a heavy one at its head.
   */
  endless: {
    firstTicks: 3 * TICK_RATE,
    gapTicks: 8 * TICK_RATE,
    gapMinTicks: 4 * TICK_RATE,
    gapStepTicks: Math.round(0.15 * TICK_RATE),
    /** the lane is clear: the next wave comes this soon */
    clearTicks: 2 * TICK_RATE,
    /** after the shop */
    resumeTicks: 3 * TICK_RATE,
    /** the last wave before the shop is beaten: this long to pick up its coins before the shop opens */
    shopGraceTicks: 3 * TICK_RATE,
    shopEvery: 5,
    bigEvery: 10,
    /** monsters come out at the top this many at a time, this often */
    trickle: 2,
    trickleTicks: 12,
    /** points for every wave that sets off, times its number */
    wavePoints: 25,
  },
};

/** each wave has a flavour, so no two in a row look alike: a rush, a wall, a firing line, ... */
const FLAVOURS: EnemyKind[][] = [
  ['blob', 'blob', 'hunter'],
  ['swarmer', 'swarmer', 'hunter'],
  ['splitter', 'blob', 'blob'],
  ['shooter', 'blob', 'hunter'],
  ['tank', 'blob', 'blob', 'blob'],
  ['rammer', 'hunter', 'swarmer'],
  ['bomber', 'blob', 'splitter'],
  ['shielder', 'shielder', 'blob'],
  ['healer', 'tank', 'blob', 'blob'],
  ['teleporter', 'hunter', 'blob'],
  ['monkey', 'blob', 'blob', 'hunter'],
  ['phantom', 'phantom', 'blob'],
];

/** what a wave is made of: more and tougher monsters as the defence goes on, in a mix (heaviest last) */
export function laneWave(n: number): EnemyKind[] {
  const flavour = FLAVOURS[n % FLAVOURS.length];
  const size = 6 + Math.floor(n * 1.2);
  const out: EnemyKind[] = [];
  for (let i = 0; i < size; i++) out.push(flavour[i % flavour.length]);
  // later waves bring an extra heavy one
  if (n >= 8) out.push('tank');
  if (n >= 10) out.push('croc');
  if (n >= 12) out.push('bomber', 'rammer');
  if (n >= 14) out.push('trex');
  return out;
}

/** Lane Defense between two floors: hold one long lane for 90 seconds and keep the arcade cabinet alive. */
export function enterLane(s: SimState): void {
  const own = s.run.mode === 'lane';
  s.run.stage = 'lane';
  // (as a mode of its own it lasts until the cabinet falls, on the lane it was started on)
  s.run.stageUntil = own ? Number.MAX_SAFE_INTEGER : s.tick + LANE.ticks;
  s.run.lane = own ? { coreHp: LANE.coreHp, waves: 0, nextAt: s.tick + LANE.endless.firstTicks, queue: [] } : { coreHp: LANE.coreHp, waves: 0 };
  if (!own || floorDef(s.map.id)?.kind !== 'lane') s.map = floorLane;
  s.theme = floorDef(s.map.id)?.theme ?? 'lane';
  // (the arcade hall of the straight lane at night; the lanes in a world's look in its daylight)
  s.look = s.theme === 'lane' ? 'night' : 'day';
  s.enemies = [];
  s.hordes = [];
  s.projectiles = [];
  s.areas = [];
  s.mines = [];
  s.coins = [];
  s.crates = [];
  s.offers = [];
  s.towers = [];
  s.nests = [];
  s.boss = null;
  s.blasts = [];
  s.vehicles = [];
  s.vehicleRespawns = [];
  s.powerups = [];
  s.jetpacks = [];
  s.bubbles = [];
  s.flow = null;
  s.elevatorOpen = false;
  s.nextPowerupAt = s.tick + 10 * TICK_RATE;
  s.players.forEach((p, i) => {
    p.pos = spawnPoint(s, s.players.slice(0, i).map(o => o.pos));
    p.safePoint = { ...p.pos };
    p.vehicleId = null;
    p.flying = false;
    p.jetpack = false;
    p.jetFuel = 0;
    p.air = 0;
    p.plantTicks = 0;
    if (p.downUntil !== null) {
      p.downUntil = null;
      p.hp = p.maxHp;
    }
    p.reviveUntil = null;
    p.reviveProgress = 0;
    p.invulnUntil = s.tick + 120;
  });
}

export function updateLane(s: SimState): void {
  const lane = s.run.lane;
  if (s.run.stage !== 'lane' || !lane) return;

  // monsters that reach the cabinet take a bite out of it and are gone
  const core = laneCore(s.map);
  for (const e of s.enemies) {
    if (e.hp <= 0 || dist(e.pos, core) > LANE.reach + e.radius) continue;
    lane.coreHp = Math.max(0, lane.coreHp - (LANE.leak[e.kind] ?? 5));
    e.hp = 0;
    s.events.push({ type: 'laneLeak', pos: { ...e.pos }, coreHp: lane.coreHp });
  }
  s.enemies = s.enemies.filter(e => e.hp > 0);

  if (s.run.mode === 'lane') {
    updateEndless(s, lane);
    return;
  }
  if (lane.coreHp <= 0 || s.tick >= s.run.stageUntil) {
    finishLane(s);
    return;
  }

  const elapsed = LANE.ticks - (s.run.stageUntil - s.tick);
  if (elapsed % LANE.waveTicks === 0) {
    const n = lane.waves++;
    const kinds = laneWave(n);
    // fewer on easy settings, but never just the first few (that used to leave only blobs)
    const count = Math.max(3, Math.round(kinds.length * Math.max(LANE.minScale, hordeScale(s))));
    for (let i = 0; i < count && s.enemies.length < ENEMY_CAP; i++) {
      const kind = kinds[Math.floor((i * kinds.length) / count)];
      const from = s.map.waypoints[i % s.map.waypoints.length];
      // the last waves come with an elite at the back
      const elite = n >= 10 && i === count - 1;
      spawnEnemy(s, kind, { x: from.x + s.rng.range(-1, 1), z: from.z + s.rng.range(0, 2) }, { elite });
    }
  }
}

/** what wave `n` (from 0) of the mode of its own brings: the minigame's waves, ever bigger, with more elites and a heavy one at the head of every tenth */
export function endlessWave(s: SimState, n: number): { kind: EnemyKind; elite: boolean }[] {
  const kinds = laneWave(n);
  const count = Math.max(3, Math.round(kinds.length * Math.max(LANE.minScale, hordeScale(s))));
  // from wave 11 on the last one is an elite, from 21 every fifth, from 31 every third
  const every = n >= 30 ? 3 : n >= 20 ? 5 : 0;
  const out = Array.from({ length: count }, (_, i) => ({ kind: kinds[Math.floor((i * kinds.length) / count)], elite: (n >= 10 && i === count - 1) || (every > 0 && i % every === every - 1) }));
  // every tenth wave: heavy ones in front, more of them the further the defence has come
  if ((n + 1) % LANE.endless.bigEvery === 0) {
    const heavy: EnemyKind[] = ['croc', 'trex', 'tank', 'rammer'];
    const big = Array.from({ length: (n + 1) / LANE.endless.bigEvery }, (_, i) => ({ kind: heavy[i % heavy.length], elite: true }));
    out.unshift(...big);
  }
  return out;
}

/** the mode of its own: waves without end, the shop every few, the game lost with the cabinet */
function updateEndless(s: SimState, lane: LaneState): void {
  if (lane.coreHp <= 0) {
    loseGame(s);
    return;
  }
  const E = LANE.endless;
  const queue = (lane.queue ??= []);
  // the wave comes out at the top a few at a time, from the lane's starting points in turn
  if (queue.length > 0 && s.tick % E.trickleTicks === 0) {
    for (let i = 0; i < E.trickle && queue.length > 0 && s.enemies.length < ENEMY_CAP; i++) {
      const next = queue.shift()!;
      const from = s.map.waypoints[(lane.waves * 7 + queue.length) % s.map.waypoints.length];
      spawnEnemy(s, next.kind, { x: from.x + s.rng.range(-1, 1), z: from.z + s.rng.range(0, 1.5) }, { elite: next.elite });
    }
  }
  const clear = queue.length === 0 && s.enemies.length === 0;
  if (lane.shopNext) {
    // the last wave before the shop is beaten: a moment to pick up its coins, then the shop opens
    if (!clear) {
      lane.nextAt = Number.MAX_SAFE_INTEGER;
      return;
    }
    if (lane.nextAt === Number.MAX_SAFE_INTEGER) lane.nextAt = s.tick + E.shopGraceTicks;
    if (s.tick < (lane.nextAt ?? 0)) return;
    openLaneShop(s, lane);
    return;
  }
  const at = lane.nextAt ?? s.tick;
  // the lane is clear: no need to wait for the clock
  if (clear && at - s.tick > E.clearTicks) lane.nextAt = s.tick + E.clearTicks;
  if (s.tick < (lane.nextAt ?? s.tick)) return;
  const n = lane.waves++;
  queue.push(...endlessWave(s, n));
  s.score += E.wavePoints * (n + 1);
  s.events.push({ type: 'laneWave', n: n + 1, big: (n + 1) % E.bigEvery === 0 });
  if ((n + 1) % E.shopEvery === 0) lane.shopNext = true;
  else lane.nextAt = s.tick + Math.max(E.gapMinTicks, E.gapTicks - E.gapStepTicks * n);
}

/**
 * The mode of its own: the shop between the waves. What still lies on the lane goes to whoever is nearest (the
 * shop's clock would let it run out), whoever is down gets up, and whoever is out comes back with one life, as
 * between two floors of a run.
 */
function openLaneShop(s: SimState, lane: LaneState): void {
  lane.shopNext = false;
  lane.nextAt = Number.MAX_SAFE_INTEGER;
  const standing = s.players.filter(p => !p.out);
  for (const c of s.coins) {
    const p = (standing.length ? standing : s.players).reduce((a, b) => (dist(b.pos, c.pos) < dist(a.pos, c.pos) ? b : a));
    p.coins += c.value;
    p.stats.coins += c.value;
  }
  s.coins = [];
  // (power-ups would run out in the shop as well: they go, new ones come)
  s.powerups = [];
  backIn(s);
  for (const p of s.players) {
    if (p.downUntil !== null) {
      p.downUntil = null;
      p.hp = p.maxHp;
    }
    p.reviveUntil = null;
    p.reviveProgress = 0;
  }
  // (the shop's prices go up with every visit, as they do floor by floor in a run)
  s.run.floor = Math.floor(lane.waves / LANE.endless.shopEvery) - 1;
  openShop(s);
}

/** the mode of its own: back to the lane after the shop, the next wave soon */
export function resumeLane(s: SimState): void {
  const lane = s.run.lane;
  s.run.stage = 'lane';
  s.run.shop = null;
  s.run.stageUntil = Number.MAX_SAFE_INTEGER;
  s.nextPowerupAt = s.tick + 10 * TICK_RATE;
  for (const p of s.players) p.invulnUntil = Math.max(p.invulnUntil, s.tick + 120);
  if (lane) lane.nextAt = s.tick + LANE.endless.resumeTicks;
}

function finishLane(s: SimState): void {
  const lane = s.run.lane!;
  const coreLeft = lane.coreHp / LANE.coreHp;
  const coins = coreLeft > 0 ? Math.round(LANE.rewardCoins * coreLeft) + (coreLeft === 1 ? LANE.perfectBonus : 0) : 0;
  for (const p of s.players) p.coins += coins;
  s.events.push({ type: 'laneEnd', coreLeft, coins });
  s.enemies = [];
  s.projectiles = [];
  s.areas = [];
  s.towers = [];
  s.run.lane = null;
  if (s.run.mode !== 'run') {
    s.phase = 'won';
    s.events.push({ type: 'gameWon', score: s.score });
    return;
  }
  openShop(s);
}
