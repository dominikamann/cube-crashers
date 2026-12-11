import { describe, expect, it } from 'vitest';
import { MAX_MAZE_STREAK_STEPS, SOUNDS, soundsForEvent } from '../../src/audio/sfx';
import { soundDuration } from '../../src/audio/synth';
import { ALL_WEAPONS } from '../../src/sim/config/weapons';
import type { SimEvent } from '../../src/sim/types';

const p = { x: 0, z: 0 };

/** one example per event type; the Record type makes the compiler insist that none is missing */
const EXAMPLES: { [K in SimEvent['type']]: Extract<SimEvent, { type: K }> } = {
  shot: { type: 'shot', weapon: 'pixelBlaster', pos: p },
  discoZap: { type: 'discoZap', playerId: 0, pos: p, enemies: [1], rivals: [], at: [p] },
  weaponSelected: { type: 'weaponSelected', playerId: 0, slot: 1 },
  enemyHit: { type: 'enemyHit', id: 1, pos: p, amount: 5 },
  enemyKilled: { type: 'enemyKilled', kind: 'blob', pos: p, elite: false },
  coinPicked: { type: 'coinPicked', playerId: 0, streak: 1 },
  towerBuilt: { type: 'towerBuilt', kind: 'laser', padId: 0, playerId: 0 },
  buildDenied: { type: 'buildDenied', padId: 0, reason: 'coins', playerId: 0 },
  upgradeDenied: { type: 'upgradeDenied', padId: 0, reason: 'coins', playerId: 0 },
  towerUpgrade: { type: 'towerUpgrade', padId: 0, level: 2, playerId: 0 },
  towerDone: { type: 'towerDone', padId: 0, level: 1 },
  raceLap: { type: 'raceLap', playerId: 0, lap: 1 },
  countdown: { type: 'countdown', n: 3 },
  pvpKill: { type: 'pvpKill', killerId: 0, victimId: 1 },
  killStreak: { type: 'killStreak', playerId: 0, n: 3 },
  killBonus: { type: 'killBonus', kind: 'bounty', killerId: 0, victimId: 1 },
  gunLevel: { type: 'gunLevel', playerId: 0, level: 1, weapon: 'candyCannon' },
  railFired: { type: 'railFired', from: { x: 0, z: 0 }, to: { x: 5, z: 0 } },
  magnetPull: { type: 'magnetPull', from: { x: 0, z: 0 }, to: { x: 5, z: 0 } },
  enemyHealed: { type: 'enemyHealed', pos: { x: 0, z: 0 }, targets: [{ x: 1, z: 0 }] },
  enemyBlink: { type: 'enemyBlink', from: { x: 0, z: 0 }, to: { x: 1, z: 0 } },
  towerHealed: { type: 'towerHealed', pos: { x: 0, z: 0 }, radius: 4, targets: [{ x: 1, z: 0 }] },
  teslaChain: { type: 'teslaChain', points: [{ x: 0, z: 0 }, { x: 2, z: 0 }] },
  cubeTaken: { type: 'cubeTaken', team: 1, playerId: 0 },
  cubeDropped: { type: 'cubeDropped', team: 1, pos: { x: 0, z: 0 } },
  cubeReturned: { type: 'cubeReturned', team: 1 },
  cubeCaptured: { type: 'cubeCaptured', team: 0, playerId: 0 },
  kingMoved: { type: 'kingMoved', pos: { x: 0, z: 0 } },
  zoneTaken: { type: 'zoneTaken', side: 0, teams: true, taken: 1 },
  chestAppeared: { type: 'chestAppeared', pos: { x: 0, z: 0 }, coins: 20 },
  coinOpRule: { type: 'coinOpRule', rule: 'turbo' },
  timeLeft: { type: 'timeLeft', seconds: 60 },
  unicornAppeared: { type: 'unicornAppeared', pos: { x: 0, z: 0 } },
  sharkLeap: { type: 'sharkLeap', pos: { x: 0, z: 0 }, playerId: 0 },
  krakenGrab: { type: 'krakenGrab', playerId: 0 },
  krakenRelease: { type: 'krakenRelease', playerId: 0 },
  emote: { type: 'emote', playerId: 0, emote: 'gg' },
  versusRound: { type: 'versusRound', winner: 0, round: 1 },
  versusEnd: { type: 'versusEnd', winners: [0] },
  mazePixel: { type: 'mazePixel', playerId: 0, streak: 1, left: 10 },
  mazePower: { type: 'mazePower', playerId: 0 },
  mazeGhost: { type: 'mazeGhost', playerId: 0, pos: { x: 0, z: 0 } },
  mazeCaught: { type: 'mazeCaught', playerId: 0 },
  mazeEnd: { type: 'mazeEnd', collected: { 0: 10 } },
  laneLeak: { type: 'laneLeak', pos: { x: 0, z: 0 }, coreHp: 90 },
  laneEnd: { type: 'laneEnd', coreLeft: 1, coins: 120 },
  laneWave: { type: 'laneWave', n: 10, big: true },
  raceEnd: { type: 'raceEnd', laps: { 0: 2 }, medal: 'bronze', winners: [] },
  raceWreck: { type: 'raceWreck', playerId: 0, pos: { x: 0, z: 0 } },
  towerFired: { type: 'towerFired', kind: 'laser', pos: p, target: p },
  towerDestroyed: { type: 'towerDestroyed', kind: 'laser', pos: p },
  playerHit: { type: 'playerHit', playerId: 0, hp: 50, pos: p, amount: 10 },
  vehicleHit: { type: 'vehicleHit', vehicleId: 1, pos: p, amount: 10, by: 0 },
  playerFlung: { type: 'playerFlung', playerId: 0, dir: { x: 1, z: 0 }, dist: 7 },
  playerDown: { type: 'playerDown', playerId: 0 },
  playerRespawn: { type: 'playerRespawn', playerId: 0 },
  playerDowned: { type: 'playerDowned', playerId: 1 },
  playerRevived: { type: 'playerRevived', playerId: 1, by: 0 },
  teamWipe: { type: 'teamWipe' },
  playerOut: { type: 'playerOut', playerId: 0 },
  heartFound: { type: 'heartFound', playerId: 0 },
  logoHit: { type: 'logoHit', pos: { x: 0, z: 0 }, hits: 3 },
  logoEgg: { type: 'logoEgg', pos: { x: 0, z: 0 }, prize: 'coins' },
  creditLost: { type: 'creditLost', credits: 2 },
  jump: { type: 'jump', playerId: 0 },
  stomp: { type: 'stomp', pos: p, radius: 1.2 },
  dash: { type: 'dash', playerId: 0 },
  boost: { type: 'boost', playerId: 0 },
  comboUp: { type: 'comboUp', playerId: 0, mult: 2 },
  comboLost: { type: 'comboLost', playerId: 0 },
  enemyWindup: { type: 'enemyWindup', id: 1, kind: 'rammer', pos: p, dir: p },
  enemyShot: { type: 'enemyShot', pos: p },
  explosion: { type: 'explosion', pos: p, radius: 2 },
  blastWarning: { type: 'blastWarning', pos: p, radius: 1.8 },
  nestPlanted: { type: 'nestPlanted', id: 1 },
  nestDestroyed: { type: 'nestDestroyed', id: 1, pos: p },
  alarmChanged: { type: 'alarmChanged', level: 2 },
  elevatorOpen: { type: 'elevatorOpen' },
  offerOpened: { type: 'offerOpened', pos: p },
  santaThrow: { type: 'santaThrow', from: p, to: p, golden: true },
  ruprechtQuake: { type: 'ruprechtQuake', pos: p },
  grantlerSteal: { type: 'grantlerSteal', playerId: 0, coins: 5, pos: p },
  grantlerCaught: { type: 'grantlerCaught', playerId: 0, coins: 5, pos: p },
  cardPicked: { type: 'cardPicked', playerId: 0, card: { type: 'perk', perk: 'speed' }, level: 1 },
  crateCoins: { type: 'crateCoins', playerId: 0, coins: 25 },
  powerupSpawned: { type: 'powerupSpawned', kind: 'heart', pos: p },
  powerupPicked: { type: 'powerupPicked', kind: 'heart', playerId: 0 },
  kartEnter: { type: 'kartEnter', playerId: 0 },
  siren: { type: 'siren', pos: p },
  witchCackle: { type: 'witchCackle', pos: p, shriek: false },
  kartRam: { type: 'kartRam', pos: p },
  kartJump: { type: 'kartJump', pos: p },
  kartLand: { type: 'kartLand', pos: p },
  kartDestroyed: { type: 'kartDestroyed', pos: p },
  jetpackPicked: { type: 'jetpackPicked', playerId: 0 },
  jetpackEmpty: { type: 'jetpackEmpty', playerId: 0 },
  rareFired: { type: 'rareFired', kind: 'slushMachine', playerId: 0, pos: p },
  rareExpired: { type: 'rareExpired', playerId: 0 },
  bubblePop: { type: 'bubblePop', pos: p },
  floorCleared: { type: 'floorCleared', floor: 0 },
  floorStart: { type: 'floorStart', floor: 1, mapId: 'candy' },
  bought: { type: 'bought', playerId: 0, offer: 0, kind: 'heal' },
  buyDenied: { type: 'buyDenied', playerId: 0, offer: 0 },
  bossSpawn: { type: 'bossSpawn', kind: 'worm' },
  bossAttack: { type: 'bossAttack', kind: 'worm' },
  bossPhase: { type: 'bossPhase', phase: 2 },
  bossDead: { type: 'bossDead', pos: p },
  eggHatch: { type: 'eggHatch', pos: p },
  bossBurst: { type: 'bossBurst', pos: p, kind: 'spider' },
  dominikJoined: { type: 'dominikJoined', pos: p },
  dominikLeft: { type: 'dominikLeft', pos: p },
  hammerThrow: { type: 'hammerThrow', from: p, to: p },
  hammerSlam: { type: 'hammerSlam', pos: p, at: 0 },
  lightning: { type: 'lightning', pos: p },
  laserAim: { type: 'laserAim', pos: p },
  laserFire: { type: 'laserFire', pos: p },
  wormSplit: { type: 'wormSplit', pos: p },
  witchPress: { type: 'witchPress', playerId: 0, pos: p },
  witchRelease: { type: 'witchRelease', playerId: 0, broke: true, pos: p },
  witchDance: { type: 'witchDance', pos: p },
  witchFly: { type: 'witchFly', pos: p, up: true },
  witchDrum: { type: 'witchDrum', pos: p, beat: 3 },
  witchDanceEnd: { type: 'witchDanceEnd', pos: p },
  witchFace: { type: 'witchFace', pos: p },
  witchSweep: { type: 'witchSweep', pos: p, dir: { x: 0, z: 1 } },
  witchTwigs: { type: 'witchTwigs', from: p, to: [p], at: 0 },
  fireCrackle: { type: 'fireCrackle', pos: p },
  heliMissiles: { type: 'heliMissiles', from: p, to: [p], at: 0 },
  heliGun: { type: 'heliGun', pos: p, dir: p },
  heliDown: { type: 'heliDown', pos: p },
  heliUp: { type: 'heliUp', pos: p },
  heliSwoop: { type: 'heliSwoop', pos: p },
  heliRotor: { type: 'heliRotor', pos: p, low: false },
  heliCrash: { type: 'heliCrash', pos: p, at: 0 },
  gameWon: { type: 'gameWon', score: 1000 },
  gameLost: { type: 'gameLost' },
};

