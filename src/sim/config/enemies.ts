import type { EnemyKind } from '../types';

export interface EnemyDef {
  hp: number;
  speed: number;
  radius: number;
  coins: number;
  score: number;
  /** damage per second while touching a player */
  contactDamage: number;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  blob: { hp: 14, speed: 2.0, radius: 0.35, coins: 1, score: 10, contactDamage: 15 },
  // the Tarantula Queen's brood: quick, in a swarm, one good hit each
  spiderling: { hp: 26, speed: 3.6, radius: 0.3, coins: 1, score: 20, contactDamage: 9 },
  // the little witches: they dance round the fire with the big one, quick and light, one or two good hits each
  witchling: { hp: 34, speed: 3.3, radius: 0.35, coins: 2, score: 30, contactDamage: 12 },
  hunter: { hp: 12, speed: 4.4, radius: 0.3, coins: 1, score: 15, contactDamage: 18 },
  tank: { hp: 110, speed: 1.1, radius: 0.6, coins: 5, score: 60, contactDamage: 30 },
  splitter: { hp: 28, speed: 1.8, radius: 0.4, coins: 2, score: 25, contactDamage: 15 },
  splitling: { hp: 8, speed: 2.8, radius: 0.25, coins: 0, score: 5, contactDamage: 8 },
  shooter: { hp: 22, speed: 1.8, radius: 0.35, coins: 2, score: 25, contactDamage: 5 },
  bomber: { hp: 16, speed: 3.8, radius: 0.35, coins: 2, score: 25, contactDamage: 0 },
  rammer: { hp: 55, speed: 1.6, radius: 0.55, coins: 4, score: 50, contactDamage: 15 },
  // flies: ignores walls (shaft ride)
  swarmer: { hp: 6, speed: 4, radius: 0.3, coins: 1, score: 10, contactDamage: 8 },
  // Glitch Maze: chases, cannot be hurt by weapons (there are none), only crashed while powered up
  ghost: { hp: 9999, speed: 3.4, radius: 0.4, coins: 0, score: 50, contactDamage: 0 },
  // carries a shield in front: shots from the front do little, from behind or from above (blasts) in full
  shielder: { hp: 40, speed: 1.7, radius: 0.45, coins: 3, score: 35, contactDamage: 15 },
  // stays back and mends the monsters around it: take it out first
  healer: { hp: 24, speed: 1.9, radius: 0.35, coins: 3, score: 40, contactDamage: 5 },
  // shimmers, then blinks right next to you
  teleporter: { hp: 18, speed: 2.2, radius: 0.35, coins: 2, score: 30, contactDamage: 14 },
  // a heavyweight: lunges at you with a snap of its jaws
  croc: { hp: 260, speed: 1.5, radius: 0.6, coins: 10, score: 150, contactDamage: 25 },
  // nimble: keeps its distance and throws coconuts that burst where they land
  monkey: { hp: 120, speed: 2.6, radius: 0.4, coins: 8, score: 120, contactDamage: 10 },
  // the biggest thing short of a boss: roars, then stomps the ground around it
  trex: { hp: 420, speed: 1.9, radius: 0.8, coins: 16, score: 300, contactDamage: 30 },
  // the glitch ghost: drifts straight through walls, hard to see until it is close
  phantom: { hp: 30, speed: 2.1, radius: 0.4, coins: 3, score: 45, contactDamage: 16 },
  // under water: small fast fish in schools, and sharks that lunge
  fish: { hp: 6, speed: 3.8, radius: 0.25, coins: 0, score: 6, contactDamage: 7 },
  shark: { hp: 60, speed: 2.4, radius: 0.55, coins: 4, score: 50, contactDamage: 20 },
  // on the Moon: astronauts lost up there, who bound at you in long low-gravity hops (they take a few hits)
  astronaut: { hp: 30, speed: 2.5, radius: 0.38, coins: 2, score: 25, contactDamage: 16 },
  // grey aliens with ray guns: they keep their distance and fire like the shooters, a little quicker on their feet
  alien: { hp: 20, speed: 2.1, radius: 0.33, coins: 2, score: 30, contactDamage: 6 },
  // little flying saucers: they fly over the walls and swoop at you like the bats, a little tougher
  ufo: { hp: 12, speed: 3.6, radius: 0.34, coins: 1, score: 15, contactDamage: 9 },
  // in Winter Wonderland: snowmen, slow and sturdy, who keep their distance and throw snowballs
  snowman: { hp: 45, speed: 1.5, radius: 0.42, coins: 3, score: 35, contactDamage: 10 },
  // Santa's elves gone wild: small, quick, in swarms
  elf: { hp: 8, speed: 4, radius: 0.24, coins: 1, score: 8, contactDamage: 6 },
  // the Frostgrantler: a grumpy shaggy creature of the frost who snatches coins and runs off with them (see GRANTLER)
  grantler: { hp: 35, speed: 3, radius: 0.36, coins: 2, score: 40, contactDamage: 4 },
  // Knecht Ruprecht, the boss: a big man in a long coat at a steady stride (his attacks: see ruprecht.ts)
  ruprecht: { hp: 2600, speed: 2.4, radius: 1.2, coins: 0, score: 2500, contactDamage: 40 },
  // the boss of the Sunken Arcade: crawls after you and lashes out with its tentacles
  kraken: { hp: 2000, speed: 0.9, radius: 2, coins: 0, score: 2500, contactDamage: 40 },
  megaBlock: { hp: 1800, speed: 1.3, radius: 1.6, coins: 0, score: 2000, contactDamage: 40 },
  // moved by the boss system
  wormSegment: { hp: 100, speed: 0, radius: 0.5, coins: 1, score: 40, contactDamage: 30 },
};

/** an elite: `hp` times the health (more would make an elite rammer or tank a wall of health) */
export const ELITE = { hp: 3.5, radius: 1.4, contact: 1.5, score: 5 };
