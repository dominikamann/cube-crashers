import * as THREE from 'three';
import { installTerrain, terrainY, withoutTerrain } from './terrain';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { hasLos, Tile, tileAt, type FloorMap } from '../sim/map/tilemap';
import type { SimEvent, SimState, Vec2 } from '../sim/types';
import { createActors } from './actors';
import { createEntities } from './entities';
import { createFx } from './fx';
import { createPickups } from './pickups';
import { createLockOn } from './lock-on';
import { createMarks } from './marks';
import { blendTheme, THEMES, themeFor } from './theme';
import { MOON } from '../sim/config/floor-moon';
import { createWorld } from './world';
import { createViewModel } from './viewmodel';
import { createCockpit } from './cockpit';
import { EYE_HEIGHT } from '../input/first-person';
import { createHealthBars } from './health-bars';
import { AmbientPass, FinishPass, GlowPass, SmoothScenePass } from './post';
import { attachPerfRenderer } from '../dev/perf-probe';
import { screenPoint } from './project';
import type { LifeSound } from './ambience';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export const GRAPHICS_QUALITIES: GraphicsQuality[] = ['low', 'medium', 'high', 'ultra'];

interface QualityDef {
  pixelRatio: number;
  shadows: number;
  msaa: number;
  bloom: boolean;
  ao: boolean;
  grade: boolean;
  particles: number;
}

export const QUALITY: Record<GraphicsQuality, QualityDef> = {
  low: { pixelRatio: 1, shadows: 0, msaa: 0, bloom: false, ao: false, grade: false, particles: 0.5 },
  medium: { pixelRatio: 1.5, shadows: 1024, msaa: 4, bloom: true, ao: false, grade: true, particles: 1 },
  high: { pixelRatio: 2, shadows: 2048, msaa: 4, bloom: true, ao: false, grade: true, particles: 1 },
  ultra: { pixelRatio: 3, shadows: 4096, msaa: 4, bloom: true, ao: true, grade: true, particles: 1 },
};

export interface GameRenderer {
  /** `alpha` is the fraction of a sim tick since the last step (positions are not interpolated yet). */
  render(s: SimState, alpha: number, events: SimEvent[], frameDt: number): void;
  /** whether `s` is on a floor that is not built yet: the next render or prepare builds it */
  needsBuild(s: SimState): boolean;
  /**
   * Builds the floor of `s` before it is first drawn, and has the graphics card compile what it needs to draw it
   * without holding up the page: a loading screen keeps moving meanwhile. Done when the promise is.
   */
  prepare(s: SimState): Promise<void>;
  /** whose eyes we look through (the camera follows this player) */
  setLocalPlayer(id: number): void;
  /** split screen: one view per player id, side by side (one id = full screen) */
  setViews(ids: number[]): void;
  /** zoomed out for a wider view (per view) */
  setZoomedOut(view: number, out: boolean): void;
  /** the camera slides toward where the player aims (controllers: from the aim point in the world) */
  setLookAhead(view: number, on: boolean): void;
  /** first person, view `view`: the camera is out in front of the figure to show its dance (no crosshair then) */
  steppedOut(view: number): boolean;
  /**
   * Mouse players: the camera leans by where the pointer is on screen (-1..1 from the centre of the view).
   * Taken from the screen, not the world, so moving the camera never moves the point under the pointer.
   */
  setMouseLook(view: number, offset: { x: number; y: number } | null): void;
  /** dev: the camera circles this spot at eye level instead of following the player (to look at a figure); null ends it */
  setShowroom(at: { x: number; z: number; height: number; radius: number; angle?: number; look?: number } | null): void;
  /** first person for view `view`, looking along `yaw` tilted by `pitch` (see input/first-person); null = the view from above */
  setFirstPerson(view: number, look: { yaw: number; pitch: number } | null): void;
  setQuality(q: GraphicsQuality): void;
  setDamageNumbers(on: boolean): void;
  /** the sounds the world's life made since the last call (birds, cats, the crowd), and where (see ambience.ts) */
  takeLifeSounds(): LifeSound[];
  /** Where a ground point appears on screen in view `view`, in CSS pixels of the canvas. */
  /** a point on screen (client pixels); `y` is the height above the ground; `behind` = behind the camera */
  project(x: number, z: number, view?: number, y?: number): { x: number; y: number; behind: boolean };
  /** The point on the ground under a screen position, or null if the ray misses the ground. */
  groundPoint(clientX: number, clientY: number): Vec2 | null;
  dispose(): void;
}

