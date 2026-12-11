import { FLOORS } from '../sim/config/floors';
import type { Coin, Enemy, EnemyKind, EnemyState, SimState } from '../sim/types';

// new kinds go at the end, so older versions keep reading the ones they know
const KINDS: EnemyKind[] = ['blob', 'hunter', 'tank', 'splitter', 'splitling', 'shooter', 'bomber', 'rammer', 'swarmer', 'megaBlock', 'wormSegment', 'ghost', 'shielder', 'healer', 'teleporter', 'croc', 'monkey', 'trex', 'phantom', 'fish', 'shark', 'kraken', 'spiderling', 'witchling', 'astronaut', 'alien', 'ufo', 'snowman', 'elf', 'grantler', 'ruprecht'];
const STATES: EnemyState[] = ['move', 'windup', 'charge', 'stunned', 'fuse'];

/** an enemy as a flat array: most of a snapshot is enemies, and objects repeat every key name */
type PackedEnemy = number[];
/** id, x, z, value, expiresAt */
type PackedCoin = [number, number, number, number, number];

/** What a client needs to draw the game, play its sounds and show the HUD. */
export type SnapState = Omit<SnapFields, 'enemies' | 'coins'> & {
  enemies: PackedEnemy[];
  coins: PackedCoin[];
  mapId: string;
  /** monsters thrown by a vehicle, as [id, dir x, dir z, tiles left]: apart from the enemy rows, whose length older
   *  games read (they keep this as a field they never look at) */
  flung?: [number, number, number, number][];
};

type SnapFields = Pick<
  SimState,
  | 'tick'
  | 'players'
  | 'enemies'
  | 'projectiles'
  | 'areas'
  | 'mines'
  | 'coins'
  | 'crates'
  | 'offers'
  | 'towers'
  | 'nests'
  | 'blasts'
  | 'vehicles'
  | 'powerups'
  | 'jetpacks'
  | 'bubbles'
  | 'credits'
  | 'alarm'
  | 'elevatorOpen'
  | 'score'
  | 'phase'
  | 'look'
  | 'stats'
  | 'run'
  | 'theme'
  | 'boss'
  | 'versus'
  | 'countdown'
  | 'heart'
  | 'bosses'
  | 'eggs'
  | 'webs'
  | 'mini'
>;

function packEnemy(e: Enemy): PackedEnemy {
  return [
    e.id, KINDS.indexOf(e.kind), e.pos.x, e.pos.z, e.hp, e.maxHp, e.radius, e.elite ? 1 : 0, STATES.indexOf(e.state),
    e.stateUntil, e.dir.x, e.dir.z, e.slowUntil, e.frozenUntil, e.stuckUntil, e.chargeLeft, e.hordeId ?? -1,
    // (only a shark in mid-leap: where it comes from and goes to, and from when to when)
    ...(e.leap ? [e.leap.from.x, e.leap.from.z, e.leap.to.x, e.leap.to.z, e.leap.at, e.leap.until] : []),
    // (only the helicopter's body, which never leaps: one number more says that it flies, high or low)
    ...(e.fly && !e.leap ? [e.fly === 'high' ? 1 : 2] : []),
  ];
}

function unpackEnemy(a: PackedEnemy): Enemy {
  return {
    id: a[0],
    kind: KINDS[a[1]],
    pos: { x: a[2], z: a[3] },
    hp: a[4],
    maxHp: a[5],
    speed: 0,
    radius: a[6],
    elite: a[7] === 1,
    state: STATES[a[8]],
    stateUntil: a[9],
    dir: { x: a[10], z: a[11] },
    slowUntil: a[12],
    frozenUntil: a[13],
    stuckUntil: a[14],
    chargeLeft: a[15],
    hordeId: a[16] < 0 ? null : a[16],
    knock: { x: 0, z: 0 },
    cooldownUntil: 0,
    ramHitUntil: 0,
    chill: 0,
    slamUntil: 0,
    ...(a.length === 18 ? { fly: a[17] === 1 ? ('high' as const) : ('low' as const) } : {}),
    ...(a.length > 18 ? { leap: { from: { x: a[17], z: a[18] }, to: { x: a[19], z: a[20] }, at: a[21], until: a[22] } } : {}),
  };
}

