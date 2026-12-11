import { ENEMIES } from '../sim/config/enemies';
import * as THREE from 'three';
import { terrainY } from './terrain';
import type { EnemyKind, SimEvent, SimState } from '../sim/types';
import { FLASH, glowMat, InstancedPool, lambert } from './pool';
import type { Theme } from './theme';
import { createDominikLimbs, DOMINIK, DOMINIK_DEATH, HAMMER_FLIGHT, KNEEL } from './dominik-limbs';
import { addMonsterParts, MONSTER_LIFT, RHINO_LIFT, RHINO_PARTS, WORM_PARTS, SPIDER_LIFT, SPIDER_PARTS } from './monster-parts';
import { voxelBody } from './voxel-body';
import { voxelGeometry, type Voxel } from './shots';
import { BOSS } from '../sim/systems/boss';
import { TREX } from '../sim/config/balance';
import { TICK_RATE } from '../sim/types';
import { palette } from './palette';
import { allBosses } from '../sim/util';
import { ridesBroom } from '../sim/systems/enemies';
import { SHOT_HEIGHT } from '../sim/systems/shot-height';
import { WITCH } from '../sim/systems/witch';
import { wallTop } from './world';
import { softPool } from './ambience';
import { createSpiderLegs } from './spider-legs';
import { createWitchFigures, WITCH_LOOK, type WitchPose } from './witch-figure';
import { createWitchFires } from './witch-fire';
import { createHeliFigures } from './heli-figure';
import { Tile, tileAt } from '../sim/map/tilemap';

/** Look of each enemy kind: body box size, colours, eye height and spacing. */
export const ENEMY_LOOK: Record<EnemyKind, { w: number; h: number; d: number; day: number; night: number; eyeY: number; eyeX: number; eye: number }> = {
  blob: { w: 0.7, h: 0.7, d: 0.7, day: 0xe85d75, night: 0xff3b6b, eyeY: 0.5, eyeX: 0.15, eye: 0.14 },
  spiderling: { w: 0.5, h: 0.3, d: 0.6, day: 0x3a2a22, night: 0x5a4034, eyeY: 0.22, eyeX: 0.08, eye: 0.07 },
  hunter: { w: 0.5, h: 0.35, d: 0.85, day: 0xf29e4c, night: 0xffb13b, eyeY: 0.25, eyeX: 0.12, eye: 0.1 },
  tank: { w: 1.2, h: 1.05, d: 1.2, day: 0x8a8fa3, night: 0x9aa6d0, eyeY: 0.7, eyeX: 0.28, eye: 0.18 },
  splitter: { w: 0.8, h: 0.8, d: 0.8, day: 0x9b6bd6, night: 0xb07cff, eyeY: 0.55, eyeX: 0.18, eye: 0.14 },
  splitling: { w: 0.42, h: 0.42, d: 0.42, day: 0xc9a6f0, night: 0xd8b8ff, eyeY: 0.3, eyeX: 0.09, eye: 0.08 },
  shooter: { w: 0.55, h: 1.0, d: 0.55, day: 0x2fb8a6, night: 0x3bffe0, eyeY: 0.75, eyeX: 0, eye: 0.26 },
  bomber: { w: 0.7, h: 0.6, d: 0.7, day: 0xd93a2f, night: 0xff5a3b, eyeY: 0.4, eyeX: 0.16, eye: 0.12 },
  rammer: { w: 1.1, h: 0.8, d: 1.3, day: 0x4a6fa5, night: 0x6f9fe0, eyeY: 0.55, eyeX: 0.3, eye: 0.16 },
  megaBlock: { w: 3.2, h: 2.8, d: 3.2, day: 0x5b4a8a, night: 0x7b5fd1, eyeY: 2.0, eyeX: 0.7, eye: 0.5 },
  wormSegment: { w: 0.95, h: 0.85, d: 0.95, day: 0x7b4fd1, night: 0x8f63ff, eyeY: 0.6, eyeX: 0.22, eye: 0.16 },
  swarmer: { w: 0.6, h: 0.3, d: 0.45, day: 0xb15cff, night: 0xd08cff, eyeY: 0.2, eyeX: 0.1, eye: 0.09 },
  ghost: { w: 0.8, h: 0.9, d: 0.8, day: 0xff4fd8, night: 0xff4fd8, eyeY: 0.6, eyeX: 0.18, eye: 0.16 },
  shielder: { w: 0.75, h: 0.85, d: 0.6, day: 0x6f7d8c, night: 0x9fb2c8, eyeY: 0.6, eyeX: 0.16, eye: 0.12 },
  healer: { w: 0.55, h: 0.75, d: 0.55, day: 0x5fd38a, night: 0x7fffb0, eyeY: 0.55, eyeX: 0.12, eye: 0.12 },
  teleporter: { w: 0.55, h: 0.7, d: 0.55, day: 0x7a5cff, night: 0xa98cff, eyeY: 0.5, eyeX: 0, eye: 0.2 },
  croc: { w: 0.8, h: 0.5, d: 2.0, day: 0x3f9b4b, night: 0x5fe07a, eyeY: 0.48, eyeX: 0.22, eye: 0.13 },
  monkey: { w: 0.7, h: 0.9, d: 0.6, day: 0x9b6a3c, night: 0xc98a52, eyeY: 0.66, eyeX: 0.13, eye: 0.11 },
  fish: { w: 0.3, h: 0.4, d: 0.6, day: 0xffa23b, night: 0xffb85c, eyeY: 0.26, eyeX: 0.1, eye: 0.08 },
  shark: { w: 0.7, h: 0.6, d: 1.6, day: 0x6f8fb0, night: 0x8fb4dc, eyeY: 0.4, eyeX: 0.22, eye: 0.1 },
  kraken: { w: 3.0, h: 2.2, d: 2.6, day: 0xd04a8a, night: 0xff6ab0, eyeY: 1.5, eyeX: 0.6, eye: 0.45 },
  phantom: { w: 0.7, h: 0.85, d: 0.7, day: 0x6af0ff, night: 0x8ff8ff, eyeY: 0.6, eyeX: 0.15, eye: 0.14 },
  trex: { w: 1.1, h: 2.0, d: 2.2, day: 0x6a8f3a, night: 0x9fd35a, eyeY: 1.8, eyeX: 0.26, eye: 0.16 },
  // the little witches: a figure of her own (see witch-figure.ts); this is her size and her red skirt
  witchling: { w: 0.4, h: 1.15, d: 0.35, day: 0xb0262f, night: 0xd6343e, eyeY: 0.95, eyeX: 0.05, eye: 0 },
  // the Moon's: a white suit behind a gold visor (no cartoon eyes), a green alien with eyes of its own (parts), a
  // silver saucer
  astronaut: { w: 0.62, h: 1.1, d: 0.55, day: 0xeef0f4, night: 0xe4ecff, eyeY: 0.8, eyeX: 0, eye: 0 },
  alien: { w: 0.52, h: 1.0, d: 0.48, day: 0x8fd07a, night: 0x9fff8a, eyeY: 0.62, eyeX: 0.12, eye: 0 },
  ufo: { w: 0.85, h: 0.3, d: 0.85, day: 0xb8c2d0, night: 0xc8d4ff, eyeY: 0.2, eyeX: 0, eye: 0 },
  // Winter Wonderland's: a snowman of three balls with coal eyes, a little elf in green, the shaggy ice-blue
  // Frostgrantler with his cap and sack
  snowman: { w: 0.8, h: 1.25, d: 0.72, day: 0xf4f8ff, night: 0xe8f0ff, eyeY: 0.9, eyeX: 0.1, eye: 0 },
  elf: { w: 0.4, h: 0.62, d: 0.36, day: 0x3fae4a, night: 0x5fd06a, eyeY: 0.68, eyeX: 0.08, eye: 0 },
  // Knecht Ruprecht: a big hooded figure in a long brown coat, a grey beard
  ruprecht: { w: 1.3, h: 2.3, d: 1.0, day: 0x5a3a22, night: 0x6e4a2e, eyeY: 1.75, eyeX: 0.16, eye: 0 },
  grantler: { w: 0.62, h: 0.95, d: 0.55, day: 0x7fb6d8, night: 0x9fd4f4, eyeY: 0.7, eyeX: 0.12, eye: 0 },
};

const KINDS = Object.keys(ENEMY_LOOK) as EnemyKind[];

/** the tall-grass tiles of a map as a lookup, made once per map */
const grassTiles = new WeakMap<object, Set<number>>();
function grassAt(s: SimState, pos: { x: number; z: number }): boolean {
  const list = s.map.grass;
  if (!list) return false;
  let set = grassTiles.get(s.map);
  if (!set) grassTiles.set(s.map, (set = new Set(list.map(g => Math.floor(g.z) * s.map.w + Math.floor(g.x)))));
  return set.has(Math.floor(pos.z) * s.map.w + Math.floor(pos.x));
}
/** monsters that hop: they squash when they land */
const HOPPERS = new Set<EnemyKind>(['blob', 'splitter', 'splitling', 'healer', 'shielder', 'monkey']);
/** monsters that bound along in long low hops, as one does on the Moon */
const BOUNDERS = new Set<EnemyKind>(['astronaut']);

export interface Entities {
  update(s: SimState, theme: Theme, time: number, events: SimEvent[], frameDt: number): void;
  setDamageNumbers(on: boolean): void;
  /** fewer bits of smoke and dust on low graphics */
  setParticleScale(k: number): void;
}

