import * as THREE from 'three';
import { houseAt, inSleigh, inTree, WINTER, type House } from '../sim/config/floor-winter';
import type { SimState } from '../sim/types';
import { TICK_RATE } from '../sim/types';
import { glowMat, lambert } from './pool';
import { hash, PropBuilder } from './props';

/**
 * Winter Wonderland, built over its blocks (the blocks only stop who runs into them and carry who stands on a roof;
 * see winterPropTile): the little wooden houses with snow on their roofs, light chains along their eaves, warm
 * light in their windows and a chimney each; the firs and the Christmas trees hung with lights, the big one in the
 * middle of the square with its star; Santa's sleigh with the reindeer in front of it, and Santa beside it, waving.
 */

/** the colours of the houses' boards (see House.color): red, dark green, mustard, blue, natural wood, white */
export const HOUSE_COLORS = [0xa8312b, 0x2f5e45, 0xc99a2e, 0x3a5d8c, 0x9a6a3e, 0xe8e2d4];

/** the light chains' colours, each its own blink (they chase along the eaves) */
const CHAIN = [0xff3b3b, 0x3bff6a, 0xffd23b, 0x3bb8ff];

/** where a house's chimney stands (its top, for the smoke): toward one end of the ridge */
export function chimneyTop(h: House, roofTop: number): { x: number; y: number; z: number } {
  const alongX = h.x1 - h.x0 >= h.z1 - h.z0;
  const cx = (h.x0 + h.x1 + 1) / 2, cz = (h.z0 + h.z1 + 1) / 2;
  const off = (alongX ? h.x1 - h.x0 + 1 : h.z1 - h.z0 + 1) / 2 - 0.75;
  return { x: alongX ? cx + off : cx + 0.3, y: roofTop + 0.95, z: alongX ? cz - 0.3 : cz + off };
}

/** a tile under something winterly built over it (a house, a tree, the sleigh or its reindeer): not drawn as a block */
export const winterPropTile = (tx: number, tz: number): boolean => houseAt(tx, tz) >= 0 || inSleigh(tx, tz) || inTree(tx, tz);

export interface WinterDecor {
  update(time: number, glow: number, s?: SimState): void;
}

