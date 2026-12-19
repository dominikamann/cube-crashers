import type { FloorMap } from './map/tilemap';
import type { Rng } from './rng';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

export type Vec2 = { x: number; z: number };

export type EnemyKind =
  | 'blob'
  | 'hunter'
  | 'tank'
  | 'splitter'
  | 'splitling'
  | 'shooter'
  | 'bomber'
  | 'rammer'
  | 'swarmer'
  | 'megaBlock'
  | 'wormSegment'
  | 'ghost'
  | 'shielder'
  | 'healer'
  | 'teleporter'
  | 'croc'
  | 'monkey'
  | 'trex'
  | 'phantom'
  | 'fish'
  | 'shark'
  | 'kraken'
  | 'spiderling'
  | 'witchling'
  | 'astronaut'
  | 'alien'
  | 'ufo'
  | 'snowman'
  | 'elf'
  | 'grantler'
  | 'ruprecht';
export type WeaponKind =
  | 'pixelBlaster'
  | 'laserSword'
  | 'candyCannon'
  | 'hotdogSlinger'
  | 'joystickBoomerang'
  | 'discoBall'
  | 'bananaMine'
  | 'bomb'
  | 'flySwatter'
  | 'pixelRail'
  | 'bubbleWand'
  | 'magnetGlove'
  | 'yoyoLauncher';
export type TowerKind = 'laser' | 'popcorn' | 'frost' | 'tesla' | 'bumper' | 'medic';
export type PerkKind = 'speed' | 'dash' | 'magnet' | 'greed' | 'regen' | 'stomp';
export type ThemeId = 'plaza' | 'candy' | 'arena' | 'neon' | 'rooftop' | 'helipad' | 'uplink' | 'shaft' | 'race' | 'lane' | 'maze' | 'jungle' | 'servers' | 'underwater' | 'waldsee' | 'moon' | 'winter';
export type VehicleKind = 'kart' | 'roller' | 'hoverboard' | 'unicorn' | 'police';
export type RunMode = 'run' | 'quick' | 'versus' | 'bossrush' | 'brawl' | 'lane';
export type BossKind = 'megaBlock' | 'worm' | 'rex' | 'kraken' | 'rhino' | 'dominik' | 'spider' | 'witch' | 'heli' | 'ruprecht';
export type VersusMode = 'ffa' | 'team';
export type VersusRule = 'score' | 'rounds' | 'king' | 'capture' | 'gungame' | 'coinop' | 'conquest';
/** Coin-Op Chaos: the rule in force for the next 30 seconds */
export type CoinOpRule = 'turbo' | 'moon' | 'rapid' | 'swords' | 'boom' | 'double';
export type Difficulty = 'ultraLow' | 'low' | 'medium' | 'high' | 'ultraHigh';
export type RareKind = 'slushMachine' | 'bubblegumBazooka' | 'leafBlower' | 'pizzaCutter' | 'thunderHammer' | 'missileLauncher';
export type PowerupKind = 'magnet' | 'rapid' | 'bomb' | 'frost' | 'heart' | 'quad';
export type DamageSource = WeaponKind | RareKind | TowerKind | 'stomp' | 'dash' | 'kart' | 'explosion' | 'bomb';
/** quick messages: help, a ping at the crosshair, nest here, need coins, nice, good game */
/** (`dance` is no message: the player's figure does its dance, on a key of its own) */
export type EmoteId = 'help' | 'here' | 'nest' | 'coins' | 'nice' | 'gg' | 'dance';
export type KillCategory = 'weapon' | 'tower' | 'kart' | 'stomp' | 'dash' | 'other';

export type Command =
  | { type: 'move'; playerId: number; dir: Vec2 }
  | { type: 'jump'; playerId: number }
  /** Space is held: flies while a jetpack has fuel */
  | { type: 'fly'; playerId: number }
  | { type: 'dash'; playerId: number }
  /** tap E: enter or leave a vehicle */
  | { type: 'use'; playerId: number }
  /** E is held this tick: plants a charge at a nest */
  | { type: 'hold'; playerId: number }
  | { type: 'build'; playerId: number; padId: number; tower: TowerKind }
  | { type: 'upgrade'; playerId: number; padId: number }
  /** where the player's crosshair is on the ground; in first person also how far the view is tilted up (radians) */
  | { type: 'aim'; playerId: number; point: Vec2; pitch?: number }
  /** the fire button is held this tick */
  | { type: 'fire'; playerId: number }
  /** slot 0–5 = normal weapons, -1 = the rare weapon (Q) */
  | { type: 'select'; playerId: number; slot: number }
  /** elevator shop: buy offer number `offer` */
  | { type: 'buy'; playerId: number; offer: number }
  | { type: 'ready'; playerId: number }
  /** a quick message; `at` marks a spot (pings) */
  | { type: 'emote'; playerId: number; emote: EmoteId; at?: Vec2 };

/** Everything one player asked for in one tick, collected from the commands. */
export interface Intent {
  move: Vec2;
  jump: boolean;
  fly: boolean;
  dash: boolean;
  use: boolean;
  hold: boolean;
  fire: boolean;
  aim: Vec2 | null;
  /** the tilt of the view that came with the aim (first person), null with an aim from above */
  pitch: number | null;
  select: number | null;
  buy: number[];
  ready: boolean;
}

export interface HeldWeapon {
  kind: WeaponKind;
  level: number;
  cooldown: number;
}

export interface PlayerStats {
  kills: number;
  /** kills by what did them (weapon kind, rare weapon, stomp, dash, kart, ...) */
  killsBy: Record<string, number>;
  coins: number;
  towersBuilt: number;
  revives: number;
  downs: number;
  bestCombo: number;
  score: number;
}

