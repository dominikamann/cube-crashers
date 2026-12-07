import { describe, expect, it } from 'vitest';
import { FLOORS } from '../../src/sim/config/floors';
import { SKY_STYLES } from '../../src/render/sky';

describe('the sky round each world', () => {
  it('every world has one, and its kind of horizon has a height and a colour', () => {
    for (const f of Object.values(FLOORS)) {
      const st = SKY_STYLES[f.theme];
      expect(st, f.theme).toBeDefined();
      if (st.horizon !== 'none') expect(st.horizonHigh, f.theme).toBeGreaterThan(0);
      if (st.clouds > 0) expect(st.clouds, f.theme).toBeLessThanOrEqual(1);
    }
  });

  it('past the edge: space on the Moon, the city far below the roofs, the ground round everything else', () => {
    expect(SKY_STYLES.moon.below).toBe('space');
    expect(SKY_STYLES.rooftop.below).toBe('city');
    expect(SKY_STYLES.helipad.below).toBe('city');
    for (const t of ['plaza', 'candy', 'neon', 'arena', 'jungle', 'underwater', 'waldsee', 'uplink'] as const) expect(SKY_STYLES[t].below, t).toBe('ground');
    // (a city below has windows to light)
    for (const t of ['rooftop', 'helipad'] as const) expect(SKY_STYLES[t].windows).toBeGreaterThan(0);
  });

  it('the stars come out at night over the open worlds, and a moon rises; halls and the maze have no sky of their own', () => {
    for (const t of ['plaza', 'candy', 'arena', 'jungle', 'waldsee'] as const) {
      expect(SKY_STYLES[t].nightStars, t).toBeGreaterThan(0.5);
      expect(SKY_STYLES[t].moon, t).toBe(true);
    }
    for (const t of ['servers', 'maze', 'shaft'] as const) expect(SKY_STYLES[t].clouds + SKY_STYLES[t].stars + SKY_STYLES[t].nightStars + SKY_STYLES[t].sun, t).toBe(0);
  });
});

describe('the night sky', () => {
  it('the open worlds get the Moon\'s sky at night: the Milky Way and a moon; the worlds where it is always night have them all the time', () => {
    for (const t of ['plaza', 'candy', 'arena', 'jungle', 'waldsee', 'rooftop', 'helipad'] as const) {
      expect(SKY_STYLES[t].milky, t).toBe(1);
      expect(SKY_STYLES[t].milkyDay, t).toBe(0);
    }
    for (const t of ['neon', 'lane', 'race', 'uplink'] as const) {
      expect(SKY_STYLES[t].moon, t).toBe('always');
      expect(SKY_STYLES[t].milkyDay, t).toBeGreaterThan(0.5);
    }
    // (the Moon has the Earth, not a moon)
    expect(SKY_STYLES.moon.moon).toBe(false);
    expect(SKY_STYLES.moon.milkyDay).toBe(1);
  });
});
