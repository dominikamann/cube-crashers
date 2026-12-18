import { roofAt } from '../map/heights';
import { clampAimPitch, monsterHead, SHOT_HEIGHT, upInTheAir } from './shot-height';
import { PLAYER_RADIUS } from '../config/balance';
import { coinOpRule, jumpLift, pvpDamage, rivals } from './versus';
import { damagePlayer } from './player';
import { BLASTER, FALLOFF, BOMB, BOOMERANG, BUBBLE_WAND, CANDY, DISCO, HOTDOG, MAGNET, MINE, RAIL, SWATTER, SWORD, WEAPONS, YOYO, levelMul } from '../config/weapons';
import { BLOCKS_WALKER, hasLos, moveCircle, Tile, tileAt, groundAt } from '../map/tilemap';
import { DT, type HeldWeapon, type Intent, type Player, type Projectile, type SimState, type Vec2 } from '../types';
import { dist, nearestEnemies, targets } from '../util';
import { hitMany, isBossBody } from './combat';
import { airborne, fireRare, flightHeight } from './rare';

function rotate(v: Vec2, rad: number): Vec2 {
  const c = Math.cos(rad), si = Math.sin(rad);
  return { x: v.x * c - v.z * si, z: v.x * si + v.z * c };
}

/** The aim point, pulled in to at most `range` tiles from the player. */
function aimWithin(p: Player, range: number): Vec2 {
  const d = dist(p.pos, p.aimPoint);
  if (d <= range) return { ...p.aimPoint };
  return { x: p.pos.x + ((p.aimPoint.x - p.pos.x) / d) * range, z: p.pos.z + ((p.aimPoint.z - p.pos.z) / d) * range };
}

function bolt(s: SimState, p: Player, w: HeldWeapon, pos: Vec2, dir: Vec2, speed: number, range: number, damage: number): Projectile {
  return {
    id: s.nextId++,
    kind: w.kind,
    behavior: 'bolt',
    pos,
    vel: { x: dir.x * speed, z: dir.z * speed },
    damage,
    pierce: 0,
    until: s.tick + Math.ceil((range / speed) * 60),
    hitIds: [],
    ownerId: p.id,
  };
}