/** an egg as slices from foot to tip: [height of the slice's middle, its width] */
const EGG_SLICES: [number, number][] = [[0.05, 0.34], [0.15, 0.5], [0.25, 0.6], [0.35, 0.64], [0.45, 0.62], [0.55, 0.56], [0.65, 0.46], [0.75, 0.34], [0.85, 0.2]];
const EGG_SLICE_HEIGHT = 0.1;

/** Angry Dominik: his own build and his own face (the material is white, the colours are in the voxels; no cartoon eyes) */
const DOMINIK_LOOK = { w: DOMINIK.width, h: DOMINIK.height, d: DOMINIK.depth, day: 0xffffff, night: 0xffffff, eyeY: DOMINIK.eyeY, eyeX: DOMINIK.eyeX, eye: 0 };

/** the Tarantula Queen: dark and hairy; her eyes are parts of their own, so no cartoon eyes */
const SPIDER_LOOK = { w: 1.7, h: 1.1, d: 2.6, day: 0x3a2a22, night: 0x4a372d, eyeY: 0.6, eyeX: 0.16, eye: 0 };
const SPIDER_SCALE = 1.7;

/** the Rhino: grey, long and heavy, with small eyes on its head */
const RHINO_LOOK = { w: 1, h: 0.9, d: 1.6, day: 0x8d9299, night: 0xa7aebb, eyeY: 0.56, eyeX: 0.2, eye: 0.1 };

const WOOD = 0x8b5a2b, WOOD_DARK = 0x5e3a1a, LID = 0x744620, GOLD = 0xffc928, GOLD_DARK = 0xc88a10, SHINE = 0xfff3a0;
const v = (w: number, h: number, d: number, x: number, y: number, z: number, color: number, glow = false): Voxel => ({ size: [w, h, d], at: [x, y, z], color, ...(glow ? { glow } : {}) });

/**
 * A treasure chest (a money bag of coins, see Crate.coins), its middle at the origin, the lock facing +z: planks of
 * wood with dark seams, a stepped round lid, gold bands over both, a gold lock, the treasure shining through the
 * crack under the lid, and a few coins spilled in front.
 */
const TREASURE_CHEST: Voxel[] = [
  // the box: planks and their seams
  v(0.86, 0.4, 0.56, 0, -0.12, 0, WOOD),
  v(0.87, 0.025, 0.57, 0, -0.2, 0, WOOD_DARK),
  v(0.87, 0.025, 0.57, 0, -0.06, 0, WOOD_DARK),
  v(0.88, 0.045, 0.58, 0, -0.31, 0, GOLD_DARK),
  // the lid: three steps make it round
  v(0.88, 0.12, 0.58, 0, 0.15, 0, LID),
  v(0.88, 0.1, 0.46, 0, 0.26, 0, LID),
  v(0.88, 0.06, 0.3, 0, 0.33, 0, LID),
  // gold bands over box and lid, and gold corners
  ...[-0.3, 0.3].flatMap(x => [
    v(0.08, 0.42, 0.585, x, -0.12, 0, GOLD),
    v(0.085, 0.125, 0.59, x, 0.15, 0, GOLD),
    v(0.085, 0.105, 0.47, x, 0.26, 0, GOLD),
    v(0.085, 0.065, 0.31, x, 0.33, 0, GOLD),
  ]),
  ...[-0.42, 0.42].map(x => v(0.05, 0.42, 0.59, x, -0.12, 0, GOLD_DARK)),
  // the lock and its keyhole
  v(0.16, 0.18, 0.04, 0, 0.07, 0.3, GOLD),
  v(0.035, 0.07, 0.02, 0, 0.05, 0.325, WOOD_DARK),
  // the treasure shining through the crack under the lid
  v(0.8, 0.035, 0.52, 0, 0.085, 0, SHINE, true),
  // coins spilled in front
  v(0.1, 0.025, 0.1, -0.18, -0.33, 0.38, GOLD),
  v(0.1, 0.025, 0.1, 0.12, -0.33, 0.42, GOLD),
  v(0.1, 0.025, 0.1, 0.02, -0.305, 0.36, GOLD),
];