const LOOK_BLEND_SECONDS = 1.5;
/** how long the loading screen waits at most for a floor's shaders to compile */
const COMPILE_WAIT_MS = 5000;
/** share of the aim distance the camera moves ahead, and the most it moves (tiles) */
const LOOK_AHEAD = 0.45;
const LOOK_AHEAD_MAX = 3;
/** camera distance when zoomed out */
const ZOOM_OUT = 1.5;
/** first person: a wider lens (the eye height comes from the input side, so the crosshair meets the aim point) */
const FP_FOV = 72;
/** first person, gone down (out of the fight, waiting for a revive or a respawn): how far the view ends up tilted
 *  toward the sky (radians above level), and how far it rolls over to one side */
const DOWN_PITCH = 1.2;
const DOWN_ROLL = 0.3;

/** A big sphere around the camera with a gradient from horizon to zenith. */
function makeSky(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      // (in space, on the Moon: 1 draws the stars, the Milky Way and the Earth over the gradient)
      space: { value: 0 },
      earthDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() },
      sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, earthDir, sunDir;
      uniform float space;
      varying vec3 vDir;
      float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float noise3(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { return 0.5 * noise3(p) + 0.25 * noise3(p * 2.03) + 0.125 * noise3(p * 4.01) + 0.0625 * noise3(p * 8.07); }
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(horizon, top, smoothstep(-0.05, 0.6, d.y));
        // (in space the dark goes on below the horizon: only the last glow of the horizon's colour at its edge)
        col = mix(col, top, space * (1.0 - smoothstep(-0.3, -0.02, d.y)));
        if (space > 0.0) {
          // the stars: a point in some of the cells round the sky, of different brightness and a little colour
          vec3 p = d * 220.0;
          vec3 c = floor(p);
          float h = hash3(c);
          float star = step(0.986, h) * (1.0 - smoothstep(0.0, 0.42, length(fract(p) - 0.5))) * (0.35 + 0.65 * hash3(c + 7.0));
          vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), hash3(c + 3.0));
          // the Milky Way: a faint band of haze and many more small stars along a great circle
          float bd = dot(d, normalize(vec3(0.35, 0.55, 0.76))) * 4.2;
          float band = exp(-bd * bd);
          float haze = band * (0.55 * fbm(d * 7.0) + 0.25);
          vec3 p2 = d * 520.0;
          float dust = step(0.993 - 0.03 * band, hash3(floor(p2))) * (1.0 - smoothstep(0.0, 0.5, length(fract(p2) - 0.5))) * 0.5;
          // (all round, below the horizon too: past the edge of the land one looks out into space)
          col += space * ((star * tint + dust) + haze * vec3(0.16, 0.15, 0.22));
          // the Earth: a big blue ball, lit from the sun's side, its night side dark, with a thin glow of air round it
          vec3 e = normalize(earthDir);
          float r = 0.085;
          float a = acos(clamp(dot(d, e), -1.0, 1.0));
          vec3 ex = normalize(cross(vec3(0.0, 1.0, 0.0), e)), ey = cross(e, ex);
          vec2 q = vec2(dot(d, ex), dot(d, ey)) / r;
          float q2 = dot(q, q);
          if (q2 < 1.0 && dot(d, e) > 0.0) {
            vec3 n = normalize(ex * q.x + ey * q.y + e * -sqrt(1.0 - q2));
            // (turned so the land is not the same as the sky's grid; the poles are white)
            vec3 g = vec3(n.x * 0.8 + n.z * 0.6, n.y, n.z * 0.8 - n.x * 0.6) * 2.2;
            float land = smoothstep(0.52, 0.58, fbm(g + vec3(3.1, 1.7, 0.4)));
            vec3 ground = mix(vec3(0.07, 0.24, 0.62), mix(vec3(0.2, 0.46, 0.18), vec3(0.62, 0.52, 0.32), smoothstep(0.5, 0.75, fbm(g * 2.3))), land);
            ground = mix(ground, vec3(0.95), smoothstep(0.78, 0.9, abs(n.y)));
            float cloud = smoothstep(0.5, 0.72, fbm(g * 1.7 + vec3(9.0, 0.0, 4.0)));
            ground = mix(ground, vec3(1.0), cloud * 0.85);
            float lit = smoothstep(-0.08, 0.25, dot(n, normalize(sunDir)));
            vec3 earth = ground * (0.03 + 1.15 * lit) + vec3(0.25, 0.45, 1.0) * pow(1.0 - abs(dot(n, -e)), 3.0) * 0.6 * lit;
            col = mix(col, earth, space * (1.0 - smoothstep(0.96, 1.0, q2)));
          }
          col += space * vec3(0.3, 0.5, 1.0) * 0.35 * exp(-max(0.0, a - r) * 90.0) * smoothstep(r * 0.9, r * 1.02, a);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), material);
  mesh.renderOrder = -1;
  return { mesh, material };
}