export interface Player {
  id: number;
  name: string;
  /** versus with teams: 0 or 1 */
  team?: 0 | 1;
  /** index into PLAYER_COLORS */
  color: number;
  /** the figure the player chose (see characters.ts); a look only, the rules never read it. Left out: the game picks one */
  character?: string;
  /** played by the computer, not by a person */
  bot?: boolean;
  pos: Vec2;
  /** unit vector of the last movement direction */
  facing: Vec2;
  /** unit vector from the player toward the crosshair */
  aim: Vec2;
  aimPoint: Vec2;
  /** first person: how far the player's view is tilted up (radians); left out for a view from above */
  aimPitch?: number;
  /** index of the weapon that fires */
  selected: number;
  hp: number;
  maxHp: number;
  coins: number;
  downUntil: number | null;
  weapons: HeldWeapon[];
  coinStreak: number;
  lastCoinTick: number;
  /** ticks left in the air (0 = on the ground) */
  air: number;
  /** a leap off a ramp: how long it lasts in all (left out for an ordinary jump) */
  leap?: number;
  /** knocked over by a charge or a vehicle: which way it is thrown, how far it still flies (tiles, it slows as it
   *  goes), and how many ticks it lies on the floor after that before it is up again (see knockDown in player.ts) */
  flung?: { dir: Vec2; left: number; lie: number };
  dashTicks: number;
  dashDir: Vec2;
  dashCharges: number;
  /** ticks until the next dash charge is back */
  dashRecharge: number;
  /** enemy ids already hit by the current dash */
  dashHits: number[];
  invulnUntil: number;
  lastHitEventAt: number;
  /** tick of the last emote (one a second at most) */
  lastEmoteAt: number;
  combo: number;
  comboUntil: number;
  perks: Record<PerkKind, number>;
  /** how many things this player has bought in the shops of the run: each makes the next dearer */
  bought?: number;
  vehicleId: number | null;
  boostUntil: number;
  rapidUntil: number;
  /** Quad Damage: until when this player's hits count four times */
  quadUntil?: number;
  /** versus: slowed until then (a rival's Slush Machine, a hotdog puddle) */
  slowUntil?: number;
  /** versus: held in a rival's bubble until then, unable to move */
  stuckUntil?: number;
  magnetUntil: number;
  /** where the player gets back up after going down */
  safePoint: Vec2;
  /** ticks E has been held next to a nest */
  plantTicks: number;
  /** jetpack fuel in ticks, 0 = no jetpack */
  /** carries a jetpack: kept for the rest of the floor */
  jetpack: boolean;
  /** ticks Space has been held in a row */
  flyHold: number;
  /** tick of the last damage taken (for healing on easy levels) */
  lastDamageAt: number;
  jetFuel: number;
  /** how many more jetpacks were picked up on top of the one carried: each makes its tank bigger (see jetTank) */
  jetExtra?: number;
  flying: boolean;
  /** standing on top of a wall block (landed there with the jetpack) */
  perched?: boolean;
  /** climbing a ladder: ticks left until you stand on the wall top at `top` */
  climb?: { ticks: number; top: Vec2 } | null;
  /** lives left (each player has their own); at 0 the player is out until the next floor */
  lives?: number;
  out?: boolean;
  /** stomps in a row (each one lands soon after the last): every one after the first hurts less */
  stompChain?: number;
  /** sinking down after the jetpack was let go: ticks until the landing */
  descent?: number;
  /** how high a flight has carried them (over the floor), and, sinking, from how high and over how many ticks */
  alt?: number;
  /** sliding on ice: the way one is going (tiles a second), which the feet only slowly change */
  glide?: Vec2;
  descentFrom?: number;
  descentTotal?: number;
  lastStompAt?: number;
  /** a Disco Ball up in the air: its next burst of beams at tick `next`, `left` more to come, each doing `damage` to up to `targets` */
  disco?: { next: number; left: number; damage: number; targets: number } | null;
  rare: { kind: RareKind; until: number; cooldown: number } | null;
  rareSelected: boolean;
  /** the Lock-On Launcher in hand: what is near the crosshair (a rival's or a monster's id) and for how many ticks; locked at RARE.missile.lockTicks */
  lock?: { id: number; rival: boolean; ticks: number };
  /** downed in a team game: can be helped up until this tick */
  reviveUntil: number | null;
  /** ticks a teammate has been helping */
  reviveProgress: number;
  stats: PlayerStats;
}

export type EnemyState = 'move' | 'windup' | 'charge' | 'stunned' | 'fuse';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  pos: Vec2;
  hp: number;
  maxHp: number;
  speed: number;
  slowUntil: number;
  radius: number;
  hordeId: number | null;
  elite: boolean;
  state: EnemyState;
  stateUntil: number;
  /** locked direction of a windup/charge */
  dir: Vec2;
  /** knockback velocity, decays every tick */
  knock: Vec2;
  /** run down by a vehicle: thrown this way, so far still to fly (tiles; it slows as it goes, a wall ends it) */
  flung?: { dir: Vec2; left: number };
  cooldownUntil: number;
  /** a kart cannot ram this enemy again before this tick */
  ramHitUntil: number;
  /** distance left in a rammer charge */
  chargeLeft: number;
  /** slush build-up; at RARE.slush.freezeAt the enemy freezes */
  chill: number;
  frozenUntil: number;
  /** caught in a gum bubble */
  stuckUntil: number;
  /** came out of the Town's lake (see lake-shark.ts): only these count toward the most that may be out at once */
  fromLake?: boolean;
  /** in mid-leap out of the Town's lake: carried from `from` to `to` through the air, and held meanwhile (see lake-shark.ts) */
  leap?: { from: Vec2; to: Vec2; at: number; until: number };
  /** a wall slam from the leaf blower cannot repeat before this tick */
  slamUntil: number;
  /** a body that flies (the attack helicopter): no floor carries it and nothing bumps it; `high`, it is out of
   *  reach of everything, `low`, it can be hit like any monster */
  fly?: 'high' | 'low';
  /** the Frostgrantler's haul: the coins he snatched and from whom (they go back to them when he falls) */
  loot?: { playerId: number; coins: number };
}

export interface Horde {
  id: number;
  waypoint: Vec2;
  aggro: boolean;
  /** rush hordes hunt the players from the start and never give up */
  rush: boolean;
  nextWanderAt: number;
}

