import { dropLoot } from './enemies';
import { enterRace } from './race';
import { enterLane, resumeLane } from './lane';
import { enterMaze } from './maze';
import { CREDIT_BONUS, PAR_SECONDS, TIME_BONUS_PER_SECOND } from '../config/balance';
import { floorDef, FLOORS } from '../config/floors';
import { TICK_RATE, type Intent, type RunMode, type SimState } from '../types';
import { spawnPoint, backIn } from './coop';
import { setupFloor } from './nests';
import { enterShaft } from './shaft';
import { buy, openShop, shopDone } from './shop';

/** points for every floor cleared in a run */
export const FLOOR_BONUS = 1000;

export function initRun(s: SimState, mode: RunMode, floors: string[], between?: Between[]): void {
  s.run = { mode, floors, floor: 0, stage: 'floor', stageUntil: 0, shop: null, ...(mode === 'run' ? { between: between ?? betweenOf(s.seed, floors.length) } : {}) };
  s.theme = floorDef(s.map.id)?.theme ?? 'plaza';
}

/**
 * Where a run stands, for the display: on floor `n` of its floors (the shop counts to the floor before it), or in
 * game `n` of the games between them (one after every floor but the last). Both totals come from the run's own
 * list of floors.
 */
export function runProgress(s: SimState): { stage: 'floor' | 'between'; n: number; total: number } {
  const between = (s.run.stage !== 'floor' && s.run.stage !== 'shop') || !!s.run.side;
  return { stage: between ? 'between' : 'floor', n: s.run.floor + 1, total: s.run.floors.length - (between ? 1 : 0) };
}

/** How many floors of the run are done, out of how many it has. */
export function floorsCleared(s: SimState): { cleared: number; total: number } {
  return { cleared: s.run.floor + (s.phase === 'won' ? 1 : 0), total: s.run.floors.length };
}

/** The elevator was reached: the next stage of the run, or the end of it. */
/** what comes after floor i of a run, before the shop */
export type Between = 'race' | 'lane' | 'maze' | 'shaft' | 'town';
export const INTERMISSIONS: Between[] = ['race', 'lane', 'maze', 'shaft', 'town'];

/**
 * The games between the floors of a run: a different one after every floor, never the same twice (as long as
 * there are enough of them), in an order the seed picks, so every run is a little different.
 */
export function betweenOf(seed: number, floors: number, without: Between[] = []): Between[] {
  const pool = INTERMISSIONS.filter(g => !without.includes(g));
  // a shuffle of its own from the seed, so the run's other random numbers stay as they were
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0;
  for (let i = pool.length - 1; i > 0; i--) {
    x = (Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0;
    const j = x % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return Array.from({ length: Math.max(0, floors - 1) }, (_, i) => pool[i % pool.length]);
}

export function floorCleared(s: SimState): void {
  // the Town was the game between two floors: on to the shop, the run's floor stays the same
  if (s.run.side) {
    s.run.side = false;
    backIn(s);
    openShop(s);
    return;
  }
  const multi = s.run.mode === 'run' || s.run.mode === 'bossrush';
  const last = !multi || s.run.floor >= s.run.floors.length - 1;
  const seconds = s.tick / TICK_RATE;
  if (last) {
    // lives left count as the team's average, so a bigger team does not score more for them
    s.score += Math.round(s.credits / Math.max(1, s.players.length)) * CREDIT_BONUS + Math.round(Math.max(0, PAR_SECONDS - seconds) * TIME_BONUS_PER_SECOND);
    if (multi) s.score += FLOOR_BONUS;
    s.phase = 'won';
    s.events.push({ type: 'gameWon', score: s.score });
    return;
  }
  s.score += FLOOR_BONUS;
  s.events.push({ type: 'floorCleared', floor: s.run.floor });
  // the floor is done: whoever was out is back, with one life, for the game between the floors and the next floor
  backIn(s);
  // (the games between the floors hand out what they like)
  s.eliteCrates = undefined;
  // a hidden heart nobody found stays behind
  s.heart = null;
  // Boss Rush: no games in between, just the shop before the next boss
  if (s.run.mode === 'bossrush') {
    openShop(s);
    return;
  }
  // between floors: a different game each time (the shaft ride where nothing else is planned yet)
  const next = (s.run.between ?? betweenOf(s.seed, s.run.floors.length))[s.run.floor];
  if (next === 'race') enterRace(s);
  else if (next === 'town') enterTown(s);
  else if (next === 'lane') enterLane(s);
  else if (next === 'maze') enterMaze(s);
  else enterShaft(s);
}

/** Sets up floor `index` of the run; players keep their weapons, perks, coins and the team its credits. */
export function enterFloor(s: SimState, index: number): void {
  s.run.floor = index;
  s.run.side = false;
  enterMap(s, FLOORS[s.run.floors[index]]);
  s.events.push({ type: 'floorStart', floor: index, mapId: s.map.id });
}

/**
 * The Town as the game between two floors: a boss fight in the streets round the Hochstatt. It is set up like a
 * floor, and when its elevator is reached the shop opens (see floorCleared).
 */
export function enterTown(s: SimState): void {
  s.run.side = true;
  enterMap(s, FLOORS.waldsee);
  s.events.push({ type: 'floorStart', floor: s.run.floor, mapId: s.map.id });
}

function enterMap(s: SimState, def: (typeof FLOORS)[string]): void {
  s.map = def.map;
  s.theme = def.theme;
  s.run.stage = 'floor';
  s.run.shop = null;
  // (a Frostgrantler still out with his haul gives it back before the floor is left behind)
  for (const e of s.enemies) if (e.loot) dropLoot(s, e);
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
  s.witchlingsWait = false;
  s.players.forEach((p, i) => {
    p.pos = spawnPoint(s, s.players.slice(0, i).map(o => o.pos));
    p.safePoint = { ...p.pos };
    p.vehicleId = null;
    p.flying = false;
    // off any wall top or ladder of the floor before
    p.perched = false;
    p.climb = null;
    p.descent = 0;
    // a jetpack is only for the floor it was found on
    p.jetpack = false;
    p.jetFuel = 0;
    p.air = 0;
    p.dashTicks = 0;
    p.flung = undefined;
    p.plantTicks = 0;
    p.reviveUntil = null;
    p.reviveProgress = 0;
    if (p.downUntil !== null) {
      p.downUntil = null;
      p.hp = p.maxHp;
    }
    p.invulnUntil = s.tick + 120;
  });
  // whoever went out in the game between the floors is back for the new floor, with one life
  backIn(s);
  setupFloor(s);
}

/** Between floors: the shop (the shaft ride comes before it). */
export function updateRunStage(s: SimState, intents: Map<number, Intent>): void {
  if (s.run.stage !== 'shop') return;
  for (const p of s.players) {
    const it = intents.get(p.id);
    if (!it) continue;
    for (const i of it.buy) buy(s, p, i);
    if (it.ready && !s.run.shop!.ready.includes(p.id)) s.run.shop!.ready.push(p.id);
  }
  if (!shopDone(s)) return;
  // Lane Defense as a mode of its own: back to the lane, as it was left
  if (s.run.mode === 'lane') resumeLane(s);
  else enterFloor(s, s.run.floor + 1);
}
