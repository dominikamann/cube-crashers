import type { RareKind } from '../types';

export const JETPACK = {
  /** 5 seconds of flight */
  fuelTicks: 300,
  /** every further jetpack picked up on top of the one on your back makes its tank this much bigger */
  extraFuel: 0.1,
  /** an empty tank fills up again in 6 seconds on the ground */
  rechargeTicks: 360,
  /** Space has to be held this long before you take off; a shorter tap is a jump */
  takeoffTicks: 12,
  /** let go of Space: this long to sink back down before landing */
  descentTicks: 24,
  respawnTicks: 5400,
  pickupRadius: 0.9,
  speedFactor: 1.2,
  landRadius: 1,
  landDamage: 10,
  /**
   * how high it carries you: quickly up to `cruise` (`climb` a tick), then slower and slower the higher you get
   * (each tick `thin` of the way still left to `ceiling`), as thinner air would; over a roof or a tree it lifts you
   * clear of it by `clear`
   */
  cruise: 2.5,
  climb: 0.1,
  ceiling: 7,
  thin: 0.012,
  clear: 0.6,
};

/** Rare weapons: found on golden cards, held in their own slot (Q) for a minute. Mutable for tests. */
export const RARE = {
  cardChance: 0.1,
  /** the same for a golden crate (from Santa's sack, or the one Knecht Ruprecht leaves) */
  goldenCardChance: 0.4,
  durationTicks: 3600,
  // (a rival in the stream is slowed down for `rivalSlowTicks` after the last hit, see SLOWED in player.ts)
  slush: { everyTicks: 6, range: 5, halfConeDeg: 20, damage: 2, chill: 6, freezeAt: 60, frozenTicks: 120, rivalSlowTicks: 30 },
  // (a rival is held in a bubble for `rivalStuckTicks` at most: a player has to get going again sooner than a monster)
  // (`speed`: a shot out of a bazooka, faster than the wand's soap bubbles; at 12 it seemed to hang in the air)
  bubble: { cooldownTicks: 90, speed: 20, range: 9, radius: 2.5, stuckTicks: 180, damage: 40, rivalStuckTicks: 90 },
  // (a rival in the stream is blown away at `rivalPush` tiles a second)
  blower: { range: 6, halfConeDeg: 25, push: 2, maxKnock: 10, slamSpeed: 6, slamDamage: 15, slamCooldownTicks: 30, coinPull: 8, rivalPush: 6 },
  /** the Thunder Hammer: a smash in front of you, and lightning that jumps on to the nearest others */
  /**
   * the Thunder Hammer: thrown (`speed`, up to `range` tiles); the first monster or rival it touches on its way out
   * it smashes (`damage` in `radius`, lightning on to the `chain` nearest within `chainRange`), and it whirls back to
   * the hand either way. It can be thrown again `cooldownTicks` after it is back. On its way out it homes in on
   * whatever it can hit within `seek` tiles ahead (`seekHalfDeg` either side), turning up to `turn` radians a second.
   * What was aimed at when it was thrown (the nearest within `lockNear` of the crosshair) it follows hard (`lockTurn`),
   * as far as `lockRange`.
   */
  hammer: { cooldownTicks: 12, speed: 17, range: 7, touch: 0.5, radius: 2.4, damage: 70, chain: 3, chainRange: 6, chainDamage: 35, seek: 4, seekHalfDeg: 50, turn: 7, lockNear: 3, lockTurn: 16, lockRange: 12 },
  pizza: { cooldownTicks: 72, speed: 13, lifeTicks: 240, bounces: 6, damage: 12, rehitTicks: 20 },
  /**
   * the Lock-On Launcher: a target within `range` and `halfConeDeg` of the crosshair is locked after `lockTicks`;
   * the missile flies at `speed`, turns `turn` radians a second and blows up with `damage` in `radius` (a rival
   * it was after and reached takes `direct` on top, which with the blast is more than a full health bar)
   */
  missile: { cooldownTicks: 150, range: 22, halfConeDeg: 9, lockTicks: 42, speed: 13, turn: 3.2, lifeTicks: 360, radius: 2.4, damage: 150, direct: 60 },
  /** where the launcher hides: in this share of the crates of a versus match and of fallen elites, and of the crates a wild boss leaves */
  missileCrate: { versus: 0.06, elite: 0.05, wild: 0.5 },
  /**
   * how often a golden card is one of the two rare ones, against 1 for each of the others: the launcher and the
   * Thunder Hammer, each about one golden card in twelve
   */
  missileCard: 0.4,
  hammerCard: 0.4,
};

/** the rare weapons that are on golden cards (the Lock-On Launcher and the Thunder Hammer only now and then, see RARE.missileCard) */
export const ALL_RARE: RareKind[] = ['slushMachine', 'bubblegumBazooka', 'leafBlower', 'pizzaCutter'];
/** every rare weapon there is: those of the golden cards, and the two that come out of crates (and now and then a card) */
export const EVERY_RARE: RareKind[] = [...ALL_RARE, 'thunderHammer', 'missileLauncher'];

/** frozen monsters take this much more damage */
export const FROZEN_DAMAGE = 2;

/** how much the tank of a jetpack holds (ticks of flight) with `extra` further jetpacks picked up on top of it */
export const jetTank = (extra = 0): number => JETPACK.fuelTicks * (1 + JETPACK.extraFuel * extra);