/** Fires `w` toward the player's aim. Returns false if the shot would be wasted and should not use the charge. */
function fire(s: SimState, p: Player, w: HeldWeapon): boolean {
  const def = WEAPONS[w.kind];
  const damage = def.damage * levelMul(w.level);

  switch (w.kind) {
    case 'pixelBlaster': {
      const bolts = 1 + Math.floor((w.level - 1) / 2);
      for (let i = 0; i < bolts; i++) {
        const off = (i - (bolts - 1) / 2) * 0.25;
        const pos = { x: p.pos.x - p.aim.z * off, z: p.pos.z + p.aim.x * off };
        // (it flies on past its full reach, weaker with every tile: see FALLOFF)
        const b = bolt(s, p, w, pos, p.aim, BLASTER.speed, BLASTER.range + FALLOFF.tiles, (def.damage * BLASTER.power[w.level - 1]) / bolts);
        s.projectiles.push({ ...b, from: { ...pos }, range: BLASTER.range });
      }
      return true;
    }
    case 'laserSword':
    case 'flySwatter': {
      const arc = w.kind === 'flySwatter' ? SWATTER : SWORD;
      const radius = arc.radius + arc.radiusPerLevel * (w.level - 1);
      const minDot = Math.cos((arc.halfArcDeg * Math.PI) / 180);
      const inArc = targets(s).filter(e => {
        const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        return d <= radius + e.radius && (d <= 0.6 || (dx * p.aim.x + dz * p.aim.z) / d >= minDot);
      });
      hitMany(s, inArc, damage, w.kind, p.id);
      // versus: the blade cuts rivals in the arc too
      for (const r of rivals(s, p.id)) {
        const dx = r.pos.x - p.pos.x, dz = r.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > radius + PLAYER_RADIUS || (d > 0.6 && (dx * p.aim.x + dz * p.aim.z) / d < minDot)) continue;
        damagePlayer(s, r, pvpDamage(damage), 'other', p.id);
      }
      return true;
    }
    case 'pixelRail': {
      // the beam runs until the first wall
      let reach = 0;
      // (the sniper: full damage through everyone in its way, as far as the first wall, however far that is)
      const far = Math.hypot(s.map.w, s.map.h);
      const wallAt = (d: number) => tileAt(s.map, p.pos.x + p.aim.x * d, p.pos.z + p.aim.z * d) === Tile.Wall;
      // (fired from up on a roof, it leaves the roof under one's feet first: only a wall beyond it stops it)
      if (p.perched) while (reach < far && wallAt(reach)) reach += 0.25;
      while (reach < far && !wallAt(reach)) reach += 0.25;
      // (in first person the beam goes along the view: up into the sky over the heads of those in its way, or
      // down into the floor, where it stops)
      const tilt = p.aimPitch !== undefined ? Math.tan(clampAimPitch(p.aimPitch)) : 0;
      const eye = SHOT_HEIGHT.eye + (upInTheAir(p) ? flightHeight(s, p) : p.perched ? roofAt(s.map, p.pos.x, p.pos.z) : 0) - SHOT_HEIGHT.floor;
      // (on a flat map it meets the floor here; over hills the land itself decides, see below)
      // (not from a roof: the roofs are drawn higher than the rules count them, so where the view meets the floor
      // is not known here; the beam then hits all on its line, as far as a wall)
      if (tilt < 0 && !s.map.terrain && !p.perched) reach = Math.min(reach, (eye + SHOT_HEIGHT.floor) / -tilt);
      const beamAt = (along: number) => eye + tilt * along;
      // (the height pilot: over hills the beam is a line in the air, from the eyes along the view in first person,
      // else from the hand to the ground at the crosshair; a hill in its way ends it, and it hits only what is on it)
      const m = s.map, g0 = groundAt(m, p.pos.x, p.pos.z);
      const hand = g0 + (p.aimPitch !== undefined ? eye : 0) + SHOT_HEIGHT.floor + (p.aimPitch === undefined ? (upInTheAir(p) ? flightHeight(s, p) : 0) : 0);
      const toAim = Math.max(1, Math.hypot(p.aimPoint.x - p.pos.x, p.aimPoint.z - p.pos.z));
      const slope = p.aimPitch !== undefined ? tilt : (groundAt(m, p.aimPoint.x, p.aimPoint.z) + SHOT_HEIGHT.floor - hand) / toAim;
      const lineAt = (along: number) => hand + slope * along;
      if (m.terrain) for (let d = 0.5; d < reach; d += 0.25) if (groundAt(m, p.pos.x + p.aim.x * d, p.pos.z + p.aim.z * d) > lineAt(d)) {
        reach = d;
        break;
      }
      const onLine = (q: Vec2, r: number, head: number) => {
        const qx = q.x - p.pos.x, qz = q.z - p.pos.z;
        const along = qx * p.aim.x + qz * p.aim.z;
        if (!(along > 0 && along <= reach + r && Math.abs(qx * -p.aim.z + qz * p.aim.x) <= r + RAIL.width)) return false;
        if (m.terrain) {
          const over = lineAt(along) - groundAt(m, q.x, q.z) - SHOT_HEIGHT.floor;
          return over >= -0.6 && over <= head;
        }
        return tilt <= 0 || beamAt(along) <= head;
      };
      hitMany(s, targets(s).filter(e => onLine(e.pos, e.radius, monsterHead(s, e))), damage, w.kind, p.id);
      for (const r of rivals(s, p.id)) if (onLine(r.pos, PLAYER_RADIUS, SHOT_HEIGHT.split + (upInTheAir(r) ? flightHeight(s, r) : jumpLift(s, r)))) damagePlayer(s, r, pvpDamage(damage), 'shot', p.id);
      s.events.push({ type: 'railFired', from: { ...p.pos }, to: { x: p.pos.x + p.aim.x * reach, z: p.pos.z + p.aim.z * reach }, playerId: p.id });
      return true;
    }
    case 'candyCannon': {
      const pellets = CANDY.pellets + (w.level - 1);
      const spread = (CANDY.spreadDeg * Math.PI) / 180;
      for (let i = 0; i < pellets; i++) {
        const dir = rotate(p.aim, -spread / 2 + (spread * i) / (pellets - 1));
        s.projectiles.push({ ...bolt(s, p, w, { ...p.pos }, dir, CANDY.speed, CANDY.tiers[CANDY.tiers.length - 1][0], def.damage), from: { ...p.pos }, range: CANDY.range, tiers: CANDY.tiers });
      }
      return true;
    }
    case 'hotdogSlinger':
    case 'bomb': {
      const hotdog = w.kind === 'hotdogSlinger';
      const target = aimWithin(p, hotdog ? HOTDOG.range : BOMB.range);
      s.projectiles.push({
        id: s.nextId++,
        kind: w.kind,
        behavior: 'lob',
        pos: { ...p.pos },
        vel: { x: 0, z: 0 },
        damage: 0,
        pierce: 0,
        hitIds: [],
        ownerId: p.id,
        from: { ...p.pos },
        target,
        launchedAt: s.tick,
        until: s.tick + (hotdog ? HOTDOG.flightTicks : BOMB.flightTicks),
        land: hotdog
          ? { radius: HOTDOG.radius, damage, duration: HOTDOG.durationTicks, interval: HOTDOG.intervalTicks, impact: HOTDOG.impact * (damage / WEAPONS.hotdogSlinger.damage), slows: true }
          : { radius: BOMB.radius, damage },
      });
      return true;
    }
    case 'joystickBoomerang':
    case 'yoyoLauncher': {
      // the yo-yo is a short, fast boomerang on a string
      const def = w.kind === 'yoyoLauncher' ? YOYO : BOOMERANG;
      s.projectiles.push({
        id: s.nextId++,
        kind: w.kind,
        behavior: 'boomerang',
        leftRoof: !p.perched,
        pos: { ...p.pos },
        vel: { x: p.aim.x * def.speed, z: p.aim.z * def.speed },
        damage,
        pierce: Infinity,
        until: s.tick + 240,
        hitIds: [],
        ownerId: p.id,
        travelled: 0,
        range: def.distance,
        returning: false,
      });
      return true;
    }
    case 'bubbleWand':
      s.projectiles.push(bolt(s, p, w, { ...p.pos }, p.aim, BUBBLE_WAND.speed, BUBBLE_WAND.range, damage));
      return true;
    case 'magnetGlove': {
      const to = aimWithin(p, MAGNET.range);
      const minDot = Math.cos((MAGNET.halfArcDeg * Math.PI) / 180);
      const inCone = (q: Vec2, r: number) => {
        const dx = q.x - p.pos.x, dz = q.z - p.pos.z;
        const d = Math.hypot(dx, dz);
        return d <= MAGNET.range + r && (d < 0.6 || (dx * p.aim.x + dz * p.aim.z) / d >= minDot);
      };
      const inside = targets(s).filter(e => inCone(e.pos, e.radius));
      hitMany(s, inside, damage, w.kind, p.id);
      for (const e of inside) {
        // bosses are too heavy to move
        if (isBossBody(s, e)) continue;
        const dx = to.x - e.pos.x, dz = to.z - e.pos.z;
        e.knock = { x: dx * MAGNET.pull, z: dz * MAGNET.pull };
        // (dazed by the pull: slow for a moment where it lands)
        e.slowUntil = Math.max(e.slowUntil, s.tick + MAGNET.slowTicks);
      }
      // versus: rivals in the cone are yanked toward you
      for (const r of rivals(s, p.id)) {
        if (!inCone(r.pos, PLAYER_RADIUS)) continue;
        const dx = p.pos.x - r.pos.x, dz = p.pos.z - r.pos.z;
        const d = Math.hypot(dx, dz);
        const step = Math.max(0, Math.min(MAGNET.rivalPull, d - 1));
        if (d > 1e-6) moveCircle(s.map, r.pos, (dx / d) * step, (dz / d) * step, PLAYER_RADIUS, BLOCKS_WALKER);
        damagePlayer(s, r, pvpDamage(damage), 'other', p.id);
      }
      s.events.push({ type: 'magnetPull', from: { ...p.pos }, to });
      return true;
    }
    case 'discoBall': {
      // up it goes, and lets its beams go at once and again while it hangs there (see discoPulse)
      p.disco = { next: s.tick, left: DISCO.pulses, damage, targets: DISCO.targets + (w.level - 1) };
      discoPulse(s, p);
      return true;
    }
    case 'bananaMine': {
      // thrown in a short arc to where you aim, as a bomb is: you see where it lands (and lies, see layMine)
      const target = aimWithin(p, MINE.throwRange);
      s.projectiles.push({
        id: s.nextId++,
        kind: w.kind,
        behavior: 'lob',
        pos: { ...p.pos },
        vel: { x: 0, z: 0 },
        damage: 0,
        pierce: 0,
        hitIds: [],
        ownerId: p.id,
        from: { ...p.pos },
        target,
        launchedAt: s.tick,
        until: s.tick + MINE.flightTicks,
        land: { radius: MINE.radius, damage, mine: true },
      });
      return true;
    }
  }
}

