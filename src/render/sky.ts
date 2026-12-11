import * as THREE from 'three';
import { MOON } from '../sim/config/floor-moon';
import type { ThemeId } from '../sim/types';

/**
 * The sky round each world, all drawn in one shader on a big ball round the camera: the gradient of the theme,
 * and what belongs to the world: clouds that drift, the sun, the stars and a moon at night, a line of hills, dunes,
 * treetops or a city on the horizon (its windows lit at night), the city far below the roofs of the Rooftop and the
 * Sky Helipad, the rippling surface over the Sunken Arcade, and the Moon's space with the Earth in it.
 */
export interface SkyStyle {
  /** how much of the sky the clouds cover (0: none) and their colour by day and by night */
  clouds: number;
  cloudDay: number;
  cloudNight: number;
  /** how bright the sun's disc is (0: none, e.g. under a roof of cloud or in a hall) */
  sun: number;
  /** stars by day (a dark sky), and by night */
  stars: number;
  nightStars: number;
  /** a moon over the world at night (`always`: a world where it is always night has it up all the time) */
  moon: boolean | 'always';
  /** the Milky Way across the night sky: how clear it is at night (less over a city's lights), and by day */
  milky: number;
  milkyDay: number;
  /** what stands on the horizon all round, how high it reaches (radians) and its colour by day and by night */
  horizon: 'none' | 'city' | 'mountains' | 'dunes' | 'canopy' | 'candy';
  horizonHigh: number;
  horizonDay: number;
  horizonNight: number;
  /** a city's lit windows: their colour, and how brightly they shine by day and by night */
  windows: number;
  windowsDay: number;
  windowsNight: number;
  /** what lies past the edge of the map: the ground round it, space (the Moon) or a city far below (high up) */
  below: 'ground' | 'space' | 'city';
  /** under the sea: the colour of the light on the rippling surface overhead (0: none) */
  surface: number;
}

const NONE: SkyStyle = {
  clouds: 0, cloudDay: 0xffffff, cloudNight: 0x30304a, sun: 0, stars: 0, nightStars: 0, moon: false, milky: 0, milkyDay: 0,
  horizon: 'none', horizonHigh: 0, horizonDay: 0, horizonNight: 0, windows: 0, windowsDay: 0, windowsNight: 0, below: 'ground', surface: 0,
};
/** an open sky over the land: some clouds, the sun, stars and the moon at night */
const OPEN: SkyStyle = { ...NONE, clouds: 0.42, cloudDay: 0xffffff, cloudNight: 0x2a2c48, sun: 1, nightStars: 1, moon: true, milky: 1 };
/** a city at night all round */
const CITY_NIGHT: SkyStyle = {
  ...NONE, clouds: 0.25, cloudDay: 0x3a2a5a, cloudNight: 0x3a2a5a, stars: 0.75, nightStars: 0.75, moon: 'always', milky: 0.6, milkyDay: 0.6,
  horizon: 'city', horizonHigh: 0.14, horizonDay: 0x0c0a22, horizonNight: 0x0c0a22, windows: 0xffd27a, windowsDay: 0.85, windowsNight: 0.85,
};