/** What happens where a lobbed projectile lands. */
export interface LandEffect {
  radius: number;
  damage: number;
  /** if set, leaves an area that pulses `damage` every `interval` ticks for `duration` ticks */
  duration?: number;
  interval?: number;
  /** a burst of damage on landing before the area starts */
  impact?: number;
  /** the area slows monsters inside it */
  slows?: boolean;
  /** a banana: where it lands it lies as a mine (radius and damage are the mine's) */
  mine?: boolean;
}

export interface Projectile {
  id: number;
  kind: DamageSource;
  behavior: 'bolt' | 'lob' | 'boomerang' | 'saw' | 'missile';
  /** fired by an enemy: hits players instead of enemies */
  hostile?: boolean;
  pos: Vec2;
  vel: Vec2;
  damage: number;
  /** extra enemies a bolt may pass through; Infinity for boomerangs */
  pierce: number;
  /** tick at which the projectile expires (bolt) or lands (lob) */
  until: number;
  /** enemy ids already hit (pierce/boomerang must not hit the same enemy twice per pass) */
  hitIds: number[];
  /** player id, or -1 for towers and enemies */
  ownerId: number;
  /** where it was when this tick began (a bolt's hits and walls count along the stretch it flew since) */
  last?: Vec2;
  /** lob: start and target for the arc */
  from?: Vec2;
  target?: Vec2;
  launchedAt?: number;
  land?: LandEffect;
  /** boomerang: distance travelled outward, and whether it is returning */
  travelled?: number;
  /** a bolt: full damage up to this far from `from` (see shotDamage in combat.ts); a boomerang: how far it goes out */
  range?: number;
  /** a bolt past `range`: the share of its damage it still does, in steps [up to this far, share] (left out: 15 % less
   * with every tile, see FALLOFF) */
  tiers?: [number, number][];
  returning?: boolean;
  /** its way through the air: fired at (x, z) `lift` up, `end` up after `reach` (see shot-height.ts) */
  /** (`line`: the height pilot's first-person shot, which goes on in its line past `reach` instead of staying at `end`) */
  arc?: { x: number; z: number; lift: number; end: number; reach: number; line?: boolean };
  /** saw: wall bounces left */
  bounces?: number;
  /** thrown from a roof and not off it yet (false): the walls of that roof do not stop it (see offRoof in combat.ts) */
  leftRoof?: boolean;
  /** the height pilot: where it was fired from (a hill in its way stops it, see combat.ts) */
  firedAt?: Vec2;
  /**
   * The height pilot: the ground where its way through the air starts (`g0`) and where it was aimed (`g1`, at
   * `arc.reach`), and under it now (`here`). Its height then runs straight from the one to the other, whatever
   * the land does under it (see shotHeight).
   */
  ground?: { g0: number; g1: number; here: number };
  /** missile: whom it follows (a rival's or a monster's id) */
  seek?: { id: number; rival: boolean };
}

export interface Area {
  id: number;
  kind: DamageSource;
  ownerId: number;
  pos: Vec2;
  radius: number;
  damage: number;
  interval: number;
  nextAt: number;
  until: number;
  /** monsters inside are slowed (mustard) */
  slows?: boolean;
}

export interface Mine {
  id: number;
  pos: Vec2;
  ownerId: number;
  damage: number;
  armedAt: number;
  expiresAt: number;
}

export interface JetpackItem {
  id: number;
  pos: Vec2;
}

export interface Bubble {
  id: number;
  pos: Vec2;
  ownerId: number;
  popAt: number;
}

export interface Coin {
  id: number;
  pos: Vec2;
  value: number;
  expiresAt: number;
}

export interface Crate {
  id: number;
  pos: Vec2;
  /** a rare weapon that is the first card when it opens (Angry Dominik's hammer) */
  prize?: RareKind;
  /** a money bag, not a crate: whoever walks over it gets these coins, no cards */
  coins?: number;
  /** a golden crate (from Santa's sack): a far better chance of a rare weapon among its cards (see SANTA) */
  golden?: true;
  /** thrown out of Santa's sack: the tick it left his hand, where from, and the tick it lands (it can be opened from then on) */
  thrownAt?: number;
  from?: Vec2;
  landsAt?: number;
}

export type Card = { type: 'weapon'; weapon: WeaponKind } | { type: 'perk'; perk: PerkKind } | { type: 'rare'; rare: RareKind };

export interface Offer {
  id: number;
  pos: Vec2;
  cards: Card[];
  cardPos: Vec2[];
  /** cards cannot be taken before this tick */
  armedAt: number;
  expiresAt: number;
}

/** what hurt a player (for the run log) */
export type HurtSource = 'contact' | 'shot' | 'explosion' | 'glitch' | 'rammer' | 'other';

export interface Tower {
  id: number;
  kind: TowerKind;
  padId: number;
  pos: Vec2;
  hp: number;
  maxHp: number;
  cooldown: number;
  level: number;
  /** ticks of building (holding E on the pad) still needed; 0 = finished */
  buildLeft: number;
  /** the work in progress is an upgrade: the tower keeps firing at its current level meanwhile */
  upgrading: boolean;
  /** who built it (versus: it fights that player's rivals) */
  ownerId?: number;
}

export interface Nest {
  id: number;
  spotId: number;
  pos: Vec2;
  state: 'idle' | 'planted' | 'destroyed';
  /** ticks of successful holding, up to HOLD_TICKS */
  progress: number;
  nextSpawnAt: number;
  nextRushAt: number;
}

/** A delayed ground blast that is shown as a warning ring first. Only hurts players. */
export interface Blast {
  id: number;
  pos: Vec2;
  radius: number;
  createdAt: number;
  at: number;
  damage: number;
  /** it throws whoever it hurts away from `from`, up to `dist` tiles (Angry Dominik's hammer) */
  fling?: { from: Vec2; dist: number };
  /** no warning on the floor and none to hear (his thrown hammer: the hammer in the air is the warning) */
  hidden?: boolean;
  /** it comes down as a bolt of lightning (the strikes that fall with Angry Dominik's attacks) */
  bolt?: boolean;
  /** it hurts towers as well (a boss's blow) */
  towers?: boolean;
  /** a snowball, thrown from here (a snowman's): drawn flying in from there, a puff of snow where it bursts */
  snow?: Vec2;
  /** it moves with this monster until it lands, keeping where it was from it (Knecht Ruprecht's rod and quake: they
   *  come with him as he walks) */
  follow?: { id: number; dx: number; dz: number };
  /** a lump of coal Knecht Ruprecht threw from here: drawn flying in (no warning ring: the lump is the warning) */
  coal?: Vec2;
  /** it creeps after this player until it lands, this many tiles a tick at most (the helicopter's missiles) */
  homing?: { target: number; speed: number };
}

