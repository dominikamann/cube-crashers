import { clearSpot } from './ground';
import { PLAYER_RADIUS } from '../config/balance';
import { ALL_PERKS, PERK_MAX } from '../config/perks';
import { ALL_RARE, RARE } from '../config/rare';
import { ALL_WEAPONS, MAX_WEAPON_LEVEL, MAX_WEAPONS } from '../config/weapons';
import { BLOCKS_WALKER, isFree, nearestFree } from '../map/tilemap';
import { fightSpots } from '../map/fight-spots';
import type { Card, Crate, Player, RareKind, SimState, Vec2, WeaponKind } from '../types';
import { dist } from '../util';
import { inFlight, SANTA } from './santa';

export const CRATE_PICKUP_RADIUS = 0.8;
export const CARD_PICKUP_RADIUS = 0.7;
export const CARD_DISTANCE = 1.8;
export const MIN_CARD_GAP = 1.6;
/** how far a card keeps from a parked vehicle's middle */
const PARKED_CLEAR = 1.6;
export const CARD_ARM_TICKS = 30;
export const OFFER_TICKS = 900;
export const EMPTY_CRATE_COINS = 25;
/** crates lying around at the start where the difficulty has no say: versus, Boss Rush, Boss Brawl */
export const START_CRATES = 3;
/** in the Tower Run and on a single floor, every nest of this many leaves a crate (the first one does) */
export const NEST_CRATE_EVERY = 2;

/** Adds the weapon or raises its level. Returns the level it has afterwards. */
/** which rare weapon a golden card is, from one roll: each of ALL_RARE as often, the launcher and the hammer now and then */
export function goldenCard(roll: number): RareKind {
  const k = roll * (ALL_RARE.length + RARE.missileCard + RARE.hammerCard);
  return k < ALL_RARE.length ? ALL_RARE[Math.floor(k)] : k < ALL_RARE.length + RARE.missileCard ? 'missileLauncher' : 'thunderHammer';
}

export function grantWeapon(p: Player, kind: WeaponKind): number {
  const held = p.weapons.find(w => w.kind === kind);
  if (held) {
    held.level = Math.min(MAX_WEAPON_LEVEL, held.level + 1);
    return held.level;
  }
  if (p.weapons.length < MAX_WEAPONS) p.weapons.push({ kind, level: 1, cooldown: 0 });
  return 1;
}

function options(s: SimState, p: Player): Card[] {
  const cards: Card[] = [];
  for (const kind of ALL_WEAPONS) {
    const held = p.weapons.find(w => w.kind === kind);
    if (!held && !s.unlocks.weapons.includes(kind)) continue;
    if (held ? held.level < MAX_WEAPON_LEVEL : p.weapons.length < MAX_WEAPONS) cards.push({ type: 'weapon', weapon: kind });
  }
  for (const perk of ALL_PERKS) {
    if (p.perks[perk] < PERK_MAX[perk]) cards.push({ type: 'perk', perk });
  }
  return cards;
}

/** Spots around the crate, on free floor and at least MIN_CARD_GAP apart, so every card can be chosen. Given the way
 *  the opener looks, they stand in a row a few steps ahead of them, left and right of the way on: in first person
 *  they show without turning round, and walking straight on does not take one by mistake. */
export function cardPositions(s: SimState, pos: Vec2, n: number, ahead?: Vec2): Vec2[] {
  const out: Vec2[] = [];
  // (nor on a parked vehicle, which nobody can walk into: kept clear by the widest one's reach and a player's)
  const parked = s.vehicles.filter(v => v.driverId === null && v.air === 0);
  const fits = (c: Vec2) => isFree(s.map, c, PLAYER_RADIUS, BLOCKS_WALKER) && !out.some(o => dist(o, c) < MIN_CARD_GAP) && !parked.some(v => dist(v.pos, c) < PARKED_CLEAR);
  if (ahead) {
    // a row across the way on, a few steps ahead: one each side of the way, then further out; straight ahead last
    const len = Math.hypot(ahead.x, ahead.z) || 1, fx = ahead.x / len, fz = ahead.z / len;
    for (const on of [2.8, 3.6, 2.0, 4.4])
      for (const side of [1, -1, 2.6, -2.6, 4.2, -4.2, 0]) {
        if (out.length >= n) break;
        const c = { x: pos.x + fx * on - fz * side, z: pos.z + fz * on + fx * side };
        if (fits(c)) out.push(c);
      }
    if (out.length === n) return out;
  }
  for (const dist_ of [CARD_DISTANCE, CARD_DISTANCE + 0.8, CARD_DISTANCE + 1.6, CARD_DISTANCE + 2.4]) {
    for (let i = 0; i < 24; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / 24;
      if (out.length >= n) break;
      const c = { x: pos.x + Math.cos(a) * dist_, z: pos.z + Math.sin(a) * dist_ };
      if (fits(c)) out.push(c);
    }
    if (out.length === n) return out;
  }
  // nowhere near enough room: line them up on free floor nearby
  while (out.length < n) out.push(nearestFree(s.map, pos, PLAYER_RADIUS, BLOCKS_WALKER, CARD_DISTANCE + out.length * MIN_CARD_GAP));
  return out;
}

