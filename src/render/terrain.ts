import * as THREE from 'three';
import { groundAt, type FloorMap } from '../sim/map/tilemap';

/**
 * The height pilot, on screen: a map with a lie of the land (FloorMap.terrain) lifts everything that is drawn onto
 * its ground, in the graphics card. Every material gets the lift in its vertex shader (and so does the shadow pass),
 * so the floor, the walls, the figures, the monsters, the coins and the effects all stand on the hills without any
 * of them knowing (see terrainLift for how a thing is lifted). On a flat map the lift is 0 and nothing changes.
 */

const info = { value: new THREE.Vector4(1, 1, 0, 0) };
const flat = new THREE.DataTexture(new Float32Array([0]), 1, 1, THREE.RedFormat, THREE.FloatType);
flat.needsUpdate = true;
const heights = { value: flat as THREE.DataTexture };
let current: FloorMap | null = null;

/** The map being drawn: its lie of the land goes to the graphics card (a flat map turns the lift off). */
export function setTerrain(m: FloorMap): void {
  current = m;
  if (!m.terrain) {
    info.value.set(1, 1, 0, 0);
    return;
  }
  if (heights.value !== flat) heights.value.dispose();
  const tex = new THREE.DataTexture(m.terrain as Float32Array<ArrayBuffer>, m.w + 1, m.h + 1, THREE.RedFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  heights.value = tex;
  info.value.set(m.w + 1, m.h + 1, 1, 0);
}

/** Draws what `draw` draws without the lift (scenes of their own, such as the weapon in hand). */
export function withoutTerrain(draw: () => void): void {
  const on = info.value.z;
  info.value.z = 0;
  try {
    draw();
  } finally {
    info.value.z = on;
  }
}

/** How high the ground is at (x, z) on the map being drawn: 0 on a flat one. */
export const terrainY = (x: number, z: number): number => (current?.terrain ? groundAt(current, x, z) : 0);

/**
 * Where something built (a build pad and its tower) stands on the land: level, at the highest ground under it
 * (`r` round its middle), on a plinth down to the lowest, as one would build it into a slope. `low` is the
 * lowest ground under it. Both 0 on a flat map.
 */
export function plinthY(x: number, z: number, r = 1): { top: number; low: number } {
  if (!current?.terrain) return { top: 0, low: 0 };
  let top = -Infinity, low = Infinity;
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * Math.PI * 2, k = i === 8 ? 0 : r;
    const h = terrainY(x + Math.cos(a) * k, z + Math.sin(a) * k);
    top = Math.max(top, h);
    low = Math.min(low, h);
  }
  return { top, low };
}

/** A material that is placed on the land by hand (see plinthY): the graphics card leaves it where it is. */
export function onTheLand<M extends THREE.Material>(m: M): M {
  m.userData.noTerrain = true;
  m.customProgramCacheKey = () => 'no-terrain';
  return m;
}

const DECL = /* glsl */ `
uniform highp sampler2D terrainMap;
uniform vec4 terrainInfo;
float terrainAt(vec2 p) {
  if (terrainInfo.z < 0.5) return 0.0;
  vec2 q = clamp(p, vec2(0.0), terrainInfo.xy - 1.0);
  ivec2 last = ivec2(terrainInfo.xy) - 1;
  ivec2 i = min(ivec2(floor(q)), last - 1);
  vec2 f = q - vec2(i);
  float a = texelFetch(terrainMap, i, 0).r;
  float b = texelFetch(terrainMap, i + ivec2(1, 0), 0).r;
  float c = texelFetch(terrainMap, i + ivec2(0, 1), 0).r;
  float d = texelFetch(terrainMap, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// How far a vertex at world position wp goes up, for a thing whose own middle is at origin. A small thing (a figure,
// a monster, a coin, one block of a wall) is lifted as a whole by the ground under its middle, so it stays upright
// and keeps its shape; what reaches below the floor (the foot of a wall) goes down to the ground under it as
// well, so no gap opens on a slope; what lies flat on the floor follows the ground point by point, so nothing
// floats over a hill or sinks into it. What is large and built in one piece (the floor, the decoration) follows the
// ground vertex by vertex.
float terrainLift(vec3 wp, vec3 origin) {
  if (terrainInfo.z < 0.5) return 0.0;
  if (distance(wp.xz, origin.xz) > 2.5) return terrainAt(wp.xz);
  float lift = terrainAt(origin.xz);
  float here = terrainAt(wp.xz);
  // the foot of a wall goes down into the slope, so no gap opens under it
  if (wp.y < -0.05) return min(lift, here) - 0.3;
  // what lies flat on the floor (a nest's ground, a ring, the bottom of a crate, the feet) lies on the ground point
  // by point; higher up the thing is lifted as a whole, so it stays upright and keeps its shape
  return mix(here, lift, smoothstep(0.12, 0.5, wp.y));
}
vec3 terrainOrigin() {
  vec4 o = vec4(0.0, 0.0, 0.0, 1.0);
  #ifdef USE_INSTANCING
    o = instanceMatrix * o;
  #endif
  return (modelMatrix * o).xyz;
}
`;

/** for a shader of one's own: the lie of the land (declare `TERRAIN_GLSL`, call terrainAt, pass `terrainUniforms()`) */
export const TERRAIN_GLSL = DECL;
export const terrainUniforms = (): Record<string, THREE.IUniform> => ({ terrainMap: heights, terrainInfo: info });

const PROJECT = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelMatrix * mvPosition;
mvPosition.y += terrainLift( mvPosition.xyz, terrainOrigin() );
mvPosition = viewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;

const WORLDPOS = /* glsl */ `
#include <worldpos_vertex>
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	worldPosition.y += terrainLift( worldPosition.xyz, terrainOrigin() );
#endif
`;

/** Puts the lift into a shader about to be compiled (a shader without the usual vertex steps is left as it is). */
export function liftOntoTerrain(shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }): void {
  if (!shader.vertexShader.includes('#include <project_vertex>') || !shader.vertexShader.includes('#include <common>')) return;
  shader.uniforms.terrainMap = heights;
  shader.uniforms.terrainInfo = info;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${DECL}`)
    .replace('#include <project_vertex>', PROJECT)
    .replace('#include <worldpos_vertex>', WORLDPOS);
}

let installed = false;
/** Every material from now on lifts its vertices onto the land (materials with a hook of their own call liftOntoTerrain). */
export function installTerrain(): void {
  if (installed) return;
  installed = true;
  THREE.Material.prototype.onBeforeCompile = function (this: THREE.Material, shader) {
    if (!this.userData.noTerrain) liftOntoTerrain(shader);
  };
}