/**
 * A burst of the Disco Ball's beams, when one is due: to the nearest monsters (and rivals in versus) in sight; with
 * nobody in reach it still flashes, so you see it went off. The ball goes with whoever threw it and bursts when they fall.
 */
function discoPulse(s: SimState, p: Player): void {
  const d = p.disco;
  if (!d || s.tick < d.next) return;
  // (gone when they fell, and when its time passed unseen: a stage without weapons, the maze, came between)
  if (p.downUntil !== null || d.left <= 0 || s.tick > d.next + DISCO.everyTicks) {
    p.disco = null;
    return;
  }
  const pulse = DISCO.pulses - d.left;
  d.left--;
  d.next = s.tick + DISCO.everyTicks;
  const hits = nearestEnemies(s, p.pos, DISCO.range, d.targets);
  hitMany(s, hits, d.damage, 'discoBall', p.id);
  const near = rivals(s, p.id)
    // (it hangs in the air and flashes all round: rivals on a jetpack are not out of its reach, only a jump is)
    .filter(r => (r.flying || (r.descent ?? 0) > 0 || !airborne(r)) && dist(r.pos, p.pos) <= DISCO.range && hasLos(s.map, p.pos, r.pos))
    .sort((a, b) => dist(a.pos, p.pos) - dist(b.pos, p.pos))
    .slice(0, Math.max(0, d.targets - hits.length));
  for (const r of near) damagePlayer(s, r, pvpDamage(d.damage), 'shot', p.id);
  // (who was hit, for the show: a beam from the ball to each of them)
  s.events.push({ type: 'discoZap', playerId: p.id, pos: { ...p.pos }, enemies: hits.map(e => e.id), rivals: near.map(r => r.id), at: [...hits, ...near].map(o => ({ ...o.pos })), pulse });
  if (d.left <= 0) p.disco = null;
}

