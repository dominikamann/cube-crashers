import { ENEMIES } from '../config/enemies';
import { BLOCKS_ENEMY, nearestFree } from '../map/tilemap';
import type { Blast, BossState, Enemy, Player, SimState, Vec2 } from '../types';
import { dist } from '../util';
import { spawnEnemy } from './enemies';

/**
 * Knecht Ruprecht, Santa's dark companion, as a boss: a big man in a long brown coat with a hood, a birch rod in one
 * hand and a sack over his shoulder. He sweeps his rod out in a line at whoever is nearest (it throws them back), he
 * throws lumps of coal at everyone, he lets elves out of his sack, and he brings his rod down on the ground so the
 * shock runs out round him in rings. When he falls he leaves a golden crate.
 */
export const RUPRECHT = {
  hp: ENEMIES.ruprecht.hp,
  speed: ENEMIES.ruprecht.speed,
  radius: ENEMIES.ruprecht.radius,
  /** his rod: this many strikes in a line ahead of him, each this far apart; what one does, and how far it throws */
  rodLine: 5,
  rodStep: 1.4,
  rodDamage: 38,
  rodFling: 3,
  /** his coal: this many lumps at each player (one where they stand, the rest where they run to and round them) */
  coal: 3,
  coalDamage: 28,
  coalRadius: 1.8,
  /** the first lump at each player follows them in the air this far a tick (slower than they run: running gets away) */
  coalHoming: 0.07,
  /** his sack: this many elves come out of it (and one more with every phase), no more while this many are about */
  elves: 5,
  elvesCap: 14,
  /** his quake: he brings his rod down on the ground with both hands and the shock runs out in rings round him,
   *  one after the other, throwing whoever it hits away from him (more of it, the more he is hurt) */
  quakeRings: [2.6, 4.6, 6.6, 8.6],
  /** (each ring is laid of strikes this far apart at most, each hitting this far: side by side, never one over
   *  another, so a ring hits a player once) */
  quakeGap: 2.35,
  quakeRadius: 0.8,
  quakeDamage: 30,
  quakeFling: 2.5,
  /** he attacks this much more often than the other bosses */
  haste: 0.65,
};

type Telegraph = (s: SimState, pos: Vec2, radius: number, damage: number, delay?: number, more?: Pick<Blast, 'fling' | 'hidden' | 'bolt' | 'coal' | 'homing' | 'follow'>) => void;

/** one of Knecht Ruprecht's attacks, on those he sees (`alive`); `warn`: the ticks of warning a blow has */
export function ruprechtAttack(s: SimState, b: BossState, body: Enemy, alive: Player[], telegraph: Telegraph, warn: number): void {
  const roll = s.rng.next();
  const p = alive.reduce((a, c) => (dist(c.pos, body.pos) < dist(a.pos, body.pos) ? c : a));
  const elves = s.enemies.filter(e => e.kind === 'elf' && e.hp > 0).length;
  const rings = RUPRECHT.quakeRings.slice(0, 2 + b.phase);
  // (the quake comes more often the more he is hurt, and only when someone is within its reach)
  const quake = b.phase === 1 ? 0.18 : b.phase === 2 ? 0.26 : 0.34;
  const near = (reach: number) => dist(p.pos, body.pos) < reach;
  if (roll >= 0.22 && roll < 0.22 + quake && near(rings[rings.length - 1] + 1.5)) {
    s.events.push({ type: 'bossAttack', kind: 'ruprecht' });
    // (the heavy blow of the rod on the ground, to be heard)
    s.events.push({ type: 'ruprechtQuake', pos: { ...body.pos } });
    rings.forEach((r, k) => {
      // (as many as it takes for the straight gap between two to be no more than quakeGap)
      const n = Math.ceil(Math.PI / Math.asin(Math.min(1, RUPRECHT.quakeGap / (2 * r))));
      for (let i = 0; i < n; i++) {
        const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
        const dx = Math.cos(a) * r, dz = Math.sin(a) * r;
        // (the rings stay round him while he walks on: one cannot just step out of them)
        telegraph(s, { x: body.pos.x + dx, z: body.pos.z + dz }, RUPRECHT.quakeRadius, RUPRECHT.quakeDamage, warn + k * 30, { fling: { from: { ...body.pos }, dist: RUPRECHT.quakeFling }, follow: { id: body.id, dx, dz } });
      }
    });
  } else if (roll < 0.22 && elves < RUPRECHT.elvesCap) {
    // the sack: elves tumble out round him
    const n = RUPRECHT.elves + b.phase - 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      spawnEnemy(s, 'elf', nearestFree(s.map, { x: body.pos.x + Math.cos(a) * (body.radius + 0.8), z: body.pos.z + Math.sin(a) * (body.radius + 0.8) }, 0.3, BLOCKS_ENEMY));
    }
    s.events.push({ type: 'bossAttack', kind: 'ruprecht' });
  } else if (roll < 0.22 + quake + 0.34 && near(RUPRECHT.rodLine * RUPRECHT.rodStep + body.radius + 2)) {
    // the rod: a sweep in a line at the nearest, and (once hurt) a second one to each side of it
    const d = dist(body.pos, p.pos) || 1;
    const dir = { x: (p.pos.x - body.pos.x) / d, z: (p.pos.z - body.pos.z) / d };
    const arms = b.phase >= 2 ? [0, -0.5, 0.5] : [0];
    for (const turn of arms) {
      const c = Math.cos(turn), sn = Math.sin(turn);
      const arm = { x: dir.x * c - dir.z * sn, z: dir.x * sn + dir.z * c };
      for (let i = 1; i <= RUPRECHT.rodLine; i++) {
        const dx = arm.x * (body.radius + i * RUPRECHT.rodStep - 0.6), dz = arm.z * (body.radius + i * RUPRECHT.rodStep - 0.6);
        // (his sweep comes with him as he strides on)
        telegraph(s, { x: body.pos.x + dx, z: body.pos.z + dz }, 1.2, RUPRECHT.rodDamage, warn + i * 3, { fling: { from: { ...body.pos }, dist: RUPRECHT.rodFling }, follow: { id: body.id, dx, dz } });
      }
    }
    s.events.push({ type: 'bossAttack', kind: 'ruprecht' });
  } else {
    s.events.push({ type: 'bossAttack', kind: 'ruprecht' });
    // the coal: a lump where each player stands, and more where they are running to and round them (no ring on the
    // floor: the lumps are seen flying in, and that is the warning)
    const lump = { hidden: true, coal: { ...body.pos } };
    for (const q of alive) {
      // (the first one follows them a little in the air: standing still, it gets them)
      telegraph(s, q.pos, RUPRECHT.coalRadius, RUPRECHT.coalDamage, warn, { ...lump, homing: { target: q.id, speed: RUPRECHT.coalHoming } });
      for (let i = 1; i < RUPRECHT.coal + b.phase - 1; i++) {
        const a = s.rng.next() * Math.PI * 2, r = 0.8 + s.rng.next() * 1.8;
        telegraph(s, { x: q.pos.x + q.facing.x * 2.2 * i + Math.cos(a) * r, z: q.pos.z + q.facing.z * 2.2 * i + Math.sin(a) * r }, RUPRECHT.coalRadius * 0.85, RUPRECHT.coalDamage, warn + i * 10, lump);
      }
    }
  }
}