/** `overlay` is drawn on top of the finished image (no post-processing), for text like damage numbers */
export function createEntities(scene: THREE.Scene, overlay: THREE.Scene): Entities {
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const bodyMats = new Map<EnemyKind, THREE.MeshLambertMaterial>();
  const bodies = new Map<EnemyKind, InstancedPool>();
  const faceAt = new Map<EnemyKind, number>();
  for (const k of KINDS) {
    const l = ENEMY_LOOK[k];
    const mat = lambert(l.day);
    // built from many small cubes, each a slightly different shade
    const body = voxelBody(k, l.w, l.h, l.d);
    mat.vertexColors = body.geometry.hasAttribute('color');
    // the big ones are drawn from both sides: a camera that ends up inside one sees its walls, not through it
    if (k === 'megaBlock' || k === 'kraken' || k === 'trex') mat.side = THREE.DoubleSide;
    bodyMats.set(k, mat);
    bodies.set(k, new InstancedPool(scene, body.geometry, mat, k === 'megaBlock' || k === 'trex' || k === 'croc' ? 16 : 128));
    // where the face is: the eyes sit on the body's surface there
    faceAt.set(k, body.frontAt(l.eyeX, l.eyeY - l.h / 2));
  }
  // the Rhino has a body of its own (in the rules it is a rammer)
  const rhinoShape = voxelBody('rhino', RHINO_LOOK.w, RHINO_LOOK.h, RHINO_LOOK.d);
  const rhinoMat = lambert(RHINO_LOOK.day);
  rhinoMat.vertexColors = true;
  rhinoMat.side = THREE.DoubleSide;
  const rhinoBodies = new InstancedPool(scene, rhinoShape.geometry, rhinoMat, 8);
  const rhinoFace = rhinoShape.frontAt(RHINO_LOOK.eyeX, RHINO_LOOK.eyeY - RHINO_LOOK.h / 2);
  // the Tarantula Queen has a body of her own too (a tank in the rules)
  const spiderShape = voxelBody('spider', SPIDER_LOOK.w, SPIDER_LOOK.h, SPIDER_LOOK.d);
  const spiderMat = lambert(SPIDER_LOOK.day);
  spiderMat.vertexColors = true;
  spiderMat.side = THREE.DoubleSide;
  const spiderBodies = new InstancedPool(scene, spiderShape.geometry, spiderMat, 4);
  // her webs on the floor: a few, each a disc with the web drawn on it
  const webTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.translate(128, 128);
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * 124, Math.sin(a) * 124);
      g.stroke();
    }
    for (let r = 22; r <= 122; r += 20) {
      g.lineWidth = r > 110 ? 4 : 2.2;
      g.beginPath();
      for (let i = 0; i <= 12; i++) {
        // (the threads sag between the spokes)
        const a = (i / 12) * Math.PI * 2, mid = ((i - 0.5) / 12) * Math.PI * 2;
        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.quadraticCurveTo(Math.cos(mid) * r * 0.86, Math.sin(mid) * r * 0.86, Math.cos(a) * r, Math.sin(a) * r);
      }
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const spiderLegs = createSpiderLegs(scene, lambert(0x17100d), lambert(0xd9701e));
  const webGeo = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
  const webs = new Map<number, THREE.Mesh>();
  // Angry Dominik: a body of his own too (a tank in the rules), the same one for the small one from the wall
  const domShape = voxelBody('dominik', DOMINIK_LOOK.w, DOMINIK_LOOK.h, DOMINIK_LOOK.d);
  const domMat = lambert(0xffffff);
  domMat.vertexColors = true;
  domMat.side = THREE.DoubleSide;
  const domBodies = new InstancedPool(scene, domShape.geometry, domMat, 4);
  // (his head is a finer body of its own, moved to where it sits so that the same pose puts it there)
  const domHeadShape = voxelBody('dominikHead', DOMINIK.head.w, DOMINIK.head.h, DOMINIK.head.d);
  const domHeads = new InstancedPool(scene, domHeadShape.geometry.clone().translate(0, DOMINIK.head.y, DOMINIK.head.z), domMat, 4);
  const domFace = DOMINIK.front;
  const domLimbs = createDominikLimbs(scene, domMat);
  // (when each one's hammer left his hand: it is in the air for a while, see fx.ts)
  const hammerThrownAt = new Map<number, number>();
  // (and when each one's hammer meets the floor in a slam, and how far he is down on his knees for it)
  const hammerLandsAt = new Map<number, number>();
  const domKneel = new Map<number, number>();
  /** how high the Tarantula Queen has climbed (she stands on the walls she crosses) */
  const climbOf = new Map<number, number>();
  /** a monster run down by a vehicle: how far it has rolled over (radians) and which way it flies */
  const tumbleOf = new Map<number, { a: number; yaw: number }>();
  /** his steps follow the ground he covers, so his feet do not slide: where he was, and how far into his stride */
  const domWalk = new Map<number, { x: number; z: number; phase: number; moving: number }>();
  // where each Angry Dominik (the boss) stood last, and the ones that have fallen: they stand in the lightning
  // for a moment before they burst (see fx.ts)
  const domStood = new Map<number, { x: number; z: number; yaw: number }>();
  const domDying: { x: number; z: number; yaw: number; until: number }[] = [];
  // the witch and the small ones: figures of their own, and her bonfire
  const witches = createWitchFigures(scene);
  const witchFires = createWitchFires(scene);
  // the attack helicopter: a figure of its own too, with its wash, its missiles and its smoke
  const helis = createHeliFigures(scene);
  /** her steps follow the ground she covers: where each one was, how far into the stride, and how long she counts as moving */
  const witchWalk = new Map<number, { x: number; z: number; stride: number; moving: number; fly: number }>();
  const eyeMat = glowMat(0xfff27a, 1.3);
  const eyes = new InstancedPool(scene, unit, eyeMat, 1024, false);
  const pupilMat = lambert(0x111111);
  const pupils = new InstancedPool(scene, unit, pupilMat, 1024, false);
  const plateMat = lambert(0x5f6478);
  const plates = new InstancedPool(scene, new THREE.BoxGeometry(1.35, 0.18, 1.35), plateMat, 128);

  // an elite glows: a soft halo round its body and wisps of glowing mist that rise off it and fade
  const eliteGlowGroup = new THREE.Group();
  scene.add(eliteGlowGroup);
  const eliteGlow = softPool(eliteGlowGroup, [], [], 0.55, THREE.AdditiveBlending);
  const ELITE_GLOW = new THREE.Color(0xff3d7a), glowShade = new THREE.Color();
  const glowAt = (f: number): number => glowShade.copy(ELITE_GLOW).multiplyScalar(f).getHex();
  const hornMat = glowMat(0xffe14a, 1.2);
  const horns = new InstancedPool(scene, new THREE.BoxGeometry(0.16, 0.16, 0.5), hornMat, 64);
  // the shielder's shield, and the healer's green cross
  const shields = new InstancedPool(scene, new THREE.BoxGeometry(1.0, 0.95, 0.12), lambert(0xd8dde8), 128);
  const crosses = new InstancedPool(scene, new THREE.BoxGeometry(0.42, 0.13, 0.13), glowMat(0x5fff9a, 1.4), 256, false);
  const fuseMat = glowMat(0xffe14a, 3);
  const fuses = new InstancedPool(scene, new THREE.BoxGeometry(0.12, 0.3, 0.12), fuseMat, 64, false);
  // telegraphs: where a rammer will charge, where a bomber will blow, where a shooter aims
  const warnMat = new THREE.MeshBasicMaterial({ color: 0xff2b4b, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true });
  const lanes = new InstancedPool(scene, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), warnMat, 32, false);
  const blastRings = new InstancedPool(scene, new THREE.RingGeometry(0.9, 1, 32).rotateX(-Math.PI / 2), warnMat, 32, false);
  const blastFills = new InstancedPool(scene, new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), warnMat, 32, false);
  const bossHornMat = glowMat(0xff2bd6, 1.6);
  const bossHorns = new InstancedPool(scene, new THREE.BoxGeometry(0.25, 0.6, 0.25), bossHornMat, 64);
  const redEyeMat = glowMat(0xff2b2b, 1.6);
  // feet, arms, tails, wings: small voxels around the body (see monster-parts.ts)
  const partsLit = new InstancedPool(scene, unit, lambert(0xffffff), 2048);
  const partsGlow = new InstancedPool(scene, unit, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 512, false);
  // eyes that glow red the moment before an attack
  const angryEyes = new InstancedPool(scene, unit, redEyeMat, 256, false);
  const redEyes = new InstancedPool(scene, new THREE.BoxGeometry(0.28, 0.18, 0.06), redEyeMat, 64, false);
  const jetGlowMat = glowMat(0xff9f2e, 2);
  const jetGlow = new InstancedPool(scene, new THREE.BoxGeometry(0.4, 0.12, 0.4), jetGlowMat, 8, false);
  const gumMat = new THREE.MeshStandardMaterial({ color: 0xff7fc8, transparent: true, opacity: 0.45, roughness: 0.2, depthWrite: false });
  const gums = new InstancedPool(scene, new THREE.SphereGeometry(1, 20, 14), gumMat, 16, false);
  const iceMat = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.55, roughness: 0.1, depthWrite: false });
  const ice = new InstancedPool(scene, new THREE.BoxGeometry(1, 1, 1), iceMat, 128, false);
  const hostileMat = glowMat(0xff3b3b, 2.2);
  const hostile = new InstancedPool(scene, new THREE.BoxGeometry(0.28, 0.28, 0.28), hostileMat, 128, false);

  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffc928, emissive: 0xffa000, emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.35 });
  coinMat.userData.baseGlow = 0.35;
  const coins = new InstancedPool(scene, new THREE.BoxGeometry(0.34, 0.34, 0.08), coinMat, 512);
  const coinInnerMat = glowMat(0xfff3a0, 1.2);
  const coinInner = new InstancedPool(scene, new THREE.BoxGeometry(0.12, 0.2, 0.1), coinInnerMat, 512, false);

  const crateTex = makeCrateTexture();
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTex, emissive: 0xffffff, emissiveMap: crateTex, emissiveIntensity: 0.35 });
  const crates = new InstancedPool(scene, new THREE.BoxGeometry(0.85, 0.85, 0.85), crateMat, 32);
  // a golden crate out of Santa's sack: the same crate in gold, shining
  const goldTex = makeCrateTexture({ o: '#3a2406', p: '#fff0a0', d: '#d99a1a', y: '#ffffff' });
  const goldMat = new THREE.MeshStandardMaterial({ map: goldTex, emissive: 0xffffff, emissiveMap: goldTex, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.35 });
  const goldCrates = new InstancedPool(scene, new THREE.BoxGeometry(0.85, 0.85, 0.85), goldMat, 8);
  // a treasure chest of coins: wood and gold, and the treasure shining through the crack under the lid
  const chestMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15, emissive: 0x2a1806, emissiveIntensity: 0.5 });
  chestMat.userData.baseGlow = 0.5;
  const chests = new InstancedPool(scene, voxelGeometry(TREASURE_CHEST.filter(v => !v.glow)), chestMat, 16);
  const chestShine = new InstancedPool(scene, voxelGeometry(TREASURE_CHEST.filter(v => v.glow)), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 16, false);

  /** when each monster was first drawn, for its pop-in */
  const bornAt = new Map<number, number>();
  /** 0..1 → a little past 1 and back: the pop-in curve */
  const popIn = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
  const bob = (id: number, time: number, amp: number) => Math.abs(Math.sin(time * 8 + id * 1.7)) * amp;

  const tmpFrom = new THREE.Vector3();
  // a boss roars while its blasts are telegraphed and strikes when they land: the sim only sets the time
  // of the next attack, so the moment it changes is the moment the attack began
  const bossCues = new Map<number, { attackAt: number; roarTime: number }>();
  let bossRoarTime = -1e9;

  // white flash for a moment after a hit
  const flashUntil = new Map<number, number>();
  const FLASH_SECONDS = 0.08;

  // floating damage numbers: a small pool of sprites with their own canvas each
  let showNumbers = true;
  const numbers = Array.from({ length: 48 }, () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.scale.set(0.9, 0.45, 1);
    sprite.visible = false;
    overlay.add(sprite);
    return { sprite, canvas, tex, life: 0, vx: 0 };
  });
  let nextNumber = 0;
  function popNumber(x: number, y: number, z: number, amount: number) {
    const n = numbers[nextNumber++ % numbers.length];
    const ctx = n.canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 64, 32);
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#1b1440';
    const text = String(Math.round(amount));
    ctx.strokeText(text, 32, 16);
    ctx.fillStyle = amount >= 30 ? '#ffc928' : '#fffdf5';
    ctx.fillText(text, 32, 16);
    n.tex.needsUpdate = true;
    // (a sprite knows nothing of the land: on a hill the number stands over the ground by hand)
    n.sprite.position.set(x, y + terrainY(x, z), z);
    n.sprite.visible = true;
    n.life = 0.7;
    n.vx = (Math.random() - 0.5) * 0.8;
  }

  return {
    setParticleScale(k) {
      helis.setParticleScale(k);
    },
    setDamageNumbers(on) {
      showNumbers = on;
      if (!on) for (const n of numbers) n.sprite.visible = false;
    },
    update(s, theme, time, events, frameDt) {
      for (const e of events) {
        if (e.type !== 'enemyHit') continue;
        flashUntil.set(e.id, time + FLASH_SECONDS);
        if (showNumbers && e.amount >= 1) popNumber(e.pos.x, 1.4, e.pos.z, e.amount);
      }
      for (const n of numbers) {
        if (!n.sprite.visible) continue;
        n.life -= frameDt;
        n.sprite.position.y += frameDt * 1.6;
        n.sprite.position.x += n.vx * frameDt;
        (n.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, n.life / 0.3);
        if (n.life <= 0) n.sprite.visible = false;
      }
      if (flashUntil.size > 300) for (const [id, until] of flashUntil) if (until < time) flashUntil.delete(id);
      const night = theme.pointLights;
      for (const k of KINDS) {
        const l = ENEMY_LOOK[k];
        bodyMats.get(k)!.color.setHex(night > 0.5 ? l.night : l.day);
        bodies.get(k)!.begin();
      }
      rhinoMat.color.setHex(night > 0.5 ? RHINO_LOOK.night : RHINO_LOOK.day);
      rhinoBodies.begin();
      spiderMat.color.setHex(night > 0.5 ? SPIDER_LOOK.night : SPIDER_LOOK.day);
      spiderBodies.begin();
      spiderLegs.begin();
      // the webs: they spread while they set, then lie there, and fade out at the end
      for (const [id, m] of webs)
        if (!s.webs?.some(w => w.id === id)) {
          scene.remove(m);
          (m.material as THREE.Material).dispose();
          webs.delete(id);
        }
      for (const w of s.webs ?? []) {
        let m = webs.get(w.id);
        if (!m) {
          m = new THREE.Mesh(webGeo, new THREE.MeshBasicMaterial({ map: webTex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
          m.position.set(w.pos.x, 0.05, w.pos.z);
          m.rotation.y = w.id * 1.3;
          scene.add(m);
          webs.set(w.id, m);
        }
        const from = w.from ?? 0;
        const set = Math.max(0, Math.min(1, 1 - (from - s.tick) / 40));
        m.scale.setScalar(w.radius * (0.25 + 0.75 * set));
        (m.material as THREE.MeshBasicMaterial).opacity = (s.tick >= from ? 0.85 : 0.35 + 0.3 * set) * Math.min(1, (w.until - s.tick) / 30);
      }
      domBodies.begin();
      domHeads.begin();
      domLimbs.begin();
      for (const ev of events) {
        if (ev.type !== 'hammerThrow' && ev.type !== 'hammerSlam') continue;
        const from = ev.type === 'hammerThrow' ? ev.from : ev.pos;
        const who = allBosses(s).find(b => b.kind === 'dominik' && b.enemyId !== null && s.enemies.some(e => e.id === b.enemyId && Math.hypot(e.pos.x - from.x, e.pos.z - from.z) < 0.5));
        if (!who) continue;
        if (ev.type === 'hammerThrow') hammerThrownAt.set(who.enemyId!, time);
        else hammerLandsAt.set(who.enemyId!, time + (ev.at - s.tick) / TICK_RATE);
      }
      for (const ev of events) {
        if (ev.type !== 'bossDead' || ev.kind !== 'dominik') continue;
        const [id, last] = [...domStood].reduce<[number, { x: number; z: number; yaw: number }] | []>((best, c) => (!best[1] || Math.hypot(c[1].x - ev.pos.x, c[1].z - ev.pos.z) < Math.hypot(best[1].x - ev.pos.x, best[1].z - ev.pos.z) ? c : best), []);
        if (id !== undefined) domStood.delete(id);
        domDying.push({ x: ev.pos.x, z: ev.pos.z, yaw: last?.yaw ?? 0, until: time + DOMINIK_DEATH });
      }
      for (let i = domDying.length - 1; i >= 0; i--) {
        const d = domDying[i];
        if (time >= d.until) {
          domDying.splice(i, 1);
          continue;
        }
        // held by the lightning: he shakes, flashes white with every bolt and swells a little before he bursts,
        // the hammer raised
        const left = (d.until - time) / DOMINIK_DEATH;
        const size = DOMINIK.scale * (1 + 0.12 * (1 - left) ** 3);
        const tint = Math.sin(time * (30 + 50 * (1 - left))) > 0.55 - 0.9 * (1 - left) ? FLASH : undefined;
        const shiver = Math.sin(time * 70) * 0.05 * (1.2 - left), y = (DOMINIK_LOOK.h / 2 + DOMINIK.lift) * size;
        domHeads.addScaled(d.x, y, d.z, d.yaw, size, size, size, tint, 0, shiver);
        domBodies.addScaled(d.x, y, d.z, d.yaw, size, size, size, tint, 0, shiver);
        domLimbs.add({ id: -1 - i, x: d.x, y, z: d.z, yaw: d.yaw, sx: size, sy: size, sz: size, lean: 0, tilt: shiver, tint, phase: 0, still: true, attack: 1, laser: false, thrown: false, slam: false, kneel: 0 }, frameDt);
      }
      const pal = palette();
      eyeMat.color.setHex(night > 0.5 ? 0xffffff : pal.eyes);
      // colour-blind mode: angry eyes and warnings flash hard on and off instead of only being red
      const flash = Math.floor(time * 8) % 2 === 0;
      redEyeMat.color.setHex(pal.angryEyes);
      redEyeMat.emissive.setHex(pal.angryEyes);
      redEyeMat.emissiveIntensity = pal.blinkWarnings ? (flash ? 3 : 0.3) * Math.min(theme.glow, 1.4) : 1.6;
      warnMat.color.setHex(pal.warn);
      hostileMat.color.setHex(pal.hostileShot);
      hostileMat.emissive.setHex(pal.hostileShot);
      eyeMat.emissive.copy(eyeMat.color);
      eyeMat.emissiveIntensity = 1.3 * Math.min(theme.glow, 1.5);
      eyes.begin();
      pupils.begin();
      plates.begin();
      /** how high the ground is at a spot: the floor, a barrier, or the top of a wall (the Tarantula Queen's feet stand on it) */
      const groundAt = (gx: number, gz: number) => {
        const t = tileAt(s.map, gx, gz);
        return t === Tile.Wall ? wallTop(s.map, gx, gz) + 0.4 : t === Tile.LowWall ? 0.5 : 0;
      };
      const leapOf = (id: number) => allBosses(s).find(b => b.enemyId === id)?.leap ?? null;
      const heads = new Set(allBosses(s).flatMap(b => b.worms.map(w => w[0])));
      // where each segment sits in its worm: [index, length]
      const wormAt = new Map<number, [number, number]>();
      for (const b of allBosses(s)) for (const w of b.worms) w.forEach((id, i) => wormAt.set(id, [i, w.length]));
      const extra = [shields, crosses, bossHorns, redEyes, eliteGlow, horns, fuses, lanes, blastRings, hostile, jetGlow, gums, ice];
      for (const p of extra) p.begin();
      blastFills.begin();
      warnMat.opacity = pal.blinkWarnings ? (flash ? 0.7 : 0.12) : 0.35 + 0.25 * Math.abs(Math.sin(time * 14));
      tmpFrom.y = 0.06;

      const slowed = (until: number) => until > s.tick;
      angryEyes.begin();
      partsLit.begin();
      partsGlow.begin();
      const isNight = theme.pointLights > 0.5;
      const awake = s.players.filter(p => p.downUntil === null);
      // every boss has its own cue (two of them in a brawl), by its body's id
      const cueOf = new Map<number, number>();
      for (const b of allBosses(s)) {
        const key = b.enemyId ?? b.worms[0]?.[0] ?? -1;
        let c = bossCues.get(key);
        // the first frame of a fight only arms the timer (no roar at spawn)
        if (!c) bossCues.set(key, (c = { attackAt: b.nextAttackAt, roarTime: -1e9 }));
        if (b.nextAttackAt !== c.attackAt) {
          c.roarTime = time;
          c.attackAt = b.nextAttackAt;
        }
        const since = time - c.roarTime;
        const cue = since < BOSS.warnTicks / TICK_RATE ? 1 : since < BOSS.warnTicks / TICK_RATE + 0.4 ? 2 : 0;
        for (const id of [b.enemyId, ...b.worms.flat()]) if (id !== null) cueOf.set(id, cue);
        if (b === allBosses(s)[0]) bossRoarTime = c.roarTime;
      }
      const sinceRoar = time - bossRoarTime;
      // King Rex leans back into the roar slowly and comes out of it slowly: at boss size a sudden tilt swings the whole screen
      const roarSeconds = BOSS.warnTicks / TICK_RATE;
      const roarEase = Math.min(1, sinceRoar / 0.35, Math.max(0, roarSeconds - sinceRoar) / 0.3);
      witches.begin();
      for (const e of s.enemies) {
        // (the attack helicopter is drawn by itself: see heli-figure.ts)
        if (e.fly) continue;
        // the witch and the little witches have figures of their own
        const witchBoss = e.kind === 'tank' ? allBosses(s).find(b => b.kind === 'witch' && b.enemyId === e.id) : undefined;
        if (witchBoss || e.kind === 'witchling') {
          let born = bornAt.get(e.id);
          if (born === undefined) bornAt.set(e.id, (born = time));
          const w = witchBoss?.witch;
          const dancing = w ? !!w.dance : allBosses(s).some(b => b.witch?.dance?.helpers.includes(e.id));
          const scale = w ? WITCH_LOOK.scale : WITCH_LOOK.small * popIn(Math.min(1, (time - born) / 0.3));
          let walk = witchWalk.get(e.id);
          if (!walk) witchWalk.set(e.id, (walk = { x: e.pos.x, z: e.pos.z, stride: e.id, moving: 0, fly: 0 }));
          const stepped = Math.hypot(e.pos.x - walk.x, e.pos.z - walk.z) / scale;
          walk.x = e.pos.x;
          walk.z = e.pos.z;
          walk.stride += (stepped / 1.3) * Math.PI * 2;
          walk.moving = stepped > 1e-4 ? 0.12 : Math.max(0, walk.moving - frameDt);
          let act: WitchPose['act'] = dancing ? 'dance' : 'walk', t = 0, air = 0, ready = false, lift = 1.6;
          const m = w?.move, f = w?.flight;
          // on her broom to the fire: astride it on the floor, drawn back and rising a little; then up and over
          // everything in her way, flat along the stick, and down by the fire
          let rode = -1;
          if (w && f && !(witchBoss!.leap && !f.land)) {
            act = 'ride';
            const L = witchBoss!.leap;
            if (L && f.land) {
              const k = Math.max(0, Math.min(1, (s.tick - L.start) / Math.max(1, L.land - L.start)));
              t = Math.min(1, Math.sin(Math.PI * k) * 1.6);
              // (over the roofs and walls under her and just ahead of her)
              let top = 0;
              for (const ahead of [0, 1, 2.2]) top = Math.max(top, groundAt(e.pos.x + e.dir.x * ahead, e.pos.z + e.dir.z * ahead) + 0.25);
              walk.fly += (top - walk.fly) * Math.min(1, frameDt * (top > walk.fly ? 14 : 4));
              rode = Math.max(Math.min(1, Math.sin(Math.PI * k) * 1.8) * SHOT_HEIGHT.fly, walk.fly * Math.min(1, Math.sin(Math.PI * k) * 4));
            } else {
              const k = Math.max(0, Math.min(1, 1 - (f.up - s.tick) / WITCH.mountTicks));
              ready = true;
              walk.fly = 0;
              rode = 0.3 * k * k + 0.04 * Math.sin(time * 9 + e.id) * k;
            }
          } else if (w && !dancing) {
            if (w.press) act = 'press';
            else if (witchBoss!.leap) {
              const L = witchBoss!.leap;
              act = 'hop';
              air = Math.sin(Math.PI * Math.max(0, Math.min(1, (s.tick - L.start) / Math.max(1, L.land - L.start))));
              lift = m?.next === 'press' ? 2.4 : 1.7;
            } else if (m && m.kind !== 'hop') {
              act = m.kind;
              t = Math.max(0, Math.min(1, (s.tick - m.at) / Math.max(1, m.until - m.at)));
              ready = m.kind === 'charge' && s.tick < m.at;
            }
          }
          // a little witch on her broom hovers, rocking; she rises as she draws back and comes down low in the swoop
          let fly = 0;
          if (!w && !dancing && ridesBroom(e)) {
            act = 'ride';
            ready = e.state === 'windup';
            t = e.state === 'charge' ? 1 : 0;
            // (her height follows in a glide, not in a jump)
            walk.fly += ((e.state === 'charge' ? 0.35 : ready ? 1.05 : 0.7) - walk.fly) * Math.min(1, frameDt * 7);
            fly = walk.fly + Math.sin(time * 2.6 + e.id) * 0.08;
          }
          const turned = w?.face === 'glare' ? Math.max(0, Math.min(1, (s.tick - (w.turnedAt ?? 0)) / 40)) : 0;
          witches.add({
            id: e.id, x: e.pos.x, y: rode >= 0 ? rode : air * lift + fly * scale, z: e.pos.z, yaw: Math.atan2(e.dir.x, e.dir.z), scale,
            act, t, ready, air, stride: walk.stride, moving: walk.moving > 0, face: turned * turned * (3 - 2 * turned),
            // (the broom's twigs burn while she dances, sweeps and throws, and for good once she glares; the small ones' always)
            burning: !w || dancing || act === 'sweep' || act === 'throw' || act === 'ride' || w.face === 'glare',
            time: time + e.id * 0.37,
            // (the Schrättele does not light up white when she is hit, as Angry Dominik does not: the small ones do)
            tint: !witchBoss && (flashUntil.get(e.id) ?? 0) > time ? FLASH : undefined,
          });
          continue;
        }
        // King Rex is a T-Rex grown to boss size
        const kingRex = allBosses(s).some(b => b.kind === 'rex' && b.enemyId === e.id);
        const rhinoBoss = e.kind === 'rammer' && allBosses(s).some(b => b.kind === 'rhino' && b.enemyId === e.id);
        const dominik = e.kind === 'tank' && (s.mini?.enemyId === e.id || allBosses(s).some(b => b.kind === 'dominik' && b.enemyId === e.id));
        const small = dominik && s.mini?.enemyId === e.id;
        const spiderBoss = e.kind === 'tank' && !dominik && allBosses(s).some(b => b.kind === 'spider' && b.enemyId === e.id);
        const l = rhinoBoss ? RHINO_LOOK : dominik ? DOMINIK_LOOK : spiderBoss ? SPIDER_LOOK : ENEMY_LOOK[e.kind];
        const boss = e.kind === 'wormSegment' || e.kind === 'megaBlock' || e.kind === 'kraken' || e.kind === 'ruprecht' || kingRex || rhinoBoss || dominik || spiderBoss;
        // in the jungle's tall grass a monster cannot be seen until you are close
        if (grassAt(s, e.pos) && Math.min(Infinity, ...awake.map(p => Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z))) > 3.5 && (flashUntil.get(e.id) ?? 0) <= time) continue;
        // a glitch ghost is hard to see from afar: it flickers in and out, jumping about, until it is close
        if (e.kind === 'phantom') {
          const near = Math.min(Infinity, ...awake.map(p => Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z)));
          const seen = near < 4 || (Math.floor(time * 12 + e.id * 3.1) % 5 === 0 && Math.sin(time * 7 + e.id) > -0.3);
          if (!seen && (flashUntil.get(e.id) ?? 0) <= time) continue;
        }
        // a new monster pops out of the floor with a little overshoot
        let born = bornAt.get(e.id);
        if (born === undefined) bornAt.set(e.id, (born = time));
        const pop = boss ? 1 : popIn(Math.min(1, (time - born) / 0.3));
        // hurt monsters have lost some of their pixels: they shrink a little (bosses keep their size)
        const worn = boss ? 1 : 0.72 + 0.28 * Math.max(0, e.hp / e.maxHp);
        // the Rhino: a rammer grown to boss size
        // the worm: a big head, a body that tapers into the tail
        const seg = e.kind === 'wormSegment' ? wormAt.get(e.id) : undefined;
        const fromTail = seg ? seg[1] - 1 - seg[0] : 0;
        const wormScale = seg ? (seg[0] === 0 ? 1.3 : fromTail < 3 ? 0.66 + 0.12 * fromTail : 1) : 1;
        // (a baby dino, hatched from one of King Rex's eggs: a T-Rex in small)
        const baby = e.kind === 'trex' && !kingRex && e.radius < ENEMIES.trex.radius * 0.8;
        const scale = (kingRex ? 2.4 : rhinoBoss ? 2.5 : spiderBoss ? SPIDER_SCALE : dominik ? (small ? DOMINIK.small : DOMINIK.scale) : baby ? 0.55 : e.elite ? 1.4 : wormScale) * worn * pop;
        const held = e.frozenUntil > s.tick || e.stuckUntil > s.tick || e.state === 'stunned';
        // squash and stretch: hoppers squash when they land and stretch on the way up; swarmers flap
        const hop = Math.abs(Math.sin(time * 8 + e.id * 1.7));
        // a T-Rex that has just stomped, a boss between its roar and its strike
        const stomped = e.kind === 'trex' && e.cooldownUntil - s.tick > TREX.cooldownTicks - 20;
        const attack = e.state === 'windup' ? 1 : e.state === 'charge' || stomped ? 2 : boss ? (cueOf.get(e.id) ?? 0) : 0;
        // Mega Block rears up on its roar and comes down flat on the stomp
        const squash = HOPPERS.has(e.kind) && !held ? 0.84 + 0.26 * hop : e.kind === 'megaBlock' && attack === 2 ? 0.8 : e.kind === 'megaBlock' && attack === 1 ? 1.1 : 1;
        const flap = e.kind === 'swarmer' ? 1 + 0.35 * Math.sin(time * 34 + e.id) : 1;
        // (a flying saucer tips this way and that as it flies)
        const wobble = e.kind === 'ufo' ? 0.18 * Math.sin(time * 3.1 + e.id) : 0;
        const sxz = 1 / Math.sqrt(squash);
        // the teleporter floats; fish and sharks swim a little above the sea bed
        // no boss walks through a wall or a barrier: where its body is over one it rises to stand on top of it
        // (smoothly, as it goes up one side and down the other). The Tarantula Queen and the Kraken climb
        // straight over everything; the others step onto what they brush past on their way round. A small
        // spider hops when it pounces.
        let climb = 0;
        if (boss) {
          let top = 0;
          const foot = e.kind === 'wormSegment' ? 0 : Math.min(0.8, e.radius * 0.6);
          for (const [ox, oz] of [[0, 0], [foot, 0], [-foot, 0], [0, foot], [0, -foot]]) {
            const t = tileAt(s.map, e.pos.x + ox, e.pos.z + oz);
            if (t === Tile.Wall) top = Math.max(top, wallTop(s.map, e.pos.x + ox, e.pos.z + oz) + 0.4);
            else if (t === Tile.LowWall) top = Math.max(top, 0.5);
          }
          climb = (climbOf.get(e.id) ?? 0) + (top - (climbOf.get(e.id) ?? 0)) * Math.min(1, frameDt * 7);
          climbOf.set(e.id, climb);
        } else if (e.kind === 'spiderling' && e.state === 'charge') climb = Math.sin(Math.PI * Math.max(0, Math.min(1, 1 - e.chargeLeft / 4.5))) * 0.8;
        // (a shark in mid-leap out of the Town's lake: up in an arc over the barrier)
        if (e.leap) climb = Math.sin(Math.PI * Math.max(0, Math.min(1, (s.tick - e.leap.at) / (e.leap.until - e.leap.at)))) * 3.2;
        const hover = climb + (e.kind === 'teleporter' ? 0.25 + 0.1 * Math.sin(time * 3 + e.id) : e.kind === 'fish' || e.kind === 'shark' ? 0.45 + 0.12 * Math.sin(time * 2.5 + e.id) : (e.kind === 'megaBlock' || spiderBoss) && leapOf(e.id) ? Math.sin(Math.PI * Math.min(1, (s.tick - leapOf(e.id)!.start) / (leapOf(e.id)!.land - leapOf(e.id)!.start))) * (spiderBoss ? 4.4 : 3.2) : e.kind === 'megaBlock' && attack === 1 ? 0.35 : 0);
        let y = (l.h / 2) * scale * squash + (rhinoBoss ? RHINO_LIFT : spiderBoss ? SPIDER_LIFT : dominik ? DOMINIK.lift : (MONSTER_LIFT[e.kind] ?? 0)) * scale + hover + (e.kind === 'swarmer' ? 1.3 + Math.sin(time * 9 + e.id) * 0.25 : e.kind === 'ufo' ? 1.35 + Math.sin(time * 2.2 + e.id) * 0.12 : held || dominik ? 0 : seg ? 0.06 + 0.1 * (1 + Math.sin(time * 6 - seg[0] * 0.9)) : bob(e.id, time, e.kind === 'tank' || e.kind === 'rammer' ? 0.06 : 0.2));
        // (an astronaut bounds along in long slow hops, as one does in the low gravity)
        if (BOUNDERS.has(e.kind) && !held && e.state === 'move') y += Math.abs(Math.sin(time * 3.4 + e.id * 1.3)) * 0.38 * scale;
        // Angry Dominik drops to his knees as his hammer comes down on the floor, stays there for a moment and
        // gets up again
        const sinceLanding = dominik ? time - (hammerLandsAt.get(e.id) ?? -1e9) : 1e9;
        const slam = sinceLanding > -0.13 && sinceLanding < 0.6;
        let kneel = 0;
        if (dominik) {
          kneel = domKneel.get(e.id) ?? 0;
          kneel += ((slam ? 1 : 0) - kneel) * (1 - Math.exp(-frameDt * (slam ? 26 : 5)));
          domKneel.set(e.id, kneel);
        }
        let yaw = Math.atan2(e.dir.x, e.dir.z);
        // run down by a vehicle: it somersaults the way it flies, and finishes its turn as it comes down
        let tumble = tumbleOf.get(e.id);
        if (e.flung) {
          tumble ??= { a: 0, yaw: 0 };
          tumble.a += frameDt * 11;
          tumble.yaw = Math.atan2(e.flung.dir.x, e.flung.dir.z);
          tumbleOf.set(e.id, tumble);
        } else if (tumble) {
          const whole = Math.ceil(tumble.a / (Math.PI * 2) - 0.001) * Math.PI * 2;
          tumble.a = Math.min(whole, tumble.a + frameDt * 11);
          if (tumble.a >= whole) {
            tumbleOf.delete(e.id);
            tumble = undefined;
          }
        }
        if (tumble) yaw = tumble.yaw;
        const winding = e.state === 'windup' || e.state === 'fuse';
        // (Angry Dominik does not light up and does not wobble when he is hit: he stands firm)
        const flashing = !dominik && (flashUntil.get(e.id) ?? 0) > time;
        // lean into a run or a charge, rear back before one (the Rhino lowers its head and points its horn ahead); a hit makes it wobble; a tank sways under its weight
        // a T-Rex throws its head back for the roar
        let lean = kneel > 0.001 ? kneel * KNEEL.lean : held ? 0 : rhinoBoss && (e.state === 'charge' || winding) ? (winding ? 0.16 : 0.26) : e.state === 'charge' ? 0.4 : e.kind === 'rammer' && winding ? -0.18 : e.kind === 'hunter' ? 0.22 : e.kind === 'trex' && attack === 1 ? (boss ? -0.08 * roarEase : -0.22) : e.kind === 'trex' && attack === 2 ? (boss ? 0.06 : 0.15) : 0;
        // (a boss does not light up white when hit: it takes the blow, a jolt back and a shudder, and goes on)
        const jolt = boss && flashing ? Math.max(0, ((flashUntil.get(e.id) ?? 0) - time) / FLASH_SECONDS) : 0;
        lean -= jolt * 0.14;
        const tilt = (flashing ? Math.sin(time * 45) * (boss ? 0.04 : 0.2) : 0) + ((e.kind === 'tank' || e.kind === 'trex') && !held ? Math.sin(time * 3 + e.id) * (boss ? 0.02 : 0.05) : 0) + wobble;
        y -= kneel * KNEEL.drop * scale;
        if (tumble) {
          lean += tumble.a;
          y += 0.35 * scale * Math.abs(Math.sin(tumble.a));
        }
        // maze ghosts turn blue (and blink as the power runs out) while they can be crashed
        const maze = s.run.maze;
        const scared = e.kind === 'ghost' && maze && s.tick < maze.powerUntil;
        const blinkOut = scared && maze!.powerUntil - s.tick < 120 && Math.floor(time * 8) % 2 === 0;
        // a teleporter about to blink flickers
        const blinking = e.kind === 'teleporter' && winding && Math.floor(time * 20) % 2 === 0;
        const tint = (flashing && !boss) || blinking ? FLASH : scared ? (blinkOut ? 0xffffff : 0x3d6bff) : e.state === 'stunned' ? 0x777777 : slowed(e.slowUntil) && e.kind !== 'ghost' ? 0x9fe8ff : undefined;
        const pulse = winding ? 1 + 0.12 * Math.abs(Math.sin(time * (e.state === 'fuse' ? 40 : 20))) : 1;
        if (dominik) domHeads.addScaled(e.pos.x, y * pulse, e.pos.z, yaw, scale * pulse * sxz * flap, scale * pulse * squash, scale * pulse * sxz, tint, lean, tilt);
        if (spiderBoss) spiderLegs.add(e.id, e.pos.x, y * pulse, e.pos.z, yaw, scale, groundAt, frameDt, !!leapOf(e.id), tint);
        (rhinoBoss ? rhinoBodies : spiderBoss ? spiderBodies : dominik ? domBodies : bodies.get(e.kind)!).addScaled(e.pos.x, y * pulse, e.pos.z, yaw, scale * pulse * sxz * flap, scale * pulse * squash, scale * pulse * sxz, tint, lean, tilt);
        if (dominik) {
          if (!small) domStood.set(e.id, { x: e.pos.x, z: e.pos.z, yaw });
          const sinceThrow = time - (hammerThrownAt.get(e.id) ?? -1e9);
          let walk = domWalk.get(e.id);
          if (!walk) domWalk.set(e.id, (walk = { x: e.pos.x, z: e.pos.z, phase: e.id * 1.7, moving: 0 }));
          const stepped = Math.hypot(e.pos.x - walk.x, e.pos.z - walk.z) / scale;
          walk.x = e.pos.x;
          walk.z = e.pos.z;
          // (a full stride for every 1.9 units of his own size; he counts as walking a moment longer than he
          // moves, so the legs come to rest instead of snapping)
          walk.phase += (stepped / 1.9) * Math.PI * 2;
          walk.moving = stepped > 1e-4 ? 0.12 : Math.max(0, walk.moving - frameDt);
          domLimbs.add({
            id: e.id, x: e.pos.x, y: y * pulse, z: e.pos.z, yaw,
            sx: scale * pulse * sxz, sy: scale * pulse * squash, sz: scale * pulse * sxz,
            lean, tilt, tint, phase: walk.phase, still: walk.moving <= 0, attack,
            laser: allBosses(s).some(b => b.enemyId === e.id && b.laser),
            thrown: sinceThrow >= HAMMER_FLIGHT[0] && sinceThrow < HAMMER_FLIGHT[1],
            slam, kneel,
          }, frameDt);
        } else addMonsterParts(partsLit, partsGlow, e.kind, isNight ? l.night : l.day, e.id, {
          x: e.pos.x, y: y * pulse, z: e.pos.z, yaw,
          sx: scale * pulse * sxz, sy: scale * pulse * squash, sz: scale * pulse * sxz,
          lean, tilt, tint, phase: time * 8 + e.id * 1.7, time, still: held || winding,
          attack,
        }, rhinoBoss ? RHINO_PARTS : spiderBoss ? SPIDER_PARTS : seg ? WORM_PARTS[seg[0] === 0 ? 'head' : fromTail === 0 ? 'tail' : 'body'] : undefined);
        if (e.elite && !boss && !allBosses(s).some(b => b.enemyId === e.id)) {
          const size = Math.max(l.w, l.h, l.d) * scale * pulse, mid = y * pulse;
          eliteGlow.add(e.pos.x, mid, e.pos.z, 0, size * 2.3 * (1 + 0.07 * Math.sin(time * 3 + e.id)), glowAt(0.75 + 0.25 * Math.sin(time * 2.2 + e.id)));
          // (five wisps, each rising from low round the body up past its top over 1.6 s, swelling and fading)
          for (let i = 0; i < 5; i++) {
            const k = (time / 1.6 + i / 5 + e.id * 0.37) % 1, a = i * 1.257 + e.id + time * 0.6, r = size * 0.45;
            eliteGlow.add(e.pos.x + Math.cos(a) * r, mid - size * 0.3 + k * size * 1.3, e.pos.z + Math.sin(a) * r, 0, size * (0.6 + 0.6 * k), glowAt(Math.sin(Math.PI * k) * 0.8));
          }
        }
        if (e.frozenUntil > s.tick) ice.add(e.pos.x, y, e.pos.z, yaw, Math.max(l.w, l.h, l.d) * scale * 1.3);
        if (e.kind === 'wormSegment' || e.kind === 'megaBlock') {
          const big = e.kind === 'megaBlock';
          if (!big && !heads.has(e.id)) continue;
          const fx = Math.sin(yaw), fz = Math.cos(yaw);
          const sx = Math.cos(yaw), sz = -Math.sin(yaw);
          const hw = big ? 1.1 : 0.32, top = y + (l.h / 2) * scale + (big ? 0.2 : 0.15);
          for (const side of [-1, 1]) {
            bossHorns.add(e.pos.x + sx * side * hw, top, e.pos.z + sz * side * hw, yaw, big ? 1.8 : 1);
            const ex = e.pos.x + fx * ((l.d / 2) * scale + 0.03) + sx * side * (big ? 0.7 : 0.22);
            const ez = e.pos.z + fz * ((l.d / 2) * scale + 0.03) + sz * side * (big ? 0.7 : 0.22);
            redEyes.add(ex, y + (big ? 0.4 : 0.1), ez, yaw, big ? 2.2 : 1);
          }
          continue;
        }
        if (e.kind === 'croc' && (e.state === 'windup' || e.state === 'charge')) {
          tmpFrom.set(e.pos.x, 0.06, e.pos.z);
          lanes.addStretched(tmpFrom, yaw, e.radius * 2, e.state === 'charge' ? e.chargeLeft : 5.5);
        }
        if (e.kind === 'rammer') {
          if (!rhinoBoss) for (const side of [-1, 1]) horns.add(e.pos.x + Math.cos(yaw) * side * 0.4 + Math.sin(yaw) * 0.6, y + 0.1, e.pos.z - Math.sin(yaw) * side * 0.4 + Math.cos(yaw) * 0.6, yaw, scale);
          // (the Rhino gives no lane away: one has to watch it, it curves after its prey anyway)
          if (!rhinoBoss && (e.state === 'windup' || e.state === 'charge')) {
            tmpFrom.set(e.pos.x, 0.06, e.pos.z);
            lanes.addStretched(tmpFrom, yaw, e.radius * 2, e.state === 'charge' ? e.chargeLeft : 12);
          }
        }
        if (e.kind === 'bomber') {
          fuses.add(e.pos.x, y + 0.45 * scale, e.pos.z, time * 10, scale * (e.state === 'fuse' ? 1.6 : 1));
          if (e.state === 'fuse') blastRings.add(e.pos.x, 0.06, e.pos.z, 0, 2);
        }
        if ((e.kind === 'shooter' || e.kind === 'alien') && e.state === 'windup') {
          tmpFrom.set(e.pos.x, 0.06, e.pos.z);
          lanes.addStretched(tmpFrom, yaw, 0.12, 8);
        }
        if (e.kind === 'shielder') {
          const fx = Math.sin(yaw), fz = Math.cos(yaw);
          shields.add(e.pos.x + fx * (l.d / 2 + 0.12) * scale, y, e.pos.z + fz * (l.d / 2 + 0.12) * scale, yaw, scale);
        }
        if (e.kind === 'healer') {
          const top = y + (l.h / 2) * scale + 0.25;
          crosses.add(e.pos.x, top, e.pos.z, time * 2, scale);
          crosses.add(e.pos.x, top, e.pos.z, time * 2 + Math.PI / 2, scale);
        }
        const ey = y - (l.h / 2 - l.eyeY) * scale * squash;
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const front = ((rhinoBoss ? rhinoFace : dominik ? domFace : faceAt.get(e.kind)!) + 0.02) * scale * sxz;
        // a blink every few seconds; the pupils follow the nearest player
        const blink = (time + e.id * 0.37) % 4 < 0.12 ? 0.12 : 1;
        let look = 0;
        let nearest = Infinity;
        for (const p of awake) {
          const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < nearest && d > 1e-3) {
            nearest = d;
            look = Math.max(-1, Math.min(1, (dx * fz - dz * fx) / d));
          }
        }
        for (const side of l.eyeX === 0 ? [0] : [-1, 1]) {
          const ox = side * l.eyeX * scale;
          const ex = e.pos.x + fx * front + fz * ox, ez = e.pos.z + fz * front - fx * ox;
          const size = l.eye * scale;
          // (Angry Dominik's glasses glow while his eyes aim and burn)
          if (dominik && allBosses(s).some(b => b.enemyId === e.id && b.laser)) redEyes.add(ex, ey, ez, yaw, 0.26 * scale * (1 + 0.2 * Math.sin(time * 30)));
          if (winding || attack === 1) angryEyes.addScaled(ex, ey, ez, yaw, size, size * 0.7, size);
          else eyes.addScaled(ex, ey, ez, yaw, size, size * blink, size);
          const px = look * l.eye * 0.25 * scale;
          pupils.addScaled(ex + fx * 0.03 + fz * px, ey - l.eye * 0.15 * scale * blink, ez + fz * 0.03 - fx * px, yaw, size * 0.5, size * 0.5 * blink, size * 0.5);
        }
      }
      for (const k of KINDS) bodies.get(k)!.end();
      witches.end();
      witchFires.update(s, events, time, frameDt, theme.pointLights);
      helis.update(s, events, time, frameDt);
      for (const id of witchWalk.keys()) if (!s.enemies.some(e => e.id === id)) witchWalk.delete(id);
      rhinoBodies.end();
      spiderBodies.end();
      spiderLegs.end();
      domBodies.end();
      domHeads.end();
      domLimbs.end();
      // the Kraken's grab: a tentacle from its body to the player it holds, wriggling as it drags them in
      const grabber = allBosses(s).find(b => b.kind === 'kraken' && b.grab);
      const grab = grabber?.grab ?? null;
      const kraken = grab ? s.enemies.find(e => e.id === grabber!.enemyId) : undefined;
      const held = grab ? s.players.find(p => p.id === grab.playerId) : undefined;
      if (kraken && held) {
        const dx = held.pos.x - kraken.pos.x, dz = held.pos.z - kraken.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const look = ENEMY_LOOK.kraken;
        const color = theme.pointLights > 0.5 ? look.night : look.day;
        const n = Math.max(4, Math.round(d / 0.45));
        for (let i = 1; i <= n; i++) {
          const t = i / n;
          const wave = Math.sin(time * 14 - t * 9) * 0.3 * (1 - t * 0.5);
          const x = kraken.pos.x + dx * t - (dz / d) * wave, z = kraken.pos.z + dz * t + (dx / d) * wave;
          const size = 0.62 - 0.32 * t;
          partsLit.addScaled(x, 0.55 + 0.45 * Math.sin(Math.PI * t), z, Math.atan2(dx, dz), size, size, 0.5, i === n ? 0xffd0e4 : color);
        }
      }
      for (const p of [eyes, pupils, plates, angryEyes]) p.end();
      // forget monsters that are gone
      if (bornAt.size > 600) {
        const alive = new Set(s.enemies.map(e => e.id));
        for (const id of bornAt.keys()) if (!alive.has(id)) bornAt.delete(id);
      }
      hostileMat.emissiveIntensity = 4 * Math.min(theme.glow, 1.4);

      // the monsters' shots (the players' own, their mines and their puddles are drawn with the weapons: see shots.ts)
      for (const p of s.projectiles) {
        // colour-blind mode: monster shots are also bigger than the players' bolts
        if (p.hostile) hostile.add(p.pos.x, 0.7, p.pos.z, time * 8, pal.blinkWarnings ? 1.35 : 1, undefined, time * 6);
      }
      for (const b of s.blasts) {
        // (no warning on the floor for Angry Dominik's thrown hammer: the hammer in the air is the warning)
        // (Knecht Ruprecht's coal: a black lump glowing red in its cracks, tumbling in a high arc from his hand)
        if (b.coal) {
          const u = Math.min(1, Math.max(0, (s.tick - b.createdAt) / (b.at - b.createdAt)));
          const x = b.coal.x + (b.pos.x - b.coal.x) * u, z = b.coal.z + (b.pos.z - b.coal.z) * u, y = 2.2 * (1 - u) + 4.5 * u * (1 - u) + 0.2;
          partsLit.addScaled(x, y, z, time * 9, 0.34, 0.3, 0.32, 0x1c1a1a);
          partsGlow.addScaled(x, y, z, time * 9 + 0.8, 0.38, 0.1, 0.38, 0xff5a1a);
        }
        if (b.hidden) continue;
        // (a snowman's snowball: on its way in an arc from his hands to where it will burst)
        if (b.snow) {
          const u = Math.min(1, Math.max(0, (s.tick - b.createdAt) / (b.at - b.createdAt)));
          partsLit.addScaled(b.snow.x + (b.pos.x - b.snow.x) * u, 0.9 + 2.4 * u * (1 - u) - 0.6 * u, b.snow.z + (b.pos.z - b.snow.z) * u, time * 7, 0.24, 0.24, 0.24, 0xf8fbff);
        }
        blastRings.add(b.pos.x, 0.06, b.pos.z, 0, b.radius);
        blastFills.add(b.pos.x, 0.05, b.pos.z, 0, b.radius * Math.max(0.05, (s.tick - b.createdAt) / (b.at - b.createdAt)));
      }
      blastFills.end();
      if (s.heart && s.run.stage === 'floor') {
        // the hidden heart on its wall top: a small red heart of cubes that turns and bobs
        const h = s.heart.pos, rot = time * 1.5, c = Math.cos(rot), sn = Math.sin(rot);
        const y0 = wallTop(s.map, h.x, h.z) + 0.75 + Math.sin(time * 3) * 0.1;
        const put = (lx: number, ly: number, w: number, hh: number) => partsGlow.addScaled(h.x + lx * c, y0 + ly, h.z - lx * sn, rot, w, hh, 0.2, 0xff3b6b);
        put(-0.17, 0.2, 0.3, 0.26);
        put(0.17, 0.2, 0.3, 0.26);
        put(0, 0.02, 0.62, 0.24);
        put(0, -0.18, 0.36, 0.2);
        put(0, -0.34, 0.14, 0.14);
      }
      for (const j of s.jetpacks) {
        // a little jetpack built from cubes: it floats, turns slowly, its burners flicker and sparks rise from the pad
        const rot = time * 1.2 + j.id, c = Math.cos(rot), sn = Math.sin(rot);
        const y0 = 0.95 + Math.sin(time * 3 + j.id) * 0.12;
        const put = (pool: InstancedPool, lx: number, ly: number, lz: number, w: number, h: number, d: number, color: number) =>
          pool.addScaled(j.pos.x + lx * c + lz * sn, y0 + ly, j.pos.z - lx * sn + lz * c, rot, w, h, d, color);
        const flick = 0.1 + 0.1 * Math.abs(Math.sin(time * 23 + j.id));
        for (const side of [-1, 1]) {
          put(partsLit, side * 0.17, 0, 0, 0.2, 0.55, 0.2, 0xd0d4e0);
          put(partsLit, side * 0.17, 0.32, 0, 0.16, 0.1, 0.16, 0xff5a5f);
          put(partsLit, side * 0.17, -0.33, 0, 0.14, 0.12, 0.14, 0x2a2a35);
          put(partsLit, side * 0.34, 0.05, 0.03, 0.14, 0.22, 0.04, 0xff5a5f);
          put(partsLit, side * 0.1, 0.05, -0.12, 0.05, 0.42, 0.04, 0x8a5a2b);
          put(partsGlow, side * 0.17, -0.42 - flick / 2, 0, 0.1, flick, 0.1, 0xff9f2e);
          put(partsGlow, side * 0.17, -0.41 - flick / 4, 0, 0.05, flick / 2, 0.05, 0xfff2a0);
        }
        put(partsLit, 0, 0.02, 0, 0.16, 0.36, 0.16, 0x444455);
        put(partsGlow, 0, 0.12, -0.09, 0.07, 0.07, 0.03, 0x2bf0ff);
        // the pad underneath, and sparks spiralling up from it
        jetGlow.add(j.pos.x, 0.08, j.pos.z, time * 1.5, 1.3 + 0.15 * Math.sin(time * 6));
        for (let i = 0; i < 5; i++) {
          const t = (time * 0.6 + i / 5 + j.id * 0.13) % 1;
          const a = time * 2 + (i * Math.PI * 2) / 5;
          const size = 0.07 * (1 - t);
          partsGlow.addScaled(j.pos.x + Math.cos(a) * 0.45, 0.15 + t * 1.5, j.pos.z + Math.sin(a) * 0.45, a, size, size, size, i % 2 ? 0xff9f2e : 0xfff2a0);
        }
      }
      for (const b of s.bubbles) {
        const left = Math.max(0, b.popAt - s.tick);
        gums.add(b.pos.x, 0.9, b.pos.z, 0, 2.5 * (1 + (left < 30 ? 0.12 * Math.sin(time * 40) : 0.04 * Math.sin(time * 4))));
      }
      // King Rex's eggs: thrown out of the explosion in an arc, speckled, rocking harder and harder and cracking
      // open before the baby breaks out
      for (const egg of s.eggs ?? []) {
        const FLIGHT = 36;
        const age = s.tick - egg.laidAt;
        const fly = Math.min(1, age / FLIGHT);
        const x = egg.from.x + (egg.pos.x - egg.from.x) * fly, z = egg.from.z + (egg.pos.z - egg.from.z) * fly;
        const prog = Math.max(0, Math.min(1, (age - FLIGHT) / Math.max(1, egg.hatchAt - egg.laidAt - FLIGHT)));
        const lift = Math.sin(Math.PI * fly) * 2.4 + (prog > 0.7 ? Math.abs(Math.sin(time * 14 + egg.id)) * 0.14 : 0);
        const rock = fly < 1 ? 0 : Math.sin(time * (9 + prog * 22) + egg.id) * (0.04 + 0.34 * prog * prog);
        const yaw = fly < 1 ? time * 11 + egg.id : egg.id * 1.9;
        const size = 1.25;
        // (the slices lean with the rocking: the egg tips from its foot)
        EGG_SLICES.forEach(([h, w], i) => partsLit.addScaled(x + rock * h * size, lift + h * size, z, yaw, w * size, EGG_SLICE_HEIGHT * size, w * size, i % 2 ? 0xf3ecd6 : 0xfbf6e6, 0, rock));
        // green speckles all round it
        for (let i = 0; i < 9; i++) {
          const [h, w] = EGG_SLICES[1 + ((i * 2) % 6)];
          const a = egg.id * 1.7 + i * 2.4 + yaw;
          partsLit.addScaled(x + rock * h * size + Math.sin(a) * (w / 2) * size, lift + h * size, z + Math.cos(a) * (w / 2) * size, a, 0.15 * size, 0.11 * size, 0.1 * size, i % 3 ? 0x6a8f3a : 0x47632a, 0, rock);
        }
        // the cracks climb up the shell
        const cracks = Math.floor(Math.max(0, prog - 0.45) * 14);
        for (let i = 0; i < cracks; i++) {
          const h = 0.12 + i * 0.075, w = EGG_SLICES[Math.min(EGG_SLICES.length - 1, Math.floor(h / EGG_SLICE_HEIGHT))][1];
          const a = yaw + Math.PI + (i % 2 ? 0.16 : -0.16);
          partsLit.addScaled(x + rock * h * size + Math.sin(a) * (w / 2 + 0.01) * size, lift + h * size, z + Math.cos(a) * (w / 2 + 0.01) * size, a, 0.07 * size, 0.09 * size, 0.03 * size, 0x2e2622, 0, rock);
        }
      }
      partsLit.end();
      partsGlow.end();
      jetGlowMat.emissiveIntensity = 1.2 * Math.min(theme.glow, 1.4);
      for (const p of extra) p.end();

      coins.begin();
      coinInner.begin();
      coinMat.emissiveIntensity = 0.35 * theme.glow;
      for (const c of s.coins) {
        // about to vanish: blink
        if (c.expiresAt - s.tick < 180 && Math.floor(time * 8) % 2 === 0) continue;
        const y = 0.35 + Math.sin(time * 4 + c.id) * 0.08;
        const rot = time * 3 + c.id;
        coins.add(c.pos.x, y, c.pos.z, rot);
        coinInner.add(c.pos.x, y, c.pos.z, rot);
      }
      coins.end();
      coinInner.end();

      crates.begin();
      crateMat.emissiveIntensity = 0.35 * theme.glow;
      chests.begin();
      chestShine.begin();
      chestMat.emissiveIntensity = 0.5 * theme.glow;
      goldCrates.begin();
      goldMat.emissiveIntensity = (0.55 + 0.25 * Math.sin(time * 4)) * theme.glow;
      for (const c of s.crates) {
        if (!c.coins) {
          const pool = c.golden ? goldCrates : crates;
          // (one of Santa's still in the air: on its way in a high arc from his hand, tumbling)
          const u = c.thrownAt !== undefined && c.landsAt !== undefined && c.from ? (s.tick - c.thrownAt) / Math.max(1, c.landsAt - c.thrownAt) : 1;
          if (u < 1 && c.from) {
            const k = Math.max(0, u);
            pool.add(c.from.x + (c.pos.x - c.from.x) * k, 1.9 * (1 - k) + 0.5 * k + 3.2 * k * (1 - k), c.from.z + (c.pos.z - c.from.z) * k, time * 9);
            continue;
          }
          pool.add(c.pos.x, 0.5 + Math.sin(time * 3 + c.id) * 0.1, c.pos.z, time * 1.2);
          continue;
        }
        // (a chest floats a little over the floor, bobbing, and turns slowly, so its lock and its gold catch the
        // eye; the more it holds, the bigger it is)
        const size = 0.75 + c.coins / 100;
        const y = 0.36 * size + 0.25 + Math.sin(time * 2.5 + c.id) * 0.06;
        chests.add(c.pos.x, y, c.pos.z, time * 0.8 + c.id, size);
        chestShine.add(c.pos.x, y, c.pos.z, time * 0.8 + c.id, size);
      }
      crates.end();
      goldCrates.end();
      chests.end();
      chestShine.end();
    },
  };
}

/** 16x16 pixel face of the token chest: purple with a gold star (original art). */
function makeCrateTexture(pal: Record<string, string> = { o: '#1b1440', p: '#b07cff', d: '#5a2fa8', y: '#ffc928' }): THREE.CanvasTexture {
  const rows = [
    'oooooooooooooooo',
    'oppppppppppppppo',
    'opddddddddddddpo',
    'opdddddyydddddpo',
    'opdddddyydddddpo',
    'opddddyyyyddddpo',
    'opyyyyyyyyyyyypo',
    'opdyyyyyyyyyydpo',
    'opddyyyyyyyyddpo',
    'opdddyyyyyydddpo',
    'opddyyyyyyyyddpo',
    'opddyyydyyyyddpo',
    'opdyyydddyyyydpo',
    'opddddddddddddpo',
    'oppppppppppppppo',
    'oooooooooooooooo',
  ];
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const ctx = c.getContext('2d')!;
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    ctx.fillStyle = pal[ch];
    ctx.fillRect(x, y, 1, 1);
  }));
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