function openCrate(s: SimState, crate: Crate, p: Player): void {
  // a money bag: just the coins
  if (crate.coins) {
    p.coins += crate.coins;
    s.events.push({ type: 'crateCoins', playerId: p.id, coins: crate.coins, chest: true });
    return;
  }
  const pool = options(s, p);
  if (pool.length === 0 && !crate.prize) {
    p.coins += EMPTY_CRATE_COINS;
    s.events.push({ type: 'crateCoins', playerId: p.id, coins: EMPTY_CRATE_COINS });
    return;
  }
  const cards: Card[] = [];
  while (cards.length < 3 && pool.length > 0) cards.push(...pool.splice(Math.floor(s.rng.next() * pool.length), 1));
  if (crate.prize) cards.unshift({ type: 'rare', rare: crate.prize });
  else if (s.rng.next() < (crate.golden ? SANTA.goldenRareChance : RARE.cardChance)) cards[0] = { type: 'rare', rare: goldenCard(s.rng.next()) };
  s.offers.push({
    id: s.nextId++,
    pos: { ...crate.pos },
    cards,
    cardPos: cardPositions(s, crate.pos, cards.length, p.facing),
    armedAt: s.tick + CARD_ARM_TICKS,
    expiresAt: s.tick + OFFER_TICKS,
  });
  s.events.push({ type: 'offerOpened', pos: { ...crate.pos } });
}

export function takeCard(s: SimState, p: Player, card: Card): void {
  let level: number;
  if (card.type === 'weapon') {
    level = grantWeapon(p, card.weapon);
  } else if (card.type === 'rare') {
    p.rare = { kind: card.rare, until: s.tick + RARE.durationTicks, cooldown: 0 };
    p.rareSelected = true;
    level = 1;
  } else {
    // any player can pick a card another one opened: never past the maximum
    if (p.perks[card.perk] < PERK_MAX[card.perk]) {
      p.perks[card.perk]++;
      if (card.perk === 'dash') p.dashCharges++;
    }
    level = p.perks[card.perk];
  }
  s.events.push({ type: 'cardPicked', playerId: p.id, card, level });
}

export function placeStartCrates(s: SimState, count = START_CRATES): void {
  const spots = [...fightSpots(s).crates];
  for (let i = 0; i < count && spots.length > 0; i++) {
    const [pos] = spots.splice(Math.floor(s.rng.next() * spots.length), 1);
    s.crates.push({ id: s.nextId++, pos: { ...clearSpot(s, pos) } });
  }
}

/** A fallen elite leaves a crate, as long as the floor still has one to give (see DifficultyDef.crates). */
export function dropEliteCrate(s: SimState, pos: Vec2): void {
  if (s.eliteCrates !== undefined) {
    if (s.eliteCrates <= 0) return;
    s.eliteCrates--;
  }
  s.crates.push({ id: s.nextId++, pos: { ...clearSpot(s, pos) }, ...hiddenPrize(s, RARE.missileCrate.elite) });
}

/**
 * Now and then a crate hides the Lock-On Launcher (see RARE.missileCrate): as a golden card among its cards.
 * (Its dice are the crate's number and the tick, not the game's: the game's own rolls stay what they were.)
 */
export function hiddenPrize(s: SimState, chance: number): { prize?: 'missileLauncher' } {
  const roll = ((Math.imul(s.nextId, 0x9e3779b1) ^ Math.imul(s.tick + 1, 0x85ebca6b)) >>> 0) / 0x100000000;
  return roll < chance ? { prize: 'missileLauncher' } : {};
}

export function updateOffers(s: SimState): void {
  const alive = s.players.filter(p => p.downUntil === null);
  s.crates = s.crates.filter(c => {
    // (one of Santa's still in the air: not yet)
    if (inFlight(s, c)) return true;
    const opener = alive.find(p => dist(p.pos, c.pos) <= CRATE_PICKUP_RADIUS);
    if (!opener) return true;
    openCrate(s, c, opener);
    return false;
  });
  s.offers = s.offers.filter(o => {
    if (s.tick >= o.expiresAt) return false;
    if (s.tick < o.armedAt) return true;
    for (const p of alive) {
      const i = o.cardPos.findIndex(c => dist(c, p.pos) <= CARD_PICKUP_RADIUS);
      if (i < 0) continue;
      takeCard(s, p, o.cards[i]);
      return false;
    }
    return true;
  });
}