export const SKY_STYLES: Record<ThemeId, SkyStyle> = {
  // a town on the horizon beyond the plaza, its windows lit when night falls
  plaza: { ...OPEN, horizon: 'city', horizonHigh: 0.05, horizonDay: 0x8aa6c4, horizonNight: 0x1a1c3a, windows: 0xffd890, windowsDay: 0, windowsNight: 0.7 },
  // pink candyfloss clouds over pastel hills
  candy: { ...OPEN, clouds: 0.5, cloudDay: 0xfff0f8, cloudNight: 0x4a2a5a, horizon: 'candy', horizonHigh: 0.07, horizonDay: 0xf3a6cc, horizonNight: 0x3a2050 },
  neon: CITY_NIGHT,
  // a desert all round under a fierce sun, a few wisps of cloud
  arena: { ...OPEN, clouds: 0.14, cloudDay: 0xfff4e0, horizon: 'dunes', horizonHigh: 0.05, horizonDay: 0xe2b27a, horizonNight: 0x2a2440 },
  // up on a roof at sunset: towers all round, the streets far below
  rooftop: { ...OPEN, clouds: 0.32, cloudDay: 0xffc8a0, cloudNight: 0x3a2a50, horizon: 'city', horizonHigh: 0.1, horizonDay: 0x3a2f5c, horizonNight: 0x0e0c24, windows: 0xffd27a, windowsDay: 0.25, windowsNight: 0.85, below: 'city' },
  // high over the city on a clear day
  helipad: { ...OPEN, clouds: 0.28, horizon: 'city', horizonHigh: 0.06, horizonDay: 0x7d93b8, horizonNight: 0x141834, windows: 0xffd890, windowsDay: 0.1, windowsNight: 0.8, below: 'city' },
  // the dish on a mountain at dusk: the first stars, the range all round
  uplink: { ...OPEN, clouds: 0.14, cloudDay: 0xf0a890, sun: 0, stars: 0.75, moon: 'always', milkyDay: 0.6, horizon: 'mountains', horizonHigh: 0.09, horizonDay: 0x2c2c5c, horizonNight: 0x0c0c22 },
  shaft: NONE,
  // dusk over the hills round the track
  race: { ...OPEN, clouds: 0.12, cloudDay: 0x5a3a6a, stars: 1, sun: 0, moon: 'always', milkyDay: 1, horizon: 'mountains', horizonHigh: 0.07, horizonDay: 0x14102e, horizonNight: 0x0a0820 },
  // the arcade's lane: the city's lights outside
  lane: CITY_NIGHT,
  maze: NONE,
  // a misty sky over the treetops, hills behind them
  jungle: { ...OPEN, clouds: 0.55, cloudDay: 0xf4f8ee, horizon: 'canopy', horizonHigh: 0.07, horizonDay: 0x3f7a3a, horizonNight: 0x0f2a24 },
  // a hall: no sky
  servers: NONE,
  // the surface far overhead, the light rippling on it
  underwater: { ...NONE, surface: 0x9ff4ff },
  // the Town has the land round it of its own: only the sky over it
  waldsee: { ...OPEN, clouds: 0.38 },
  // space: the stars all round, the Earth (see the shader)
  moon: { ...NONE, stars: 1, nightStars: 1, milky: 1, milkyDay: 1, below: 'space' },
  // a Christmas evening over the village: the first stars in the blue, snowy mountains all round, the moon at night
  winter: { ...OPEN, clouds: 0.16, cloudDay: 0x9aa8d8, cloudNight: 0x2a3050, sun: 0, stars: 0.7, nightStars: 1, moon: 'always', milky: 0.8, milkyDay: 0.4, horizon: 'mountains', horizonHigh: 0.08, horizonDay: 0xc8d4f0, horizonNight: 0x46506e },
};

/** where the sun stands, seen from the middle of the view (the sun light shines from there, see renderer.ts): the sky
 *  draws it there, and the light shafts under the sea come from there */
export const SUN_FROM = { x: 9, y: 22, z: 8 };

const HORIZONS: Record<SkyStyle['horizon'], number> = { none: 0, city: 1, mountains: 2, dunes: 3, canopy: 4, candy: 5 };
const BELOW: Record<SkyStyle['below'], number> = { ground: 0, space: 1, city: 2 };

export interface Sky {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
}

