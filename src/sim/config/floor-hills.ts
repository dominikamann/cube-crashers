import { GridBuilder } from '../map/builder';
import { parseMap } from '../map/tilemap';

/**
 * "Rolling Hills" (the height pilot): open green land with a big round hill, a flat-topped mesa with ramps up,
 * a crater with a rim and a long ridge across the middle. The hills hide what is behind them and stop shots;
 * going up them is slower, whoever stands on top sees and shoots far.
 */
const W = 64, H = 64;
const b = new GridBuilder(W, H);
/** the nest spots (they stand on terraces: level ground round each, easing into the slope beyond, see terraced) */
const NESTS: [number, number][] = [[14, 14], [50, 22], [16, 44], [46, 46], [46, 8]];
// a few rocks to take cover behind
for (const [x, z, w, h] of [[10, 34, 2, 2], [52, 14, 3, 2], [30, 56, 2, 3], [56, 52, 2, 2]] as const) b.fill(x, x + w - 1, z, z + h - 1, '#');
// fences, on the flat (a wall on a slope makes no sense: the land is the cover there)
b.fill(34, 39, 8, 8, '=').fill(44, 49, 56, 56, '=');
// a stream to stay out of
b.fill(3, 8, 50, 51, '~');
// the spawn and the elevator at the bottom
b.put('S', [32, 60]).put('E', [32, 62]);
b.put('N', ...NESTS);
b.autoNestSurroundings();
b.put('V', [28, 58], [36, 58]);
b.put('*', [18, 18], [46, 40], [32, 30], [8, 58]);
b.put('c', [24, 40], [40, 12], [56, 32], [6, 24]);
b.put('w', [4, 4], [32, 4], [59, 4], [4, 32], [59, 32], [4, 59], [59, 59], [32, 32], [18, 4], [46, 4], [4, 18], [59, 44]);

/** the lie of the land, at the tile corners */
function height(x: number, z: number): number {
  const bump = (cx: number, cz: number, r: number, hgt: number) => hgt * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * r * r));
  const smooth = (e0: number, e1: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  let h = 0;
  // the big round hill
  h += bump(20, 22, 6.5, 4);
  // the mesa: flat on top, ramps down on every side
  const dm = Math.hypot((x - 46) * 0.8, z - 38);
  h += 3 * (1 - smooth(5, 9, dm));
  // the ridge across the middle, with a pass in it
  const ridge = Math.exp(-((z - 30 - 0.15 * (x - 32)) ** 2) / 6) * 2.2 * (1 - 0.85 * Math.exp(-((x - 32) ** 2) / 10));
  h += x > 6 && x < 58 ? ridge : 0;
  // the crater: a rim round a hollow
  const dc = Math.hypot(x - 18, z - 50);
  h += 1.4 * Math.exp(-((dc - 5) ** 2) / 3) - 1.6 * (1 - smooth(0, 4.5, dc));
  // small rolls everywhere
  h += 0.35 * Math.sin(x * 0.45) * Math.cos(z * 0.38);
  // flat by the spawn and at the edge
  h *= smooth(2, 6, Math.min(x, z, W - x, H - z)) * smooth(5, 9, Math.hypot(x - 32, z - 61));
  return h;
}

function terraced(x: number, z: number): number {
  let h = height(x, z);
  for (const [nx, nz] of NESTS) {
    const d = Math.hypot(x - (nx + 0.5), z - (nz + 0.5));
    const t = Math.max(0, Math.min(1, (d - 3) / 2.5));
    h = height(nx + 0.5, nz + 0.5) + (h - height(nx + 0.5, nz + 0.5)) * t * t * (3 - 2 * t);
  }
  return h;
}

const terrain = new Float32Array((W + 1) * (H + 1));
for (let z = 0; z <= H; z++) for (let x = 0; x <= W; x++) terrain[z * (W + 1) + x] = terraced(x, z);

export const floorHills = { ...parseMap('hills', b.rows()), terrain };