export interface BossState {
  kind: BossKind;
  maxHp: number;
  phase: 1 | 2 | 3;
  /** Mega Block: its enemy id */
  enemyId: number | null;
  /** Segment Worm: each worm as segment enemy ids, head first */
  worms: number[][];
  nextAttackAt: number;
  lastPos: Vec2;
  /** a wild boss of the Tower Run: the floor does not end with it */
  wild?: boolean;
  /** a wild boss waits by the elevator until someone comes near or hurts it: the speed it gets back then */
  waiting?: number;
  /** a boss that has not seen anyone yet: it wanders with this horde of its own until it sees someone or is hurt */
  roam?: number;
  /** the Schrättele has not seen anyone yet: she keeps watch by her fire and attacks nobody until she does */
  unseen?: boolean;
  /** Angry Dominik's laser eyes: it aims from `startAt`, burns from `fireAt` to `endAt`, turning from angle `from` by `sweep` */
  laser?: { startAt: number; fireAt: number; endAt: number; from: number; sweep: number } | null;
  /** the Kraken: a player held by a tentacle and dragged in, until this tick */
  grab?: { playerId: number; until: number } | null;
  /** the Mega Block in mid-leap: from where to where, and when it lands */
  leap?: { from: Vec2; to: Vec2; start: number; land: number } | null;
  /** the Tarantula Queen has burst: the small spiders that came out of her, all of which have to fall */
  brood?: number[];
  /** the Kraken: when it next calls a school of fish and sharks */
  nextSchoolAt?: number;
  /** how much damage it still takes in full right now; the rest of a burst counts only in part (BOSS_HP.gate) */
  gate?: number;
  /** the share of its health it takes in full a second (left out: BOSS_HP.gate.share) */
  gateShare?: number;
  /** the witch: her fire, her mask, her moves (see witch.ts) */
  witch?: WitchState;
  /** the attack helicopter: where it circles, and whether it is up or down (see heli.ts) */
  heli?: HeliState;
}

/** what the attack helicopter of the Sky Helipad is up to (see systems/heli.ts) */
export interface HeliState {
  /** the middle of the circle it flies while it is up (it follows the players), and how far round it is (radians) */
  home: Vec2;
  angle: number;
  /**
   * what it is doing, from tick `at` until `until`: circling up high out of reach (`circle`), coming down over
   * `spot` (`descend`), hovering low over it, where it can be hurt (`low`), or climbing back up (`rise`)
   */
  mode: 'circle' | 'descend' | 'low' | 'rise';
  at: number;
  until: number;
  spot: Vec2;
  /**
   * an attack run while it is up: a `strafe` along a line of gun strikes from `from` to `to`, or a `swoop` that
   * hangs over player `target` half-way down and blows everyone under it about
   */
  run: { kind: 'strafe' | 'swoop'; at: number; until: number; from: Vec2; to: Vec2; target?: number } | null;
  /** how many times it has come down so far, and when its rotor is heard next */
  landings: number;
  nextRotorAt: number;
}

/** what the witch of the Town is up to (see systems/witch.ts) */
export interface WitchState {
  /** her bonfire: where it burns, and how far its heat reaches right now (it grows while she dances) */
  fire: Vec2;
  heat: number;
  /** how fast she walks, before her pace wavers */
  speed: number;
  /** her two-faced mask: the grinning face, and from half her health on the glaring one (turned at tick `turnedAt`) */
  face: 'grin' | 'glare';
  turnedAt?: number;
  /**
   * what she is doing, from tick `at` until `until`: crouched and looking about (`scan`) before a charge or a hop,
   * running with the broom raised (`charge`, from `from` to `to`), in mid-hop (`hop`), sweeping the burning broom
   * (`sweep`), throwing burning twigs (`throw`), or dazed after she was thrown off (`reel`). `target` is the
   * player she is after, `next` what follows the scan or the hop.
   */
  move: { kind: 'scan' | 'charge' | 'hop' | 'sweep' | 'throw' | 'reel'; at: number; until: number; from: Vec2; to?: Vec2; target?: number; next?: 'charge' | 'hop' | 'press' } | null;
  /** "s'Schrättele druckt": she sits on this player until `until`; `struggle` counts their tries to shake her off, `hurt` what the others did to her meanwhile */
  press: { playerId: number; at: Vec2; until: number; struggle: number; hurt: number; held: boolean } | null;
  /** the Schrättelestanz: the little witches dancing with her round the fire; it ends when they are beaten, at `until` at the latest */
  dance: { helpers: number[]; at: number; until: number; turn?: number } | null;
  /**
   * her flight to the fire when the dance is due: she mounts her broom where she stands (`from`, from tick `at`),
   * takes off at `up` and lands at `to` at `land` (0 until she is up; the way itself is the boss's `leap`); then
   * `helpers` small ones come to dance, the dance over at `until` at the latest, its circle turned by `turn`
   */
  flight?: { at: number; up: number; land: number; from: Vec2; to: Vec2; helpers: number; until: number; turn: number } | null;
  /** burning twigs on the floor: they burn from `from` until `until` */
  embers: { id: number; pos: Vec2; radius: number; from: number; until: number }[];
  /** when the next drumbeat of the dance comes, and the next crackle of the fire */
  nextDrumAt: number;
  nextCrackleAt: number;
}

export interface Vehicle {
  id: number;
  kind: VehicleKind;
  pos: Vec2;
  vel: Vec2;
  /** durability */
  hp: number;
  /** ticks of driving left */
  fuel: number;
  driverId: number | null;
  air: number;
  /** index into map.vehicleSpots */
  spot: number;
  /** a race kart: its driver cannot get out and it never runs out of fuel */
  locked?: boolean;
  /** versus: when each rival it rammed can be rammed again (by player id) */
  rammedUntil?: Record<number, number>;
  /** the police car: when its siren sounds next while it is driven */
  sirenAt?: number;
}