export function makeSky(): Sky {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      // (in space, on the Moon: 1 draws the Milky Way and the Earth, and the dark goes on below the horizon)
      space: { value: 0 },
      earthDir: { value: new THREE.Vector3(0, 0.3, -1).normalize() },
      sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3).normalize() },
      time: { value: 0 },
      night: { value: 0 },
      clouds: { value: 0 },
      cloudCol: { value: new THREE.Color() },
      sunDisc: { value: 0 },
      stars: { value: 0 },
      moonOn: { value: 0 },
      milky: { value: 0 },
      hzKind: { value: 0 },
      hzHigh: { value: 0 },
      hzCol: { value: new THREE.Color() },
      winCol: { value: new THREE.Color() },
      winOn: { value: 0 },
      below: { value: 0 },
      surfaceCol: { value: new THREE.Color() },
      surface: { value: 0 },
      // (low graphics: the clouds from one layer of noise instead of four)
      detail: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, horizon, earthDir, sunDir, cloudCol, hzCol, winCol, surfaceCol;
      uniform float space, time, night, clouds, sunDisc, stars, moonOn, milky, hzKind, hzHigh, winOn, below, surface, detail;
      varying vec3 vDir;
      const float PI = 3.14159265;
      float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise3(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm3(vec3 p) { return 0.5 * noise3(p) + 0.25 * noise3(p * 2.03) + 0.125 * noise3(p * 4.01) + 0.0625 * noise3(p * 8.07); }
      float noise2(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm2(vec2 p) { return 0.5 * noise2(p) + 0.25 * noise2(p * 2.03) + 0.125 * noise2(p * 4.01) + 0.0625 * noise2(p * 8.05); }
      /** a disc of radius r round dir: where on it d is (x, y in -1..1), and how far in (q2 < 1 inside) */
      vec3 disc(vec3 d, vec3 dir, float r) {
        vec3 ex = normalize(cross(vec3(0.0, 1.0, 0.0), dir)), ey = cross(dir, ex);
        vec2 q = vec2(dot(d, ex), dot(d, ey)) / r;
        return vec3(q, dot(d, dir) > 0.0 ? dot(q, q) : 9.0);
      }
      /** how high the line on the horizon stands at the angle a round it (0..1 of hzHigh), for one of its kinds */
      float skyline(float a, float kind, float seed) {
        vec2 ring = vec2(cos(a), sin(a));
        if (kind < 1.5) {
          // a city: blocks of different heights, now and then a tower
          float b = floor((a + PI) / (2.0 * PI) * 150.0);
          float h = hash2(vec2(b, seed));
          return 0.2 + 0.55 * h * h + (hash2(vec2(b, seed + 7.0)) > 0.93 ? 0.45 : 0.0);
        }
        if (kind < 2.5) return 0.3 + 0.7 * pow(fbm2(ring * 2.4 + seed), 1.6) * 1.6;
        if (kind < 3.5) return 0.25 + 0.75 * noise2(ring * 1.7 + seed);
        if (kind < 4.5) return 0.55 + 0.3 * noise2(ring * 9.0 + seed) + 0.15 * noise2(ring * 31.0 + seed);
        return 0.3 + 0.45 * abs(sin(a * 6.0 + seed)) + 0.25 * noise2(ring * 3.0 + seed);
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(horizon, top, smoothstep(-0.05, 0.6, d.y));
        // (in space the dark goes on below the horizon: only the last glow of the horizon's colour at its edge)
        col = mix(col, top, space * (1.0 - smoothstep(-0.3, -0.02, d.y)));
        // the stars: a point in some of the cells round the sky, of different brightness and a little colour (above
        // the horizon only, but in space all round)
        if (stars > 0.0) {
          vec3 p = d * 220.0;
          vec3 c = floor(p);
          float star = step(0.986, hash3(c)) * (1.0 - smoothstep(0.0, 0.42, length(fract(p) - 0.5))) * (0.35 + 0.65 * hash3(c + 7.0));
          vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), hash3(c + 3.0));
          float up = max(space, smoothstep(0.0, 0.12, d.y));
          col += star * tint * stars * up;
        }
        // the Milky Way: a faint band of haze and many more small stars along a great circle (in space all round, over
        // a world above the horizon only)
        if (milky > 0.0) {
          float bd = dot(d, normalize(vec3(0.35, 0.55, 0.76))) * 4.2;
          float band = exp(-bd * bd);
          float haze = band * (0.55 * (detail > 0.5 ? fbm3(d * 7.0) : noise3(d * 7.0)) + 0.25);
          vec3 p2 = d * 520.0;
          float dust = step(0.993 - 0.03 * band, hash3(floor(p2))) * (1.0 - smoothstep(0.0, 0.5, length(fract(p2) - 0.5))) * 0.5;
          col += milky * max(space, smoothstep(0.0, 0.15, d.y)) * (dust + haze * vec3(0.16, 0.15, 0.22));
        }
        if (space > 0.0) {
          // the Earth: a big blue ball, lit from the sun's side, its night side dark, with a thin glow of air round it
          vec3 e = normalize(earthDir);
          float r = 0.085;
          float a = acos(clamp(dot(d, e), -1.0, 1.0));
          vec3 q = disc(d, e, r);
          if (q.z < 1.0) {
            vec3 ex = normalize(cross(vec3(0.0, 1.0, 0.0), e)), ey = cross(e, ex);
            vec3 n = normalize(ex * q.x + ey * q.y + e * -sqrt(1.0 - q.z));
            vec3 g = vec3(n.x * 0.8 + n.z * 0.6, n.y, n.z * 0.8 - n.x * 0.6) * 2.2;
            float land = smoothstep(0.52, 0.58, fbm3(g + vec3(3.1, 1.7, 0.4)));
            vec3 ground = mix(vec3(0.07, 0.24, 0.62), mix(vec3(0.2, 0.46, 0.18), vec3(0.62, 0.52, 0.32), smoothstep(0.5, 0.75, fbm3(g * 2.3))), land);
            ground = mix(ground, vec3(0.95), smoothstep(0.78, 0.9, abs(n.y)));
            float cloud = smoothstep(0.5, 0.72, fbm3(g * 1.7 + vec3(9.0, 0.0, 4.0)));
            ground = mix(ground, vec3(1.0), cloud * 0.85);
            float lit = smoothstep(-0.08, 0.25, dot(n, normalize(sunDir)));
            vec3 earth = ground * (0.03 + 1.15 * lit) + vec3(0.25, 0.45, 1.0) * pow(1.0 - abs(dot(n, -e)), 3.0) * 0.6 * lit;
            col = mix(col, earth, space * (1.0 - smoothstep(0.96, 1.0, q.z)));
          }
          col += space * vec3(0.3, 0.5, 1.0) * 0.35 * exp(-max(0.0, a - r) * 90.0) * smoothstep(r * 0.9, r * 1.02, a);
        }
        vec3 sd = normalize(sunDir);
        // the sun: a bright disc and a glow round it, fading out as night falls
        if (sunDisc > 0.0) {
          float s = dot(d, sd);
          col += vec3(1.0, 0.95, 0.82) * (smoothstep(0.9988, 0.9993, s) * 1.4 + pow(max(s, 0.0), 80.0) * 0.35) * sunDisc * (1.0 - night);
        }
        // the moon at night, over the side the sun is not: a big ball lit from one side (waxing), grey with its dark seas
        // and bright craters, a soft glow round it
        if (moonOn > 0.0) {
          vec3 md = normalize(vec3(-sd.x, 0.36, -sd.z));
          float r = 0.065;
          vec3 q = disc(d, md, r);
          if (q.z < 1.0) {
            vec3 ex = normalize(cross(vec3(0.0, 1.0, 0.0), md)), ey = cross(md, ex);
            vec3 n = normalize(ex * q.x + ey * q.y - md * sqrt(1.0 - q.z));
            vec3 g = n * 2.6 + vec3(5.0, 1.0, 3.0);
            float seas = smoothstep(0.48, 0.6, fbm3(g));
            float craters = smoothstep(0.66, 0.74, noise3(n * 11.0 + 2.0)) * 0.6 + smoothstep(0.7, 0.78, noise3(n * 23.0)) * 0.4;
            vec3 face = vec3(0.86, 0.86, 0.8) * (1.0 - 0.32 * seas) * (1.0 + 0.25 * craters);
            // (the light from the side: the lit part, the edge of the shadow soft, the dark side faintly earthlit)
            float lit = smoothstep(-0.1, 0.25, dot(n, normalize(ex * 0.95 - md * 0.3)));
            vec3 moon = face * (0.05 + 1.05 * lit);
            // (its dark side shows only against a dark sky: in a bright one there is nothing but its lit part)
            col = mix(col, moon, moonOn * (1.0 - smoothstep(0.95, 1.0, q.z)) * max(lit, night));
          }
          col += vec3(0.6, 0.65, 0.8) * 0.14 * moonOn * exp(-max(0.0, acos(clamp(dot(d, md), -1.0, 1.0)) - r) * 18.0);
        }
        // the clouds: a layer overhead seen in perspective, drifting slowly, thinning out toward the horizon
        if (clouds > 0.0 && d.y > 0.0) {
          vec2 uv = d.xz / (d.y + 0.12) * 0.55 + vec2(time * 0.006, time * 0.0025);
          float n = detail > 0.5 ? fbm2(uv * 1.4) : noise2(uv * 1.4) * 0.9;
          float cover = smoothstep(1.0 - clouds, 1.0 - clouds + 0.3, n);
          if (cover > 0.0) {
            float shade = detail > 0.5 ? 0.72 + 0.28 * smoothstep(0.3, 0.8, fbm2(uv * 1.4 + vec2(0.35, 0.2))) : 0.86;
            col = mix(col, cloudCol * shade, cover * smoothstep(0.0, 0.2, d.y) * 0.9);
          }
        }
        // under the sea: the surface overhead, the light breaking on its ripples
        if (surface > 0.0 && d.y > 0.0) {
          vec2 uv = d.xz / (d.y + 0.05);
          // (soft patches of light that drift and change, where two ripple patterns meet)
          float c = noise2(uv * 2.2 + vec2(time * 0.05, time * 0.03)) * 0.6 + noise2(uv * 3.4 - vec2(time * 0.04, -time * 0.05)) * 0.4;
          col += surfaceCol * (smoothstep(0.58, 0.85, c) * 0.22 + pow(max(d.y, 0.0), 6.0) * 0.28) * smoothstep(0.15, 0.7, d.y) * surface;
          // the sun shining down through the water: a bright blur where the shafts of light come from
          float sw = max(dot(d, sd), 0.0);
          col += surfaceCol * (pow(sw, 40.0) * 0.8 + pow(sw, 8.0) * 0.25) * surface;
        }
        // high up: the city far below past the edge, its streets and windows lit, lost in the haze toward the horizon
        if (below > 1.5 && d.y < 0.0) {
          // (far down: small blocks, the streets between them a little darker, the windows tiny points of light, all of it
          // softened by the haze in between, so it never stands out against what is played on the roof)
          vec2 p = d.xz / max(-d.y, 0.01) * 90.0;
          vec2 g = fract(p / 5.0);
          float street = max(step(g.x, 0.18), step(g.y, 0.18));
          vec2 w = fract(p * 1.2);
          // (the windows fade out toward the horizon, where they would be smaller than a pixel and only flicker)
          float lit = step(0.78, hash2(floor(p * 1.2))) * (1.0 - street) * step(0.3, w.x) * step(w.x, 0.7) * step(0.3, w.y) * step(w.y, 0.7) * smoothstep(0.15, 0.45, -d.y);
          vec3 city = hzCol * mix(0.75, 1.1, hash2(floor(p / 5.0))) * (1.0 - 0.25 * street);
          city += winCol * (lit * winOn * 0.7 + street * 0.12 * night);
          col = mix(mix(city, horizon, 0.4), horizon, smoothstep(-0.4, -0.02, d.y));
        }
        // the line on the horizon all round: a far one in the haze and a near one in front of it
        // (only near the horizon: nothing of it reaches higher, and below it fades into the haze)
        if (hzKind > 0.0 && d.y < hzHigh * 1.8 && d.y > -0.08) {
          float a = atan(d.x, d.z);
          float far = hzHigh * 1.25 * skyline(a, hzKind, 11.0);
          float near = hzHigh * 0.8 * skyline(a + 1.3, hzKind, 3.0);
          // its foot sinks into the horizon's haze (the colour of the fog, so the ground past the map meets it unseen, and
          // over the city below it does not stop on a hard line)
          float foot = smoothstep(-0.04, 0.01, d.y);
          vec3 farCol = mix(horizon, mix(hzCol, horizon, 0.5), foot);
          vec3 nearCol = mix(horizon, hzCol, foot);
          if (d.y < far) col = mix(col, farCol, 1.0 - smoothstep(far - 0.002, far, d.y));
          if (d.y < near) {
            col = mix(col, nearCol, 1.0 - smoothstep(near - 0.002, near, d.y));
            if (hzKind < 1.5 && winOn > 0.0) {
              // the city's windows: a grid on the near buildings, some of them lit
              float u = (a + 1.3 + PI) / (2.0 * PI) * 600.0, v = d.y * 150.0;
              float w = step(0.62, hash2(vec2(floor(u), floor(v)))) * step(0.25, fract(u)) * step(fract(u), 0.75) * step(0.3, fract(v)) * step(fract(v), 0.72);
              col += winCol * w * winOn * step(d.y, near - 0.004) * foot;
            }
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), material);
  mesh.renderOrder = -1;
  return { mesh, material };
}

