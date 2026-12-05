import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FLOORS } from '../../src/sim/config/floors';
import { groundAt } from '../../src/sim/map/tilemap';
import { installTerrain, setTerrain } from '../../src/render/terrain';

/** a camera in first person on the high point of a map, looking level along the ground */
function eyeOn(map: (typeof FLOORS)[string]['map'], x: number, z: number) {
  const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 200);
  cam.position.set(x, groundAt(map, x, z) + 1.5, z);
  cam.lookAt(x, groundAt(map, x, z) + 1.5, z - 10);
  cam.updateMatrixWorld();
  const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  return f;
}

describe('what is in view, on a map with hills', () => {
  it('a figure close by up on a hill is in view, though it is drawn lifted onto the hill (it used to vanish)', () => {
    installTerrain();
    const map = FLOORS['lane-serpent'].map;
    setTerrain(map);
    // the highest point of the walkway
    let best = { x: 0, z: 0, h: -1 };
    for (let z = 4; z < map.h - 4; z++) for (let x = 2; x < map.w - 2; x++) {
      const h = groundAt(map, x + 0.5, z + 0.5);
      if (h > best.h && map.tiles[z * map.w + x] === 0 && map.tiles[(z - 3) * map.w + x] === 0) best = { x: x + 0.5, z: z + 0.5, h };
    }
    expect(best.h).toBeGreaterThan(3);
    const f = eyeOn(map, best.x, best.z);
    // a rival 3 tiles ahead: in the scene at its place on a flat map, lifted on the graphics card
    const rival = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, 0.8));
    rival.position.set(best.x, 0.8, best.z - 3);
    rival.updateMatrixWorld();
    expect(f.intersectsObject(rival)).toBe(true);
    // and something truly behind is still left out
    rival.position.set(best.x, 0.8, best.z + 6);
    rival.updateMatrixWorld();
    expect(f.intersectsObject(rival)).toBe(false);
  });

  it('on a flat map the test is three.js\'s own', () => {
    installTerrain();
    const map = FLOORS.floor01.map;
    setTerrain(map);
    const f = eyeOn(map, 10, 10);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    box.position.set(10, 1.5, 7);
    box.updateMatrixWorld();
    expect(f.intersectsObject(box)).toBe(true);
    box.position.set(10, -30, 7);
    box.updateMatrixWorld();
    expect(f.intersectsObject(box)).toBe(false);
  });
});

describe('what is in view, with things put on the land by hand', () => {
  it('a damage number or the king zone, placed at the height of the hill, is not lifted a second time', async () => {
    const { FLOORS } = await import('../../src/sim/config/floors');
    installTerrain();
    const map = FLOORS['lane-serpent'].map;
    setTerrain(map);
    let best = { x: 0, z: 0, h: -1 };
    for (let z = 4; z < map.h - 4; z++) for (let x = 2; x < map.w - 2; x++) {
      const h = groundAt(map, x + 0.5, z + 0.5);
      if (h > best.h && map.tiles[z * map.w + x] === 0 && map.tiles[(z - 3) * map.w + x] === 0) best = { x: x + 0.5, z: z + 0.5, h };
    }
    const cam = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 200);
    cam.position.set(best.x, best.h + 1.5, best.z);
    cam.lookAt(best.x, best.h + 1.5, best.z - 10);
    cam.updateMatrixWorld();
    const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const sprite = new THREE.Sprite();
    sprite.position.set(best.x, best.h + 1.5, best.z - 3);
    sprite.updateMatrixWorld();
    expect(f.intersectsSprite(sprite)).toBe(true);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2, 0.1));
    ring.position.set(best.x, best.h + 1, best.z - 4);
    ring.updateMatrixWorld();
    expect(f.intersectsObject(ring)).toBe(true);
  });
});
