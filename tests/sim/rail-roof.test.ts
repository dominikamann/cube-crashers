import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { createSim } from '../../src/sim/sim';
import { spawnEnemy } from '../../src/sim/systems/enemies';
import { updateWeapons } from '../../src/sim/systems/weapons';
import { Tile } from '../../src/sim/map/tilemap';
import { isBoundary } from '../../src/sim/map/heights';
describe('the Pixel Rail fired from a roof', () => {
  it('leaves the roof under one\'s feet and hits a monster below', () => {
    const s = createSim(FLOORS.floor01.map, 3);
    s.enemies = [];
    const m = s.map;
    let at: { x: number; z: number } | null = null;
    for (let z = 2; z < m.h - 2 && !at; z++) for (let x = 2; x < m.w - 12 && !at; x++) {
      // (a block inside the arena: nobody stands on the wall round the map)
      if (m.tiles[z * m.w + x] !== Tile.Wall || isBoundary(m, x + 0.5, z + 0.5)) continue;
      let ok = true;
      for (let k = 1; k <= 10; k++) if (m.tiles[z * m.w + x + k] !== Tile.Floor) ok = false;
      if (ok) at = { x: x + 0.5, z: z + 0.5 };
    }
    const a = s.players[0];
    a.pos = { ...at! };
    a.perched = true;
    a.aim = { x: 1, z: 0 };
    a.aimPitch = -0.25;
    a.weapons = [{ kind: 'pixelRail', level: 1, cooldown: 0 }];
    a.selected = 0;
    const e = spawnEnemy(s, 'tank', { x: at!.x + 6, z: at!.z });
    e.speed = 0;
    const hp = e.hp;
    a.aimPoint = { ...e.pos };
    // (straight to the weapons: a whole step would first put the player back down, who got up there by hand)
    updateWeapons(s, new Map([[a.id, { move: { x: 0, z: 0 }, jump: false, fly: false, dash: false, use: false, hold: false, fire: true, aim: null, pitch: null, select: null, buy: [], ready: false }]]));
    expect(e.hp).toBeLessThan(hp);
  });
});

describe('thrown from a roof', () => {
  it('the Thunder Hammer and the pizza cutter leave the roof under one\'s feet and go on', async () => {
    const { RARE } = await import('../../src/sim/config/rare');
    const { fireRare } = await import('../../src/sim/systems/rare');
    const { updateProjectiles } = await import('../../src/sim/systems/combat');
    for (const kind of ['thunderHammer', 'pizzaCutter'] as const) {
      const s = createSim(FLOORS.floor01.map, 3);
      s.enemies = [];
      const m = s.map;
      let at: { x: number; z: number } | null = null;
      for (let z = 2; z < m.h - 2 && !at; z++) for (let x = 2; x < m.w - 12 && !at; x++) {
        // (a block inside the arena: nobody stands on the wall round the map)
      if (m.tiles[z * m.w + x] !== Tile.Wall || isBoundary(m, x + 0.5, z + 0.5)) continue;
        let ok = true;
        for (let k = 1; k <= 10; k++) if (m.tiles[z * m.w + x + k] !== Tile.Floor) ok = false;
        if (ok) at = { x: x + 0.5, z: z + 0.5 };
      }
      const a = s.players[0];
      a.pos = { ...at! };
      a.perched = true;
      a.aim = { x: 1, z: 0 };
      a.aimPoint = { x: at!.x + 5, z: at!.z };
      a.rare = { kind, until: s.tick + RARE.durationTicks, cooldown: 0 };
      fireRare(s, a);
      for (let i = 0; i < 20; i++) updateProjectiles(s);
      const p = s.projectiles.find(x => x.kind === kind)!;
      expect(p.pos.x, kind).toBeGreaterThan(at!.x + 2);
    }
  });
});

describe('the Lock-On Launcher from a roof', () => {
  it('flies off the roof, over the lower blocks on its way down, straight at a monster further off', async () => {
    const { RARE } = await import('../../src/sim/config/rare');
    const { fireMissile } = await import('../../src/sim/systems/missile');
    const { updateProjectiles } = await import('../../src/sim/systems/combat');
    const { roofAt } = await import('../../src/sim/map/heights');
    const s = createSim(FLOORS.floor01.map, 3);
    s.enemies = [];
    const m = s.map;
    let at: { x: number; z: number } | null = null;
    for (let z = 2; z < m.h - 2 && !at; z++) for (let x = 2; x < m.w - 14 && !at; x++) {
      if (m.tiles[z * m.w + x] !== Tile.Wall || roofAt(m, x + 0.5, z + 0.5) < 1.5) continue;
      let ok = true;
      for (let k = 1; k <= 12; k++) if (m.tiles[z * m.w + x + k] === Tile.Wall && roofAt(m, x + k + 0.5, z + 0.5) >= roofAt(m, x + 0.5, z + 0.5)) ok = false;
      if (ok) at = { x: x + 0.5, z: z + 0.5 };
    }
    const a = s.players[0];
    a.pos = { ...at! };
    a.perched = true;
    a.aim = { x: 1, z: 0 };
    a.rare = { kind: 'missileLauncher', until: s.tick + RARE.durationTicks, cooldown: 0 };
    a.rareSelected = true;
    const e = spawnEnemy(s, 'tank', { x: at!.x + 11, z: at!.z });
    e.speed = 0;
    const hp = e.hp;
    a.lock = { id: e.id, rival: false, ticks: RARE.missile.lockTicks };
    expect(fireMissile(s, a)).toBe(true);
    for (let i = 0; i < 90; i++) updateProjectiles(s);
    expect(e.hp).toBeLessThan(hp);
  });
});