export function createRenderer(canvas: HTMLCanvasElement, map: FloorMap): GameRenderer {
  installTerrain();
  /** first person: where the muzzle of the weapon in hand is in the world, per player (see fx.setMuzzles) */
  const fpMuzzle = new Map<number, THREE.Vector3>();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // the shadows are drawn when a frame asks for them (see render), not again with every drawing of the scene
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(THEMES.day.background, THEMES.day.fogNear, THEMES.day.fogFar);
  const sky = makeSky();
  scene.add(sky.mesh);
  if (import.meta.env.DEV) attachPerfRenderer(renderer, scene);

  const hemi = new THREE.HemisphereLight(THEMES.day.hemiSky, THEMES.day.hemiGround, THEMES.day.hemiIntensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(THEMES.day.sunColor, THEMES.day.sunIntensity);
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 24, bottom: -24, near: 1, far: 70 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  // cool fill from the other side keeps the shadow sides of the voxels from going flat
  const fill = new THREE.DirectionalLight(THEMES.day.fillColor, THEMES.day.fillIntensity);
  scene.add(fill, fill.target);

  let quality: GraphicsQuality = 'high';
  interface View {
    id: number;
    camera: THREE.PerspectiveCamera;
    composer: EffectComposer | null;
    bloom: GlowPass | null;
    /** the ambient occlusion pass, where the quality has one */
    ao: AmbientPass | null;
    camPos: THREE.Vector3;
    camLook: THREE.Vector3;
    /** 1 = normal, higher = further away */
    zoom: number;
    wantZoom: number;
    lookAhead: boolean;
    mouseLook: { x: number; y: number } | null;
    /** first person: where the eyes look, or null for the view from above */
    fp: { yaw: number; pitch: number } | null;
    /** first person, knocked over: how far the view has rolled over (radians), tipped up, and dropped to the floor (0..1) */
    roll: number;
    kick: number;
    low: number;
    /** whose fall `roll`, `kick` and `low` show: another player's eyes (the kill cam, a teammate watched) take theirs at once */
    fallOf: number;
    /** first person in a vehicle: the one whose cockpit is drawn round this view, or null */
    riding: number | null;
    /** first person, dancing: how far the camera has stepped out behind the figure to show the dance (0..1) */
    out: number;
    /** and how far out it is, in tiles (less where a wall is close) */
    far: number;
  }
  const makeView = (id: number, at: { x: number; z: number }): View => ({
    id,
    camera: new THREE.PerspectiveCamera(45, 1, 0.1, 220),
    composer: null,
    bloom: null,
    ao: null,
    camPos: new THREE.Vector3(at.x, 15, at.z + 11),
    camLook: new THREE.Vector3(at.x, 0, at.z - 2),
    zoom: 1,
    wantZoom: 1,
    lookAhead: false,
    mouseLook: null,
    fp: null,
    riding: null,
    roll: 0,
    kick: 0,
    low: 0,
    fallOf: id,
    out: 0,
    far: 3.4,
  });
  let views: View[] = [makeView(0, map.spawn)];

  /** frees a composer with all its passes (EffectComposer.dispose alone keeps the bloom and AO targets) */
  function disposeComposer(c: EffectComposer | null) {
    if (!c) return;
    for (const pass of c.passes) (pass as { dispose?: () => void }).dispose?.();
    c.dispose();
  }

  function buildComposer() {
    const q = QUALITY[quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
    const shadowsToggled = renderer.shadowMap.enabled !== q.shadows > 0;
    renderer.shadowMap.enabled = q.shadows > 0;
    sun.castShadow = q.shadows > 0;
    if (q.shadows > 0 && sun.shadow.mapSize.x !== q.shadows) {
      sun.shadow.mapSize.set(q.shadows, q.shadows);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    // shadows of every mesh need a material update after switching shadows on or off (and only then:
    // it recompiles every shader)
    if (shadowsToggled) {
      scene.traverse(o => {
        const m = (o as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach(x => (x.needsUpdate = true));
      });
    }
    for (const v of views) {
      // only the scene itself is drawn with multisampling, and the passes after it read its picture where it is
      // (see post.ts); without multisampling (low) the scene goes straight into the composer's buffer, which
      // then needs the depth
      const smooth = q.msaa > 0 ? new SmoothScenePass(scene, v.camera, q.msaa) : null;
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: !smooth });
      disposeComposer(v.composer);
      const composer = new EffectComposer(renderer, target);
      composer.addPass(smooth ?? new RenderPass(scene, v.camera));
      // (the first pass after the scene takes the picture from it; one that writes a new picture hands it on
      // in the composer's buffer)
      let from = smooth;
      v.ao = null;
      if (q.ao) {
        const ao = (v.ao = new AmbientPass(scene, v.camera, 1, 1));
        ao.source = from;
        from = null;
        ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1.2 });
        composer.addPass(ao);
      }
      v.bloom = q.bloom ? new GlowPass(new THREE.Vector2(256, 256), THEMES.day.bloomStrength, THEMES.day.bloomRadius, THEMES.day.bloomThreshold) : null;
      if (v.bloom) {
        v.bloom.source = from;
        composer.addPass(v.bloom);
      }
      // tone mapping, and in the same pass the glow added and, where the setting has it, the grade
      const finish = v.bloom || q.grade || from ? new FinishPass(v.bloom, q.grade) : new OutputPass();
      if (finish instanceof FinishPass) finish.source = from;
      composer.addPass(finish);
      v.composer = composer;
    }
    resize();
  }

  let world = createWorld(scene, map);
  let mapId = map.id;
  const overlay = new THREE.Scene();
  const entities = createEntities(scene, overlay);
  const actors = createActors(scene, map);
  const viewModel = createViewModel();
  const cockpit = createCockpit();
  const healthBars = createHealthBars(scene);
  const fx = createFx(scene);
  const pickups = createPickups(scene);
  const lockOn = createLockOn(scene);
  const marks = createMarks(scene);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0 || h === 0 || views.some(v => !v.composer)) return;
    renderer.setSize(w, h, false);
    const vw = Math.floor(w / views.length);
    for (const v of views) {
      v.composer!.setSize(vw, h);
      v.camera.aspect = vw / h;
      v.camera.updateProjectionMatrix();
    }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  buildComposer();

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPoint = new THREE.Vector3();

  let night = 0;
  let time = 0;
  let showroom: { x: number; z: number; height: number; radius: number; angle?: number; look?: number } | null = null;
  const discoTint = new THREE.Color();
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();

  /** a new floor: rebuild the static world and jump the camera to the new spawn */
  function build(s: SimState) {
    // (taken as built even if building fails: else every frame would start it again, the loading screen flashing)
    mapId = s.map.id;
    world.dispose();
    world = createWorld(scene, s.map);
    world.setDetail(quality === 'low');
    actors.setMap(s.map);
    for (const v of views) {
      v.camPos.set(s.map.spawn.x, 15, s.map.spawn.z + 11);
      v.camLook.set(s.map.spawn.x, 0, s.map.spawn.z - 2);
    }
  }

  return {
    needsBuild: s => s.map.id !== mapId,
    async prepare(s) {
      if (s.map.id !== mapId) build(s);
      // (where the browser compiles in the background, the first frame of the floor does not stall on its shaders;
      // where it cannot, this compiles them now, behind the loading screen, instead of in the first frame)
      // (but never longer than a few seconds: on a lost graphics context the compile never reports done, and the
      // loading screen would stay for good; then the first frames compile what is left, as they did before)
      await Promise.race([
        renderer.compileAsync(scene, views[0].camera).catch(() => {}),
        new Promise<void>(done => {
          setTimeout(done, COMPILE_WAIT_MS);
          canvas.addEventListener('webglcontextlost', () => done(), { once: true });
        }),
      ]);
    },
    render(s, _alpha, events, frameDt) {
      time += frameDt;
      const wantNight = s.look === 'night' ? 1 : 0;
      const step = frameDt / LOOK_BLEND_SECONDS;
      night = wantNight > night ? Math.min(1, night + step) : Math.max(0, night - step);
      if (s.map.id !== mapId) build(s);
      const palette = themeFor(s.theme);
      const theme = blendTheme(palette.day, palette.night, night);

      sky.material.uniforms.top.value.setHex(theme.skyTop);
      sky.material.uniforms.horizon.value.setHex(theme.background);
      // (in space: the stars and the Earth where the Moon has it, lit by the sun from where the sun light comes)
      const inSpace = s.theme === 'moon';
      sky.material.uniforms.space.value = inSpace ? 1 : 0;
      if (inSpace) {
        const { yaw, elevation } = MOON.earth;
        sky.material.uniforms.earthDir.value.set(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), -Math.cos(yaw) * Math.cos(elevation));
        sky.material.uniforms.sunDir.value.copy(sun.position).sub(sun.target.position).normalize();
      }
      const fog = scene.fog as THREE.Fog;
      fog.color.setHex(theme.background);
      fog.near = theme.fogNear;
      fog.far = theme.fogFar;
      hemi.color.setHex(theme.hemiSky);
      hemi.groundColor.setHex(theme.hemiGround);
      hemi.intensity = theme.hemiIntensity;
      sun.color.setHex(theme.sunColor);
      sun.intensity = theme.sunIntensity;
      fill.color.setHex(theme.fillColor);
      fill.intensity = theme.fillIntensity;
      for (const v of views) {
        if (!v.bloom) continue;
        // in first person glowing things come close to the lens: much less bloom, or they turn into floodlights
        v.bloom.strength = theme.bloomStrength * (v.fp ? 0.35 : 1);
        v.bloom.radius = theme.bloomRadius;
        v.bloom.threshold = theme.bloomThreshold;
      }

      cockpit.setTheme(theme);
      world.update(s, theme, time, events);
      entities.update(s, theme, time, events, frameDt);
      actors.update(s, events, theme, time, frameDt, views.map(v => v.id));
      pickups.update(s, theme, time);
      fx.setEyes(views.filter(v => v.fp !== null).map(v => v.id));
      fx.setViewers(views.map(v => v.id));
      // where shots come out: in first person the muzzle of the weapon in hand (from the frame before), else
      // the weapon in the figure's hand, a little ahead of it along the aim
      fx.setMuzzles(id => {
        const fp = views.find(v => v.id === id && v.fp !== null && v.out < 0.3);
        if (fp) return fpMuzzle.get(id) ?? null;
        const hand = actors.handOf(id);
        const p = s.players.find(x => x.id === id);
        if (!hand || !p) return null;
        return hand.add(new THREE.Vector3(p.aim.x * 0.85, 0.05, p.aim.z * 0.85));
      });
      fx.update(s, events, theme, frameDt, time);
      lockOn.update(s, views.map(v => v.id), time, frameDt);
      marks.update(s, time);
      healthBars.update(s);
      // a Disco Ball near one of the players on this screen colours the light of the scene, on its beat
      const glow = fx.discoLight();
      if (glow.k > 0) {
        let near = 0;
        for (const p of s.players) if (views.some(v => v.id === p.id)) near = Math.max(near, 1 - Math.hypot(p.pos.x - glow.x, p.pos.z - glow.z) / 18);
        hemi.color.lerp(discoTint.setHex(glow.color), 0.3 * glow.k * near);
        hemi.intensity *= 1 + 0.12 * glow.k * near;
      }

      const shake = fx.shake();
      const w = canvas.clientWidth, h = canvas.clientHeight;
      const vw = Math.floor(w / views.length);
      const k = 1 - Math.exp(-frameDt * 5);
      views.forEach((v, i) => {
        if (showroom) {
          // a slow turn round the figure, with a look from a little above
          const a = showroom.angle ?? time * 0.45;
          // (or, with `look`, a close look at that height: his face, his hammer)
          const look = showroom.look;
          v.camera.position.set(showroom.x + Math.sin(a) * showroom.radius, look === undefined ? showroom.height * 1.05 : look + showroom.radius * 0.2, showroom.z + Math.cos(a) * showroom.radius);
          v.camera.lookAt(showroom.x, look ?? showroom.height * 0.62, showroom.z);
          return;
        }
        const p = actors.playerPos(i);
        // in a boss fight the camera leans toward the boss so both stay in the picture
        let ox = 0, oz = 0;
        // (not toward a wild boss: the fight is not about it, and in versus the rivals matter more)
        const boss = s.boss && !s.boss.wild ? (s.boss.enemyId !== null ? s.enemies.find(e => e.id === s.boss!.enemyId)?.pos : s.enemies.find(e => e.id === s.boss!.worms[0]?.[0])?.pos) ?? s.boss.lastPos : null;
        if (boss) {
          const dx = boss.x - p.x, dz = boss.z - p.z;
          const d = Math.hypot(dx, dz);
          const lean = Math.min(d * 0.3, 3.5);
          if (d > 0.01) {
            ox = (dx / d) * lean;
            oz = (dz / d) * lean;
          }
        }
        // look-ahead: the camera slides toward where the player aims (right stick or mouse)
        const me = s.players.find(pl => pl.id === v.id);
        if (me && me.downUntil === null && v.lookAhead) {
          const ax = me.aimPoint.x - me.pos.x, az = me.aimPoint.z - me.pos.z;
          const ad = Math.hypot(ax, az);
          const ahead = Math.min(ad * LOOK_AHEAD, LOOK_AHEAD_MAX);
          if (ad > 0.01) {
            ox += (ax / ad) * ahead;
            oz += (az / ad) * ahead;
          }
        }
        v.zoom += (v.wantZoom - v.zoom) * k;
        if (v.mouseLook) {
          ox += v.mouseLook.x * LOOK_AHEAD_MAX;
          oz += v.mouseLook.y * LOOK_AHEAD_MAX;
        }
        // first person in a vehicle: its cockpit goes a frame further; a boost widens the lens
        const ride = cockpit.update(s, v.id, showroom ? null : v.fp, events, time, frameDt);
        v.riding = ride.shown ? ride.vehicleId : null;
        const fov = v.fp === null ? 45 : FP_FOV + ride.fov;
        // (seen from above, the camera is not out for a dance: the next first person starts in the eyes)
        if (v.fp === null) v.out = 0;
        if (v.camera.fov !== fov) {
          v.camera.fov = fov;
          v.camera.updateProjectionMatrix();
        }
        if (v.fp !== null) {
          // first person: the eyes sit in the head, looking along the view, no lag
          const model = actors.playerModel(v.id);
          // (a vehicle that flies off a ramp takes the eyes up with it)
          // (the height pilot: on a hill the eyes are as much higher as the ground under them)
          let eyeY = (model?.position.y ?? 0) + EYE_HEIGHT + ride.lift + terrainY(p.x, p.z);
          const c = Math.cos(v.fp.pitch);
          const fx = -Math.sin(v.fp.yaw) * c, fz = -Math.cos(v.fp.yaw) * c;
          // knocked over (the Rhino, a vehicle): the view rolls over and tips up as the body is thrown, lies on its
          // side on the floor while they are down there, and comes up again as they get up
          // gone down (knocked out, or waiting for a teammate's help): the view falls over backwards, the eyes
          // just above the floor, rolled a little, looking up at the sky, and stays so until they are up again,
          // then comes back up to where they look
          const down = !!me && me.downUntil !== null;
          const f = down ? undefined : me?.flung;
          const thrown = !!f && f.left > 0, lying = !!f && !thrown && f.lie > 0;
          const side = f ? Math.sign(f.dir.x * fz - f.dir.z * fx) || 1 : v.id % 2 === 0 ? 1 : -1;
          // (another player's eyes take their pose at once)
          const ease = v.fallOf !== v.id ? 1 : 1 - Math.exp(-frameDt * (f ? 9 : down ? 6 : 5));
          // (another player's eyes, the kill cam: in their eyes at once, not out for a dance)
          if (v.fallOf !== v.id) v.out = 0;
          v.fallOf = v.id;
          v.roll += ((down ? DOWN_ROLL : thrown ? 0.7 : lying ? 1.1 : 0) * side - v.roll) * ease;
          // (down, the tilt makes up the rest to the sky from wherever they looked: the view stays up there)
          v.kick += ((down ? DOWN_PITCH - v.fp.pitch : thrown ? 0.45 : lying ? 0.15 : 0) - v.kick) * ease;
          v.low += ((down ? 1 : thrown ? 0.3 : lying ? 1 : 0) - v.low) * ease;
          eyeY -= (EYE_HEIGHT - 0.35) * v.low;
          v.camPos.set(p.x, eyeY, p.z);
          v.camLook.set(p.x + fx * 10, eyeY + Math.sin(v.fp.pitch) * 10, p.z + fz * 10);
          // dancing: the camera steps out in front of the figure, a little above it, and looks back at the dance
          // (as other games do with their emotes), and back into the eyes when the dance is over
          const dancing = !down && !thrown && v.riding === null && actors.isDancing(v.id);
          v.out += ((dancing ? 1 : 0) - v.out) * (1 - Math.exp(-frameDt * (dancing ? 4 : 7)));
          if (v.out < 0.002) v.out = 0;
          if (v.out > 0) {
            const k = v.out * v.out * (3 - 2 * v.out);
            const gx = -Math.sin(v.fp.yaw), gz = -Math.cos(v.fp.yaw);
            const ground = (model?.position.y ?? 0) + terrainY(p.x, p.z);
            // (not into a wall or through it: as far out as there is room, a little short of the wall; eased, so turning
            // by a corner does not make it jump)
            let far = 3.4;
            const at = (d: number) => ({ x: p.x + gx * d, z: p.z + gz * d });
            const wall = (d: number) => tileAt(s.map, at(d).x, at(d).z) === Tile.Wall;
            while (far > 0 && (wall(far) || wall(far + 0.4) || !hasLos(s.map, p, at(far)))) far -= 0.2;
            v.far += (Math.max(0, far) - v.far) * (1 - Math.exp(-frameDt * 8));
            const cx = p.x + gx * v.far * k, cz = p.z + gz * v.far * k;
            // (and over the ground there, on a hill too, by as much as it is out)
            v.camPos.set(cx, eyeY + Math.max(0.9, terrainY(cx, cz) + 0.6 - eyeY) * k, cz);
            v.camLook.lerp(wantLook.set(p.x, ground + 1, p.z), k);
          }
          // (a shake moves the eyes a little, up and down and sideways, but does not swing the view: what they
          // look at moves with them)
          v.camera.position.copy(v.camPos).addScaledVector(shake, 0.2);
          v.camera.lookAt(wantLook.copy(v.camLook).addScaledVector(shake, 0.2));
          // (tipped up first, then rolled round the line of sight: lying on the back, the head to one side)
          if (v.roll !== 0 || v.kick !== 0) {
            v.camera.rotateX(v.kick);
            v.camera.rotateZ(v.roll);
          }
          return;
        }
        wantPos.set(p.x + ox, 15 * v.zoom, p.z + oz + 11 * v.zoom);
        wantLook.set(p.x + ox, terrainY(p.x, p.z), p.z + oz - 2);
        wantPos.y += terrainY(p.x, p.z);
        v.camPos.lerp(wantPos, k);
        v.camLook.lerp(wantLook, k);
        v.camera.position.copy(v.camPos).add(shake);
        v.camera.lookAt(v.camLook);
      });
      // one sun for all views: centred between them, with a shadow area wide enough for both
      const mid = views.reduce((acc, v) => acc.add(v.camLook), new THREE.Vector3()).multiplyScalar(1 / views.length);
      const spread = views.length > 1 ? views[0].camLook.distanceTo(views[1].camLook) / 2 : 0;
      const sc = sun.shadow.camera;
      if (sc.right !== 20 + spread) {
        Object.assign(sc, { left: -20 - spread, right: 20 + spread, top: 24 + spread, bottom: -24 - spread });
        sc.updateProjectionMatrix();
      }
      // (the height pilot: over the hills as high above the land as over a flat floor, so the light falls the same)
      const land = terrainY(mid.x, mid.z);
      sun.position.set(mid.x + 9, 22 + land, mid.z + 8);
      sun.target.position.copy(mid);
      fill.position.set(mid.x - 10, 12 + land, mid.z - 6);
      fill.target.position.copy(mid);

      // the sun is the same for every view, so its shadows are drawn once per frame; again for a view only if
      // it or the one before it hides something that casts one (a first-person player's own figure)
      let hidBefore = false;
      views.forEach((v, i) => {
        if (views.length > 1) {
          renderer.setViewport(i * vw, 0, vw, h);
          renderer.setScissor(i * vw, 0, vw, h);
          renderer.setScissorTest(true);
        }
        sky.mesh.position.copy(v.camera.position);
        healthBars.face(v.camera, views.map(x => x.id));
        // first person: you do not see the inside of your own head
        // (nor the ground crosshair: the screen has one in the middle)
        // (a lobbed weapon keeps it, as the spot where the throw will land)
        const me = s.players.find(pl => pl.id === v.id);
        const lob = me ? ['hotdogSlinger', 'bomb', 'bananaMine'].includes(me.weapons[me.selected]?.kind ?? '') && !me.rareSelected : false;
        // (nor the vehicle you sit in: its cockpit is drawn round the view instead)
        const hidden = v.fp !== null ? [v.out > 0.3 ? undefined : actors.playerModel(v.id), lob ? undefined : actors.reticle(i), v.riding !== null ? actors.vehicleModel(v.riding) : undefined].filter((o): o is THREE.Object3D => !!o) : [];
        const shown = hidden.map(o => o.visible);
        for (const o of hidden) o.visible = false;
        if (i === 0 || hidden.length > 0 || hidBefore) renderer.shadowMap.needsUpdate = true;
        // (no ambient occlusion in first person: looking along a wall from close by it draws dark seams and pale
        // halos on the plaster that are not there; it is made for the view from above)
        if (v.ao) v.ao.blendIntensity = v.fp === null ? 1 : 0;
        hidBefore = hidden.length > 0;
        v.composer!.render();
        hidden.forEach((o, k) => (o.visible = shown[k]));
        // damage numbers and other screen text go on top, untouched by bloom and ambient occlusion
        renderer.autoClear = false;
        renderer.render(overlay, v.camera);
        // first person: the weapon in your hand on top of everything, or the cockpit of what you drive
        if (v.fp !== null) {
          viewModel.update(s, v.id, time, frameDt);
          // (where the muzzle of the weapon in hand is, in the world: a little way out along the line of sight
          // through its spot on the screen, without the land under it, as the shots are drawn)
          const ndc = viewModel.muzzleOnScreen();
          // (out to watch the dance: the shots come from the figure's hand, as seen from above)
          if (ndc && v.out < 0.3) {
            const at = ndc.clone().setZ(0.5).unproject(v.camera).sub(v.camera.position).normalize().multiplyScalar(1.3).add(v.camera.position);
            at.y -= terrainY(at.x, at.z);
            fpMuzzle.set(v.id, at);
          } else fpMuzzle.delete(v.id);
          // (the weapon in hand and the cockpit are drawn in scenes of their own, round the eyes: no land under them)
          withoutTerrain(() => {
            // (not while the camera is out to watch one's own dance: the figure holds its weapon itself then)
            if (v.out < 0.3) viewModel.render(renderer, v.camera.aspect);
            if (v.riding !== null) cockpit.render(renderer, v.id, v.camera.fov, v.camera.aspect);
          });
        }
        renderer.autoClear = true;
      });
      if (views.length > 1) {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, w, h);
      }
    },
    setLocalPlayer(id) {
      if (views.length === 1) views[0].id = id;
    },
    setShowroom(at) {
      showroom = at;
    },
    setMouseLook(view, offset) {
      if (views[view]) views[view].mouseLook = offset;
    },
    setFirstPerson(view, look) {
      if (views[view]) views[view].fp = look;
    },
    steppedOut(view) {
      return (views[view]?.out ?? 0) > 0.3;
    },
    setLookAhead(view, on) {
      if (views[view]) views[view].lookAhead = on;
    },
    setZoomedOut(view, out) {
      if (views[view]) views[view].wantZoom = out ? ZOOM_OUT : 1;
    },
    setViews(ids) {
      if (ids.length === views.length && ids.every((id, i) => views[i].id === id)) return;
      // only whose eyes changed: keep the composers
      if (ids.length === views.length) {
        ids.forEach((id, i) => (views[i].id = id));
        return;
      }
      const at = views[0].camLook;
      for (const v of views.slice(ids.length)) disposeComposer(v.composer);
      views = ids.map((id, i) => views[i] ? Object.assign(views[i], { id }) : makeView(id, { x: at.x, z: at.z + 2 }));
      buildComposer();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      world.setDetail(q === 'low');
      fx.setParticleScale(QUALITY[q].particles);
      entities.setParticleScale(QUALITY[q].particles);
      buildComposer();
    },
    takeLifeSounds() {
      return world.takeSounds();
    },
    setDamageNumbers(on) {
      entities.setDamageNumbers(on);
    },
    project(x, z, view = 0, y = 0.5) {
      const rect = canvas.getBoundingClientRect();
      const vw = rect.width / views.length;
      return screenPoint(views[view].camera, x, y, z, { left: rect.left + view * vw, top: rect.top, width: vw, height: rect.height });
    },
    groundPoint(clientX, clientY) {
      // the mouse belongs to the first view (player 1 on the left)
      const rect = canvas.getBoundingClientRect();
      const vw = rect.width / views.length;
      ndc.set(((clientX - rect.left) / vw) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, views[0].camera);
      // (the height pilot: on hills the pointer meets the ground where it lies, found in a few steps)
      ground.constant = 0;
      let hit = raycaster.ray.intersectPlane(ground, hitPoint);
      for (let i = 0; i < 4 && hit; i++) {
        ground.constant = -terrainY(hit.x, hit.z);
        hit = raycaster.ray.intersectPlane(ground, hitPoint);
      }
      ground.constant = 0;
      return hit ? { x: hit.x, z: hit.z } : null;
    },
    dispose() {
      observer.disconnect();
      renderer.dispose();
    },
  };
}