const scratch = new THREE.Color();
const mix = (a: number, b: number, t: number, out: THREE.Color) => out.setHex(a).lerp(scratch.setHex(b), t);

/** Sets the sky for the world `theme` with its colours, how far night has fallen, the time and where the sun is. */
export function updateSky(sky: Sky, theme: ThemeId, colors: { skyTop: number; background: number }, night: number, time: number, sunDir: THREE.Vector3, low = false): void {
  const u = sky.material.uniforms;
  u.detail.value = low ? 0 : 1;
  const st = SKY_STYLES[theme] ?? NONE;
  u.top.value.setHex(colors.skyTop);
  u.horizon.value.setHex(colors.background);
  u.time.value = time;
  u.night.value = night;
  u.sunDir.value.copy(sunDir);
  u.space.value = st.below === 'space' ? 1 : 0;
  if (st.below === 'space') {
    const { yaw, elevation } = MOON.earth;
    u.earthDir.value.set(Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), -Math.cos(yaw) * Math.cos(elevation));
  }
  u.clouds.value = st.clouds;
  mix(st.cloudDay, st.cloudNight, night, u.cloudCol.value);
  u.sunDisc.value = st.sun;
  u.stars.value = st.stars + (st.nightStars - st.stars) * night;
  // (at dusk the moon is only just coming out: it shows once the sky is dark enough, see the shader)
  u.moonOn.value = st.moon === 'always' ? 1 : st.moon ? Math.max(0, Math.min(1, (night - 0.3) / 0.5)) : 0;
  u.milky.value = st.milkyDay + (st.milky - st.milkyDay) * night;
  u.hzKind.value = HORIZONS[st.horizon];
  u.hzHigh.value = st.horizonHigh;
  mix(st.horizonDay, st.horizonNight, night, u.hzCol.value);
  u.winCol.value.setHex(st.windows);
  u.winOn.value = st.windowsDay + (st.windowsNight - st.windowsDay) * night;
  u.below.value = BELOW[st.below];
  u.surfaceCol.value.setHex(st.surface);
  u.surface.value = st.surface ? 1 : 0;
}