export function updateWeapons(s: SimState, intents: Map<number, Intent>): void {
  // the Glitch Maze is played without weapons
  if (s.run.stage === 'maze') return;
  for (const p of s.players) {
    const rate = s.tick < p.rapidUntil || coinOpRule(s) === 'rapid' ? 2 : 1;
    for (const w of p.weapons) {
      w.cooldown -= DT * rate;
      if (w.cooldown < 1e-9) w.cooldown = 0;
    }
    discoPulse(s, p);
    if (p.downUntil !== null || p.flung || !intents.get(p.id)?.fire) continue;
    // (swords only: the special weapon stays in its holster, the sword is fired below)
    if (p.rareSelected && p.rare && coinOpRule(s) !== 'swords') {
      const kind = p.rare.kind;
      // (every shot says so, the Slush Machine's every sixth tick too, whenever the trigger was pulled; only the Leaf
      // Blower, which blows every tick, says so every sixth)
      if (fireRare(s, p) && (kind !== 'leafBlower' || s.tick % 6 === 0)) s.events.push({ type: 'rareFired', kind, playerId: p.id, pos: { ...p.pos } });
      continue;
    }
    const w = p.weapons[p.selected];
    if (!w || w.cooldown > 0) continue;
    // coin-op chaos: swords only, whatever is in your hand
    const use = coinOpRule(s) === 'swords' ? { ...w, kind: 'laserSword' as const } : w;
    if (fire(s, p, use)) {
      w.cooldown = WEAPONS[use.kind].cooldown;
      s.events.push({ type: 'shot', weapon: use.kind, pos: { ...p.pos }, playerId: p.id });
    }
  }
}
