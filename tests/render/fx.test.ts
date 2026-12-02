import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createFx } from '../../src/render/fx';
import { THEMES } from '../../src/render/theme';
import { createSim } from '../../src/sim/sim';
import { floor01 } from '../../src/sim/config/floor01';
import type { SimEvent } from '../../src/sim/types';

function shakeAfter(event: SimEvent): number {
  const fx = createFx(new THREE.Scene());
  fx.update(createSim(floor01, 1), [event], THEMES.day, 1 / 60, 0);
  return fx.shake().length();
}

describe('fx screen shake', () => {
  const pos = { x: 5, z: 5 };

  it('shakes for hits, explosions and a falling nest', () => {
    expect(shakeAfter({ type: 'playerHit', playerId: 0, hp: 50, pos, amount: 10 })).toBeGreaterThan(0);
    expect(shakeAfter({ type: 'explosion', pos, radius: 2 })).toBeGreaterThan(0);
    expect(shakeAfter({ type: 'nestDestroyed', id: 1, pos })).toBeGreaterThan(0);
    expect(shakeAfter({ type: 'kartLand', pos })).toBeGreaterThan(0);
  });

  it('stays calm for a stomp or a pickup', () => {
    expect(shakeAfter({ type: 'stomp', pos, radius: 1.2 })).toBe(0);
    expect(shakeAfter({ type: 'powerupPicked', kind: 'heart', playerId: 0 })).toBe(0);
  });
});

describe('a hit on whoever a view looks through, in first person', () => {
  const drawn = (scene: THREE.Scene) => {
    let n = 0;
    scene.traverse(o => {
      if (o instanceof THREE.InstancedMesh && o.visible) n += o.count;
      else if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.visible) n++;
    });
    return n;
  };
  const after = (eyes: number[], amount: number) => {
    const scene = new THREE.Scene();
    const fx = createFx(scene);
    fx.setEyes(eyes);
    const s = createSim(floor01, 1);
    fx.update(s, [], THEMES.day, 1 / 60, 0);
    const before = drawn(scene);
    fx.update(s, [{ type: 'playerHit', playerId: 0, hp: 90, pos: { ...s.players[0].pos }, amount }], THEMES.day, 1 / 60, 0.02);
    return { added: drawn(scene) - before, shake: fx.shake().length() };
  };

  it('bursts no flash and no bits over their camera, and the glitch underfoot does not shake it', () => {
    const glitch = 10 / 4;
    expect(after([], glitch).added).toBeGreaterThan(0);
    expect(after([0], glitch)).toEqual({ added: 0, shake: 0 });
    // (a real hit still shakes the view)
    expect(after([0], 20).shake).toBeGreaterThan(0);
  });
});