describe('soundsForEvent', () => {
  it('gives every event at least one known sound', () => {
    for (const e of Object.values(EXAMPLES)) {
      const s = soundsForEvent(e);
      expect(s.length, e.type).toBeGreaterThan(0);
      for (const x of s) expect(SOUNDS[x.id], x.id).toBeDefined();
    }
  });

  it('gives every weapon its own shot sound', () => {
    const ids = ALL_WEAPONS.map(weapon => soundsForEvent({ type: 'shot', weapon, pos: p })[0].id);
    expect(new Set(ids).size).toBe(ALL_WEAPONS.length);
  });

  it('gives every telegraphing enemy its own warning', () => {
    const ids = (['shooter', 'bomber', 'rammer'] as const).map(kind => soundsForEvent({ type: 'enemyWindup', id: 1, kind, pos: p, dir: p })[0].id);
    expect(new Set(ids).size).toBe(3);
  });

  it('raises the coin pitch with the streak, capped at 12', () => {
    expect(soundsForEvent({ type: 'coinPicked', playerId: 0, streak: 3 })[0].pitch).toBeCloseTo(1.059 ** 3);
    expect(soundsForEvent({ type: 'coinPicked', playerId: 0, streak: 50 })[0].pitch).toBeCloseTo(1.059 ** 12);
  });

  it('gives every maze pixel its own blip, climbing along a streak up to an octave and no further', () => {
    const blip = (streak: number) => soundsForEvent({ type: 'mazePixel', playerId: 0, streak, left: 10 })[0];
    expect(blip(1).id).toBe('mazePixel');
    expect(blip(1).pitch).toBe(1);
    for (let n = 2; n <= MAX_MAZE_STREAK_STEPS + 1; n++) expect(blip(n).pitch, `streak ${n}`).toBeGreaterThan(blip(n - 1).pitch);
    expect(blip(MAX_MAZE_STREAK_STEPS + 1).pitch).toBeCloseTo(2, 1);
    expect(blip(500).pitch).toBe(blip(MAX_MAZE_STREAK_STEPS + 1).pitch);
  });

  it('keeps the maze blip short and quiet, so a run of pixels is a patter and not a wall of noise', () => {
    // a player passes a pixel every sixth of a second
    expect(soundDuration(SOUNDS.mazePixel)).toBeLessThan(1 / 6);
    for (const layer of SOUNDS.mazePixel) expect(layer.volume).toBeLessThanOrEqual(SOUNDS.coin[0].volume);
  });

  it('raises the combo jingle with the multiplier', () => {
    const pitch = (mult: number) => soundsForEvent({ type: 'comboUp', playerId: 0, mult })[0].pitch;
    expect(pitch(3)).toBeGreaterThan(pitch(2));
    expect(pitch(10)).toBeGreaterThan(pitch(9));
  });

  it('gives every rare weapon its own sound', () => {
    const ids = (['slushMachine', 'bubblegumBazooka', 'leafBlower', 'pizzaCutter'] as const).map(kind => soundsForEvent({ type: 'rareFired', kind, playerId: 0, pos: p })[0].id);
    expect(new Set(ids).size).toBe(4);
  });

  it('plays the long siren when the alarm hits 5', () => {
    expect(soundsForEvent({ type: 'alarmChanged', level: 5 })[0].id).toBe('overload');
    expect(soundsForEvent({ type: 'alarmChanged', level: 2 })[0].id).toBe('alarm');
  });
});