export interface Powerup {
  id: number;
  kind: PowerupKind;
  pos: Vec2;
  expiresAt: number;
}

export interface ShopOffer {
  kind: 'weapon' | 'perk' | 'heal' | 'credit';
  weapon?: WeaponKind;
  perk?: PerkKind;
  cost: number;
  sold: boolean;
}

export interface ShopState {
  /** offers per player id */
  offers: Record<number, ShopOffer[]>;
  ready: number[];
  creditSold: boolean;
}

export interface RunState {
  mode: RunMode;
  /** map ids of the floors of this run, in order */
  floors: string[];
  /** Tower Run: the boss of each floor (null where there is none); left out, a boss floor has its own boss */
  bosses?: (BossKind | null)[];
  floor: number;
  stage: 'floor' | 'shaft' | 'shop' | 'race' | 'lane' | 'maze';
  /** the games between the floors of this run, in order (see run.ts): a different one after every floor */
  between?: ('race' | 'lane' | 'maze' | 'shaft' | 'town')[];
  /** the Town is being played as the game between two floors: a boss floor that is not one of the run's floors */
  side?: boolean;
  /** tick at which the current shaft or shop stage ends on its own */
  stageUntil: number;
  shop: ShopState | null;
  /** how many lives for everyone the team has bought in the shop so far: each one makes the next dearer */
  creditsBought?: number;
  /** the Kart Rally, while it runs */
  race?: RaceState | null;
  /** Lane Defense, while it runs: the arcade cabinet's health and the waves sent so far */
  lane?: LaneState | null;
  /** Glitch Maze, while it runs */
  maze?: MazeState | null;
}

/** Lane Defense: the arcade cabinet's health and the waves sent so far (the mode of its own adds the rest) */
export interface LaneState {
  coreHp: number;
  waves: number;
  /** the mode of its own: when the next wave sets off */
  nextAt?: number;
  /** the mode of its own: the monsters of the wave still to come out at the top, a few at a time */
  queue?: { kind: EnemyKind; elite: boolean }[];
  /** the mode of its own: the shop opens once the last wave before it is beaten */
  shopNext?: boolean;
  /** the mode of its own: when the shop opens at the latest, though monsters of the wave before it are left */
  shopBy?: number;
  /** the mode of its own: since when a crowd at the top has kept the wave from coming out */
  crowdSince?: number;
  /** the mode of its own: the crowd at the top is stuck there, the rest of the wave comes out all the same */
  pushOn?: boolean;
}

/** versus: what a player's weapons do when they fall: gone (the default), back one level lower, or back as they were */
export type KeepWeapons = 'none' | 'level' | 'all';
export const KEEP_WEAPONS: KeepWeapons[] = ['none', 'level', 'all'];

export interface VersusState {
  mode: VersusMode;
  rule: VersusRule;
  /** what one's weapons do after a fall (left out: they are gone) */
  keep?: KeepWeapons;
  /** score race: kills to win (per player, or per team) */
  limit: number;
  /** score race: the match ends at this tick */
  endsAt: number;
  /** the tick it was set up at */
  startedAt?: number;
  /** kills per player id */
  scores: Record<number, number>;
  teamScores: [number, number];
  /** last player standing: rounds won per player id (free for all) or team index */
  roundWins: Record<number, number>;
  /** between two rounds: the next one starts at this tick (0 while a round runs) */
  roundBreakUntil: number;
  round: number;
  nextCrateAt: number;
  /** when the next money bag shows up (left out by a host from before the bags: then right away) */
  nextBagAt?: number;
  /** monster hordes roam the arena too */
  chaos?: boolean;
  nextHordeAt?: number;
  /** chaos with a boss: now and then King Rex, the Rhino or the Schrättele breaks in; when the next one comes */
  boss?: boolean;
  nextBossAt?: number;
  /** king of the cube: the zone, its radius and when it moves on */
  king?: { pos: Vec2; radius: number; nextMoveAt: number; spot: number } | null;
  /**
   * zone conquest (it uses `king` for its zone, which never moves by the clock): how far each side (a team, or a
   * player) has held the current zone, in ticks, and how many zones have been taken so far
   */
  conquest?: { holds: Record<number, number>; taken: number } | null;
  /** coin-op chaos: the rule in force and when it changes */
  coinop?: { rule: CoinOpRule; nextAt: number } | null;
  /** capture the cube: each team's cube, its base, who carries it, since when it lies out in the field, and until
   * when nobody can take it (right after its team scored, while the captured cube dances on it) */
  flags?: { base: Vec2; pos: Vec2; carrier: number | null; downAt?: number; safeUntil?: number }[] | null;
  /** kills in a row without falling, per player; who took whom out last (victim: killer); when each last scored a kill */
  streaks?: Record<number, number>;
  lastKiller?: Record<number, number>;
  lastKillAt?: Record<number, number>;
  /** when Quad Damage shows up next */
  nextQuadAt?: number;
  /** where it lay last (the next one shows up somewhere else) */
  quadSpot?: Vec2;
  /** since when the next one has waited for a free spot other than that */
  quadDueAt?: number;
}

export interface MazeState {
  /** pixels still lying in the maze (indices into MAZE_DOTS) */
  pixels: number[];
  total: number;
  /** pixels collected per player id */
  collected: Record<number, number>;
  /** power cubes still lying in the maze (indices into MAZE_CUBES) */
  cubes: number[];
  /** ghosts are crashable until this tick */
  powerUntil: number;
  /** ticks at which crashed ghosts come back */
  respawns: number[];
}

export interface RaceState {
  /** laps per player id */
  laps: Record<number, number>;
  /** index of the checkpoint each player has to reach next */
  next: Record<number, number>;
  /** last checkpoint each player passed (where a wrecked kart comes back) */
  last: Record<number, number>;
  /** a wrecked kart is back at this tick */
  wreckedUntil: Record<number, number>;
}