const packCoin = (c: Coin): PackedCoin => [c.id, c.pos.x, c.pos.z, c.value, c.expiresAt];
const unpackCoin = (a: PackedCoin): Coin => ({ id: a[0], pos: { x: a[1], z: a[2] }, value: a[3], expiresAt: a[4] });

const round = (_key: string, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0) : v);


/** Strips what clients never use (knockback, timers of other systems) and rounds numbers to keep packets small. */
export function encodeSnapshot(s: SimState): SnapState {
  const snap: SnapState = {
    tick: s.tick,
    players: s.players,
    enemies: s.enemies.map(packEnemy),
    ...(s.enemies.some(e => e.flung) ? { flung: s.enemies.filter(e => e.flung).map(e => [e.id, e.flung!.dir.x, e.flung!.dir.z, e.flung!.left] as [number, number, number, number]) } : {}),
    projectiles: s.projectiles.map(p => ({ ...p, hitIds: [] })),
    areas: s.areas,
    mines: s.mines,
    coins: s.coins.map(packCoin),
    crates: s.crates,
    offers: s.offers,
    towers: s.towers,
    nests: s.nests,
    blasts: s.blasts,
    vehicles: s.vehicles,
    powerups: s.powerups,
    jetpacks: s.jetpacks,
    bubbles: s.bubbles,
    credits: s.credits,
    alarm: s.alarm,
    elevatorOpen: s.elevatorOpen,
    score: s.score,
    phase: s.phase,
    look: s.look,
    stats: { ...s.stats, samples: [] },
    run: s.run,
    boss: s.boss,
    theme: s.theme,
    // the match: scores, the king zone, the cubes, the coin-op rule
    versus: s.versus,
    countdown: s.countdown,
    heart: s.heart,
    bosses: s.bosses,
    eggs: s.eggs,
    webs: s.webs,
    mini: s.mini,
    mapId: s.map.id,
  };
  return snap;
}

/** a number as `round` and JSON.stringify would write it */
const num = (v: number): string => (Number.isInteger(v) ? String(v) : Number.isFinite(v) ? String(Math.round(v * 100) / 100) : '0');
/** rows of numbers as JSON, written by hand: the enemies and coins are most of a snapshot, and a replacer that
 *  is called for every one of their numbers costs as much as the simulation step itself */
const rows = (list: number[][]): string => {
  let out = '[';
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    out += i ? ',[' : '[';
    for (let j = 0; j < a.length; j++) out += j ? ',' + num(a[j]) : num(a[j]);
    out += ']';
  }
  return out + ']';
};
/** stands where the hand-written rows go */
const ENEMY_ROWS = '\u0001enemies', COIN_ROWS = '\u0001coins';

/** The whole snap message as one string, numbers rounded on the way (one pass, sent to every client). */
export function serializeSnapshot(s: SimState, events: unknown[]): string {
  const state = encodeSnapshot(s);
  const json = JSON.stringify({ type: 'snap', state: { ...state, enemies: ENEMY_ROWS, coins: COIN_ROWS }, events }, round);
  // (found by their keys: a text inside the snapshot, a player's name say, has its quotes escaped and cannot look like one)
  return json.replace(`"enemies":${JSON.stringify(ENEMY_ROWS)}`, () => `"enemies":${rows(state.enemies)}`).replace(`"coins":${JSON.stringify(COIN_ROWS)}`, () => `"coins":${rows(state.coins)}`);
}

/** Puts a snapshot into the client's view of the game. Older snapshots than the one shown are ignored. */
export function applySnapshot(view: SimState, snap: SnapState): boolean {
  if (snap.tick <= view.tick && view.tick > 0) return false;
  const { mapId, flung, ...rest } = snap;
  // a new floor: clients know every map by its id
  if (mapId !== view.map.id && typeof mapId === 'string' && Object.hasOwn(FLOORS, mapId)) view.map = FLOORS[mapId].map;
  Object.assign(view, rest, { enemies: snap.enemies.map(unpackEnemy), coins: snap.coins.map(unpackCoin) });
  for (const [id, x, z, left] of flung ?? []) {
    const e = view.enemies.find(o => o.id === id);
    if (e) e.flung = { dir: { x, z }, left };
  }
  return true;
}