describe('capture the cube sounds', () => {
  const ids = (e: Parameters<typeof soundsForEvent>[0], team?: 0 | 1) => soundsForEvent(e, team).map(x => x.id);

  it('sound from the side of the player on this screen', () => {
    expect(ids({ type: 'cubeTaken', team: 0, playerId: 1 }, 0)).toEqual(['alarm']);
    expect(ids({ type: 'cubeTaken', team: 1, playerId: 0 }, 0)).toEqual(['powerupPicked']);
    expect(ids({ type: 'cubeCaptured', team: 0, playerId: 0 }, 0)).toEqual(['gameWon']);
    expect(ids({ type: 'cubeCaptured', team: 1, playerId: 1 }, 0)).toEqual(['gameLost']);
    expect(ids({ type: 'cubeReturned', team: 1 }, 0)).toEqual(['buildDenied']);
  });

  it('without a team every capture is cheered', () => {
    expect(ids({ type: 'cubeCaptured', team: 1, playerId: 1 })).toEqual(['gameWon']);
  });
});

describe('the floor biting at your feet', () => {
  it('sounds as a soft crackle, quieter than a hit, not as one', () => {
    const at = { x: 0, z: 0 };
    expect(soundsForEvent({ type: 'playerHit', playerId: 0, hp: 90, pos: at, amount: 2.5, ground: true }).map(x => x.id)).toEqual(['groundHurt']);
    expect(soundsForEvent({ type: 'playerHit', playerId: 0, hp: 90, pos: at, amount: 10 }).map(x => x.id)).toEqual(['playerHit']);
    expect(Math.max(...SOUNDS.groundHurt.map(l => l.volume))).toBeLessThan(SOUNDS.playerHit[0].volume / 2);
  });
});

describe('the kick-off', () => {
  it("is a referee's whistle at GO!, after the rising beeps", () => {
    expect(soundsForEvent({ type: 'countdown', n: 0 }).map(x => x.id)).toEqual(['kickoff']);
    expect(soundsForEvent({ type: 'countdown', n: 3 }).map(x => x.id)).toEqual(['comboUp']);
    // (high and trilling, as a whistle is)
    expect(Math.max(...SOUNDS.kickoff.map(l => l.freq))).toBeGreaterThan(2000);
    expect(SOUNDS.kickoff.some(l => l.vibrato && l.vibrato.rate > 20)).toBe(true);
  });
});