export interface RunSample {
  /** seconds since the run started */
  t: number;
  distance: number;
  idleTicks: number;
  kills: number;
  alarm: number;
}

export interface RunStats {
  kills: Record<KillCategory, number>;
  maxCombo: number;
  damageTaken: number;
  damageBy: Record<HurtSource, number>;
  downs: number;
  distance: number;
  idleTicks: number;
  samples: RunSample[];
  /** the first player's aim (see stats.ts): by weapon the shots fired and the hits they made (on monsters and rivals
   *  alike; a hit with several sweets or beams counts each), and the rivals they took down */
  aim?: { shots: Record<string, number>; hits: Record<string, number>; rivalKills: number };
}

export type SimEvent =
  /** `playerId`: who fired (a player who walks is not where the shot left any more by the time it is drawn) */
  | { type: 'shot'; weapon: WeaponKind; pos: Vec2; playerId?: number }
  /** a Disco Ball went off: who threw it, and whom its beams hit (monsters, then rivals; `at`: where each stood) */
  /** `pulse`: which of the ball's bursts this is (0: it was just thrown) */
  | { type: 'discoZap'; playerId: number; pos: Vec2; enemies: number[]; rivals: number[]; at: Vec2[]; pulse?: number }
  | { type: 'weaponSelected'; playerId: number; slot: number }
  /** `by`: the player whose hit it was (none for towers and the like) */
  | { type: 'enemyHit'; id: number; pos: Vec2; amount: number; by?: number }
  /** `thrown`: it was run down by a vehicle as it died: the speed (tiles a second) its pieces fly on with */
  | { type: 'enemyKilled'; kind: EnemyKind; pos: Vec2; elite: boolean; thrown?: Vec2 }
  | { type: 'coinPicked'; playerId: number; streak: number }
  | { type: 'towerBuilt'; kind: TowerKind; padId: number; playerId: number }
  | { type: 'buildDenied'; padId: number; reason: 'coins' | 'occupied' | 'notOnPad'; playerId: number }
  | { type: 'upgradeDenied'; padId: number; reason: 'coins' | 'maxLevel' | 'building' | 'notOnPad'; playerId: number }
  | { type: 'towerUpgrade'; padId: number; level: number; playerId: number }
  | { type: 'raceLap'; playerId: number; lap: number }
  /** the opening countdown: 5 4 3 2 1, then 0 for GO! */
  | { type: 'countdown'; n: number }
  | { type: 'pvpKill'; killerId: number | null; victimId: number }
  /** a run of kills without falling that everyone hears about */
  | { type: 'killStreak'; playerId: number; n: number }
  /** a kill that counted for more: the crown taken, a run ended, revenge, the second in a row */
  | { type: 'killBonus'; kind: 'bounty' | 'streakEnded' | 'revenge' | 'double'; killerId: number; victimId: number }
  | { type: 'gunLevel'; playerId: number; level: number; weapon: WeaponKind }
  | { type: 'versusRound'; winner: number | null; round: number }
  | { type: 'versusEnd'; winners: number[] }
  | { type: 'cubeTaken'; team: 0 | 1; playerId: number }
  | { type: 'cubeDropped'; team: 0 | 1; pos: Vec2 }
  | { type: 'cubeReturned'; team: 0 | 1 }
  /** `pos`: where the captured cube is laid down (on top of the scorer's own cube at their base) */
  | { type: 'cubeCaptured'; team: 0 | 1; playerId: number; pos?: Vec2 }
  | { type: 'kingMoved'; pos: Vec2 }
  /** zone conquest: `side` (a team when `teams`, else a player) took the zone; `taken` zones have gone so far */
  | { type: 'zoneTaken'; side: number; teams: boolean; taken: number }
  | { type: 'coinOpRule'; rule: CoinOpRule }
  /** a versus match calls out the time it has left */
  | { type: 'timeLeft'; seconds: number }
  | { type: 'emote'; playerId: number; emote: EmoteId; pos?: Vec2 }
  | { type: 'laneLeak'; pos: Vec2; coreHp: number }
  | { type: 'laneEnd'; coreLeft: number; coins: number }
  /** Lane Defense as a mode of its own: wave `n` (from 1) sets off; `big` with a heavy one at its head */
  | { type: 'laneWave'; n: number; big: boolean }
  | { type: 'mazePixel'; playerId: number; streak: number; left: number }
  | { type: 'mazePower'; playerId: number }
  | { type: 'mazeGhost'; playerId: number; pos: Vec2 }
  | { type: 'mazeCaught'; playerId: number }
  | { type: 'mazeEnd'; collected: Record<number, number> }
  | { type: 'raceEnd'; laps: Record<number, number>; medal: 'gold' | 'silver' | 'bronze' | null; winners: number[] }
  | { type: 'raceWreck'; playerId: number; pos: Vec2 }
  | { type: 'towerDone'; padId: number; level: number }
  | { type: 'towerFired'; kind: TowerKind; pos: Vec2; target: Vec2 }
  | { type: 'railFired'; from: Vec2; to: Vec2; playerId?: number }
  | { type: 'magnetPull'; from: Vec2; to: Vec2 }
  /** a healer mended the monsters at these spots */
  | { type: 'enemyHealed'; pos: Vec2; targets: Vec2[] }
  /** a teleporter vanished at `from` and appeared at `to` */
  | { type: 'enemyBlink'; from: Vec2; to: Vec2 }
  /** a tesla coil's lightning: from the coil through every monster it jumped to */
  | { type: 'teslaChain'; points: Vec2[] }
  /** a medic station's pulse: its reach, and the players it patched up */
  | { type: 'towerHealed'; pos: Vec2; radius: number; targets: Vec2[] }
  | { type: 'towerDestroyed'; kind: TowerKind; pos: Vec2 }
  /** `by`: the player whose shot or blow it was (none for monsters, the floor, ...) */
  /** (`ground`: the floor did it, the glitch underfoot) */
  | { type: 'playerHit'; playerId: number; hp: number; pos: Vec2; amount: number; by?: number; ground?: true }
  /** a hit on a vehicle someone is in: the vehicle takes it, not the driver */
  | { type: 'vehicleHit'; vehicleId: number; pos: Vec2; amount: number; by?: number }
  /** a player was knocked over and thrown `dist` tiles along `dir` (by the Rhino, a rammer, a vehicle) */
  | { type: 'playerFlung'; playerId: number; dir: Vec2; dist: number; by?: number }
  | { type: 'playerDown'; playerId: number }
  | { type: 'playerDowned'; playerId: number }
  | { type: 'playerRevived'; playerId: number; by: number }
  | { type: 'teamWipe' }
  | { type: 'playerRespawn'; playerId: number }
  | { type: 'creditLost'; credits: number; playerId?: number }
  /** a player lost their last life: out until the next floor (or a hidden heart) */
  | { type: 'playerOut'; playerId: number }
  /** the hidden heart was found: a life for everyone */
  | { type: 'heartFound'; playerId: number }
  /** the easter egg: a shot hit the AmannLabs logo; enough of them and it answers with a prize (or not) */
  | { type: 'logoHit'; pos: Vec2; hits: number }
  | { type: 'logoEgg'; pos: Vec2; prize: 'coins' | 'crate' | 'nothing' }
  | { type: 'jump'; playerId: number }
  | { type: 'stomp'; pos: Vec2; radius: number }
  | { type: 'dash'; playerId: number }
  | { type: 'boost'; playerId: number }
  | { type: 'comboUp'; playerId: number; mult: number }
  | { type: 'comboLost'; playerId: number }
  | { type: 'enemyWindup'; id: number; kind: EnemyKind; pos: Vec2; dir: Vec2 }
  | { type: 'enemyShot'; pos: Vec2 }
  | { type: 'explosion'; pos: Vec2; radius: number }
  | { type: 'blastWarning'; pos: Vec2; radius: number }
  | { type: 'nestPlanted'; id: number }
  | { type: 'nestDestroyed'; id: number; pos: Vec2 }
  | { type: 'alarmChanged'; level: number }
  | { type: 'elevatorOpen' }
  | { type: 'offerOpened'; pos: Vec2 }
  /** the Frostgrantler snatched coins from a player, or (caught) they got them back */
  | { type: 'grantlerSteal'; playerId: number; coins: number; pos: Vec2 }
  | { type: 'grantlerCaught'; playerId: number; coins: number; pos: Vec2 }
  /** Santa throws a crate out of his sack (ho ho ho) */
  | { type: 'santaThrow'; from: Vec2; to: Vec2; golden: boolean }
  | { type: 'cardPicked'; playerId: number; card: Card; level: number }
  /** `chest`: from a treasure chest, not an empty crate */
  | { type: 'crateCoins'; playerId: number; coins: number; chest?: boolean }
  | { type: 'powerupSpawned'; kind: PowerupKind; pos: Vec2 }
  /** versus: a treasure chest of `coins` turned up */
  | { type: 'chestAppeared'; pos: Vec2; coins: number }
  | { type: 'powerupPicked'; kind: PowerupKind; playerId: number }
  | { type: 'kartEnter'; playerId: number }
  /** a little witch near a player cackles, or shrieks as she sees someone and comes for them; `boss`: the witch
   *  herself, who laughs when she first sees someone and shrieks as she leaps or charges */
  | { type: 'witchCackle'; pos: Vec2; shriek: boolean; boss?: boolean }
  /** the police car's siren, again and again while it is driven */
  | { type: 'siren'; pos: Vec2 }
  | { type: 'unicornAppeared'; pos: Vec2 }
  /** a shark leaps out of the Town's lake at the player who watched the sharks */
  | { type: 'sharkLeap'; pos: Vec2; playerId: number }
  | { type: 'kartRam'; pos: Vec2 }
  | { type: 'kartJump'; pos: Vec2 }
  | { type: 'kartLand'; pos: Vec2 }
  | { type: 'kartDestroyed'; pos: Vec2 }
  | { type: 'jetpackPicked'; playerId: number }
  | { type: 'jetpackEmpty'; playerId: number }
  | { type: 'rareFired'; kind: RareKind; playerId: number; pos: Vec2 }
  | { type: 'rareExpired'; playerId: number }
  | { type: 'bubblePop'; pos: Vec2 }
  | { type: 'floorCleared'; floor: number }
  | { type: 'floorStart'; floor: number; mapId: string }
  | { type: 'bought'; playerId: number; offer: number; kind: ShopOffer['kind'] }
  | { type: 'buyDenied'; playerId: number; offer: number }
  | { type: 'bossSpawn'; kind: BossKind }
  /** a boss begins an attack (its voice) */
  | { type: 'bossAttack'; kind: BossKind }
  | { type: 'krakenGrab'; playerId: number }
  | { type: 'krakenRelease'; playerId: number }
  | { type: 'bossPhase'; phase: 2 | 3 }
  | { type: 'bossDead'; pos: Vec2; kind?: BossKind }
  /** the Tarantula Queen bursts into her brood */
  | { type: 'bossBurst'; pos: Vec2; kind: BossKind }
  /** a small Angry Dominik steps out of the wall logo, and goes back into it */
  | { type: 'dominikJoined'; pos: Vec2 }
  | { type: 'dominikLeft'; pos: Vec2 }
  /** Angry Dominik throws his hammer: out to `to` and back */
  | { type: 'hammerThrow'; from: Vec2; to: Vec2 }
  /** Angry Dominik raises his hammer for a slam: it meets the floor at tick `at` */
  | { type: 'hammerSlam'; pos: Vec2; at: number }
  /** Knecht Ruprecht strikes the ground with his rod */
  | { type: 'ruprechtQuake'; pos: Vec2 }
  /** a bolt of lightning strikes the floor */
  | { type: 'lightning'; pos: Vec2 }
  /** the attack helicopter fires missiles from where it flies (`from`) to the marked spots; they land from tick `at` on */
  | { type: 'heliMissiles'; from: Vec2; to: Vec2[]; at: number; ids?: number[] }
  /** its gun rattles along a line of strikes */
  | { type: 'heliGun'; pos: Vec2; dir: Vec2 }
  /** it comes down over `pos` (now it can be hurt), and climbs away again */
  | { type: 'heliDown'; pos: Vec2 }
  | { type: 'heliUp'; pos: Vec2 }
  /** it hangs over a player and blows everyone under it about */
  | { type: 'heliSwoop'; pos: Vec2 }
  /** its rotor, heard every second: `low` while it hovers within reach */
  | { type: 'heliRotor'; pos: Vec2; low: boolean }
  /** shot down, it spins and comes down burning: the wreck hits the floor at tick `at` */
  | { type: 'heliCrash'; pos: Vec2; at: number }
  /** his eyes take aim, and then they burn: once each per laser */
  | { type: 'laserAim'; pos: Vec2 }
  | { type: 'laserFire'; pos: Vec2 }
  /** a baby dino breaks out of its egg */
  | { type: 'eggHatch'; pos: Vec2 }
  | { type: 'wormSplit'; pos: Vec2 }
  /** the witch sits on a player ("s'Schrättele druckt"), and lets go of them (`broke`: they shook her off, or a teammate knocked her off) */
  | { type: 'witchPress'; playerId: number; pos: Vec2 }
  | { type: 'witchRelease'; playerId: number; broke: boolean; pos: Vec2 }
  /** the Schrättelestanz begins round the fire, a drum is struck while it lasts, and it is broken */
  | { type: 'witchDance'; pos: Vec2 }
  /** she gets onto her broom and takes off for her fire (`up`), and lands by it */
  | { type: 'witchFly'; pos: Vec2; up: boolean }
  | { type: 'witchDrum'; pos: Vec2; beat: number }
  | { type: 'witchDanceEnd'; pos: Vec2 }
  /** she turns her mask: from now on the glaring face */
  | { type: 'witchFace'; pos: Vec2 }
  /** she sweeps her burning broom round in front of her (`dir`: the way she faces), or throws burning twigs from `from` to each of `to` */
  | { type: 'witchSweep'; pos: Vec2; dir: Vec2 }
  | { type: 'witchTwigs'; from: Vec2; to: Vec2[]; at: number }
  /** her bonfire crackles */
  | { type: 'fireCrackle'; pos: Vec2 }
  | { type: 'gameWon'; score: number }
  | { type: 'gameLost' };