export function buildWinterDecor(props: PropBuilder, group: THREE.Group, wallTopY: (tx: number, tz: number) => number): WinterDecor {
  const snow = lambert(0xf6f9ff), snowShade = lambert(0xdfe7f6), ice = new THREE.MeshStandardMaterial({ color: 0xcfe8ff, emissive: 0x6a9acf, emissiveIntensity: 0.25, roughness: 0.2, transparent: true, opacity: 0.85 });
  const stone = lambert(0x8a8a94), shingle = lambert(0x5a3428), white = lambert(0xf2ede2), darkWood = lambert(0x4a2e1c), brick = lambert(0x9a4a34);
  const fir = [lambert(0x2f6e4c), lambert(0x377a54), lambert(0x285f42)], trunk = lambert(0x5a3a22);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc93a, metalness: 0.6, roughness: 0.3, emissive: 0x8a5a00, emissiveIntensity: 0.3 });
  const star = glowMat(0xfff0a0, 2.4);
  const windowLit = glowMat(0xffc46a, 1.5), windowDim = glowMat(0xff9a4a, 0.9), windowDark = lambert(0x26304a);
  const glass = [windowLit, windowLit, windowDim, windowDark];
  const blinks: { mat: THREE.MeshStandardMaterial; phase: number }[] = [];
  const chain = CHAIN.map((c, i) => {
    const mat = glowMat(c, 2);
    blinks.push({ mat, phase: i * (Math.PI / 2) });
    return mat;
  });
  const wreath = lambert(0x2f6a3a), bow = lambert(0xd8262a), fur0 = lambert(0xf6f2ea);
  const wood = HOUSE_COLORS.map(c => lambert(c));
  const trimOf = (c: number) => (c === 5 ? lambert(0x8a5a3a) : white);

  // ---- the houses
  for (const h of WINTER.houses) {
    const alongX = h.x1 - h.x0 >= h.z1 - h.z0;
    const cx = (h.x0 + h.x1 + 1) / 2, cz = (h.z0 + h.z1 + 1) / 2;
    const L = (alongX ? h.x1 - h.x0 + 1 : h.z1 - h.z0 + 1) - 0.08, D = (alongX ? h.z1 - h.z0 + 1 : h.x1 - h.x0 + 1) - 0.08;
    const top = wallTopY(h.x0, h.z0);
    const eave = top - 0.25, rise = h.big ? 1.5 : 1.05, ridge = eave + rise;
    const boards = wood[h.color], trim = trimOf(h.color);
    // (in the house's own frame: its ridge along local x, its front (with the door) toward local +z)
    props.at(cx, 0, cz, alongX ? 0 : Math.PI / 2);
    props.box(L, 0.28, D, stone, 0, 0.14, 0);
    props.box(L - 0.06, eave - 0.28, D - 0.06, boards, 0, 0.28 + (eave - 0.28) / 2, 0);
    // boards: dark lines across the walls
    for (let y = 0.55; y < eave - 0.1; y += 0.3) for (const s of [-1, 1]) props.box(L - 0.04, 0.025, 0.02, darkWood, 0, y, s * (D / 2 - 0.02));
    // the corner posts
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) props.box(0.1, eave - 0.2, 0.1, trim, sx * (L / 2 - 0.05), 0.2 + (eave - 0.2) / 2, sz * (D / 2 - 0.05));
    // the gable ends: steps of boards up to the ridge, a round window in each
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const w = D * (1 - (i + 0.5) / 4.2), y = eave + (rise / 4) * (i + 0.5);
        props.box(0.06, rise / 4 + 0.01, w, boards, sx * (L / 2 - 0.03), y, 0);
      }
      props.box(0.05, 0.36, 0.36, glass[Math.floor(hash(h.x0 * 3 + sx, h.z0) * 3)], sx * (L / 2 + 0.0), eave + rise * 0.35, 0);
    }
    // the roof: two slopes of shingles, the snow lying thick on them, hanging over the eaves
    const half = D / 2 + 0.28, slope = Math.hypot(half, rise), tilt = Math.atan2(rise, half);
    for (const s of [-1, 1]) {
      const mz = s * (half / 2), my = eave + rise / 2;
      props.box(slope + 0.02, 0.08, L + 0.36, shingle, 0, my - 0.02, mz - s * 0.0, s < 0 ? -Math.PI / 2 : Math.PI / 2, tilt);
      props.box(slope - 0.04, 0.16, L + 0.3, snow, 0, my + 0.1, mz, s < 0 ? -Math.PI / 2 : Math.PI / 2, tilt);
      // the snow's rounded edge over the eave, and icicles under it
      props.box(L + 0.3, 0.12, 0.14, snowShade, 0, eave + 0.04, s * (half - 0.02));
      for (let x = -L / 2; x < L / 2; x += 0.22) {
        const k = hash(x * 13 + h.x0, s + h.z0);
        if (k < 0.45) props.box(0.04, 0.08 + k * 0.3, 0.04, ice, x, eave - 0.06 - k * 0.15, s * (half - 0.05));
      }
      // the light chain along the eave: bulbs in four colours, one after the other
      let n = 0;
      for (let x = -L / 2 - 0.1; x <= L / 2 + 0.1; x += 0.24, n++) props.box(0.07, 0.09, 0.07, chain[(n + (s < 0 ? 2 : 0)) % 4], x, eave - 0.1 + 0.04 * Math.sin(n * 1.7), s * (half + 0.03));
    }
    props.box(L + 0.36, 0.14, 0.22, snow, 0, ridge + 0.06, 0);
    // the windows down the long sides, a row on each storey (some lit warm, some dim, now and then a dark one),
    // with their crosses and sills of snow; the gable ends have them too
    const storeys = Math.max(1, Math.round((eave - 0.3) / 1.35));
    const floorH = (eave - 0.3) / storeys;
    const pane = (x: number, y: number, z: number, side: 'x' | 'z', seed: number) => {
      const g = glass[Math.floor(hash(h.x0 * 7 + seed, h.z0 * 3 + y) * glass.length)];
      const [w, d] = side === 'z' ? [1, 0] : [0, 1];
      props.box(0.62 * w + 0.04 * d, 0.7, 0.04 * w + 0.62 * d, trim, x, y, z);
      props.box(0.5 * w + 0.05 * d, 0.58, 0.05 * w + 0.5 * d, g, x + 0.01 * Math.sign(x) * d, y, z + 0.01 * Math.sign(z) * w);
      props.box(0.04 * w + 0.06 * d, 0.58, 0.06 * w + 0.04 * d, trim, x + 0.02 * Math.sign(x) * d, y, z + 0.02 * Math.sign(z) * w);
      props.box(0.5 * w + 0.06 * d, 0.04, 0.06 * w + 0.5 * d, trim, x + 0.02 * Math.sign(x) * d, y, z + 0.02 * Math.sign(z) * w);
      props.box(0.7 * w + 0.16 * d, 0.07, 0.16 * w + 0.7 * d, snow, x + 0.06 * Math.sign(x) * d, y - 0.38, z + 0.06 * Math.sign(z) * w);
    };
    for (let f = 0; f < storeys; f++) {
      const y = 0.3 + floorH * (f + 0.55);
      for (const s of [-1, 1]) {
        const n = Math.max(1, Math.floor(L / 1.3));
        for (let i = 0; i < n; i++) {
          // (the door, on the front, in the middle of the ground floor)
          if (f === 0 && s > 0 && i === Math.floor(n / 2)) continue;
          pane(-L / 2 + (L / n) * (i + 0.5), y, s * (D / 2 + 0.01), 'z', i * 3 + f);
        }
      }
      for (const s of [-1, 1]) {
        const n = Math.max(1, Math.floor(D / 1.6));
        for (let i = 0; i < n; i++) pane(s * (L / 2 + 0.01), y, -D / 2 + (D / n) * (i + 0.5), 'x', i * 5 + f + 11);
      }
    }
    // the door, a wreath on it, the step in front of it with snow, a lamp beside it
    const doorH = 1.7;
    props.box(0.8, doorH + 0.1, 0.05, trim, 0, 0.3 + doorH / 2, D / 2 + 0.015).box(0.66, doorH, 0.06, darkWood, 0, 0.28 + doorH / 2, D / 2 + 0.02);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      props.box(0.08, 0.08, 0.04, wreath, Math.cos(a) * 0.17, 1.45 + Math.sin(a) * 0.17, D / 2 + 0.07);
    }
    props.box(0.1, 0.08, 0.04, bow, 0, 1.28, D / 2 + 0.08).box(0.06, 0.06, 0.04, gold, 0.24, 0.95, D / 2 + 0.07);
    props.box(1.0, 0.14, 0.4, stone, 0, 0.07, D / 2 + 0.2).box(0.96, 0.05, 0.36, snow, 0, 0.16, D / 2 + 0.2);
    props.box(0.14, 0.22, 0.14, windowLit, 0.6, 2.1, D / 2 + 0.1).box(0.04, 0.2, 0.04, darkWood, 0.6, 1.9, D / 2 + 0.06);
    // the chimney, with its cap of snow (the smoke rises from it: see ambience-worlds.ts)
    const ch = chimneyTop(h, top);
    props.at(ch.x, 0, ch.z);
    props.box(0.36, 0.95, 0.36, brick, 0, ch.y - 0.5, 0).box(0.44, 0.08, 0.44, stone, 0, ch.y - 0.02, 0).box(0.4, 0.08, 0.4, snow, 0, ch.y + 0.04, 0);
  }

  // ---- the frozen lake: a sheet of ice as smooth as a mirror over it (the sky and the lights shine in it), a bench
  // on the bank
  const L = WINTER.lake;
  const sheet = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xe8f4ff, roughness: 0.02, metalness: 0.85, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  sheet.scale.set(L.rx, 1, L.rz);
  sheet.position.set(L.x, 0.03, L.z);
  sheet.receiveShadow = true;
  group.add(sheet);
  {
    const bx = L.x + L.rx * 0.72, bz = L.z - L.rz * 0.9;
    props.at(bx, 0, bz, -0.6);
    for (const sx of [-0.45, 0.45]) props.box(0.08, 0.42, 0.4, darkWood, sx, 0.21, 0);
    for (const oz of [-0.13, 0, 0.13]) props.box(1.1, 0.06, 0.11, lambert(0x9a6a3e), 0, 0.45, oz);
    props.box(1.1, 0.28, 0.06, lambert(0x9a6a3e), 0, 0.72, -0.19).box(1.1, 0.06, 0.4, snow, 0, 0.5, 0);
  }

  // ---- the trees: firs with snow on their boughs; Christmas trees hung with lights and a star; the big one
  const tree = (x: number, z: number, size: number, lights: boolean, seed: number) => {
    props.at(x, 0, z, hash(seed, 3) * Math.PI);
    props.box(0.2 * size, 0.55 * size, 0.2 * size, trunk, 0, 0.27 * size, 0);
    const layers = 5;
    for (let i = 0; i < layers; i++) {
      const w = (1.25 - i * 0.22) * size, y = (0.6 + i * 0.52) * size, h = 0.5 * size;
      const leaf = fir[i % fir.length];
      props.box(w, h, w, leaf, 0, y, 0).box(w * 0.72, h, w * 0.72, leaf, 0, y, 0, Math.PI / 4);
      props.box(w * 0.8, 0.07 * size, w * 0.8, snow, 0, y + h / 2, 0, Math.PI / 4 * (i % 2));
      if (!lights) continue;
      const n = 6 + Math.round(w * 4);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + i * 0.6;
        props.box(0.08 * size, 0.08 * size, 0.08 * size, chain[(k + i) % 4], Math.cos(a) * w * 0.5, y - h * 0.3, Math.sin(a) * w * 0.5);
      }
      // a bauble or two
      props.box(0.13 * size, 0.13 * size, 0.13 * size, i % 2 ? gold : bow, w * 0.38, y - h * 0.2, -w * 0.2);
    }
    const tip = (0.6 + layers * 0.52) * size;
    if (lights) props.box(0.36 * size, 0.36 * size, 0.08 * size, star, 0, tip + 0.1 * size, 0, 0).box(0.36 * size, 0.36 * size, 0.08 * size, star, 0, tip + 0.1 * size, 0, 0, Math.PI / 4);
    else props.box(0.18 * size, 0.3 * size, 0.18 * size, fir[1], 0, tip - 0.1 * size, 0);
  };
  WINTER.firs.forEach(([x, z], i) => tree(x + 0.5, z + 0.5, 0.95 + hash(x, z) * 0.25, false, i));
  WINTER.xmasTrees.forEach(([x, z], i) => tree(x + 0.5, z + 0.5, 1.25, true, i + 40));
  const T = WINTER.tree;
  tree((T.x0 + T.x1 + 1) / 2, (T.z0 + T.z1 + 1) / 2, 1.85, true, 99);
  // presents round the big tree's foot
  const presents = [lambert(0xd8262a), lambert(0x2f8a4a), lambert(0x3a6ad8), lambert(0xe8c23a)];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + 0.3, r = 0.78 + hash(k, 5) * 0.15, s = 0.22 + hash(5, k) * 0.12;
    props.at((T.x0 + T.x1 + 1) / 2 + Math.cos(a) * r, 0, (T.z0 + T.z1 + 1) / 2 + Math.sin(a) * r, a);
    props.box(s, s, s, presents[k % 4], 0, s / 2, 0).box(s + 0.01, s + 0.01, 0.04, gold, 0, s / 2, 0).box(0.04, s + 0.01, s + 0.01, gold, 0, s / 2, 0);
  }

  // ---- snowmen the children built: three balls of snow, coal eyes and buttons, a carrot nose, a hat, a scarf and
  // stick arms (as big as a child, a little bigger than the snowmen that fight)
  const coal = lambert(0x18181c), carrot = lambert(0xff7a1a), stick = lambert(0x5a3a22);
  const scarves = [lambert(0xd02a2a), lambert(0x2f8a4a), lambert(0x3a6ad8)];
  WINTER.snowmen.forEach(([tx, tz], i) => {
    props.at(tx + 0.5, 0, tz + 0.5, (hash(i, 9) - 0.5) * 1.2);
    for (const [y, r] of [[0.38, 0.42], [0.98, 0.32], [1.45, 0.24]] as const) {
      props.box(r * 2, r * 1.7, r * 2, snow, 0, y, 0).box(r * 1.6, r * 2, r * 1.6, snow, 0, y, 0).box(r * 1.7, r * 1.7, r * 1.7, snowShade, 0, y, 0, Math.PI / 4);
    }
    props.box(0.06, 0.06, 0.04, coal, -0.09, 1.52, 0.23).box(0.06, 0.06, 0.04, coal, 0.09, 1.52, 0.23).box(0.06, 0.06, 0.22, carrot, 0, 1.45, 0.3);
    for (const y of [1.08, 0.95, 0.82]) props.box(0.06, 0.06, 0.04, coal, 0, y, 0.33);
    props.box(0.56, 0.1, 0.5, scarves[i % 3], 0, 1.22, 0).box(0.12, 0.3, 0.06, scarves[i % 3], 0.14, 1.06, 0.27);
    if (i % 2) props.box(0.44, 0.04, 0.44, coal, 0, 1.68, 0).box(0.3, 0.3, 0.3, coal, 0, 1.84, 0).box(0.31, 0.06, 0.31, bow, 0, 1.73, 0);
    else props.box(0.4, 0.14, 0.4, scarves[(i + 1) % 3], 0, 1.7, 0).box(0.12, 0.12, 0.12, fur0, 0, 1.82, 0);
    props.box(0.05, 0.5, 0.05, stick, -0.45, 1.05, 0, 0, 0.9).box(0.05, 0.5, 0.05, stick, 0.45, 1.05, 0, 0, -0.9);
  });

  // ---- the sleigh: red, gold trim, curling runners, presents piled in the back
  const red = lambert(0xc0242a), redDark = lambert(0x8a1a20), fur = glowMat(0xf6f2ea, 0.28), black = lambert(0x1a1a1e);
  const S = WINTER.sleigh, sx = (S.x0 + S.x1 + 1) / 2 + 0.3, sz = (S.z0 + S.z1 + 1) / 2;
  props.at(sx, 0, sz);
  for (const s of [-0.55, 0.55]) {
    props.box(2.6, 0.08, 0.08, gold, 0, 0.12, s);
    props.box(0.08, 0.5, 0.08, gold, 1.35, 0.35, s, 0, 0).box(0.3, 0.08, 0.08, gold, 1.25, 0.6, s, 0, 0.6);
    for (const x of [-0.8, 0, 0.8]) props.box(0.06, 0.3, 0.06, gold, x, 0.3, s);
  }
  props.box(2.3, 0.55, 1.2, red, 0, 0.7, 0).box(2.36, 0.08, 1.26, gold, 0, 0.98, 0).box(0.5, 0.8, 1.2, red, -0.95, 1.05, 0);
  props.box(0.4, 0.5, 1.22, redDark, 0.95, 1.0, 0, 0, -0.4);
  props.box(0.9, 0.2, 1.0, lambert(0x6a1a3a), -0.35, 1.05, 0);
  presents.forEach((m, k) => props.box(0.32, 0.3 + k * 0.05, 0.32, m, -0.8 + (k % 2) * 0.35, 1.25 + Math.floor(k / 2) * 0.3, -0.25 + (k % 3) * 0.25));
  // the harness: two straps from the sleigh's front along the reindeer, gold bells on them
  const R = WINTER.reindeer;
  const front = sx + 1.3, end = R.x1 + 0.4;
  for (const s of [-0.5, 0.5]) {
    props.at(0, 0, 0);
    props.box(end - front, 0.04, 0.04, bow, (front + end) / 2, 0.95, sz + s);
    for (let x = front + 0.4; x < end; x += 0.55) props.box(0.09, 0.09, 0.09, gold, x, 0.88, sz + s);
  }
  // ---- the reindeer, facing east: two pairs, and the one with the glowing red nose in front
  const fawn = lambert(0x8a5a36), fawnDark = lambert(0x5a3a22), cream = lambert(0xe8d8b8), antler = lambert(0xc8b08a);
  const nose = glowMat(0xff2a2a, 2.6);
  // (each one its own meshes: its head nods and looks about, a front hoof paws at the snow now and then)
  const herd: { head: THREE.Group; leg: THREE.Group; seed: number }[] = [];
  const deer = (x: number, z: number, lead: boolean, seed: number) => {
    const body = new PropBuilder(), head = new PropBuilder(), leg = new PropBuilder();
    body.at(x, 0, z);
    // three legs stand; the front right one is its own, to paw with
    for (const [lx, lz] of [[-0.3, -0.12], [-0.3, 0.12], [0.3, -0.12]]) body.box(0.08, 0.72, 0.08, fawnDark, lx, 0.36, lz).box(0.1, 0.06, 0.1, black, lx, 0.03, lz);
    body.box(0.95, 0.42, 0.38, fawn, 0, 0.92, 0).box(0.6, 0.12, 0.3, cream, 0, 0.72, 0).box(0.1, 0.12, 0.1, cream, -0.5, 1.02, 0);
    // a collar with a bell
    body.box(0.08, 0.1, 0.26, bow, 0.42, 1.08, 0).box(0.08, 0.08, 0.08, gold, 0.46, 1.0, 0);
    body.build(group);
    // the head, round its neck's foot (0.42, 1.08): neck, head, muzzle, nose, eyes, ears and antlers
    head.at(0, 0, 0);
    head.box(0.22, 0.45, 0.2, fawn, 0.04, 0.17, 0, 0, 0.5).box(0.36, 0.22, 0.22, fawn, 0.2, 0.4, 0).box(0.14, 0.14, 0.16, cream, 0.4, 0.35, 0);
    head.box(0.07, 0.07, 0.07, lead ? nose : black, 0.48, 0.37, 0);
    for (const s of [-1, 1]) {
      head.box(0.04, 0.05, 0.02, black, 0.3, 0.45, s * 0.115);
      head.box(0.05, 0.36, 0.05, antler, 0.13, 0.67, s * 0.1, 0, s * 0.2).box(0.24, 0.04, 0.04, antler, 0.18, 0.82, s * 0.16, 0, 0.6);
      head.box(0.04, 0.18, 0.04, antler, 0.03, 0.77, s * 0.18).box(0.04, 0.16, 0.04, antler, 0.24, 0.87, s * 0.12);
      head.box(0.12, 0.06, 0.03, fawnDark, 0.13, 0.5, s * 0.13);
    }
    const headGroup = new THREE.Group();
    head.build(headGroup);
    headGroup.position.set(x + 0.42, 1.08, z);
    group.add(headGroup);
    // the pawing leg, from its hip
    leg.at(0, 0, 0);
    leg.box(0.08, 0.72, 0.08, fawnDark, 0, -0.36, 0).box(0.1, 0.06, 0.1, black, 0, -0.69, 0);
    const legGroup = new THREE.Group();
    leg.build(legGroup);
    legGroup.position.set(x + 0.3, 0.72, z + 0.12);
    group.add(legGroup);
    herd.push({ head: headGroup, leg: legGroup, seed });
  };
  deer(R.x0 + 1.0, sz - 0.5, false, 1);
  deer(R.x0 + 1.0, sz + 0.5, false, 2);
  deer(R.x0 + 3.0, sz - 0.5, false, 3);
  deer(R.x0 + 3.0, sz + 0.5, false, 4);
  deer(R.x0 + 5.2, sz, true, 5);

  // ---- Santa, beside the sleigh's back, facing the square, his sack over his shoulder; his other arm waves (its own mesh)
  const { x: santaX, z: santaZ } = WINTER.santa;
  const belt = black, sack = lambert(0x8a6a3e), sackTie = lambert(0x5a3a22);
  props.at(santaX, 0, santaZ);
  for (const s of [-0.13, 0.13]) props.box(0.17, 0.2, 0.26, black, s, 0.1, 0.03).box(0.16, 0.36, 0.16, red, s, 0.38, 0);
  props.box(0.56, 0.62, 0.42, red, 0, 0.84, 0).box(0.6, 0.12, 0.46, fur, 0, 0.56, 0).box(0.14, 0.62, 0.04, fur, 0, 0.84, 0.22);
  props.box(0.58, 0.1, 0.44, belt, 0, 0.78, 0).box(0.14, 0.12, 0.05, gold, 0, 0.78, 0.23);
  props.box(0.22, 0.42, 0.18, red, -0.36, 0.92, 0, 0, -0.3).box(0.12, 0.1, 0.12, fur, -0.42, 0.72, 0).box(0.12, 0.12, 0.12, fur, -0.44, 0.64, 0);
  // his face, open under the brim of his cap: kind eyes with white brows over them, rosy cheeks, a round nose, a
  // big moustache and the beard below it, down over his chest (a little light of its own, so it is seen at night)
  const face = glowMat(0xf2c4a4, 0.22), cheek = glowMat(0xe8867a, 0.3), eyeWhite = lambert(0xffffff);
  props.box(0.4, 0.4, 0.34, face, 0, 1.4, 0);
  props.box(0.08, 0.07, 0.03, eyeWhite, -0.09, 1.47, 0.17).box(0.08, 0.07, 0.03, eyeWhite, 0.09, 1.47, 0.17);
  props.box(0.045, 0.05, 0.03, black, -0.09, 1.465, 0.185).box(0.045, 0.05, 0.03, black, 0.09, 1.465, 0.185);
  props.box(0.12, 0.04, 0.04, fur, -0.09, 1.53, 0.18, 0, 0.15).box(0.12, 0.04, 0.04, fur, 0.09, 1.53, 0.18, 0, -0.15);
  props.box(0.08, 0.06, 0.03, cheek, -0.15, 1.39, 0.17).box(0.08, 0.06, 0.03, cheek, 0.15, 1.39, 0.17);
  props.box(0.09, 0.08, 0.07, cheek, 0, 1.4, 0.2);
  props.box(0.16, 0.07, 0.06, fur, -0.08, 1.33, 0.19, 0, 0.2).box(0.16, 0.07, 0.06, fur, 0.08, 1.33, 0.19, 0, -0.2);
  props.box(0.44, 0.22, 0.16, fur, 0, 1.2, 0.14).box(0.34, 0.16, 0.14, fur, 0, 1.04, 0.16).box(0.2, 0.12, 0.1, fur, 0, 0.92, 0.18);
  props.box(0.46, 0.1, 0.4, fur, 0, 1.6, 0).box(0.32, 0.24, 0.3, red, 0, 1.74, -0.02, 0, 0.1).box(0.18, 0.2, 0.18, red, -0.12, 1.88, -0.06, 0, 0.5).box(0.12, 0.12, 0.12, fur, -0.24, 1.94, -0.06);
  // the sack, bulging with presents, over his shoulder
  props.box(0.55, 0.62, 0.5, sack, -0.28, 1.2, -0.32, 0.2).box(0.18, 0.12, 0.18, sackTie, -0.2, 1.54, -0.28);
  props.box(0.16, 0.14, 0.14, presents[0], -0.16, 1.6, -0.3).box(0.12, 0.1, 0.12, presents[3], -0.32, 1.62, -0.36);
  // the waving arm: from the shoulder, in a red sleeve with a fur cuff and a white glove
  const armProps = new PropBuilder();
  armProps.at(0, 0, 0);
  armProps.box(0.18, 0.46, 0.18, red, 0, 0.2, 0).box(0.2, 0.1, 0.2, fur, 0, 0.44, 0).box(0.14, 0.14, 0.12, fur, 0, 0.54, 0);
  const arm = new THREE.Group();
  armProps.build(arm);
  // (his left shoulder: he faces south, the square, so his left is to the east)
  arm.position.set(santaX + 0.34, 1.06, santaZ);
  group.add(arm);

  return {
    update(time, glow, s) {
      // the light chains chase: each colour on, then off, one after the other
      for (const b of blinks) b.mat.emissiveIntensity = (0.35 + 1.65 * Math.max(0, Math.sin(time * 2.4 + b.phase))) * glow;
      star.emissiveIntensity = (2.1 + 0.5 * Math.sin(time * 3)) * glow;
      windowLit.emissiveIntensity = (1.4 + 0.08 * Math.sin(time * 5.3)) * glow;
      nose.emissiveIntensity = (1.8 + 1.0 * Math.max(0, Math.sin(time * 2))) * glow;
      // his wave: up over his head and to and fro; but when he has just thrown a crate out of his sack, his arm
      // comes over from behind him and forward, out over the square, and settles back to waving
      const thrown = s ? Math.max(-Infinity, ...s.crates.filter(c => c.thrownAt !== undefined).map(c => c.thrownAt!)) : -Infinity;
      const since = s ? (s.tick - thrown) / TICK_RATE : Infinity;
      if (since >= 0 && since < 0.9) {
        const k = since / 0.9, swing = k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7;
        arm.rotation.z = -0.35 * (1 - swing);
        arm.rotation.x = -1.0 + 2.6 * Math.min(1, k / 0.3) - 1.6 * Math.max(0, (k - 0.3) / 0.7);
      } else {
        arm.rotation.x = 0;
        arm.rotation.z = -0.35 + Math.sin(time * 5) * 0.4;
      }
      face.emissiveIntensity = 0.22 * glow;
      cheek.emissiveIntensity = 0.3 * glow;
      for (const d of herd) {
        // every few seconds a nod or two (down to the snow and up), in between a slow look about, now this way, now
        // that; and now and then a front hoof scrapes at the snow, back and forth
        const t = time + d.seed * 3.7;
        const nodCycle = (t % (6 + d.seed)) / (6 + d.seed);
        const nod = nodCycle < 0.18 ? Math.sin((nodCycle / 0.18) * Math.PI * 2) ** 2 : 0;
        d.head.rotation.z = -0.55 * nod;
        d.head.rotation.y = 0.45 * Math.sin(t * 0.35) * Math.sin(t * 0.13 + d.seed);
        d.head.rotation.x = 0.08 * Math.sin(t * 0.7);
        const pawCycle = (t % (9 + d.seed * 1.3)) / (9 + d.seed * 1.3);
        d.leg.rotation.z = pawCycle > 0.82 ? 0.45 * Math.max(0, Math.sin((pawCycle - 0.82) / 0.18 * Math.PI * 6)) : 0;
      }
    },
  };
}

