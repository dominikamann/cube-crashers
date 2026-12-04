import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { createSim } from '../../src/sim/sim';
import { spawnEnemy } from '../../src/sim/systems/enemies';
import { updateWeapons } from '../../src/sim/systems/weapons';
import { Tile } from '../../src/sim/map/tilemap';
describe('the Pixel Rail fired from a roof', () => {
  it('leaves the roof under one\'s feet and hits a monster below', () => {
    const s = createSim(FLOORS.floor01.map, 3);
    s.enemies = [];
    const m = s.map;
    let at: { x: number; z: number } | null = null;
    for (let z = 2; z < m.h - 2 && !at; z++) for (let x = 2; x < m.w - 12 && !at; x++) {
      if (m.tiles[z * m.w + x] !== Tile.Wall) continue;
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