export interface SimState {
  tick: number;
  /** the opening countdown: ticks left before GO; the game's clock stands still meanwhile */
  countdown?: number;
  seed: number;
  difficulty: Difficulty;
  run: RunState;
  theme: ThemeId;
  rng: Rng;
  map: FloorMap;
  players: Player[];
  enemies: Enemy[];
  hordes: Horde[];
  projectiles: Projectile[];
  areas: Area[];
  mines: Mine[];
  coins: Coin[];
  crates: Crate[];
  /** how many more elites drop a crate on this floor (left out: every one does) */
  eliteCrates?: number;
  offers: Offer[];
  towers: Tower[];
  nests: Nest[];
  boss: BossState | null;
  /** Boss Brawl: every boss in the arena right now (`boss` is the first of them) */
  bosses?: BossState[];
  /** Boss Brawl: the bosses still to come, when the next wave enters and when the next shark swims by */
  brawl?: { queue: BossKind[]; nextAt: number; wave: number; nextSharkAt: number } | null;
  blasts: Blast[];
  vehicles: Vehicle[];
  vehicleRespawns: { spot: number; at: number; kind: VehicleKind }[];
  /** what this run may use (locked weapons never appear in crates, locked vehicles are not parked) */
  unlocks: { weapons: WeaponKind[]; vehicles: VehicleKind[] };
  powerups: Powerup[];
  nextPowerupAt: number;
  jetpacks: JetpackItem[];
  /**
   * the easter egg: shots that hit the AmannLabs logo on the wall, how often it has answered on this floor, and
   * the tick until which it rests after its last answer
   */
  logoEgg?: { hits: number; given: number; restUntil: number } | null;
  /** the hidden heart of this floor, if there is one (see systems/heart.ts) */
  heart?: { pos: Vec2 } | null;
  /** King Rex's eggs: thrown from where it fell (`from`) to where they lie, each hatches a baby dino */
  eggs?: { id: number; pos: Vec2; from: Vec2; laidAt: number; hatchAt: number }[];
  /** the Tarantula Queen's webs on the floor: sticky from `from` (when set) until `until` */
  webs?: { id: number; pos: Vec2; radius: number; from?: number; until: number }[];
  /** the small Angry Dominik from the wall logo: his body, when he goes back and where to */
  mini?: { enemyId: number; until: number; home: Vec2; nextSlamAt: number } | null;
  /** Tower Run: the wild boss that breaks in on this floor when the first nest falls */
  wild?: { kind: BossKind } | null;
  nextJetpackAt: number;
  /** Winter Wonderland: when Santa next reaches into his sack */
  santaAt?: number;
  /** when the game next rolls for a unicorn to turn up */
  nextUnicornAt?: number;
  bubbles: Bubble[];
  credits: number;
  alarm: { level: number; nextAt: number };
  elevatorOpen: boolean;
  /** the Town: the witch is beaten, and the elevator waits for the little witches still out in the streets */
  witchlingsWait?: boolean;
  /** when one of the little witches near a player cackles next (see witchVoices) */
  witchCackleAt?: number;
  /** the Town's lake: how long someone has been watching its sharks, and when one may leap again (see lake-shark.ts) */
  lakeWatch?: { ticks: number; restUntil: number };
  score: number;
  stats: RunStats;
  /** a versus match (PvP), or null in the co-op modes */
  versus?: VersusState | null;
  phase: 'playing' | 'won' | 'lost';
  /** the time of day it is played at (only the picture: see daytime.ts) */
  look: 'day' | 'dusk' | 'night';
  /** the time of day the floor or match started at, which the alarm's night gives way to again (host only) */
  lookBase?: 'day' | 'dusk' | 'night';
  nextId: number;
  events: SimEvent[];
  /** flow field toward the players and the tick it was built; derived data, rebuilt on demand */
  flow: { field: Int16Array; builtAt: number } | null;
}
